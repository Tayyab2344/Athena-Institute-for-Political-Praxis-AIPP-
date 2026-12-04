import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { ContentStatus, FormPurpose } from "@prisma/client";
import { hasPermission, requireAdminAuth } from "@/lib/auth/permissions";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/media/slug";
import {
  createFormDefinition,
  FormError,
  listAdminForms,
  listPublishedFormsForPicker,
} from "@/lib/forms/service";
import {
  formatZodValidationError,
  formDefinitionCreateSchema,
} from "@/lib/validations/forms";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminAuth(request);
  if (!auth.authorized) {
    return auth.response;
  }

  const canAccess =
    hasPermission(auth.user.role, "manage_forms") ||
    hasPermission(auth.user.role, "view_form_submissions");

  if (!canAccess) {
    return NextResponse.json(
      { error: "You do not have permission to access CMS Forms." },
      { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { searchParams } = new URL(request.url);
  if (searchParams.get("picker") === "true") {
    const items = await listPublishedFormsForPicker();
    return NextResponse.json({ items }, { status: 200, headers: PRIVATE_NO_STORE_HEADERS });
  }

  const page = parseInt(searchParams.get("page") || "1", 10) || 1;
  const limit = parseInt(searchParams.get("limit") || "20", 10) || 20;
  const search = searchParams.get("search") || undefined;
  const rawPurpose = searchParams.get("purpose") || "ALL";
  const rawStatus = searchParams.get("status") || "ALL";

  try {
    const result = await listAdminForms({
      page,
      limit,
      search,
      purpose: rawPurpose === "ALL" ? "ALL" : (rawPurpose as FormPurpose),
      status: rawStatus === "ALL" ? "ALL" : (rawStatus as ContentStatus),
    });
    return NextResponse.json(result, { status: 200, headers: PRIVATE_NO_STORE_HEADERS });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load forms";
    return NextResponse.json({ error: message }, { status: 500, headers: PRIVATE_NO_STORE_HEADERS });
  }
}

export async function POST(request: Request) {
  const originCheck = validateRequestOrigin(request);
  if (!originCheck.valid && originCheck.response) {
    return originCheck.response;
  }

  const auth = await requireAdminAuth(request, "manage_forms");
  if (!auth.authorized) {
    return auth.response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Malformed JSON body" },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const parsed = formDefinitionCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(formatZodValidationError(parsed.error), {
      status: 400,
      headers: PRIVATE_NO_STORE_HEADERS,
    });
  }

  try {
    const created = await createFormDefinition(parsed.data);
    try {
      revalidatePath(`/forms/${created.slug}`);
    } catch {}
    return NextResponse.json(created, { status: 201, headers: PRIVATE_NO_STORE_HEADERS });
  } catch (err) {
    if (err instanceof FormError) {
      return NextResponse.json(
        { error: err.message, fieldErrors: err.fieldErrors },
        { status: err.status, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    const message = err instanceof Error ? err.message : "Failed to create form";
    return NextResponse.json({ error: message }, { status: 500, headers: PRIVATE_NO_STORE_HEADERS });
  }
}

