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
import { AiRateLimitError, AiAuthenticationError, AiTimeoutError, AiProviderError } from "../../errors";

export class MockAdapter implements AiProviderAdapter {
  public readonly name: AiProviderName = "mock";
  public readonly capabilities: ProviderCapabilities = {
    textGeneration: true,
    streaming: true,
    structuredJson: true,
    embeddings: true,
    maxContextTokens: 1000000,
    nativeEmbeddingDimensions: 768
  };

  public simulateErrorMode?: "none" | "rate_limit" | "auth_error" | "timeout" | "server_error" = "none";

  private checkSimulatedError(): void {
    if (this.simulateErrorMode === "rate_limit") {
      throw new AiRateLimitError("Simulated Gemini quota exceeded (429)", 30);
    }
    if (this.simulateErrorMode === "auth_error") {
      throw new AiAuthenticationError("Simulated invalid API key (403)");
    }
    if (this.simulateErrorMode === "timeout") {
      throw new AiTimeoutError("Simulated request timeout after 30000ms");
    }
    if (this.simulateErrorMode === "server_error") {
      throw new AiProviderError("Simulated internal upstream error (500)", "mock", 500, true);
    }
  }

  public async validateCredentials(): Promise<boolean> {
    if (this.simulateErrorMode === "auth_error") return false;
    return true;
  }

  public async generateText(options: CompletionOptions): Promise<CompletionResult> {
    this.checkSimulatedError();
    return {
      text: `Mock response for prompt: ${options.prompt.slice(0, 50)}`,
      provider: "mock",
      model: options.model || "mock-model",
      promptTokens: 100,
      completionTokens: 25,
      totalTokens: 125,
      latencyMs: 15
    };
  }

  public async streamText(options: StreamCompletionOptions): Promise<ReadableStream<string>> {
    this.checkSimulatedError();
    const tokens = ["Mock ", "streaming ", "tokens ", "from ", "provider."];
    let index = 0;

    return new ReadableStream<string>({
      pull(controller) {
        if (index < tokens.length) {
          const t = tokens[index++];
          if (options.onToken) options.onToken(t);
          controller.enqueue(t);
        } else {
          controller.close();
        }
      }
    });
  }

  public async generateStructured<T>(options: StructuredGenerationOptions<T>): Promise<T> {
    this.checkSimulatedError();
    const mockJson = {
      title: "Mock Title",
      summary: "Mock generated summary",
      tags: ["policy", "diplomacy"]
    };
    return options.schema.parse(mockJson);
  }

  public async generateEmbeddings(texts: string[]): Promise<EmbeddingResult> {
    this.checkSimulatedError();
    const mockEmbeddings = texts.map(() =>
      Array.from({ length: 768 }, (_, i) => Math.sin(i))
    );
    return {
      embeddings: mockEmbeddings,
      dimensions: 768,
      provider: "mock",
      model: "mock-embedding-004",
      tokenCount: texts.length * 10,
      latencyMs: 20
    };
  }
}

