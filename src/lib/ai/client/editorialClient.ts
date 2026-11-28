export type EditorialToneOption =
  | "INSTITUTIONAL_FORMAL"
  | "POLICY_ANALYTICAL"
  | "DIPLOMATIC_RESTRAINED"
  | "ACADEMIC_ACCESSIBLE";

export interface EditorialConflictItem {
  key: string;
  label: string;
  baseValue: string;
  currentValue: string;
}

export interface EditorialConflictCheckResult {
  hasConflicts: boolean;
  conflicts: EditorialConflictItem[];
}

export function normalizeComparableValue(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).join(",");
  return JSON.stringify(val);
}

export function detectEditorialFieldConflicts(params: {
  baseSnapshot: Record<string, string>;
  currentSnapshot: Record<string, string>;
  selectedKeys: string[];
  labels: Record<string, string>;
}): EditorialConflictCheckResult {
  const conflicts: EditorialConflictItem[] = [];
  for (const key of params.selectedKeys) {
    const baseVal = normalizeComparableValue(params.baseSnapshot[key]);
    const currVal = normalizeComparableValue(params.currentSnapshot[key]);
    if (baseVal !== currVal) {
      conflicts.push({
        key,
        label: params.labels[key] || key,
        baseValue: baseVal,
        currentValue: currVal
      });
    }
  }
  return {
    hasConflicts: conflicts.length > 0,
    conflicts
  };
}

export interface EditorialApiError {
  status: number;
  message: string;
  retryAfter?: number;
  code?: string;
}

export async function callEditorialApi<TResponse>(
  endpoint: string,
  payload: unknown
): Promise<TResponse> {
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify(payload),
      cache: "no-store"
    });
  } catch {
    const err: EditorialApiError = {
      status: 0,
      message: "Network error reaching editorial AI service. Verify connectivity and retry."
    };
    throw err;
  }

  let jsonBody: Record<string, unknown> = {};
  try {
    jsonBody = (await response.json()) as Record<string, unknown>;
  } catch {
    jsonBody = {};
  }

  if (!response.ok) {
    const apiErr: EditorialApiError = {
      status: response.status,
      retryAfter: typeof jsonBody.retryAfter === "number" ? jsonBody.retryAfter : undefined,
      code: typeof jsonBody.code === "string" ? jsonBody.code : undefined,
      message:
        typeof jsonBody.error === "string" && jsonBody.error.trim().length > 0
          ? jsonBody.error
          : `Editorial AI request failed with status ${response.status}.`
    };
    throw apiErr;
  }

  return jsonBody as TResponse;
}

export interface DraftPerspectiveApiResponse {
  requestId: string;
  model: string;
  latencyMs: number;
  draftOnly: true;
  autoPublished: false;
  advisoryNote: string;
  draft: {
    title: string;
    slugSuggestion: string;
    type: string;
    excerpt: string;
    contentJson: Record<string, unknown>;
    contentHtml: string;
    readingTimeMinutes: number;
    suggestedTags: string[];
    missingEvidence: string[];
  };
}

export interface RewritePerspectiveApiResponse {
  requestId: string;
  model: string;
  latencyMs: number;
  draftOnly: true;
  autoPublished: false;
  advisoryNote: string;
  revision: {
    mode: string;
    revisedTitle?: string;
    contentJson: Record<string, unknown>;
    contentHtml: string;
    plainText: string;
    readingTimeMinutes: number;
    editorialChanges: string[];
    missingEvidence: string[];
  };
}

export interface SeoGenerateApiResponse {
  requestId: string;
  model: string;
  latencyMs: number;
  draftOnly: true;
  autoPublished: false;
  advisoryNote: string;
  seo: {
    entityType: string;
    seoTitle: string;
    seoDescription: string;
    slugSuggestion: string;
    keywords: string[];
    rationale: string[];
  };
}

export interface SocialGenerateApiResponse {
  requestId: string;
  model: string;
  latencyMs: number;
  draftOnly: true;
  autoPublished: false;
  advisoryNote: string;
  social: {
    canonicalUrlUsed: string | null;
    captions: Array<{
      platform: "LINKEDIN" | "X" | "NEWSLETTER_TEASER";
      caption: string;
      hashtags: string[];
      characterCount: number;
    }>;
    notes: string[];
  };
}

export interface ProgramEventAssistApiResponse {
  requestId: string;
  model: string;
  latencyMs: number;
  draftOnly: true;
  autoPublished: false;
  advisoryNote: string;
  suggestion: {
    entityType: "PROGRAM" | "PROGRAM_EVENT";
    mode: "DRAFT" | "IMPROVE";
    suggestedTitle: string;
    slugSuggestion: string;
    shortSummary: string;
    descriptionJson: Record<string, unknown>;
    descriptionHtml: string;
    descriptionPlainText: string;
    missingDetails: string[];
  };
}

export interface ResearchSummaryApiResponse {
  requestId: string;
  model: string;
  latencyMs: number;
  draftOnly: true;
  autoPublished: false;
  advisoryNote: string;
  researchSummary: {
    executiveSummary: string;
    keyFindings: string[];
    insufficientEvidence: boolean;
    missingInformation: string[];
    sources: Array<{ sourceId: string; title: string; canonicalUrl: string }>;
    excludedSourceRefs: Array<{ entityType: string; entityId: string; reason: string }>;
  };
}

export const TONE_LABELS: Record<EditorialToneOption, string> = {
  INSTITUTIONAL_FORMAL: "Institutional Formal",
  POLICY_ANALYTICAL: "Policy Analytical",
  DIPLOMATIC_RESTRAINED: "Diplomatic Restrained",
  ACADEMIC_ACCESSIBLE: "Academic Accessible"
};

function stripTagsClean(fragment: string): string {
  return fragment
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function htmlToSimpleProseMirrorDoc(rawHtml: string): Record<string, unknown> {
  const cleaned = rawHtml
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "");

  const blockRegex = /<(h2|h3|h4|p|li|blockquote)[^>]*>([\s\S]*?)<\/\1>/gi;
  const nodes: Array<Record<string, unknown>> = [];
  let pendingListItems: Array<Record<string, unknown>> = [];

  const flushList = () => {
    if (pendingListItems.length > 0) {
      nodes.push({ type: "bulletList", content: pendingListItems });
      pendingListItems = [];
    }
  };

  let match: RegExpExecArray | null = blockRegex.exec(cleaned);
  while (match !== null) {
    const tag = match[1].toLowerCase();
    const text = stripTagsClean(match[2]);
    if (text) {
      if (tag === "li") {
        pendingListItems.push({
          type: "listItem",
          content: [{ type: "paragraph", content: [{ type: "text", text }] }]
        });
      } else {
        flushList();
        if (tag === "h2" || tag === "h3" || tag === "h4") {
          nodes.push({
            type: "heading",
            attrs: { level: Number(tag.slice(1)) },
            content: [{ type: "text", text }]
          });
        } else if (tag === "blockquote") {
          nodes.push({
            type: "blockquote",
            content: [{ type: "paragraph", content: [{ type: "text", text }] }]
          });
        } else {
          nodes.push({
            type: "paragraph",
            content: [{ type: "text", text }]
          });
        }
      }
    }
    match = blockRegex.exec(cleaned);
  }
  flushList();

  if (nodes.length === 0) {
    const fallbackLines = stripTagsClean(cleaned)
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (const line of fallbackLines) {
      nodes.push({
        type: "paragraph",
        content: [{ type: "text", text: line }]
      });
    }
  }

  return {
    type: "doc",
    content: nodes.length > 0 ? nodes : [{ type: "paragraph" }]
  };
}
