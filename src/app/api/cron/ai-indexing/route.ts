import crypto from "crypto";
import { NextResponse } from "next/server";
import { getAiConfig } from "@/lib/ai/config/env";
import { processAiIndexingBatch } from "@/lib/ai/indexing/worker";

export const dynamic = "force-dynamic";

const NO_CACHE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache"
};

function verifyIndexingCronSecret(request: Request): boolean {
  const serverSecret = getAiConfig().AI_INDEXING_CRON_SECRET.trim();
  if (!serverSecret) {
    return false;
  }

  const authHeader = request.headers.get("authorization") || "";
  const provided = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : (request.headers.get("x-cron-secret") || "").trim();

  if (!provided) {
    return false;
  }

  const a = Buffer.from(serverSecret, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) {
    return false;
  }

  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: Request) {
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

  if (!config.AI_INDEXING_CRON_SECRET.trim()) {
    return NextResponse.json(
      { error: "AI_INDEXING_CRON_SECRET is not configured on the server." },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }

  if (!verifyIndexingCronSecret(request)) {
    return NextResponse.json(
      { error: "Unauthorized AI indexing cron invocation." },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    const summary = await processAiIndexingBatch();
    return NextResponse.json({ success: true, summary }, { status: 200, headers: NO_CACHE_HEADERS });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Indexing batch error";
    return NextResponse.json(
      { success: false, error: msg },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}

