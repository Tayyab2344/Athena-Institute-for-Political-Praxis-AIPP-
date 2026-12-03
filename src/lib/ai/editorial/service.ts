import crypto from "crypto";
import { z } from "zod";
import { getAiConfig, isAiEnabled } from "@/lib/ai/config/env";
import { getAiProvider } from "@/lib/ai/providers/registry";
import { AiProviderAdapter } from "@/lib/ai/providers/interfaces/AiProvider";
import { AiConfigurationError } from "@/lib/ai/errors";
import { logAiInteraction } from "@/lib/ai/usage/logger";
import {
  acquireAiConcurrencySlot,
  assertWithinMonthlyBudget,
  calculateEstimatedAiCostUsd
} from "@/lib/ai/usage/guards";
import { emitLangSmithTrace } from "@/lib/ai/observability/langsmith";
import { validateModelCitations } from "@/lib/ai/citation";
import {
  EDITORIAL_SYSTEM_INSTRUCTION,
  buildDraftArticlePrompt,
  buildProgramEventPrompt,
  buildResearchSummaryPrompt,
  buildRewriteArticlePrompt,
  buildSeoPrompt,
  buildSocialCaptionsPrompt
} from "@/lib/ai/prompts/adminEditorialPrompts";
import {
  DraftArticleInput,
  GenerateSeoInput,
  GenerateSocialInput,
  ProgramEventAssistInput,
  RewriteArticleInput,
  SummarizeResearchInput,
  draftArticleModelOutputSchema,
  generateSeoModelOutputSchema,
  generateSocialModelOutputSchema,
  programEventModelOutputSchema,
  rewriteModelOutputSchema,
  summarizeResearchModelOutputSchema
} from "@/lib/validations/aiEditorial";
import {
  buildTipTapFromSections,
  extractEditablePlainText,
  normalizeSlugSuggestion,
  sanitizeEditorialUrl,
  sanitizePlainEditorialText
} from "./sanitizer";
import { ApprovedSourceRef, loadApprovedPublicSources } from "./approvedSources";

export const EDITORIAL_ADVISORY_NOTE =
  "AI draft suggestion only. Administrator review and explicit save/publish actions are required before modifying CMS records.";

export interface EditorialExecutionContext {
  adminUserId: string;
  requestId?: string;
  provider?: AiProviderAdapter;
  modelOverride?: string;
  abortSignal?: AbortSignal;
  loadSources?: (options: {
    sourceRefs?: ApprovedSourceRef[];
    topicQuery?: string;
    provider?: AiProviderAdapter;
  }) => ReturnType<typeof loadApprovedPublicSources>;
}

function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

async function runStructuredEditorialTask<T>(params: {
  action: string;
  prompt: string;
  schema: z.ZodType<T>;
  temperature: number;
  ctx: EditorialExecutionContext;
}): Promise<{ data: T; requestId: string; model: string; provider: string; latencyMs: number }> {
  const config = getAiConfig();
  const requestId = params.ctx.requestId || `req_adm_${crypto.randomUUID().slice(0, 12)}`;

  if (!params.ctx.provider && !isAiEnabled(config)) {
    throw new AiConfigurationError("Editorial AI provider credentials are not configured.");
  }

  await assertWithinMonthlyBudget();
  const releaseConcurrency = acquireAiConcurrencySlot();

  const provider = params.ctx.provider || getAiProvider(config.AI_DEFAULT_PROVIDER);
  const model = params.ctx.modelOverride || config.AI_EDITORIAL_MODEL;
  const startTime = Date.now();

  try {
    const data = await provider.generateStructured<T>({
      prompt: params.prompt,
      systemInstruction: EDITORIAL_SYSTEM_INSTRUCTION,
      model,
      temperature: params.temperature,
      maxTokens: 2048,
      schema: params.schema,
      schemaName: params.action,
      abortSignal: params.ctx.abortSignal
    });

    const latencyMs = Math.max(1, Date.now() - startTime);
    const promptTokens = estimateTokenCount(EDITORIAL_SYSTEM_INSTRUCTION + params.prompt);
    const responseTokens = estimateTokenCount(JSON.stringify(data));
    const estimatedCostUsd = calculateEstimatedAiCostUsd(model, promptTokens, responseTokens);

    await logAiInteraction({
      requestId,
      interface: "ADMIN_EDITORIAL",
      adminUserId: params.ctx.adminUserId,
      action: params.action,
      promptTokens,
      responseTokens,
      latencyMs,
      provider: provider.name,
      model,
      estimatedCostUsd,
      status: "SUCCESS"
    });

    void emitLangSmithTrace({
      runId: requestId,
      interface: "ADMIN_EDITORIAL",
      action: params.action,
      provider: provider.name,
      model,
      latencyMs,
      promptTokens,
      responseTokens,
      estimatedCostUsd,
      evaluationOutcome: "SCHEMA_VALIDATED",
      status: "SUCCESS"
    });

    return {
      data,
      requestId,
      model,
      provider: provider.name,
      latencyMs
    };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - startTime);
    const promptTokens = estimateTokenCount(params.prompt);
    await logAiInteraction({
      requestId,
      interface: "ADMIN_EDITORIAL",
      adminUserId: params.ctx.adminUserId,
      action: params.action,
      promptTokens,
      responseTokens: 0,
      latencyMs,
      provider: provider.name,
      model,
      estimatedCostUsd: 0,
      status: "ERROR"
    });
    void emitLangSmithTrace({
      runId: requestId,
      interface: "ADMIN_EDITORIAL",
      action: params.action,
      provider: provider.name,
      model,
      latencyMs,
      promptTokens,
      responseTokens: 0,
      estimatedCostUsd: 0,
      status: "ERROR",
      errorMessage: err instanceof Error ? err.message : "Editorial AI error"
    });
    throw err;
  } finally {
    releaseConcurrency();
  }
}

export async function draftEditorialArticle(input: DraftArticleInput, ctx: EditorialExecutionContext) {
  const prompt = buildDraftArticlePrompt(input);
  const { data, requestId, model, provider, latencyMs } = await runStructuredEditorialTask({
    action: "editorial_draft_article",
    prompt,
    schema: draftArticleModelOutputSchema,
    temperature: 0.4,
    ctx
  });

  const tiptap = buildTipTapFromSections(data.sections);

  return {
    requestId,
    provider,
    model,
    latencyMs,
    draftOnly: true as const,
    autoPublished: false as const,
    advisoryNote: EDITORIAL_ADVISORY_NOTE,
    draft: {
      title: sanitizePlainEditorialText(data.title, 200),
      slugSuggestion: normalizeSlugSuggestion(data.title),
      type: input.perspectiveType,
      excerpt: sanitizePlainEditorialText(data.excerpt, 500),
      contentJson: tiptap.contentJson,
      contentHtml: tiptap.contentHtml,
      readingTimeMinutes: tiptap.readingTimeMinutes,
      suggestedTags: data.suggestedTags.map((t) => sanitizePlainEditorialText(t, 50)).filter(Boolean),
      missingEvidence: data.missingEvidence.map((m) => sanitizePlainEditorialText(m, 400)).filter(Boolean)
    }
  };
}

export async function rewriteEditorialArticle(input: RewriteArticleInput, ctx: EditorialExecutionContext) {
  const extractedText = extractEditablePlainText(input);
  if (!extractedText || extractedText.length < 10) {
    throw new AiConfigurationError("Provide valid article text, HTML, or TipTap contentJson to process.");
  }

  const prompt = buildRewriteArticlePrompt(input, extractedText);
  const { data, requestId, model, provider, latencyMs } = await runStructuredEditorialTask({
    action: input.mode === "GRAMMAR_CLARITY_TONE" ? "editorial_refine_grammar" : "editorial_rewrite_article",
    prompt,
    schema: rewriteModelOutputSchema,
    temperature: input.mode === "GRAMMAR_CLARITY_TONE" ? 0.15 : 0.3,
    ctx
  });

  const tiptap = buildTipTapFromSections(data.sections);

  return {
    requestId,
    provider,
    model,
    latencyMs,
    draftOnly: true as const,
    autoPublished: false as const,
    advisoryNote: EDITORIAL_ADVISORY_NOTE,
    revision: {
      mode: input.mode,
      revisedTitle: data.revisedTitle ? sanitizePlainEditorialText(data.revisedTitle, 200) : undefined,
      contentJson: tiptap.contentJson,
      contentHtml: tiptap.contentHtml,
      plainText: tiptap.plainText,
      readingTimeMinutes: tiptap.readingTimeMinutes,
      editorialChanges: data.editorialChanges.map((c) => sanitizePlainEditorialText(c, 400)).filter(Boolean),
      missingEvidence: data.missingEvidence.map((m) => sanitizePlainEditorialText(m, 400)).filter(Boolean)
    }
  };
}

export async function generateEditorialSeo(input: GenerateSeoInput, ctx: EditorialExecutionContext) {
  const prompt = buildSeoPrompt(input);
  const { data, requestId, model, provider, latencyMs } = await runStructuredEditorialTask({
    action: "editorial_generate_seo",
    prompt,
    schema: generateSeoModelOutputSchema,
    temperature: 0.2,
    ctx
  });

  return {
    requestId,
    provider,
    model,
    latencyMs,
    draftOnly: true as const,
    autoPublished: false as const,
    advisoryNote: EDITORIAL_ADVISORY_NOTE,
    seo: {
      entityType: input.entityType,
      seoTitle: sanitizePlainEditorialText(data.seoTitle, 120),
      seoDescription: sanitizePlainEditorialText(data.seoDescription, 320),
      slugSuggestion: normalizeSlugSuggestion(data.slugSuggestion || input.title),
      keywords: data.keywords.map((k) => sanitizePlainEditorialText(k, 60)).filter(Boolean),
      rationale: data.rationale.map((r) => sanitizePlainEditorialText(r, 300)).filter(Boolean)
    }
  };
}

export async function generateEditorialSocial(input: GenerateSocialInput, ctx: EditorialExecutionContext) {
  const safeCanonical = sanitizeEditorialUrl(input.canonicalUrl);
  const prompt = buildSocialCaptionsPrompt(input, safeCanonical);
  const { data, requestId, model, provider, latencyMs } = await runStructuredEditorialTask({
    action: "editorial_generate_social",
    prompt,
    schema: generateSocialModelOutputSchema,
    temperature: 0.35,
    ctx
  });

  return {
    requestId,
    provider,
    model,
    latencyMs,
    draftOnly: true as const,
    autoPublished: false as const,
    advisoryNote: EDITORIAL_ADVISORY_NOTE,
    social: {
      canonicalUrlUsed: safeCanonical,
      captions: data.captions.map((c) => {
        const cleanCaption = sanitizePlainEditorialText(c.caption, 1500);
        return {
          platform: c.platform,
          caption: cleanCaption,
          hashtags: c.hashtags.map((h) => sanitizePlainEditorialText(h, 40)).filter(Boolean),
          characterCount: cleanCaption.length
        };
      }),
      notes: data.notes.map((n) => sanitizePlainEditorialText(n, 300)).filter(Boolean)
    }
  };
}

export async function assistProgramOrEvent(input: ProgramEventAssistInput, ctx: EditorialExecutionContext) {
  const prompt = buildProgramEventPrompt(input);
  const { data, requestId, model, provider, latencyMs } = await runStructuredEditorialTask({
    action: "editorial_program_event_assist",
    prompt,
    schema: programEventModelOutputSchema,
    temperature: 0.3,
    ctx
  });

  const tiptap = buildTipTapFromSections(data.sections);

  return {
    requestId,
    provider,
    model,
    latencyMs,
    draftOnly: true as const,
    autoPublished: false as const,
    advisoryNote: EDITORIAL_ADVISORY_NOTE,
    suggestion: {
      entityType: input.entityType,
      mode: input.mode,
      suggestedTitle: sanitizePlainEditorialText(data.suggestedTitle, 200),
      slugSuggestion: normalizeSlugSuggestion(data.suggestedTitle),
      shortSummary: sanitizePlainEditorialText(data.shortSummary, 450),
      descriptionJson: tiptap.contentJson,
      descriptionHtml: tiptap.contentHtml,
      descriptionPlainText: tiptap.plainText,
      missingDetails: data.missingDetails.map((d) => sanitizePlainEditorialText(d, 300)).filter(Boolean)
    }
  };
}

export async function summarizeApprovedResearch(
  input: SummarizeResearchInput,
  ctx: EditorialExecutionContext
) {
  const config = getAiConfig();
  if (!ctx.provider && !isAiEnabled(config)) {
    throw new AiConfigurationError("Editorial AI provider credentials are not configured.");
  }
  const providerForRetrieval = ctx.provider || getAiProvider(config.AI_DEFAULT_PROVIDER);

  const sourceLoader = ctx.loadSources || loadApprovedPublicSources;
  const loaded = await sourceLoader({
    sourceRefs: input.sourceRefs,
    topicQuery: input.topicQuery,
    provider: providerForRetrieval
  });

  if (loaded.sources.length === 0) {
    const requestId = ctx.requestId || `req_adm_${crypto.randomUUID().slice(0, 12)}`;
    return {
      requestId,
      provider: providerForRetrieval?.name || config.AI_DEFAULT_PROVIDER,
      model: config.AI_EDITORIAL_MODEL,
      latencyMs: 0,
      draftOnly: true as const,
      autoPublished: false as const,
      advisoryNote: EDITORIAL_ADVISORY_NOTE,
      researchSummary: {
        executiveSummary:
          "No approved published AIPP public records matched the provided source references or topic query.",
        keyFindings: [] as string[],
        insufficientEvidence: true,
        missingInformation: [
          "Approved and published AIPP public content covering the requested topic or references is missing or remains in DRAFT status."
        ],
        sources: [] as Array<{ sourceId: string; title: string; canonicalUrl: string }>,
        excludedSourceRefs: loaded.rejectedRefs
      }
    };
  }

  const prompt = buildResearchSummaryPrompt(input, loaded.sources);
  const { data, requestId, model, provider, latencyMs } = await runStructuredEditorialTask({
    action: "editorial_summarize_research",
    prompt,
    schema: summarizeResearchModelOutputSchema,
    temperature: 0.15,
    ctx
  });

  const citationOrder: string[] = [];
  const validatedSummary = validateModelCitations(
    sanitizePlainEditorialText(data.executiveSummary, 4000),
    loaded.sources,
    citationOrder
  );

  const validatedFindings = data.keyFindings.map((finding) => {
    const sanitized = validateModelCitations(
      sanitizePlainEditorialText(finding, 500),
      loaded.sources,
      citationOrder
    );
    return sanitized.cleanText;
  });

  const combinedCitations = citationOrder.map((key) => {
    const match = loaded.sources.find((s) => s.canonicalUrl.trim().toLowerCase() === key);
    return match
      ? {
          sourceId: match.sourceId,
          title: match.title,
          canonicalUrl: match.canonicalUrl
        }
      : null;
  }).filter((item): item is { sourceId: string; title: string; canonicalUrl: string } => item !== null);

  return {
    requestId,
    provider,
    model,
    latencyMs,
    draftOnly: true as const,
    autoPublished: false as const,
    advisoryNote: EDITORIAL_ADVISORY_NOTE,
    researchSummary: {
      executiveSummary: validatedSummary.cleanText,
      keyFindings: validatedFindings.filter(Boolean),
      insufficientEvidence: data.insufficientEvidence,
      missingInformation: data.missingInformation.map((m) => sanitizePlainEditorialText(m, 400)).filter(Boolean),
      sources:
        combinedCitations.length > 0
          ? combinedCitations
          : loaded.sources.map((s) => ({
              sourceId: s.sourceId,
              title: s.title,
              canonicalUrl: s.canonicalUrl
            })),
      excludedSourceRefs: loaded.rejectedRefs
    }
  };
}
