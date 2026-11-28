import crypto from "crypto";
import { NextResponse } from "next/server";
import { processScheduledPerspectives } from "@/lib/perspectives/scheduled-worker";

function isValidSecretValue(secret: string): boolean {
  const lower = secret.toLowerCase();
  return (
    secret.length >= 32 &&
    !lower.includes("replace_with") &&
    !lower.includes("changeme") &&
    !lower.includes("placeholder")
  );
}

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractProvidedToken(request: Request): string {
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim();
  }
  return request.headers.get("x-cron-secret")?.trim() || "";
}

async function handleScheduledPublishCron(request: Request): Promise<NextResponse> {
  const expectedSecret = process.env.CRON_SECRET?.trim() || "";
  if (!isValidSecretValue(expectedSecret)) {
    return NextResponse.json(
      { error: "Cron worker secret is not properly configured." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const provided = extractProvidedToken(request);
  if (!provided || !timingSafeMatch(provided, expectedSecret)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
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
      { status: 200, headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("[Scheduled Publish Cron Error]:", error);
    return NextResponse.json(
      { error: "Failed to process scheduled perspectives." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}

export async function POST(request: Request) {
  return handleScheduledPublishCron(request);
}

export async function GET(request: Request) {
  return handleScheduledPublishCron(request);
}

