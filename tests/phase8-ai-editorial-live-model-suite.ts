import assert from "node:assert/strict";
import { z } from "zod";

async function main() {
  const { establishRehearsalDatabaseEnv } = await import("../scripts/phase8-safety-guard");
  const conn = establishRehearsalDatabaseEnv();
  if (!process.env.SITE_URL) {
    process.env.SITE_URL = "https://aipp.org.pk";
  }

  const { prisma } = await import("../src/lib/prisma");
  const { getAiConfig, clearAiConfigCache, maskSecret } = await import("../src/lib/ai/config/env");
  const { clearProviderCache } = await import("../src/lib/ai/providers/registry");
  const { GeminiAdapter } = await import("../src/lib/ai/providers/gemini/GeminiAdapter");
  const { AiRateLimitError, AiTimeoutError } = await import("../src/lib/ai/errors");
  const {
    draftEditorialArticle,
    rewriteEditorialArticle,
    generateEditorialSeo,
    generateEditorialSocial,
    assistProgramOrEvent,
    summarizeApprovedResearch
  } = await import("../src/lib/ai/editorial/service");

  clearAiConfigCache();
  clearProviderCache();

  const cfg = getAiConfig();
  assert.equal(conn.host, "ep-young-shape-becmcu09-pooler.c-9.us-east-2.aws.neon.tech");
  assert.equal(cfg.AI_EDITORIAL_MODEL, "gemini-3.8-flash");
  assert.equal(cfg.LANGSMITH_TRACING, false);
  assert.ok(cfg.GEMINI_API_KEY.trim().length > 10);

  console.log("=== Phase 8.6.5 Live Editorial Model Verification ===");
  console.log("Target Host:", conn.host, "| Editorial Model:", cfg.AI_EDITORIAL_MODEL, "| Key:", maskSecret(cfg.GEMINI_API_KEY));

  const modelCheckRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${cfg.AI_EDITORIAL_MODEL}`,
    {
      method: "GET",
      headers: { "x-goog-api-key": cfg.GEMINI_API_KEY }
    }
  );
  assert.equal(modelCheckRes.status, 200, `Expected ${cfg.AI_EDITORIAL_MODEL} availability 200 OK, got ${modelCheckRes.status}`);
  const modelMeta = (await modelCheckRes.json()) as { name?: string; displayName?: string };
  console.log("Model Confirmed:", modelMeta.name, "| Display:", modelMeta.displayName);

  const syntheticAdminId = `live_ed_${Date.now()}`;
  const metrics: Array<{ workflow: string; latencyMs: number; model: string }> = [];
  const logStart = new Date();

  try {
    const adapter = new GeminiAdapter({
      apiKey: cfg.GEMINI_API_KEY,
      defaultModel: cfg.AI_EDITORIAL_MODEL,
      timeoutMs: cfg.AI_TIMEOUT_MS,
      maxRetries: cfg.AI_MAX_RETRIES
    });

    const draftOut = await draftEditorialArticle(
      {
        topic: "Multilateral treaty verification mechanisms in synthetic diplomatic exercises",
        perspectiveType: "POLICY_BRIEF",
        keyPoints: ["Transparent verification fosters trust", "Early-warning consultation reduces miscalculation"],
        tone: "INSTITUTIONAL_FORMAL",
        targetLengthWords: 220
      },
      { adminUserId: syntheticAdminId, provider: adapter }
    );
    assert.equal(draftOut.model, "gemini-3.8-flash");
    assert.equal(draftOut.draft.contentJson.type, "doc");
    assert.ok(draftOut.draft.title.length >= 5);
    metrics.push({ workflow: "draftEditorialArticle", latencyMs: draftOut.latencyMs, model: draftOut.model });

    const rewriteOut = await rewriteEditorialArticle(
      {
        mode: "GRAMMAR_CLARITY_TONE",
        title: "Treaty talks note",
        text: "Delegates meets regularly for exchange view on regional treaty monitoring and verification.",
        tone: "DIPLOMATIC_RESTRAINED"
      },
      { adminUserId: syntheticAdminId, provider: adapter }
    );
    assert.equal(rewriteOut.revision.contentJson.type, "doc");
    assert.ok(rewriteOut.revision.plainText.length > 15);
    metrics.push({ workflow: "rewriteEditorialArticle", latencyMs: rewriteOut.latencyMs, model: rewriteOut.model });

    const seoOut = await generateEditorialSeo(
      {
        entityType: "PERSPECTIVE",
        title: "Multilateral Treaty Verification Frameworks",
        summaryOrExcerpt: "Synthetic brief evaluating transparency mechanisms and structured consultation in diplomatic agreements.",
        focusKeywords: ["treaty verification", "multilateral diplomacy"]
      },
      { adminUserId: syntheticAdminId, provider: adapter }
    );
    assert.ok(seoOut.seo.seoTitle.length >= 10);
    assert.ok(seoOut.seo.seoDescription.length >= 30);
    metrics.push({ workflow: "generateEditorialSeo", latencyMs: seoOut.latencyMs, model: seoOut.model });

    const socialOut = await generateEditorialSocial(
      {
        title: "Multilateral Treaty Verification Frameworks",
        summary: "Synthetic brief examining transparency mechanisms in multilateral diplomacy.",
        canonicalUrl: "https://aipp.org.pk/perspectives/sample",
        platforms: ["LINKEDIN", "NEWSLETTER_TEASER"],
        tone: "INSTITUTIONAL_FORMAL"
      },
      { adminUserId: syntheticAdminId, provider: adapter }
    );
    assert.ok(socialOut.social.captions.length >= 1);
    metrics.push({ workflow: "generateEditorialSocial", latencyMs: socialOut.latencyMs, model: socialOut.model });

    const progOut = await assistProgramOrEvent(
      {
        entityType: "PROGRAM_EVENT",
        mode: "DRAFT",
        title: "Synthetic Symposium on Diplomatic Forecasting",
        categoryOrFormat: "HYBRID",
        outline: "Panel examination of structured multilateral crisis exercises."
      },
      { adminUserId: syntheticAdminId, provider: adapter }
    );
    assert.equal(progOut.suggestion.descriptionJson.type, "doc");
    assert.ok(progOut.suggestion.shortSummary.length >= 10);
    metrics.push({ workflow: "assistProgramOrEvent", latencyMs: progOut.latencyMs, model: progOut.model });

    const summaryOut = await summarizeApprovedResearch(
      { topicQuery: "multilateral diplomacy and methodology pillars", maxWords: 180 },
      {
        adminUserId: syntheticAdminId,
        provider: adapter,
        loadSources: async () => ({
          sources: [
            {
              sourceId: "SOURCE-1",
              entityType: "PERSPECTIVE",
              entityId: "synth-live-p1",
              title: "Synthetic Diplomacy Brief",
              canonicalUrl: "https://aipp.org.pk/perspectives/synthetic-diplomacy-brief",
              snippet: "Empirical policy research and scenario simulation prepare diplomats for complex multilateral negotiations."
            }
          ],
          rejectedRefs: []
        })
      }
    );
    assert.ok(summaryOut.researchSummary.executiveSummary.length > 20);
    metrics.push({ workflow: "summarizeApprovedResearch", latencyMs: summaryOut.latencyMs, model: summaryOut.model });

    const originalFetch = global.fetch;
    try {
      const retryAdapter = new GeminiAdapter({ apiKey: cfg.GEMINI_API_KEY, defaultModel: cfg.AI_EDITORIAL_MODEL, maxRetries: 1, timeoutMs: 3000 });
      let attempts = 0;
      global.fetch = async () => {
        attempts += 1;
        return new Response(JSON.stringify({ error: { message: "Rate limited" } }), { status: 429, headers: { "Retry-After": "1" } });
      };
      await assert.rejects(
        () => retryAdapter.generateStructured({ prompt: "test", schema: z.object({ ok: z.boolean() }) }),
        (e: unknown) => e instanceof AiRateLimitError
      );
      assert.equal(attempts, 2);

      const timeoutAdapter = new GeminiAdapter({ apiKey: cfg.GEMINI_API_KEY, defaultModel: cfg.AI_EDITORIAL_MODEL, maxRetries: 0, timeoutMs: 20 });
      global.fetch = async (_u, init) =>
        new Promise((_res, rej) => {
          init?.signal?.addEventListener("abort", () => rej(new DOMException("Aborted", "AbortError")));
        });
      await assert.rejects(
        () => timeoutAdapter.generateStructured({ prompt: "test", schema: z.object({ ok: z.boolean() }) }),
        (e: unknown) => e instanceof AiTimeoutError
      );
    } finally {
      global.fetch = originalFetch;
    }

    const createdLogs = await prisma.aiInteractionLog.findMany({
      where: { adminUserId: syntheticAdminId, createdAt: { gte: logStart } }
    });
    assert.equal(createdLogs.length, 6);
    for (const log of createdLogs) {
      assert.equal(log.interface, "ADMIN_EDITORIAL");
      assert.equal(log.model, "gemini-3.8-flash");
      assert.ok(!JSON.stringify(log).includes("Multilateral treaty verification mechanisms"));
    }

    console.log("LIVE_EDITORIAL_LATENCY_METRICS:", JSON.stringify(metrics, null, 2));
    console.log("ALL LIVE GEMINI-3.8-FLASH EDITORIAL WORKFLOWS & RESILIENCE CHECKS PASSED!");
  } finally {
    await prisma.aiInteractionLog.deleteMany({ where: { adminUserId: syntheticAdminId } });
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("PHASE8_AI_EDITORIAL_LIVE_MODEL_FAILED:", e);
  process.exit(1);
});