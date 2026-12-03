import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const HEALTH_TIMEOUT_MS = 8000;

export async function GET() {
  const checkedAt = new Date().toISOString();
  const dbStart = Date.now();
  let dbHealthy = false;

  try {
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        prisma.$queryRaw`SELECT 1`,
        new Promise((_, reject) => {
          timeoutHandle = setTimeout(() => {
            reject(new Error("Database ping timed out"));
          }, HEALTH_TIMEOUT_MS);
        }),
      ]);
      dbHealthy = true;
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
    }
  } catch {
    dbHealthy = false;
  }

  const dbLatencyMs = Date.now() - dbStart;
  const statusCode = dbHealthy ? 200 : 503;

  return NextResponse.json(
    {
      status: dbHealthy ? "ok" : "degraded",
      app: "up",
      database: {
        status: dbHealthy ? "up" : "down",
        latencyMs: dbLatencyMs,
      },
      checkedAt,
    },
    {
      status: statusCode,
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
      },
    }
  );
}

