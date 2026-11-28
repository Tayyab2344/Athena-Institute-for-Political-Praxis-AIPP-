import { prisma } from "@/lib/prisma";
import { AiProviderName } from "../types";
import { maskSecret } from "../config/env";

export interface LogAiUsageParams {
  requestId: string;
  interface: "PUBLIC_ASSISTANT" | "ADMIN_EDITORIAL";
  adminUserId?: string | null;
  clientIpHash?: string | null;
  action?: string | null;
  promptTokens: number;
  responseTokens: number;
  latencyMs: number;
  provider: AiProviderName;
  model: string;
  estimatedCostUsd?: number;
  status?: "SUCCESS" | "RATE_LIMITED" | "ERROR";
}

export async function logAiInteraction(params: LogAiUsageParams): Promise<void> {
  try {
    await prisma.aiInteractionLog.create({
      data: {
        requestId: params.requestId,
        interface: params.interface,
        adminUserId: params.adminUserId ?? null,
        clientIpHash: params.clientIpHash ?? null,
        action: params.action ?? "chat",
        promptTokens: params.promptTokens,
        responseTokens: params.responseTokens,
        latencyMs: params.latencyMs,
        provider: params.provider,
        model: params.model,
        estimatedCostUsd: params.estimatedCostUsd ?? 0.000000,
        status: params.status ?? "SUCCESS"
      }
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Unknown database error";
    console.error("Non-fatal AI interaction logging failure:", errorMsg);
  }
}

export function formatSafeAiLogMessage(
  requestId: string,
  provider: string,
  model: string,
  latencyMs: number,
  tokens: { prompt: number; completion: number }
): string {
  return `[AI] RequestId=${requestId} Provider=${provider} Model=${model} Latency=${latencyMs}ms Tokens=${tokens.prompt}+${tokens.completion}`;
}

