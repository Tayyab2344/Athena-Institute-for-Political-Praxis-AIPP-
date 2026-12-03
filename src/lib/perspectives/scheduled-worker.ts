import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { ContentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { enqueueCmsSyncTask } from "@/lib/ai/indexing/hooks";

interface ClaimedScheduledPerspective {
  id: string;
  slug: string;
  scheduledAt: Date | null;
  publishedAt: Date | null;
  publishAttempts: number;
}

export interface ScheduledPublishErrorItem {
  id: string;
  slug: string;
  error: string;
}

export interface ScheduledPublishBatchResult {
  workerId: string;
  claimed: number;
  published: number;
  failed: number;
  terminalSkipped: number;
  publishedIds: string[];
  publishedSlugs: string[];
  errors: ScheduledPublishErrorItem[];
}

const DEFAULT_BATCH_LIMIT = 10;
const MAX_BATCH_LIMIT = 50;
const CLAIM_LEASE_MS = 5 * 60 * 1000;
const MAX_PUBLISH_ATTEMPTS = 5;

export async function processScheduledPerspectives(
  limit = DEFAULT_BATCH_LIMIT
): Promise<ScheduledPublishBatchResult> {
  const safeLimit = Math.min(MAX_BATCH_LIMIT, Math.max(1, Math.floor(limit)));
  const workerId = `sched-${crypto.randomBytes(8).toString("hex")}`;
  const now = new Date();
  const staleLeaseCutoff = new Date(now.getTime() - CLAIM_LEASE_MS);

  const claimedRows = await prisma.$transaction(async (tx) => {
    return tx.$queryRaw<ClaimedScheduledPerspective[]>`
      UPDATE "Perspective"
      SET
        "publishingClaimedAt" = ${now},
        "publishingWorkerId" = ${workerId},
        "updatedAt" = ${now}
      WHERE "id" IN (
        SELECT "id"
        FROM "Perspective"
        WHERE "status" = 'DRAFT'::"ContentStatus"
          AND "scheduledAt" IS NOT NULL
          AND "scheduledAt" <= ${now}
          AND "publishAttempts" < ${MAX_PUBLISH_ATTEMPTS}
          AND ("publishingClaimedAt" IS NULL OR "publishingClaimedAt" < ${staleLeaseCutoff})
        ORDER BY "scheduledAt" ASC
        LIMIT ${safeLimit}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING "id", "slug", "scheduledAt", "publishedAt", "publishAttempts";
    `;
  });

  const terminalSkipped = await prisma.perspective.count({
    where: {
      status: ContentStatus.DRAFT,
      scheduledAt: { lte: now },
      publishAttempts: { gte: MAX_PUBLISH_ATTEMPTS },
    },
  });

  const publishedIds: string[] = [];
  const publishedSlugs: string[] = [];
  const errors: ScheduledPublishErrorItem[] = [];

  for (const row of claimedRows) {
    try {
      const targetPublishedAt = row.publishedAt ?? row.scheduledAt ?? new Date();

      const updatedCount = await prisma.$transaction(async (tx) => {
        const res = await tx.perspective.updateMany({
          where: {
            id: row.id,
            status: ContentStatus.DRAFT,
            publishingWorkerId: workerId,
          },
          data: {
            status: ContentStatus.PUBLISHED,
            publishedAt: targetPublishedAt,
            scheduledAt: null,
            publishingClaimedAt: null,
            publishingWorkerId: null,
            lastPublishError: null,
          },
        });

        if (res.count === 1) {
          await enqueueCmsSyncTask(tx, {
            entityType: "PERSPECTIVE",
            entityId: row.id,
            action: "INDEX",
          });
        }

        return res.count;
      });

      if (updatedCount === 1) {
        publishedIds.push(row.id);
        publishedSlugs.push(row.slug);

        try {
          revalidatePath("/perspectives");
          revalidatePath(`/perspectives/${row.slug}`);
          revalidatePath("/");
        } catch {}
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push({
        id: row.id,
        slug: row.slug,
        error: message.slice(0, 300),
      });

      try {
        await prisma.perspective.updateMany({
          where: {
            id: row.id,
            publishingWorkerId: workerId,
          },
          data: {
            publishingClaimedAt: null,
            publishingWorkerId: null,
            publishAttempts: { increment: 1 },
            lastPublishError: message.slice(0, 1000),
          },
        });
      } catch {}
    }
  }

  return {
    workerId,
    claimed: claimedRows.length,
    published: publishedIds.length,
    failed: errors.length,
    terminalSkipped,
    publishedIds,
    publishedSlugs,
    errors,
  };
}

