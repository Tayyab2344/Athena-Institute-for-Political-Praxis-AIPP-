import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdminAuth } from "@/lib/auth/permissions";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { programUpdateSchema, formatZodValidationError } from "@/lib/validations/program";
import {
  getAdminProgramById,
  updateProgram,
  deleteProgram,
  ProgramError,
  ProgramConflictError,
  ProgramNotFoundError
} from "@/lib/programs/service";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/media/slug";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth(request, "manage_programs");
  if (!auth.authorized) {
    return auth.response;
  }

  const { id } = await params;
  const trimmedId = id?.trim();

  if (!trimmedId) {
    return NextResponse.json(
      { error: "Invalid program identifier." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const item = await getAdminProgramById(trimmedId);
    return NextResponse.json(item, {
      status: 200,
      headers: PRIVATE_NO_STORE_HEADERS
    });
  } catch (error) {
    if (error instanceof ProgramNotFoundError) {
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

  const auth = await requireAdminAuth(request, "manage_programs");
  if (!auth.authorized) {
    return auth.response;
  }

  const { id } = await params;
  const trimmedId = id?.trim();

  if (!trimmedId) {
    return NextResponse.json(
      { error: "Invalid program identifier." },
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

  const parsed = programUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      formatZodValidationError(parsed.error),
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const updated = await updateProgram(trimmedId, parsed.data);
    try {
      revalidatePath("/");
      revalidatePath("/programs");
      if (updated.slug) {
        revalidatePath(`/programs/${updated.slug}`);
      }
    } catch {}
    return NextResponse.json(updated, {
      status: 200,
      headers: PRIVATE_NO_STORE_HEADERS
    });
  } catch (error) {
    if (error instanceof ProgramConflictError) {
      return NextResponse.json(
        { error: error.message },
        { status: 409, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    if (error instanceof ProgramNotFoundError) {
      return NextResponse.json(
        { error: error.message },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    if (error instanceof ProgramError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    const message = error instanceof Error ? error.message : "Failed to update program";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const originCheck = validateRequestOrigin(request);
  if (!originCheck.valid && originCheck.response) {
    return originCheck.response;
  }

  const auth = await requireAdminAuth(request, "manage_programs");
  if (!auth.authorized) {
    return auth.response;
  }

  const { id } = await params;
  const trimmedId = id?.trim();

  if (!trimmedId) {
    return NextResponse.json(
      { error: "Invalid program identifier." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const result = await deleteProgram(trimmedId);
    try {
      revalidatePath("/");
      revalidatePath("/programs");
      if (result.slug) {
        revalidatePath(`/programs/${result.slug}`);
      }
    } catch {}
    return NextResponse.json(result, {
      status: 200,
      headers: PRIVATE_NO_STORE_HEADERS
    });
  } catch (error) {
    if (error instanceof ProgramNotFoundError) {
      return NextResponse.json(
        { error: error.message },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    if (error instanceof ProgramError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    const message = error instanceof Error ? error.message : "Failed to delete program";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

