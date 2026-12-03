export type AssistantRole = "user" | "assistant";

export interface AssistantCitation {
  sourceId: string;
  title: string;
  canonicalUrl: string;
}

export interface AssistantMessage {
  id: string;
  role: AssistantRole;
  content: string;
  citations?: AssistantCitation[];
  requestId?: string;
  stopped?: boolean;
}

export interface SuggestedPrompt {
  id: string;
  label: string;
  question: string;
}

export const SUGGESTED_QUESTIONS: SuggestedPrompt[] = [
  {
    id: "about-methodology",
    label: "Methodology & Mandate",
    question: "What are AIPP's core methodology pillars and institutional mission?"
  },
  {
    id: "exec-leadership",
    label: "Executive Fellowship",
    question: "What does the Executive Leadership in Global Governance program cover?"
  },
  {
    id: "crisis-simulation",
    label: "Crisis Simulation 2026",
    question: "What is AIPP's perspective on Multilateral Crisis Simulation and Diplomatic Statecraft in 2026?"
  },
  {
    id: "roundtable-corridors",
    label: "Regional Corridors Event",
    question: "What is covered in the Ambassadorial Roundtable on Regional Economic Corridors?"
  }
];

export type AssistantErrorKind =
  | "VALIDATION"
  | "OFFLINE"
  | "RATE_LIMITED"
  | "SERVICE_UNAVAILABLE"
  | "TIMEOUT"
  | "STREAM_INTERRUPTED"
  | "SERVER_ERROR";

export interface AssistantRequestError {
  kind: AssistantErrorKind;
  message: string;
  retryAfterSeconds?: number;
  statusCode?: number;
  requestId?: string;
  retryable: boolean;
}

export const MAX_CONVERSATION_PAYLOAD_MESSAGES = 6;
export const MAX_MESSAGE_CHARACTERS = 1000;

export function buildAssistantRequestPayload(
  messages: Array<{ role: AssistantRole; content: string }>
): Array<{ role: AssistantRole; content: string }> {
  const cleaned: Array<{ role: AssistantRole; content: string }> = [];

  for (const msg of messages) {
    const trimmed = msg.content.trim();
    if (!trimmed) continue;
    cleaned.push({
      role: msg.role,
      content: trimmed.slice(0, MAX_MESSAGE_CHARACTERS)
    });
  }

  let sliced = cleaned.slice(-MAX_CONVERSATION_PAYLOAD_MESSAGES);
  while (sliced.length > 0 && sliced[sliced.length - 1]?.role !== "user") {
    sliced = sliced.slice(0, -1);
  }

  if (sliced.length === 0) {
    throw new Error("Please enter a question before sending.");
  }

  return sliced;
}

export function isSafeCitationUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl, "https://aipp.org.pk");
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function formatCitationPath(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl, "https://aipp.org.pk");
    return `${parsed.host}${parsed.pathname === "/" ? "" : parsed.pathname}`;
  } catch {
    return rawUrl;
  }
}

export interface ParsedSseFrame {
  event: string;
  data: string;
}

export function extractSseFrames(buffer: string): {
  frames: ParsedSseFrame[];
  remainder: string;
} {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");
  const remainder = blocks.pop() ?? "";
  const frames: ParsedSseFrame[] = [];

  for (const block of blocks) {
    if (!block.trim()) continue;
    let event = "message";
    const dataLines: string[] = [];

    for (const line of block.split("\n")) {
      if (line.startsWith(":")) continue;
      if (line.startsWith("event:")) {
        event = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length > 0) {
      frames.push({ event, data: dataLines.join("\n") });
    }
  }

  return { frames, remainder };
}

export function mergeCitations(
  existing: AssistantCitation[],
  incoming: AssistantCitation
): AssistantCitation[] {
  if (!incoming || !incoming.canonicalUrl || !isSafeCitationUrl(incoming.canonicalUrl)) {
    return existing;
  }

  const normalizedUrl = incoming.canonicalUrl.trim().toLowerCase();
  const normalizedId = (incoming.sourceId || "").trim().toUpperCase();

  const alreadyExists = existing.some(
    (item) =>
      item.canonicalUrl.trim().toLowerCase() === normalizedUrl ||
      (normalizedId.length > 0 && item.sourceId.trim().toUpperCase() === normalizedId)
  );

  if (alreadyExists) {
    return existing;
  }

  return [
    ...existing,
    {
      sourceId: incoming.sourceId || `SOURCE-${existing.length + 1}`,
      title: incoming.title || formatCitationPath(incoming.canonicalUrl),
      canonicalUrl: incoming.canonicalUrl.trim()
    }
  ];
}

export interface TextSegment {
  type: "text" | "bold" | "citation";
  value: string;
  citationIndex?: number;
}

export function splitResponseSegments(text: string): TextSegment[] {
  if (!text) return [];
  const segments: TextSegment[] = [];
  const pattern = /(\[(\d+)\])|(\*\*([^*]+)\*\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = pattern.exec(text);

  while (match !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: "text", value: text.slice(lastIndex, match.index) });
    }
    if (match[1] && match[2]) {
      const num = Number.parseInt(match[2], 10);
      if (Number.isFinite(num) && num >= 1) {
        segments.push({ type: "citation", value: match[1], citationIndex: num });
      } else {
        segments.push({ type: "text", value: match[1] });
      }
    } else if (match[3] && match[4]) {
      segments.push({ type: "bold", value: match[4] });
    }
    lastIndex = pattern.lastIndex;
    match = pattern.exec(text);
  }

  if (lastIndex < text.length) {
    segments.push({ type: "text", value: text.slice(lastIndex) });
  }

  return segments;
}

export interface StreamAssistantCallbacks {
  onToken: (accumulatedText: string) => void;
  onCitations: (citations: AssistantCitation[]) => void;
  onDone: (finalText: string, citations: AssistantCitation[], requestId?: string) => void;
}

export function classifyHttpFailure(
  status: number,
  body: { error?: string; retryAfter?: number; requestId?: string },
  retryAfterHeader?: string | null
): AssistantRequestError {
  const headerSeconds = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : NaN;
  const retryAfterSeconds =
    typeof body.retryAfter === "number" && body.retryAfter > 0
      ? body.retryAfter
      : Number.isFinite(headerSeconds) && headerSeconds > 0
        ? headerSeconds
        : undefined;

  if (status === 429) {
    return {
      kind: "RATE_LIMITED",
      statusCode: 429,
      retryAfterSeconds,
      requestId: body.requestId,
      retryable: true,
      message: retryAfterSeconds
        ? `Too many requests right now. Please wait about ${retryAfterSeconds} seconds before trying again.`
        : body.error || "Rate limit reached. Please wait briefly before sending another question."
    };
  }

  if (status === 503) {
    return {
      kind: "SERVICE_UNAVAILABLE",
      statusCode: 503,
      requestId: body.requestId,
      retryable: true,
      message: body.error || "The assistant service is temporarily unavailable. Please try again shortly."
    };
  }

  if (status === 504) {
    return {
      kind: "TIMEOUT",
      statusCode: 504,
      requestId: body.requestId,
      retryable: true,
      message: body.error || "The response timed out before completing. You may retry your question."
    };
  }

  if (status >= 400 && status < 500) {
    return {
      kind: "VALIDATION",
      statusCode: status,
      requestId: body.requestId,
      retryable: false,
      message: body.error || "Unable to process that request. Please adjust your message and try again."
    };
  }

  return {
    kind: "SERVER_ERROR",
    statusCode: status,
    requestId: body.requestId,
    retryable: true,
    message: body.error || "An unexpected server error occurred. Please retry."
  };
}

export async function streamAssistantChat(
  messages: Array<{ role: AssistantRole; content: string }>,
  callbacks: StreamAssistantCallbacks,
  options?: {
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
    isOnline?: () => boolean;
  }
): Promise<{ aborted: boolean }> {
  const payloadMessages = buildAssistantRequestPayload(messages);
  const fetchFn = options?.fetchImpl ?? fetch;
  const onlineCheck = options?.isOnline ?? (() => (typeof navigator !== "undefined" ? navigator.onLine : true));

  if (!onlineCheck()) {
    const offlineError: AssistantRequestError = {
      kind: "OFFLINE",
      retryable: true,
      message: "You appear to be offline. Reconnect to the internet and retry."
    };
    throw offlineError;
  }

  let response: Response;
  try {
    response = await fetchFn("/api/ai/assistant/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream"
      },
      body: JSON.stringify({ messages: payloadMessages }),
      cache: "no-store",
      signal: options?.signal
    });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { aborted: true };
    }
    if (err instanceof Error && err.name === "AbortError") {
      return { aborted: true };
    }
    const networkErr: AssistantRequestError = {
      kind: onlineCheck() ? "STREAM_INTERRUPTED" : "OFFLINE",
      retryable: true,
      message: onlineCheck()
        ? "Network connection was interrupted before reaching AIPP servers. Please retry."
        : "You appear to be offline. Reconnect to the internet and retry."
    };
    throw networkErr;
  }

  if (!response.ok) {
    let errorBody: { error?: string; retryAfter?: number; requestId?: string } = {};
    try {
      errorBody = await response.json();
    } catch {
      errorBody = {};
    }
    throw classifyHttpFailure(response.status, errorBody, response.headers.get("Retry-After"));
  }

  if (!response.body) {
    const emptyBodyErr: AssistantRequestError = {
      kind: "STREAM_INTERRUPTED",
      retryable: true,
      message: "Response stream unavailable. Please retry."
    };
    throw emptyBodyErr;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let sseBuffer = "";
  let accumulatedText = "";
  let citations: AssistantCitation[] = [];
  let completed = false;
  let finalRequestId: string | undefined;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      sseBuffer += decoder.decode(value, { stream: true });
      const { frames, remainder } = extractSseFrames(sseBuffer);
      sseBuffer = remainder;

      for (const frame of frames) {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(frame.data) as Record<string, unknown>;
        } catch {
          continue;
        }

        if (frame.event === "token" && typeof parsed.text === "string" && parsed.text.length > 0) {
          accumulatedText += parsed.text;
          callbacks.onToken(accumulatedText);
        } else if (frame.event === "citation" && typeof parsed.canonicalUrl === "string") {
          citations = mergeCitations(citations, {
            sourceId: typeof parsed.sourceId === "string" ? parsed.sourceId : "",
            title: typeof parsed.title === "string" ? parsed.title : "",
            canonicalUrl: parsed.canonicalUrl
          });
          callbacks.onCitations(citations);
        } else if (frame.event === "done") {
          completed = true;
          if (typeof parsed.requestId === "string") {
            finalRequestId = parsed.requestId;
          }
          if (Array.isArray(parsed.sources)) {
            let reconciledCitations: AssistantCitation[] = [];
            for (const src of parsed.sources) {
              if (src && typeof src === "object") {
                const candidate = src as Record<string, unknown>;
                if (typeof candidate.canonicalUrl === "string") {
                  reconciledCitations = mergeCitations(reconciledCitations, {
                    sourceId: typeof candidate.sourceId === "string" ? candidate.sourceId : "",
                    title: typeof candidate.title === "string" ? candidate.title : "",
                    canonicalUrl: candidate.canonicalUrl
                  });
                }
              }
            }
            citations = reconciledCitations.length > 0 ? reconciledCitations : citations;
          }
          const finalText =
            typeof parsed.cleanText === "string" && parsed.cleanText.trim().length > 0
              ? parsed.cleanText
              : accumulatedText;
          accumulatedText = finalText;
          callbacks.onCitations(citations);
          callbacks.onDone(finalText, citations, finalRequestId);
        } else if (frame.event === "error") {
          const serverMessage =
            typeof parsed.error === "string" && parsed.error.trim().length > 0
              ? parsed.error
              : "The assistant stream encountered an error. Please retry.";
          const streamErr: AssistantRequestError = {
            kind: "SERVER_ERROR",
            requestId: typeof parsed.requestId === "string" ? parsed.requestId : undefined,
            retryable: true,
            message: serverMessage
          };
          throw streamErr;
        }
      }
    }
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { aborted: true };
    }
    if (err instanceof Error && err.name === "AbortError") {
      return { aborted: true };
    }
    if (err && typeof err === "object" && "kind" in err) {
      throw err;
    }
    const interruptedErr: AssistantRequestError = {
      kind: "STREAM_INTERRUPTED",
      retryable: true,
      message: "The response stream was interrupted before completion. Please retry."
    };
    throw interruptedErr;
  }

  if (!completed) {
    if (sseBuffer.trim().length > 0) {
      const trailing = extractSseFrames(`${sseBuffer}\n\n`);
      for (const frame of trailing.frames) {
        if (frame.event === "done") {
          try {
            const parsed = JSON.parse(frame.data) as Record<string, unknown>;
            completed = true;
            const finalText =
              typeof parsed.cleanText === "string" && parsed.cleanText.trim().length > 0
                ? parsed.cleanText
                : accumulatedText;
            callbacks.onDone(finalText, citations, typeof parsed.requestId === "string" ? parsed.requestId : undefined);
            return { aborted: false };
          } catch {
            completed = false;
          }
        }
      }
    }

    const incompleteErr: AssistantRequestError = {
      kind: "STREAM_INTERRUPTED",
      retryable: true,
      message: "Connection closed before the response finished. You may retry your question."
    };
    throw incompleteErr;
  }

  return { aborted: false };
}

