const EMAIL_VERIFY_PATH = "/admin/verify-email-change";
const FRAGMENT_TOKEN_REGEX = /^#token=([0-9a-fA-F]{64})$/;

/**
 * Validates internal post-login redirect paths against open-redirect vectors.
 */
export function resolveSafeAdminFromPath(rawFrom?: string | null): string {
  const trimmed = (rawFrom || "").trim();
  if (!trimmed) return "/admin";
  if (!trimmed.startsWith("/admin")) return "/admin";
  if (trimmed.startsWith("//") || trimmed.includes("\\")) return "/admin";
  if (trimmed.startsWith("/admin/login")) return "/admin";
  if (trimmed.includes("#") || trimmed.includes("://")) return "/admin";
  return trimmed;
}

/**
 * Validates that a browser URL fragment matches the strict `#token=<64-hex>` format.
 */
export function extractVerifiedEmailChangeFragment(rawHash?: string | null): string {
  if (!rawHash || typeof rawHash !== "string") return "";
  const match = rawHash.trim().match(FRAGMENT_TOKEN_REGEX);
  if (!match || !match[1]) return "";
  return `#token=${match[1]}`;
}

/**
 * Preserves the email-change verification URL fragment client-side solely when
 * continuing to `/admin/verify-email-change` after reauthentication.
 */
export function resolvePostLoginDestination(
  rawFrom?: string | null,
  rawHash?: string | null
): string {
  const safeFrom = resolveSafeAdminFromPath(rawFrom);
  if (safeFrom === EMAIL_VERIFY_PATH) {
    const validFragment = extractVerifiedEmailChangeFragment(rawHash);
    if (validFragment) {
      return `${EMAIL_VERIFY_PATH}${validFragment}`;
    }
  }
  return safeFrom;
}

