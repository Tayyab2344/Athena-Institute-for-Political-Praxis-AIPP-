import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { AdminRole, AdminStatus, ContentStatus, Prisma } from "@prisma/client";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

let sessionCookieName = "aipp_admin_session";

function makeFakeMultipart(sizeBytes: number, filename: string, mimeType: string, cookie: string): Request {
  const boundary = "----P881Boundary" + Math.random().toString(36).slice(2);
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`
  );
  const payload = Buffer.alloc(sizeBytes, 0x41);
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  const body = Buffer.concat([head, payload, tail]);
  return new Request("http://localhost:3000/api/upload", {
    method: "POST",
    headers: {
      "Content-Type": `multipart/form-data; boundary=${boundary}`,
      "Content-Length": String(body.length),
      Origin: "http://localhost:3000",
      Host: "localhost:3000",
      cookie: `${sessionCookieName}=${cookie}`,
    },
    body,
  });
}

async function main() {
  const conn = establishRehearsalDatabaseEnv();
  assert(!conn.url.includes("ep-bitter-haze"), "Refusing to run tests against production database");
  assert(conn.url.includes("ep-young-shape-becmcu09-pooler"), "Tests must target Neon rehearsal-phase810");

  const [
    { prisma },
    rateLimiterMod,
    { processScheduledPerspectives },
    { POST: publishScheduledPost, GET: publishScheduledGet },
    { GET: resolveRedirectGet },
    { POST: uploadPost },
    { GET: healthGet },
    { proxy },
    { resolveRedirect },
    { inspectFile },
    sessionMod,
  ] = await Promise.all([
    import("../src/lib/prisma"),
    import("../src/lib/auth/rate-limiter"),
    import("../src/lib/perspectives/scheduled-worker"),
    import("../src/app/api/cron/publish-scheduled/route"),
    import("../src/app/api/redirects/resolve/route"),
    import("../src/app/api/upload/route"),
    import("../src/app/api/health/route"),
    import("../src/proxy"),
    import("../src/lib/redirects/service"),
    import("../src/lib/security/fileInspection"),
    import("../src/lib/auth/session"),
  ]);
  const { checkRateLimit, getClientIp, getRateLimitSalt, hashClientIdentifier } = rateLimiterMod;
  const { createAdminSession, SESSION_COOKIE_NAME } = sessionMod;
  sessionCookieName = SESSION_COOKIE_NAME;

  console.log("=== PHASE 8.8.1 PRODUCTION CUTOVER BLOCKER REMEDIATION SUITE ===");

  const originalEnv = { ...process.env };
  const mutableEnv = process.env as Record<string, string | undefined>;
  const createdPerspectiveIds: string[] = [];
  const createdRedirectIds: string[] = [];
  let createdSessionToken: string | null = null;
  let createdAdminId: string | null = null;
  let createdTempAdmin = false;

  try {
    delete mutableEnv.TRUSTED_PROXY_HEADER;
    delete mutableEnv.VERCEL;
    mutableEnv.NODE_ENV = "test";
    const devSpoofReq = new Request("http://localhost:3000/api/contact", {
      headers: {
        "cf-connecting-ip": "198.51.100.77",
        "x-forwarded-for": "203.0.113.5",
        "x-vercel-forwarded-for": "192.0.2.44",
      },
    });
    assert.equal(getClientIp(devSpoofReq), "127.0.0.1");
    console.log("[PASS] Priority 1.1: Ignores spoofed cf-connecting-ip, x-forwarded-for, and x-vercel-forwarded-for off-Vercel");

    mutableEnv.NODE_ENV = "production";
    mutableEnv.RATE_LIMIT_SALT = originalEnv.RATE_LIMIT_SALT;
    const prodDirectReq1 = new Request("https://aipp.org.pk/api/contact", {
      headers: { "cf-connecting-ip": "198.51.100.1" },
    });
    const prodDirectReq2 = new Request("https://aipp.org.pk/api/contact", {
      headers: { "cf-connecting-ip": "198.51.100.2" },
    });
    assert.equal(getClientIp(prodDirectReq1), "direct_connection");
    assert.equal(
      hashClientIdentifier(getClientIp(prodDirectReq1)),
      hashClientIdentifier(getClientIp(prodDirectReq2))
    );
    console.log("[PASS] Priority 1.2: Unconfigured production falls back to shared direct_connection bucket (non-rotatable)");

    mutableEnv.VERCEL = "1";
    const vercelLegitReq = new Request("https://aipp.org.pk/api/contact", {
      headers: {
        "x-vercel-forwarded-for": "203.0.113.99",
        "cf-connecting-ip": "198.51.100.10",
        "x-forwarded-for": "198.51.100.11",
      },
    });
    const vercelSpoofRotateReq = new Request("https://aipp.org.pk/api/contact", {
      headers: {
        "x-vercel-forwarded-for": "203.0.113.99",
        "cf-connecting-ip": "198.51.100.222",
        "x-forwarded-for": "198.51.100.223",
      },
    });
    assert.equal(getClientIp(vercelLegitReq), "203.0.113.99");
    assert.equal(
      hashClientIdentifier(getClientIp(vercelLegitReq)),
      hashClientIdentifier(getClientIp(vercelSpoofRotateReq))
    );

    const vercelMissingEdgeHeader = new Request("https://aipp.org.pk/api/contact", {
      headers: { "cf-connecting-ip": "198.51.100.77" },
    });
    assert.equal(getClientIp(vercelMissingEdgeHeader), "untrusted_proxy_connection");
    console.log("[PASS] Priority 1.3: VERCEL=1 trusts x-vercel-forwarded-for exclusively and blocks spoofed bucket rotation");

    delete mutableEnv.VERCEL;
    mutableEnv.TRUSTED_PROXY_HEADER = "x-forwarded-for";
    mutableEnv.TRUSTED_PROXY_HOPS = "1";
    const multiHopReq = new Request("https://aipp.org.pk/api/contact", {
      headers: { "x-forwarded-for": "198.51.100.1, 203.0.113.88" },
    });
    assert.equal(getClientIp(multiHopReq), "203.0.113.88");
    mutableEnv.TRUSTED_PROXY_HEADER = "malicious-custom-header";
    assert.equal(
      getClientIp(new Request("https://aipp.org.pk/api/contact", { headers: { "malicious-custom-header": "1.1.1.1" } })),
      "untrusted_proxy_connection"
    );
    delete mutableEnv.TRUSTED_PROXY_HEADER;
    delete mutableEnv.TRUSTED_PROXY_HOPS;
    console.log("[PASS] Priority 1.4: Explicit allowlist + rightmost TRUSTED_PROXY_HOPS extraction works cleanly");

    mutableEnv.NODE_ENV = "production";
    delete mutableEnv.RATE_LIMIT_SALT;
    assert.throws(() => getRateLimitSalt(), /RATE_LIMIT_SALT/);
    mutableEnv.RATE_LIMIT_SALT = "too_short_salt";
    assert.throws(() => getRateLimitSalt(), /RATE_LIMIT_SALT/);
    mutableEnv.RATE_LIMIT_SALT = "replace_with_64_char_hex_random_salt_in_production";
    assert.throws(() => getRateLimitSalt(), /RATE_LIMIT_SALT/);
    mutableEnv.RATE_LIMIT_SALT = "a".repeat(40);
    assert.throws(() => getRateLimitSalt(), /RATE_LIMIT_SALT/);
    mutableEnv.RATE_LIMIT_SALT = "c7d4b3a91e8f02d45a9b6c7d8e9f0123456789abcdef0123";
    assert.equal(getRateLimitSalt().length, 48);

    mutableEnv.NODE_ENV = "test";
    delete mutableEnv.RATE_LIMIT_SALT;
    const ephemeral1 = getRateLimitSalt();
    const ephemeral2 = getRateLimitSalt();
    assert(ephemeral1.length >= 32 && ephemeral1 === ephemeral2);
    assert.notEqual(ephemeral1, "aipp_security_privacy_salt_2026");

    const rlRes = await checkRateLimit("p881_test_rate_limit_key", 5, 60);
    assert(rlRes.allowed === true && typeof rlRes.points === "number");
    await prisma.rateLimitRecord.deleteMany({
      where: {
        keyHash: {
          equals: (await import("crypto")).createHash("sha256").update(`rl:p881_test_rate_limit_key:${ephemeral1}`).digest("hex"),
        },
      },
    });
    console.log("[PASS] Priority 1.5: Production enforces >=32 char non-placeholder RATE_LIMIT_SALT; dev uses cached CSPRNG");

    mutableEnv.RATE_LIMIT_SALT = originalEnv.RATE_LIMIT_SALT;
    mutableEnv.CRON_SECRET = originalEnv.CRON_SECRET;

    const unauthCron = await publishScheduledPost(
      new Request("http://localhost:3000/api/cron/publish-scheduled", { method: "POST" })
    );
    assert.equal(unauthCron.status, 401);

    const wrongCron = await publishScheduledGet(
      new Request("http://localhost:3000/api/cron/publish-scheduled", {
        method: "GET",
        headers: { Authorization: "Bearer wrong_secret_value_12345678901234567890" },
      })
    );
    assert.equal(wrongCron.status, 401);

    const savedCron = process.env.CRON_SECRET;
    mutableEnv.CRON_SECRET = "short";
    const badCfgCron = await publishScheduledPost(
      new Request("http://localhost:3000/api/cron/publish-scheduled", {
        method: "POST",
        headers: { Authorization: "Bearer short" },
      })
    );
    assert.equal(badCfgCron.status, 500);
    mutableEnv.CRON_SECRET = savedCron;
    console.log("[PASS] Priority 2.1: /api/cron/publish-scheduled rejects unauthenticated (401) and misconfigured secret (500)");

    const nowMs = Date.now();
    const suffix = nowMs.toString(36);
    const duePsp = await prisma.perspective.create({
      data: {
        title: `P881 Due Scheduled ${suffix}`,
        slug: `p881-due-${suffix}`,
        excerpt: "Temporary due scheduled test perspective.",
        contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Due perspective content for test." }] }] } as Prisma.InputJsonValue,
        status: ContentStatus.DRAFT,
        scheduledAt: new Date(nowMs - 60_000),
      },
    });
    createdPerspectiveIds.push(duePsp.id);

    const stalePsp = await prisma.perspective.create({
      data: {
        title: `P881 Stale Lease ${suffix}`,
        slug: `p881-stale-${suffix}`,
        excerpt: "Temporary stale lease scheduled test perspective.",
        contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Stale lease content." }] }] } as Prisma.InputJsonValue,
        status: ContentStatus.DRAFT,
        scheduledAt: new Date(nowMs - 120_000),
        publishingClaimedAt: new Date(nowMs - 10 * 60_000),
        publishingWorkerId: "crashed-worker-id",
      },
    });
    createdPerspectiveIds.push(stalePsp.id);

    const futurePsp = await prisma.perspective.create({
      data: {
        title: `P881 Future Embargo ${suffix}`,
        slug: `p881-future-${suffix}`,
        excerpt: "Temporary future embargo test perspective.",
        contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Future embargo content." }] }] } as Prisma.InputJsonValue,
        status: ContentStatus.DRAFT,
        scheduledAt: new Date(nowMs + 3_600_000),
      },
    });
    createdPerspectiveIds.push(futurePsp.id);

    const terminalPsp = await prisma.perspective.create({
      data: {
        title: `P881 Terminal Attempts ${suffix}`,
        slug: `p881-terminal-${suffix}`,
        excerpt: "Temporary terminal attempts test perspective.",
        contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Terminal failure test." }] }] } as Prisma.InputJsonValue,
        status: ContentStatus.DRAFT,
        scheduledAt: new Date(nowMs - 120_000),
        publishAttempts: 5,
        lastPublishError: "Simulated prior failure",
      },
    });
    createdPerspectiveIds.push(terminalPsp.id);

    const { clearAiConfigCache } = await import("../src/lib/ai/config/env");
    const prevIdxEnabled = process.env.AI_INDEXING_ENABLED;
    process.env.AI_INDEXING_ENABLED = "true";
    clearAiConfigCache();
    let cronPayload: { ok: boolean; published: number; publishedIds: string[]; terminalSkipped: number };
    try {
      const validCronRes = await publishScheduledPost(
        new Request("http://localhost:3000/api/cron/publish-scheduled?limit=10", {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
        })
      );
      assert.equal(validCronRes.status, 200);
      cronPayload = await validCronRes.json();
    } finally {
      if (prevIdxEnabled === undefined) delete process.env.AI_INDEXING_ENABLED;
      else process.env.AI_INDEXING_ENABLED = prevIdxEnabled;
      clearAiConfigCache();
    }
    assert.equal(cronPayload.ok, true);
    assert(cronPayload.published >= 2);
    assert(cronPayload.publishedIds.includes(duePsp.id));
    assert(cronPayload.publishedIds.includes(stalePsp.id));
    assert(!cronPayload.publishedIds.includes(futurePsp.id));
    assert(!cronPayload.publishedIds.includes(terminalPsp.id));
    assert(cronPayload.terminalSkipped >= 1);

    const [dueCheck, staleCheck, futureCheck, terminalCheck, indexingCount] = await Promise.all([
      prisma.perspective.findUnique({ where: { id: duePsp.id } }),
      prisma.perspective.findUnique({ where: { id: stalePsp.id } }),
      prisma.perspective.findUnique({ where: { id: futurePsp.id } }),
      prisma.perspective.findUnique({ where: { id: terminalPsp.id } }),
      prisma.aiIndexingTask.count({
        where: { entityType: "PERSPECTIVE", entityId: { in: [duePsp.id, stalePsp.id] } },
      }),
    ]);

    assert.equal(dueCheck?.status, ContentStatus.PUBLISHED);
    assert(dueCheck?.publishedAt !== null);
    assert.equal(dueCheck?.scheduledAt, null);
    assert.equal(dueCheck?.publishingWorkerId, null);
    assert.equal(staleCheck?.status, ContentStatus.PUBLISHED);
    assert.equal(futureCheck?.status, ContentStatus.DRAFT);
    assert.equal(terminalCheck?.status, ContentStatus.DRAFT);
    assert.equal(indexingCount, 2);

    const secondPass = await processScheduledPerspectives(10);
    assert(!secondPass.publishedIds.includes(duePsp.id));
    console.log("[PASS] Priority 2.2: Scheduled publishing publishes due & stale-lease perspectives atomically, skips future/terminal rows, and enqueues AI sync");

    const testRulePath = `/p881-legacy-${suffix}`;
    const createdRule = await prisma.redirectRule.create({
      data: {
        sourcePath: testRulePath,
        destination: "/about",
        statusCode: 301,
        isActive: true,
      },
    });
    createdRedirectIds.push(createdRule.id);

    const proxyRes = await proxy(new NextRequest(`http://localhost:3000${testRulePath}`));
    assert.equal(proxyRes.status, 301);
    assert.equal(proxyRes.headers.get("location"), "http://localhost:3000/about");

    const hitCheckedRule = await prisma.redirectRule.findUnique({ where: { id: createdRule.id } });
    assert((hitCheckedRule?.hitCount ?? 0) >= 1);

    const anonResolve = await resolveRedirectGet(
      new NextRequest(`http://localhost:3000/api/redirects/resolve?path=${encodeURIComponent(testRulePath)}`)
    );
    assert.equal(anonResolve.status, 401);

    const badSecretResolve = await resolveRedirectGet(
      new NextRequest(`http://localhost:3000/api/redirects/resolve?path=${encodeURIComponent(testRulePath)}`, {
        headers: { "x-internal-redirect-secret": "invalid_secret_value" },
      })
    );
    assert.equal(badSecretResolve.status, 401);

    const validSecretResolve = await resolveRedirectGet(
      new NextRequest(`http://localhost:3000/api/redirects/resolve?path=${encodeURIComponent(testRulePath)}`, {
        headers: {
          "x-internal-redirect-secret":
            (process.env.REDIRECT_RESOLVE_SECRET || process.env.CRON_SECRET || "").trim(),
        },
      })
    );
    assert.equal(validSecretResolve.status, 200);
    const resolvedJson = await validSecretResolve.json();
    assert.equal(resolvedJson.destination, "/about");
    assert(validSecretResolve.headers.get("cache-control")?.includes("no-store"));

    const evilRule = await prisma.redirectRule.create({
      data: {
        sourcePath: `/p881-evil-${suffix}`,
        destination: "javascript:alert(1)",
        statusCode: 301,
        isActive: true,
      },
    });
    createdRedirectIds.push(evilRule.id);
    const evilResolved = await resolveRedirect(`/p881-evil-${suffix}`);
    assert.equal(evilResolved, null);
    console.log("[PASS] Priority 3: Direct proxy redirect works without self-fetch, tracks hits, blocks anonymous /api/redirects/resolve (401), and blocks unsafe destinations");

    let adminUser = await prisma.adminUser.findFirst({
      where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE },
    });
    if (!adminUser) {
      adminUser = await prisma.adminUser.create({
        data: {
          email: `p881-admin-${suffix}@test.local`,
          name: "P881 Admin",
          passwordHash: "not_used_for_token_auth",
          role: AdminRole.SUPER_ADMIN,
          status: AdminStatus.ACTIVE,
        },
      });
      createdAdminId = adminUser.id;
      createdTempAdmin = true;
    }

    const session = await createAdminSession(adminUser.id);
    createdSessionToken = session.rawToken;

    const headerOverloadReq = new Request("http://localhost:3000/api/upload", {
      method: "POST",
      headers: {
        "Content-Type": "multipart/form-data; boundary=----Fake",
        "Content-Length": String(5 * 1024 * 1024),
        Origin: "http://localhost:3000",
        Host: "localhost:3000",
        cookie: `${SESSION_COOKIE_NAME}=${createdSessionToken}`,
      },
      body: "stub",
    });
    const headerOverloadRes = await uploadPost(headerOverloadReq);
    assert.equal(headerOverloadRes.status, 413);

    const oversizedMultipartReq = makeFakeMultipart(
      4 * 1024 * 1024 + 512,
      "huge-report.pdf",
      "application/pdf",
      createdSessionToken
    );
    const oversizedMultipartRes = await uploadPost(oversizedMultipartReq);
    assert.equal(oversizedMultipartRes.status, 413);
    const oversizedData = await oversizedMultipartRes.json();
    assert(oversizedData.error.includes("direct-to-Cloudinary"));

    const emptyFileReq = makeFakeMultipart(0, "empty.pdf", "application/pdf", createdSessionToken);
    const emptyFileRes = await uploadPost(emptyFileReq);
    assert.equal(emptyFileRes.status, 400);

    const oversizeInspect = inspectFile(
      Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(25 * 1024 * 1024 + 100)]),
      "large.pdf",
      "application/pdf"
    );
    assert.equal(oversizeInspect.valid, false);
    assert(oversizeInspect.error?.includes("25MB"));
    console.log("[PASS] Priority 4: /api/upload enforces Content-Length & file.size 4 MB serverless ceiling (413) pre-arrayBuffer while preserving inspectFile limits");

    const healthRes = await healthGet();
    assert.equal(healthRes.status, 200);
    assert(healthRes.headers.get("cache-control")?.includes("no-store"));
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, "ok");
    assert.equal(healthJson.app, "up");
    assert.equal(healthJson.database?.status, "up");
    assert(typeof healthJson.database?.latencyMs === "number" && healthJson.database.latencyMs >= 0);
    const serializedHealth = JSON.stringify(healthJson);
    assert(!serializedHealth.includes("postgresql://"));
    assert(!serializedHealth.includes(process.env.CRON_SECRET || "NEVER"));
    assert(!serializedHealth.includes(process.env.GEMINI_API_KEY || "NEVER"));
    console.log(`[PASS] Priority 5: GET /api/health healthy (200, db latency ${healthJson.database.latencyMs}ms, zero secrets exposed)`);

    console.log("=== ALL PHASE 8.8.1 REMEDIATION ASSERTIONS PASSED ===");
  } finally {
    if (createdSessionToken) {
      await prisma.adminSession
        .deleteMany({
          where: {
            tokenHash: (await import("crypto")).createHash("sha256").update(createdSessionToken).digest("hex"),
          },
        })
        .catch(() => { });
    }
    if (createdPerspectiveIds.length > 0) {
      await prisma.aiIndexingTask
        .deleteMany({
          where: { entityType: "PERSPECTIVE", entityId: { in: createdPerspectiveIds } },
        })
        .catch(() => { });
      await prisma.perspective
        .deleteMany({
          where: { id: { in: createdPerspectiveIds } },
        })
        .catch(() => { });
    }
    if (createdRedirectIds.length > 0) {
      await prisma.redirectRule
        .deleteMany({
          where: { id: { in: createdRedirectIds } },
        })
        .catch(() => { });
    }
    if (createdTempAdmin && createdAdminId) {
      await prisma.adminUser.delete({ where: { id: createdAdminId } }).catch(() => { });
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("[FAIL] Phase 8.8.1 suite failed:", err);
  process.exit(1);
});
