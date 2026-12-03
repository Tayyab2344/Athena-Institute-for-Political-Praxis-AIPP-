import { NextResponse } from "next/server";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { requireAdminAuth } from "@/lib/auth/permissions";
import { verifyEmailChangeSchema } from "@/lib/validations/auth";
import { verifyAdminEmailChange } from "@/lib/auth/account-security";
import {
  buildSecurityResultResponse,
  enforceRateLimitBucket,
  extractRequestContext,
  methodNotAllowedPostOnly,
  parseJsonRequestBody,
  SECURITY_NO_CACHE_HEADERS,
} from "@/lib/auth/account-security-http";

export async function GET() {
  return methodNotAllowedPostOnly();
}

export async function POST(request: Request) {
  const originCheck = validateRequestOrigin(request);
  if (!originCheck.valid && originCheck.response) {
    return originCheck.response;
  }

  const auth = await requireAdminAuth(request);
  if (!auth.authorized) {
    return auth.response;
  }

  const { ipHash, userAgent } = extractRequestContext(request);
  const ipLimitResp = await enforceRateLimitBucket(
    `verify_email_ip:${ipHash}`,
    10,
    15 * 60,
    "Too many email verification attempts from this network. Please try again later."
  );
  if (ipLimitResp) return ipLimitResp;

  const userLimitResp = await enforceRateLimitBucket(
    `verify_email_user:${auth.user.id}`,
    10,
    15 * 60,
    "Too many email verification attempts on this account. Please try again later."
  );
  if (userLimitResp) return userLimitResp;

  const jsonBody = await parseJsonRequestBody(request);
  if (!jsonBody.ok) return jsonBody.response;

  const parsed = verifyEmailChangeSchema.safeParse(jsonBody.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid email verification token." },
      { status: 400, headers: SECURITY_NO_CACHE_HEADERS }
    );
  }

  try {
    const result = await verifyAdminEmailChange({
      authenticatedAdminUserId: auth.user.id,
      rawToken: parsed.data.token,
      ipHash,
      userAgent,
    });
    return buildSecurityResultResponse(result, { clearCookieOnSuccess: true });
  } catch (error) {
    console.error("[Verify Email Change Error]:", error instanceof Error ? error.message : "Unexpected failure");
    return NextResponse.json(
      { error: "Unable to verify email address change right now." },
      { status: 500, headers: SECURITY_NO_CACHE_HEADERS }
    );
  }
}

