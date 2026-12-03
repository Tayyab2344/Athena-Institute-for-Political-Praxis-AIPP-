import { z } from "zod";
import { AiEntityType, AiChunkStatus, AiTaskAction, AiTaskStatus } from "@prisma/client";

export type AiProviderName = "gemini" | "openai" | "anthropic" | "mock";

export interface ProviderCapabilities {
  textGeneration: boolean;
  streaming: boolean;
  structuredJson: boolean;
  embeddings: boolean;
  maxContextTokens: number;
  nativeEmbeddingDimensions: number;
}

export interface ModelMetadata {
  id: string;
  provider: AiProviderName;
  displayName: string;
  isFreeTierEligible: boolean;
  contextWindowTokens: number;
  rpmLimitFree?: number;
  tpmLimitFree?: number;
  rpdLimitFree?: number;
  inputCostPerMillionUsd: number;
  outputCostPerMillionUsd: number;
}

export interface CompletionOptions {
  prompt: string;
  systemInstruction?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  stopSequences?: string[];
  abortSignal?: AbortSignal;
}

export interface StreamCompletionOptions extends CompletionOptions {
  onToken?: (token: string) => void;
}

export interface StructuredGenerationOptions<T> extends CompletionOptions {
  schema: z.ZodType<T>;
  schemaName?: string;
}

export interface CompletionResult {
  text: string;
  provider: AiProviderName;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  finishReason?: string;
}

export interface EmbeddingResult {
  embeddings: number[][];
  dimensions: number;
  provider: AiProviderName;
  model: string;
  tokenCount: number;
  latencyMs: number;
}

export interface ChunkMetadata {
  entityType: AiEntityType;
  entityId: string;
  chunkIndex: number;
  title: string;
  slug: string;
  canonicalUrl: string;
  sectionHeading?: string | null;
  textContent: string;
  tokenCount: number;
  checksumSha256: string;
  sourcePublishedAt?: Date | null;
}

export interface GroundedSource {
  sourceId: string;
  entityType: AiEntityType;
  entityId: string;
  title: string;
  canonicalUrl: string;
  snippet: string;
}

export interface ValidatedCitation {
  sourceId: string;
  title: string;
  canonicalUrl: string;
}

export interface VerificationResult {
  validChunks: Array<{
    id: string;
    entityType: AiEntityType;
    entityId: string;
    title: string;
    slug: string;
    canonicalUrl: string;
    sectionHeading: string | null;
    textContent: string;
    similarity: number;
  }>;
  staleChunkIds: string[];
}

export interface VectorSearchResult {
  id: string;
  entityType: AiEntityType;
  entityId: string;
  title: string;
  slug: string;
  canonicalUrl: string;
  sectionHeading: string | null;
  textContent: string;
  similarity: number;
}
