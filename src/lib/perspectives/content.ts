interface ProseMirrorMark {
  type: string;
  attrs?: Record<string, unknown>;
}

interface ProseMirrorNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: ProseMirrorNode[];
  marks?: ProseMirrorMark[];
  text?: string;
}

const ALLOWED_TAGS = new Set([
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "hr",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "s",
  "strike",
  "u",
  "a"
]);

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeAttributeValue(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function isSafeUrl(url: string): boolean {
  if (!url || typeof url !== "string") return false;
  const cleaned = url
    .replace(/[\u0000-\u0020\u007f\u200b-\u200d\ufeff]/g, "")
    .trim();
  if (!cleaned) return false;
  const lower = cleaned.toLowerCase();

  if (lower.startsWith("#")) {
    return true;
  }

  if (lower.startsWith("/")) {
    return !lower.startsWith("//") && !lower.startsWith("/\\");
  }

  return (
    lower.startsWith("https://") ||
    lower.startsWith("http://") ||
    lower.startsWith("mailto:") ||
    lower.startsWith("tel:")
  );
}

function renderMarks(text: string, marks?: ProseMirrorMark[]): string {
  if (!marks || marks.length === 0) {
    return text;
  }
  let rendered = text;
  for (const mark of marks) {
    switch (mark.type) {
      case "bold":
      case "strong":
        rendered = `<strong>${rendered}</strong>`;
        break;
      case "italic":
      case "em":
        rendered = `<em>${rendered}</em>`;
        break;
      case "strike":
        rendered = `<s>${rendered}</s>`;
        break;
      case "code":
        rendered = `<code>${rendered}</code>`;
        break;
      case "underline":
        rendered = `<u>${rendered}</u>`;
        break;
      case "link": {
        const href = String(mark.attrs?.href || "").trim();
        if (isSafeUrl(href)) {
          const safeHref = escapeAttributeValue(href);
          rendered = `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${rendered}</a>`;
        }
        break;
      }
    }
  }
  return rendered;
}

function renderNode(node: ProseMirrorNode): string {
  if (node.type === "text") {
    const raw = escapeHtml(node.text || "");
    return renderMarks(raw, node.marks);
  }

  const innerHtml = Array.isArray(node.content)
    ? node.content.map(renderNode).join("")
    : "";

  switch (node.type) {
    case "doc":
      return innerHtml;
    case "paragraph":
      return `<p>${innerHtml}</p>`;
    case "heading": {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level || 2)));
      return `<h${level}>${innerHtml}</h${level}>`;
    }
    case "bulletList":
      return `<ul>${innerHtml}</ul>`;
    case "orderedList":
      return `<ol>${innerHtml}</ol>`;
    case "listItem":
      return `<li>${innerHtml}</li>`;
    case "blockquote":
      return `<blockquote>${innerHtml}</blockquote>`;
    case "codeBlock": {
      const rawLang = typeof node.attrs?.language === "string" ? node.attrs.language.replace(/[^a-zA-Z0-9_-]/g, "") : "";
      const lang = rawLang ? escapeAttributeValue(rawLang) : "";
      const classAttr = lang ? ` class="language-${lang}"` : "";
      return `<pre><code${classAttr}>${innerHtml}</code></pre>`;
    }
    case "horizontalRule":
      return `<hr />`;
    case "hardBreak":
      return `<br />`;
    default:
      return innerHtml;
  }
}

export function renderProseMirrorToHtml(doc: unknown): string {
  if (!doc || typeof doc !== "object") {
    return "";
  }
  return renderNode(doc as ProseMirrorNode);
}

export function extractTextFromProseMirror(doc: unknown): string {
  if (!doc || typeof doc !== "object") {
    return "";
  }
  const pieces: string[] = [];
  function traverse(node: ProseMirrorNode) {
    if (node.type === "text" && node.text) {
      pieces.push(node.text);
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        traverse(child);
      }
    }
  }
  traverse(doc as ProseMirrorNode);
  return pieces.join(" ");
}

export function calculateReadingTime(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

export function sanitizeHtmlContent(html: string): string {
  if (!html || typeof html !== "string") {
    return "";
  }

  let sanitized = html;
  let previous = "";
  let passes = 0;
  do {
    previous = sanitized;
    sanitized = sanitized
      .replace(/<script\b[\s\S]*?(?:<\/script\s*>|$)/gi, "")
      .replace(/<style\b[\s\S]*?(?:<\/style\s*>|$)/gi, "")
      .replace(/<!--[\s\S]*?-->/g, "");
    passes++;
  } while (sanitized !== previous && passes < 5);

  sanitized = sanitized.replace(/<\/?([a-zA-Z0-9]+)([^>]*)>/g, (match, rawTagName: string, rawAttrs: string) => {
    const tagName = rawTagName.toLowerCase();
    const isClosing = match.startsWith("</");

    if (!ALLOWED_TAGS.has(tagName)) {
      return "";
    }

    if (isClosing) {
      return `</${tagName}>`;
    }

    if (tagName === "hr" || tagName === "br") {
      return `<${tagName} />`;
    }

    const safeAttrs: string[] = [];

    const attrRegex = /([a-zA-Z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    let attrMatch;

    while ((attrMatch = attrRegex.exec(rawAttrs)) !== null) {
      const attrName = attrMatch[1].toLowerCase();
      const attrVal = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? "";

      if (attrName.startsWith("on")) {
        continue;
      }

      if (tagName === "a" && attrName === "href") {
        if (isSafeUrl(attrVal)) {
          safeAttrs.push(`href="${escapeAttributeValue(attrVal)}"`);
        }
      } else if (tagName === "a" && attrName === "target") {
        safeAttrs.push(`target="_blank"`);
      } else if (tagName === "code" && attrName === "class") {
        if (/^language-[a-zA-Z0-9_-]+$/.test(attrVal)) {
          safeAttrs.push(`class="${escapeAttributeValue(attrVal)}"`);
        }
      } else if (tagName.startsWith("h") && attrName === "id") {
        if (/^[a-zA-Z0-9_-]+$/.test(attrVal)) {
          safeAttrs.push(`id="${escapeAttributeValue(attrVal)}"`);
        }
      }
    }

    if (tagName === "a") {
      safeAttrs.push(`rel="noopener noreferrer"`);
    }

    const attrsString = safeAttrs.length > 0 ? " " + safeAttrs.join(" ") : "";
    return `<${tagName}${attrsString}>`;
  });

  return sanitized;
}

