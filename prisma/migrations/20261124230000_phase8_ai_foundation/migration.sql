CREATE EXTENSION IF NOT EXISTS vector;

CREATE TYPE "AiEntityType" AS ENUM ('PERSPECTIVE', 'PROGRAM', 'PROGRAM_EVENT', 'PUBLICATION', 'JOURNAL_ISSUE', 'SITE_CONTENT');

CREATE TYPE "AiChunkStatus" AS ENUM ('PENDING', 'INDEXED', 'STALE', 'PURGED');

CREATE TYPE "AiTaskAction" AS ENUM ('INDEX', 'PURGE');

CREATE TYPE "AiTaskStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

CREATE TABLE "AiContentChunk" (
    "id" TEXT NOT NULL,
    "entityType" "AiEntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "canonicalUrl" TEXT NOT NULL,
    "sectionHeading" TEXT,
    "textContent" TEXT NOT NULL,
    "tokenCount" INTEGER NOT NULL DEFAULT 0,
    "checksumSha256" TEXT NOT NULL,
    "embedding" vector(1536),
    "status" "AiChunkStatus" NOT NULL DEFAULT 'PENDING',
    "embeddingModel" TEXT NOT NULL DEFAULT 'text-embedding-3-small',
    "embeddingVersion" TEXT NOT NULL DEFAULT 'v1.0',
    "embeddingDimensions" INTEGER NOT NULL DEFAULT 1536,
    "chunkingVersion" TEXT NOT NULL DEFAULT 'v1.0-semantic-md',
    "sourcePublishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AiContentChunk_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AiIndexingTask" (
    "id" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "entityType" "AiEntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" "AiTaskAction" NOT NULL DEFAULT 'INDEX',
    "status" "AiTaskStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "scheduledAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nextRetryAt" TIMESTAMPTZ(3),
    "lockedAt" TIMESTAMPTZ(3),
    "lockedBy" TEXT,
    "claimToken" TEXT,
    "completedAt" TIMESTAMPTZ(3),
    "failedAt" TIMESTAMPTZ(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AiIndexingTask_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AiInteractionLog" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "interface" TEXT NOT NULL,
    "adminUserId" TEXT,
    "clientIpHash" TEXT,
    "action" TEXT,
    "promptTokens" INTEGER NOT NULL DEFAULT 0,
    "responseTokens" INTEGER NOT NULL DEFAULT 0,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "provider" TEXT NOT NULL DEFAULT 'openai',
    "model" TEXT NOT NULL,
    "estimatedCostUsd" DECIMAL(10,6) NOT NULL DEFAULT 0.000000,
    "status" TEXT NOT NULL DEFAULT 'SUCCESS',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiInteractionLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AiContentChunk_entityType_entityId_chunkIndex_key" ON "AiContentChunk"("entityType", "entityId", "chunkIndex");

CREATE INDEX "AiContentChunk_entityType_entityId_idx" ON "AiContentChunk"("entityType", "entityId");

CREATE INDEX "AiContentChunk_status_idx" ON "AiContentChunk"("status");

CREATE INDEX "AiContentChunk_slug_idx" ON "AiContentChunk"("slug");

CREATE INDEX "AiContentChunk_checksumSha256_idx" ON "AiContentChunk"("checksumSha256");

CREATE INDEX "ai_content_chunk_embedding_hnsw_idx" ON "AiContentChunk" USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64);

CREATE UNIQUE INDEX "AiIndexingTask_idempotencyKey_key" ON "AiIndexingTask"("idempotencyKey");

CREATE INDEX "AiIndexingTask_status_scheduledAt_nextRetryAt_idx" ON "AiIndexingTask"("status", "scheduledAt", "nextRetryAt");

CREATE INDEX "AiIndexingTask_status_lockedAt_idx" ON "AiIndexingTask"("status", "lockedAt");

CREATE INDEX "AiIndexingTask_entityType_entityId_idx" ON "AiIndexingTask"("entityType", "entityId");

CREATE UNIQUE INDEX "AiInteractionLog_requestId_key" ON "AiInteractionLog"("requestId");

CREATE INDEX "AiInteractionLog_interface_createdAt_idx" ON "AiInteractionLog"("interface", "createdAt");

CREATE INDEX "AiInteractionLog_adminUserId_idx" ON "AiInteractionLog"("adminUserId");

CREATE INDEX "AiInteractionLog_createdAt_idx" ON "AiInteractionLog"("createdAt");

