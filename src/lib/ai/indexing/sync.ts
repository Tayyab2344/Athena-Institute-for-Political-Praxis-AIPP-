import {
  AiChunkStatus,
  AiEntityType,
  AiTaskAction,
  ContentStatus,
  JournalStatus,
  PublicationStatus
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAiConfig } from "../config/env";
import { computeSha256, createEntityChunks } from "../chunking";
import { enqueueIndexingTask } from "../outbox";
import { getCanonicalUrl } from "@/lib/seo/siteUrl";

export interface EligibleEntitySummary {
  entityType: AiEntityType;
  entityId: string;
  title: string;
  canonicalUrl: string;
  expectedChunks: number;
  contentChecksum: string;
  alreadyIndexed: boolean;
}

export interface DiscoveryReport {
  byType: Record<
    AiEntityType,
    {
      totalInDb: number;
      eligibleCount: number;
      excludedCount: number;
      expectedChunks: number;
      alreadyIndexedCount: number;
    }
  >;
  totalEligible: number;
  totalExpectedChunks: number;
  totalAlreadyIndexed: number;
  items: EligibleEntitySummary[];
}

export function extractReadableSiteContentText(value: unknown): string {
  const parts: string[] = [];

  function walk(node: unknown): void {
    if (typeof node === "string") {
      const trimmed = node.trim();
      if (
        trimmed.length > 0 &&
        !trimmed.startsWith("http://") &&
        !trimmed.startsWith("https://") &&
        !trimmed.startsWith("/") &&
        !trimmed.startsWith("#")
      ) {
        parts.push(trimmed);
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        walk(item);
      }
      return;
    }
    if (node && typeof node === "object") {
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (k === "imageUrl" || k === "ctaUrl" || k === "secondaryCtaUrl" || k === "href") {
          continue;
        }
        walk(v);
      }
    }
  }

  walk(value);
  return parts.join("\n\n");
}

export async function discoverEligiblePublicEntities(): Promise<DiscoveryReport> {
  const now = new Date();
  const config = getAiConfig();

  const byType: DiscoveryReport["byType"] = {
    [AiEntityType.PERSPECTIVE]: { totalInDb: 0, eligibleCount: 0, excludedCount: 0, expectedChunks: 0, alreadyIndexedCount: 0 },
    [AiEntityType.PROGRAM]: { totalInDb: 0, eligibleCount: 0, excludedCount: 0, expectedChunks: 0, alreadyIndexedCount: 0 },
    [AiEntityType.PROGRAM_EVENT]: { totalInDb: 0, eligibleCount: 0, excludedCount: 0, expectedChunks: 0, alreadyIndexedCount: 0 },
    [AiEntityType.PUBLICATION]: { totalInDb: 0, eligibleCount: 0, excludedCount: 0, expectedChunks: 0, alreadyIndexedCount: 0 },
    [AiEntityType.JOURNAL_ISSUE]: { totalInDb: 0, eligibleCount: 0, excludedCount: 0, expectedChunks: 0, alreadyIndexedCount: 0 },
    [AiEntityType.SITE_CONTENT]: { totalInDb: 0, eligibleCount: 0, excludedCount: 0, expectedChunks: 0, alreadyIndexedCount: 0 }
  };

  const existingChunks = await prisma.aiContentChunk.findMany({
    where: {
      status: AiChunkStatus.INDEXED,
      embeddingModel: config.AI_EMBEDDING_MODEL,
      embeddingVersion: config.AI_EMBEDDING_VERSION,
      embeddingDimensions: config.AI_EMBEDDING_DIMENSIONS,
      chunkingVersion: config.AI_CHUNKING_VERSION
    },
    select: {
      entityType: true,
      entityId: true,
      checksumSha256: true
    },
    distinct: ["entityType", "entityId"]
  });

  const existingMap = new Map<string, string>();
  for (const ch of existingChunks) {
    existingMap.set(`${ch.entityType}:${ch.entityId}`, ch.checksumSha256);
  }

  const items: EligibleEntitySummary[] = [];

  const registerItem = (
    entityType: AiEntityType,
    entityId: string,
    title: string,
    slug: string,
    canonicalUrl: string,
    rawText: string,
    publishedAt: Date | null
  ) => {
    const chunks = createEntityChunks({
      entityType,
      entityId,
      title,
      slug,
      canonicalUrl,
      rawText,
      sourcePublishedAt: publishedAt,
      maxTokens: config.AI_CHUNK_SIZE
    });
    if (chunks.length === 0) return;

    const fullChecksum = computeSha256(
      `${config.AI_EMBEDDING_MODEL}:${config.AI_EMBEDDING_VERSION}:${config.AI_CHUNKING_VERSION}:${chunks[0].checksumSha256}`
    );
    const alreadyIndexed = existingMap.get(`${entityType}:${entityId}`) === fullChecksum;

    byType[entityType].eligibleCount++;
    byType[entityType].expectedChunks += chunks.length;
    if (alreadyIndexed) {
      byType[entityType].alreadyIndexedCount++;
    }

    items.push({
      entityType,
      entityId,
      title,
      canonicalUrl,
      expectedChunks: chunks.length,
      contentChecksum: fullChecksum,
      alreadyIndexed
    });
  };

  const [totalPersp, pubPersp] = await Promise.all([
    prisma.perspective.count(),
    prisma.perspective.findMany({
      where: {
        status: ContentStatus.PUBLISHED,
        publishedAt: { not: null, lte: now }
      },
      select: { id: true, title: true, slug: true, excerpt: true, contentHtml: true, publishedAt: true }
    })
  ]);
  byType[AiEntityType.PERSPECTIVE].totalInDb = totalPersp;
  for (const p of pubPersp) {
    registerItem(
      AiEntityType.PERSPECTIVE,
      p.id,
      p.title,
      p.slug,
      getCanonicalUrl(`/perspectives/${p.slug}`),
      `${p.excerpt}\n\n${p.contentHtml || ""}`,
      p.publishedAt
    );
  }
  byType[AiEntityType.PERSPECTIVE].excludedCount = totalPersp - byType[AiEntityType.PERSPECTIVE].eligibleCount;

  const [totalProg, pubProg] = await Promise.all([
    prisma.program.count(),
    prisma.program.findMany({
      where: { status: ContentStatus.PUBLISHED },
      select: { id: true, title: true, slug: true, subtitle: true, description: true, category: true, updatedAt: true }
    })
  ]);
  byType[AiEntityType.PROGRAM].totalInDb = totalProg;
  for (const pr of pubProg) {
    registerItem(
      AiEntityType.PROGRAM,
      pr.id,
      pr.title,
      pr.slug,
      getCanonicalUrl(`/programs/${pr.slug}`),
      `${pr.category}\n${pr.subtitle || ""}\n\n${pr.description}`,
      pr.updatedAt
    );
  }
  byType[AiEntityType.PROGRAM].excludedCount = totalProg - byType[AiEntityType.PROGRAM].eligibleCount;

  const [totalEv, pubEv] = await Promise.all([
    prisma.programEvent.count(),
    prisma.programEvent.findMany({
      where: {
        status: ContentStatus.PUBLISHED,
        publishedAt: { not: null, lte: now },
        OR: [{ programId: null }, { program: { status: ContentStatus.PUBLISHED } }]
      },
      select: {
        id: true,
        title: true,
        slug: true,
        summary: true,
        locationName: true,
        descriptionHtml: true,
        publishedAt: true,
        startDateTime: true
      }
    })
  ]);
  byType[AiEntityType.PROGRAM_EVENT].totalInDb = totalEv;
  for (const ev of pubEv) {
    registerItem(
      AiEntityType.PROGRAM_EVENT,
      ev.id,
      ev.title,
      ev.slug,
      getCanonicalUrl(`/events/${ev.slug}`),
      `${ev.summary}\n${ev.locationName || ""}\n${ev.descriptionHtml || ""}`,
      ev.publishedAt || ev.startDateTime
    );
  }
  byType[AiEntityType.PROGRAM_EVENT].excludedCount = totalEv - byType[AiEntityType.PROGRAM_EVENT].eligibleCount;

  const [totalPub, pubPub] = await Promise.all([
    prisma.publication.count(),
    prisma.publication.findMany({
      where: {
        status: PublicationStatus.PUBLISHED,
        OR: [
          { publishedAt: { not: null, lte: now } },
          { publishedAt: null, publicationDate: { not: null, lte: now } }
        ]
      },
      select: { id: true, title: true, slug: true, abstract: true, description: true, publishedAt: true, publicationDate: true }
    })
  ]);
  byType[AiEntityType.PUBLICATION].totalInDb = totalPub;
  for (const pub of pubPub) {
    registerItem(
      AiEntityType.PUBLICATION,
      pub.id,
      pub.title,
      pub.slug,
      getCanonicalUrl(`/research/${pub.slug}`),
      `${pub.abstract}\n\n${pub.description || ""}`,
      pub.publishedAt || pub.publicationDate
    );
  }
  byType[AiEntityType.PUBLICATION].excludedCount = totalPub - byType[AiEntityType.PUBLICATION].eligibleCount;

  const [totalIssue, pubIssue] = await Promise.all([
    prisma.journalIssue.count(),
    prisma.journalIssue.findMany({
      where: {
        status: JournalStatus.PUBLISHED,
        journal: { status: JournalStatus.PUBLISHED }
      },
      select: {
        id: true,
        volume: true,
        issue: true,
        title: true,
        description: true,
        publishedAt: true,
        updatedAt: true,
        journal: { select: { slug: true, title: true } }
      }
    })
  ]);
  byType[AiEntityType.JOURNAL_ISSUE].totalInDb = totalIssue;
  for (const iss of pubIssue) {
    registerItem(
      AiEntityType.JOURNAL_ISSUE,
      iss.id,
      `${iss.journal.title} - Vol. ${iss.volume}, Issue ${iss.issue}: ${iss.title}`,
      iss.journal.slug,
      getCanonicalUrl(`/journals/${iss.journal.slug}`),
      `${iss.description || ""}`,
      iss.publishedAt || iss.updatedAt
    );
  }
  byType[AiEntityType.JOURNAL_ISSUE].excludedCount = totalIssue - byType[AiEntityType.JOURNAL_ISSUE].eligibleCount;

  const [totalSc, pubSc] = await Promise.all([
    prisma.siteContent.count(),
    prisma.siteContent.findMany({
      where: {
        publishedVersion: { gt: 0 },
        publishedAt: { not: null, lte: now },
        group: { notIn: ["TEST", "test"] }
      },
      select: { id: true, key: true, group: true, description: true, publishedJson: true, publishedAt: true }
    })
  ]);
  byType[AiEntityType.SITE_CONTENT].totalInDb = totalSc;
  for (const sc of pubSc) {
    if (!sc.publishedJson) continue;
    const readable = extractReadableSiteContentText(sc.publishedJson);
    if (!readable) continue;
    const routePath =
      sc.group === "about" || sc.key.startsWith("about.")
        ? "/about"
        : sc.group === "contact" || sc.key.startsWith("contact.")
          ? "/contact"
          : "/";
    registerItem(
      AiEntityType.SITE_CONTENT,
      sc.id,
      sc.description || sc.key,
      sc.key,
      getCanonicalUrl(routePath),
      readable,
      sc.publishedAt
    );
  }
  byType[AiEntityType.SITE_CONTENT].excludedCount = totalSc - byType[AiEntityType.SITE_CONTENT].eligibleCount;

  return {
    byType,
    totalEligible: items.length,
    totalExpectedChunks: items.reduce((sum, i) => sum + i.expectedChunks, 0),
    totalAlreadyIndexed: items.filter((i) => i.alreadyIndexed).length,
    items
  };
}

export async function enqueueEligiblePublicEntities(options?: {
  limit?: number;
}): Promise<{ enqueued: number; skippedAlreadyIndexed: number; report: DiscoveryReport }> {
  const report = await discoverEligiblePublicEntities();
  const pendingItems = report.items.filter((i) => !i.alreadyIndexed);
  const toQueue = typeof options?.limit === "number" ? pendingItems.slice(0, options.limit) : pendingItems;

  for (const item of toQueue) {
    await enqueueIndexingTask(prisma, {
      entityType: item.entityType,
      entityId: item.entityId,
      action: AiTaskAction.INDEX,
      checksumSha256: item.contentChecksum
    });
  }

  return {
    enqueued: toQueue.length,
    skippedAlreadyIndexed: report.totalAlreadyIndexed,
    report
  };
}

