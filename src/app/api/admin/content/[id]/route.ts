import { NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth/permissions";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/media/slug";
import { siteContentUpdateDraftSchema } from "@/lib/validations/siteContent";
import {
  getAdminSiteContentById,
  updateSiteContentDraft,
  deleteSiteContent,
  SiteContentError
} from "@/lib/siteContent/service";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth(request, "manage_site_content");
  if (!auth.authorized) return auth.response;

  const { id } = await params;

  try {
    const item = await getAdminSiteContentById(id);
    return NextResponse.json(item, { status: 200, headers: PRIVATE_NO_STORE_HEADERS });
  } catch (err) {
    if (err instanceof SiteContentError) {
      return NextResponse.json({ error: err.message }, { status: err.status, headers: PRIVATE_NO_STORE_HEADERS });
    }
    return NextResponse.json({ error: "Failed to fetch site content" }, { status: 500, headers: PRIVATE_NO_STORE_HEADERS });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const originCheck = validateRequestOrigin(request);
  if (!originCheck.valid && originCheck.response) return originCheck.response;

  const auth = await requireAdminAuth(request, "manage_site_content");
  if (!auth.authorized) return auth.response;

  const { id } = await params;

  try {
    const body = await request.json();
    const parsed = siteContentUpdateDraftSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid draft update payload", details: parsed.error.format() },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const updated = await updateSiteContentDraft(id, parsed.data, auth.user.id);
    return NextResponse.json(updated, { status: 200, headers: PRIVATE_NO_STORE_HEADERS });
  } catch (err) {
    if (err instanceof SiteContentError) {
      return NextResponse.json({ error: err.message }, { status: err.status, headers: PRIVATE_NO_STORE_HEADERS });
    }
    return NextResponse.json({ error: "Failed to update site content" }, { status: 500, headers: PRIVATE_NO_STORE_HEADERS });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const originCheck = validateRequestOrigin(request);
  if (!originCheck.valid && originCheck.response) return originCheck.response;

  const auth = await requireAdminAuth(request, "manage_site_content");
  if (!auth.authorized) return auth.response;

  const { id } = await params;

  try {
    const deleted = await deleteSiteContent(id);
    return NextResponse.json(deleted, { status: 200, headers: PRIVATE_NO_STORE_HEADERS });
  } catch (err) {
    if (err instanceof SiteContentError) {
      return NextResponse.json({ error: err.message }, { status: err.status, headers: PRIVATE_NO_STORE_HEADERS });
    }
    return NextResponse.json({ error: "Failed to delete site content" }, { status: 500, headers: PRIVATE_NO_STORE_HEADERS });
  }
}
