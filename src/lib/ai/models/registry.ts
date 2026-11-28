import { ModelMetadata } from "../types";

export const VERIFIED_MODELS: Record<string, ModelMetadata> = {
  "gemini-3.8-flash": {
    id: "gemini-3.8-flash",
    provider: "gemini",
    displayName: "Google Gemini 3.8 Flash",
    isFreeTierEligible: true,
    contextWindowTokens: 1048576,
    inputCostPerMillionUsd: 0.15,
    outputCostPerMillionUsd: 0.60
  },
  "gemini-flash-latest": {
    id: "gemini-flash-latest",
    provider: "gemini",
    displayName: "Google Gemini Flash Latest",
    isFreeTierEligible: true,
    contextWindowTokens: 1048576,
    inputCostPerMillionUsd: 0.15,
    outputCostPerMillionUsd: 0.60
  },
  "gemini-3.5-flash-lite": {
    id: "gemini-3.5-flash-lite",
    provider: "gemini",
    displayName: "Google Gemini 3.5 Flash Lite",
    isFreeTierEligible: true,
    contextWindowTokens: 1048576,
    inputCostPerMillionUsd: 0.10,
    outputCostPerMillionUsd: 0.40
  },
  "gemini-embedding-001": {
    id: "gemini-embedding-001",
    provider: "gemini",
    displayName: "Google Gemini Embedding 001 (MRL)",
    isFreeTierEligible: true,
    contextWindowTokens: 2048,
    inputCostPerMillionUsd: 0.15,
    outputCostPerMillionUsd: 0.00
  },
  "gpt-4o-mini": {
    id: "gpt-4o-mini",
    provider: "openai",
    displayName: "OpenAI GPT-4o Mini",
    isFreeTierEligible: false,
    contextWindowTokens: 128000,
    inputCostPerMillionUsd: 0.15,
    outputCostPerMillionUsd: 0.60
  },
  "gpt-4o": {
    id: "gpt-4o",
    provider: "openai",
    displayName: "OpenAI GPT-4o",
    isFreeTierEligible: false,
    contextWindowTokens: 128000,
    inputCostPerMillionUsd: 2.50,
    outputCostPerMillionUsd: 10.00
  },
  "text-embedding-3-small": {
    id: "text-embedding-3-small",
    provider: "openai",
    displayName: "OpenAI Text Embedding 3 Small",
    isFreeTierEligible: false,
    contextWindowTokens: 8191,
    inputCostPerMillionUsd: 0.02,
    outputCostPerMillionUsd: 0.00
  },
  "claude-3-5-sonnet-20241022": {
    id: "claude-3-5-sonnet-20241022",
    provider: "anthropic",
    displayName: "Anthropic Claude 3.5 Sonnet",
    isFreeTierEligible: false,
    contextWindowTokens: 200000,
    inputCostPerMillionUsd: 3.00,
    outputCostPerMillionUsd: 15.00
  },
  "claude-3-5-haiku-20241022": {
    id: "claude-3-5-haiku-20241022",
    provider: "anthropic",
    displayName: "Anthropic Claude 3.5 Haiku",
    isFreeTierEligible: false,
    contextWindowTokens: 200000,
    inputCostPerMillionUsd: 0.80,
    outputCostPerMillionUsd: 4.00
  }
};

export function getModelMetadata(modelId: string): ModelMetadata | null {
  return VERIFIED_MODELS[modelId] ?? null;
}

export function isModelFreeTierEligible(modelId: string): boolean {
  const meta = getModelMetadata(modelId);
  return meta?.isFreeTierEligible ?? false;
}
