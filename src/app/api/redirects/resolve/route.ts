import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth/permissions";
import { resolveRedirect } from "@/lib/redirects/service";
import { isStrongSecret } from "@/lib/config/env";

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function hasValidInternalSecret(request: NextRequest): boolean | "invalid" {
  const secretHeader = request.headers.get("x-internal-redirect-secret")?.trim() || "";
  if (!secretHeader) return false;

  const expected = (
    process.env.REDIRECT_RESOLVE_SECRET ||
    process.env.CRON_SECRET ||
    ""
  ).trim();

  if (!isStrongSecret(expected, 32)) {
    return "invalid";
  }

  return timingSafeMatch(secretHeader, expected) ? true : "invalid";
}

export async function GET(request: NextRequest) {
  const secretStatus = hasValidInternalSecret(request);
  if (secretStatus === "invalid") {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  if (secretStatus !== true) {
    const auth = await requireAdminAuth(request);
    if (!auth.authorized) {
      return auth.response;
    }
    if (auth.user.role === "INQUIRY_MANAGER") {
      return NextResponse.json(
        { error: "Permission denied. INQUIRY_MANAGER role cannot resolve internal redirects." },
        { status: 403, headers: { "Cache-Control": "private, no-store" } }
      );
    }
  }

  const { searchParams } = new URL(request.url);
  const path = searchParams.get("path");

  if (!path) {
    return NextResponse.json(
      { error: "Query parameter 'path' is required" },
      { status: 400, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const result = await resolveRedirect(path);

  if (!result) {
    return NextResponse.json(
      { error: "No redirect rule found" },
      { status: 404, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  return NextResponse.json(
    { destination: result.destination, statusCode: result.statusCode },
    {
      headers: {
        "Cache-Control": "private, no-store"
      }
    }
  );
}
