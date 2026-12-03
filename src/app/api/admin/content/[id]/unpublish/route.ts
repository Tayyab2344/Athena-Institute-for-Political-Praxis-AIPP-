import { NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth/permissions";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/media/slug";
import { unpublishSiteContent, SiteContentError } from "@/lib/siteContent/service";
import { z } from "zod";

export const dynamic = "force-dynamic";

const unpublishInputSchema = z.object({
  expectedLockVersion: z.number().int().min(1)
});

export async function POST(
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
    const parsed = unpublishInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid unpublish payload", details: parsed.error.format() },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const result = await unpublishSiteContent(id, parsed.data.expectedLockVersion);
    return NextResponse.json(result, { status: 200, headers: PRIVATE_NO_STORE_HEADERS });
  } catch (err) {
    if (err instanceof SiteContentError) {
      return NextResponse.json({ error: err.message }, { status: err.status, headers: PRIVATE_NO_STORE_HEADERS });
    }
    return NextResponse.json({ error: "Failed to unpublish site content" }, { status: 500, headers: PRIVATE_NO_STORE_HEADERS });
  }
}
