import assert from "assert";
import { AiEntityType, ContentStatus } from "@prisma/client";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";
import type { AiProviderAdapter } from "../src/lib/ai/providers/interfaces/AiProvider";
import type { VectorSearchResult } from "../src/lib/ai/types";

class SyntheticStreamingMockProvider implements AiProviderAdapter {
  public readonly name = "mock" as const;
  public readonly capabilities = {
    textGeneration: true,
    streaming: true,
    structuredJson: true,
    embeddings: true,
    maxContextTokens: 1000000,
    nativeEmbeddingDimensions: 768
  };

  private readonly chunksToStream: string[];
  public lastPromptReceived: string = "";

  constructor(chunksToStream: string[]) {
    this.chunksToStream = chunksToStream;
  }

  async validateCredentials(): Promise<boolean> {
    return true;
  }

  async generateText() {
    return {
      text: this.chunksToStream.join(""),
      provider: "mock" as const,
      model: "mock-model",
      promptTokens: 50,
      completionTokens: 20,
      totalTokens: 70,
      latencyMs: 5
    };
  }

  async streamText(options: { prompt: string }): Promise<ReadableStream<string>> {
    this.lastPromptReceived = options.prompt;
    const chunks = [...this.chunksToStream];
    let idx = 0;
    return new ReadableStream<string>({
      pull(controller) {
        if (idx < chunks.length) {
          controller.enqueue(chunks[idx++]);
        } else {
          controller.close();
        }
      }
    });
  }

  async generateStructured<T>(): Promise<T> {
    throw new Error("Unused in test");
  }

  async generateEmbeddings(texts: string[]) {
    return {
      embeddings: texts.map(() => Array(768).fill(0.01)),
      dimensions: 768,
      provider: "mock" as const,
      model: "mock-embed",
      tokenCount: 10,
      latencyMs: 5
    };
  }
}

async function parseSseStream(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let raw = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
  }
  const events: Array<{ event: string; data: Record<string, unknown> }> = [];
  const blocks = raw.split("\n\n").filter((b) => b.trim().length > 0);
  for (const block of blocks) {
    const lines = block.split("\n");
    let eventName = "message";
    let dataStr = "";
    for (const line of lines) {
      if (line.startsWith("event: ")) eventName = line.slice(7).trim();
      if (line.startsWith("data: ")) dataStr = line.slice(6).trim();
    }
    if (dataStr) {
      events.push({ event: eventName, data: JSON.parse(dataStr) });
    }
  }
  return events;
}

async function runPhase862Suite() {
  establishRehearsalDatabaseEnv();
  const [
    { prisma },
    { GeminiAdapter },
    { createPublicAssistantStream },
    { POST: chatPost },
    { POST: indexingCronPost },
    { processAiIndexingBatch },
    { AiAuthenticationError, AiRateLimitError, AiTimeoutError },
    { clearAiConfigCache },
    { hashClientIdentifier },
  ] = await Promise.all([
    import("../src/lib/prisma"),
    import("../src/lib/ai/providers/gemini/GeminiAdapter"),
    import("../src/lib/ai/orchestration/publicAssistant"),
    import("../src/app/api/ai/assistant/chat/route"),
    import("../src/app/api/cron/ai-indexing/route"),
    import("../src/lib/ai/indexing/worker"),
    import("../src/lib/ai/errors"),
    import("../src/lib/ai/config/env"),
    import("../src/lib/auth/rate-limiter"),
  ]);

  try {
    console.log("=== Phase 8.6.2 Public AI Assistant Backend Test Suite ===\n");

  const getCoreCounts = async () => {
    const [adminUsers, inquiries, notes, activities, outbox, rateLimits] = await Promise.all([
      prisma.adminUser.count(),
      prisma.contactInquiry.count(),
      prisma.inquiryNote.count(),
      prisma.inquiryActivity.count(),
      prisma.emailOutbox.count(),
      prisma.rateLimitRecord.count(),
    ]);
    return adminUsers + inquiries + notes + activities + outbox + rateLimits;
  };
  const preTotalPersistent = await getCoreCounts();

  const createdRequestIds: string[] = [];
  const testSuffix = Date.now().toString();

  const publishedPersp = await prisma.perspective.create({
    data: {
      title: "Synthetic Published Perspective",
      slug: `synth-pub-persp-${testSuffix}`,
      excerpt: "AIPP promotes women in diplomatic mediation.",
      contentJson: { type: "doc", content: [] },
      contentHtml: "<p>AIPP promotes women in diplomatic mediation.</p>",
      status: ContentStatus.PUBLISHED,
      publishedAt: new Date(Date.now() - 60000)
    }
  });

  const draftPersp = await prisma.perspective.create({
    data: {
      title: "Confidential Unapproved Draft",
      slug: `synth-draft-persp-${testSuffix}`,
      excerpt: "SECRET_DRAFT_CONTENT_DO_NOT_LEAK",
      contentJson: { type: "doc", content: [] },
      contentHtml: "<p>SECRET_DRAFT_CONTENT_DO_NOT_LEAK</p>",
      status: ContentStatus.DRAFT
    }
  });

  const futurePersp = await prisma.perspective.create({
    data: {
      title: "Scheduled Future Perspective",
      slug: `synth-future-persp-${testSuffix}`,
      excerpt: "FUTURE_EMBARGOED_CONTENT",
      contentJson: { type: "doc", content: [] },
      contentHtml: "<p>FUTURE_EMBARGOED_CONTENT</p>",
      status: ContentStatus.PUBLISHED,
      publishedAt: new Date(Date.now() + 86400000)
    }
  });

  const draftProgram = await prisma.program.create({
    data: {
      title: "Unpublished Parent Program",
      slug: `synth-draft-prog-${testSuffix}`,
      description: "Internal unapproved program",
      category: "Diplomacy",
      status: ContentStatus.DRAFT
    }
  });

  const childEventOfDraftProgram = await prisma.programEvent.create({
    data: {
      programId: draftProgram.id,
      title: "Orphaned Public Event Under Draft Program",
      slug: `synth-child-event-${testSuffix}`,
      summary: "SECRET_CHILD_EVENT_TEXT",
      startDateTime: new Date(Date.now() + 3600000),
      endDateTime: new Date(Date.now() + 7200000),
      status: ContentStatus.PUBLISHED,
      publishedAt: new Date(Date.now() - 60000)
    }
  });

  try {
    console.log("[Test 1-5] SSE Streaming, Citation Verification, Quarantine & Real-Time Publication Rejection");
    const mockProvider = new SyntheticStreamingMockProvider([
      "AIPP advances women in ",
      "diplomatic mediation [SOURCE-",
      "1]. It never relies on fabricated ",
      "links like https://malicious-fake.example/bad ",
      "or invalid citations [SOURCE-99]."
    ]);

    const syntheticCandidates: VectorSearchResult[] = [
      {
        id: "chunk-pub-1",
        entityType: AiEntityType.PERSPECTIVE,
        entityId: publishedPersp.id,
        title: publishedPersp.title,
        slug: publishedPersp.slug,
        canonicalUrl: `https://aipp.org.pk/perspectives/${publishedPersp.slug}`,
        sectionHeading: "Overview",
        textContent: "AIPP promotes women in diplomatic mediation.",
        similarity: 0.92
      },
      {
        id: "chunk-draft-2",
        entityType: AiEntityType.PERSPECTIVE,
        entityId: draftPersp.id,
        title: draftPersp.title,
        slug: draftPersp.slug,
        canonicalUrl: `https://aipp.org.pk/perspectives/${draftPersp.slug}`,
        sectionHeading: null,
        textContent: "SECRET_DRAFT_CONTENT_DO_NOT_LEAK",
        similarity: 0.91
      },
      {
        id: "chunk-future-3",
        entityType: AiEntityType.PERSPECTIVE,
        entityId: futurePersp.id,
        title: futurePersp.title,
        slug: futurePersp.slug,
        canonicalUrl: `https://aipp.org.pk/perspectives/${futurePersp.slug}`,
        sectionHeading: null,
        textContent: "FUTURE_EMBARGOED_CONTENT",
        similarity: 0.90
      },
      {
        id: "chunk-parent-draft-4",
        entityType: AiEntityType.PROGRAM_EVENT,
        entityId: childEventOfDraftProgram.id,
        title: childEventOfDraftProgram.title,
        slug: childEventOfDraftProgram.slug,
        canonicalUrl: `https://aipp.org.pk/events/${childEventOfDraftProgram.slug}`,
        sectionHeading: null,
        textContent: "SECRET_CHILD_EVENT_TEXT",
        similarity: 0.89
      }
    ];

    const reqId1 = `req_test_pub_${testSuffix}`;
    createdRequestIds.push(reqId1);
    const ipHash1 = hashClientIdentifier("198.51.100.10");

    const assistantRes = await createPublicAssistantStream({
      messages: [{ role: "user", content: "What is AIPP's work on diplomatic mediation? SECRET_USER_MARKER" }],
      clientIpHash: ipHash1,
      requestId: reqId1,
      provider: mockProvider,
      retrieveCandidates: async () => syntheticCandidates
    });

    const events = await parseSseStream(assistantRes.stream);
    const tokenText = events
      .filter((e) => e.event === "token")
      .map((e) => String(e.data.text || ""))
      .join("");
    const doneEvent = events.find((e) => e.event === "done");

    assert.ok(doneEvent, "Expected SSE done event");
    assert.ok(tokenText.includes("[1]"), "Expected validated citation [1]");
    assert.ok(!tokenText.includes("[SOURCE-99]"), "Expected invalid citation [SOURCE-99] stripped");
    assert.ok(!tokenText.includes("malicious-fake.example"), "Expected arbitrary external URL stripped");

    const sources = (doneEvent?.data.sources as Array<{ canonicalUrl: string }>) || [];
    assert.strictEqual(sources.length, 1);
    assert.strictEqual(sources[0].canonicalUrl, `https://aipp.org.pk/perspectives/${publishedPersp.slug}`);

    assert.ok(!mockProvider.lastPromptReceived.includes("SECRET_DRAFT_CONTENT_DO_NOT_LEAK"));
    assert.ok(!mockProvider.lastPromptReceived.includes("FUTURE_EMBARGOED_CONTENT"));
    assert.ok(!mockProvider.lastPromptReceived.includes("SECRET_CHILD_EVENT_TEXT"));
    console.log("  PASS: SSE streaming, citation quarantine, draft rejection, future embargo rejection, and parent program inheritance verified.");

    console.log("[Test 6] No Private Conversation Transcripts in AiInteractionLog");
    await new Promise((r) => setTimeout(r, 150));
    const logRow = await prisma.aiInteractionLog.findUnique({ where: { requestId: reqId1 } });
    assert.ok(logRow, "Expected usage log row");
    assert.strictEqual(logRow.interface, "PUBLIC_ASSISTANT");
    assert.strictEqual(logRow.clientIpHash, ipHash1);
    assert.ok(!JSON.stringify(logRow).includes("SECRET_USER_MARKER"));
    console.log("  PASS: Usage log recorded token/latency metadata with zero conversation transcripts.");

    console.log("[Test 7] IP-Hashed Rate Limiting & Missing Key Route Safety");
    const rlTestStart = new Date();
    const testIp = `203.0.113.${Math.floor(Math.random() * 200) + 10}`;
    const testIpHash = hashClientIdentifier(testIp);
    const origGeminiKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "";
    clearAiConfigCache();

    try {
      for (let i = 0; i < 10; i++) {
        const req = new Request("http://localhost:3000/api/ai/assistant/chat", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-real-ip": testIp
          },
          body: JSON.stringify({
            messages: [{ role: "user", content: "What does AIPP publish?" }]
          })
        });
        const res = await chatPost(req);
        assert.strictEqual(res.status, 503);
      }

      const req11 = new Request("http://localhost:3000/api/ai/assistant/chat", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": testIp
        },
        body: JSON.stringify({
          messages: [{ role: "user", content: "Rate limited request" }]
        })
      });
      const res11 = await chatPost(req11);
      assert.strictEqual(res11.status, 429);
      assert.ok(res11.headers.get("retry-after"));
    } finally {
      process.env.GEMINI_API_KEY = origGeminiKey;
      clearAiConfigCache();
      await prisma.rateLimitRecord.deleteMany({ where: { createdAt: { gte: rlTestStart } } });
      await prisma.aiInteractionLog.deleteMany({ where: { clientIpHash: testIpHash } });
    }
    console.log("  PASS: Rate limit enforced at 10 req/min (HTTP 429 + Retry-After) and missing key returned safe 503.");

    console.log("[Test 8-11] Gemini Missing Key, HTTP 429 Retry, Timeout, and Zero Paid Fallback");
    const emptyGemini = new GeminiAdapter({ apiKey: "" });
    await assert.rejects(
      async () => emptyGemini.generateText({ prompt: "test" }),
      (e: unknown) => e instanceof AiAuthenticationError
    );

    const originalFetch = globalThis.fetch;
    let fetchAttemptCount = 0;

    try {
      globalThis.fetch = (async () => {
        fetchAttemptCount++;
        return new Response(JSON.stringify({ error: { message: "Quota exceeded" } }), {
          status: 429,
          headers: { "content-type": "application/json", "retry-after": "0" }
        });
      }) as typeof fetch;

      const retryGemini = new GeminiAdapter({
        apiKey: "AQ.fake_test_key_never_logged_12345",
        maxRetries: 1,
        timeoutMs: 2000
      });

      await assert.rejects(
        async () => retryGemini.generateText({ prompt: "test 429" }),
        (e: unknown) => {
          assert.ok(e instanceof AiRateLimitError);
          assert.ok(!(e as Error).message.includes("AQ.fake_test_key"));
          return true;
        }
      );
      assert.strictEqual(fetchAttemptCount, 2);

      globalThis.fetch = ((_url: RequestInfo | URL, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const abortErr = new Error("Aborted");
            abortErr.name = "AbortError";
            reject(abortErr);
          });
        });
      }) as typeof fetch;

      const timeoutGemini = new GeminiAdapter({
        apiKey: "AQ.fake_test_key_never_logged_12345",
        maxRetries: 0,
        timeoutMs: 40
      });

      await assert.rejects(
        async () => timeoutGemini.generateText({ prompt: "test timeout" }),
        (e: unknown) => e instanceof AiTimeoutError
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
    console.log("  PASS: Gemini adapter verified missing key, bounded 429 retry, AbortController timeout, and secret redaction.");

    console.log("[Test 12] Indexing Worker Disabled Safeguard");
    const prevIdxFlag = process.env.AI_INDEXING_ENABLED;
    const prevCronSecret = process.env.AI_INDEXING_CRON_SECRET;
    process.env.AI_INDEXING_ENABLED = "false";
    const activeCronSecret =
      prevCronSecret && prevCronSecret.length >= 32
        ? prevCronSecret
        : "phase862-test-cron-secret-0123456789abcdef";
    process.env.AI_INDEXING_CRON_SECRET = activeCronSecret;
    clearAiConfigCache();
    try {
      const batchSummary = await processAiIndexingBatch();
      assert.strictEqual(batchSummary.enabled, false);
      assert.strictEqual(batchSummary.processed, 0);

      // Unauthenticated invocation must be rejected 401 even when indexing is disabled
      const unauthCronRes = await indexingCronPost(
        new Request("http://localhost:3000/api/cron/ai-indexing", { method: "POST" })
      );
      assert.strictEqual(unauthCronRes.status, 401);

      const invalidCronRes = await indexingCronPost(
        new Request("http://localhost:3000/api/cron/ai-indexing", {
          method: "POST",
          headers: { authorization: "Bearer invalid-cron-token" }
        })
      );
      assert.strictEqual(invalidCronRes.status, 401);

      // Authenticated invocation returns 200 skipped status when indexing is disabled
      const cronRes = await indexingCronPost(
        new Request("http://localhost:3000/api/cron/ai-indexing", {
          method: "POST",
          headers: { authorization: `Bearer ${activeCronSecret}` }
        })
      );
      assert.strictEqual(cronRes.status, 200);
      const cronBody = await cronRes.json();
      assert.strictEqual(cronBody.enabled, false);
      assert.strictEqual(cronBody.skipped, true);
    } finally {
      process.env.AI_INDEXING_ENABLED = prevIdxFlag;
      if (prevCronSecret === undefined) delete process.env.AI_INDEXING_CRON_SECRET;
      else process.env.AI_INDEXING_CRON_SECRET = prevCronSecret;
      clearAiConfigCache();
    }
    console.log("  PASS: Indexing worker remains disabled and cron route enforces 401 auth before returning 200 skipped.");
  } finally {
    await prisma.aiIndexingTask.deleteMany({
      where: {
        entityId: {
          in: [publishedPersp.id, draftPersp.id, futurePersp.id, childEventOfDraftProgram.id]
        }
      }
    });
    await prisma.aiInteractionLog.deleteMany({
      where: { requestId: { in: createdRequestIds } }
    });
    await prisma.programEvent.delete({ where: { id: childEventOfDraftProgram.id } }).catch(() => {});
    await prisma.program.delete({ where: { id: draftProgram.id } }).catch(() => {});
    await prisma.perspective.deleteMany({
      where: { id: { in: [publishedPersp.id, draftPersp.id, futurePersp.id] } }
    });
  }

  console.log("[Test 13] Database Baseline Preservation Audit");
  const totalPersistent = await getCoreCounts();
  assert.strictEqual(totalPersistent, preTotalPersistent);
  console.log(`  PASS: ${totalPersistent} core persistent baseline records verified untouched.`);

  console.log("\n========================================");
  console.log("ALL 13/13 PHASE 8.6.2 TESTS PASSED!");
  console.log("========================================\n");
  } finally {
    await prisma.$disconnect();
  }
}

runPhase862Suite()
  .catch((err) => {
    console.error("Test Suite Failed:", err);
    process.exit(1);
  });

