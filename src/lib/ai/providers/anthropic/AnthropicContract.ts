import {
  AiProviderName,
  ProviderCapabilities,
  CompletionOptions,
  StreamCompletionOptions,
  StructuredGenerationOptions,
  CompletionResult,
  EmbeddingResult
} from "../../types";
import { AiProviderAdapter } from "../interfaces/AiProvider";
import { AiCapabilityError } from "../../errors";

export class AnthropicContract implements AiProviderAdapter {
  public readonly name: AiProviderName = "anthropic";
  public readonly capabilities: ProviderCapabilities = {
    textGeneration: true,
    streaming: true,
    structuredJson: true,
    embeddings: false,
    maxContextTokens: 200000,
    nativeEmbeddingDimensions: 0
  };

  public async validateCredentials(): Promise<boolean> {
    throw new AiCapabilityError("Anthropic provider adapter is not enabled in this phase. Google Gemini is the active provider.");
  }

  public async generateText(options: CompletionOptions): Promise<CompletionResult> {
    throw new AiCapabilityError("Anthropic text generation is deferred to a future phase. Please configure AI_DEFAULT_PROVIDER=gemini.");
  }

  public async streamText(options: StreamCompletionOptions): Promise<ReadableStream<string>> {
    throw new AiCapabilityError("Anthropic streaming is deferred to a future phase. Please configure AI_DEFAULT_PROVIDER=gemini.");
  }

  public async generateStructured<T>(options: StructuredGenerationOptions<T>): Promise<T> {
    throw new AiCapabilityError("Anthropic structured outputs are deferred to a future phase. Please configure AI_DEFAULT_PROVIDER=gemini.");
  }

  public async generateEmbeddings(texts: string[]): Promise<EmbeddingResult> {
    throw new AiCapabilityError("Anthropic does not offer native embeddings. Please configure AI_EMBEDDING_PROVIDER=gemini.");
  }
}

