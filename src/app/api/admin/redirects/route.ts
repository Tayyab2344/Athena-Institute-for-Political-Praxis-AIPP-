import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth/permissions";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/media/slug";
import {
  listRedirectRules,
  createRedirectRule
} from "@/lib/redirects/service";
import { createRedirectRuleSchema } from "@/lib/validations/redirect";

export async function GET(request: NextRequest) {
  const auth = await requireAdminAuth(request);
  if (!auth.authorized) {
    return auth.response;
  }

  if (auth.user.role === "INQUIRY_MANAGER") {
    return NextResponse.json(
      { error: "Permission denied. INQUIRY_MANAGER role cannot manage redirects." },
      { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") || undefined;
  const status = searchParams.get("status") as "ALL" | "ACTIVE" | "INACTIVE" | undefined;
  const page = parseInt(searchParams.get("page") || "1", 10) || 1;
  const limit = parseInt(searchParams.get("limit") || "20", 10) || 20;

  try {
    const data = await listRedirectRules({ search, status, page, limit });
    return NextResponse.json(data, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: "Failed to list redirect rules" },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

export async function POST(request: NextRequest) {
  const originCheck = validateRequestOrigin(request);
  if (!originCheck.valid && originCheck.response) {
    return originCheck.response;
  }

  const auth = await requireAdminAuth(request);
  if (!auth.authorized) {
    return auth.response;
  }

  if (auth.user.role === "INQUIRY_MANAGER") {
    return NextResponse.json(
      { error: "Permission denied. INQUIRY_MANAGER role cannot manage redirects." },
      { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const body = await request.json();
    const parsed = createRedirectRuleSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.format() },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const created = await createRedirectRule(parsed.data, auth.user.id);
    return NextResponse.json(created, { status: 201, headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create redirect rule";
    return NextResponse.json(
      { error: message },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
