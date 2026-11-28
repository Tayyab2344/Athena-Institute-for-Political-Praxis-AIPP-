import {
  calculateReadingTime,
  extractTextFromProseMirror,
  renderProseMirrorToHtml,
  sanitizeHtmlContent
} from "@/lib/perspectives/content";

export interface EditorialSectionBlock {
  heading?: string;
  paragraphs: string[];
  bulletPoints?: string[];
}

interface TipTapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  text?: string;
}

const ALLOWED_TIPTAP_NODES = new Set([
  "doc",
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "hardBreak",
  "horizontalRule",
  "text"
]);

const ALLOWED_TIPTAP_MARKS = new Set([
  "bold",
  "strong",
  "italic",
  "em",
  "underline",
  "strike",
  "code",
  "link"
]);

export function sanitizePlainEditorialText(input: string, maxLength = 4000): string {
  if (!input || typeof input !== "string") {
    return "";
  }
  return input
    .replace(/[\u0000-\u0008\u000B-\u000C\u000E-\u001F\u007F-\u009F]/g, "")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/javascript:/gi, "")
    .replace(/data:text\/html/gi, "")
    .replace(/vbscript:/gi, "")
    .trim()
    .slice(0, maxLength);
}

export function sanitizeEditorialUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== "string") {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("javascript:") || lower.startsWith("data:") || lower.startsWith("vbscript:")) {
    return null;
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeEditorialHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== "string") {
    return "";
  }
  const strippedHandlers = rawHtml.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  return sanitizeHtmlContent(strippedHandlers);
}

export function sanitizeProseMirrorDoc(doc: unknown): Record<string, unknown> {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return { type: "doc", content: [{ type: "paragraph" }] };
  }

  const sanitizeNode = (node: unknown): TipTapNode | null => {
    if (!node || typeof node !== "object" || Array.isArray(node)) {
      return null;
    }
    const candidate = node as TipTapNode;
    if (typeof candidate.type !== "string" || !ALLOWED_TIPTAP_NODES.has(candidate.type)) {
      return null;
    }

    if (candidate.type === "text") {
      const cleanText = sanitizePlainEditorialText(candidate.text || "", 8000);
      if (!cleanText) return null;
      const cleanMarks: Array<{ type: string; attrs?: Record<string, unknown> }> = [];
      if (Array.isArray(candidate.marks)) {
        for (const m of candidate.marks) {
          if (!m || typeof m.type !== "string" || !ALLOWED_TIPTAP_MARKS.has(m.type)) {
            continue;
          }
          if (m.type === "link") {
            const safeHref = sanitizeEditorialUrl(typeof m.attrs?.href === "string" ? m.attrs.href : "");
            if (safeHref) {
              cleanMarks.push({ type: "link", attrs: { href: safeHref } });
            }
          } else {
            cleanMarks.push({ type: m.type });
          }
        }
      }
      return cleanMarks.length > 0
        ? { type: "text", text: cleanText, marks: cleanMarks }
        : { type: "text", text: cleanText };
    }

    const sanitizedChildren: TipTapNode[] = Array.isArray(candidate.content)
      ? candidate.content.map(sanitizeNode).filter((n): n is TipTapNode => n !== null)
      : [];

    if (candidate.type === "heading") {
      const rawLevel = Number(candidate.attrs?.level || 2);
      const level = Number.isFinite(rawLevel) ? Math.min(4, Math.max(2, Math.round(rawLevel))) : 2;
      return {
        type: "heading",
        attrs: { level },
        content: sanitizedChildren
      };
    }

    return {
      type: candidate.type,
      ...(sanitizedChildren.length > 0 ? { content: sanitizedChildren } : {})
    };
  };

  const rawDoc = doc as TipTapNode;
  const content = Array.isArray(rawDoc.content)
    ? rawDoc.content.map(sanitizeNode).filter((n): n is TipTapNode => n !== null)
    : [];

  return {
    type: "doc",
    content: content.length > 0 ? content : [{ type: "paragraph" }]
  };
}

export function buildTipTapFromSections(sections: EditorialSectionBlock[]): {
  contentJson: Record<string, unknown>;
  contentHtml: string;
  plainText: string;
  readingTimeMinutes: number;
} {
  const nodes: TipTapNode[] = [];

  for (const section of sections) {
    const cleanHeading = section.heading ? sanitizePlainEditorialText(section.heading, 180) : "";
    if (cleanHeading) {
      nodes.push({
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: cleanHeading }]
      });
    }

    for (const para of section.paragraphs) {
      const cleanPara = sanitizePlainEditorialText(para, 3000);
      if (cleanPara) {
        nodes.push({
          type: "paragraph",
          content: [{ type: "text", text: cleanPara }]
        });
      }
    }

    if (section.bulletPoints && section.bulletPoints.length > 0) {
      const listItems: TipTapNode[] = [];
      for (const bullet of section.bulletPoints) {
        const cleanBullet = sanitizePlainEditorialText(bullet, 600);
        if (cleanBullet) {
          listItems.push({
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: cleanBullet }]
              }
            ]
          });
        }
      }
      if (listItems.length > 0) {
        nodes.push({
          type: "bulletList",
          content: listItems
        });
      }
    }
  }

  const sanitizedDoc = sanitizeProseMirrorDoc({
    type: "doc",
    content: nodes
  });
  const renderedHtml = sanitizeEditorialHtml(renderProseMirrorToHtml(sanitizedDoc));
  const plainText = extractTextFromProseMirror(sanitizedDoc).trim();
  const readingTimeMinutes = calculateReadingTime(plainText);

  return {
    contentJson: sanitizedDoc,
    contentHtml: renderedHtml,
    plainText,
    readingTimeMinutes
  };
}

export function extractEditablePlainText(input: {
  text?: string;
  contentHtml?: string;
  contentJson?: Record<string, unknown>;
}): string {
  if (input.contentJson) {
    const cleanJson = sanitizeProseMirrorDoc(input.contentJson);
    const extracted = extractTextFromProseMirror(cleanJson).trim();
    if (extracted.length > 0) {
      return extracted;
    }
  }
  if (input.text && input.text.trim().length > 0) {
    return sanitizePlainEditorialText(input.text, 12000);
  }
  if (input.contentHtml && input.contentHtml.trim().length > 0) {
    return sanitizePlainEditorialText(input.contentHtml, 12000);
  }
  return "";
}

export function normalizeSlugSuggestion(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 90);
}

