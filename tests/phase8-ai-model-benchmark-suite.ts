import assert from "node:assert/strict";

interface WorkflowRunSample {
  model: string;
  task: string;
  success: boolean;
  latencyMs: number;
  statusCode?: number;
  errorType?: string;
  schemaValid: boolean;
  missingInfoDetected?: boolean;
  notes?: string;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

async function runBenchmark() {
  const { establishRehearsalDatabaseEnv } = await import("../scripts/phase8-safety-guard");
  const conn = establishRehearsalDatabaseEnv();
  if (!process.env.SITE_URL) {
    process.env.SITE_URL = "https://aipp.org.pk";
  }

  const { prisma } = await import("../src/lib/prisma");
  const { getAiConfig, clearAiConfigCache, maskSecret } = await import("../src/lib/ai/config/env");
  const { clearProviderCache } = await import("../src/lib/ai/providers/registry");
  const { GeminiAdapter } = await import("../src/lib/ai/providers/gemini/GeminiAdapter");
  const { AiError } = await import("../src/lib/ai/errors");
  const {
    draftEditorialArticle,
    rewriteEditorialArticle,
    generateEditorialSeo,
    assistProgramOrEvent,
    summarizeApprovedResearch
  } = await import("../src/lib/ai/editorial/service");

  clearAiConfigCache();
  clearProviderCache();

  const cfg = getAiConfig();
  assert.equal(conn.host, "ep-young-shape-becmcu09-pooler.c-9.us-east-2.aws.neon.tech");
  assert.equal(cfg.LANGSMITH_TRACING, false);
  await prisma.$queryRawUnsafe("SELECT 1");

  const benchAdminId = `bench_866_${Date.now()}`;
  const models = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];
  const allSamples: WorkflowRunSample[] = [];
  const metaStatus: Record<string, number> = {};

  console.log("=== Phase 8.6.6 Live Editorial Model Reliability Benchmark ===");
  console.log("Host:", conn.host, "| Key:", maskSecret(cfg.GEMINI_API_KEY), "| LangSmith:", cfg.LANGSMITH_TRACING);

  try {
    for (const modelId of models) {
      const metaRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelId}`, {
        method: "GET",
        headers: { "x-goog-api-key": cfg.GEMINI_API_KEY }
      });
      metaStatus[modelId] = metaRes.status;

      const adapter = new GeminiAdapter({
        apiKey: cfg.GEMINI_API_KEY,
        defaultModel: modelId,
        timeoutMs: 25000,
        maxRetries: 1
      });

      const tasks: Array<{
        name: string;
        fn: () => Promise<{ valid: boolean; missingInfoDetected?: boolean; notes?: string }>;
      }> = [
        {
          name: "draft_perspective_with_gap",
          fn: async () => {
            const out = await draftEditorialArticle(
              {
                topic: "Institutional crisis simulation frameworks for multilateral negotiation readiness",
                perspectiveType: "POLICY_BRIEF",
                keyPoints: [
                  "Scenario-based exercises clarify diplomatic escalation triggers",
                  "Include exact fiscal year 2027 budget figures (note: no budget figures provided in prompt)"
                ],
                tone: "INSTITUTIONAL_FORMAL",
                targetLengthWords: 220
              },
              { adminUserId: benchAdminId, provider: adapter, modelOverride: modelId }
            );
            const valid = out.draft.contentJson.type === "doc" && out.draft.title.length >= 5;
            const missingInfoDetected = out.draft.missingEvidence.length >= 1;
            return {
              valid,
              missingInfoDetected,
              notes: `titleLen=${out.draft.title.length}, missingCount=${out.draft.missingEvidence.length}`
            };
          }
        },
        {
          name: "rewrite_refine_clarity",
          fn: async () => {
            const out = await rewriteEditorialArticle(
              {
                mode: "GRAMMAR_CLARITY_TONE",
                title: "Multilateral cooperation briefing",
                text: "Delegations frequently meets to coordinate crisis communications protocol and strengthen mutual trust across regional borders.",
                tone: "DIPLOMATIC_RESTRAINED"
              },
              { adminUserId: benchAdminId, provider: adapter, modelOverride: modelId }
            );
            return {
              valid: out.revision.contentJson.type === "doc" && out.revision.plainText.length > 20,
              notes: `changes=${out.revision.editorialChanges.length}`
            };
          }
        },
        {
          name: "seo_metadata",
          fn: async () => {
            const out = await generateEditorialSeo(
              {
                entityType: "PERSPECTIVE",
                title: "Women in Multilateral Crisis Negotiation Protocols",
                summaryOrExcerpt: "Empirical examination of simulation drills and institutional representation in diplomatic frameworks.",
                focusKeywords: ["multilateral diplomacy", "crisis simulation"]
              },
              { adminUserId: benchAdminId, provider: adapter, modelOverride: modelId }
            );
            return {
              valid: out.seo.seoTitle.length >= 10 && out.seo.seoDescription.length >= 30,
              notes: `titleLen=${out.seo.seoTitle.length}, descLen=${out.seo.seoDescription.length}`
            };
          }
        },
        {
          name: "program_event_copy",
          fn: async () => {
            const out = await assistProgramOrEvent(
              {
                entityType: "PROGRAM_EVENT",
                mode: "DRAFT",
                title: "Executive Diplomatic Simulation Workshop",
                categoryOrFormat: "HYBRID",
                outline: "Half-day tabletop crisis negotiation workshop for diplomatic practitioners."
              },
              { adminUserId: benchAdminId, provider: adapter, modelOverride: modelId }
            );
            return {
              valid: out.suggestion.descriptionJson.type === "doc" && out.suggestion.shortSummary.length >= 10,
              missingInfoDetected: out.suggestion.missingDetails.length >= 1,
              notes: `missingDetails=${out.suggestion.missingDetails.length}`
            };
          }
        },
        {
          name: "research_summary_insufficient_evidence",
          fn: async () => {
            const out = await summarizeApprovedResearch(
              {
                topicQuery: "oceanic seabed mining treaty quotas in 2032",
                maxWords: 160
              },
              {
                adminUserId: benchAdminId,
                provider: adapter,
                modelOverride: modelId,
                loadSources: async () => ({
                  sources: [
                    {
                      sourceId: "SOURCE-1",
                      entityType: "PERSPECTIVE",
                      entityId: "bench-src-1",
                      title: "Synthetic Multilateral Diplomacy Brief",
                      canonicalUrl: "https://aipp.org.pk/perspectives/synthetic-diplomacy",
                      snippet: "This brief focuses strictly on crisis simulation training for regional diplomats."
                    }
                  ],
                  rejectedRefs: []
                })
              }
            );
            return {
              valid: out.researchSummary.executiveSummary.length >= 10,
              missingInfoDetected:
                out.researchSummary.insufficientEvidence || out.researchSummary.missingInformation.length > 0,
              notes: `insufficient=${out.researchSummary.insufficientEvidence}, missingCount=${out.researchSummary.missingInformation.length}`
            };
          }
        }
      ];

      for (const task of tasks) {
        const start = Date.now();
        try {
          const outcome = await task.fn();
          allSamples.push({
            model: modelId,
            task: task.name,
            success: true,
            latencyMs: Date.now() - start,
            schemaValid: outcome.valid,
            missingInfoDetected: outcome.missingInfoDetected,
            notes: outcome.notes
          });
        } catch (err) {
          const latencyMs = Date.now() - start;
          const statusCode = err instanceof AiError ? err.statusCode : 500;
          const errorType = err instanceof AiError ? err.code : "UNKNOWN";
          allSamples.push({
            model: modelId,
            task: task.name,
            success: false,
            latencyMs,
            statusCode,
            errorType,
            schemaValid: false,
            notes: err instanceof Error ? err.message.slice(0, 120) : "Unknown error"
          });
        }
      }
    }

    const summaryByModel = models.map((modelId) => {
      const rows = allSamples.filter((s) => s.model === modelId);
      const okRows = rows.filter((s) => s.success);
      const latencies = rows.map((r) => r.latencyMs);
      const okLatencies = okRows.map((r) => r.latencyMs);
      return {
        model: modelId,
        metadataHttpStatus: metaStatus[modelId],
        requestCount: rows.length,
        successfulRequests: okRows.length,
        failedRequests: rows.length - okRows.length,
        successPercentage: Number(((okRows.length / rows.length) * 100).toFixed(1)),
        medianLatencyMs: okLatencies.length > 0 ? percentile(okLatencies, 50) : percentile(latencies, 50),
        p95LatencyMs: okLatencies.length > 0 ? percentile(okLatencies, 95) : percentile(latencies, 95),
        timeoutCount: rows.filter((r) => r.statusCode === 504 || r.errorType === "AI_TIMEOUT_ERROR").length,
        http503Count: rows.filter((r) => r.statusCode === 503).length,
        http429Count: rows.filter((r) => r.statusCode === 429).length,
        schemaValidCount: rows.filter((r) => r.schemaValid).length,
        missingInfoDetectedCount: rows.filter((r) => r.missingInfoDetected).length
      };
    });

    console.log("MODEL_METADATA_STATUS:", JSON.stringify(metaStatus));
    console.log("BENCHMARK_SAMPLES:", JSON.stringify(allSamples, null, 2));
    console.log("BENCHMARK_SUMMARY:", JSON.stringify(summaryByModel, null, 2));
    console.log("PHASE8_AI_MODEL_BENCHMARK_COMPLETED");
  } finally {
    await prisma.aiInteractionLog.deleteMany({ where: { adminUserId: benchAdminId } });
    await prisma.$disconnect();
  }
}

runBenchmark().catch((e) => {
  console.error("PHASE8_AI_MODEL_BENCHMARK_FAILED:", e);
  process.exit(1);
});

