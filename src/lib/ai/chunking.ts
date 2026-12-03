import crypto from "crypto";
import { AiEntityType } from "@prisma/client";
import { ChunkMetadata } from "./types";

export function computeSha256(content: string): string {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

export function stripHtmlTags(html: string): string {
  if (!html) return "";
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
    .replace(/<br\s*[\/]?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/h[1-6]>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function approximateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function chunkText(
  text: string,
  maxTokens: number = 600,
  overlapTokens: number = 60
): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];

  const maxChars = maxTokens * 4;
  const overlapChars = overlapTokens * 4;

  if (cleaned.length <= maxChars) {
    return [cleaned];
  }

  const paragraphs = cleaned.split(/\n\s*\n/).filter((p) => p.trim().length > 0);
  const chunks: string[] = [];
  let currentChunk = "";

  for (const para of paragraphs) {
    const trimmedPara = para.trim();
    if (!trimmedPara) continue;

    if (currentChunk.length + trimmedPara.length + 2 <= maxChars) {
      currentChunk = currentChunk ? `${currentChunk}\n\n${trimmedPara}` : trimmedPara;
    } else {
      if (currentChunk) {
        chunks.push(currentChunk);
        const overlapSlice = currentChunk.slice(Math.max(0, currentChunk.length - overlapChars));
        const lastSpace = overlapSlice.lastIndexOf(" ");
        const overlapText = lastSpace > 0 ? overlapSlice.slice(lastSpace).trim() : overlapSlice.trim();
        currentChunk = overlapText ? `${overlapText}\n\n${trimmedPara}` : trimmedPara;
      } else {
        let remaining = trimmedPara;
        while (remaining.length > maxChars) {
          let splitIdx = remaining.lastIndexOf(" ", maxChars);
          if (splitIdx === -1 || splitIdx < maxChars * 0.5) {
            splitIdx = maxChars;
          }
          chunks.push(remaining.slice(0, splitIdx).trim());
          remaining = remaining.slice(splitIdx).trim();
        }
        currentChunk = remaining;
      }
    }
  }

  if (currentChunk.trim().length > 0) {
    chunks.push(currentChunk.trim());
  }

  return chunks;
}

export function createEntityChunks(params: {
  entityType: AiEntityType;
  entityId: string;
  title: string;
  slug: string;
  canonicalUrl: string;
  rawText: string;
  sectionHeading?: string | null;
  sourcePublishedAt?: Date | null;
  maxTokens?: number;
}): ChunkMetadata[] {
  const cleanedText = stripHtmlTags(params.rawText);
  if (!cleanedText) return [];

  const overallChecksum = computeSha256(cleanedText);
  const textSlices = chunkText(cleanedText, params.maxTokens ?? 600);

  return textSlices.map((slice, index) => {
    const contextualChunk = params.sectionHeading
      ? `[${params.title} - ${params.sectionHeading}]\n${slice}`
      : `[${params.title}]\n${slice}`;

    return {
      entityType: params.entityType,
      entityId: params.entityId,
      chunkIndex: index,
      title: params.title,
      slug: params.slug,
      canonicalUrl: params.canonicalUrl,
      sectionHeading: params.sectionHeading ?? null,
      textContent: contextualChunk,
      tokenCount: approximateTokenCount(contextualChunk),
      checksumSha256: overallChecksum,
      sourcePublishedAt: params.sourcePublishedAt ?? null
    };
  });
}

