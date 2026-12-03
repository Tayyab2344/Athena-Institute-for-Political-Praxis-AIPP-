import type { ServerEnvValidationResult } from "@/lib/config/env";

export async function validateRuntimeEnvironment(options?: {
  runtime?: string;
  env?: Record<string, string | undefined>;
}): Promise<{ executed: boolean; result?: ServerEnvValidationResult }> {
  const runtime = options?.runtime ?? process.env.NEXT_RUNTIME;
  if (runtime !== "nodejs") {
    return { executed: false };
  }

  const targetEnv = options?.env ?? process.env;
  const { validateServerEnv, redactSecretsInText } = await import("@/lib/config/env");
  const result = validateServerEnv(targetEnv);

  if (result.warnings.length > 0) {
    console.warn(
      `[Env Config Warning]: ${redactSecretsInText(result.warnings.join(" | "))}`
    );
  }

  if (!result.valid) {
    const safeErrors = redactSecretsInText(result.errors.join("; "));
    console.error(`[Env Config Fatal]: ${safeErrors}`);
    if (result.environment === "production" && !result.isBuildPhase) {
      throw new Error(`Server environment validation failed: ${safeErrors}`);
    }
  }

  return { executed: true, result };
}

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await validateRuntimeEnvironment({ runtime: "nodejs" });
  }
}

