import crypto from "crypto";
import {
  AiChunkStatus,
  AiEntityType,
  AiTaskAction,
  ContentStatus,
  JournalStatus,
  Prisma,
  PublicationStatus
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAiConfig, isAiEnabled } from "../config/env";
import { AiProviderAdapter } from "../providers/interfaces/AiProvider";
import { getAiProvider } from "../providers/registry";
import {
  claimPendingTasks,
  completeTask,
  failTask,
  purgeEntityChunks
} from "../outbox";
import { createEntityChunks, computeSha256 } from "../chunking";
import { getCanonicalUrl } from "@/lib/seo/siteUrl";
import { extractReadableSiteContentText } from "./sync";

export interface IndexingBatchSummary {
  enabled: boolean;
  processed: number;
  succeeded: number;
  failed: number;
  skipped: number;
}

interface ResolvedEntityPayload {
  title: string;
  slug: string;
  canonicalUrl: string;
  rawText: string;
  publishedAt: Date | null;
}

async function resolvePublishableEntity(
  entityType: AiEntityType,
  entityId: string
): Promise<ResolvedEntityPayload | null> {
  const now = new Date();

  switch (entityType) {
    case AiEntityType.PERSPECTIVE: {
      const p = await prisma.perspective.findUnique({
        where: { id: entityId },
        select: {
          title: true,
          slug: true,
          excerpt: true,
          contentHtml: true,
          status: true,
          publishedAt: true
        }
      });
      if (!p || p.status !== ContentStatus.PUBLISHED || !p.publishedAt || p.publishedAt > now) {
        return null;
      }
      return {
        title: p.title,
        slug: p.slug,
        canonicalUrl: getCanonicalUrl(`/perspectives/${p.slug}`),
        rawText: `${p.excerpt}\n\n${p.contentHtml || ""}`,
        publishedAt: p.publishedAt
      };
    }

    case AiEntityType.PROGRAM: {
      const prog = await prisma.program.findUnique({
        where: { id: entityId },
        select: {
          title: true,
          slug: true,
          subtitle: true,
          description: true,
          category: true,
          status: true,
          updatedAt: true
        }
      });
      if (!prog || prog.status !== ContentStatus.PUBLISHED) {
        return null;
      }
      return {
        title: prog.title,
        slug: prog.slug,
        canonicalUrl: getCanonicalUrl(`/programs/${prog.slug}`),
        rawText: `${prog.category}\n${prog.subtitle || ""}\n\n${prog.description}`,
        publishedAt: prog.updatedAt
      };
    }

    case AiEntityType.PROGRAM_EVENT: {
      const ev = await prisma.programEvent.findUnique({
        where: { id: entityId },
        select: {
          title: true,
          slug: true,
          summary: true,
          locationName: true,
          descriptionHtml: true,
          status: true,
          publishedAt: true,
          startDateTime: true,
          programId: true,
          program: {
            select: { status: true }
          }
        }
      });
      if (
        !ev ||
        ev.status !== ContentStatus.PUBLISHED ||
        !ev.publishedAt ||
        ev.publishedAt > now ||
        (ev.programId !== null && ev.program?.status !== ContentStatus.PUBLISHED)
      ) {
        return null;
      }
      return {
        title: ev.title,
        slug: ev.slug,
        canonicalUrl: getCanonicalUrl(`/events/${ev.slug}`),
        rawText: `${ev.summary}\n${ev.locationName || ""}\n${ev.descriptionHtml || ""}`,
        publishedAt: ev.publishedAt || ev.startDateTime
      };
    }

    case AiEntityType.PUBLICATION: {
      const pub = await prisma.publication.findUnique({
        where: { id: entityId },
        select: {
          title: true,
          slug: true,
          abstract: true,
          description: true,
          status: true,
          publishedAt: true,
          publicationDate: true
        }
      });
      const effectiveDate = pub?.publishedAt || pub?.publicationDate || null;
      if (!pub || pub.status !== PublicationStatus.PUBLISHED || !effectiveDate || effectiveDate > now) {
        return null;
      }
      return {
        title: pub.title,
        slug: pub.slug,
        canonicalUrl: getCanonicalUrl(`/research/${pub.slug}`),
        rawText: `${pub.abstract}\n\n${pub.description || ""}`,
        publishedAt: effectiveDate
      };
    }

    case AiEntityType.JOURNAL_ISSUE: {
      const issue = await prisma.journalIssue.findUnique({
        where: { id: entityId },
        select: {
          volume: true,
          issue: true,
          title: true,
          description: true,
          status: true,
          publishedAt: true,
          updatedAt: true,
          journal: {
            select: { slug: true, title: true, status: true }
          }
        }
      });
      if (
        !issue ||
        issue.status !== JournalStatus.PUBLISHED ||
        issue.journal.status !== JournalStatus.PUBLISHED
      ) {
        return null;
      }
      return {
        title: `${issue.journal.title} - Vol. ${issue.volume}, Issue ${issue.issue}: ${issue.title}`,
        slug: issue.journal.slug,
        canonicalUrl: getCanonicalUrl(`/journals/${issue.journal.slug}`),
        rawText: `${issue.description || ""}`,
        publishedAt: issue.publishedAt || issue.updatedAt
      };
    }

    case AiEntityType.SITE_CONTENT: {
      const sc = await prisma.siteContent.findUnique({
        where: { id: entityId },
        select: {
          key: true,
          group: true,
          description: true,
          publishedVersion: true,
          publishedJson: true,
          publishedAt: true
        }
      });
      if (
        !sc ||
        sc.publishedVersion <= 0 ||
        !sc.publishedJson ||
        !sc.publishedAt ||
        sc.publishedAt > now ||
        sc.group.toLowerCase() === "test"
      ) {
        return null;
      }
      const routePath =
        sc.group === "about" || sc.key.startsWith("about.")
          ? "/about"
          : sc.group === "contact" || sc.key.startsWith("contact.")
            ? "/contact"
            : "/";
      const readable = extractReadableSiteContentText(sc.publishedJson);
      if (!readable) {
        return null;
      }
      return {
        title: sc.description || sc.key,
        slug: sc.key,
        canonicalUrl: getCanonicalUrl(routePath),
        rawText: readable,
        publishedAt: sc.publishedAt
      };
    }

    default:
      return null;
  }
}

export async function processAiIndexingBatch(options?: {
  batchSize?: number;
  provider?: AiProviderAdapter;
}): Promise<IndexingBatchSummary> {
  const config = getAiConfig();
  if (!config.AI_INDEXING_ENABLED) {
    return {
      enabled: false,
      processed: 0,
      succeeded: 0,
      failed: 0,
      skipped: 0
    };
  }

  const provider =
    options?.provider ||
    getAiProvider(config.AI_EMBEDDING_PROVIDER as "gemini" | "openai" | "anthropic" | "mock");

  if (!options?.provider && !isAiEnabled(config)) {
    throw new Error("AI indexing cannot run without valid provider credentials.");
  }

  const batchSize = options?.batchSize || config.AI_INDEXING_BATCH_SIZE || 10;
  const tasks = await claimPendingTasks(batchSize);

  let succeeded = 0;
  let failed = 0;
  let skipped = 0;

  for (const task of tasks) {
    try {
      if (task.action === AiTaskAction.PURGE) {
        await purgeEntityChunks(prisma, task.entityType, task.entityId);
        await completeTask(task.id);
        succeeded++;
        continue;
      }

      const entity = await resolvePublishableEntity(task.entityType, task.entityId);
      if (!entity) {
        await purgeEntityChunks(prisma, task.entityType, task.entityId);
        await completeTask(task.id);
        succeeded++;
        continue;
      }

      const chunks = createEntityChunks({
        entityType: task.entityType,
        entityId: task.entityId,
        title: entity.title,
        slug: entity.slug,
        canonicalUrl: entity.canonicalUrl,
        rawText: entity.rawText,
        sourcePublishedAt: entity.publishedAt,
        maxTokens: config.AI_CHUNK_SIZE
      });

      if (chunks.length === 0) {
        await purgeEntityChunks(prisma, task.entityType, task.entityId);
        await completeTask(task.id);
        skipped++;
        continue;
      }

      const contentChecksum = computeSha256(
        `${config.AI_EMBEDDING_MODEL}:${config.AI_EMBEDDING_VERSION}:${config.AI_CHUNKING_VERSION}:${chunks[0].checksumSha256}`
      );

      const existingMatch = await prisma.aiContentChunk.findFirst({
        where: {
          entityType: task.entityType,
          entityId: task.entityId,
          checksumSha256: contentChecksum,
          status: AiChunkStatus.INDEXED,
          embeddingModel: config.AI_EMBEDDING_MODEL,
          embeddingVersion: config.AI_EMBEDDING_VERSION,
          embeddingDimensions: config.AI_EMBEDDING_DIMENSIONS,
          chunkingVersion: config.AI_CHUNKING_VERSION
        },
        select: { id: true }
      });

      if (existingMatch) {
        await completeTask(task.id);
        skipped++;
        continue;
      }

      const embedResult = await provider.generateEmbeddings(chunks.map((c) => c.textContent));

      await prisma.$transaction(async (tx) => {
        await purgeEntityChunks(tx, task.entityType, task.entityId);

        for (let i = 0; i < chunks.length; i++) {
          const chunk = chunks[i];
          const vector = embedResult.embeddings[i];
          const vectorLiteral = `[${vector.join(",")}]`;
          const chunkId = crypto.randomUUID();
          const now = new Date();

          await tx.$executeRaw(
            Prisma.sql`
              INSERT INTO "AiContentChunk" (
                "id", "entityType", "entityId", "chunkIndex", "title", "slug",
                "canonicalUrl", "sectionHeading", "textContent", "tokenCount",
                "checksumSha256", "embedding", "status", "embeddingModel",
                "embeddingVersion", "embeddingDimensions", "chunkingVersion",
                "sourcePublishedAt", "createdAt", "updatedAt"
              ) VALUES (
                ${chunkId}, ${chunk.entityType}::"AiEntityType", ${chunk.entityId},
                ${chunk.chunkIndex}, ${chunk.title}, ${chunk.slug},
                ${chunk.canonicalUrl}, ${chunk.sectionHeading}, ${chunk.textContent},
                ${chunk.tokenCount}, ${contentChecksum}, ${vectorLiteral}::vector,
                'INDEXED'::"AiChunkStatus", ${config.AI_EMBEDDING_MODEL},
                ${config.AI_EMBEDDING_VERSION}, ${config.AI_EMBEDDING_DIMENSIONS},
                ${config.AI_CHUNKING_VERSION}, ${chunk.sourcePublishedAt}, ${now}, ${now}
              )
            `
          );
        }
      });

      await completeTask(task.id);
      succeeded++;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Unknown indexing worker failure";
      await failTask(task.id, msg);
      failed++;
    }
  }

  return {
    enabled: true,
    processed: tasks.length,
    succeeded,
    failed,
    skipped
  };
}
