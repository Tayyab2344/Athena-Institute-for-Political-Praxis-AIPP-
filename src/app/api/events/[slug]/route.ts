import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AdminStatus } from "@prisma/client";
import { getAdminSessionFromRequest } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { getPublicEventBySlug } from "@/lib/programs/service";
import { formatEventDate, formatEventTime, formatEventDateTime, formatEventTimeRange } from "@/lib/events/timezone";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/media/slug";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const trimmedSlug = slug?.trim();

  if (!trimmedSlug) {
    return NextResponse.json(
      { error: "Invalid event slug." },
      { status: 400 }
    );
  }

  try {
    const publicItem = await getPublicEventBySlug(trimmedSlug);
    if (publicItem) {
      return NextResponse.json(publicItem, {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300"
        }
      });
    }

    const sessionData = await getAdminSessionFromRequest(request);
    const isAuthorizedAdmin = Boolean(
      sessionData &&
      sessionData.user.status === AdminStatus.ACTIVE &&
      hasPermission(sessionData.user.role, "manage_events")
    );

    if (isAuthorizedAdmin) {
      const draftItem = await prisma.programEvent.findUnique({
        where: { slug: trimmedSlug },
        include: {
          program: {
            select: {
              id: true,
              title: true,
              slug: true,
              category: true,
              status: true
            }
          }
        }
      });

      if (draftItem) {
        return NextResponse.json(
          {
            ...draftItem,
            formattedDate: formatEventDate(draftItem.startDateTime, draftItem.timezone),
            formattedTime: formatEventTime(draftItem.startDateTime, draftItem.timezone),
            formattedDateTime: formatEventDateTime(draftItem.startDateTime, draftItem.timezone),
            formattedTimeRange: formatEventTimeRange(draftItem.startDateTime, draftItem.endDateTime, draftItem.timezone),
            isPreview: true
          },
          { status: 200, headers: PRIVATE_NO_STORE_HEADERS }
        );
      }
    }

    return NextResponse.json(
      { error: "Event not found." },
      { status: 404 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json(
      { error: message },
      { status: 500 }
    );
  }
}

