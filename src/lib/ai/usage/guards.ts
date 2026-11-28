import { prisma } from "@/lib/prisma";
import { getAiConfig } from "@/lib/ai/config/env";
import { getModelMetadata } from "@/lib/ai/models/registry";
import { AiRateLimitError } from "@/lib/ai/errors";

let activeInFlightAiRequests = 0;

export function getActiveAiConcurrencyCount(): number {
  return activeInFlightAiRequests;
}

export function resetAiConcurrencyForTests(): void {
  activeInFlightAiRequests = 0;
}

export function acquireAiConcurrencySlot(): () => void {
  const config = getAiConfig();
  const maxConcurrent = Math.max(1, config.AI_MAX_CONCURRENT_REQUESTS);

  if (activeInFlightAiRequests >= maxConcurrent) {
    throw new AiRateLimitError(
      `Concurrent AI request limit (${maxConcurrent}) reached. Please retry briefly.`,
      5
    );
  }

  activeInFlightAiRequests += 1;
  let released = false;
  return () => {
    if (!released) {
      released = true;
      activeInFlightAiRequests = Math.max(0, activeInFlightAiRequests - 1);
    }
  };
}

export function calculateEstimatedAiCostUsd(
  modelId: string,
  promptTokens: number,
  responseTokens: number
): number {
  const meta = getModelMetadata(modelId);
  if (!meta) return 0;
  const inputUsd = (Math.max(0, promptTokens) / 1_000_000) * meta.inputCostPerMillionUsd;
  const outputUsd = (Math.max(0, responseTokens) / 1_000_000) * meta.outputCostPerMillionUsd;
  return Number((inputUsd + outputUsd).toFixed(6));
}

export async function getMonthlyEstimatedSpendUsd(referenceDate = new Date()): Promise<number> {
  const monthStart = new Date(
    Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), 1, 0, 0, 0, 0)
  );
  try {
    const agg = await prisma.aiInteractionLog.aggregate({
      where: {
        createdAt: { gte: monthStart },
        status: "SUCCESS"
      },
      _sum: {
        estimatedCostUsd: true
      }
    });
    const rawSum = agg._sum.estimatedCostUsd;
    return rawSum ? Number(rawSum) : 0;
  } catch {
    return 0;
  }
}

export async function assertWithinMonthlyBudget(): Promise<void> {
  const config = getAiConfig();
  const currentUsd = await getMonthlyEstimatedSpendUsd();
  if (currentUsd >= config.AI_MONTHLY_BUDGET_USD) {
    throw new AiRateLimitError(
      "Configured monthly AI usage cap reached. Contact an administrator.",
      3600
    );
  }
}

export async function getAiUsageSummaryByModel(sinceDate?: Date) {
  const where = sinceDate ? { createdAt: { gte: sinceDate } } : undefined;
  const rows = await prisma.aiInteractionLog.groupBy({
    by: ["model", "interface", "status"],
    where,
    _count: { _all: true },
    _sum: {
      promptTokens: true,
      responseTokens: true,
      estimatedCostUsd: true
    },
    _avg: {
      latencyMs: true
    }
  });

  return rows.map((r) => ({
    model: r.model,
    interface: r.interface,
    status: r.status,
    requestCount: r._count._all,
    promptTokens: r._sum.promptTokens ?? 0,
    responseTokens: r._sum.responseTokens ?? 0,
    estimatedCostUsd: r._sum.estimatedCostUsd ? Number(r._sum.estimatedCostUsd) : 0,
    avgLatencyMs: r._avg.latencyMs ? Math.round(r._avg.latencyMs) : 0
  }));
}

