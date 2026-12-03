import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AdminStatus } from "@prisma/client";
import { getAdminSessionFromRequest } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { getPublicProgramBySlug } from "@/lib/programs/service";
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
      { error: "Invalid program slug." },
      { status: 400 }
    );
  }

  try {
    const publicItem = await getPublicProgramBySlug(trimmedSlug);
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
      hasPermission(sessionData.user.role, "manage_programs")
    );

    if (isAuthorizedAdmin) {
      const draftItem = await prisma.program.findUnique({
        where: { slug: trimmedSlug },
        include: {
          coverImageAsset: {
            select: {
              id: true,
              secureUrl: true,
              originalFilename: true,
              format: true,
              mimeType: true,
              bytes: true,
              width: true,
              height: true
            }
          },
          events: {
            orderBy: { startDateTime: "asc" },
            select: {
              id: true,
              title: true,
              slug: true,
              summary: true,
              format: true,
              locationName: true,
              locationAddress: true,
              registrationUrl: true,
              startDateTime: true,
              endDateTime: true,
              timezone: true,
              eventStatus: true,
              status: true,
              isCancelled: true
            }
          }
        }
      });

      if (draftItem) {
        const projectedEvents = draftItem.events.map(ev => ({
          ...ev,
          formattedDate: formatEventDate(ev.startDateTime, ev.timezone),
          formattedTime: formatEventTime(ev.startDateTime, ev.timezone),
          formattedDateTime: formatEventDateTime(ev.startDateTime, ev.timezone),
          formattedTimeRange: formatEventTimeRange(ev.startDateTime, ev.endDateTime, ev.timezone)
        }));

        return NextResponse.json(
          { ...draftItem, events: projectedEvents, isPreview: true },
          { status: 200, headers: PRIVATE_NO_STORE_HEADERS }
        );
      }
    }

    return NextResponse.json(
      { error: "Program not found." },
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

