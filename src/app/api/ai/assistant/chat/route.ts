import crypto from "crypto";
import { NextResponse } from "next/server";
import { publicAssistantChatSchema } from "@/lib/validations/ai";
import { getClientIp, hashClientIdentifier, checkRateLimit } from "@/lib/auth/rate-limiter";
import { createPublicAssistantStream } from "@/lib/ai/orchestration/publicAssistant";
import { AiError, AiRateLimitError } from "@/lib/ai/errors";
import { logAiInteraction } from "@/lib/ai/usage/logger";
import { getAiConfig, isAiEnabled } from "@/lib/ai/config/env";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 16384;

const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Connection: "keep-alive",
  "X-Content-Type-Options": "nosniff"
};

const NO_CACHE_JSON_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache"
};

export async function POST(request: Request) {
  const requestId = `req_pub_${crypto.randomUUID().slice(0, 12)}`;
  const config = getAiConfig();

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return NextResponse.json(
      { error: "Invalid content type. Expected application/json.", requestId },
      { status: 415, headers: NO_CACHE_JSON_HEADERS }
    );
  }

  const clientIp = getClientIp(request);
  const clientIpHash = hashClientIdentifier(clientIp);

  const minuteLimit = await checkRateLimit(`ai_pub_min:${clientIpHash}`, 10, 60);
  if (!minuteLimit.allowed) {
    void logAiInteraction({
      requestId,
      interface: "PUBLIC_ASSISTANT",
      clientIpHash,
      action: "chat",
      promptTokens: 0,
      responseTokens: 0,
      latencyMs: 0,
      provider: config.AI_DEFAULT_PROVIDER,
      model: config.AI_PUBLIC_MODEL,
      status: "RATE_LIMITED"
    });
    return NextResponse.json(
      {
        error: "Rate limit exceeded. Please wait before sending another question.",
        retryAfter: minuteLimit.retryAfterSeconds,
        requestId
      },
      {
        status: 429,
        headers: {
          ...NO_CACHE_JSON_HEADERS,
          "Retry-After": String(minuteLimit.retryAfterSeconds || 60)
        }
      }
    );
  }

  const dailyLimit = await checkRateLimit(`ai_pub_day:${clientIpHash}`, 50, 86400);
  if (!dailyLimit.allowed) {
    void logAiInteraction({
      requestId,
      interface: "PUBLIC_ASSISTANT",
      clientIpHash,
      action: "chat",
      promptTokens: 0,
      responseTokens: 0,
      latencyMs: 0,
      provider: config.AI_DEFAULT_PROVIDER,
      model: config.AI_PUBLIC_MODEL,
      status: "RATE_LIMITED"
    });
    return NextResponse.json(
      {
        error: "Daily request limit reached for this connection.",
        retryAfter: dailyLimit.retryAfterSeconds,
        requestId
      },
      {
        status: 429,
        headers: {
          ...NO_CACHE_JSON_HEADERS,
          "Retry-After": String(dailyLimit.retryAfterSeconds || 3600)
        }
      }
    );
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return NextResponse.json(
      { error: "Unable to read request body.", requestId },
      { status: 400, headers: NO_CACHE_JSON_HEADERS }
    );
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "Request payload exceeds maximum allowed size.", requestId },
      { status: 413, headers: NO_CACHE_JSON_HEADERS }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { error: "Malformed JSON request body.", requestId },
      { status: 400, headers: NO_CACHE_JSON_HEADERS }
    );
  }

  const parsed = publicAssistantChatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message || "Invalid chat payload.",
        requestId
      },
      { status: 400, headers: NO_CACHE_JSON_HEADERS }
    );
  }

  if (!isAiEnabled(config)) {
    return NextResponse.json(
      {
        error: "AIPP AI Assistant is currently disabled until provider credentials are configured.",
        requestId
      },
      { status: 503, headers: NO_CACHE_JSON_HEADERS }
    );
  }

  try {
    const result = await createPublicAssistantStream({
      messages: parsed.data.messages,
      clientIpHash,
      requestId,
      abortSignal: request.signal
    });

    return new Response(result.stream, {
      status: 200,
      headers: {
        ...SSE_HEADERS,
        "X-Request-Id": result.requestId
      }
    });
  } catch (err: unknown) {
    if (err instanceof AiRateLimitError) {
      return NextResponse.json(
        { error: "AI provider rate limit reached. Please try again shortly.", requestId },
        {
          status: 429,
          headers: {
            ...NO_CACHE_JSON_HEADERS,
            "Retry-After": String(err.retryAfterSeconds || 60)
          }
        }
      );
    }

    if (err instanceof AiError) {
      const status = err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
      const safeError =
        status === 401 || status === 403
          ? "AI provider configuration is unavailable."
          : err.message;
      return NextResponse.json(
        { error: safeError, requestId },
        { status, headers: NO_CACHE_JSON_HEADERS }
      );
    }

    return NextResponse.json(
      { error: "Internal server error processing AI request.", requestId },
      { status: 500, headers: NO_CACHE_JSON_HEADERS }
    );
  }
}

