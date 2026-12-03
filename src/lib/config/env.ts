if (typeof window !== "undefined") {
  throw new Error("Server environment configuration module cannot be imported in client components.");
}

import crypto from "crypto";
import { isRehearsalEnvironment, validateSiteUrlConfiguration } from "@/lib/seo/siteUrl";

const FORBIDDEN_REHEARSAL_DB_HOSTS = [
  "ep-bitter-haze-beiikbcd",
  "ep-bitter-haze",
  "ep-round-truth-be0spwqo",
  "ep-rapid-art-beqq9j9s",
];

function isRealInstitutionalEmail(email?: string): boolean {
  if (!email) return false;
  const lower = email.trim().toLowerCase();
  return lower.endsWith("@aipp.org.pk") || lower.endsWith("@aipp-praxis.org");
}

const PLACEHOLDER_TOKENS = [
  "replace_with",
  "changeme",
  "placeholder",
  "default_salt",
  "your_cloudinary",
  "your_smtp",
  "your_api_key",
  "user:password@ep-instance-pooler",
  "<redacted",
];

export function isTemplatePlaceholderValue(value?: string | null): boolean {
  if (!value || typeof value !== "string") return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  if (PLACEHOLDER_TOKENS.some((tok) => lower.includes(tok))) {
    return true;
  }
  return lower.startsWith("your_");
}

export function isPlaceholderSecret(value?: string | null): boolean {
  if (isTemplatePlaceholderValue(value)) return true;
  return new Set(value!.trim().toLowerCase()).size < 8;
}

export function isStrongSecret(value?: string | null, minLength = 32): boolean {
  if (!value || typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length >= minLength && !isPlaceholderSecret(trimmed);
}

export function maskSecret(secret?: string): string {
  if (!secret || typeof secret !== "string" || secret.trim().length === 0) {
    return "[NOT_SET]";
  }
  const clean = secret.trim();
  if (clean.length <= 8) {
    return "***";
  }
  return `${clean.slice(0, 4)}...${clean.slice(-4)}`;
}

export function redactSecretsInText(input: string): string {
  if (!input) return input;
  return input
    .replace(/(postgres(?:ql)?:\/\/[^/\s"':`]+:)[^@\s"'`]+(@[^\s"'`]+)/gi, "$1***$2")
    .replace(/(cloudinary:\/\/[^/\s"':`]+:)[^@\s"'`]+(@[^\s"'`]+)/gi, "$1***$2")
    .replace(/npg_[A-Za-z0-9]{6,}/g, "npg_***")
    .replace(/AIza[0-9A-Za-z_-]{15,}/g, "[REDACTED_GEMINI_KEY]")
    .replace(/lsv2_[A-Za-z0-9_-]{10,}/g, "[REDACTED_LANGSMITH_KEY]")
    .replace(/sk-[A-Za-z0-9_-]{15,}/g, "[REDACTED_OPENAI_KEY]")
    .replace(/re_[A-Za-z0-9_]{15,}/g, "[REDACTED_RESEND_KEY]")
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]{8,}=*/gi, "$1[REDACTED_TOKEN]");
}

export function validateDatabaseUrl(
  rawUrl?: string,
  nodeEnv: string = process.env.NODE_ENV || "development"
): { valid: boolean; error?: string } {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return { valid: false, error: "DATABASE_URL is missing." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: "DATABASE_URL is not a valid URL." };
  }

  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    return { valid: false, error: "DATABASE_URL must use postgres:// or postgresql:// protocol." };
  }

  if (!parsed.hostname) {
    return { valid: false, error: "DATABASE_URL must specify a valid hostname." };
  }

  if (
    trimmed.includes("user:password@ep-instance-pooler") ||
    parsed.password === "password" ||
    parsed.password.toLowerCase().includes("replace_with") ||
    parsed.password.toLowerCase().includes("placeholder")
  ) {
    return { valid: false, error: "DATABASE_URL uses placeholder credentials." };
  }

  if (nodeEnv === "production") {
    const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();
    if (sslMode !== "require" && sslMode !== "verify-full" && sslMode !== "verify-ca") {
      return { valid: false, error: "DATABASE_URL must enforce SSL (sslmode=require) in production." };
    }
  }

  return { valid: true };
}

export interface ServerEnvValidationResult {
  valid: boolean;
  environment: string;
  isBuildPhase: boolean;
  errors: string[];
  warnings: string[];
  configuredIntegrations: {
    database: boolean;
    rateLimiting: boolean;
    cron: boolean;
    cloudinary: boolean;
    smtp: boolean;
    ai: boolean;
  };
}

export function validateServerEnv(
  customEnv: Record<string, string | undefined> = process.env,
  options: { allowBuildTimeMissing?: boolean } = {}
): ServerEnvValidationResult {
  const envName = customEnv.NODE_ENV || "development";
  const isRehearsal = isRehearsalEnvironment(customEnv);
  const isProduction = envName === "production" && !isRehearsal;
  const strictRuntime = isProduction || isRehearsal;
  const isBuildPhase = customEnv.NEXT_PHASE === "phase-production-build";
  const errors: string[] = [];
  const warnings: string[] = [];

  if (isBuildPhase && options.allowBuildTimeMissing !== false) {
    return {
      valid: true,
      environment: isRehearsal ? "rehearsal" : envName,
      isBuildPhase: true,
      errors: [],
      warnings: ["Skipped strict runtime secret checks during Next.js production build phase."],
      configuredIntegrations: {
        database: Boolean(customEnv.DATABASE_URL?.trim()),
        rateLimiting: isStrongSecret(customEnv.RATE_LIMIT_SALT, 32),
        cron: isStrongSecret(customEnv.CRON_SECRET, 32),
        cloudinary: Boolean(
          customEnv.CLOUDINARY_URL?.trim() ||
            (customEnv.CLOUDINARY_CLOUD_NAME?.trim() &&
              customEnv.CLOUDINARY_API_KEY?.trim() &&
              customEnv.CLOUDINARY_API_SECRET?.trim())
        ),
        smtp: Boolean(
          (customEnv.SMTP_HOST || customEnv.EMAIL_SERVER_HOST)?.trim() &&
            (customEnv.SMTP_USER || customEnv.EMAIL_SERVER_USER)?.trim()
        ),
        ai: Boolean(customEnv.GEMINI_API_KEY?.trim() || customEnv.OPENAI_API_KEY?.trim() || customEnv.ANTHROPIC_API_KEY?.trim()),
      },
    };
  }

  const dbCheck = validateDatabaseUrl(customEnv.DATABASE_URL, isProduction ? "production" : "development");
  if (!dbCheck.valid) {
    if (strictRuntime) {
      errors.push(dbCheck.error || "Invalid DATABASE_URL");
    } else {
      warnings.push(dbCheck.error || "DATABASE_URL is not configured for local runtime");
    }
  } else if (isRehearsal) {
    const lowerUrl = (customEnv.DATABASE_URL || "").toLowerCase();
    for (const forbidden of FORBIDDEN_REHEARSAL_DB_HOSTS) {
      if (lowerUrl.includes(forbidden)) {
        errors.push(`REHEARSAL SAFETY VIOLATION: DATABASE_URL cannot target forbidden host '${forbidden}'.`);
      }
    }
  }

  if (customEnv.DIRECT_URL?.trim()) {
    const directCheck = validateDatabaseUrl(customEnv.DIRECT_URL, isProduction ? "production" : "development");
    if (!directCheck.valid) {
      errors.push(directCheck.error!.replace("DATABASE_URL", "DIRECT_URL"));
    } else if (isRehearsal) {
      const lowerDirect = customEnv.DIRECT_URL.toLowerCase();
      for (const forbidden of FORBIDDEN_REHEARSAL_DB_HOSTS) {
        if (lowerDirect.includes(forbidden)) {
          errors.push(`REHEARSAL SAFETY VIOLATION: DIRECT_URL cannot target forbidden host '${forbidden}'.`);
        }
      }
    }
  }

  const siteUrlCheck = validateSiteUrlConfiguration(customEnv.SITE_URL, envName, customEnv);
  if (!siteUrlCheck.valid && siteUrlCheck.error) {
    errors.push(siteUrlCheck.error);
  }

  const rateLimitSalt = customEnv.RATE_LIMIT_SALT;
  const rateLimitingOk = isStrongSecret(rateLimitSalt, 32);
  if (strictRuntime && !rateLimitingOk) {
    errors.push(
      isRehearsal
        ? "RATE_LIMIT_SALT must be a dedicated >=32-char non-placeholder secret in rehearsal."
        : "RATE_LIMIT_SALT must be at least 32 characters of high-entropy non-placeholder text in production."
    );
  }

  const cronSecret = customEnv.CRON_SECRET;
  const cronOk = isStrongSecret(cronSecret, 32);
  if (strictRuntime && !cronOk) {
    errors.push(
      isRehearsal
        ? "CRON_SECRET must be a dedicated >=32-char non-placeholder secret in rehearsal."
        : "CRON_SECRET must be at least 32 characters of non-placeholder randomness in production."
    );
  }

  if (customEnv.REDIRECT_RESOLVE_SECRET?.trim() && !isStrongSecret(customEnv.REDIRECT_RESOLVE_SECRET, 32)) {
    errors.push("REDIRECT_RESOLVE_SECRET, when set, must be at least 32 characters of non-placeholder randomness.");
  }

  const aiIndexingEnabled =
    customEnv.AI_INDEXING_ENABLED?.trim().toLowerCase() === "true" ||
    customEnv.AI_INDEXING_ENABLED?.trim() === "1";
  if (aiIndexingEnabled && !isStrongSecret(customEnv.AI_INDEXING_CRON_SECRET, 32)) {
    errors.push("AI_INDEXING_CRON_SECRET must be a valid >=32-char secret when AI_INDEXING_ENABLED=true.");
  }

  if (customEnv.APP_URL?.trim()) {
    try {
      const parsed = new URL(customEnv.APP_URL.trim());
      if (isProduction && parsed.protocol !== "https:") {
        errors.push("APP_URL must use HTTPS in production.");
      } else if (
        isRehearsal &&
        (parsed.hostname.toLowerCase() === "aipp.org.pk" || parsed.hostname.toLowerCase() === "www.aipp.org.pk")
      ) {
        errors.push(`REHEARSAL CONFIGURATION ERROR: APP_URL cannot target production domain (${parsed.hostname}).`);
      }
    } catch {
      errors.push("APP_URL is not a valid URL.");
    }
  } else if (isProduction) {
    warnings.push("APP_URL is not explicitly set; falling back cleanly where permitted.");
  } else if (isRehearsal) {
    errors.push("APP_URL is required in rehearsal mode to prevent fallback to production URLs.");
  }

  if (customEnv.ALLOWED_ORIGINS?.trim()) {
    for (const entry of customEnv.ALLOWED_ORIGINS.split(",")) {
      const item = entry.trim();
      if (!item) continue;
      try {
        const parsed = new URL(item);
        if (isProduction && parsed.protocol !== "https:") {
          errors.push(`ALLOWED_ORIGINS entries must use HTTPS in production (invalid origin host: ${parsed.hostname}).`);
        } else if (
          isRehearsal &&
          (parsed.hostname.toLowerCase() === "aipp.org.pk" || parsed.hostname.toLowerCase() === "www.aipp.org.pk")
        ) {
          errors.push(`REHEARSAL CONFIGURATION ERROR: ALLOWED_ORIGINS cannot include production domain (${parsed.hostname}).`);
        }
      } catch {
        errors.push("ALLOWED_ORIGINS contains an invalid URL entry.");
      }
    }
  }

  const cloudinaryPartial =
    Boolean(customEnv.CLOUDINARY_CLOUD_NAME?.trim()) ||
    Boolean(customEnv.CLOUDINARY_API_KEY?.trim()) ||
    Boolean(customEnv.CLOUDINARY_API_SECRET?.trim());
  const cloudinaryComplete =
    Boolean(customEnv.CLOUDINARY_URL?.trim() && !isPlaceholderSecret(customEnv.CLOUDINARY_URL)) ||
    (Boolean(customEnv.CLOUDINARY_CLOUD_NAME?.trim() && !isTemplatePlaceholderValue(customEnv.CLOUDINARY_CLOUD_NAME)) &&
      Boolean(customEnv.CLOUDINARY_API_KEY?.trim() && !isTemplatePlaceholderValue(customEnv.CLOUDINARY_API_KEY)) &&
      Boolean(customEnv.CLOUDINARY_API_SECRET?.trim() && !isPlaceholderSecret(customEnv.CLOUDINARY_API_SECRET)));
  if (cloudinaryPartial && !cloudinaryComplete) {
    warnings.push("Cloudinary configuration is partial or contains placeholder values.");
  }
  if (isRehearsal && cloudinaryComplete) {
    const folder = (customEnv.CLOUDINARY_REHEARSAL_FOLDER || customEnv.CLOUDINARY_UPLOAD_FOLDER || "").trim();
    if (!folder || isTemplatePlaceholderValue(folder)) {
      errors.push("REHEARSAL CONFIGURATION ERROR: CLOUDINARY_REHEARSAL_FOLDER (or CLOUDINARY_UPLOAD_FOLDER) is required when Cloudinary is configured in rehearsal.");
    }
  }

  const smtpHost = (customEnv.SMTP_HOST || customEnv.EMAIL_SERVER_HOST)?.trim();
  const smtpUser = (customEnv.SMTP_USER || customEnv.EMAIL_SERVER_USER)?.trim();
  const smtpPass = (customEnv.SMTP_PASSWORD || customEnv.SMTP_PASS || customEnv.EMAIL_SERVER_PASSWORD)?.trim();
  const smtpComplete = Boolean(smtpHost && smtpUser && smtpPass && !isPlaceholderSecret(smtpPass));
  if ((smtpHost || smtpUser || smtpPass) && !smtpComplete) {
    warnings.push("SMTP configuration is partial or contains placeholder credentials.");
  }
  if (isRehearsal && smtpComplete && customEnv.ALLOW_INSTITUTIONAL_REHEARSAL_EMAIL !== "true") {
    if (!customEnv.SMTP_TEST_RECIPIENT?.trim()) {
      errors.push("REHEARSAL CONFIGURATION ERROR: SMTP_TEST_RECIPIENT is required when SMTP is configured in rehearsal.");
    } else if (isRealInstitutionalEmail(customEnv.SMTP_TEST_RECIPIENT)) {
      errors.push("REHEARSAL SAFETY VIOLATION: SMTP_TEST_RECIPIENT cannot target real institutional AIPP domains in rehearsal.");
    }
    if (isRealInstitutionalEmail(customEnv.INQUIRY_NOTIFICATION_EMAIL)) {
      errors.push("REHEARSAL SAFETY VIOLATION: INQUIRY_NOTIFICATION_EMAIL cannot target real institutional AIPP domains in rehearsal.");
    }
  }

  const geminiKey = customEnv.GEMINI_API_KEY?.trim();
  const openaiKey = customEnv.OPENAI_API_KEY?.trim();
  const anthropicKey = customEnv.ANTHROPIC_API_KEY?.trim();
  const aiConfigured = Boolean(
    (geminiKey && !isPlaceholderSecret(geminiKey)) ||
      (openaiKey && !isPlaceholderSecret(openaiKey)) ||
      (anthropicKey && !isPlaceholderSecret(anthropicKey))
  );

  return {
    valid: errors.length === 0,
    environment: isRehearsal ? "rehearsal" : envName,
    isBuildPhase: false,
    errors,
    warnings,
    configuredIntegrations: {
      database: dbCheck.valid,
      rateLimiting: rateLimitingOk,
      cron: cronOk,
      cloudinary: cloudinaryComplete,
      smtp: smtpComplete,
      ai: aiConfigured,
    },
  };
}

export function verifyCronBearerSecret(
  request: Request,
  envKey: "CRON_SECRET" | "AI_INDEXING_CRON_SECRET" = "CRON_SECRET",
  customEnv: Record<string, string | undefined> = process.env
): { configured: boolean; authorized: boolean } {
  const expected = customEnv[envKey]?.trim() || "";
  if (!isStrongSecret(expected, 32)) {
    return { configured: false, authorized: false };
  }

  const authHeader = request.headers.get("authorization") || "";
  const provided =
    authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : (request.headers.get("x-cron-secret") || "").trim();

  if (!provided) {
    return { configured: true, authorized: false };
  }

  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) {
    return { configured: true, authorized: false };
  }

  return { configured: true, authorized: crypto.timingSafeEqual(a, b) };
}

