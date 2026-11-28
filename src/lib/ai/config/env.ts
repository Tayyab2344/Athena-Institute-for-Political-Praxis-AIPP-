import { z } from "zod";

const booleanEnvSchema = z
  .string()
  .default("false")
  .transform((val) => val.trim().toLowerCase() === "true" || val.trim() === "1");

const aiEnvSchema = z.object({
  AI_DEFAULT_PROVIDER: z.enum(["gemini", "openai", "anthropic", "mock"]).default("gemini"),
  AI_PUBLIC_PROVIDER: z.string().default("gemini"),
  AI_EDITORIAL_PROVIDER: z.string().default("gemini"),
  AI_PUBLIC_MODEL: z.string().default("gemini-3.5-flash-lite"),
  AI_EDITORIAL_MODEL: z.string().default("gemini-3.5-flash-lite"),
  AI_EMBEDDING_PROVIDER: z.string().default("gemini"),
  AI_EMBEDDING_MODEL: z.string().default("gemini-embedding-001"),
  AI_EMBEDDING_VERSION: z.string().default("v1.0"),
  AI_EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(768),
  GEMINI_API_KEY: z.string().default(""),
  OPENAI_API_KEY: z.string().default(""),
  ANTHROPIC_API_KEY: z.string().default(""),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(45000),
  AI_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  AI_MAX_CONCURRENT_REQUESTS: z.coerce.number().int().positive().default(5),
  AI_MONTHLY_BUDGET_USD: z.coerce.number().positive().default(5),
  AI_RETRIEVAL_TOP_K: z.coerce.number().int().positive().default(10),
  AI_RETRIEVAL_FINAL_K: z.coerce.number().int().positive().default(4),
  AI_CHUNK_SIZE: z.coerce.number().int().positive().default(600),
  AI_CHUNK_OVERLAP: z.coerce.number().int().min(0).default(60),
  AI_CHUNKING_VERSION: z.string().default("v1.0-semantic-md"),
  AI_INDEXING_ENABLED: booleanEnvSchema,
  AI_INDEXING_CRON_SECRET: z.string().default(""),
  AI_INDEXING_BATCH_SIZE: z.coerce.number().int().positive().default(10),
  LANGSMITH_TRACING: booleanEnvSchema,
  LANGSMITH_API_KEY: z.string().default(""),
  LANGSMITH_PROJECT: z.string().default("aipp-ai")
});

export type AiConfig = z.infer<typeof aiEnvSchema>;

let cachedConfig: AiConfig | null = null;

export function validateAiConfig(customEnv?: Record<string, string | undefined>): AiConfig {
  const source = customEnv || process.env;
  const result = aiEnvSchema.safeParse(source);

  if (!result.success) {
    const errorMessages = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join(", ");
    throw new Error(`AI Environment Configuration Error: ${errorMessages}`);
  }

  return result.data;
}

export function getAiConfig(): AiConfig {
  if (!cachedConfig) {
    cachedConfig = validateAiConfig();
  }
  return cachedConfig;
}

export function clearAiConfigCache(): void {
  cachedConfig = null;
}

export function isAiEnabled(config?: AiConfig): boolean {
  const cfg = config || getAiConfig();
  const provider = cfg.AI_DEFAULT_PROVIDER;

  if (provider === "mock") {
    return true;
  }
  if (provider === "gemini") {
    return cfg.GEMINI_API_KEY.trim().length > 0;
  }
  if (provider === "openai") {
    return cfg.OPENAI_API_KEY.trim().length > 0;
  }
  if (provider === "anthropic") {
    return cfg.ANTHROPIC_API_KEY.trim().length > 0;
  }
  return false;
}

export function maskSecret(secret?: string): string {
  if (!secret || typeof secret !== "string" || secret.trim().length === 0) {
    return "[NOT_SET]";
  }
  const clean = secret.trim();
  if (clean.length <= 8) {
    return "***";
  }
  const prefix = clean.slice(0, 4);
  const suffix = clean.slice(-4);
  return `${prefix}...${suffix}`;
}
