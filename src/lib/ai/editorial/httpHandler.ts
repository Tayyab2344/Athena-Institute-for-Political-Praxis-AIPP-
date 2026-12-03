import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminAuth } from "@/lib/auth/permissions";
import { validateRequestOrigin } from "@/lib/auth/csrf";
import { checkRateLimit } from "@/lib/auth/rate-limiter";
import { getAiConfig, isAiEnabled } from "@/lib/ai/config/env";
import { AiConfigurationError, AiError, AiRateLimitError } from "@/lib/ai/errors";
import { logAiInteraction } from "@/lib/ai/usage/logger";
import { EditorialExecutionContext } from "./service";

const MAX_EDITORIAL_BODY_BYTES = 32768;

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache"
};

export interface EditorialEndpointOptions<TInput, TOutput> {
  action: string;
  schema: z.ZodType<TInput>;
  handler: (input: TInput, ctx: EditorialExecutionContext) => Promise<TOutput>;
  deps?: {
    provider?: EditorialExecutionContext["provider"];
    loadSources?: EditorialExecutionContext["loadSources"];
  };
}

export async function handleEditorialRequest<TInput, TOutput>(
  request: Request,
  options: EditorialEndpointOptions<TInput, TOutput>
): Promise<NextResponse> {
  const originCheck = validateRequestOrigin(request);
  if (!originCheck.valid && originCheck.response) {
    return originCheck.response;
  }

  const auth = await requireAdminAuth(request, "use_editorial_ai");
  if (!auth.authorized) {
    return auth.response;
  }

  const requestId = `req_adm_${crypto.randomUUID().slice(0, 12)}`;
  const config = getAiConfig();

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return NextResponse.json(
      { error: "Invalid content type. Expected application/json.", requestId },
      { status: 415, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const rateLimit = await checkRateLimit(`ai_adm_ed:${auth.user.id}`, 30, 60);
  if (!rateLimit.allowed) {
    void logAiInteraction({
      requestId,
      interface: "ADMIN_EDITORIAL",
      adminUserId: auth.user.id,
      action: options.action,
      promptTokens: 0,
      responseTokens: 0,
      latencyMs: 0,
      provider: config.AI_DEFAULT_PROVIDER,
      model: config.AI_EDITORIAL_MODEL,
      status: "RATE_LIMITED"
    });
    return NextResponse.json(
      {
        error: "Editorial AI rate limit exceeded. Please wait before submitting another request.",
        retryAfter: rateLimit.retryAfterSeconds,
        requestId
      },
      {
        status: 429,
        headers: {
          ...PRIVATE_NO_STORE_HEADERS,
          "Retry-After": String(rateLimit.retryAfterSeconds || 60)
        }
      }
    );
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json(
      { error: "Unable to read request body.", requestId },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  if (Buffer.byteLength(rawBody, "utf8") > MAX_EDITORIAL_BODY_BYTES) {
    return NextResponse.json(
      { error: "Request payload exceeds the 32KB editorial limit.", requestId },
      { status: 413, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: "Malformed JSON request body.", requestId },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const parsedInput = options.schema.safeParse(parsedJson);
  if (!parsedInput.success) {
    return NextResponse.json(
      {
        error: parsedInput.error.issues[0]?.message || "Invalid editorial request payload.",
        details: parsedInput.error.format(),
        requestId
      },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  if (!options.deps?.provider && !isAiEnabled(config)) {
    return NextResponse.json(
      {
        error: "Editorial AI is unavailable until provider credentials are configured.",
        requestId
      },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const result = await options.handler(parsedInput.data, {
      adminUserId: auth.user.id,
      requestId,
      provider: options.deps?.provider,
      loadSources: options.deps?.loadSources,
      abortSignal: request.signal
    });

    return NextResponse.json(result, {
      status: 200,
      headers: PRIVATE_NO_STORE_HEADERS
    });
  } catch (err: unknown) {
    if (err instanceof AiRateLimitError) {
      return NextResponse.json(
        {
          error: "AI provider rate limit reached. Please retry shortly.",
          retryAfter: err.retryAfterSeconds,
          requestId
        },
        {
          status: 429,
          headers: {
            ...PRIVATE_NO_STORE_HEADERS,
            "Retry-After": String(err.retryAfterSeconds || 60)
          }
        }
      );
    }

    if (err instanceof AiConfigurationError) {
      return NextResponse.json(
        {
          error: "Editorial AI configuration is currently unavailable.",
          requestId
        },
        { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    if (err instanceof AiError) {
      const status = err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
      const safeMessage =
        status === 401 || status === 403
          ? "AI provider credentials are unavailable or invalid."
          : err.message;
      return NextResponse.json(
        { error: safeMessage, code: err.code, requestId },
        { status: status === 401 || status === 403 ? 503 : status, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { error: "Internal server error processing editorial AI request.", requestId },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

