import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdminAuth } from "@/lib/auth/permissions";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import {
  eventCreateSchema,
  eventAdminQuerySchema,
  formatZodValidationError
} from "@/lib/validations/program";
import {
  createEvent,
  listAdminEvents,
  ProgramError,
  ProgramConflictError,
  ProgramNotFoundError
} from "@/lib/programs/service";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/media/slug";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminAuth(request, "manage_events");
  if (!auth.authorized) {
    return auth.response;
  }

  const { searchParams } = new URL(request.url);
  const rawParams: Record<string, string> = {};
  searchParams.forEach((value, key) => {
    rawParams[key] = value;
  });

  const parsedQuery = eventAdminQuerySchema.safeParse(rawParams);
  if (!parsedQuery.success) {
    return NextResponse.json(
      { error: "Invalid query parameters", details: parsedQuery.error.format() },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const result = await listAdminEvents(parsedQuery.data);
    return NextResponse.json(result, {
      status: 200,
      headers: PRIVATE_NO_STORE_HEADERS
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

export async function POST(request: Request) {
  const originCheck = validateRequestOrigin(request);
  if (!originCheck.valid && originCheck.response) {
    return originCheck.response;
  }

  const auth = await requireAdminAuth(request, "manage_events");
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

  const parsed = eventCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      formatZodValidationError(parsed.error),
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const event = await createEvent(parsed.data);
    try {
      revalidatePath("/events");
      if (event.slug) {
        revalidatePath(`/events/${event.slug}`);
      }
      if (event.program?.slug) {
        revalidatePath(`/programs/${event.program.slug}`);
      }
    } catch {}
    return NextResponse.json(event, {
      status: 201,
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
    const message = error instanceof Error ? error.message : "Failed to create event";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

