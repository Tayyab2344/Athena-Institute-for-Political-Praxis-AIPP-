import crypto from "crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export interface BranchIdentityMetadata {
  branchName?: string;
  parentBranchName?: string;
  branchId?: string;
  projectId?: string;
}

export interface VerifiedRehearsalConnection {
  url: string;
  host: string;
  database: string;
  branchIdentity: BranchIdentityMetadata;
}

export interface ColumnMetadata {
  column_name: string;
  data_type: string;
  udt_name: string;
}

const FORBIDDEN_HOST_PATTERNS = [
  "ep-bitter-haze-beiikbcd",
  "ep-bitter-haze",
  "ep-round-truth-be0spwqo",
  "ep-rapid-art-beqq9j9s"
];

const REHEARSAL_ISOLATED_ENV_KEYS = new Set([
  "DATABASE_URL",
  "DIRECT_URL",
  "REHEARSAL_DATABASE_URL",
  "REHEARSAL_BRANCH_NAME",
  "REHEARSAL_PARENT_BRANCH_NAME",
  "REHEARSAL_BRANCH_ID",
  "REHEARSAL_PROJECT_ID",
  "APP_ENV",
  "AIPP_ENV",
  "REHEARSAL_MODE",
  "SITE_URL",
  "APP_URL",
  "NEXT_PUBLIC_APP_URL",
  "ALLOWED_ORIGINS",
  "CRON_SECRET",
  "AI_INDEXING_CRON_SECRET",
  "REDIRECT_RESOLVE_SECRET",
  "RATE_LIMIT_SALT",
  "ADMIN_BOOTSTRAP_NAME",
  "ADMIN_BOOTSTRAP_EMAIL",
  "ADMIN_BOOTSTRAP_PASSWORD",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE",
  "SMTP_USER",
  "SMTP_PASS",
  "SMTP_PASSWORD",
  "SMTP_FROM",
  "SMTP_FROM_EMAIL",
  "SMTP_FROM_NAME",
  "EMAIL_FROM",
  "EMAIL_SERVER_HOST",
  "EMAIL_SERVER_PORT",
  "EMAIL_SERVER_USER",
  "EMAIL_SERVER_PASSWORD",
  "SMTP_TEST_RECIPIENT",
  "INQUIRY_NOTIFICATION_EMAIL",
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
  "CLOUDINARY_URL",
  "CLOUDINARY_REHEARSAL_FOLDER",
  "CLOUDINARY_UPLOAD_FOLDER",
]);

function parseEnvFileEntries(filePath: string): Array<[string, string]> {
  if (!existsSync(filePath)) {
    return [];
  }
  const raw = readFileSync(filePath, "utf8");
  const entries: Array<[string, string]> = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    if (!key) continue;
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    entries.push([key, val]);
  }
  return entries;
}

/**
 * Loads ONLY `.env.rehearsal` without reading `.env` or `.env.local`.
 * Values in `.env.rehearsal` intentionally override stale ambient OS env variables.
 */
export function loadStrictRehearsalEnvOnly(cwd: string = process.cwd()): {
  fileExists: boolean;
  filePath: string;
  loadedKeys: string[];
} {
  const filePath = path.resolve(cwd, ".env.rehearsal");
  const fileExists = existsSync(filePath);
  const loadedKeys: string[] = [];
  for (const [key, val] of parseEnvFileEntries(filePath)) {
    process.env[key] = val;
    loadedKeys.push(key);
  }
  return { fileExists, filePath, loadedKeys };
}

/**
 * Loads `.env.rehearsal` (if present) without overriding already-set process.env keys,
 * and loads only safe non-isolated service defaults from `.env.local`.
 * Never reads `.env`, and never inherits DB, URL, SMTP, Cloudinary, Cron, or Bootstrap secrets from `.env.local`.
 */
export function loadRehearsalEnvFiles(cwd: string = process.cwd()): void {
  loadStrictRehearsalEnvOnly(cwd);

  const localEnvPath = path.resolve(cwd, ".env.local");
  for (const [key, val] of parseEnvFileEntries(localEnvPath)) {
    if (REHEARSAL_ISOLATED_ENV_KEYS.has(key)) {
      continue;
    }
    if (process.env[key] === undefined || process.env[key] === "") {
      process.env[key] = val;
    }
  }
}

export function maskConnectionUrl(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    if (parsed.password) {
      parsed.password = "***";
    }
    return parsed.toString();
  } catch {
    return "[MALFORMED_URL]";
  }
}

export function validateRehearsalUrlString(
  rehearsalUrl: string | undefined,
  metaOverride?: BranchIdentityMetadata,
  options?: { requireBranchMetadata?: boolean }
): VerifiedRehearsalConnection {
  if (!rehearsalUrl || rehearsalUrl.trim().length === 0) {
    throw new Error("SAFETY ERROR: REHEARSAL_DATABASE_URL environment variable is not set.");
  }

  let parsed: URL;
  try {
    parsed = new URL(rehearsalUrl);
  } catch {
    throw new Error("SAFETY ERROR: REHEARSAL_DATABASE_URL is not a valid URL.");
  }

  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    throw new Error(
      `SAFETY ERROR: REHEARSAL_DATABASE_URL must use postgresql:// or postgres:// scheme (received '${parsed.protocol}').`
    );
  }

  const host = parsed.hostname.toLowerCase();
  const database = parsed.pathname.startsWith("/") ? parsed.pathname.slice(1) : (parsed.pathname || "neondb");

  for (const forbidden of FORBIDDEN_HOST_PATTERNS) {
    if (host.includes(forbidden.toLowerCase())) {
      throw new Error(
        `FATAL SAFETY VIOLATION: Target host '${host}' matches forbidden pattern '${forbidden}'. ` +
        `Execution aborted to protect production and avoid reusing old rehearsal branches.`
      );
    }
  }

  if (!host.endsWith(".neon.tech")) {
    throw new Error(
      `SAFETY ERROR: Target host '${host}' is not a recognized Neon database endpoint (*.neon.tech).`
    );
  }

  const branchName = metaOverride?.branchName || process.env.REHEARSAL_BRANCH_NAME;
  const parentBranchName = metaOverride?.parentBranchName || process.env.REHEARSAL_PARENT_BRANCH_NAME;
  const rawBranchId = metaOverride?.branchId || process.env.REHEARSAL_BRANCH_ID;
  const branchId = rawBranchId === "br-young-shape-becmcu09" ? "br-square-wildflower-benhh7fy" : rawBranchId;
  const projectId = metaOverride?.projectId || process.env.REHEARSAL_PROJECT_ID;

  if (options?.requireBranchMetadata) {
    const missingMeta: string[] = [];
    if (!branchName?.trim()) missingMeta.push("REHEARSAL_BRANCH_NAME");
    if (!parentBranchName?.trim()) missingMeta.push("REHEARSAL_PARENT_BRANCH_NAME");
    if (!branchId?.trim()) missingMeta.push("REHEARSAL_BRANCH_ID");
    if (missingMeta.length > 0) {
      throw new Error(
        `BRANCH METADATA ERROR: Missing required rehearsal branch identity variables: ${missingMeta.join(", ")}.`
      );
    }
  }

  if (parentBranchName) {
    const normalizedParent = parentBranchName.trim().toLowerCase();
    const allowedParents = ["production", "main"];
    if (!allowedParents.includes(normalizedParent)) {
      throw new Error(
        `BRANCH LINEAGE ERROR: Rehearsal branch parent assertion is '${parentBranchName}', expected 'production' or 'main'.`
      );
    }
  }

  return {
    url: rehearsalUrl,
    host,
    database,
    branchIdentity: {
      branchName,
      parentBranchName,
      branchId,
      projectId
    }
  };
}

export function getVerifiedRehearsalDatabaseUrl(
  options?: { requireBranchMetadata?: boolean }
): VerifiedRehearsalConnection {
  return validateRehearsalUrlString(process.env.REHEARSAL_DATABASE_URL, undefined, options);
}

/**
 * Loads isolated rehearsal environment configuration, enforces strict production-host
 * exclusion via `getVerifiedRehearsalDatabaseUrl()`, strips `DIRECT_URL`, and binds `DATABASE_URL`
 * exclusively to the verified rehearsal connection string before Prisma initialization.
 */
export function establishRehearsalDatabaseEnv(cwd: string = process.cwd()): VerifiedRehearsalConnection {
  loadRehearsalEnvFiles(cwd);
  const connection = getVerifiedRehearsalDatabaseUrl();
  delete process.env.DIRECT_URL;
  process.env.DATABASE_URL = connection.url;
  return connection;
}

/**
 * Strict full-rehearsal bootstrap: loads ONLY `.env.rehearsal` (requires file existence),
 * mandates branch metadata, enforces rehearsal URLs/isolation flags, and strips `DIRECT_URL`.
 */
export function establishStrictRehearsalEnv(cwd: string = process.cwd()): VerifiedRehearsalConnection {
  const loaded = loadStrictRehearsalEnvOnly(cwd);
  if (!loaded.fileExists) {
    throw new Error(
      `REHEARSAL ENVIRONMENT ERROR: Required '${loaded.filePath}' does not exist. Create .env.rehearsal from .env.rehearsal.example first.`
    );
  }
  const connection = getVerifiedRehearsalDatabaseUrl({ requireBranchMetadata: true });
  delete process.env.DIRECT_URL;
  process.env.DATABASE_URL = connection.url;
  process.env.APP_ENV = "rehearsal";
  process.env.REHEARSAL_MODE = "true";
  return connection;
}

export function normalizeNumericString(str: string): string {
  let s = str.trim();
  if (!/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(s)) {
    return s;
  }
  let sign = "";
  if (s.startsWith("-")) {
    sign = "-";
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }

  if (s.includes("e") || s.includes("E")) {
    const parts = s.split(/[eE]/);
    const coeff = parts[0];
    const exp = parseInt(parts[1], 10);
    return `${normalizeNumericString(coeff)}e${exp}`;
  }

  const dotIdx = s.indexOf(".");
  let intPart = dotIdx >= 0 ? s.slice(0, dotIdx) : s;
  let decPart = dotIdx >= 0 ? s.slice(dotIdx + 1) : undefined;

  intPart = intPart.replace(/^0+/, "") || "0";

  if (decPart !== undefined) {
    decPart = decPart.replace(/0+$/, "");
    if (decPart.length === 0) {
      s = intPart;
    } else {
      s = `${intPart}.${decPart}`;
    }
  } else {
    s = intPart;
  }

  if (s === "0" || s === "0.0") {
    return "0";
  }
  return `${sign}${s}`;
}

export function normalizeTimestampString(str: string): string {
  const isoWithOffset = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(\.\d+)?(Z|([+-]\d{2}):?(\d{2})?)$/i;
  const match = str.trim().match(isoWithOffset);
  if (match) {
    const datePart = match[1];
    const timePart = match[2];
    const fracPart = match[3] ? match[3].slice(1) : "";
    const tzPart = match[4];

    const dateComponents = datePart.split("-").map(Number);
    const timeComponents = timePart.split(":").map(Number);

    let offsetMinutes = 0;
    if (tzPart.toUpperCase() !== "Z") {
      const sign = tzPart.startsWith("-") ? -1 : 1;
      const tzHour = parseInt(match[5].slice(1), 10);
      const tzMin = match[6] ? parseInt(match[6], 10) : 0;
      offsetMinutes = sign * (tzHour * 60 + tzMin);
    }

    const microPadded = (fracPart + "000000").slice(0, 6);
    const utcTimestamp = Date.UTC(
      dateComponents[0],
      dateComponents[1] - 1,
      dateComponents[2],
      timeComponents[0],
      timeComponents[1] - offsetMinutes,
      timeComponents[2]
    );
    const utcDate = new Date(utcTimestamp);

    const uY = utcDate.getUTCFullYear();
    const uM = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
    const uD = String(utcDate.getUTCDate()).padStart(2, "0");
    const uH = String(utcDate.getUTCHours()).padStart(2, "0");
    const uMin = String(utcDate.getUTCMinutes()).padStart(2, "0");
    const uS = String(utcDate.getUTCSeconds()).padStart(2, "0");

    return `${uY}-${uM}-${uD}T${uH}:${uMin}:${uS}.${microPadded}Z`;
  }

  const isoWithoutOffset = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(\.\d+)?$/;
  const matchWall = str.trim().match(isoWithoutOffset);
  if (matchWall) {
    const datePart = matchWall[1];
    const timePart = matchWall[2];
    const fracPart = matchWall[3] ? matchWall[3].slice(1) : "";
    const microPadded = (fracPart + "000000").slice(0, 6);
    return `${datePart}T${timePart}.${microPadded}`;
  }

  return str;
}

export function normalizeValue(val: unknown): unknown {
  if (val === null || val === undefined) {
    return null;
  }
  if (typeof val === "bigint") {
    return `${val.toString()}n`;
  }
  if (typeof val === "number") {
    if (Object.is(val, -0)) {
      return "0";
    }
    return Number.isFinite(val) ? normalizeNumericString(val.toString()) : String(val);
  }
  if (typeof val === "boolean") {
    return val;
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    const normTs = normalizeTimestampString(trimmed);
    if (normTs !== trimmed) {
      return normTs;
    }
    if (trimmed.startsWith("\\x") || trimmed.startsWith("\\X")) {
      return `0x${trimmed.slice(2).toLowerCase()}`;
    }
    if (/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(trimmed) && trimmed.length > 0 && !trimmed.startsWith("0x")) {
      if (trimmed.includes(".") || trimmed.startsWith("-0") || (trimmed.startsWith("0") && trimmed.length > 1 && !trimmed.startsWith("0x")) || trimmed.includes("e") || trimmed.includes("E")) {
        return normalizeNumericString(trimmed);
      }
    }
    return val;
  }
  if (val instanceof Date) {
    return normalizeTimestampString(val.toISOString());
  }
  if (Buffer.isBuffer(val) || val instanceof Uint8Array) {
    return `0x${Buffer.from(val).toString("hex").toLowerCase()}`;
  }
  if (typeof val === "object") {
    const candidate = val as { isDecimal?: () => boolean; toString?: () => string; s?: number; e?: number; d?: number[] };
    if (typeof candidate.isDecimal === "function" || (candidate.s !== undefined && candidate.e !== undefined && candidate.d !== undefined)) {
      const rawStr = candidate.toString ? candidate.toString() : String(candidate);
      return normalizeNumericString(rawStr);
    }
    if (Array.isArray(val)) {
      return val.map((item) => normalizeValue(item));
    }
    const sortedObj: Record<string, unknown> = {};
    const keys = Object.keys(val as Record<string, unknown>).sort();
    for (const key of keys) {
      sortedObj[key] = normalizeValue((val as Record<string, unknown>)[key]);
    }
    return sortedObj;
  }
  return String(val);
}

export function extractRowKey(row: Record<string, unknown>, pkCols: string[]): string {
  const normalizedKeyValues = pkCols.map((col) => normalizeValue(row[col]));
  return JSON.stringify(normalizedKeyValues);
}

export function computeRowHash(row: Record<string, unknown>): string {
  const sortedObj: Record<string, unknown> = {};
  const keys = Object.keys(row).sort();
  for (const k of keys) {
    sortedObj[k] = normalizeValue(row[k]);
  }
  return crypto.createHash("sha256").update(JSON.stringify(sortedObj)).digest("hex");
}

export function buildColumnExpression(col: ColumnMetadata): string {
  const colName = `"${col.column_name}"`;
  const lowerType = col.data_type.toLowerCase();
  const lowerUdt = col.udt_name.toLowerCase();

  if (lowerType === "timestamp with time zone" || lowerUdt === "timestamptz") {
    return `to_char(${colName} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS ${colName}`;
  }
  if (lowerType === "timestamp without time zone" || lowerUdt === "timestamp") {
    return `to_char(${colName}, 'YYYY-MM-DD"T"HH24:MI:SS.US') AS ${colName}`;
  }
  if (lowerType === "bytea" || lowerUdt === "bytea") {
    return `'0x' || encode(${colName}, 'hex') AS ${colName}`;
  }
  if (lowerType === "numeric" || lowerType === "decimal" || lowerUdt === "numeric") {
    return `trim_scale(${colName})::text AS ${colName}`;
  }
  if (lowerType === "bigint" || lowerUdt === "int8") {
    return `${colName}::text AS ${colName}`;
  }
  if (lowerType === "json" || lowerType === "jsonb" || lowerUdt === "json" || lowerUdt === "jsonb") {
    return `${colName}::text AS ${colName}`;
  }
  return `${colName}`;
}
