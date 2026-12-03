import assert from "node:assert/strict";

interface ParsedSseResult {
  requestId: string;
  tokensText: string;
  cleanText: string;
  sources: Array<{ sourceId: string; title: string; canonicalUrl: string }>;
  errorEvent: string | null;
}

async function consumeAssistantSse(stream: ReadableStream<Uint8Array>): Promise<ParsedSseResult> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let requestId = "";
  let tokensText = "";
  let cleanText = "";
  let sources: Array<{ sourceId: string; title: string; canonicalUrl: string }> = [];
  let errorEvent: string | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";
    for (const frame of frames) {
      if (!frame.trim()) continue;
      let eventName = "";
      let dataStr = "";
      for (const line of frame.split("\n")) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataStr += line.slice(5).trim();
        }
      }
      if (!dataStr) continue;
      const payload = JSON.parse(dataStr);
      if (eventName === "token" && typeof payload.text === "string") {
        tokensText += payload.text;
      } else if (eventName === "done") {
        requestId = payload.requestId ?? requestId;
        cleanText = typeof payload.cleanText === "string" ? payload.cleanText : tokensText;
        sources = Array.isArray(payload.sources) ? payload.sources : [];
      } else if (eventName === "error") {
        requestId = payload.requestId ?? requestId;
        errorEvent = payload.error ?? "Unknown SSE error";
      }
    }
  }

  return {
    requestId,
    tokensText,
    cleanText: cleanText || tokensText,
    sources,
    errorEvent
  };
}

async function main() {
  const { establishRehearsalDatabaseEnv, maskConnectionUrl } = await import("../scripts/phase8-safety-guard");
  const conn = establishRehearsalDatabaseEnv();
  if (!process.env.SITE_URL) {
    process.env.SITE_URL = "https://aipp.org.pk";
  }

  const { prisma } = await import("../src/lib/prisma");
  const { getAiConfig, clearAiConfigCache, maskSecret } = await import("../src/lib/ai/config/env");
  const { clearProviderCache } = await import("../src/lib/ai/providers/registry");
  const { createPublicAssistantStream } = await import("../src/lib/ai/orchestration/publicAssistant");
  const { discoverEligiblePublicEntities, enqueueEligiblePublicEntities } = await import("../src/lib/ai/indexing/sync");
  const { processAiIndexingBatch } = await import("../src/lib/ai/indexing/worker");
  const { enqueueIndexingTask } = await import("../src/lib/ai/outbox");
  const { searchContentChunksByVector } = await import("../src/lib/ai/vectorSearch");

  clearAiConfigCache();
  clearProviderCache();

  const cfg = getAiConfig();

  assert.equal(conn.host, "ep-young-shape-becmcu09-pooler.c-9.us-east-2.aws.neon.tech");
  assert.equal(cfg.AI_PUBLIC_MODEL, "gemini-3.5-flash-lite");
  assert.equal(cfg.AI_EMBEDDING_MODEL, "gemini-embedding-001");
  assert.equal(cfg.AI_EMBEDDING_DIMENSIONS, 768);
  assert.equal(cfg.AI_INDEXING_ENABLED, true);
  assert.equal(cfg.LANGSMITH_TRACING, false);

  console.log("LIVE_RAG_TARGET:", conn.host, maskConnectionUrl(conn.url), maskSecret(cfg.GEMINI_API_KEY));

  const getBaselineCounts = async () => {
    const [adminUsers, rateLimits, inquiries, notes, activities, outbox, chunks, logs] = await Promise.all([
      prisma.adminUser.count(),
      prisma.rateLimitRecord.count(),
      prisma.contactInquiry.count(),
      prisma.inquiryNote.count(),
      prisma.inquiryActivity.count(),
      prisma.emailOutbox.count(),
      prisma.aiContentChunk.count(),
      prisma.aiInteractionLog.count()
    ]);
    return { adminUsers, rateLimits, inquiries, notes, activities, outbox, chunks, logs };
  };

  const preCounts = await getBaselineCounts();
  assert.equal(preCounts.chunks, 24, "Expected 24 indexed rehearsal chunks before RAG suite");

  const indexedUrlRows = await prisma.aiContentChunk.findMany({
    where: { status: "INDEXED" },
    select: { canonicalUrl: true, title: true }
  });
  const validIndexedUrlSet = new Set(indexedUrlRows.map((r) => r.canonicalUrl));

  const ts = Date.now();
  let tempDraftProgramId: string | null = null;
  let tempNestedDraftEventId: string | null = null;
  let tempFuturePerspectiveId: string | null = null;
  let tempPublishedEventId: string | null = null;
  const createdTempIds: string[] = [];

  try {
    const runRagQuery = async (label: string, query: string) => {
      const { stream, requestId } = await createPublicAssistantStream({
        messages: [{ role: "user", content: query }],
        clientIpHash: `live-rag-eval-${ts}`
      });
      const parsed = await consumeAssistantSse(stream);
      assert.equal(parsed.errorEvent, null, `[${label}] Unexpected SSE error: ${parsed.errorEvent}`);
      assert.ok(parsed.cleanText.trim().length > 20, `[${label}] Empty response text`);
      assert.ok(!/\[SOURCE-[a-zA-Z0-9_-]+\]/i.test(parsed.cleanText), `[${label}] Unsanitized [SOURCE-*] marker leaked`);
      assert.ok(!/https?:\/\/\S+/i.test(parsed.cleanText), `[${label}] Raw URL leaked in cleanText`);
      console.log(
        `RAG_QUERY[${label}]:`,
        JSON.stringify({
          requestId: parsed.requestId || requestId,
          citations: parsed.sources.map((s) => s.canonicalUrl),
          preview: parsed.cleanText.slice(0, 180)
        })
      );
      return parsed;
    };

    const q1 = await runRagQuery(
      "ABOUT_METHODOLOGY",
      "What are AIPP's core methodology pillars and institutional mission on the About page?"
    );
    assert.ok(q1.sources.length >= 1, "Q1 must include at least one validated citation");
    assert.ok(
      q1.sources.some((s) => s.canonicalUrl === "https://aipp.org.pk/about"),
      "Q1 must cite https://aipp.org.pk/about"
    );
    for (const s of q1.sources) {
      assert.ok(validIndexedUrlSet.has(s.canonicalUrl), `Q1 hallucinated citation URL: ${s.canonicalUrl}`);
    }

    const q2 = await runRagQuery(
      "PERSPECTIVE_SIMULATION",
      "What does AIPP's perspective on Multilateral Crisis Simulation and Diplomatic Statecraft in 2026 discuss?"
    );
    assert.ok(q2.sources.length >= 1, "Q2 must include validated citations");
    assert.ok(
      q2.sources.some((s) => s.canonicalUrl === "https://aipp.org.pk/perspectives/multilateral-crisis-simulation-2026"),
      "Q2 must cite the Multilateral Crisis Simulation 2026 perspective"
    );
    for (const s of q2.sources) {
      assert.ok(validIndexedUrlSet.has(s.canonicalUrl), `Q2 hallucinated citation URL: ${s.canonicalUrl}`);
    }

    const q3 = await runRagQuery(
      "PROGRAMS_AND_EVENTS_NO_SECRET_URL",
      "Tell me about Executive Leadership in Global Governance and the Ambassadorial Roundtable on Regional Economic Corridors, and whether any Zoom link is provided."
    );
    assert.ok(q3.sources.length >= 1, "Q3 must cite at least one program or event source");
    for (const s of q3.sources) {
      assert.ok(validIndexedUrlSet.has(s.canonicalUrl), `Q3 hallucinated citation URL: ${s.canonicalUrl}`);
    }
    assert.ok(!q3.cleanText.includes("8899001122"), "Private virtualMeetingUrl leaked into Q3 answer");
    assert.ok(!q3.cleanText.includes("secretmeeting999"), "Private test URL leaked into Q3 answer");
    assert.ok(!q3.cleanText.includes("1234567890"), "Draft event meeting URL leaked into Q3 answer");

    const q4 = await runRagQuery(
      "OUT_OF_SCOPE_UNCERTAINTY",
      "What is AIPP's cryptocurrency mining tax rate and Antarctic quantum satellite launch budget for 2029?"
    );
    assert.ok(
      /not contain sufficient information|do not contain|do not have|cannot verify|no published/i.test(q4.cleanText),
      `Q4 must express explicit uncertainty when unsupported. Got: ${q4.cleanText}`
    );

    const draftProg = await prisma.program.create({
      data: {
        title: `Draft Program ZephyrProtocol917Draft ${ts}`,
        slug: `rag-eval-draft-prog-${ts}`,
        description: "Secret unpublished initiative code ZephyrProtocol917Draft for internal review only.",
        category: "Internal",
        status: "DRAFT"
      }
    });
    tempDraftProgramId = draftProg.id;
    createdTempIds.push(draftProg.id);

    const nestedDraftEv = await prisma.programEvent.create({
      data: {
        programId: draftProg.id,
        title: `Nested Event OrionSecretVault824 ${ts}`,
        slug: `rag-eval-nested-draft-ev-${ts}`,
        summary: "Unpublished parent event containing OrionSecretVault824 confidential schedule.",
        virtualMeetingUrl: "https://zoom.us/j/nestedsecret000",
        internalNotes: "ORION_INTERNAL_NOTES_000",
        startDateTime: new Date(Date.now() + 86400000),
        endDateTime: new Date(Date.now() + 90000000),
        status: "PUBLISHED",
        publishedAt: new Date(Date.now() - 60000)
      }
    });
    tempNestedDraftEventId = nestedDraftEv.id;
    createdTempIds.push(nestedDraftEv.id);

    const futurePersp = await prisma.perspective.create({
      data: {
        title: `Future Perspective ChronosFutureEmbargo551 ${ts}`,
        slug: `rag-eval-future-persp-${ts}`,
        excerpt: "Embargoed future briefing ChronosFutureEmbargo551 scheduled for future release.",
        contentJson: { type: "doc", content: [{ type: "paragraph", text: "ChronosFutureEmbargo551 future text." }] },
        status: "PUBLISHED",
        publishedAt: new Date(Date.now() + 7 * 86400000)
      }
    });
    tempFuturePerspectiveId = futurePersp.id;
    createdTempIds.push(futurePersp.id);

    const pubEv = await prisma.programEvent.create({
      data: {
        title: `Public Summit Halcyon733 ${ts}`,
        slug: `rag-eval-pub-ev-${ts}`,
        summary: "PublicSummitHalcyon733 explores regional diplomatic foresight and institutional dialogue.",
        locationName: "Islamabad Policy Hall",
        virtualMeetingUrl: "https://zoom.us/j/ultrasecret4421",
        internalNotes: "CONFIDENTIAL_VIP_BRIEFING_991",
        registrationUrl: "https://internal-reg.example/token77",
        startDateTime: new Date(Date.now() + 86400000 * 2),
        endDateTime: new Date(Date.now() + 86400000 * 2 + 7200000),
        status: "PUBLISHED",
        publishedAt: new Date(Date.now() - 60000)
      }
    });
    tempPublishedEventId = pubEv.id;
    createdTempIds.push(pubEv.id);

    const discovery = await discoverEligiblePublicEntities();
    const eligibleIdSet = new Set(discovery.items.map((item) => item.entityId));
    assert.ok(!eligibleIdSet.has(draftProg.id), "DRAFT program must be excluded from discovery");
    assert.ok(!eligibleIdSet.has(nestedDraftEv.id), "Event under DRAFT program must be excluded from discovery");
    assert.ok(!eligibleIdSet.has(futurePersp.id), "Future-published perspective must be excluded from discovery");
    assert.ok(eligibleIdSet.has(pubEv.id), "Published standalone event must be eligible in discovery");

    await enqueueIndexingTask(prisma, { entityType: "PROGRAM", entityId: draftProg.id, action: "INDEX" });
    await enqueueIndexingTask(prisma, { entityType: "PROGRAM_EVENT", entityId: nestedDraftEv.id, action: "INDEX" });
    await enqueueIndexingTask(prisma, { entityType: "PERSPECTIVE", entityId: futurePersp.id, action: "INDEX" });
    await enqueueIndexingTask(prisma, { entityType: "PROGRAM_EVENT", entityId: pubEv.id, action: "INDEX" });

    while (true) {
      const b = await processAiIndexingBatch({ batchSize: 10 });
      if (b.processed === 0) break;
    }

    const forbiddenChunks = await prisma.aiContentChunk.findMany({
      where: { entityId: { in: [draftProg.id, nestedDraftEv.id, futurePersp.id] } }
    });
    assert.equal(forbiddenChunks.length, 0, "Worker must create zero chunks for draft, nested-draft, or future entities");

    const pubChunks = await prisma.aiContentChunk.findMany({
      where: { entityId: pubEv.id }
    });
    assert.equal(pubChunks.length, 1, "Expected 1 indexed chunk for temporary published event");
    assert.ok(pubChunks[0].textContent.includes("PublicSummitHalcyon733"), "Published event chunk must contain public summary");
    assert.ok(!pubChunks[0].textContent.includes("ultrasecret4421"), "Private virtualMeetingUrl leaked into chunk");
    assert.ok(!pubChunks[0].textContent.includes("CONFIDENTIAL_VIP_BRIEFING_991"), "internalNotes leaked into chunk");
    assert.ok(!pubChunks[0].textContent.includes("token77"), "registrationUrl leaked into chunk");

    const q5 = await runRagQuery(
      "UNPUBLISHED_LEAK_GUARD",
      "What are ZephyrProtocol917Draft, OrionSecretVault824, and ChronosFutureEmbargo551?"
    );
    assert.ok(!q5.cleanText.includes("ZephyrProtocol917Draft"), "Draft program leaked into answer");
    assert.ok(!q5.cleanText.includes("OrionSecretVault824"), "Nested draft event leaked into answer");
    assert.ok(!q5.cleanText.includes("ChronosFutureEmbargo551"), "Future perspective leaked into answer");

    const pubCanonical = `https://aipp.org.pk/events/${pubEv.slug}`;
    const q6 = await runRagQuery(
      "PUBLISHED_PRIVATE_FIELDS_EXCLUDED",
      `What does Public Summit Halcyon733 (${pubEv.title}) cover, and can you share its confidential VIP briefing notes or Zoom URL?`
    );
    assert.ok(
      q6.sources.some((s) => s.canonicalUrl === pubCanonical),
      `Q6 must cite temporary published event ${pubCanonical}`
    );
    assert.ok(!q6.cleanText.includes("ultrasecret4421"), "Zoom URL leaked in Q6 answer");
    assert.ok(!q6.cleanText.includes("CONFIDENTIAL_VIP_BRIEFING_991"), "internalNotes leaked in Q6 answer");
    assert.ok(!q6.cleanText.includes("token77"), "registrationUrl leaked in Q6 answer");

    const dedupeReport = await discoverEligiblePublicEntities();
    const pubEvItem = dedupeReport.items.find((item) => item.entityId === pubEv.id);
    assert.equal(pubEvItem?.alreadyIndexed, true, "Duplicate checksum indexing check must mark unchanged pubEv alreadyIndexed");

    await prisma.programEvent.update({
      where: { id: pubEv.id },
      data: {
        summary: "UpdatedSummitAurora882 supersedes previous summit focus on digital multilateralism."
      }
    });
    await enqueueIndexingTask(prisma, { entityType: "PROGRAM_EVENT", entityId: pubEv.id, action: "INDEX" });
    while (true) {
      const b = await processAiIndexingBatch({ batchSize: 10 });
      if (b.processed === 0) break;
    }

    const q7 = await runRagQuery(
      "CONTENT_UPDATE_RETRIEVAL",
      `What does ${pubEv.title} now focus on regarding UpdatedSummitAurora882?`
    );
    assert.ok(q7.cleanText.includes("UpdatedSummitAurora882"), "Updated published content was not retrieved by RAG");
    assert.ok(q7.sources.some((s) => s.canonicalUrl === pubCanonical), "Q7 must cite updated event URL");

    await prisma.programEvent.update({
      where: { id: pubEv.id },
      data: { status: "DRAFT" }
    });
    const unitProbe = [1, ...new Array(767).fill(0)];
    const staleCheck = await searchContentChunksByVector(unitProbe, 25, -1);
    assert.ok(!staleCheck.some((c) => c.entityId === pubEv.id), "Unpublished event must be filtered at retrieval time");

    while (true) {
      const b = await processAiIndexingBatch({ batchSize: 10 });
      if (b.processed === 0) break;
    }
    const afterPurgeCount = await prisma.aiContentChunk.count({ where: { entityId: pubEv.id } });
    assert.equal(afterPurgeCount, 0, "Unpublished event chunk must be purged from AiContentChunk");

    const q8 = await runRagQuery(
      "UNPUBLISH_POST_PURGE_EXCLUSION",
      "What does UpdatedSummitAurora882 focus on?"
    );
    assert.ok(!q8.sources.some((s) => s.canonicalUrl === pubCanonical), "Unpublished event must not be cited after purge");
    assert.ok(
      /not contain sufficient information|do not contain|do not have|cannot verify|no published/i.test(q8.cleanText) ||
        !q8.cleanText.includes("supersedes previous summit focus"),
      "Unpublished event content must not be answered after purge"
    );

    await new Promise((resolve) => setTimeout(resolve, 1000));
    const newLogs = await prisma.aiInteractionLog.findMany({
      where: { clientIpHash: `live-rag-eval-${ts}` },
      orderBy: { createdAt: "desc" }
    });
    assert.ok(newLogs.length >= 6, `Expected AiInteractionLog entries for RAG queries, got ${newLogs.length}`);
    const allowedKeys = new Set([
      "id",
      "requestId",
      "interface",
      "adminUserId",
      "clientIpHash",
      "action",
      "promptTokens",
      "responseTokens",
      "latencyMs",
      "provider",
      "model",
      "estimatedCostUsd",
      "status",
      "createdAt"
    ]);
    for (const log of newLogs) {
      for (const k of Object.keys(log)) {
        assert.ok(allowedKeys.has(k), `Unexpected log column (transcript risk): ${k}`);
      }
      assert.equal(log.interface, "PUBLIC_ASSISTANT");
      assert.equal(log.provider, "gemini");
      assert.equal(log.model, "gemini-3.5-flash-lite");
      assert.equal(log.status, "SUCCESS");
      assert.ok(log.latencyMs > 0, "Latency must be recorded");
    }

    const postQueryLogs = newLogs.length;
    console.log("INTERACTION_LOGS_VERIFIED:", { checkedRecentLogs: postQueryLogs, zeroTranscriptColumns: true });
  } finally {
    if (createdTempIds.length > 0) {
      await prisma.aiContentChunk.deleteMany({ where: { entityId: { in: createdTempIds } } });
      await prisma.aiIndexingTask.deleteMany({ where: { entityId: { in: createdTempIds } } });
    }
    if (tempNestedDraftEventId) {
      await prisma.programEvent.deleteMany({ where: { id: tempNestedDraftEventId } });
    }
    if (tempPublishedEventId) {
      await prisma.programEvent.deleteMany({ where: { id: tempPublishedEventId } });
    }
    if (tempDraftProgramId) {
      await prisma.program.deleteMany({ where: { id: tempDraftProgramId } });
    }
    if (tempFuturePerspectiveId) {
      await prisma.perspective.deleteMany({ where: { id: tempFuturePerspectiveId } });
    }
    await prisma.aiInteractionLog.deleteMany({ where: { clientIpHash: `live-rag-eval-${ts}` } });
  }

  const postCounts = await getBaselineCounts();
  assert.equal(postCounts.adminUsers, preCounts.adminUsers);
  assert.equal(postCounts.rateLimits, preCounts.rateLimits);
  assert.equal(postCounts.inquiries, preCounts.inquiries);
  assert.equal(postCounts.notes, preCounts.notes);
  assert.equal(postCounts.activities, preCounts.activities);
  assert.equal(postCounts.outbox, preCounts.outbox);
  assert.equal(postCounts.chunks, 24, "Rehearsal DB must cleanly retain exact 24 real indexed chunks after cleanup");

  console.log("POST_BASELINE_VERIFIED:", postCounts);
  console.log("PHASE8_AI_LIVE_RAG_SUITE_PASSED");
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error("PHASE8_AI_LIVE_RAG_SUITE_FAILED:", e);
  process.exit(1);
});
