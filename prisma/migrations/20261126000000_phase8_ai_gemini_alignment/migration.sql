DROP INDEX IF EXISTS "ai_content_chunk_embedding_hnsw_idx";

UPDATE "AiContentChunk"
  SET "embedding" = NULL,
      "status" = 'STALE'
  WHERE "embedding" IS NOT NULL
     OR "embeddingDimensions" != 768
     OR "embeddingModel" != 'gemini-embedding-001';

ALTER TABLE "AiContentChunk"
  ALTER COLUMN "embedding" TYPE vector(768) USING NULL,
  ALTER COLUMN "embeddingModel" SET DEFAULT 'gemini-embedding-001',
  ALTER COLUMN "embeddingDimensions" SET DEFAULT 768;

ALTER TABLE "AiInteractionLog"
  ALTER COLUMN "provider" SET DEFAULT 'gemini';

CREATE INDEX IF NOT EXISTS "ai_content_chunk_embedding_hnsw_idx"
  ON "AiContentChunk" USING hnsw ("embedding" vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

