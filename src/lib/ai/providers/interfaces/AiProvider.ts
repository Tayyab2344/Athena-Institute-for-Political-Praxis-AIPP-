import {
  AiProviderName,
  ProviderCapabilities,
  CompletionOptions,
  StreamCompletionOptions,
  StructuredGenerationOptions,
  CompletionResult,
  EmbeddingResult
} from "../../types";

export interface AiProviderAdapter {
  readonly name: AiProviderName;
  readonly capabilities: ProviderCapabilities;

  generateText(options: CompletionOptions): Promise<CompletionResult>;
  streamText(options: StreamCompletionOptions): Promise<ReadableStream<string>>;
  generateStructured<T>(options: StructuredGenerationOptions<T>): Promise<T>;
  generateEmbeddings(texts: string[]): Promise<EmbeddingResult>;
  validateCredentials(): Promise<boolean>;
}

