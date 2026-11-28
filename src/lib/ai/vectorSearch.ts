import { Prisma, AiEntityType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { VectorSearchResult } from "./types";
import { verifyContentChunks } from "./verification";
import { getAiConfig } from "./config/env";
import { AiCapabilityError } from "./errors";

export async function searchContentChunksByVector(
  embeddingVector: number[],
  limit: number = 8,
  minSimilarity: number = 0.4
): Promise<VectorSearchResult[]> {
  if (!embeddingVector || embeddingVector.length === 0) {
    return [];
  }

  const config = getAiConfig();
  const expectedDimensions = config.AI_EMBEDDING_DIMENSIONS;
  const expectedModel = config.AI_EMBEDDING_MODEL;
  const expectedEmbeddingVersion = config.AI_EMBEDDING_VERSION;
  const expectedChunkingVersion = config.AI_CHUNKING_VERSION;

  if (embeddingVector.length !== expectedDimensions) {
    throw new AiCapabilityError(
      `Vector dimension mismatch: expected ${expectedDimensions}, received ${embeddingVector.length}`
    );
  }

  if (!config.AI_INDEXING_ENABLED) {
    return [];
  }

  const vectorString = `[${embeddingVector.join(",")}]`;

  const rawCandidates = await prisma.$queryRaw<
    Array<{
      id: string;
      entityType: AiEntityType;
      entityId: string;
      title: string;
      slug: string;
      canonicalUrl: string;
      sectionHeading: string | null;
      textContent: string;
      similarity: number;
    }>
  >(
    Prisma.sql`
      SELECT
        "id",
        "entityType",
        "entityId",
        "title",
        "slug",
        "canonicalUrl",
        "sectionHeading",
        "textContent",
        ROUND((1 - ("embedding" <=> ${vectorString}::vector))::numeric, 4)::float AS similarity
      FROM "AiContentChunk"
      WHERE "status" = 'INDEXED'
        AND "embedding" IS NOT NULL
        AND "embeddingModel" = ${expectedModel}
        AND "embeddingVersion" = ${expectedEmbeddingVersion}
        AND "embeddingDimensions" = ${expectedDimensions}
        AND "chunkingVersion" = ${expectedChunkingVersion}
        AND (1 - ("embedding" <=> ${vectorString}::vector)) >= ${minSimilarity}
      ORDER BY "embedding" <=> ${vectorString}::vector ASC
      LIMIT ${limit * 2}
    `
  );

  const verification = await verifyContentChunks(rawCandidates);
  return verification.validChunks.slice(0, limit);
}

export async function searchContentChunksByKeyword(
  keyword: string,
  limit: number = 6
): Promise<VectorSearchResult[]> {
  const sanitized = keyword.trim().replace(/[%_]/g, "");
  if (!sanitized || sanitized.length < 2) {
    return [];
  }

  const config = getAiConfig();
  const searchPattern = `%${sanitized}%`;

  const rawCandidates = await prisma.$queryRaw<
    Array<{
      id: string;
      entityType: AiEntityType;
      entityId: string;
      title: string;
      slug: string;
      canonicalUrl: string;
      sectionHeading: string | null;
      textContent: string;
      similarity: number;
    }>
  >(
    Prisma.sql`
      SELECT
        "id",
        "entityType",
        "entityId",
        "title",
        "slug",
        "canonicalUrl",
        "sectionHeading",
        "textContent",
        0.5::float AS similarity
      FROM "AiContentChunk"
      WHERE "status" = 'INDEXED'
        AND "embeddingModel" = ${config.AI_EMBEDDING_MODEL}
        AND "embeddingVersion" = ${config.AI_EMBEDDING_VERSION}
        AND "embeddingDimensions" = ${config.AI_EMBEDDING_DIMENSIONS}
        AND (
          "title" ILIKE ${searchPattern}
          OR "textContent" ILIKE ${searchPattern}
        )
      ORDER BY "createdAt" DESC
      LIMIT ${limit * 2}
    `
  );

  const verification = await verifyContentChunks(rawCandidates);
  return verification.validChunks.slice(0, limit);
}
