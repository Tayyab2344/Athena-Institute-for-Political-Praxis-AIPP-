import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { publicAssistantChatSchema } from "../src/lib/validations/ai";
import {
  AssistantCitation,
  AssistantRequestError,
  MAX_CONVERSATION_PAYLOAD_MESSAGES,
  MAX_MESSAGE_CHARACTERS,
  SUGGESTED_QUESTIONS,
  buildAssistantRequestPayload,
  extractSseFrames,
  formatCitationPath,
  isSafeCitationUrl,
  mergeCitations,
  splitResponseSegments,
  streamAssistantChat
} from "../src/lib/ai/client/assistantClient";

function buildStreamResponse(chunks: string[], status = 200, headers?: Record<string, string>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    }
  });
  return new Response(stream, {
    status,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      ...headers
    }
  });
}

async function runTests() {
  console.log("=== Phase 8.6.3 Public Assistant UI & SSE Client Test Suite ===");

  assert.throws(() => buildAssistantRequestPayload([{ role: "user", content: "   \n  " }]));
  assert.throws(() => buildAssistantRequestPayload([]));

  const oversized = "A".repeat(MAX_MESSAGE_CHARACTERS + 150);
  const capped = buildAssistantRequestPayload([{ role: "user", content: oversized }]);
  assert.equal(capped.length, 1);
  assert.equal(capped[0].content.length, MAX_MESSAGE_CHARACTERS);
  assert.equal(publicAssistantChatSchema.safeParse({ messages: capped }).success, true);

  const longHistory = [
    { role: "user" as const, content: "Question 1" },
    { role: "assistant" as const, content: "Answer 1" },
    { role: "user" as const, content: "Question 2" },
    { role: "assistant" as const, content: "Answer 2" },
    { role: "user" as const, content: "Question 3" },
    { role: "assistant" as const, content: "Answer 3" },
    { role: "user" as const, content: "Question 4 follow-up" }
  ];
  const sliced = buildAssistantRequestPayload(longHistory);
  assert.equal(sliced.length, MAX_CONVERSATION_PAYLOAD_MESSAGES);
  assert.equal(sliced[sliced.length - 1].role, "user");
  assert.equal(sliced[sliced.length - 1].content, "Question 4 follow-up");
  assert.equal(publicAssistantChatSchema.safeParse({ messages: sliced }).success, true);
  console.log("[Test 1] Payload Builder & Zod Compatibility: PASS");

  assert.equal(isSafeCitationUrl("https://aipp.org.pk/about"), true);
  assert.equal(isSafeCitationUrl("http://localhost:3000/programs"), true);
  assert.equal(isSafeCitationUrl("javascript:alert(1)"), false);
  assert.equal(isSafeCitationUrl("data:text/html,<h1>x</h1>"), false);
  assert.equal(formatCitationPath("https://aipp.org.pk/programs/exec"), "aipp.org.pk/programs/exec");

  let citedList: AssistantCitation[] = [];
  citedList = mergeCitations(citedList, {
    sourceId: "SOURCE-1",
    title: "About AIPP",
    canonicalUrl: "https://aipp.org.pk/about"
  });
  citedList = mergeCitations(citedList, {
    sourceId: "SOURCE-1",
    title: "About AIPP Duplicate",
    canonicalUrl: "https://aipp.org.pk/about"
  });
  citedList = mergeCitations(citedList, {
    sourceId: "SOURCE-9",
    title: "Unsafe Link",
    canonicalUrl: "javascript:void(0)"
  });
  assert.equal(citedList.length, 1);
  assert.equal(citedList[0].canonicalUrl, "https://aipp.org.pk/about");

  const segs = splitResponseSegments("AIPP advances **policy research** [1] and diplomacy [2].");
  assert.deepEqual(segs, [
    { type: "text", value: "AIPP advances " },
    { type: "bold", value: "policy research" },
    { type: "text", value: " " },
    { type: "citation", value: "[1]", citationIndex: 1 },
    { type: "text", value: " and diplomacy " },
    { type: "citation", value: "[2]", citationIndex: 2 },
    { type: "text", value: "." }
  ]);
  console.log("[Test 2] Safe URL Filtering, Citation Deduplication & Segments: PASS");

  const partial1 = extractSseFrames('event: token\ndata: {"text":"AIPP ');
  assert.equal(partial1.frames.length, 0);
  const partial2 = extractSseFrames(`${partial1.remainder}work"}\n\nevent: done\ndata: {"cleanText":"AIPP work"}\n\n`);
  assert.equal(partial2.frames.length, 2);
  assert.equal(partial2.frames[0].event, "token");
  assert.equal(partial2.frames[1].event, "done");

  let streamedText = "";
  let streamedCitations: AssistantCitation[] = [];
  let donePayload: { text: string; citations: AssistantCitation[]; requestId?: string } | null = null;

  await streamAssistantChat(
    [{ role: "user", content: "What does AIPP do?" }],
    {
      onToken: (acc) => {
        streamedText = acc;
      },
      onCitations: (c) => {
        streamedCitations = c;
      },
      onDone: (text, c, reqId) => {
        donePayload = { text, citations: c, requestId: reqId };
      }
    },
    {
      isOnline: () => true,
      fetchImpl: async () =>
        buildStreamResponse([
          'event: token\ndata: {"text":"Athena Institute "}\n\n',
          'event: token\ndata: {malformed-json-ignored}\n\n',
          'event: token\ndata: {"text":"conducts policy research [1]."}\n\n',
          'event: citation\ndata: {"sourceId":"SOURCE-1","title":"About AIPP","canonicalUrl":"https://aipp.org.pk/about"}\n\n',
          'event: citation\ndata: {"sourceId":"SOURCE-1","title":"About AIPP","canonicalUrl":"https://aipp.org.pk/about"}\n\n',
          'event: done\ndata: {"requestId":"req_pub_ui_1","cleanText":"Athena Institute conducts policy research [1].","sources":[{"sourceId":"SOURCE-1","title":"About AIPP","canonicalUrl":"https://aipp.org.pk/about"}]}\n\n'
        ])
    }
  );

  assert.equal(streamedText, "Athena Institute conducts policy research [1].");
  assert.equal(streamedCitations.length, 1);
  assert.ok(donePayload);
  assert.equal((donePayload as { text: string; requestId?: string }).text, "Athena Institute conducts policy research [1].");
  assert.equal((donePayload as { text: string; requestId?: string }).requestId, "req_pub_ui_1");
  console.log("[Test 3] SSE Chunking, Malformed Frame Recovery & Deduplication: PASS");

  const abortCtrl = new AbortController();
  const abortRes = await streamAssistantChat(
    [{ role: "user", content: "Abort test" }],
    {
      onToken: () => {},
      onCitations: () => {},
      onDone: () => {}
    },
    {
      isOnline: () => true,
      signal: abortCtrl.signal,
      fetchImpl: async (_url, init) => {
        abortCtrl.abort();
        if (init?.signal?.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        return buildStreamResponse([]);
      }
    }
  );
  assert.equal(abortRes.aborted, true);

  await assert.rejects(
    () =>
      streamAssistantChat(
        [{ role: "user", content: "Offline test" }],
        { onToken: () => {}, onCitations: () => {}, onDone: () => {} },
        { isOnline: () => false, fetchImpl: async () => buildStreamResponse([]) }
      ),
    (err: AssistantRequestError) => err.kind === "OFFLINE" && err.retryable === true
  );

  await assert.rejects(
    () =>
      streamAssistantChat(
        [{ role: "user", content: "Network drop" }],
        { onToken: () => {}, onCitations: () => {}, onDone: () => {} },
        {
          isOnline: () => true,
          fetchImpl: async () => {
            throw new TypeError("Failed to fetch");
          }
        }
      ),
    (err: AssistantRequestError) => err.kind === "STREAM_INTERRUPTED" && err.retryable === true
  );

  await assert.rejects(
    () =>
      streamAssistantChat(
        [{ role: "user", content: "Truncated SSE" }],
        { onToken: () => {}, onCitations: () => {}, onDone: () => {} },
        {
          isOnline: () => true,
          fetchImpl: async () => buildStreamResponse(['event: token\ndata: {"text":"Partial"}\n\n'])
        }
      ),
    (err: AssistantRequestError) => err.kind === "STREAM_INTERRUPTED" && err.retryable === true
  );

  await assert.rejects(
    () =>
      streamAssistantChat(
        [{ role: "user", content: "Rate limit" }],
        { onToken: () => {}, onCitations: () => {}, onDone: () => {} },
        {
          isOnline: () => true,
          fetchImpl: async () =>
            new Response(JSON.stringify({ error: "Rate limit exceeded", retryAfter: 45 }), {
              status: 429,
              headers: { "Retry-After": "45" }
            })
        }
      ),
    (err: AssistantRequestError) =>
      err.kind === "RATE_LIMITED" && err.retryAfterSeconds === 45 && err.retryable === true
  );

  await assert.rejects(
    () =>
      streamAssistantChat(
        [{ role: "user", content: "Unavailable" }],
        { onToken: () => {}, onCitations: () => {}, onDone: () => {} },
        {
          isOnline: () => true,
          fetchImpl: async () => new Response(JSON.stringify({ error: "Disabled" }), { status: 503 })
        }
      ),
    (err: AssistantRequestError) => err.kind === "SERVICE_UNAVAILABLE" && err.retryable === true
  );

  await assert.rejects(
    () =>
      streamAssistantChat(
        [{ role: "user", content: "Timeout" }],
        { onToken: () => {}, onCitations: () => {}, onDone: () => {} },
        {
          isOnline: () => true,
          fetchImpl: async () => new Response(JSON.stringify({ error: "Timed out" }), { status: 504 })
        }
      ),
    (err: AssistantRequestError) => err.kind === "TIMEOUT" && err.retryable === true
  );

  await assert.rejects(
    () =>
      streamAssistantChat(
        [{ role: "user", content: "Bad payload" }],
        { onToken: () => {}, onCitations: () => {}, onDone: () => {} },
        {
          isOnline: () => true,
          fetchImpl: async () => new Response(JSON.stringify({ error: "Invalid request" }), { status: 400 })
        }
      ),
    (err: AssistantRequestError) => err.kind === "VALIDATION" && err.retryable === false
  );
  console.log("[Test 4] Abort, Offline, Interrupted Stream, 429, 503, 504 & 400 Handling: PASS");

  const uiFiles = [
    path.resolve(process.cwd(), "src/lib/ai/client/assistantClient.ts"),
    path.resolve(process.cwd(), "src/components/ai/PublicAssistantLoader.tsx"),
    path.resolve(process.cwd(), "src/components/ai/PublicAssistantPanel.tsx")
  ];
  for (const file of uiFiles) {
    const src = readFileSync(file, "utf8");
    assert.ok(!src.includes("localStorage"), `Privacy violation: localStorage found in ${file}`);
    assert.ok(!src.includes("sessionStorage"), `Privacy violation: sessionStorage found in ${file}`);
    assert.ok(!src.includes("GEMINI_API_KEY"), `Credential hygiene violation in ${file}`);
    assert.ok(!src.includes("LANGSMITH"), `Tracing restriction violation in ${file}`);
    assert.ok(!src.includes("process.env"), `Server env usage found in client file ${file}`);
    assert.ok(!src.includes("dangerouslySetInnerHTML"), `XSS risk found in ${file}`);
  }

  const loaderSrc = readFileSync(uiFiles[1], "utf8");
  assert.ok(loaderSrc.includes("dynamic(") && loaderSrc.includes("ssr: false"), "Assistant loader must lazy-load panel with ssr: false");
  assert.ok(loaderSrc.includes('pathname?.startsWith("/admin")'), "Assistant loader must stay hidden on /admin routes");

  assert.equal(SUGGESTED_QUESTIONS.length, 4);
  for (const q of SUGGESTED_QUESTIONS) {
    assert.ok(q.question.trim().length > 10 && q.question.length <= MAX_MESSAGE_CHARACTERS);
  }
  console.log("[Test 5] Privacy, Credential Hygiene, Lazy Loading & Suggested Prompts Audit: PASS");
  console.log("ALL 5/5 PHASE 8.6.3 ASSISTANT UI TESTS PASSED!");
}

runTests().catch((err) => {
  console.error("PHASE8_AI_ASSISTANT_UI_SUITE_FAILED:", err);
  process.exit(1);
});

