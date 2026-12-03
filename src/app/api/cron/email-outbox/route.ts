import { NextResponse } from "next/server";
import { processEmailOutboxBatch } from "@/lib/email/email-worker";
import { redactSecretsInText, verifyCronBearerSecret } from "@/lib/config/env";

export const dynamic = "force-dynamic";

const NO_CACHE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

/**
 * Shared handler supporting both POST (external schedulers/manual trigger)
 * and GET (native Vercel Cron invocation) with strong Bearer verification.
 */
async function handleEmailOutboxCron(request: Request): Promise<NextResponse> {
  const auth = verifyCronBearerSecret(request, "CRON_SECRET");
  if (!auth.configured) {
    return NextResponse.json(
      { success: false, error: "CRON_SECRET is not properly configured on the server." },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }

  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: "Unauthorized cron invocation. Invalid or missing secret." },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  const url = new URL(request.url);
  const rawBatchSize = url.searchParams.get("batchSize");
  const batchSize = rawBatchSize ? Math.min(50, Math.max(1, parseInt(rawBatchSize, 10) || 10)) : 10;

  const rawTimeout = url.searchParams.get("maxSeconds");
  const maxExecutionSeconds = rawTimeout ? Math.min(55, Math.max(5, parseInt(rawTimeout, 10) || 25)) : 25;

  try {
    const result = await processEmailOutboxBatch({
      batchSize,
      maxExecutionSeconds,
    });

    return NextResponse.json(
      {
        success: true,
        summary: {
          processed: result.processed,
          succeeded: result.succeeded,
          retried: result.retried,
          failed: result.failed,
          recoveredStale: result.recoveredStale,
          lostOwnership: result.lostOwnership,
          durationMs: result.durationMs,
        },
      },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  } catch (workerErr: unknown) {
    const safeMsg = redactSecretsInText(
      workerErr instanceof Error ? workerErr.message : "Internal worker error"
    );
    console.error("[Email Outbox Cron Error]:", safeMsg);
    return NextResponse.json(
      { success: false, error: "Email processing error: " + safeMsg },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}

export async function POST(request: Request) {
  return handleEmailOutboxCron(request);
}

export async function GET(request: Request) {
  return handleEmailOutboxCron(request);
}

