import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

function applyEnvLocalOverrides() {
  const envLocalPath = path.resolve(process.cwd(), ".env.local");
  if (!existsSync(envLocalPath)) {
    throw new Error(".env.local is required for rehearsal indexing.");
  }
  const raw = readFileSync(envLocalPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
  if (!process.env.REHEARSAL_DATABASE_URL && process.env.DATABASE_URL) {
    process.env.REHEARSAL_DATABASE_URL = process.env.DATABASE_URL;
  }
  process.env.REHEARSAL_BRANCH_NAME = "rehearsal-phase810";
  process.env.REHEARSAL_PARENT_BRANCH_NAME = "production";
  if (!process.env.SITE_URL) {
    process.env.SITE_URL = "https://aipp.org.pk";
  }
}

function l2Norm(vec: number[]): number {
  let s = 0;
  for (let i = 0; i < vec.length; i++) s += vec[i] * vec[i];
  return Math.sqrt(s);
}

async function main() {
  applyEnvLocalOverrides();

  const { prisma } = await import("../src/lib/prisma");
  const { getVerifiedRehearsalDatabaseUrl, maskConnectionUrl } = await import("./phase8-safety-guard");
  const { getAiConfig, isAiEnabled, maskSecret, clearAiConfigCache } = await import("../src/lib/ai/config/env");
  const { clearProviderCache, getAiProvider } = await import("../src/lib/ai/providers/registry");
  const { discoverEligiblePublicEntities, enqueueEligiblePublicEntities } = await import("../src/lib/ai/indexing/sync");
  const { processAiIndexingBatch } = await import("../src/lib/ai/indexing/worker");
  const { searchContentChunksByVector } = await import("../src/lib/ai/vectorSearch");

  clearAiConfigCache();
  clearProviderCache();

  const conn = getVerifiedRehearsalDatabaseUrl();
  const cfg = getAiConfig();

  console.log("TARGET_HOST:", conn.host, maskConnectionUrl(conn.url));
  console.log("CONFIG:", {
    publicModel: cfg.AI_PUBLIC_MODEL,
    embeddingModel: cfg.AI_EMBEDDING_MODEL,
    embeddingVersion: cfg.AI_EMBEDDING_VERSION,
    dimensions: cfg.AI_EMBEDDING_DIMENSIONS,
    chunkingVersion: cfg.AI_CHUNKING_VERSION,
    indexingEnabled: cfg.AI_INDEXING_ENABLED,
    langsmithTracing: cfg.LANGSMITH_TRACING,
    geminiKey: maskSecret(cfg.GEMINI_API_KEY)
  });

  if (!cfg.AI_INDEXING_ENABLED || !isAiEnabled(cfg)) {
    throw new Error("Rehearsal indexing requires AI_INDEXING_ENABLED=true and valid GEMINI_API_KEY.");
  }

  const mode = process.argv[2] || "--dry-run";
  const discovery = await discoverEligiblePublicEntities();

  console.log("\n=== DRY-RUN DISCOVERY REPORT ===");
  console.log("By Type:", JSON.stringify(discovery.byType, null, 2));
  console.log("Total Eligible:", discovery.totalEligible);
  console.log("Expected Chunks:", discovery.totalExpectedChunks);
  console.log("Already Indexed:", discovery.totalAlreadyIndexed);

  if (mode === "--dry-run") {
    return;
  }

  const limitArg = process.argv.find((a) => a.startsWith("--limit="));
  const limit = limitArg ? parseInt(limitArg.slice(8), 10) : undefined;

  const enqueued = await enqueueEligiblePublicEntities({ limit });
  console.log("\nEnqueued Tasks:", enqueued.enqueued, "| Skipped Already Indexed:", enqueued.skippedAlreadyIndexed);

  let totalProcessed = 0;
  let totalSucceeded = 0;
  let totalFailed = 0;
  let totalSkipped = 0;

  while (true) {
    const batch = await processAiIndexingBatch({ batchSize: cfg.AI_INDEXING_BATCH_SIZE });
    if (batch.processed === 0) break;
    totalProcessed += batch.processed;
    totalSucceeded += batch.succeeded;
    totalFailed += batch.failed;
    totalSkipped += batch.skipped;
    console.log("Batch Summary:", batch);
  }

  console.log("\nIndexing Execution Totals:", { totalProcessed, totalSucceeded, totalFailed, totalSkipped });

  const vecRows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      entityType: string;
      title: string;
      embeddingModel: string;
      embeddingVersion: string;
      embeddingDimensions: number;
      chunkingVersion: string;
      status: string;
      vecText: string;
    }>
  >(
    `SELECT "id", "entityType"::text, "title", "embeddingModel", "embeddingVersion", "embeddingDimensions", "chunkingVersion", "status"::text, "embedding"::text AS "vecText" FROM "AiContentChunk" WHERE "embedding" IS NOT NULL`
  );

  let minNorm = Infinity;
  let maxNorm = 0;
  for (const r of vecRows) {
    const nums = r.vecText
      .replace(/^\[|\]$/g, "")
      .split(",")
      .map(Number);
    if (nums.length !== 768) {
      throw new Error(`Invalid vector dimension ${nums.length} on chunk ${r.id}`);
    }
    const norm = l2Norm(nums);
    if (norm < minNorm) minNorm = norm;
    if (norm > maxNorm) maxNorm = norm;
    if (Math.abs(norm - 1.0) > 1e-4) {
      throw new Error(`Vector on chunk ${r.id} is not L2 normalized: ${norm}`);
    }
  }

  console.log("Vector Integrity Verified:", {
    totalIndexedChunks: vecRows.length,
    dimensions: vecRows.length > 0 ? 768 : 0,
    minL2Norm: vecRows.length > 0 ? Number(minNorm.toFixed(6)) : null,
    maxL2Norm: vecRows.length > 0 ? Number(maxNorm.toFixed(6)) : null
  });

  if (vecRows.length > 0) {
    const provider = getAiProvider("gemini");
    const qEmb = await provider.generateEmbeddings(["Athena Institute founder and multilateral diplomacy"]);
    const hits = await searchContentChunksByVector(qEmb.embeddings[0], 4, 0.25);
    console.log(
      "HNSW Sample Search Hits:",
      hits.map((h) => ({ title: h.title, entityType: h.entityType, similarity: h.similarity, url: h.canonicalUrl }))
    );
  }

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
