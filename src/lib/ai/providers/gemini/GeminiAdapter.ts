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
import {
  AiError,
  AiAuthenticationError,
  AiRateLimitError,
  AiTimeoutError,
  AiProviderError,
  AiCapabilityError
} from "../../errors";
import { getAiConfig } from "../../config/env";

interface GeminiPart {
  text?: string;
}

interface GeminiContent {
  role?: string;
  parts: GeminiPart[];
}

interface GeminiCandidate {
  content: GeminiContent;
  finishReason?: string;
}

interface GeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
}

interface GeminiGenerateResponse {
  candidates?: GeminiCandidate[];
  usageMetadata?: GeminiUsageMetadata;
  error?: {
    code: number;
    message: string;
    status: string;
  };
}

interface GeminiEmbeddingValues {
  values: number[];
}

interface GeminiBatchEmbedResponse {
  embeddings?: GeminiEmbeddingValues[];
  error?: {
    code: number;
    message: string;
    status: string;
  };
}

export function normalizeVectorL2(vector: number[]): number[] {
  let sumSquares = 0;
  for (let i = 0; i < vector.length; i++) {
    sumSquares += vector[i] * vector[i];
  }
  const norm = Math.sqrt(sumSquares);
  if (norm === 0) {
    return vector;
  }
  return vector.map((v) => v / norm);
}

export class GeminiAdapter implements AiProviderAdapter {
  public readonly name: AiProviderName = "gemini";
  public readonly capabilities: ProviderCapabilities;

  private readonly apiKey: string;
  private readonly defaultModel: string;
  private readonly defaultEmbeddingModel: string;
  private readonly embeddingDimensions: number;
  private readonly defaultTimeoutMs: number;
  private readonly maxRetries: number;
  private readonly baseUrl: string = "https://generativelanguage.googleapis.com/v1beta";

  constructor(options?: {
    apiKey?: string;
    defaultModel?: string;
    defaultEmbeddingModel?: string;
    embeddingDimensions?: number;
    timeoutMs?: number;
    maxRetries?: number;
  }) {
    const config = getAiConfig();
    this.apiKey = options?.apiKey !== undefined ? options.apiKey : config.GEMINI_API_KEY;
    this.defaultModel = options?.defaultModel || config.AI_PUBLIC_MODEL || "gemini-3.5-flash-lite";
    this.defaultEmbeddingModel = options?.defaultEmbeddingModel || config.AI_EMBEDDING_MODEL || "gemini-embedding-001";
    this.embeddingDimensions = options?.embeddingDimensions || config.AI_EMBEDDING_DIMENSIONS || 768;
    this.defaultTimeoutMs = options?.timeoutMs || config.AI_TIMEOUT_MS || 30000;
    this.maxRetries = options?.maxRetries !== undefined ? options.maxRetries : config.AI_MAX_RETRIES;

    this.capabilities = {
      textGeneration: true,
      streaming: true,
      structuredJson: true,
      embeddings: true,
      maxContextTokens: 1048576,
      nativeEmbeddingDimensions: this.embeddingDimensions
    };
  }

  private ensureApiKey(): void {
    if (!this.apiKey || this.apiKey.trim().length === 0) {
      throw new AiAuthenticationError("Google Gemini API key is missing. Please set GEMINI_API_KEY.");
    }
  }

  private sanitizeErrorMessage(message: string): string {
    if (!this.apiKey || this.apiKey.trim().length === 0) {
      return message;
    }
    return message.split(this.apiKey).join("[REDACTED]");
  }

  private mapHttpError(status: number, message: string, retryAfterHeader?: string | null, raw?: unknown): AiError {
    const safeMsg = this.sanitizeErrorMessage(message);
    if (status === 401 || status === 403) {
      return new AiAuthenticationError(`Gemini API authorization failure: ${safeMsg}`);
    }
    if (status === 429) {
      const retryAfter = retryAfterHeader ? parseInt(retryAfterHeader, 10) : undefined;
      return new AiRateLimitError(
        `Gemini API rate limit or quota exceeded: ${safeMsg}`,
        Number.isFinite(retryAfter) ? retryAfter : undefined
      );
    }
    if (status === 408 || status === 504) {
      return new AiTimeoutError(`Gemini request timed out: ${safeMsg}`);
    }
    if (status === 400 || status === 404) {
      return new AiError(`Gemini bad request (${status}): ${safeMsg}`, "AI_BAD_REQUEST", status, false);
    }
    return new AiProviderError(`Gemini API error (${status}): ${safeMsg}`, "gemini", status, true, raw);
  }

  private async executeWithRetry<T>(fn: () => Promise<T>, abortSignal?: AbortSignal): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      if (abortSignal?.aborted) {
        throw new AiTimeoutError("Request aborted before execution.");
      }
      try {
        return await fn();
      } catch (err: unknown) {
        lastError = err;
        const isRetryable = err instanceof AiError && err.retryable;
        if (!isRetryable || attempt >= this.maxRetries) {
          throw err;
        }
        const baseDelayMs = 300 * Math.pow(2, attempt);
        const retryDelayMs =
          err instanceof AiRateLimitError && err.retryAfterSeconds
            ? Math.min(err.retryAfterSeconds * 1000, 5000)
            : Math.min(baseDelayMs, 2000);
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }
    throw lastError;
  }

  private createTimeoutSignal(customSignal?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort(new AiTimeoutError(`Request timed out after ${this.defaultTimeoutMs}ms`));
    }, this.defaultTimeoutMs);

    const onCustomAbort = () => {
      controller.abort(customSignal?.reason);
    };

    if (customSignal) {
      customSignal.addEventListener("abort", onCustomAbort, { once: true });
    }

    return {
      signal: controller.signal,
      cleanup: () => {
        clearTimeout(timeoutId);
        if (customSignal) {
          customSignal.removeEventListener("abort", onCustomAbort);
        }
      }
    };
  }

  public async validateCredentials(): Promise<boolean> {
    if (!this.apiKey || this.apiKey.trim().length === 0) {
      return false;
    }
    try {
      const model = this.defaultModel;
      const url = `${this.baseUrl}/models/${model}`;
      const { signal, cleanup } = this.createTimeoutSignal();
      try {
        const res = await fetch(url, {
          method: "GET",
          headers: {
            "x-goog-api-key": this.apiKey
          },
          signal
        });
        return res.ok;
      } finally {
        cleanup();
      }
    } catch {
      return false;
    }
  }

  public async generateText(options: CompletionOptions): Promise<CompletionResult> {
    this.ensureApiKey();
    const startTime = Date.now();
    const model = options.model || this.defaultModel;
    const url = `${this.baseUrl}/models/${model}:generateContent`;

    const body: Record<string, unknown> = {
      contents: [
        {
          role: "user",
          parts: [{ text: options.prompt }]
        }
      ]
    };

    if (options.systemInstruction) {
      body.systemInstruction = {
        parts: [{ text: options.systemInstruction }]
      };
    }

    const generationConfig: Record<string, unknown> = {};
    if (typeof options.temperature === "number") {
      generationConfig.temperature = options.temperature;
    }
    if (typeof options.maxTokens === "number") {
      generationConfig.maxOutputTokens = options.maxTokens;
    }
    if (options.stopSequences && options.stopSequences.length > 0) {
      generationConfig.stopSequences = options.stopSequences;
    }
    if (Object.keys(generationConfig).length > 0) {
      body.generationConfig = generationConfig;
    }

    return await this.executeWithRetry(async () => {
      const { signal, cleanup } = this.createTimeoutSignal(options.abortSignal);
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": this.apiKey
          },
          body: JSON.stringify(body),
          signal
        });

        if (!response.ok) {
          let errMessage = response.statusText;
          try {
            const errJson = await response.json();
            errMessage = errJson?.error?.message || errMessage;
          } catch {}
          throw this.mapHttpError(response.status, errMessage, response.headers.get("retry-after"));
        }

        const data = (await response.json()) as GeminiGenerateResponse;
        const candidate = data.candidates?.[0];
        const text = candidate?.content?.parts?.map((p) => p.text || "").join("") || "";
        const promptTokens = data.usageMetadata?.promptTokenCount || 0;
        const completionTokens = data.usageMetadata?.candidatesTokenCount || 0;
        const totalTokens = data.usageMetadata?.totalTokenCount || promptTokens + completionTokens;

        return {
          text,
          provider: "gemini",
          model,
          promptTokens,
          completionTokens,
          totalTokens,
          latencyMs: Date.now() - startTime,
          finishReason: candidate?.finishReason
        };
      } catch (err: unknown) {
        if (err instanceof AiError) {
          throw err;
        }
        if (err instanceof Error && err.name === "AbortError") {
          throw new AiTimeoutError(`Gemini request timed out after ${this.defaultTimeoutMs}ms`);
        }
        throw new AiProviderError(
          this.sanitizeErrorMessage(err instanceof Error ? err.message : "Unknown Gemini API error"),
          "gemini",
          500,
          true
        );
      } finally {
        cleanup();
      }
    }, options.abortSignal);
  }

  public async streamText(options: StreamCompletionOptions): Promise<ReadableStream<string>> {
    this.ensureApiKey();
    const model = options.model || this.defaultModel;
    const url = `${this.baseUrl}/models/${model}:streamGenerateContent?alt=sse`;

    const body: Record<string, unknown> = {
      contents: [
        {
          role: "user",
          parts: [{ text: options.prompt }]
        }
      ]
    };

    if (options.systemInstruction) {
      body.systemInstruction = {
        parts: [{ text: options.systemInstruction }]
      };
    }

    const generationConfig: Record<string, unknown> = {};
    if (typeof options.temperature === "number") {
      generationConfig.temperature = options.temperature;
    }
    if (typeof options.maxTokens === "number") {
      generationConfig.maxOutputTokens = options.maxTokens;
    }
    if (Object.keys(generationConfig).length > 0) {
      body.generationConfig = generationConfig;
    }

    return await this.executeWithRetry(async () => {
      const { signal, cleanup } = this.createTimeoutSignal(options.abortSignal);
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": this.apiKey
          },
          body: JSON.stringify(body),
          signal
        });

        if (!response.ok) {
          cleanup();
          let errMessage = response.statusText;
          try {
            const errJson = await response.json();
            errMessage = errJson?.error?.message || errMessage;
          } catch {}
          throw this.mapHttpError(response.status, errMessage, response.headers.get("retry-after"));
        }

        if (!response.body) {
          cleanup();
          throw new AiProviderError("Gemini streaming response body is empty", "gemini", 502, true);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        return new ReadableStream<string>({
          async pull(controller) {
            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) {
                  cleanup();
                  controller.close();
                  return;
                }

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split("\n");
                buffer = lines.pop() || "";

                for (const line of lines) {
                  const trimmed = line.trim();
                  if (trimmed.startsWith("data: ")) {
                    const dataStr = trimmed.slice(6);
                    try {
                      const parsed = JSON.parse(dataStr) as GeminiGenerateResponse;
                      const token = parsed.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
                      if (token) {
                        if (options.onToken) {
                          options.onToken(token);
                        }
                        controller.enqueue(token);
                        return;
                      }
                    } catch {}
                  }
                }
              }
            } catch (streamErr) {
              cleanup();
              controller.error(streamErr);
            }
          },
          cancel() {
            cleanup();
            reader.cancel();
          }
        });
      } catch (err: unknown) {
        cleanup();
        if (err instanceof AiError) {
          throw err;
        }
        if (err instanceof Error && err.name === "AbortError") {
          throw new AiTimeoutError(`Gemini stream timed out after ${this.defaultTimeoutMs}ms`);
        }
        throw new AiProviderError(
          this.sanitizeErrorMessage(err instanceof Error ? err.message : "Error initiating Gemini stream"),
          "gemini",
          500,
          true
        );
      }
    }, options.abortSignal);
  }

  public async generateStructured<T>(options: StructuredGenerationOptions<T>): Promise<T> {
    this.ensureApiKey();
    const model = options.model || this.defaultModel;
    const url = `${this.baseUrl}/models/${model}:generateContent`;

    const body: Record<string, unknown> = {
      contents: [
        {
          role: "user",
          parts: [{ text: options.prompt }]
        }
      ],
      generationConfig: {
        responseMimeType: "application/json",
        ...(typeof options.temperature === "number" ? { temperature: options.temperature } : {}),
        ...(typeof options.maxTokens === "number" ? { maxOutputTokens: options.maxTokens } : {})
      }
    };

    if (options.systemInstruction) {
      body.systemInstruction = {
        parts: [{ text: options.systemInstruction }]
      };
    }

    return await this.executeWithRetry(async () => {
      const { signal, cleanup } = this.createTimeoutSignal(options.abortSignal);
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": this.apiKey
          },
          body: JSON.stringify(body),
          signal
        });

        if (!response.ok) {
          let errMessage = response.statusText;
          try {
            const errJson = await response.json();
            errMessage = errJson?.error?.message || errMessage;
          } catch {}
          throw this.mapHttpError(response.status, errMessage, response.headers.get("retry-after"));
        }

        const data = (await response.json()) as GeminiGenerateResponse;
        const rawText = data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";

        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(rawText);
        } catch (parseErr) {
          throw new AiError(
            `Gemini returned invalid JSON: ${parseErr instanceof Error ? parseErr.message : "Parse error"}`,
            "AI_INVALID_JSON_RESPONSE",
            502,
            false
          );
        }

        const validated = options.schema.safeParse(parsedJson);
        if (!validated.success) {
          throw new AiError(
            `Structured output failed schema validation: ${validated.error.issues.map((i) => i.message).join(", ")}`,
            "AI_SCHEMA_VALIDATION_ERROR",
            502,
            false
          );
        }
        return validated.data;
      } catch (err: unknown) {
        if (err instanceof AiError) {
          throw err;
        }
        if (err instanceof Error && err.name === "AbortError") {
          throw new AiTimeoutError(`Gemini structured generation timed out after ${this.defaultTimeoutMs}ms`);
        }
        throw new AiProviderError(
          this.sanitizeErrorMessage(err instanceof Error ? err.message : "Gemini structured generation failed"),
          "gemini",
          500,
          true
        );
      } finally {
        cleanup();
      }
    }, options.abortSignal);
  }

  public async generateEmbeddings(texts: string[]): Promise<EmbeddingResult> {
    this.ensureApiKey();
    if (!texts || texts.length === 0) {
      return {
        embeddings: [],
        dimensions: this.embeddingDimensions,
        provider: "gemini",
        model: this.defaultEmbeddingModel,
        tokenCount: 0,
        latencyMs: 0
      };
    }

    const startTime = Date.now();
    const model = this.defaultEmbeddingModel;
    const url = `${this.baseUrl}/models/${model}:batchEmbedContents`;

    const requests = texts.map((t) => ({
      model: `models/${model}`,
      content: {
        parts: [{ text: t }]
      },
      outputDimensionality: this.embeddingDimensions
    }));

    return await this.executeWithRetry(async () => {
      const { signal, cleanup } = this.createTimeoutSignal();
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": this.apiKey
          },
          body: JSON.stringify({ requests }),
          signal
        });

        if (!response.ok) {
          let errMessage = response.statusText;
          try {
            const errJson = await response.json();
            errMessage = errJson?.error?.message || errMessage;
          } catch {}
          throw this.mapHttpError(response.status, errMessage, response.headers.get("retry-after"));
        }

        const data = (await response.json()) as GeminiBatchEmbedResponse;
        const rawEmbeddings = data.embeddings?.map((e) => e.values) || [];

        if (rawEmbeddings.length > 0 && rawEmbeddings[0].length !== this.embeddingDimensions) {
          throw new AiCapabilityError(
            `Expected ${this.embeddingDimensions} embedding dimensions from ${model}, received ${rawEmbeddings[0].length}`
          );
        }

        const embeddings =
          this.embeddingDimensions < 3072
            ? rawEmbeddings.map((vec) => normalizeVectorL2(vec))
            : rawEmbeddings;

        return {
          embeddings,
          dimensions: embeddings[0]?.length || this.embeddingDimensions,
          provider: "gemini",
          model,
          tokenCount: Math.ceil(texts.reduce((acc, t) => acc + t.length, 0) / 4),
          latencyMs: Date.now() - startTime
        };
      } catch (err: unknown) {
        if (err instanceof AiError) {
          throw err;
        }
        if (err instanceof Error && err.name === "AbortError") {
          throw new AiTimeoutError(`Gemini embedding generation timed out after ${this.defaultTimeoutMs}ms`);
        }
        throw new AiProviderError(
          this.sanitizeErrorMessage(err instanceof Error ? err.message : "Gemini embedding generation failed"),
          "gemini",
          500,
          true
        );
      } finally {
        cleanup();
      }
    });
  }
}
