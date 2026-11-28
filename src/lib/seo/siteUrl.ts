export const OFFICIAL_CANONICAL_DOMAIN = "https://aipp.org.pk";

export function validateSiteUrlConfiguration(
  rawUrl?: string,
  env: string = process.env.NODE_ENV || "development"
): { valid: boolean; error?: string } {
  const isProduction = env === "production";
  const trimmed = rawUrl?.trim();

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
  const rawUrl = process.env.SITE_URL?.trim();

  const validation = validateSiteUrlConfiguration(rawUrl, process.env.NODE_ENV);
  if (isProduction && !validation.valid) {
    throw new Error(validation.error);
  }

  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      return parsed.origin;
    } catch {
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
