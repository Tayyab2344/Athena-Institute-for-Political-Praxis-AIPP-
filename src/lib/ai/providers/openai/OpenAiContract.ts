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

export class OpenAiContract implements AiProviderAdapter {
  public readonly name: AiProviderName = "openai";
  public readonly capabilities: ProviderCapabilities = {
    textGeneration: true,
    streaming: true,
    structuredJson: true,
    embeddings: true,
    maxContextTokens: 128000,
    nativeEmbeddingDimensions: 1536
  };

  public async validateCredentials(): Promise<boolean> {
    throw new AiCapabilityError("OpenAI provider adapter is not enabled in this phase. Google Gemini is the active provider.");
  }

  public async generateText(options: CompletionOptions): Promise<CompletionResult> {
    throw new AiCapabilityError("OpenAI text generation is deferred to a future phase. Please configure AI_DEFAULT_PROVIDER=gemini.");
  }

  public async streamText(options: StreamCompletionOptions): Promise<ReadableStream<string>> {
    throw new AiCapabilityError("OpenAI streaming is deferred to a future phase. Please configure AI_DEFAULT_PROVIDER=gemini.");
  }

  public async generateStructured<T>(options: StructuredGenerationOptions<T>): Promise<T> {
    throw new AiCapabilityError("OpenAI structured outputs are deferred to a future phase. Please configure AI_DEFAULT_PROVIDER=gemini.");
  }

  public async generateEmbeddings(texts: string[]): Promise<EmbeddingResult> {
    throw new AiCapabilityError("OpenAI embeddings are deferred to a future phase. Please configure AI_EMBEDDING_PROVIDER=gemini.");
  }
}

