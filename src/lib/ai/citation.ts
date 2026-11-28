import { GroundedSource, ValidatedCitation } from "./types";

export function validateModelCitations(
  rawText: string,
  providedSources: GroundedSource[],
  citedOrderState?: string[]
): {
  cleanText: string;
  validCitations: ValidatedCitation[];
} {
  if (!rawText) {
    return { cleanText: "", validCitations: [] };
  }

  const sourceMap = new Map<string, GroundedSource>();
  const canonicalUrlMap = new Map<string, GroundedSource>();

  for (const src of providedSources) {
    sourceMap.set(src.sourceId.toUpperCase(), src);
    canonicalUrlMap.set(src.canonicalUrl.toLowerCase(), src);
  }

  const orderList = citedOrderState ?? [];
  const validCitations: ValidatedCitation[] = [];

  const registerCitation = (source: GroundedSource): number => {
    const key = source.canonicalUrl.trim().toLowerCase();
    let idx = orderList.indexOf(key);
    if (idx === -1) {
      orderList.push(key);
      idx = orderList.length - 1;
    }
    if (!validCitations.some((c) => c.canonicalUrl.trim().toLowerCase() === key)) {
      validCitations.push({
        sourceId: source.sourceId,
        title: source.title,
        canonicalUrl: source.canonicalUrl
      });
    }
    return idx + 1;
  };

  let sanitized = rawText.replace(/\[([^\]]*SOURCE-[^\]]+)\]/gi, (_match, inner: string) => {
    const tokens = inner.match(/SOURCE-[a-zA-Z0-9_-]+/gi);
    if (!tokens || tokens.length === 0) {
      return "";
    }
    const chips: string[] = [];
    for (const token of tokens) {
      const source = sourceMap.get(token.toUpperCase());
      if (source) {
        const chipNum = registerCitation(source);
        const label = `[${chipNum}]`;
        if (!chips.includes(label)) {
          chips.push(label);
        }
      }
    }
    return chips.join(" ");
  });

  sanitized = sanitized.replace(/\[([^\]]+)\]\(([^)\s]+)\)/gi, (_match, label, url) => {
    const lowerUrl = url.toLowerCase();
    const source = canonicalUrlMap.get(lowerUrl);
    if (source) {
      const chipNum = registerCitation(source);
      return `${label} [${chipNum}]`;
    }
    return label;
  });

  sanitized = sanitized.replace(/(https?:\/\/[^\s\)]+|(?:javascript|data|vbscript):[^\s)\]]+)/gi, (_match, url) => {
    const lowerUrl = url.toLowerCase();
    const source = canonicalUrlMap.get(lowerUrl);
    if (source) {
      const chipNum = registerCitation(source);
      return `[${chipNum}]`;
    }
    return "";
  });

  sanitized = sanitized.replace(/[ \t]{2,}/g, " ").replace(/ +([.,;:])/g, "$1");

  return {
    cleanText: sanitized,
    validCitations
  };
}
