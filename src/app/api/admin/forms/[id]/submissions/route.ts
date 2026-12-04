import { NextResponse } from "next/server";
import { FormSubmissionStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "@/lib/auth/permissions";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/media/slug";
import { listAdminFormSubmissions } from "@/lib/forms/service";
import { formSubmissionStatusUpdateSchema } from "@/lib/validations/forms";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth(request, "view_form_submissions");
  if (!auth.authorized) return auth.response;

  const { id } = await params;
  const { searchParams } = new URL(request.url);
  const page = parseInt(searchParams.get("page") || "1", 10) || 1;
  const limit = parseInt(searchParams.get("limit") || "25", 10) || 25;
  const search = searchParams.get("search") || undefined;
  const statusParam = searchParams.get("status") || "ALL";

  try {
    const data = await listAdminFormSubmissions({
      formId: id.trim(),
      page,
      limit,
      search,
      status: statusParam === "ALL" ? "ALL" : (statusParam as FormSubmissionStatus),
    });
    return NextResponse.json(data, { status: 200, headers: PRIVATE_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load submissions" },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const originCheck = validateRequestOrigin(request);
  if (!originCheck.valid && originCheck.response) return originCheck.response;

  const auth = await requireAdminAuth(request, "manage_form_submissions");
  if (!auth.authorized) return auth.response;

  const { id } = await params;
  let body: { submissionId?: string; status?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Malformed JSON body" }, { status: 400, headers: PRIVATE_NO_STORE_HEADERS });
  }

  const parsed = formSubmissionStatusUpdateSchema.safeParse({ status: body.status });
  if (!parsed.success || !body.submissionId) {
    return NextResponse.json(
      { error: "Submission ID and valid status are required." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const updated = await prisma.formSubmission.updateMany({
    where: { id: body.submissionId, formId: id.trim() },
    data: { status: parsed.data.status },
  });

  if (updated.count === 0) {
    return NextResponse.json({ error: "Submission not found." }, { status: 404, headers: PRIVATE_NO_STORE_HEADERS });
  }

  return NextResponse.json({ success: true }, { status: 200, headers: PRIVATE_NO_STORE_HEADERS });
}

