import crypto from "crypto";
import { execSync } from "child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  isPlaceholderSecret,
  isStrongSecret,
  isTemplatePlaceholderValue,
  redactSecretsInText,
  validateDatabaseUrl,
} from "../src/lib/config/env";
import { getConfiguredRehearsalCloudinaryFolder } from "../src/lib/cloudinary";
import { validateSiteUrlConfiguration } from "../src/lib/seo/siteUrl";
import {
  maskConnectionUrl,
  validateRehearsalUrlString,
} from "./phase8-safety-guard";

export type CheckStatus =
  | "PASS"
  | "FILE_MISSING"
  | "VAR_MISSING"
  | "PLACEHOLDER_VALUE"
  | "INVALID_CONFIG"
  | "ENV_PRECEDENCE_CONFLICT"
  | "OPERATOR_CONFIRMATION_MISSING"
  | "STRUCTURALLY_READY_EXTERNALLY_UNVERIFIED";

export interface CheckFinding {
  category: string;
  key?: string;
  status: CheckStatus;
  severity: "BLOCKER" | "WARNING" | "INFO";
  message: string;
}

export interface ReadinessAuditReport {
  timestamp: string;
  cwd: string;
  gitProtected: boolean;
  blockers: number;
  warnings: number;
  operatorConfirmationsMissing: number;
  findings: CheckFinding[];
  readyForLiveRehearsal: boolean;
}

function parseEnvMap(filePath: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!existsSync(filePath)) return map;
  const raw = readFileSync(filePath, "utf8");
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
    map.set(key, val);
  }
  return map;
}

function sha256Fingerprint(value?: string): string | null {
  if (!value || !value.trim()) return null;
  return crypto.createHash("sha256").update(value.trim()).digest("hex");
}

function getHostnameSafe(urlStr?: string): string {
  if (!urlStr?.trim()) return "NOT_SET";
  try {
    return new URL(urlStr.trim()).hostname.toLowerCase();
  } catch {
    return "MALFORMED_URL";
  }
}

function isInstitutionalAippEmail(email?: string): boolean {
  if (!email) return false;
  const lower = email.trim().toLowerCase();
  return lower.endsWith("@aipp.org.pk") || lower.endsWith("@aipp-praxis.org");
}

function hasForbiddenDbHost(urlStr?: string): boolean {
  if (!urlStr) return false;
  const lower = urlStr.toLowerCase();
  return (
    lower.includes("ep-bitter-haze") ||
    lower.includes("ep-round-truth-be0spwqo") ||
    lower.includes("ep-rapid-art-beqq9j9s")
  );
}

/**
 * Pure offline readiness audit. Performs zero network or database calls and never exposes secret values.
 */
export function evaluateRehearsalReadiness(cwd: string = process.cwd()): ReadinessAuditReport {
  const findings: CheckFinding[] = [];
  const add = (f: CheckFinding) => findings.push(f);

  const envPath = path.resolve(cwd, ".env");
  const localPath = path.resolve(cwd, ".env.local");
  const rehearsalPath = path.resolve(cwd, ".env.rehearsal");
  const rehearsalExamplePath = path.resolve(cwd, ".env.rehearsal.example");
  const gitignorePath = path.resolve(cwd, ".gitignore");

  const hasDotEnv = existsSync(envPath);
  const hasDotEnvLocal = existsSync(localPath);
  const hasDotEnvRehearsal = existsSync(rehearsalPath);
  const hasRehearsalExample = existsSync(rehearsalExamplePath);

  const dotEnvMap = parseEnvMap(envPath);
  const dotLocalMap = parseEnvMap(localPath);
  const dotRehearsalMap = parseEnvMap(rehearsalPath);

  // 1. Git ignore & tracking check
  let gitProtected = false;
  if (!existsSync(gitignorePath)) {
    add({
      category: "Git Protection",
      status: "FILE_MISSING",
      severity: "BLOCKER",
      message: ".gitignore is missing from workspace root.",
    });
  } else {
    const gi = readFileSync(gitignorePath, "utf8");
    const requiredRules = [".env", ".env.local", ".env.development", ".env.production", ".env.rehearsal", "!.env.example"];
    const missingRules = requiredRules.filter((r) => !gi.split(/\r?\n/).some((line) => line.trim() === r));
    if (missingRules.length > 0) {
      add({
        category: "Git Protection",
        status: "INVALID_CONFIG",
        severity: "BLOCKER",
        message: `.gitignore is missing explicit protection rule(s): ${missingRules.join(", ")}`,
      });
    } else {
      gitProtected = true;
      add({
        category: "Git Protection",
        status: "PASS",
        severity: "INFO",
        message: ".gitignore covers all secret-bearing .env* files while preserving public examples.",
      });
    }
  }

  try {
    const trackedEnv = execSync("git ls-files .env*", { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const unsafeTracked = trackedEnv.filter((f) => f !== ".env.example" && f !== ".env.rehearsal.example");
    if (unsafeTracked.length > 0) {
      gitProtected = false;
      add({
        category: "Git Protection",
        status: "INVALID_CONFIG",
        severity: "BLOCKER",
        message: `Secret-bearing environment file(s) are tracked by Git: ${unsafeTracked.join(", ")}`,
      });
    }
  } catch {
    // Non-git directory (e.g. unit test tempDir) - skip git ls-files cleanly
  }

  // 2. Template & File Existence Checks
  if (!hasRehearsalExample) {
    add({
      category: "Files",
      status: "FILE_MISSING",
      severity: "WARNING",
      message: ".env.rehearsal.example template is missing.",
    });
  }

  if (!hasDotEnvRehearsal) {
    add({
      category: "Files",
      key: ".env.rehearsal",
      status: "FILE_MISSING",
      severity: "BLOCKER",
      message: ".env.rehearsal does not exist on disk. Copy .env.rehearsal.example to .env.rehearsal with rehearsal-only values.",
    });
  }

  // 3. Environment Precedence & Fallback Hazard Checks (.env / .env.local)
  if (hasDotEnv) {
    const dotEnvDb = dotEnvMap.get("DATABASE_URL");
    if (hasForbiddenDbHost(dotEnvDb)) {
      add({
        category: "Precedence Conflict",
        key: ".env:DATABASE_URL",
        status: "ENV_PRECEDENCE_CONFLICT",
        severity: "BLOCKER",
        message: `.env contains DATABASE_URL targeting forbidden production/legacy host '${getHostnameSafe(dotEnvDb)}'. Remove or quarantine .env before running Next.js or Prisma CLI locally.`,
      });
    } else if (dotEnvDb) {
      add({
        category: "Precedence Conflict",
        key: ".env",
        status: "ENV_PRECEDENCE_CONFLICT",
        severity: "WARNING",
        message: ".env exists locally and defines DATABASE_URL; ensure Next.js/Prisma commands do not silently fall back to .env.",
      });
    }
  }

  if (hasDotEnvLocal) {
    const localSite = dotLocalMap.get("SITE_URL") || "";
    const localSiteHost = getHostnameSafe(localSite);
    if (localSiteHost === "aipp.org.pk" || localSiteHost === "www.aipp.org.pk") {
      add({
        category: "Precedence Conflict",
        key: ".env.local:SITE_URL",
        status: "ENV_PRECEDENCE_CONFLICT",
        severity: "BLOCKER",
        message: ".env.local sets SITE_URL to production domain 'https://aipp.org.pk'. Change local SITE_URL to http://localhost:3000 before rehearsal or local testing.",
      });
    }
    const localDb = dotLocalMap.get("DATABASE_URL");
    if (hasForbiddenDbHost(localDb)) {
      add({
        category: "Precedence Conflict",
        key: ".env.local:DATABASE_URL",
        status: "ENV_PRECEDENCE_CONFLICT",
        severity: "BLOCKER",
        message: `.env.local contains DATABASE_URL targeting forbidden host '${getHostnameSafe(localDb)}'.`,
      });
    }
  }

  // 4. Rehearsal Configuration Checks (strictly evaluated from .env.rehearsal when present)
  if (hasDotEnvRehearsal) {
    // 4a. App mode flags
    const appEnv = (dotRehearsalMap.get("APP_ENV") || "").trim().toLowerCase();
    const rehMode = (dotRehearsalMap.get("REHEARSAL_MODE") || "").trim().toLowerCase();
    if (appEnv !== "rehearsal" && rehMode !== "true") {
      add({
        category: "Environment Mode",
        key: "APP_ENV / REHEARSAL_MODE",
        status: "INVALID_CONFIG",
        severity: "BLOCKER",
        message: "Set APP_ENV=\"rehearsal\" and REHEARSAL_MODE=\"true\" in .env.rehearsal so production domain fallbacks stay hard-blocked.",
      });
    }

    // 4b. Database URL & branch metadata
    const rehDbUrl = dotRehearsalMap.get("REHEARSAL_DATABASE_URL");
    if (!rehDbUrl) {
      add({
        category: "Database",
        key: "REHEARSAL_DATABASE_URL",
        status: "VAR_MISSING",
        severity: "BLOCKER",
        message: "REHEARSAL_DATABASE_URL is missing in .env.rehearsal.",
      });
    } else if (isPlaceholderSecret(rehDbUrl) || rehDbUrl.includes("user:password@ep-")) {
      add({
        category: "Database",
        key: "REHEARSAL_DATABASE_URL",
        status: "PLACEHOLDER_VALUE",
        severity: "BLOCKER",
        message: "REHEARSAL_DATABASE_URL contains placeholder template text.",
      });
    } else {
      try {
        const dbFmt = validateDatabaseUrl(rehDbUrl, "production");
        if (!dbFmt.valid) {
          throw new Error(dbFmt.error);
        }
        const verified = validateRehearsalUrlString(
          rehDbUrl,
          {
            branchName: dotRehearsalMap.get("REHEARSAL_BRANCH_NAME"),
            parentBranchName: dotRehearsalMap.get("REHEARSAL_PARENT_BRANCH_NAME"),
            branchId: dotRehearsalMap.get("REHEARSAL_BRANCH_ID"),
            projectId: dotRehearsalMap.get("REHEARSAL_PROJECT_ID"),
          },
          { requireBranchMetadata: true }
        );
        const prodFp = sha256Fingerprint(dotEnvMap.get("DATABASE_URL"));
        const rehFp = sha256Fingerprint(rehDbUrl);
        if (prodFp && rehFp && prodFp === rehFp) {
          add({
            category: "Database",
            key: "REHEARSAL_DATABASE_URL",
            status: "INVALID_CONFIG",
            severity: "BLOCKER",
            message: "REHEARSAL_DATABASE_URL matches .env DATABASE_URL verbatim.",
          });
        } else {
          add({
            category: "Database",
            key: "REHEARSAL_DATABASE_URL",
            status: "STRUCTURALLY_READY_EXTERNALLY_UNVERIFIED",
            severity: "INFO",
            message: `Rehearsal DB structurally valid (${maskConnectionUrl(verified.url)}, branch=${verified.branchIdentity.branchName}); Neon branch isolation remains externally unverified offline.`,
          });
        }
      } catch (err: unknown) {
        add({
          category: "Database",
          key: "REHEARSAL_DATABASE_URL",
          status: "INVALID_CONFIG",
          severity: "BLOCKER",
          message: redactSecretsInText(err instanceof Error ? err.message : String(err)),
        });
      }
    }

    // 4c. Origin & URL isolation
    const rehEnvObj: Record<string, string | undefined> = Object.fromEntries(dotRehearsalMap.entries());
    const siteCheck = validateSiteUrlConfiguration(dotRehearsalMap.get("SITE_URL"), "development", {
      ...rehEnvObj,
      APP_ENV: "rehearsal",
    });
    if (!siteCheck.valid) {
      add({
        category: "Origins",
        key: "SITE_URL",
        status: dotRehearsalMap.get("SITE_URL") ? "INVALID_CONFIG" : "VAR_MISSING",
        severity: "BLOCKER",
        message: siteCheck.error || "Invalid rehearsal SITE_URL.",
      });
    } else {
      add({
        category: "Origins",
        key: "SITE_URL",
        status: "PASS",
        severity: "INFO",
        message: `SITE_URL configured to non-production host '${getHostnameSafe(dotRehearsalMap.get("SITE_URL"))}'.`,
      });
    }

    const appUrl = dotRehearsalMap.get("APP_URL");
    const appHost = getHostnameSafe(appUrl);
    if (!appUrl) {
      add({
        category: "Origins",
        key: "APP_URL",
        status: "VAR_MISSING",
        severity: "BLOCKER",
        message: "APP_URL is missing in .env.rehearsal.",
      });
    } else if (appHost === "aipp.org.pk" || appHost === "www.aipp.org.pk" || appHost === "MALFORMED_URL") {
      add({
        category: "Origins",
        key: "APP_URL",
        status: "INVALID_CONFIG",
        severity: "BLOCKER",
        message: `APP_URL '${appHost}' cannot point to production domain or malformed URL in rehearsal.`,
      });
    }

    // 4d. Auth, Rate Limit, Cron Secrets + Reuse Checks
    for (const secretKey of ["CRON_SECRET", "AI_INDEXING_CRON_SECRET", "RATE_LIMIT_SALT"]) {
      const val = dotRehearsalMap.get(secretKey);
      if (!val) {
        add({
          category: "Security Secrets",
          key: secretKey,
          status: "VAR_MISSING",
          severity: "BLOCKER",
          message: `${secretKey} is missing in .env.rehearsal.`,
        });
      } else if (isPlaceholderSecret(val)) {
        add({
          category: "Security Secrets",
          key: secretKey,
          status: "PLACEHOLDER_VALUE",
          severity: "BLOCKER",
          message: `${secretKey} uses placeholder or low-entropy text.`,
        });
      } else if (!isStrongSecret(val, 32)) {
        add({
          category: "Security Secrets",
          key: secretKey,
          status: "INVALID_CONFIG",
          severity: "BLOCKER",
          message: `${secretKey} must be at least 32 characters in rehearsal.`,
        });
      } else {
        const rehFp = sha256Fingerprint(val);
        const prodFp = sha256Fingerprint(dotEnvMap.get(secretKey));
        if (prodFp && rehFp === prodFp) {
          add({
            category: "Security Secrets",
            key: secretKey,
            status: "ENV_PRECEDENCE_CONFLICT",
            severity: "BLOCKER",
            message: `${secretKey} in .env.rehearsal duplicates the value in .env. Generate a distinct rehearsal-only secret.`,
          });
        } else {
          add({
            category: "Security Secrets",
            key: secretKey,
            status: "PASS",
            severity: "INFO",
            message: `${secretKey} is strong (>=32 chars) and distinct from .env.`,
          });
        }
      }
    }

    // 4e. SMTP completeness & isolation
    const smtpHost = (dotRehearsalMap.get("SMTP_HOST") || dotRehearsalMap.get("EMAIL_SERVER_HOST") || "").trim();
    const smtpPort = (dotRehearsalMap.get("SMTP_PORT") || dotRehearsalMap.get("EMAIL_SERVER_PORT") || "").trim();
    const smtpUser = (dotRehearsalMap.get("SMTP_USER") || dotRehearsalMap.get("EMAIL_SERVER_USER") || "").trim();
    const smtpPass = (
      dotRehearsalMap.get("SMTP_PASSWORD") ||
      dotRehearsalMap.get("SMTP_PASS") ||
      dotRehearsalMap.get("EMAIL_SERVER_PASSWORD") ||
      ""
    ).trim();
    const smtpFromEmail = (dotRehearsalMap.get("SMTP_FROM_EMAIL") || dotRehearsalMap.get("EMAIL_FROM") || "").trim();
    const smtpTestRecipient = (dotRehearsalMap.get("SMTP_TEST_RECIPIENT") || "").trim();
    const inquiryRecipient = (dotRehearsalMap.get("INQUIRY_NOTIFICATION_EMAIL") || "").trim();

    const missingSmtp: string[] = [];
    if (!smtpHost) missingSmtp.push("SMTP_HOST");
    if (!smtpPort) missingSmtp.push("SMTP_PORT");
    if (!smtpUser) missingSmtp.push("SMTP_USER");
    if (!smtpPass) missingSmtp.push("SMTP_PASSWORD/SMTP_PASS");
    if (!smtpFromEmail) missingSmtp.push("SMTP_FROM_EMAIL");
    if (!smtpTestRecipient) missingSmtp.push("SMTP_TEST_RECIPIENT");
    if (!inquiryRecipient) missingSmtp.push("INQUIRY_NOTIFICATION_EMAIL");

    if (missingSmtp.length > 0) {
      add({
        category: "SMTP",
        status: "VAR_MISSING",
        severity: "BLOCKER",
        message: `Missing SMTP variable(s) in .env.rehearsal: ${missingSmtp.join(", ")}.`,
      });
    } else if (
      isPlaceholderSecret(smtpPass) ||
      isTemplatePlaceholderValue(smtpHost) ||
      isTemplatePlaceholderValue(smtpUser)
    ) {
      add({
        category: "SMTP",
        status: "PLACEHOLDER_VALUE",
        severity: "BLOCKER",
        message: "SMTP credentials contain placeholder template values in .env.rehearsal.",
      });
    } else if (
      (isInstitutionalAippEmail(smtpTestRecipient) || isInstitutionalAippEmail(inquiryRecipient)) &&
      dotRehearsalMap.get("ALLOW_INSTITUTIONAL_REHEARSAL_EMAIL") !== "true"
    ) {
      add({
        category: "SMTP",
        status: "INVALID_CONFIG",
        severity: "BLOCKER",
        message: "SMTP_TEST_RECIPIENT / INQUIRY_NOTIFICATION_EMAIL must use an isolated test sandbox inbox rather than @aipp.org.pk / @aipp-praxis.org.",
      });
    } else {
      const rehSmtpPassFp = sha256Fingerprint(smtpPass);
      const envSmtpPassFp = sha256Fingerprint(dotEnvMap.get("SMTP_PASSWORD") || dotEnvMap.get("SMTP_PASS"));
      if (envSmtpPassFp && rehSmtpPassFp === envSmtpPassFp) {
        add({
          category: "SMTP",
          status: "ENV_PRECEDENCE_CONFLICT",
          severity: "WARNING",
          message: "SMTP password in .env.rehearsal matches .env; confirm whether using a dedicated sandbox SMTP credential.",
        });
      }
      add({
        category: "SMTP",
        status: "STRUCTURALLY_READY_EXTERNALLY_UNVERIFIED",
        severity: "INFO",
        message: "SMTP structurally populated with non-institutional test recipient; sandbox delivery remains externally unverified.",
      });
    }

    // 4f. Cloudinary completeness & folder isolation
    const cldName = (dotRehearsalMap.get("CLOUDINARY_CLOUD_NAME") || "").trim();
    const cldKey = (dotRehearsalMap.get("CLOUDINARY_API_KEY") || "").trim();
    const cldSecret = (dotRehearsalMap.get("CLOUDINARY_API_SECRET") || "").trim();
    const cldFolder = getConfiguredRehearsalCloudinaryFolder(rehEnvObj);

    const missingCld: string[] = [];
    if (!cldName) missingCld.push("CLOUDINARY_CLOUD_NAME");
    if (!cldKey) missingCld.push("CLOUDINARY_API_KEY");
    if (!cldSecret) missingCld.push("CLOUDINARY_API_SECRET");
    if (!cldFolder) missingCld.push("CLOUDINARY_REHEARSAL_FOLDER");

    if (missingCld.length > 0) {
      add({
        category: "Cloudinary",
        status: dotRehearsalMap.get("CLOUDINARY_REHEARSAL_FOLDER") ? "INVALID_CONFIG" : "VAR_MISSING",
        severity: "BLOCKER",
        message: `Cloudinary rehearsal config missing or invalid: ${missingCld.join(", ")}.`,
      });
    } else if (
      isTemplatePlaceholderValue(cldName) ||
      isTemplatePlaceholderValue(cldKey) ||
      isPlaceholderSecret(cldSecret)
    ) {
      add({
        category: "Cloudinary",
        status: "PLACEHOLDER_VALUE",
        severity: "BLOCKER",
        message: "Cloudinary credentials in .env.rehearsal contain placeholder values.",
      });
    } else {
      const rehCldFp = sha256Fingerprint(cldSecret);
      const envCldFp = sha256Fingerprint(dotEnvMap.get("CLOUDINARY_API_SECRET"));
      if (envCldFp && rehCldFp === envCldFp) {
        add({
          category: "Cloudinary",
          status: "ENV_PRECEDENCE_CONFLICT",
          severity: "WARNING",
          message: `CLOUDINARY_API_SECRET matches .env; uploads remain isolated strictly by folder prefix '${cldFolder}'.`,
        });
      }
      add({
        category: "Cloudinary",
        status: "STRUCTURALLY_READY_EXTERNALLY_UNVERIFIED",
        severity: "INFO",
        message: `Cloudinary structurally configured with rehearsal folder '${cldFolder}'; account access remains externally unverified.`,
      });
    }

    // 4g. Gemini & AI config
    const geminiKey = (dotRehearsalMap.get("GEMINI_API_KEY") || "").trim();
    const embedDims = (dotRehearsalMap.get("AI_EMBEDDING_DIMENSIONS") || "").trim();
    if (!geminiKey) {
      add({
        category: "Gemini AI",
        key: "GEMINI_API_KEY",
        status: "VAR_MISSING",
        severity: "BLOCKER",
        message: "GEMINI_API_KEY is missing in .env.rehearsal.",
      });
    } else if (isPlaceholderSecret(geminiKey)) {
      add({
        category: "Gemini AI",
        key: "GEMINI_API_KEY",
        status: "PLACEHOLDER_VALUE",
        severity: "BLOCKER",
        message: "GEMINI_API_KEY contains placeholder text in .env.rehearsal.",
      });
    } else {
      add({
        category: "Gemini AI",
        key: "GEMINI_API_KEY",
        status: "STRUCTURALLY_READY_EXTERNALLY_UNVERIFIED",
        severity: "INFO",
        message: `GEMINI_API_KEY configured (embeddingDimensions=${embedDims || "768"}); API quota approval remains unverified offline.`,
      });
    }

    // 4h. Admin Bootstrap Config
    const bsName = (dotRehearsalMap.get("ADMIN_BOOTSTRAP_NAME") || "").trim();
    const bsEmail = (dotRehearsalMap.get("ADMIN_BOOTSTRAP_EMAIL") || "").trim();
    const bsPass = dotRehearsalMap.get("ADMIN_BOOTSTRAP_PASSWORD") || "";
    if (!bsName || !bsEmail || !bsPass) {
      add({
        category: "Admin Bootstrap",
        status: "VAR_MISSING",
        severity: "BLOCKER",
        message: "ADMIN_BOOTSTRAP_NAME, ADMIN_BOOTSTRAP_EMAIL, and ADMIN_BOOTSTRAP_PASSWORD must be populated with test-only values in .env.rehearsal.",
      });
    } else if (isPlaceholderSecret(bsPass) || bsPass.length < 12) {
      add({
        category: "Admin Bootstrap",
        key: "ADMIN_BOOTSTRAP_PASSWORD",
        status: isPlaceholderSecret(bsPass) ? "PLACEHOLDER_VALUE" : "INVALID_CONFIG",
        severity: "BLOCKER",
        message: "ADMIN_BOOTSTRAP_PASSWORD must be a non-placeholder password of at least 12 characters.",
      });
    } else if (isInstitutionalAippEmail(bsEmail) && dotRehearsalMap.get("ALLOW_INSTITUTIONAL_REHEARSAL_EMAIL") !== "true") {
      add({
        category: "Admin Bootstrap",
        key: "ADMIN_BOOTSTRAP_EMAIL",
        status: "INVALID_CONFIG",
        severity: "BLOCKER",
        message: "ADMIN_BOOTSTRAP_EMAIL cannot target real @aipp.org.pk / @aipp-praxis.org institutional addresses.",
      });
    } else {
      add({
        category: "Admin Bootstrap",
        status: "PASS",
        severity: "INFO",
        message: "Test-only administrator bootstrap variables configured.",
      });
    }
  }

  // 5. Explicit Operator Confirmation Flags
  const operatorConfirmations: Array<{ flag: string; label: string }> = [
    { flag: "REHEARSAL_CONFIRMED_CREDENTIAL_ROTATION", label: "Historical production credential rotation confirmed" },
    { flag: "REHEARSAL_CONFIRMED_SMTP_SANDBOX", label: "Isolated SMTP sandbox recipient confirmed" },
    { flag: "REHEARSAL_CONFIRMED_CLOUDINARY_ISOLATION", label: "Isolated Cloudinary rehearsal folder/account confirmed" },
    { flag: "REHEARSAL_CONFIRMED_GEMINI_QUOTA", label: "Rehearsal Gemini API quota approved" },
  ];
  for (const item of operatorConfirmations) {
    const val = (dotRehearsalMap.get(item.flag) || process.env[item.flag] || "").trim().toLowerCase();
    if (val !== "true") {
      add({
        category: "Operator Approval",
        key: item.flag,
        status: "OPERATOR_CONFIRMATION_MISSING",
        severity: "BLOCKER",
        message: `Operator confirmation missing: ${item.label} (set ${item.flag}="true" in .env.rehearsal or confirm explicitly).`,
      });
    } else {
      add({
        category: "Operator Approval",
        key: item.flag,
        status: "PASS",
        severity: "INFO",
        message: `${item.label} (operator asserted).`,
      });
    }
  }

  const blockers = findings.filter((f) => f.severity === "BLOCKER").length;
  const warnings = findings.filter((f) => f.severity === "WARNING").length;
  const operatorConfirmationsMissing = findings.filter(
    (f) => f.status === "OPERATOR_CONFIRMATION_MISSING"
  ).length;

  return {
    timestamp: new Date().toISOString(),
    cwd,
    gitProtected,
    blockers,
    warnings,
    operatorConfirmationsMissing,
    findings,
    readyForLiveRehearsal: blockers === 0 && gitProtected,
  };
}

function main() {
  const jsonMode = process.argv.includes("--json");
  const report = evaluateRehearsalReadiness(process.cwd());

  if (jsonMode) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log("=== AIPP Offline Rehearsal Readiness Checker ===");
    console.log(`Git Protection: ${report.gitProtected ? "VERIFIED" : "FAILED"}`);
    console.log(
      `Summary: blockers=${report.blockers}, warnings=${report.warnings}, operatorConfirmationsMissing=${report.operatorConfirmationsMissing}`
    );
    console.log("------------------------------------------------");
    for (const f of report.findings) {
      const keyLabel = f.key ? ` (${f.key})` : "";
      console.log(`[${f.severity}][${f.status}] ${f.category}${keyLabel}: ${f.message}`);
    }
    console.log("------------------------------------------------");
    console.log(
      `Verdict: ${report.readyForLiveRehearsal ? "STRUCTURALLY_READY_FOR_CONTROLLED_REHEARSAL" : "NOT_READY_FOR_REHEARSAL"}`
    );
  }

  if (!report.readyForLiveRehearsal) {
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

