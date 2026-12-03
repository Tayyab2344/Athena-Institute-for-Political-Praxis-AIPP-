import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import nextConfig from "../next.config";
import { validateRuntimeEnvironment } from "../src/instrumentation";
import {
  extractVerifiedEmailChangeFragment,
  resolvePostLoginDestination,
  resolveSafeAdminFromPath,
} from "../src/lib/auth/loginRedirect";
import { redactSecretsInText } from "../src/lib/config/env";
import { GET as emailOutboxGet, POST as emailOutboxPost } from "../src/app/api/cron/email-outbox/route";
import { GET as aiIndexingGet, POST as aiIndexingPost } from "../src/app/api/cron/ai-indexing/route";
import { GET as publishScheduledGet, POST as publishScheduledPost } from "../src/app/api/cron/publish-scheduled/route";

async function runSuite(): Promise<void> {
  console.log("=== Phase 8.9.9 Medium Findings Remediation Regression Suite ===");
  let passed = 0;

  async function check(name: string, fn: () => Promise<void> | void): Promise<void> {
    await fn();
    console.log(`PASS: ${name}`);
    passed++;
  }

  // M1: Instrumentation & Runtime Env Validation
  await check("M1: instrumentation validates in Node runtime, skips Edge, allows build phase, and fails closed on invalid prod env", async () => {
    const edgeRes = await validateRuntimeEnvironment({ runtime: "edge" });
    assert.equal(edgeRes.executed, false);

    const buildRes = await validateRuntimeEnvironment({
      runtime: "nodejs",
      env: { NODE_ENV: "production", NEXT_PHASE: "phase-production-build" },
    });
    assert.equal(buildRes.executed, true);
    assert.equal(buildRes.result?.isBuildPhase, true);
    assert.equal(buildRes.result?.valid, true);

    const validProdRes = await validateRuntimeEnvironment({
      runtime: "nodejs",
      env: {
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://app:s3cr3tPass123@ep-example-db.neon.tech/neondb?sslmode=require",
        SITE_URL: "https://aipp.org.pk",
        RATE_LIMIT_SALT: "8f3c9d1e2b4a5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b",
        CRON_SECRET: "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f",
      },
    });
    assert.equal(validProdRes.executed, true);
    assert.equal(validProdRes.result?.valid, true);

    await assert.rejects(
      () =>
        validateRuntimeEnvironment({
          runtime: "nodejs",
          env: {
            NODE_ENV: "production",
            DATABASE_URL: "postgresql://user:SuperSecretLeak99@ep-bad-host.neon.tech/neondb",
            RATE_LIMIT_SALT: "changeme",
            CRON_SECRET: "short",
          },
        }),
      (err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        assert.ok(msg.includes("Server environment validation failed"));
        assert.ok(!msg.includes("SuperSecretLeak99"), "Error message must never leak credentials");
        return true;
      }
    );
  });

  // M2: Fragment Preservation & Redirect Hygiene
  await check("M2: preserves verified #token= fragment only for /admin/verify-email-change and rejects open redirects", () => {
    const validHex = "a1b2c3d4".repeat(8);
    assert.equal(
      resolvePostLoginDestination("/admin/verify-email-change", `#token=${validHex}`),
      `/admin/verify-email-change#token=${validHex}`
    );

    assert.equal(
      resolvePostLoginDestination("/admin/perspectives", `#token=${validHex}`),
      "/admin/perspectives"
    );

    assert.equal(resolveSafeAdminFromPath("https://evil.example/admin"), "/admin");
    assert.equal(resolveSafeAdminFromPath("//evil.example/admin"), "/admin");
    assert.equal(resolveSafeAdminFromPath("/admin/login?foo=1"), "/admin");
    assert.equal(resolveSafeAdminFromPath("/admin/verify-email-change#injected"), "/admin");

    assert.equal(extractVerifiedEmailChangeFragment("#token=too-short"), "");
    assert.equal(extractVerifiedEmailChangeFragment(`#other=1&token=${validHex}`), "");
    assert.equal(resolvePostLoginDestination("/admin/verify-email-change", "#token=bad"), "/admin/verify-email-change");

    const loginSrc = readFileSync(path.resolve(process.cwd(), "src/app/admin/login/page.tsx"), "utf8");
    const verifySrc = readFileSync(path.resolve(process.cwd(), "src/app/admin/verify-email-change/page.tsx"), "utf8");
    assert.ok(!loginSrc.includes("localStorage") && !loginSrc.includes("sessionStorage"));
    assert.ok(!verifySrc.includes("localStorage") && !verifySrc.includes("sessionStorage"));
    assert.ok(!loginSrc.includes("?token="));
  });

  // M3 Part A: Security Headers
  await check("M3A: next.config.ts applies no-store, no-referrer, and noindex headers to admin recovery routes", async () => {
    const rules = await nextConfig.headers!();
    const expectedSources = [
      "/newsletter/verify",
      "/newsletter/unsubscribe",
      "/api/newsletter/:path*",
      "/admin/forgot-password",
      "/admin/reset-password",
      "/admin/verify-email-change",
      "/admin/account",
    ];

    for (const src of expectedSources) {
      const rule = rules.find((r) => r.source === src);
      assert.ok(rule, `Expected security header rule for ${src}`);
      const hdrMap = new Map(rule.headers.map((h) => [h.key.toLowerCase(), h.value.toLowerCase()]));
      assert.ok(hdrMap.get("cache-control")?.includes("no-store"));
      assert.equal(hdrMap.get("referrer-policy"), "no-referrer");
      assert.ok(hdrMap.get("x-robots-tag")?.includes("noindex"));
    }
  });

  // M3 Part B & M4: Cron Error Redaction and GET/POST Authorization Parity
  await check("M3B & M4: cron endpoints redact secrets and enforce identical strong Bearer auth on GET and POST", async () => {
    const dirtyError =
      "SMTP error connecting postgres://worker:S3cr3tPass@db.neon.tech/app?sslmode=require Bearer topsecretvalue123 AIzaSyFakeGeminiKey1234567890";
    const scrubbed = redactSecretsInText(dirtyError);
    assert.ok(!scrubbed.includes("S3cr3tPass"));
    assert.ok(!scrubbed.includes("topsecretvalue123"));
    assert.ok(!scrubbed.includes("AIzaSyFakeGeminiKey1234567890"));

    const emailOutboxSrc = readFileSync(path.resolve(process.cwd(), "src/app/api/cron/email-outbox/route.ts"), "utf8");
    assert.ok(emailOutboxSrc.includes("redactSecretsInText("), "email-outbox route must sanitize worker errors");

    const origCron = process.env.CRON_SECRET;
    const origAiCron = process.env.AI_INDEXING_CRON_SECRET;
    const origAiEnabled = process.env.AI_INDEXING_ENABLED;

    try {
      // Unconfigured / weak placeholder secret -> 500 on GET and POST
      process.env.CRON_SECRET = "changeme";
      process.env.AI_INDEXING_CRON_SECRET = "short";
      process.env.AI_INDEXING_ENABLED = "true";

      assert.equal((await emailOutboxPost(new Request("https://aipp.org.pk/api/cron/email-outbox", { method: "POST" }))).status, 500);
      assert.equal((await emailOutboxGet(new Request("https://aipp.org.pk/api/cron/email-outbox", { method: "GET" }))).status, 500);
      assert.equal((await aiIndexingPost(new Request("https://aipp.org.pk/api/cron/ai-indexing", { method: "POST" }))).status, 500);
      assert.equal((await aiIndexingGet(new Request("https://aipp.org.pk/api/cron/ai-indexing", { method: "GET" }))).status, 500);
      assert.equal((await publishScheduledPost(new Request("https://aipp.org.pk/api/cron/publish-scheduled", { method: "POST" }))).status, 500);
      assert.equal((await publishScheduledGet(new Request("https://aipp.org.pk/api/cron/publish-scheduled", { method: "GET" }))).status, 500);

      // Configured strong secret -> missing / invalid Bearer rejected 401 on GET and POST
      const strongSecret = "9f8e7d6c5b4a3f2e1d0c9b8a7f6e5d4c3b2a1f0e9d8c7b6a";
      process.env.CRON_SECRET = strongSecret;
      process.env.AI_INDEXING_CRON_SECRET = strongSecret;

      const makeInvalidReq = (url: string, method: "GET" | "POST") =>
        new Request(url, { method, headers: { authorization: "Bearer wrong-token" } });

      assert.equal((await emailOutboxPost(makeInvalidReq("https://aipp.org.pk/api/cron/email-outbox", "POST"))).status, 401);
      assert.equal((await emailOutboxGet(makeInvalidReq("https://aipp.org.pk/api/cron/email-outbox", "GET"))).status, 401);
      assert.equal((await aiIndexingPost(makeInvalidReq("https://aipp.org.pk/api/cron/ai-indexing", "POST"))).status, 401);
      assert.equal((await aiIndexingGet(makeInvalidReq("https://aipp.org.pk/api/cron/ai-indexing", "GET"))).status, 401);
      assert.equal((await publishScheduledPost(makeInvalidReq("https://aipp.org.pk/api/cron/publish-scheduled", "POST"))).status, 401);
      assert.equal((await publishScheduledGet(makeInvalidReq("https://aipp.org.pk/api/cron/publish-scheduled", "GET"))).status, 401);

      // Auth must ALSO reject missing/invalid Bearer 401 when AI_INDEXING_ENABLED is false
      process.env.AI_INDEXING_ENABLED = "false";
      assert.equal((await aiIndexingPost(new Request("https://aipp.org.pk/api/cron/ai-indexing", { method: "POST" }))).status, 401);
      assert.equal((await aiIndexingGet(makeInvalidReq("https://aipp.org.pk/api/cron/ai-indexing", "GET"))).status, 401);
      const authedDisabled = await aiIndexingGet(
        new Request("https://aipp.org.pk/api/cron/ai-indexing", {
          method: "GET",
          headers: { authorization: `Bearer ${strongSecret}` },
        })
      );
      assert.equal(authedDisabled.status, 200);
      assert.equal((await authedDisabled.json()).skipped, true);
    } finally {
      if (origCron === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = origCron;
      if (origAiCron === undefined) delete process.env.AI_INDEXING_CRON_SECRET;
      else process.env.AI_INDEXING_CRON_SECRET = origAiCron;
      if (origAiEnabled === undefined) delete process.env.AI_INDEXING_ENABLED;
      else process.env.AI_INDEXING_ENABLED = origAiEnabled;
    }
  });

  console.log(`\nALL ${passed}/${passed} PHASE 8.9.9 REGRESSION TESTS PASSED!`);
}

runSuite().catch((err) => {
  console.error("Phase 8.9.9 regression suite failed:", err);
  process.exit(1);
});

