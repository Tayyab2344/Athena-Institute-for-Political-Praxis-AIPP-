import { ContentStatus, PublicationStatus, JournalStatus, AiEntityType, AiTaskAction } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { VectorSearchResult, VerificationResult } from "./types";
import { enqueueIndexingTask } from "./outbox";

export async function verifyContentChunks(
  candidates: VectorSearchResult[]
): Promise<VerificationResult> {
  if (candidates.length === 0) {
    return { validChunks: [], staleChunkIds: [] };
  }

  const now = new Date();

  const groupedIds: Record<AiEntityType, Set<string>> = {
    [AiEntityType.PERSPECTIVE]: new Set(),
    [AiEntityType.PROGRAM]: new Set(),
    [AiEntityType.PROGRAM_EVENT]: new Set(),
    [AiEntityType.PUBLICATION]: new Set(),
    [AiEntityType.JOURNAL_ISSUE]: new Set(),
    [AiEntityType.SITE_CONTENT]: new Set()
  };

  for (const c of candidates) {
    groupedIds[c.entityType]?.add(c.entityId);
  }

  const validEntityIds = new Set<string>();

  const perspectiveIds = Array.from(groupedIds[AiEntityType.PERSPECTIVE]);
  if (perspectiveIds.length > 0) {
    const verifiedPerspectives = await prisma.perspective.findMany({
      where: {
        id: { in: perspectiveIds },
        status: ContentStatus.PUBLISHED,
        publishedAt: { not: null, lte: now }
      },
      select: { id: true }
    });
    for (const p of verifiedPerspectives) validEntityIds.add(p.id);
  }

  const programIds = Array.from(groupedIds[AiEntityType.PROGRAM]);
  if (programIds.length > 0) {
    const verifiedPrograms = await prisma.program.findMany({
      where: {
        id: { in: programIds },
        status: ContentStatus.PUBLISHED
      },
      select: { id: true }
    });
    for (const p of verifiedPrograms) validEntityIds.add(p.id);
  }

  const eventIds = Array.from(groupedIds[AiEntityType.PROGRAM_EVENT]);
  if (eventIds.length > 0) {
    const verifiedEvents = await prisma.programEvent.findMany({
      where: {
        id: { in: eventIds },
        status: ContentStatus.PUBLISHED,
        OR: [
          { programId: null },
          { program: { status: ContentStatus.PUBLISHED } }
        ]
      },
      select: { id: true, isVirtualUrlPrivate: true, virtualMeetingUrl: true }
    });
    for (const e of verifiedEvents) validEntityIds.add(e.id);
  }

  const publicationIds = Array.from(groupedIds[AiEntityType.PUBLICATION]);
  if (publicationIds.length > 0) {
    const verifiedPublications = await prisma.publication.findMany({
      where: {
        id: { in: publicationIds },
        status: PublicationStatus.PUBLISHED,
        OR: [
          { publishedAt: { not: null, lte: now } },
          { publicationDate: { not: null, lte: now } }
        ]
      },
      select: { id: true }
    });
    for (const pub of verifiedPublications) validEntityIds.add(pub.id);
  }

  const journalIssueIds = Array.from(groupedIds[AiEntityType.JOURNAL_ISSUE]);
  if (journalIssueIds.length > 0) {
    const verifiedIssues = await prisma.journalIssue.findMany({
      where: {
        id: { in: journalIssueIds },
        status: JournalStatus.PUBLISHED,
        journal: { status: JournalStatus.PUBLISHED }
      },
      select: { id: true }
    });
    for (const issue of verifiedIssues) validEntityIds.add(issue.id);
  }

  const siteContentIds = Array.from(groupedIds[AiEntityType.SITE_CONTENT]);
  if (siteContentIds.length > 0) {
    const verifiedSiteContents = await prisma.siteContent.findMany({
      where: {
        id: { in: siteContentIds },
        publishedVersion: { gt: 0 }
      },
      select: { id: true }
    });
    for (const sc of verifiedSiteContents) validEntityIds.add(sc.id);
  }

  const validChunks: VectorSearchResult[] = [];
  const staleChunkIds: string[] = [];
  const staleEntities = new Map<string, { entityType: AiEntityType; entityId: string }>();

  for (const c of candidates) {
    if (validEntityIds.has(c.entityId)) {
      validChunks.push(c);
    } else {
      staleChunkIds.push(c.id);
      staleEntities.set(`${c.entityType}:${c.entityId}`, {
        entityType: c.entityType,
        entityId: c.entityId
      });
    }
  }

  if (staleEntities.size > 0) {
    await Promise.allSettled(
      Array.from(staleEntities.values()).map((entry) =>
        enqueueIndexingTask(prisma, {
          entityType: entry.entityType,
          entityId: entry.entityId,
          action: AiTaskAction.PURGE
        })
      )
    );
  }

  return { validChunks, staleChunkIds };
}

