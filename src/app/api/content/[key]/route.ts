import { NextResponse } from "next/server";
import { getPublicSiteContent } from "@/lib/siteContent/service";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ key: string }> }
) {
  const { key } = await params;
  const trimmedKey = key?.trim();

  if (!trimmedKey) {
    return NextResponse.json({ error: "Invalid key." }, { status: 400 });
  }

  try {
    const content = await getPublicSiteContent(trimmedKey);
    if (!content) {
      return NextResponse.json({ error: "Content not found or not published." }, { status: 404 });
    }

    return NextResponse.json(content, {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300"
      }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

