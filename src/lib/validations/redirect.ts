import { z } from "zod";
import { OFFICIAL_CANONICAL_DOMAIN, isSameDomainUrl } from "@/lib/seo/siteUrl";

const PROTECTED_PREFIXES = ["/admin", "/api", "/_next", "/favicon.ico"];

export function normalizeRedirectPath(rawPath: string): string {
  let cleaned = rawPath.trim();
  if (cleaned.includes("#")) {
    cleaned = cleaned.split("#")[0];
  }
  if (cleaned.includes("?")) {
    cleaned = cleaned.split("?")[0];
  }
  if (!cleaned.startsWith("/")) {
    cleaned = `/${cleaned}`;
  }
  cleaned = cleaned.toLowerCase();
  cleaned = cleaned.replace(/\/+/g, "/");
  if (cleaned.length > 1 && cleaned.endsWith("/")) {
    cleaned = cleaned.replace(/\/+$/, "");
  }
  return cleaned;
}

export function normalizeDestinationPath(dest: string): string {
  const trimmed = dest.trim();
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const parsed = new URL(trimmed);
      return normalizeRedirectPath(parsed.pathname);
    } catch {
      return trimmed;
    }
  }
  return normalizeRedirectPath(trimmed);
}

export function validateSourcePath(source: string): { valid: boolean; error?: string; normalized: string } {
  if (!source || typeof source !== "string") {
    return { valid: false, error: "Source path is required", normalized: "" };
  }

  const raw = source.trim();
  if (raw.includes("://") || raw.startsWith("//")) {
    return { valid: false, error: "Source path must be a relative path starting with /", normalized: "" };
  }

  if (raw.includes("?") || raw.includes("#")) {
    return { valid: false, error: "Source path must not contain query strings or anchors", normalized: "" };
  }

  if (raw.includes("\\") || raw.includes("%25") || /[\x00-\x1F\x7F]/.test(raw)) {
    return { valid: false, error: "Source path contains forbidden characters", normalized: "" };
  }

  const normalized = normalizeRedirectPath(raw);

  for (const prefix of PROTECTED_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(`${prefix}/`)) {
      return { valid: false, error: `Redirecting from system path ${prefix} is strictly forbidden`, normalized };
    }
  }

  return { valid: true, normalized };
}

export function validateDestination(dest: string): { valid: boolean; error?: string; destination: string } {
  if (!dest || typeof dest !== "string") {
    return { valid: false, error: "Destination is required", destination: "" };
  }

  const raw = dest.trim();

  if (raw.includes("\\") || raw.includes("%25") || /[\x00-\x1F\x7F]/.test(raw)) {
    return { valid: false, error: "Destination contains forbidden or double-encoded characters", destination: "" };
  }

  const lower = raw.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("//")
  ) {
    return { valid: false, error: "Destination uses an insecure protocol or scheme", destination: "" };
  }

  if (raw.startsWith("http://") || raw.startsWith("https://")) {
    if (!isSameDomainUrl(raw)) {
      return {
        valid: false,
        error: `External destinations are prohibited to prevent open redirect vulnerabilities. Destination must be within ${OFFICIAL_CANONICAL_DOMAIN}`,
        destination: ""
      };
    }
    return { valid: true, destination: raw };
  }

  if (!raw.startsWith("/")) {
    return { valid: false, error: "Relative destinations must begin with a forward slash (/)", destination: "" };
  }

  return { valid: true, destination: raw };
}

export function detectRedirectCycle(
  sourcePath: string,
  destination: string,
  existingRules: { sourcePath: string; destination: string; id?: string; isActive?: boolean }[],
  currentRuleId?: string
): { hasCycle: boolean; error?: string } {
  const normSource = normalizeRedirectPath(sourcePath);
  const normDest = normalizeDestinationPath(destination);

  if (normSource === normDest) {
    return { hasCycle: true, error: "Self-redirect detected: source and destination resolve to the same path" };
  }

  const activeRulesMap = new Map<string, string>();
  for (const rule of existingRules) {
    if (rule.id && currentRuleId && rule.id === currentRuleId) {
      continue;
    }
    if (rule.isActive !== false) {
      activeRulesMap.set(
        normalizeRedirectPath(rule.sourcePath),
        normalizeDestinationPath(rule.destination)
      );
    }
  }

  activeRulesMap.set(normSource, normDest);

  let current = normDest;
  const visited = new Set<string>([normSource]);
  let hops = 0;
  const maxHops = 15;

  while (activeRulesMap.has(current) && hops < maxHops) {
    if (visited.has(current)) {
      return {
        hasCycle: true,
        error: `Redirect cycle detected: ${normSource} leads into a circular redirect loop at ${current}`
      };
    }
    visited.add(current);
    current = activeRulesMap.get(current)!;
    hops++;
  }

  if (hops >= maxHops) {
    return {
      hasCycle: true,
      error: "Redirect chain exceeds maximum permitted hops (possible loop)"
    };
  }

  return { hasCycle: false };
}

export const createRedirectRuleSchema = z.object({
  sourcePath: z
    .string()
    .min(1, "Source path is required")
    .refine((val) => validateSourcePath(val).valid, {
      message: "Invalid source path"
    }),
  destination: z
    .string()
    .min(1, "Destination is required")
    .refine((val) => validateDestination(val).valid, {
      message: "Invalid destination"
    }),
  statusCode: z.coerce
    .number()
    .int()
    .refine((val) => [301, 302, 307, 308].includes(val), {
      message: "Status code must be 301, 302, 307, or 308"
    })
    .default(301),
  isActive: z.boolean().default(true)
});

export const updateRedirectRuleSchema = z.object({
  sourcePath: z
    .string()
    .min(1)
    .refine((val) => validateSourcePath(val).valid, {
      message: "Invalid source path"
    })
    .optional(),
  destination: z
    .string()
    .min(1)
    .refine((val) => validateDestination(val).valid, {
      message: "Invalid destination"
    })
    .optional(),
  statusCode: z.coerce
    .number()
    .int()
    .refine((val) => [301, 302, 307, 308].includes(val), {
      message: "Status code must be 301, 302, 307, or 308"
    })
    .optional(),
  isActive: z.boolean().optional()
});

export type CreateRedirectRuleInput = z.infer<typeof createRedirectRuleSchema>;
export type UpdateRedirectRuleInput = z.infer<typeof updateRedirectRuleSchema>;

