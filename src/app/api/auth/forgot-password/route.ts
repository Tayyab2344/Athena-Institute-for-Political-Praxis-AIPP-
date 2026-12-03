import crypto from "crypto";
import { NextResponse } from "next/server";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { forgotPasswordSchema } from "@/lib/validations/auth";
import { requestAdminPasswordReset } from "@/lib/auth/account-security";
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
    `forgot_pwd_ip:${ipHash}`,
    5,
    15 * 60,
    "Too many password reset requests from this network. Please wait before trying again."
  );
  if (ipLimitResp) return ipLimitResp;

  const jsonBody = await parseJsonRequestBody(request);
  if (!jsonBody.ok) return jsonBody.response;

  const parsed = forgotPasswordSchema.safeParse(jsonBody.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Please enter a valid email address." },
      { status: 400, headers: SECURITY_NO_CACHE_HEADERS }
    );
  }

  const emailHash = crypto.createHash("sha256").update(parsed.data.email).digest("hex");
  const targetLimitResp = await enforceRateLimitBucket(
    `forgot_pwd_target:${emailHash}`,
    3,
    15 * 60,
    "Too many password reset requests for this address. Please wait before trying again."
  );
  if (targetLimitResp) return targetLimitResp;

  try {
    const result = await requestAdminPasswordReset({
      email: parsed.data.email,
      ipHash,
      userAgent,
    });
    return buildSecurityResultResponse(result);
  } catch (error) {
    console.error("[Forgot Password Error]:", error instanceof Error ? error.message : "Unexpected failure");
    return NextResponse.json(
      { error: "Unable to process password reset request right now." },
      { status: 500, headers: SECURITY_NO_CACHE_HEADERS }
    );
  }
}

