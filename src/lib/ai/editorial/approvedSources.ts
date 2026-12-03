import { AiEntityType, ContentStatus, JournalStatus, PublicationStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSiteUrl } from "@/lib/seo/siteUrl";
import { extractTextFromProseMirror } from "@/lib/perspectives/content";
import { extractReadableSiteContentText } from "@/lib/ai/indexing/sync";
import { searchContentChunksByKeyword, searchContentChunksByVector } from "@/lib/ai/vectorSearch";
import { AiProviderAdapter } from "../providers/interfaces/AiProvider";
import { GroundedSource } from "../types";

export interface ApprovedSourceRef {
  entityType: "PUBLICATION" | "JOURNAL_ISSUE" | "PERSPECTIVE" | "PROGRAM" | "PROGRAM_EVENT" | "SITE_CONTENT";
  entityId: string;
}

export interface ApprovedSourcesLoadResult {
  sources: GroundedSource[];
  rejectedRefs: Array<ApprovedSourceRef & { reason: string }>;
}

async function loadExplicitApprovedRef(
  ref: ApprovedSourceRef,
  now: Date,
  siteUrl: string
): Promise<{ source: GroundedSource | null; reason?: string }> {
  switch (ref.entityType) {
    case "PUBLICATION": {
      const pub = await prisma.publication.findFirst({
        where: {
          id: ref.entityId,
          status: PublicationStatus.PUBLISHED,
          OR: [{ publishedAt: null }, { publishedAt: { lte: now } }]
        },
        select: {
          id: true,
          title: true,
          slug: true,
          abstract: true,
          description: true,
          type: true,
          year: true,
          doi: true,
          authors: {
            orderBy: { order: "asc" },
            select: {
              author: {
                select: {
                  name: true,
                  affiliation: true,
                  position: true
                }
              }
            }
          }
        }
      });
      if (!pub) {
        return { source: null, reason: "Publication not found or not published." };
      }
      const authorNames = pub.authors.map((a) => a.author.name).filter(Boolean).join(", ");
      const snippet = [
        `Title: ${pub.title}`,
        `Type: ${pub.type}${pub.year ? ` (${pub.year})` : ""}`,
        authorNames ? `Authors: ${authorNames}` : "",
        pub.doi ? `DOI: ${pub.doi}` : "",
        `Abstract: ${pub.abstract}`,
        pub.description || ""
      ]
        .filter(Boolean)
        .join("\n");

      return {
        source: {
          sourceId: "",
          entityType: AiEntityType.PUBLICATION,
          entityId: pub.id,
          title: pub.title,
          canonicalUrl: `${siteUrl}/research/${pub.slug}`,
          snippet
        }
      };
    }

    case "JOURNAL_ISSUE": {
      const issue = await prisma.journalIssue.findFirst({
        where: {
          id: ref.entityId,
          status: JournalStatus.PUBLISHED,
          OR: [{ publishedAt: null }, { publishedAt: { lte: now } }],
          journal: { status: JournalStatus.PUBLISHED }
        },
        select: {
          id: true,
          volume: true,
          issue: true,
          title: true,
          description: true,
          journal: {
            select: {
              title: true,
              slug: true
            }
          }
        }
      });
      if (!issue) {
        return { source: null, reason: "Journal issue or parent journal not published." };
      }
      const snippet = [
        `Journal: ${issue.journal.title}`,
        `Volume ${issue.volume}, Issue ${issue.issue}: ${issue.title}`,
        issue.description || ""
      ]
        .filter(Boolean)
        .join("\n");

      return {
        source: {
          sourceId: "",
          entityType: AiEntityType.JOURNAL_ISSUE,
          entityId: issue.id,
          title: `${issue.journal.title} — Vol. ${issue.volume}, Issue ${issue.issue}`,
          canonicalUrl: `${siteUrl}/journals/${issue.journal.slug}`,
          snippet
        }
      };
    }

    case "PERSPECTIVE": {
      const p = await prisma.perspective.findFirst({
        where: {
          id: ref.entityId,
          status: ContentStatus.PUBLISHED,
          publishedAt: { lte: now }
        },
        select: {
          id: true,
          title: true,
          slug: true,
          excerpt: true,
          contentJson: true,
          institutionalByline: true
        }
      });
      if (!p) {
        return { source: null, reason: "Perspective not found, draft, or future-dated." };
      }
      const body = extractTextFromProseMirror(p.contentJson).trim();
      const snippet = [p.title, p.institutionalByline || "", p.excerpt, body].filter(Boolean).join("\n\n");
      return {
        source: {
          sourceId: "",
          entityType: AiEntityType.PERSPECTIVE,
          entityId: p.id,
          title: p.title,
          canonicalUrl: `${siteUrl}/perspectives/${p.slug}`,
          snippet: snippet.slice(0, 4500)
        }
      };
    }

    case "PROGRAM": {
      const prog = await prisma.program.findFirst({
        where: {
          id: ref.entityId,
          status: ContentStatus.PUBLISHED
        },
        select: {
          id: true,
          title: true,
          slug: true,
          subtitle: true,
          description: true,
          category: true
        }
      });
      if (!prog) {
        return { source: null, reason: "Program not found or unpublished." };
      }
      const snippet = [prog.title, prog.category, prog.subtitle || "", prog.description]
        .filter(Boolean)
        .join("\n");
      return {
        source: {
          sourceId: "",
          entityType: AiEntityType.PROGRAM,
          entityId: prog.id,
          title: prog.title,
          canonicalUrl: `${siteUrl}/programs/${prog.slug}`,
          snippet
        }
      };
    }

    case "PROGRAM_EVENT": {
      const ev = await prisma.programEvent.findFirst({
        where: {
          id: ref.entityId,
          status: ContentStatus.PUBLISHED,
          OR: [{ publishedAt: null }, { publishedAt: { lte: now } }],
          AND: [
            {
              OR: [
                { programId: null },
                { program: { status: ContentStatus.PUBLISHED } }
              ]
            }
          ]
        },
        select: {
          id: true,
          title: true,
          slug: true,
          summary: true,
          descriptionJson: true,
          format: true,
          locationName: true,
          startDateTime: true,
          endDateTime: true
        }
      });
      if (!ev) {
        return { source: null, reason: "Program event not found, draft, future-dated, or parent program unpublished." };
      }
      const desc = extractTextFromProseMirror(ev.descriptionJson).trim();
      const snippet = [
        ev.title,
        ev.summary,
        ev.locationName ? `Location: ${ev.locationName}` : "",
        `Format: ${ev.format}`,
        desc
      ]
        .filter(Boolean)
        .join("\n");
      return {
        source: {
          sourceId: "",
          entityType: AiEntityType.PROGRAM_EVENT,
          entityId: ev.id,
          title: ev.title,
          canonicalUrl: `${siteUrl}/events/${ev.slug}`,
          snippet: snippet.slice(0, 4500)
        }
      };
    }

    case "SITE_CONTENT": {
      const sc = await prisma.siteContent.findFirst({
        where: {
          id: ref.entityId,
          publishedVersion: { gt: 0 },
          publishedAt: { lte: now },
          group: { notIn: ["TEST", "test"] }
        },
        select: {
          id: true,
          key: true,
          description: true,
          publishedJson: true
        }
      });
      if (!sc || !sc.publishedJson) {
        return { source: null, reason: "Site content not published or excluded." };
      }
      const extracted = extractReadableSiteContentText(sc.publishedJson);
      if (!extracted) {
        return { source: null, reason: "Published site content has no extractable text." };
      }
      const canonicalUrl = sc.key.startsWith("about") ? `${siteUrl}/about` : siteUrl;
      return {
        source: {
          sourceId: "",
          entityType: AiEntityType.SITE_CONTENT,
          entityId: sc.id,
          title: sc.description || sc.key,
          canonicalUrl,
          snippet: extracted.slice(0, 4500)
        }
      };
    }

    default:
      return { source: null, reason: "Unsupported source entity type." };
  }
}

export async function loadApprovedPublicSources(options: {
  sourceRefs?: ApprovedSourceRef[];
  topicQuery?: string;
  provider?: AiProviderAdapter;
}): Promise<ApprovedSourcesLoadResult> {
  const now = new Date();
  const siteUrl = getSiteUrl();
  const sources: GroundedSource[] = [];
  const rejectedRefs: Array<ApprovedSourceRef & { reason: string }> = [];
  const seenKeys = new Set<string>();

  if (options.sourceRefs && options.sourceRefs.length > 0) {
    for (const ref of options.sourceRefs) {
      const dedupeKey = `${ref.entityType}:${ref.entityId}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      const loaded = await loadExplicitApprovedRef(ref, now, siteUrl);
      if (loaded.source) {
        sources.push({
          ...loaded.source,
          sourceId: `SOURCE-${sources.length + 1}`
        });
      } else {
        rejectedRefs.push({
          ...ref,
          reason: loaded.reason || "Source is not approved or published."
        });
      }
    }
  }

  if (options.topicQuery && options.topicQuery.trim().length >= 3 && sources.length < 6) {
    const remainingSlots = 6 - sources.length;
    let retrievedChunks: Awaited<ReturnType<typeof searchContentChunksByKeyword>> = [];

    if (options.provider) {
      try {
        const embResult = await options.provider.generateEmbeddings([options.topicQuery.trim()]);
        const queryVec = embResult.embeddings[0];
        if (queryVec && queryVec.length > 0) {
          retrievedChunks = await searchContentChunksByVector(queryVec, remainingSlots, 0.28);
        }
      } catch {
        retrievedChunks = [];
      }
    }

    if (retrievedChunks.length === 0) {
      retrievedChunks = await searchContentChunksByKeyword(options.topicQuery.trim(), remainingSlots);
    }

    for (const chunk of retrievedChunks) {
      const dedupeKey = `${chunk.entityType}:${chunk.entityId}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      sources.push({
        sourceId: `SOURCE-${sources.length + 1}`,
        entityType: chunk.entityType,
        entityId: chunk.entityId,
        title: chunk.title,
        canonicalUrl: chunk.canonicalUrl,
        snippet: chunk.textContent.slice(0, 3000)
      });
      if (sources.length >= 6) break;
    }
  }

  return {
    sources,
    rejectedRefs
  };
}
