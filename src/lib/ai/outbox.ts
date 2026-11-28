import crypto from "crypto";
import { Prisma, AiEntityType, AiTaskAction, AiTaskStatus, AiIndexingTask } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export async function enqueueIndexingTask(
  db: Prisma.TransactionClient | typeof prisma,
  params: {
    entityType: AiEntityType;
    entityId: string;
    action: AiTaskAction;
    checksumSha256?: string;
  }
): Promise<AiIndexingTask> {
  const nonce = crypto.randomBytes(6).toString("hex");
  const idempotencyKey = params.checksumSha256
    ? `${params.entityType}:${params.entityId}:${params.action}:${params.checksumSha256}`
    : `${params.entityType}:${params.entityId}:${params.action}:${Date.now()}:${nonce}`;

  return await db.aiIndexingTask.upsert({
    where: { idempotencyKey },
    create: {
      idempotencyKey,
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      status: AiTaskStatus.PENDING,
      attemptCount: 0,
      scheduledAt: new Date()
    },
    update: {
      status: AiTaskStatus.PENDING,
      scheduledAt: new Date(),
      failedAt: null,
      lastError: null
    }
  });
}

export async function claimPendingTasks(
  batchSize: number = 10,
  lockDurationMs: number = 2 * 60 * 1000
): Promise<AiIndexingTask[]> {
  const now = new Date();
  const lockExpiration = new Date(now.getTime() - lockDurationMs);
  const claimToken = crypto.randomUUID();
  const lockedAt = now;

  const candidateTasks = await prisma.aiIndexingTask.findMany({
    where: {
      status: { in: [AiTaskStatus.PENDING, AiTaskStatus.FAILED] },
      attemptCount: { lt: 5 },
      scheduledAt: { lte: now },
      OR: [
        { nextRetryAt: null },
        { nextRetryAt: { lte: now } }
      ],
      AND: [
        {
          OR: [
            { lockedAt: null },
            { lockedAt: { lt: lockExpiration } }
          ]
        }
      ]
    },
    orderBy: { scheduledAt: "asc" },
    take: batchSize
  });

  if (candidateTasks.length === 0) {
    return [];
  }

  const candidateIds = candidateTasks.map((t) => t.id);

  await prisma.aiIndexingTask.updateMany({
    where: {
      id: { in: candidateIds }
    },
    data: {
      status: AiTaskStatus.PROCESSING,
      lockedAt,
      claimToken,
      attemptCount: { increment: 1 }
    }
  });

  return await prisma.aiIndexingTask.findMany({
    where: {
      id: { in: candidateIds },
      claimToken
    }
  });
}

export async function completeTask(taskId: string): Promise<void> {
  await prisma.aiIndexingTask.update({
    where: { id: taskId },
    data: {
      status: AiTaskStatus.COMPLETED,
      completedAt: new Date(),
      lockedAt: null,
      claimToken: null,
      lastError: null
    }
  });
}

export async function failTask(taskId: string, errorMessage: string): Promise<void> {
  const task = await prisma.aiIndexingTask.findUnique({
    where: { id: taskId },
    select: { attemptCount: true, maxAttempts: true }
  });

  const attempts = task?.attemptCount ?? 1;
  const maxAttempts = task?.maxAttempts ?? 5;
  const backoffDelays = [10 * 1000, 30 * 1000, 2 * 60 * 1000, 5 * 60 * 1000, 10 * 60 * 1000];
  const delayMs = backoffDelays[Math.min(attempts - 1, backoffDelays.length - 1)];
  const nextRetryAt = new Date(Date.now() + delayMs);

  await prisma.aiIndexingTask.update({
    where: { id: taskId },
    data: {
      status: attempts >= maxAttempts ? AiTaskStatus.FAILED : AiTaskStatus.PENDING,
      failedAt: new Date(),
      lastError: errorMessage.slice(0, 2000),
      lockedAt: null,
      claimToken: null,
      nextRetryAt: attempts >= maxAttempts ? null : nextRetryAt
    }
  });
}

export async function purgeEntityChunks(
  db: Prisma.TransactionClient | typeof prisma,
  entityType: AiEntityType,
  entityId: string
): Promise<number> {
  const result = await db.aiContentChunk.deleteMany({
    where: {
      entityType,
      entityId
    }
  });
  return result.count;
}

