import { NextResponse } from "next/server";
import { processScheduledPerspectives } from "@/lib/perspectives/scheduled-worker";
import { redactSecretsInText, verifyCronBearerSecret } from "@/lib/config/env";

export const dynamic = "force-dynamic";

const NO_CACHE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

async function handleScheduledPublishCron(request: Request): Promise<NextResponse> {
  const auth = verifyCronBearerSecret(request, "CRON_SECRET");
  if (!auth.configured) {
    return NextResponse.json(
      { error: "Cron worker secret is not properly configured." },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }

  if (!auth.authorized) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  const url = new URL(request.url);
  const rawLimit = url.searchParams.get("limit");
  const parsedLimit = rawLimit ? Number.parseInt(rawLimit, 10) : 10;
  const limit = Number.isFinite(parsedLimit) ? Math.min(50, Math.max(1, parsedLimit)) : 10;

  try {
    const summary = await processScheduledPerspectives(limit);
    return NextResponse.json(
      { ok: true, ...summary },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  } catch (error: unknown) {
    const safeMsg = redactSecretsInText(
      error instanceof Error ? error.message : "Failed to process scheduled perspectives."
    );
    console.error("[Scheduled Publish Cron Error]:", safeMsg);
    return NextResponse.json(
      { error: "Failed to process scheduled perspectives." },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}

export async function POST(request: Request) {
  return handleScheduledPublishCron(request);
}

export async function GET(request: Request) {
  return handleScheduledPublishCron(request);
}

