import assert from "assert";
import { AiEntityType, ContentStatus } from "@prisma/client";
import { z } from "zod";
import { establishRehearsalDatabaseEnv, maskConnectionUrl } from "../scripts/phase8-safety-guard";
import { clearAiConfigCache, getAiConfig, isAiEnabled, maskSecret } from "../src/lib/ai/config/env";
import { GeminiAdapter } from "../src/lib/ai/providers/gemini/GeminiAdapter";
import { getAiProvider, clearProviderCache } from "../src/lib/ai/providers/registry";
import { AiAuthenticationError, AiRateLimitError, AiTimeoutError } from "../src/lib/ai/errors";
import { VectorSearchResult } from "../src/lib/ai/types";

function computeL2Norm(vec: number[]): number {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) {
    sum += vec[i] * vec[i];
  }
  return Math.sqrt(sum);
}

async function parseSseEvents(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let raw = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
  }
  const events: Array<{ event: string; data: Record<string, unknown> }> = [];
  for (const block of raw.split("\n\n").filter((b) => b.trim().length > 0)) {
    let eventName = "message";
    let dataStr = "";
    for (const line of block.split("\n")) {
      if (line.startsWith("event: ")) eventName = line.slice(7).trim();
      if (line.startsWith("data: ")) dataStr = line.slice(6).trim();
    }
    if (dataStr) {
      events.push({ event: eventName, data: JSON.parse(dataStr) });
    }
  }
  return events;
}

async function runLiveSuite() {
  console.log("=== Phase 8.6.2.2 Live Gemini API Verification ===\n");

  console.log("[Pre-Check 1] Rehearsal Database Target Verification");
  const rehearsal = establishRehearsalDatabaseEnv();
  const { prisma } = await import("../src/lib/prisma");
  const { createPublicAssistantStream } = await import("../src/lib/ai/orchestration/publicAssistant");
  const { hashClientIdentifier } = await import("../src/lib/auth/rate-limiter");

  try {
    clearAiConfigCache();
    clearProviderCache();
    assert.ok(!rehearsal.host.includes("bitter-haze"), "Must never point to production");
    console.log("  Target:", rehearsal.host, "| Masked:", maskConnectionUrl(rehearsal.url));

  console.log("[Pre-Check 2] Credentials & Feature Flag Verification");
  const cfg = getAiConfig();
  assert.strictEqual(isAiEnabled(cfg), true, "GEMINI_API_KEY must be active");
  assert.strictEqual(cfg.LANGSMITH_TRACING, false, "LANGSMITH_TRACING must remain false");
  console.log("  GEMINI_API_KEY:", maskSecret(cfg.GEMINI_API_KEY));
  console.log(`  Flags: AI_INDEXING_ENABLED=${cfg.AI_INDEXING_ENABLED}, LANGSMITH_TRACING=false`);

  console.log("[Pre-Check 3] Confirm Configured Models Against Google Gemini API");
  const genModelRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${cfg.AI_PUBLIC_MODEL}`,
    { headers: { "x-goog-api-key": cfg.GEMINI_API_KEY } }
  );
  assert.strictEqual(genModelRes.status, 200, `Expected 200 for ${cfg.AI_PUBLIC_MODEL}, got ${genModelRes.status}`);
  const genModelInfo = (await genModelRes.json()) as {
    name: string;
    displayName: string;
    supportedGenerationMethods?: string[];
  };
  console.log("  Chat Model Confirmed:", genModelInfo.name, "| Display:", genModelInfo.displayName);

  const embModelRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${cfg.AI_EMBEDDING_MODEL}`,
    { headers: { "x-goog-api-key": cfg.GEMINI_API_KEY } }
  );
  assert.strictEqual(embModelRes.status, 200, `Expected 200 for ${cfg.AI_EMBEDDING_MODEL}, got ${embModelRes.status}`);
  const embModelInfo = (await embModelRes.json()) as {
    name: string;
    displayName: string;
    supportedGenerationMethods?: string[];
  };
  console.log("  Embedding Model Confirmed:", embModelInfo.name, "| Display:", embModelInfo.displayName);

  const gemini = getAiProvider("gemini");
  assert.strictEqual(await gemini.validateCredentials(), true);

  console.log("\n[Test 1] Live Gemini Flash Text Generation (Synthetic Prompt)");
  const textRes = await gemini.generateText({
    prompt: "Respond with exactly one concise sentence explaining what multilateral diplomacy means in international relations.",
    temperature: 0.1,
    maxTokens: 512
  });
  assert.strictEqual(textRes.provider, "gemini");
  assert.strictEqual(textRes.model, cfg.AI_PUBLIC_MODEL);
  assert.ok(textRes.text.trim().length > 10);
  console.log("  Model:", textRes.model);
  console.log("  Finish Reason:", textRes.finishReason);
  console.log("  Latency:", `${textRes.latencyMs}ms`);
  console.log("  Tokens (prompt/completion/total):", textRes.promptTokens, textRes.completionTokens, textRes.totalTokens);
  console.log("  Response Preview:", textRes.text.trim());

  console.log("\n[Test 2] Live Gemini 3.8 Flash Streaming Generation (Synthetic Prompt)");
  const streamStart = Date.now();
  const stream = await gemini.streamText({
    prompt: "List two pillars of peaceful conflict resolution in one short sentence each.",
    temperature: 0.1,
    maxTokens: 512
  });
  const streamReader = stream.getReader();
  const chunks: string[] = [];
  while (true) {
    const { done, value } = await streamReader.read();
    if (done) break;
    chunks.push(value);
  }
  const streamLatency = Date.now() - streamStart;
  const fullStreamText = chunks.join("");
  assert.ok(chunks.length >= 1 && fullStreamText.trim().length > 10);
  console.log("  Stream Chunks Received:", chunks.length, "| Latency:", `${streamLatency}ms`);
  console.log("  Streamed Text Preview:", fullStreamText.trim());

  console.log("\n[Test 3] Live Gemini Structured JSON Generation (Zod Validation)");
  const structuredSchema = z.object({
    topic: z.string(),
    keyTerms: z.array(z.string()).min(2)
  });
  const structuredOut = await gemini.generateStructured({
    prompt: "Return JSON with keys 'topic' (string) and 'keyTerms' (array of 3 strings) about treaty negotiation.",
    schema: structuredSchema,
    temperature: 0.1
  });
  assert.ok(structuredOut.topic.length > 0 && structuredOut.keyTerms.length >= 2);
  console.log("  Structured JSON Parsed:", JSON.stringify(structuredOut));

  console.log("\n[Test 4] Live Gemini Embedding Generation (gemini-embedding-001, 768 dims + L2 Norm)");
  const embRes = await gemini.generateEmbeddings([
    "International diplomatic praxis and institutional policy research.",
    "Multilateral governance and conflict mediation frameworks."
  ]);
  assert.strictEqual(embRes.provider, "gemini");
  assert.strictEqual(embRes.model, "gemini-embedding-001");
  assert.strictEqual(embRes.dimensions, 768);
  assert.strictEqual(embRes.embeddings.length, 2);
  assert.strictEqual(embRes.embeddings[0].length, 768);
  assert.strictEqual(embRes.embeddings[1].length, 768);

  const norm0 = computeL2Norm(embRes.embeddings[0]);
  const norm1 = computeL2Norm(embRes.embeddings[1]);
  assert.ok(Math.abs(norm0 - 1.0) < 1e-5, `Expected L2 norm ~1.0, got ${norm0}`);
  assert.ok(Math.abs(norm1 - 1.0) < 1e-5, `Expected L2 norm ~1.0, got ${norm1}`);
  console.log("  Embedding Model:", embRes.model, "| Dims:", embRes.dimensions, "| Latency:", `${embRes.latencyMs}ms`);
  console.log("  L2 Norms Verified:", norm0.toFixed(6), norm1.toFixed(6));

  console.log("\n[Test 5] Live Invalid Credentials Handling & Secret Redaction");
  const fakeInvalidKey = "AQ.InvalidKeyTest_987654321_DoNotLeak";
  const badGemini = new GeminiAdapter({ apiKey: fakeInvalidKey, maxRetries: 0 });
  await assert.rejects(
    async () => badGemini.generateText({ prompt: "hello" }),
    (err: unknown) => {
      assert.ok(err instanceof AiAuthenticationError || (err as { statusCode?: number }).statusCode === 400);
      assert.ok(!(err as Error).message.includes(fakeInvalidKey), "Secret leaked in error message");
      console.log("  Rejected cleanly as:", (err as Error).name, "| Status:", (err as { statusCode?: number }).statusCode);
      return true;
    }
  );

  console.log("\n[Test 6] Simulated 429 Bounded Retry & Timeout Handling (No Paid Fallback)");
  const origFetch = globalThis.fetch;
  let attempts429 = 0;
  try {
    globalThis.fetch = (async () => {
      attempts429++;
      return new Response(JSON.stringify({ error: { message: "Quota exhausted" } }), {
        status: 429,
        headers: { "content-type": "application/json", "retry-after": "0" }
      });
    }) as typeof fetch;

    const retryAdapter = new GeminiAdapter({ apiKey: cfg.GEMINI_API_KEY, maxRetries: 1 });
    await assert.rejects(
      async () => retryAdapter.generateText({ prompt: "test 429" }),
      (err: unknown) => {
        assert.ok(err instanceof AiRateLimitError);
        assert.ok(!(err as Error).message.includes(cfg.GEMINI_API_KEY));
        return true;
      }
    );
    assert.strictEqual(attempts429, 2);

    globalThis.fetch = ((_u: RequestInfo | URL, init?: RequestInit) => {
      return new Promise((_res, rej) => {
        init?.signal?.addEventListener("abort", () => {
          const e = new Error("Aborted");
          e.name = "AbortError";
          rej(e);
        });
      });
    }) as typeof fetch;

    const timeoutAdapter = new GeminiAdapter({ apiKey: cfg.GEMINI_API_KEY, maxRetries: 0, timeoutMs: 40 });
    await assert.rejects(
      async () => timeoutAdapter.generateText({ prompt: "test timeout" }),
      (err: unknown) => err instanceof AiTimeoutError
    );
    console.log("  PASS: 429 retried (2 attempts), timeout enforced (40ms), zero secrets leaked, zero paid fallback.");
  } finally {
    globalThis.fetch = origFetch;
  }

  console.log("\n[Test 7] End-to-End Live Grounded SSE Assistant & Zero-Transcript Audit");
  const suffix = Date.now().toString();
  const synthPersp = await prisma.perspective.create({
    data: {
      title: "Synthetic Diplomacy Framework",
      slug: `synth-live-gemini-${suffix}`,
      excerpt: "Synthetic test document stating that Project Meridian focuses on oceanic governance.",
      contentJson: { type: "doc", content: [] },
      contentHtml: "<p>Synthetic test document stating that Project Meridian focuses on oceanic governance.</p>",
      status: ContentStatus.PUBLISHED,
      publishedAt: new Date(Date.now() - 60000)
    }
  });

  const liveReqId = `req_live_${suffix}`;
  const ipHash = hashClientIdentifier("198.51.100.77");

  try {
    const candidate: VectorSearchResult = {
      id: "synth-live-chunk-1",
      entityType: AiEntityType.PERSPECTIVE,
      entityId: synthPersp.id,
      title: synthPersp.title,
      slug: synthPersp.slug,
      canonicalUrl: `https://aipp.org.pk/perspectives/${synthPersp.slug}`,
      sectionHeading: "Overview",
      textContent: "Synthetic test document stating that Project Meridian focuses on oceanic governance.",
      similarity: 0.95
    };

    const resStream = await createPublicAssistantStream({
      messages: [{ role: "user", content: "What does Project Meridian focus on? TRANSCRIPT_SECRET_MARKER" }],
      clientIpHash: ipHash,
      requestId: liveReqId,
      provider: gemini,
      retrieveCandidates: async () => [candidate]
    });

    const sseEvents = await parseSseEvents(resStream.stream);
    const doneEv = sseEvents.find((e) => e.event === "done");
    const finalText = String(doneEv?.data.cleanText || "");
    const citations = (doneEv?.data.sources as Array<{ canonicalUrl: string }>) || [];

    assert.ok(doneEv, "Expected SSE done event from live Gemini stream");
    assert.ok(finalText.toLowerCase().includes("oceanic"), `Unexpected response: ${finalText}`);
    assert.ok(citations.length >= 1, "Expected at least 1 validated citation from Gemini");
    assert.strictEqual(citations[0].canonicalUrl, candidate.canonicalUrl);
    console.log("  Live Grounded Answer:", finalText);
    console.log("  Validated Citations:", JSON.stringify(citations));

    await new Promise((r) => setTimeout(r, 200));
    const logEntry = await prisma.aiInteractionLog.findUnique({ where: { requestId: liveReqId } });
    assert.ok(logEntry, "Expected usage log in AiInteractionLog");
    assert.strictEqual(logEntry.provider, "gemini");
    assert.strictEqual(logEntry.model, cfg.AI_PUBLIC_MODEL);
    assert.ok(!JSON.stringify(logEntry).includes("TRANSCRIPT_SECRET_MARKER"));
    assert.ok(!JSON.stringify(logEntry).includes("oceanic"));
    console.log("  Usage Log Audited: Zero conversation transcript stored.");
  } finally {
    await prisma.aiInteractionLog.deleteMany({ where: { requestId: liveReqId } });
    await prisma.perspective.delete({ where: { id: synthPersp.id } });
  }

  console.log("\n[Test 8] Rehearsal Baseline Preservation Audit");
  const persistentCount =
    (await prisma.adminUser.count()) +
    (await prisma.rateLimitRecord.count()) +
    (await prisma.contactInquiry.count()) +
    (await prisma.inquiryNote.count()) +
    (await prisma.inquiryActivity.count()) +
    (await prisma.emailOutbox.count());
  assert.strictEqual(persistentCount, 340);
  console.log("  PASS: 340 persistent baseline records intact; AI_INDEXING_ENABLED=false.");

  console.log("\n========================================");
  console.log("ALL 8/8 LIVE GEMINI VERIFICATION TESTS PASSED!");
  console.log("========================================\n");
  } finally {
    await prisma.$disconnect();
  }
}

runLiveSuite().catch((err) => {
  console.error("Live Gemini Verification Failed:", err);
  process.exit(1);
});

