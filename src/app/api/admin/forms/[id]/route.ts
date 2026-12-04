import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { hasPermission, requireAdminAuth } from "@/lib/auth/permissions";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/media/slug";
import {
  deleteFormDefinition,
  FormError,
  FormNotFoundError,
  getAdminFormById,
  updateFormDefinition,
} from "@/lib/forms/service";
import {
  formatZodValidationError,
  formDefinitionUpdateSchema,
} from "@/lib/validations/forms";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth(request);
  if (!auth.authorized) return auth.response;

  const canAccess =
    hasPermission(auth.user.role, "manage_forms") ||
    hasPermission(auth.user.role, "view_form_submissions");

  if (!canAccess) {
    return NextResponse.json(
      { error: "Insufficient permissions to view form." },
      { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { id } = await params;
  try {
    const form = await getAdminFormById(id.trim());
    return NextResponse.json(form, { status: 200, headers: PRIVATE_NO_STORE_HEADERS });
  } catch (err) {
    if (err instanceof FormNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404, headers: PRIVATE_NO_STORE_HEADERS });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load form" },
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

  const auth = await requireAdminAuth(request, "manage_forms");
  if (!auth.authorized) return auth.response;

  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Malformed JSON body" }, { status: 400, headers: PRIVATE_NO_STORE_HEADERS });
  }

  const parsed = formDefinitionUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(formatZodValidationError(parsed.error), {
      status: 400,
      headers: PRIVATE_NO_STORE_HEADERS,
    });
  }

  try {
    const updated = await updateFormDefinition(id.trim(), parsed.data);
    try {
      revalidatePath(`/forms/${updated.slug}`);
      revalidatePath("/events");
    } catch {}
    return NextResponse.json(updated, { status: 200, headers: PRIVATE_NO_STORE_HEADERS });
  } catch (err) {
    if (err instanceof FormError) {
      return NextResponse.json(
        { error: err.message, fieldErrors: err.fieldErrors },
        { status: err.status, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update form" },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const originCheck = validateRequestOrigin(request);
  if (!originCheck.valid && originCheck.response) return originCheck.response;

  const auth = await requireAdminAuth(request, "manage_forms");
  if (!auth.authorized) return auth.response;

  const { id } = await params;
  try {
    const res = await deleteFormDefinition(id.trim());
    try {
      if (res.slug) revalidatePath(`/forms/${res.slug}`);
    } catch {}
    return NextResponse.json(res, { status: 200, headers: PRIVATE_NO_STORE_HEADERS });
  } catch (err) {
    if (err instanceof FormError) {
      return NextResponse.json({ error: err.message }, { status: err.status, headers: PRIVATE_NO_STORE_HEADERS });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete form" },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

