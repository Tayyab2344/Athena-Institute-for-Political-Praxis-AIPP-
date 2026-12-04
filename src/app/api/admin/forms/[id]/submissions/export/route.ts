import { NextResponse } from "next/server";
import { FormSubmissionStatus } from "@prisma/client";
import { requireAdminAuth } from "@/lib/auth/permissions";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/media/slug";
import { exportFormSubmissionsCsv, FormNotFoundError } from "@/lib/forms/service";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth(request, "export_form_submissions");
  if (!auth.authorized) return auth.response;

  const { id } = await params;
  const { searchParams } = new URL(request.url);
  const rawStatus = searchParams.get("status") || "ALL";

  try {
    const { filename, csv } = await exportFormSubmissionsCsv(
      id.trim(),
      rawStatus === "ALL" ? "ALL" : (rawStatus as FormSubmissionStatus)
    );

    return new NextResponse(csv, {
      status: 200,
      headers: {
        ...PRIVATE_NO_STORE_HEADERS,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    if (err instanceof FormNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404, headers: PRIVATE_NO_STORE_HEADERS });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to export submissions" },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

