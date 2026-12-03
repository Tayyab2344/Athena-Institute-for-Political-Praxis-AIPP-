import { Prisma, AiEntityType, AiTaskAction } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAiConfig } from "../config/env";
import { enqueueIndexingTask } from "../outbox";

export async function enqueueCmsSyncTask(
  tx: Prisma.TransactionClient | typeof prisma,
  params: {
    entityType: AiEntityType;
    entityId: string;
    action: AiTaskAction;
    checksumSha256?: string;
  }
): Promise<boolean> {
  const config = getAiConfig();
  if (!config.AI_INDEXING_ENABLED) {
    return false;
  }

  await enqueueIndexingTask(tx, params);
  return true;
}

