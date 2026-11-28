import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth/permissions";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/media/slug";
import {
  getRedirectRuleById,
  updateRedirectRule,
  deleteRedirectRule
} from "@/lib/redirects/service";
import { updateRedirectRuleSchema } from "@/lib/validations/redirect";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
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

  const { id } = await context.params;

  try {
    const rule = await getRedirectRuleById(id);
    if (!rule) {
      return NextResponse.json(
        { error: "Redirect rule not found" },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    return NextResponse.json(rule, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: "Failed to fetch redirect rule" },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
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

  const { id } = await context.params;

  try {
    const body = await request.json();
    const parsed = updateRedirectRuleSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.format() },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const updated = await updateRedirectRule(id, parsed.data);
    return NextResponse.json(updated, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update redirect rule";
    return NextResponse.json(
      { error: message },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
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

  const { id } = await context.params;

  try {
    await deleteRedirectRule(id);
    return NextResponse.json(
      { success: true, message: "Redirect rule deleted" },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to delete redirect rule";
    return NextResponse.json(
      { error: message },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
