import crypto from "crypto";
import { getAiConfig, maskSecret } from "@/lib/ai/config/env";

export interface LangSmithRetrievedSourceMeta {
  entityType: string;
  entityId: string;
  canonicalUrl: string;
}

export interface LangSmithCitationValidationMeta {
  validatedCount: number;
  validUrls: string[];
  hallucinatedStripped: boolean;
}

export interface LangSmithTraceMetadata {
  runId?: string;
  interface: "PUBLIC_ASSISTANT" | "ADMIN_EDITORIAL" | "INDEXING_WORKER" | "EVALUATION";
  action: string;
  provider: string;
  model: string;
  latencyMs: number;
  retrievalDurationMs?: number;
  promptTokens: number;
  responseTokens: number;
  estimatedCostUsd: number;
  retrievedSources?: LangSmithRetrievedSourceMeta[];
  citationValidation?: LangSmithCitationValidationMeta;
  evaluationOutcome?: string;
  status: "SUCCESS" | "ERROR" | "RATE_LIMITED" | "REJECTED";
  errorCode?: string;
  errorMessage?: string;
}

export interface RedactedLangSmithRunPayload {
  id: string;
  name: string;
  run_type: "chain";
  session_name: string;
  start_time: string;
  end_time: string;
  inputs: {
    interface: string;
    action: string;
    provider: string;
    model: string;
    promptTokens: number;
    retrievedSourceIds: Array<{ entityType: string; entityId: string; canonicalUrl: string }>;
  };
  outputs: {
    status: string;
    responseTokens: number;
    latencyMs: number;
    retrievalDurationMs: number | null;
    estimatedCostUsd: number;
    citationValidation: LangSmithCitationValidationMeta | null;
    evaluationOutcome: string | null;
  };
  error: string | null;
  extra: {
    metadata: {
      redacted: true;
      transcriptStored: false;
      errorCode: string | null;
    };
  };
}

const SECRET_SUBSTRING_REGEX = /(AIza[0-9A-Za-z_-]{10,}|AQ\.Ab[0-9A-Za-z_-]{10,}|lsv2_[0-9A-Za-z_-]{10,}|sk-[0-9A-Za-z_-]{10,}|Bearer\s+[0-9A-Za-z._-]+)/gi;

export function redactTraceString(input?: string | null): string | null {
  if (!input || typeof input !== "string") return null;
  return input.replace(SECRET_SUBSTRING_REGEX, "[REDACTED_SECRET]").slice(0, 240);
}

export function buildRedactedLangSmithRunPayload(
  meta: LangSmithTraceMetadata,
  projectName: string
): RedactedLangSmithRunPayload {
  const now = Date.now();
  const startMs = Math.max(0, now - Math.max(0, meta.latencyMs));
  const runId = meta.runId && /^[0-9a-f-]{16,}$/i.test(meta.runId) ? meta.runId : crypto.randomUUID();

  return {
    id: runId,
    name: `aipp.${meta.interface.toLowerCase()}.${meta.action}`,
    run_type: "chain",
    session_name: projectName || "aipp-ai",
    start_time: new Date(startMs).toISOString(),
    end_time: new Date(now).toISOString(),
    inputs: {
      interface: meta.interface,
      action: meta.action,
      provider: meta.provider,
      model: meta.model,
      promptTokens: Math.max(0, Math.round(meta.promptTokens)),
      retrievedSourceIds: (meta.retrievedSources ?? []).map((s) => ({
        entityType: String(s.entityType),
        entityId: String(s.entityId),
        canonicalUrl: String(s.canonicalUrl)
      }))
    },
    outputs: {
      status: meta.status,
      responseTokens: Math.max(0, Math.round(meta.responseTokens)),
      latencyMs: Math.max(0, Math.round(meta.latencyMs)),
      retrievalDurationMs:
        typeof meta.retrievalDurationMs === "number" ? Math.max(0, Math.round(meta.retrievalDurationMs)) : null,
      estimatedCostUsd: Number((meta.estimatedCostUsd ?? 0).toFixed(6)),
      citationValidation: meta.citationValidation
        ? {
            validatedCount: meta.citationValidation.validatedCount,
            validUrls: meta.citationValidation.validUrls.slice(0, 10),
            hallucinatedStripped: Boolean(meta.citationValidation.hallucinatedStripped)
          }
        : null,
      evaluationOutcome: redactTraceString(meta.evaluationOutcome)
    },
    error: redactTraceString(meta.errorMessage),
    extra: {
      metadata: {
        redacted: true,
        transcriptStored: false,
        errorCode: redactTraceString(meta.errorCode)
      }
    }
  };
}

export async function emitLangSmithTrace(
  meta: LangSmithTraceMetadata,
  options?: {
    fetchImpl?: typeof fetch;
    endpointUrl?: string;
  }
): Promise<{
  emitted: boolean;
  reason?: "TRACING_DISABLED" | "MISSING_API_KEY" | "UPSTREAM_HTTP_ERROR" | "NETWORK_ERROR";
  payload?: RedactedLangSmithRunPayload;
  keyMask?: string;
}> {
  const cfg = getAiConfig();
  if (!cfg.LANGSMITH_TRACING) {
    return { emitted: false, reason: "TRACING_DISABLED" };
  }

  const apiKey = cfg.LANGSMITH_API_KEY.trim();
  if (!apiKey) {
    return { emitted: false, reason: "MISSING_API_KEY" };
  }

  const payload = buildRedactedLangSmithRunPayload(meta, cfg.LANGSMITH_PROJECT);
  const fetchFn = options?.fetchImpl ?? fetch;
  const endpoint = options?.endpointUrl ?? "https://api.smith.langchain.com/runs";

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);

  try {
    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    if (!res.ok) {
      return {
        emitted: false,
        reason: "UPSTREAM_HTTP_ERROR",
        payload,
        keyMask: maskSecret(apiKey)
      };
    }
    return {
      emitted: true,
      payload,
      keyMask: maskSecret(apiKey)
    };
  } catch {
    return {
      emitted: false,
      reason: "NETWORK_ERROR",
      payload,
      keyMask: maskSecret(apiKey)
    };
  } finally {
    clearTimeout(timeout);
  }
}

