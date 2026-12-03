import { NextResponse } from "next/server";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { requireAdminAuth } from "@/lib/auth/permissions";
import { changePasswordSchema } from "@/lib/validations/auth";
import { changeAdminPassword } from "@/lib/auth/account-security";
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
    `change_pwd_ip:${ipHash}`,
    10,
    15 * 60,
    "Too many password change attempts from this network. Please wait before trying again."
  );
  if (ipLimitResp) return ipLimitResp;

  const userLimitResp = await enforceRateLimitBucket(
    `change_pwd_user:${auth.user.id}`,
    5,
    15 * 60,
    "Too many password change attempts on this account. Please wait before trying again."
  );
  if (userLimitResp) return userLimitResp;

  const jsonBody = await parseJsonRequestBody(request);
  if (!jsonBody.ok) return jsonBody.response;

  const parsed = changePasswordSchema.safeParse(jsonBody.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid password change payload." },
      { status: 400, headers: SECURITY_NO_CACHE_HEADERS }
    );
  }

  try {
    const result = await changeAdminPassword({
      adminUserId: auth.user.id,
      currentPassword: parsed.data.currentPassword,
      newPassword: parsed.data.newPassword,
      ipHash,
      userAgent,
    });
    return buildSecurityResultResponse(result, { clearCookieOnSuccess: true });
  } catch (error) {
    console.error("[Change Password Error]:", error instanceof Error ? error.message : "Unexpected failure");
    return NextResponse.json(
      { error: "Unable to change password right now." },
      { status: 500, headers: SECURITY_NO_CACHE_HEADERS }
    );
  }
}

