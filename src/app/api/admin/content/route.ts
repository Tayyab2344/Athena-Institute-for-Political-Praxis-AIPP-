import { NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth/permissions";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/media/slug";
import { siteContentAdminQuerySchema, siteContentCreateSchema } from "@/lib/validations/siteContent";
import { listAdminSiteContent, createSiteContent, SiteContentError } from "@/lib/siteContent/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminAuth(request, "manage_site_content");
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const rawParams: Record<string, string> = {};
  searchParams.forEach((value, key) => {
    rawParams[key] = value;
  });

  const parsed = siteContentAdminQuerySchema.safeParse(rawParams);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid query parameters", details: parsed.error.format() },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const result = await listAdminSiteContent(parsed.data);
    return NextResponse.json(result, { status: 200, headers: PRIVATE_NO_STORE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Failed to list site content" }, { status: 500, headers: PRIVATE_NO_STORE_HEADERS });
  }
}

export async function POST(request: Request) {
  const originCheck = validateRequestOrigin(request);
  if (!originCheck.valid && originCheck.response) return originCheck.response;

  const auth = await requireAdminAuth(request, "manage_site_content");
  if (!auth.authorized) return auth.response;

  try {
    const body = await request.json();
    const parsed = siteContentCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid content payload", details: parsed.error.format() },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const created = await createSiteContent(parsed.data, auth.user.id);
    return NextResponse.json(created, { status: 201, headers: PRIVATE_NO_STORE_HEADERS });
  } catch (err) {
    if (err instanceof SiteContentError) {
      return NextResponse.json({ error: err.message }, { status: err.status, headers: PRIVATE_NO_STORE_HEADERS });
    }
    return NextResponse.json({ error: "Failed to create site content" }, { status: 500, headers: PRIVATE_NO_STORE_HEADERS });
  }
}
