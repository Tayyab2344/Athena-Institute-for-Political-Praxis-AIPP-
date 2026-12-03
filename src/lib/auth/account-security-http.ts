import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp, hashClientIdentifier, type RateLimitResult } from "@/lib/auth/rate-limiter";
import { redactSecretsInText } from "@/lib/config/env";
import { scheduleOutboxDispatchAfterResponse } from "@/lib/email/email-worker";
import type { SecurityOperationResult } from "./account-security";
import { clearSessionCookie } from "./session";

export const SECURITY_NO_CACHE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  "Pragma": "no-cache",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
};

export function methodNotAllowedPostOnly(): NextResponse {
  return NextResponse.json(
    {
      error:
        "This security endpoint does not accept GET requests. Submit requests via POST.",
    },
    {
      status: 405,
      headers: {
        ...SECURITY_NO_CACHE_HEADERS,
        Allow: "POST",
      },
    }
  );
}

export function extractRequestContext(request: Request): {
  clientIp: string;
  ipHash: string;
  userAgent?: string;
} {
  const clientIp = getClientIp(request);
  const ipHash = hashClientIdentifier(clientIp);
  const userAgent = request.headers.get("user-agent") || undefined;
  return { clientIp, ipHash, userAgent };
}

export async function enforceRateLimitBucket(
  bucketKey: string,
  points: number,
  windowSeconds: number,
  message: string,
  rateLimitFn: (key: string, maxPoints: number, windowSec: number) => Promise<RateLimitResult> = checkRateLimit
): Promise<NextResponse | null> {
  const res = await rateLimitFn(bucketKey, points, windowSeconds);
  if (!res.allowed) {
    return NextResponse.json(
      {
        error: message,
        retryAfter: res.retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          ...SECURITY_NO_CACHE_HEADERS,
          "Retry-After": String(res.retryAfterSeconds),
        },
      }
    );
  }
  return null;
}

export async function parseJsonRequestBody(request: Request): Promise<
  | { ok: true; data: unknown }
  | { ok: false; response: NextResponse }
> {
  try {
    const data = await request.json();
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid JSON request payload." },
        { status: 400, headers: SECURITY_NO_CACHE_HEADERS }
      ),
    };
  }
}

export function buildSecurityResultResponse(
  result: SecurityOperationResult,
  options: { clearCookieOnSuccess?: boolean } = {}
): NextResponse {
  const payload = result.success
    ? {
        success: true,
        code: result.code,
        requiresReauth: Boolean(result.requiresReauth),
        message: result.message || "Operation completed.",
      }
    : {
        success: false,
        code: result.code,
        error: redactSecretsInText(result.error || "Request could not be completed."),
      };

  const response = NextResponse.json(payload, {
    status: result.status,
    headers: SECURITY_NO_CACHE_HEADERS,
  });

  if (result.success && options.clearCookieOnSuccess) {
    clearSessionCookie(response);
  }

  if (result.success) {
    scheduleOutboxDispatchAfterResponse(`admin-security:${result.code || "ok"}`);
  }

  return response;
}
