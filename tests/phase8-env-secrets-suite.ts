import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  isPlaceholderSecret,
  isStrongSecret,
  maskSecret,
  redactSecretsInText,
  validateDatabaseUrl,
  validateServerEnv,
  verifyCronBearerSecret,
} from "../src/lib/config/env";
import {
  getRateLimitSalt,
} from "../src/lib/auth/rate-limiter";
import { getSiteUrl, validateSiteUrlConfiguration } from "../src/lib/seo/siteUrl";
import { getCanonicalAppUrl, getInquiryNotificationEmail } from "../src/lib/email/inquiry-emails";
import { isAllowedRehearsalRecipient } from "../src/lib/email/email-worker";
import { getConfiguredRehearsalCloudinaryFolder, resolveCloudinaryUploadFolder } from "../src/lib/cloudinary";
import {
  establishStrictRehearsalEnv,
  getVerifiedRehearsalDatabaseUrl,
  loadRehearsalEnvFiles,
  validateRehearsalUrlString,
} from "../scripts/phase8-safety-guard";
import { evaluateRehearsalReadiness } from "../scripts/check-rehearsal-readiness";

function walkTsFiles(dirPath: string): string[] {
  const entries = readdirSync(dirPath);
  const out: string[] = [];
  for (const entry of entries) {
    const full = path.join(dirPath, entry);
    const stats = statSync(full);
    if (stats.isDirectory()) {
      out.push(...walkTsFiles(full));
    } else if (entry.endsWith(".ts") || entry.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

async function runSuite(): Promise<void> {
  console.log("=== Phase 8.9.7.x Offline Environment & Secrets Hardening Suite ===");
  let passed = 0;

  function check(name: string, fn: () => void): void {
    fn();
    console.log(`PASS: ${name}`);
    passed++;
  }

  check("Placeholder and entropy detection rejects template values and weak secrets", () => {
    assert.equal(isPlaceholderSecret(undefined), true);
    assert.equal(isPlaceholderSecret(""), true);
    assert.equal(isPlaceholderSecret("replace_with_a_64_char_random_hex_string"), true);
    assert.equal(isPlaceholderSecret("changeme-super-secret"), true);
    assert.equal(isPlaceholderSecret("your_cloudinary_secret"), true);
    assert.equal(isPlaceholderSecret("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"), true);
    assert.equal(isStrongSecret("short-secret-12345678", 32), false);
    assert.equal(isStrongSecret("replace_with_a_64_char_random_hex_string_12345", 32), false);
    assert.equal(isStrongSecret("f9a3d28e7c10461b8293e40129fa77c091bc4822e1d5f90a", 32), true);
  });

  check("Database URL validator enforces scheme, non-placeholder credentials, and production SSL", () => {
    assert.equal(validateDatabaseUrl("", "production").valid, false);
    assert.equal(validateDatabaseUrl("http://example.com/db", "production").valid, false);
    assert.equal(
      validateDatabaseUrl("postgresql://user:password@ep-instance-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require", "production").valid,
      false
    );
    assert.equal(
      validateDatabaseUrl("postgresql://appuser:s3cr3t9876@ep-example-branch.neon.tech/neondb", "production").valid,
      false
    );
    assert.equal(
      validateDatabaseUrl("postgresql://appuser:s3cr3t9876@ep-example-branch.neon.tech/neondb", "development").valid,
      true
    );
    assert.equal(
      validateDatabaseUrl("postgresql://appuser:s3cr3t9876@ep-example-branch.neon.tech/neondb?sslmode=require", "production").valid,
      true
    );
  });

  check("validateServerEnv fails closed on missing or placeholder production variables", () => {
    const missingProd = validateServerEnv({ NODE_ENV: "production" });
    assert.equal(missingProd.valid, false);
    assert.ok(missingProd.errors.some((e) => e.includes("DATABASE_URL")));
    assert.ok(missingProd.errors.some((e) => e.includes("SITE_URL")));
    assert.ok(missingProd.errors.some((e) => e.includes("RATE_LIMIT_SALT")));
    assert.ok(missingProd.errors.some((e) => e.includes("CRON_SECRET")));

    const invalidSiteProd = validateServerEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://appuser:s3cr3t9876@ep-example-branch.neon.tech/neondb?sslmode=require",
      SITE_URL: "http://aipp.org.pk",
      RATE_LIMIT_SALT: "9d2c4a1e8f7b6503a1c2d4e5f6a7b8c9d0e1f2a3b4c5d6e7",
      CRON_SECRET: "4f8e9c1b2a3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d",
    });
    assert.equal(invalidSiteProd.valid, false);
    assert.ok(invalidSiteProd.errors.some((e) => e.toLowerCase().includes("https")));

    const aiWithoutSecret = validateServerEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://appuser:s3cr3t9876@ep-example-branch.neon.tech/neondb?sslmode=require",
      SITE_URL: "https://aipp.org.pk",
      RATE_LIMIT_SALT: "9d2c4a1e8f7b6503a1c2d4e5f6a7b8c9d0e1f2a3b4c5d6e7",
      CRON_SECRET: "4f8e9c1b2a3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d",
      AI_INDEXING_ENABLED: "true",
      AI_INDEXING_CRON_SECRET: "too-short",
    });
    assert.equal(aiWithoutSecret.valid, false);
    assert.ok(aiWithoutSecret.errors.some((e) => e.includes("AI_INDEXING_CRON_SECRET")));
  });

  check("validateServerEnv accepts complete production configuration and skips build-phase runtime checks", () => {
    const validProd = validateServerEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://appuser:s3cr3t9876@ep-example-branch.neon.tech/neondb?sslmode=require",
      SITE_URL: "https://aipp.org.pk",
      APP_URL: "https://aipp.org.pk",
      RATE_LIMIT_SALT: "9d2c4a1e8f7b6503a1c2d4e5f6a7b8c9d0e1f2a3b4c5d6e7",
      CRON_SECRET: "4f8e9c1b2a3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d",
    });
    assert.equal(validProd.valid, true, `Unexpected errors: ${validProd.errors.join("; ")}`);
    assert.equal(validProd.errors.length, 0);

    const buildPhase = validateServerEnv({
      NODE_ENV: "production",
      NEXT_PHASE: "phase-production-build",
    });
    assert.equal(buildPhase.valid, true);
    assert.equal(buildPhase.isBuildPhase, true);
  });

  check("maskSecret and redactSecretsInText sanitize DB URLs, API keys, and bearer tokens", () => {
    assert.equal(maskSecret(undefined), "[NOT_SET]");
    assert.equal(maskSecret("short"), "***");
    assert.equal(maskSecret("AIzaSynthetic123456789"), "AIza...6789");

    const dirty = [
      "Failed connecting to postgresql://neondb_owner:npg_SecretPass99@ep-example.neon.tech/neondb?sslmode=require",
      "Cloudinary cloudinary://1234567890:VerySecretValue@demo-cloud",
      "Headers: Authorization: Bearer topsecretbearervalue12345 and AIzaSyDummmyKey1234567890",
      "Trace key lsv2_pt_abcdefghijklmnop123",
    ].join(" | ");

    const clean = redactSecretsInText(dirty);
    assert.ok(!clean.includes("npg_SecretPass99"));
    assert.ok(!clean.includes("VerySecretValue"));
    assert.ok(!clean.includes("topsecretbearervalue12345"));
    assert.ok(!clean.includes("AIzaSyDummmyKey1234567890"));
    assert.ok(!clean.includes("lsv2_pt_abcdefghijklmnop123"));
  });

  check("verifyCronBearerSecret rejects weak/missing secrets and verifies timing-safe matches", () => {
    const reqValid = new Request("https://aipp.org.pk/api/cron/publish-scheduled", {
      headers: { authorization: "Bearer 4f8e9c1b2a3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d" },
    });
    const reqHeader = new Request("https://aipp.org.pk/api/cron/publish-scheduled", {
      headers: { "x-cron-secret": "4f8e9c1b2a3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d" },
    });
    const reqWrong = new Request("https://aipp.org.pk/api/cron/publish-scheduled", {
      headers: { authorization: "Bearer wrong-token-value" },
    });

    assert.deepEqual(verifyCronBearerSecret(reqValid, "CRON_SECRET", { CRON_SECRET: "short" }), {
      configured: false,
      authorized: false,
    });
    assert.deepEqual(
      verifyCronBearerSecret(reqValid, "CRON_SECRET", {
        CRON_SECRET: "4f8e9c1b2a3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d",
      }),
      { configured: true, authorized: true }
    );
    assert.deepEqual(
      verifyCronBearerSecret(reqHeader, "CRON_SECRET", {
        CRON_SECRET: "4f8e9c1b2a3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d",
      }),
      { configured: true, authorized: true }
    );
    assert.deepEqual(
      verifyCronBearerSecret(reqWrong, "CRON_SECRET", {
        CRON_SECRET: "4f8e9c1b2a3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d",
      }),
      { configured: true, authorized: false }
    );
  });

  check("Rate limiter rejects placeholder or short RATE_LIMIT_SALT in production", () => {
    const origNodeEnv = process.env.NODE_ENV;
    const origSalt = process.env.RATE_LIMIT_SALT;
    const mutableEnv = process.env as Record<string, string | undefined>;
    try {
      mutableEnv.NODE_ENV = "production";
      mutableEnv.RATE_LIMIT_SALT = "replace_with_a_64_char_random_hex_string";
      assert.equal(isStrongSecret(process.env.RATE_LIMIT_SALT, 32), false);
      assert.throws(() => getRateLimitSalt(), /RATE_LIMIT_SALT/);
    } finally {
      if (origNodeEnv === undefined) delete mutableEnv.NODE_ENV;
      else mutableEnv.NODE_ENV = origNodeEnv;
      if (origSalt === undefined) delete mutableEnv.RATE_LIMIT_SALT;
      else mutableEnv.RATE_LIMIT_SALT = origSalt;
    }
  });

  check("Rehearsal guard rejects missing REHEARSAL_DATABASE_URL, prod hosts, and legacy test hosts", () => {
    const saved = process.env.REHEARSAL_DATABASE_URL;
    try {
      delete process.env.REHEARSAL_DATABASE_URL;
      assert.throws(() => getVerifiedRehearsalDatabaseUrl(), /REHEARSAL_DATABASE_URL/);
      assert.throws(
        () => validateRehearsalUrlString("postgresql://u:p@ep-bitter-haze-beiikbcd-pooler.c-9.us-east-2.aws.neon.tech/neondb"),
        /FATAL SAFETY VIOLATION/
      );
      assert.throws(
        () => validateRehearsalUrlString("postgresql://u:p@ep-rapid-art-beqq9j9s.us-east-2.aws.neon.tech/neondb"),
        /FATAL SAFETY VIOLATION/
      );
    } finally {
      if (saved === undefined) delete process.env.REHEARSAL_DATABASE_URL;
      else process.env.REHEARSAL_DATABASE_URL = saved;
    }
  });

  check("Client components never import server env config or leak non-public process.env keys", () => {
    const srcDir = path.resolve(process.cwd(), "src");
    const tsFiles = walkTsFiles(srcDir);
    const clientViolations: string[] = [];

    for (const file of tsFiles) {
      const content = readFileSync(file, "utf8");
      if (!content.includes('"use client"') && !content.includes("'use client'")) {
        continue;
      }
      if (content.includes("@/lib/config/env") || content.includes("config/env")) {
        clientViolations.push(`${file}: imports server env config`);
      }
      const matches = [...content.matchAll(/process\.env\.([A-Z0-9_]+)/g)];
      for (const m of matches) {
        const key = m[1];
        if (!key.startsWith("NEXT_PUBLIC_") && key !== "NODE_ENV") {
          clientViolations.push(`${file}: references non-public env ${key}`);
        }
      }
    }

    assert.deepEqual(clientViolations, []);
  });

  check("Rehearsal mode blocks https://aipp.org.pk fallback and permits localhost preview origins", () => {
    const prodConflict = validateSiteUrlConfiguration("https://aipp.org.pk", "production", {
      APP_ENV: "rehearsal",
    });
    assert.equal(prodConflict.valid, false);
    assert.ok(prodConflict.error?.includes("cannot target production canonical domain"));

    const rehearsalLocal = validateSiteUrlConfiguration("http://localhost:3000", "production", {
      APP_ENV: "rehearsal",
    });
    assert.equal(rehearsalLocal.valid, true);

    const saved = {
      APP_ENV: process.env.APP_ENV,
      SITE_URL: process.env.SITE_URL,
      APP_URL: process.env.APP_URL,
      INQUIRY_NOTIFICATION_EMAIL: process.env.INQUIRY_NOTIFICATION_EMAIL,
    };
    try {
      process.env.APP_ENV = "rehearsal";
      process.env.SITE_URL = "http://localhost:3000";
      process.env.APP_URL = "http://localhost:3000";
      assert.equal(getSiteUrl(), "http://localhost:3000");
      assert.equal(getCanonicalAppUrl(), "http://localhost:3000");

      process.env.APP_URL = "https://aipp.org.pk";
      assert.throws(() => getCanonicalAppUrl(), /cannot target production domain/);

      process.env.INQUIRY_NOTIFICATION_EMAIL = "ops@aipp.org.pk";
      assert.equal(getInquiryNotificationEmail(), null);

      assert.equal(
        isAllowedRehearsalRecipient("ranatayyab941@gmail.com", {
          SMTP_TEST_RECIPIENT: "ranatayyab941@gmail.com",
        }),
        true
      );
      assert.equal(
        isAllowedRehearsalRecipient("other-user@example.com", {
          SMTP_TEST_RECIPIENT: "ranatayyab941@gmail.com",
        }),
        false
      );
      assert.equal(isAllowedRehearsalRecipient("other-user@example.com", {}), false);
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  check("Cloudinary rehearsal folder isolation forces isolated prefix and rejects prod folders", () => {
    const saved = {
      APP_ENV: process.env.APP_ENV,
      CLOUDINARY_REHEARSAL_FOLDER: process.env.CLOUDINARY_REHEARSAL_FOLDER,
    };
    try {
      process.env.APP_ENV = "rehearsal";
      delete process.env.CLOUDINARY_REHEARSAL_FOLDER;
      assert.throws(() => resolveCloudinaryUploadFolder("aipp/publications/covers", "image"));

      assert.equal(getConfiguredRehearsalCloudinaryFolder({ CLOUDINARY_REHEARSAL_FOLDER: "aipp/publications" }), null);
      assert.equal(getConfiguredRehearsalCloudinaryFolder({ CLOUDINARY_REHEARSAL_FOLDER: "aipp" }), null);

      process.env.CLOUDINARY_REHEARSAL_FOLDER = "aipp/rehearsal";
      assert.equal(
        resolveCloudinaryUploadFolder("aipp/publications/covers", "image"),
        "aipp/rehearsal/publications/covers"
      );
      assert.equal(resolveCloudinaryUploadFolder("aipp/test/phase7-1", "image"), "aipp/test/phase7-1");
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  check("Strict rehearsal loader blocks .env.local SITE_URL/SMTP leakage and validates branch metadata", () => {
    const tempDir = mkdtempSync(path.join(os.tmpdir(), "aipp-strict-reh-"));
    const saved = {
      REHEARSAL_DATABASE_URL: process.env.REHEARSAL_DATABASE_URL,
      REHEARSAL_BRANCH_NAME: process.env.REHEARSAL_BRANCH_NAME,
      REHEARSAL_PARENT_BRANCH_NAME: process.env.REHEARSAL_PARENT_BRANCH_NAME,
      REHEARSAL_BRANCH_ID: process.env.REHEARSAL_BRANCH_ID,
      SITE_URL: process.env.SITE_URL,
      SMTP_HOST: process.env.SMTP_HOST,
      DATABASE_URL: process.env.DATABASE_URL,
      DIRECT_URL: process.env.DIRECT_URL,
      APP_ENV: process.env.APP_ENV,
      REHEARSAL_MODE: process.env.REHEARSAL_MODE,
    };
    try {
      for (const k of Object.keys(saved)) delete process.env[k];
      assert.throws(() => establishStrictRehearsalEnv(tempDir), /does not exist/);

      writeFileSync(
        path.join(tempDir, ".env.local"),
        "SITE_URL=https://aipp.org.pk\nSMTP_HOST=smtp.prod.local\nDATABASE_URL=postgresql://u:p@ep-bitter-haze.neon.tech/db\n",
        "utf8"
      );
      writeFileSync(
        path.join(tempDir, ".env.rehearsal"),
        [
          "REHEARSAL_DATABASE_URL=postgresql://u:p@ep-young-shape-test.c-9.us-east-2.aws.neon.tech/neondb?sslmode=require",
          "REHEARSAL_BRANCH_NAME=rehearsal-test",
          "REHEARSAL_PARENT_BRANCH_NAME=production",
          "REHEARSAL_BRANCH_ID=br-test-123456",
          "SITE_URL=http://localhost:3000",
        ].join("\n"),
        "utf8"
      );

      loadRehearsalEnvFiles(tempDir);
      assert.equal(process.env.SMTP_HOST, undefined);
      assert.equal(process.env.SITE_URL, "http://localhost:3000");

      for (const k of Object.keys(saved)) delete process.env[k];
      const conn = establishStrictRehearsalEnv(tempDir);
      assert.equal(conn.host, "ep-young-shape-test.c-9.us-east-2.aws.neon.tech");
      assert.equal(process.env.APP_ENV, "rehearsal");
      assert.equal(process.env.REHEARSAL_MODE, "true");
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  check("Offline rehearsal readiness checker detects missing files and .env conflicts without leaking secrets", () => {
    const tempDir = mkdtempSync(path.join(os.tmpdir(), "aipp-check-reh-"));
    try {
      writeFileSync(path.join(tempDir, ".gitignore"), ".env\n.env.local\n.env.development\n.env.production\n.env.rehearsal\n!.env.example\n", "utf8");
      writeFileSync(path.join(tempDir, ".env"), "DATABASE_URL=postgresql://u:SuperSecret99@ep-bitter-haze-test.neon.tech/neondb\n", "utf8");
      const res = evaluateRehearsalReadiness(tempDir);
      assert.equal(res.readyForLiveRehearsal, false);
      assert.ok(res.blockers >= 2);
      const serialized = JSON.stringify(res);
      assert.ok(!serialized.includes("SuperSecret99"));
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  console.log(`\nALL ${passed}/${passed} ENVIRONMENT & SECRETS HARDENING TESTS PASSED!`);
}

runSuite().catch((err) => {
  console.error("Environment & Secrets suite failed:", err);
  process.exit(1);
});
