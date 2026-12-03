import { AiProviderName } from "../types";
import { AiProviderAdapter } from "./interfaces/AiProvider";
import { GeminiAdapter } from "./gemini/GeminiAdapter";
import { OpenAiContract } from "./openai/OpenAiContract";
import { AnthropicContract } from "./anthropic/AnthropicContract";
import { MockAdapter } from "./mock/MockAdapter";
import { AiConfigurationError } from "../errors";

const adapterCache = new Map<string, AiProviderAdapter>();

export function getAiProvider(providerName?: AiProviderName): AiProviderAdapter {
  const selected = (providerName || process.env.AI_DEFAULT_PROVIDER || "gemini").toLowerCase() as AiProviderName;

  if (adapterCache.has(selected)) {
    return adapterCache.get(selected)!;
  }

  let adapter: AiProviderAdapter;

  switch (selected) {
    case "gemini":
      adapter = new GeminiAdapter();
      break;
    case "mock":
      adapter = new MockAdapter();
      break;
    case "openai":
      adapter = new OpenAiContract();
      break;
    case "anthropic":
      adapter = new AnthropicContract();
      break;
    default:
      throw new AiConfigurationError(`Unsupported AI provider: '${selected}'. Available: gemini, openai, anthropic, mock.`);
  }

  adapterCache.set(selected, adapter);
  return adapter;
}

export function clearProviderCache(): void {
  adapterCache.clear();
}

