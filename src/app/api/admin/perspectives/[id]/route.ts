import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdminAuth } from "@/lib/auth/permissions";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { perspectiveUpdateSchema } from "@/lib/validations/perspective";
import {
  getAdminPerspectiveById,
  updatePerspective,
  deletePerspective,
  PerspectiveError,
  PerspectiveConflictError,
  PerspectiveNotFoundError
} from "@/lib/perspectives/service";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/media/slug";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth(request, "manage_perspectives");
  if (!auth.authorized) {
    return auth.response;
  }

  const { id } = await params;
  const trimmedId = id?.trim();

  if (!trimmedId) {
    return NextResponse.json(
      { error: "Invalid perspective identifier." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const item = await getAdminPerspectiveById(trimmedId);
    return NextResponse.json(item, {
      status: 200,
      headers: PRIVATE_NO_STORE_HEADERS
    });
  } catch (error) {
    if (error instanceof PerspectiveNotFoundError) {
      return NextResponse.json(
        { error: error.message },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const originCheck = validateRequestOrigin(request);
  if (!originCheck.valid && originCheck.response) {
    return originCheck.response;
  }

  const auth = await requireAdminAuth(request, "manage_perspectives");
  if (!auth.authorized) {
    return auth.response;
  }

  const { id } = await params;
  const trimmedId = id?.trim();

  if (!trimmedId) {
    return NextResponse.json(
      { error: "Invalid perspective identifier." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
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

  const parsed = perspectiveUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.format() },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const updated = await updatePerspective(trimmedId, parsed.data);
    try {
      revalidatePath("/perspectives");
      if (updated.slug) {
        revalidatePath(`/perspectives/${updated.slug}`);
      }
    } catch {}
    return NextResponse.json(updated, {
      status: 200,
      headers: PRIVATE_NO_STORE_HEADERS
    });
  } catch (error) {
    if (error instanceof PerspectiveConflictError) {
      return NextResponse.json(
        { error: error.message },
        { status: 409, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    if (error instanceof PerspectiveNotFoundError) {
      return NextResponse.json(
        { error: error.message },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    if (error instanceof PerspectiveError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    const message = error instanceof Error ? error.message : "Failed to update perspective";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return PATCH(request, context);
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const originCheck = validateRequestOrigin(request);
  if (!originCheck.valid && originCheck.response) {
    return originCheck.response;
  }

  const auth = await requireAdminAuth(request, "manage_perspectives");
  if (!auth.authorized) {
    return auth.response;
  }

  const { id } = await params;
  const trimmedId = id?.trim();

  if (!trimmedId) {
    return NextResponse.json(
      { error: "Invalid perspective identifier." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const result = await deletePerspective(trimmedId);
    try {
      revalidatePath("/perspectives");
    } catch {}
    return NextResponse.json(result, {
      status: 200,
      headers: PRIVATE_NO_STORE_HEADERS
    });
  } catch (error) {
    if (error instanceof PerspectiveNotFoundError) {
      return NextResponse.json(
        { error: error.message },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    const message = error instanceof Error ? error.message : "Failed to delete perspective";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

