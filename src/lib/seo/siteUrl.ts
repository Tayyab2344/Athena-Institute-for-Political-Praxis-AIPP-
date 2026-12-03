export const OFFICIAL_CANONICAL_DOMAIN = "https://aipp.org.pk";

/**
 * Returns true strictly when explicit rehearsal-mode environment flags are set.
 * Production deployments (VERCEL_ENV=production or unset rehearsal flags) return false.
 */
export function isRehearsalEnvironment(
  customEnv: Record<string, string | undefined> = process.env
): boolean {
  const appEnv = (customEnv.APP_ENV || customEnv.AIPP_ENV || "").trim().toLowerCase();
  const rehearsalFlag = (customEnv.REHEARSAL_MODE || "").trim().toLowerCase();
  return appEnv === "rehearsal" || rehearsalFlag === "true" || rehearsalFlag === "1";
}

function isProductionCanonicalHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "aipp.org.pk" || h === "www.aipp.org.pk";
}

export function validateSiteUrlConfiguration(
  rawUrl?: string,
  env: string = process.env.NODE_ENV || "development",
  customEnv: Record<string, string | undefined> = process.env
): { valid: boolean; error?: string } {
  const isRehearsal = isRehearsalEnvironment(customEnv);
  const isProduction = env === "production";
  const trimmed = rawUrl?.trim();

  if (isRehearsal) {
    if (!trimmed) {
      return {
        valid: false,
        error: "REHEARSAL CONFIGURATION ERROR: SITE_URL environment variable is required in rehearsal mode (for example http://localhost:3000 or an isolated preview HTTPS URL)."
      };
    }

    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return {
        valid: false,
        error: `REHEARSAL CONFIGURATION ERROR: SITE_URL "${trimmed}" is not a valid absolute URL.`
      };
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return {
        valid: false,
        error: `REHEARSAL CONFIGURATION ERROR: SITE_URL must use http:// or https:// protocol. Received: ${parsed.protocol}`
      };
    }

    if (isProductionCanonicalHost(parsed.hostname)) {
      return {
        valid: false,
        error: `REHEARSAL CONFIGURATION ERROR: Rehearsal SITE_URL cannot target production canonical domain (${parsed.hostname}).`
      };
    }

    return { valid: true };
  }

  if (isProduction) {
    if (!trimmed) {
      return {
        valid: false,
        error: "CRITICAL CONFIGURATION ERROR: SITE_URL environment variable is required in production."
      };
    }

    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return {
        valid: false,
        error: `CRITICAL CONFIGURATION ERROR: SITE_URL "${trimmed}" is not a valid absolute URL.`
      };
    }

    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".vercel.app") || host.endsWith(".local")) {
      return {
        valid: false,
        error: `CRITICAL CONFIGURATION ERROR: Production SITE_URL cannot target localhost or preview domains (${host}).`
      };
    }

    if (parsed.protocol !== "https:") {
      return {
        valid: false,
        error: `CRITICAL CONFIGURATION ERROR: Production SITE_URL must use HTTPS protocol. Received: ${parsed.protocol}`
      };
    }

    return { valid: true };
  }

  if (trimmed) {
    try {
      new URL(trimmed);
      return { valid: true };
    } catch {
      return { valid: false, error: "Invalid URL string provided" };
    }
  }

  return { valid: true };
}

export function getSiteUrl(): string {
  const isProduction = process.env.NODE_ENV === "production";
  const isRehearsal = isRehearsalEnvironment(process.env);
  const rawUrl = process.env.SITE_URL?.trim();

  const validation = validateSiteUrlConfiguration(rawUrl, process.env.NODE_ENV, process.env);
  if ((isProduction || isRehearsal) && !validation.valid) {
    throw new Error(validation.error);
  }

  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      return parsed.origin;
    } catch {
      if (isRehearsal) {
        throw new Error("REHEARSAL CONFIGURATION ERROR: SITE_URL is malformed.");
      }
      return "http://localhost:3000";
    }
  }

  return "http://localhost:3000";
}

export function getCanonicalUrl(path: string = ""): string {
  const baseUrl = getSiteUrl();
  let trimmed = path.trim();

  if (!trimmed) {
    return `${baseUrl}/`;
  }

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const parsed = new URL(trimmed);
      trimmed = parsed.pathname;
    } catch {
      trimmed = "/";
    }
  }

  if (trimmed.includes("#")) {
    trimmed = trimmed.split("#")[0];
  }
  if (trimmed.includes("?")) {
    trimmed = trimmed.split("?")[0];
  }

  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  const cleanPath = normalizedPath.replace(/\/+/g, "/");

  if (cleanPath === "/") {
    return `${baseUrl}/`;
  }

  return `${baseUrl}${cleanPath.replace(/\/+$/, "")}`;
}

export function getAbsoluteUrl(path: string): string {
  return getCanonicalUrl(path);
}

export function isSameDomainUrl(urlStr: string): boolean {
  if (!urlStr || typeof urlStr !== "string") {
    return false;
  }

  try {
    const targetUrl = new URL(urlStr);
    const configuredUrl = new URL(getSiteUrl());
    const officialUrl = new URL(OFFICIAL_CANONICAL_DOMAIN);

    return (
      (targetUrl.hostname === configuredUrl.hostname || targetUrl.hostname === officialUrl.hostname) &&
      (targetUrl.protocol === "https:" || targetUrl.protocol === configuredUrl.protocol)
    );
  } catch {
    return false;
  }
}
