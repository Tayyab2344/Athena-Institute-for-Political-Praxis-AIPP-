import crypto from "crypto";
import { NextResponse } from "next/server";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { resetPasswordSchema } from "@/lib/validations/auth";
import { confirmAdminPasswordReset } from "@/lib/auth/account-security";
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

  const { ipHash, userAgent } = extractRequestContext(request);
  const ipLimitResp = await enforceRateLimitBucket(
    `reset_pwd_ip:${ipHash}`,
    10,
    15 * 60,
    "Too many password reset attempts. Please try again later."
  );
  if (ipLimitResp) return ipLimitResp;

  const jsonBody = await parseJsonRequestBody(request);
  if (!jsonBody.ok) return jsonBody.response;

  const parsed = resetPasswordSchema.safeParse(jsonBody.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid password reset details." },
      { status: 400, headers: SECURITY_NO_CACHE_HEADERS }
    );
  }

  const tokenLimitHash = crypto
    .createHash("sha256")
    .update(parsed.data.token.trim().toLowerCase())
    .digest("hex");
  const tokenLimitResp = await enforceRateLimitBucket(
    `reset_pwd_tok:${tokenLimitHash}`,
    5,
    15 * 60,
    "Too many attempts with this recovery token. Please request a new reset link."
  );
  if (tokenLimitResp) return tokenLimitResp;

  try {
    const result = await confirmAdminPasswordReset({
      rawToken: parsed.data.token,
      newPassword: parsed.data.newPassword,
      ipHash,
      userAgent,
    });
    return buildSecurityResultResponse(result, { clearCookieOnSuccess: true });
  } catch (error) {
    console.error("[Reset Password Error]:", error instanceof Error ? error.message : "Unexpected failure");
    return NextResponse.json(
      { error: "Unable to complete password reset right now." },
      { status: 500, headers: SECURITY_NO_CACHE_HEADERS }
    );
  }
}

