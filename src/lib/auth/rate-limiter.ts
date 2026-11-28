import crypto from "crypto";
import { isIP } from "net";
import { prisma } from "@/lib/prisma";

const ALLOWED_PROXY_HEADERS = new Set([
  "x-vercel-forwarded-for",
  "cf-connecting-ip",
  "x-real-ip",
  "x-forwarded-for",
]);

let ephemeralDevSalt: string | null = null;

function isPlaceholderSalt(salt: string): boolean {
  const lower = salt.toLowerCase();
  return (
    lower.includes("replace_with") ||
    lower.includes("changeme") ||
    lower.includes("placeholder") ||
    lower.includes("default_salt") ||
    lower.startsWith("your_") ||
    new Set(lower).size < 8
  );
}

export function getRateLimitSalt(): string {
  const configured = process.env.RATE_LIMIT_SALT?.trim() || "";
  if (process.env.NODE_ENV === "production") {
    if (configured.length < 32 || isPlaceholderSalt(configured)) {
      throw new Error(
        "RATE_LIMIT_SALT must be at least 32 characters of high-entropy non-placeholder text in production."
      );
    }
    return configured;
  }

  if (configured.length >= 32 && !isPlaceholderSalt(configured)) {
    return configured;
  }

  if (!ephemeralDevSalt) {
    ephemeralDevSalt = crypto.randomBytes(32).toString("hex");
  }
  return ephemeralDevSalt;
}

function isValidIp(ip: string): boolean {
  if (!ip || typeof ip !== "string") return false;
  return isIP(ip) !== 0;
}

function extractRightmostIp(rawValue: string | null, hopCount: number): string | null {
  if (!rawValue) return null;
  const parts = rawValue
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  const trustedIndex = Math.max(0, parts.length - hopCount);
  const candidate = parts[trustedIndex];
  return candidate && isValidIp(candidate) ? candidate : null;
}

function extractSingleIp(rawValue: string | null): string | null {
  if (!rawValue) return null;
  const trimmed = rawValue.trim();
  return isValidIp(trimmed) ? trimmed : null;
}

export function getClientIp(request: Request): string {
  const trustedHeader = process.env.TRUSTED_PROXY_HEADER?.trim().toLowerCase() || "";
  const hops = Math.max(1, Number.parseInt(process.env.TRUSTED_PROXY_HOPS || "1", 10) || 1);

  if (trustedHeader) {
    if (!ALLOWED_PROXY_HEADERS.has(trustedHeader)) {
      return "untrusted_proxy_connection";
    }

    const rawValue = request.headers.get(trustedHeader);
    const extracted =
      trustedHeader === "x-forwarded-for" || trustedHeader === "x-vercel-forwarded-for"
        ? extractRightmostIp(rawValue, hops)
        : extractSingleIp(rawValue);

    return extracted ?? "untrusted_proxy_connection";
  }

  if (process.env.VERCEL === "1") {
    const vercelIp = extractRightmostIp(request.headers.get("x-vercel-forwarded-for"), hops);
    return vercelIp ?? "untrusted_proxy_connection";
  }

  if (process.env.NODE_ENV !== "production") {
    return "127.0.0.1";
  }

  return "direct_connection";
}

export function hashClientIdentifier(identifier: string): string {
  return crypto
    .createHash("sha256")
    .update(`${identifier}:${getRateLimitSalt()}`)
    .digest("hex");
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds?: number;
  points?: number;
}

export async function checkRateLimit(
  key: string,
  maxPoints: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const keyHash = crypto
    .createHash("sha256")
    .update(`rl:${key}:${getRateLimitSalt()}`)
    .digest("hex");

  const now = new Date();
  const expiresAt = new Date(now.getTime() + windowSeconds * 1000);
  const id = crypto.randomUUID();

  try {
    const result = await prisma.$queryRaw<Array<{ points: number; expiresAt: Date }>>`
      INSERT INTO "RateLimitRecord" ("id", "keyHash", "points", "expiresAt", "createdAt", "updatedAt")
      VALUES (${id}, ${keyHash}, 1, ${expiresAt}, ${now}, ${now})
      ON CONFLICT ("keyHash")
      DO UPDATE SET
        "points" = CASE
          WHEN "RateLimitRecord"."expiresAt" <= ${now} THEN 1
          ELSE "RateLimitRecord"."points" + 1
        END,
        "expiresAt" = CASE
          WHEN "RateLimitRecord"."expiresAt" <= ${now} THEN ${expiresAt}
          ELSE "RateLimitRecord"."expiresAt"
        END,
        "updatedAt" = ${now}
      RETURNING "points", "expiresAt";
    `;

    if (!result || result.length === 0) {
      return { allowed: false, remaining: 0, retryAfterSeconds: windowSeconds };
    }

    const row = result[0];
    const points = Number(row.points);
    const recordExpiresAt = new Date(row.expiresAt);
    const allowed = points <= maxPoints;
    const remaining = Math.max(0, maxPoints - points);
    const retryAfterSeconds = Math.max(1, Math.ceil((recordExpiresAt.getTime() - now.getTime()) / 1000));

    return {
      allowed,
      remaining,
      retryAfterSeconds: allowed ? undefined : retryAfterSeconds,
      points,
    };
  } catch (error) {
    console.error("[Atomic Rate Limiter Error]:", error);
    return {
      allowed: true,
      remaining: 1,
    };
  }
}
