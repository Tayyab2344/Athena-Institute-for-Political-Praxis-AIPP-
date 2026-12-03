import { NextResponse } from "next/server";
import { getAiConfig } from "@/lib/ai/config/env";
import { processAiIndexingBatch } from "@/lib/ai/indexing/worker";
import { redactSecretsInText, verifyCronBearerSecret } from "@/lib/config/env";

export const dynamic = "force-dynamic";

const NO_CACHE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache"
};

/**
 * Shared handler supporting both POST (external schedulers/manual trigger)
 * and GET (native Vercel Cron invocation) with identical authorization checks.
 */
async function handleAiIndexingCron(request: Request): Promise<NextResponse> {
  const auth = verifyCronBearerSecret(request, "AI_INDEXING_CRON_SECRET");
  if (!auth.configured) {
    return NextResponse.json(
      { error: "AI_INDEXING_CRON_SECRET is not properly configured on the server." },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }

  if (!auth.authorized) {
    return NextResponse.json(
      { error: "Unauthorized AI indexing cron invocation." },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  const config = getAiConfig();

  if (!config.AI_INDEXING_ENABLED) {
    return NextResponse.json(
      {
        enabled: false,
        skipped: true,
        message: "AI indexing worker is currently disabled pending vector alignment migration approval."
      },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    const summary = await processAiIndexingBatch();
    return NextResponse.json({ success: true, summary }, { status: 200, headers: NO_CACHE_HEADERS });
  } catch (err: unknown) {
    const msg = redactSecretsInText(err instanceof Error ? err.message : "Indexing batch error");
    console.error("[AI Indexing Cron Error]:", msg);
    return NextResponse.json(
      { success: false, error: msg },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}

export async function POST(request: Request) {
  return handleAiIndexingCron(request);
}

export async function GET(request: Request) {
  return handleAiIndexingCron(request);
}

