import assert from "assert";
import { AiEntityType, AiTaskAction, AiTaskStatus, ContentStatus } from "@prisma/client";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";
import { computeSha256, stripHtmlTags, chunkText, createEntityChunks } from "../src/lib/ai/chunking";
import { verifyContentChunks } from "../src/lib/ai/verification";
import { validateModelCitations } from "../src/lib/ai/citation";
import { GroundedSource, VectorSearchResult } from "../src/lib/ai/types";

async function runTestSuite() {
  establishRehearsalDatabaseEnv();
  const [{ PrismaClient }, { enqueueIndexingTask, claimPendingTasks, completeTask, failTask, purgeEntityChunks }] =
    await Promise.all([
      import("@prisma/client"),
      import("../src/lib/ai/outbox"),
    ]);
  const prisma = new PrismaClient();
  try {
    console.log("=== Phase 8.6.1 AI Foundation & Retrieval Test Suite ===");

  console.log("[Test 1] Semantic Chunking & SHA-256 Checksum Engine");
  const rawHtml = "<h2>Diplomatic Foundations</h2><p>The Athena Institute prioritizes strategic simulation.</p><p>Regional policy requires empirical rigor.</p>";
  const stripped = stripHtmlTags(rawHtml);
  assert.ok(stripped.includes("Diplomatic Foundations"));
  assert.ok(!stripped.includes("<p>"));
  assert.ok(!stripped.includes("<h2>"));

  const checksum1 = computeSha256(stripped);
  const checksum2 = computeSha256(stripped);
  assert.strictEqual(checksum1, checksum2);

  const chunks = createEntityChunks({
    entityType: AiEntityType.PERSPECTIVE,
    entityId: "test-perspective-01",
    title: "Diplomatic Foundations",
    slug: "diplomatic-foundations",
    canonicalUrl: "https://aipp.org.pk/perspectives/diplomatic-foundations",
    rawText: rawHtml,
    sectionHeading: "Policy Analysis"
  });
  assert.ok(chunks.length >= 1);
  assert.strictEqual(chunks[0].entityType, AiEntityType.PERSPECTIVE);
  assert.strictEqual(chunks[0].entityId, "test-perspective-01");
  assert.strictEqual(chunks[0].checksumSha256, checksum1);
  assert.ok(chunks[0].textContent.includes("[Diplomatic Foundations - Policy Analysis]"));
  console.log("  PASS: Semantic chunking, contextual prefixes, and checksums verified.");

  console.log("[Test 2] Transactional Outbox Idempotency & Queue Claiming");
  const task1 = await enqueueIndexingTask(prisma, {
    entityType: AiEntityType.PERSPECTIVE,
    entityId: "test-entity-outbox-01",
    action: AiTaskAction.INDEX,
    checksumSha256: checksum1
  });
  assert.ok(task1.id);
  assert.strictEqual(task1.status, AiTaskStatus.PENDING);

  const task2 = await enqueueIndexingTask(prisma, {
    entityType: AiEntityType.PERSPECTIVE,
    entityId: "test-entity-outbox-01",
    action: AiTaskAction.INDEX,
    checksumSha256: checksum1
  });
  assert.strictEqual(task1.id, task2.id);

  const claimedTasks = await claimPendingTasks(10);
  assert.ok(claimedTasks.some((t) => t.id === task1.id));
  const claimedTask = claimedTasks.find((t) => t.id === task1.id)!;
  assert.strictEqual(claimedTask.status, AiTaskStatus.PROCESSING);

  await completeTask(task1.id);
  const verifiedCompleted = await prisma.aiIndexingTask.findUnique({ where: { id: task1.id } });
  assert.strictEqual(verifiedCompleted?.status, AiTaskStatus.COMPLETED);

  await prisma.aiIndexingTask.delete({ where: { id: task1.id } });
  console.log("  PASS: Outbox task deduplication, locking, and completion verified.");

  console.log("[Test 3] Two-Tier Real-Time Publication Verification Engine");
  const testCandidateValid: VectorSearchResult = {
    id: "chunk-valid-01",
    entityType: AiEntityType.PERSPECTIVE,
    entityId: "non-existent-draft-id",
    title: "Draft Perspective",
    slug: "draft-perspective",
    canonicalUrl: "https://aipp.org.pk/perspectives/draft-perspective",
    sectionHeading: null,
    textContent: "Unpublished draft text",
    similarity: 0.88
  };

  const verificationResult = await verifyContentChunks([testCandidateValid]);
  assert.strictEqual(verificationResult.validChunks.length, 0);
  assert.strictEqual(verificationResult.staleChunkIds.length, 1);
  assert.strictEqual(verificationResult.staleChunkIds[0], "chunk-valid-01");

  const purgeTasks = await prisma.aiIndexingTask.findMany({
    where: { entityId: "non-existent-draft-id", action: AiTaskAction.PURGE }
  });
  assert.ok(purgeTasks.length >= 1);
  await prisma.aiIndexingTask.deleteMany({ where: { entityId: "non-existent-draft-id" } });
  console.log("  PASS: Stale and draft vector candidates rejected and queued for purge.");

  console.log("[Test 4] Server-Side Citation Validation & Quarantine Engine");
  const sampleSources: GroundedSource[] = [
    {
      sourceId: "SOURCE-1",
      entityType: AiEntityType.PERSPECTIVE,
      entityId: "persp-01",
      title: "Strategic Action Simulation",
      canonicalUrl: "https://aipp.org.pk/perspectives/strategic-action-simulation",
      snippet: "AIPP conducts high-level diplomatic simulations."
    },
    {
      sourceId: "SOURCE-2",
      entityType: AiEntityType.PUBLICATION,
      entityId: "pub-01",
      title: "Regional Security Report",
      canonicalUrl: "https://aipp.org.pk/research/regional-security-report",
      snippet: "Research report on regional multilateral governance."
    }
  ];

  const rawModelResponse = "AIPP develops strategic action simulations [SOURCE-1] and analyzes multilateral frameworks [SOURCE-2]. It also consulted fake sources [SOURCE-99] and external links https://unverified-third-party.org/fake.";
  const citationResult = validateModelCitations(rawModelResponse, sampleSources);

  assert.strictEqual(citationResult.validCitations.length, 2);
  assert.strictEqual(citationResult.validCitations[0].sourceId, "SOURCE-1");
  assert.strictEqual(citationResult.validCitations[1].sourceId, "SOURCE-2");
  assert.ok(citationResult.cleanText.includes("[1]"));
  assert.ok(citationResult.cleanText.includes("[2]"));
  assert.ok(!citationResult.cleanText.includes("[SOURCE-99]"));
  assert.ok(!citationResult.cleanText.includes("unverified-third-party.org"));

  const groupedCitationResult = validateModelCitations(
    "Combined findings [SOURCE-1, SOURCE-2, SOURCE-99].",
    sampleSources
  );
  assert.strictEqual(groupedCitationResult.validCitations.length, 2);
  assert.ok(groupedCitationResult.cleanText.includes("[1] [2]"));
  assert.ok(!groupedCitationResult.cleanText.includes("SOURCE-"));

  const sameUrlResult = validateModelCitations(
    "Section A [SOURCE-1] and Section B [SOURCE-3].",
    [
      sampleSources[0],
      {
        sourceId: "SOURCE-3",
        entityType: AiEntityType.PERSPECTIVE,
        entityId: "persp-01",
        title: "Strategic Action Details",
        canonicalUrl: sampleSources[0].canonicalUrl,
        snippet: "Another chunk from the same canonical page."
      }
    ]
  );
  assert.strictEqual(sameUrlResult.validCitations.length, 1);
  assert.ok(sameUrlResult.cleanText.includes("Section A [1] and Section B [1]."));
  console.log("  PASS: Hallucinated citations and unverified external links quarantined.");

  console.log("[Test 5] Database Model & pgvector Table Verification");
  const testChunk = await prisma.aiContentChunk.create({
    data: {
      entityType: AiEntityType.SITE_CONTENT,
      entityId: "test-sc-01",
      chunkIndex: 0,
      title: "About AIPP",
      slug: "about",
      canonicalUrl: "https://aipp.org.pk/about",
      textContent: "AIPP institutional overview",
      checksumSha256: computeSha256("AIPP institutional overview")
    }
  });
  assert.ok(testChunk.id);
  assert.strictEqual(testChunk.embeddingDimensions, 768);

  const testLog = await prisma.aiInteractionLog.create({
    data: {
      requestId: `test_req_${Date.now()}`,
      interface: "PUBLIC_ASSISTANT",
      action: "chat",
      promptTokens: 120,
      responseTokens: 45,
      latencyMs: 310,
      provider: "gemini",
      model: "gemini-3.8-flash",
      estimatedCostUsd: 0.000450
    }
  });
  assert.ok(testLog.id);
  assert.strictEqual(testLog.estimatedCostUsd.toString(), "0.00045");

  await prisma.aiContentChunk.delete({ where: { id: testChunk.id } });
  await prisma.aiInteractionLog.delete({ where: { id: testLog.id } });
  console.log("  PASS: AiContentChunk, AiIndexingTask, and AiInteractionLog models operational.");

  console.log("[Test 6] Database Baseline Data Preservation Audit");
  const adminUsers = await prisma.adminUser.count();
  const inquiries = await prisma.contactInquiry.count();
  const notes = await prisma.inquiryNote.count();
  const activities = await prisma.inquiryActivity.count();
  const outbox = await prisma.emailOutbox.count();
  const rateLimits = await prisma.rateLimitRecord.count();
  const totalPersistent = adminUsers + inquiries + notes + activities + outbox + rateLimits;

  assert.strictEqual(adminUsers, 4);
  assert.strictEqual(inquiries, 160);
  assert.strictEqual(notes, 5);
  assert.strictEqual(activities, 148);
  assert.strictEqual(outbox, 3);
  assert.strictEqual(rateLimits, 20);
  assert.strictEqual(totalPersistent, 340);
  console.log("  PASS: 100% preservation verified across all 340 baseline records.");

  console.log("\n========================================");
  console.log("ALL 6/6 PHASE 8.6.1 TESTS PASSED SUCCESSFULLY!");
  console.log("========================================\n");
  } finally {
    await prisma.$disconnect();
  }
}

runTestSuite()
  .catch((err) => {
    console.error("Test Suite Failed:", err);
    process.exit(1);
  });

