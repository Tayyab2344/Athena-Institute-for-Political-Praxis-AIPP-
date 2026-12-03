import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AdminStatus } from "@prisma/client";
import { getAdminSessionFromRequest } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { getPublicPerspectiveBySlug } from "@/lib/perspectives/service";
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
      { error: "Invalid perspective slug." },
      { status: 400 }
    );
  }

  try {
    const publicItem = await getPublicPerspectiveBySlug(trimmedSlug);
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
      hasPermission(sessionData.user.role, "manage_perspectives")
    );

    if (isAuthorizedAdmin) {
      const draftItem = await prisma.perspective.findUnique({
        where: { slug: trimmedSlug },
        select: {
          id: true,
          title: true,
          slug: true,
          type: true,
          excerpt: true,
          contentJson: true,
          contentHtml: true,
          readingTimeMinutes: true,
          featured: true,
          status: true,
          publishedAt: true,
          scheduledAt: true,
          seoTitle: true,
          seoDescription: true,
          canonicalUrl: true,
          institutionalByline: true,
          author: {
            select: {
              id: true,
              name: true,
              slug: true,
              biography: true,
              affiliation: true,
              position: true,
              photoUrl: true
            }
          },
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
          ogImageAsset: {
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
          tags: {
            select: {
              tag: {
                select: {
                  id: true,
                  name: true,
                  slug: true
                }
              }
            }
          },
          createdAt: true,
          updatedAt: true
        }
      });

      if (draftItem) {
        return NextResponse.json(
          {
            ...draftItem,
            tags: draftItem.tags.map((t) => t.tag),
            isPreview: true
          },
          {
            status: 200,
            headers: PRIVATE_NO_STORE_HEADERS
          }
        );
      }
    }

    return NextResponse.json(
      { error: "Perspective not found" },
      { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json(
      { error: message },
      { status: 500 }
    );
  }
}

