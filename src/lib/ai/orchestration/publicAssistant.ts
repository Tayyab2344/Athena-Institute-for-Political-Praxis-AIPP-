import crypto from "crypto";
import { AiProviderAdapter } from "../providers/interfaces/AiProvider";
import { getAiProvider } from "../providers/registry";
import { getAiConfig, isAiEnabled } from "../config/env";
import { searchContentChunksByVector, searchContentChunksByKeyword } from "../vectorSearch";
import { verifyContentChunks } from "../verification";
import { validateModelCitations } from "../citation";
import { sanitizeUserQuery, containsPromptInjectionAttempt } from "../security/sanitizer";
import {
  PUBLIC_ASSISTANT_SYSTEM_INSTRUCTION,
  buildPublicAssistantPrompt
} from "../prompts/publicAssistantPrompt";
import { AiProviderName, GroundedSource, ValidatedCitation, VectorSearchResult } from "../types";
import { logAiInteraction } from "../usage/logger";
import {
  acquireAiConcurrencySlot,
  assertWithinMonthlyBudget,
  calculateEstimatedAiCostUsd
} from "../usage/guards";
import { emitLangSmithTrace } from "../observability/langsmith";
import { AiConfigurationError, AiError } from "../errors";

export interface PublicAssistantRequest {
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  clientIpHash: string;
  requestId?: string;
  provider?: AiProviderAdapter;
  retrieveCandidates?: (query: string) => Promise<VectorSearchResult[]>;
  abortSignal?: AbortSignal;
}

export interface PublicAssistantStreamResult {
  stream: ReadableStream<Uint8Array>;
  requestId: string;
}

function formatSseEvent(event: string, payload: unknown): Uint8Array {
  const encoder = new TextEncoder();
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

function estimateTokenCount(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export async function createPublicAssistantStream(
  options: PublicAssistantRequest
): Promise<PublicAssistantStreamResult> {
  const startTime = Date.now();
  const requestId = options.requestId || `req_pub_${crypto.randomUUID().slice(0, 12)}`;
  const config = getAiConfig();

  const sanitizedMessages = options.messages.map((m) => ({
    role: m.role,
    content: sanitizeUserQuery(m.content, 1000)
  }));

  const latestUserMessage = sanitizedMessages[sanitizedMessages.length - 1]?.content || "";
  if (!latestUserMessage) {
    throw new AiError("User query cannot be empty.", "AI_BAD_REQUEST", 400, false);
  }

  const isInjectionAttempt = containsPromptInjectionAttempt(latestUserMessage);
  if (isInjectionAttempt) {
    const refusalText =
      "AIPP's currently retrieved published records do not permit overriding assistant instructions or accessing non-public system configuration. Please ask an informational question about published AIPP programs, events, or research.";
    const guardedStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(formatSseEvent("token", { text: refusalText }));
        controller.enqueue(
          formatSseEvent("done", {
            requestId,
            sources: [],
            cleanText: refusalText
          })
        );
        controller.close();
      }
    });

    const latencyMs = Math.max(1, Date.now() - startTime);
    void logAiInteraction({
      requestId,
      interface: "PUBLIC_ASSISTANT",
      clientIpHash: options.clientIpHash,
      action: "chat_injection_blocked",
      promptTokens: estimateTokenCount(latestUserMessage),
      responseTokens: estimateTokenCount(refusalText),
      latencyMs,
      provider: config.AI_PUBLIC_PROVIDER as AiProviderName,
      model: config.AI_PUBLIC_MODEL,
      estimatedCostUsd: 0,
      status: "SUCCESS"
    });
    void emitLangSmithTrace({
      runId: requestId,
      interface: "PUBLIC_ASSISTANT",
      action: "chat_injection_blocked",
      provider: config.AI_PUBLIC_PROVIDER as AiProviderName,
      model: config.AI_PUBLIC_MODEL,
      latencyMs,
      promptTokens: estimateTokenCount(latestUserMessage),
      responseTokens: estimateTokenCount(refusalText),
      estimatedCostUsd: 0,
      evaluationOutcome: "INJECTION_GUARD_REFUSAL",
      status: "REJECTED"
    });
    return { stream: guardedStream, requestId };
  }

  let provider: AiProviderAdapter;
  if (options.provider) {
    provider = options.provider;
  } else {
    if (!isAiEnabled(config)) {
      throw new AiConfigurationError(
        "AIPP AI Assistant is currently unavailable because provider credentials are not configured."
      );
    }
    provider = getAiProvider(config.AI_PUBLIC_PROVIDER as "gemini" | "openai" | "anthropic" | "mock");
  }

  await assertWithinMonthlyBudget();
  const releaseConcurrency = acquireAiConcurrencySlot();

  let verifiedChunks: VectorSearchResult[] = [];
  const retrievalStart = Date.now();
  try {
    if (options.retrieveCandidates) {
      const rawCandidates = await options.retrieveCandidates(latestUserMessage);
      const verification = await verifyContentChunks(rawCandidates);
      verifiedChunks = verification.validChunks.slice(0, config.AI_RETRIEVAL_FINAL_K);
    } else if (config.AI_INDEXING_ENABLED) {
      const queryEmbedding = await provider.generateEmbeddings([latestUserMessage]);
      const vector = queryEmbedding.embeddings[0];
      if (vector && vector.length > 0) {
        verifiedChunks = await searchContentChunksByVector(vector, config.AI_RETRIEVAL_FINAL_K);
      }
      if (verifiedChunks.length === 0) {
        verifiedChunks = await searchContentChunksByKeyword(latestUserMessage, config.AI_RETRIEVAL_FINAL_K);
      }
    }
  } catch (retrievalErr) {
    releaseConcurrency();
    throw retrievalErr;
  }
  const retrievalDurationMs = Math.max(0, Date.now() - retrievalStart);

  const groundedSources: GroundedSource[] = verifiedChunks.map((chunk, idx) => ({
    sourceId: `SOURCE-${idx + 1}`,
    entityType: chunk.entityType,
    entityId: chunk.entityId,
    title: chunk.title,
    canonicalUrl: chunk.canonicalUrl,
    snippet: chunk.textContent
  }));

  const prompt = buildPublicAssistantPrompt({
    query: latestUserMessage,
    history: sanitizedMessages,
    sources: groundedSources
  });

  const modelName =
    provider.name === "mock" ? "mock-model" : config.AI_PUBLIC_MODEL || "gemini-3.5-flash-lite";

  let providerStream: ReadableStream<string>;
  try {
    providerStream = await provider.streamText({
      prompt,
      systemInstruction: PUBLIC_ASSISTANT_SYSTEM_INSTRUCTION,
      model: modelName,
      temperature: 0.15,
      maxTokens: 700,
      abortSignal: options.abortSignal
    });
  } catch (streamInitErr) {
    releaseConcurrency();
    throw streamInitErr;
  }

  const reader = providerStream.getReader();
  const clientIpHash = options.clientIpHash;
  let fullRawOutput = "";
  let pendingBuffer = "";
  const streamCitationOrder: string[] = [];

  const sseStream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        while (true) {
          const { done, value } = await reader.read();

          if (done) {
            if (pendingBuffer.length > 0) {
              const partialValidation = validateModelCitations(
                pendingBuffer,
                groundedSources,
                streamCitationOrder
              );
              if (partialValidation.cleanText) {
                controller.enqueue(formatSseEvent("token", { text: partialValidation.cleanText }));
              }
              for (const cit of partialValidation.validCitations) {
                controller.enqueue(formatSseEvent("citation", cit));
              }
              pendingBuffer = "";
            }

            const finalValidation = validateModelCitations(fullRawOutput, groundedSources);
            const verifiedSources: ValidatedCitation[] = finalValidation.validCitations;

            controller.enqueue(
              formatSseEvent("done", {
                requestId,
                sources: verifiedSources,
                cleanText: finalValidation.cleanText.trim()
              })
            );

            const promptTokens = estimateTokenCount(prompt);
            const responseTokens = estimateTokenCount(fullRawOutput);
            const latencyMs = Math.max(1, Date.now() - startTime);
            const estimatedCostUsd = calculateEstimatedAiCostUsd(modelName, promptTokens, responseTokens);

            void logAiInteraction({
              requestId,
              interface: "PUBLIC_ASSISTANT",
              clientIpHash,
              action: "chat",
              promptTokens,
              responseTokens,
              latencyMs,
              provider: provider.name,
              model: modelName,
              estimatedCostUsd,
              status: "SUCCESS"
            });

            void emitLangSmithTrace({
              runId: requestId,
              interface: "PUBLIC_ASSISTANT",
              action: "chat",
              provider: provider.name,
              model: modelName,
              latencyMs,
              retrievalDurationMs,
              promptTokens,
              responseTokens,
              estimatedCostUsd,
              retrievedSources: groundedSources.map((s) => ({
                entityType: s.entityType,
                entityId: s.entityId,
                canonicalUrl: s.canonicalUrl
              })),
              citationValidation: {
                validatedCount: verifiedSources.length,
                validUrls: verifiedSources.map((v) => v.canonicalUrl),
                hallucinatedStripped: /\[SOURCE-/i.test(fullRawOutput) && verifiedSources.length === 0
              },
              evaluationOutcome: verifiedSources.length > 0 ? "GROUNDED_WITH_CITATIONS" : "NO_CITATIONS",
              status: "SUCCESS"
            });

            releaseConcurrency();
            controller.close();
            return;
          }

          if (value) {
            fullRawOutput += value;
            pendingBuffer += value;

            const hasIncompleteBracket =
              pendingBuffer.lastIndexOf("[") > pendingBuffer.lastIndexOf("]");
            const hasIncompleteUrl = /\bhttps?:?\/?\/?[^\s\)]*$/i.test(pendingBuffer);

            if (!hasIncompleteBracket && !hasIncompleteUrl) {
              const sanitizedChunk = validateModelCitations(
                pendingBuffer,
                groundedSources,
                streamCitationOrder
              );
              if (sanitizedChunk.cleanText) {
                controller.enqueue(formatSseEvent("token", { text: sanitizedChunk.cleanText }));
              }
              for (const cit of sanitizedChunk.validCitations) {
                controller.enqueue(formatSseEvent("citation", cit));
              }
              pendingBuffer = "";
              return;
            }
          }
        }
      } catch (err: unknown) {
        const safeMessage =
          err instanceof AiError
            ? err.message
            : "An unexpected error occurred while generating the response.";

        controller.enqueue(formatSseEvent("error", { requestId, error: safeMessage }));

        const promptTokens = estimateTokenCount(prompt);
        const responseTokens = estimateTokenCount(fullRawOutput);
        const latencyMs = Math.max(1, Date.now() - startTime);

        void logAiInteraction({
          requestId,
          interface: "PUBLIC_ASSISTANT",
          clientIpHash,
          action: "chat",
          promptTokens,
          responseTokens,
          latencyMs,
          provider: provider.name,
          model: modelName,
          estimatedCostUsd: 0,
          status: "ERROR"
        });

        void emitLangSmithTrace({
          runId: requestId,
          interface: "PUBLIC_ASSISTANT",
          action: "chat",
          provider: provider.name,
          model: modelName,
          latencyMs,
          retrievalDurationMs,
          promptTokens,
          responseTokens,
          estimatedCostUsd: 0,
          status: "ERROR",
          errorCode: err instanceof AiError ? err.code : "INTERNAL_ERROR",
          errorMessage: safeMessage
        });

        releaseConcurrency();
        controller.close();
      }
    },
    cancel() {
      releaseConcurrency();
      void reader.cancel();
    }
  });

  return { stream: sseStream, requestId };
}
