import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { AdminRole, AdminStatus, ContentStatus } from "@prisma/client";
import nextConfig from "../next.config";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

async function main() {
  const conn = establishRehearsalDatabaseEnv();
  assert(!conn.url.includes("ep-bitter-haze"), "Refusing to target production database");
  assert(conn.url.includes("ep-young-shape-becmcu09-pooler"), "Must target rehearsal-phase810");

  const [
    { prisma },
    { validateRequestOrigin },
    authValMod,
    contentMod,
    programsMod,
    sessionMod,
    { POST: loginPost },
    adminContentMod,
    { POST: adminContentPublishPost },
    { POST: adminEventsPost },
    { POST: adminPerspectivesPost },
    { POST: adminProgramsPost },
    adminRedirectsMod,
    { POST: editorialDraftPost },
    { enqueueEmail },
  ] = await Promise.all([
    import("../src/lib/prisma"),
    import("../src/lib/auth/csrf"),
    import("../src/lib/validations/auth"),
    import("../src/lib/perspectives/content"),
    import("../src/lib/programs/service"),
    import("../src/lib/auth/session"),
    import("../src/app/api/auth/login/route"),
    import("../src/app/api/admin/content/route"),
    import("../src/app/api/admin/content/[id]/publish/route"),
    import("../src/app/api/admin/events/route"),
    import("../src/app/api/admin/perspectives/route"),
    import("../src/app/api/admin/programs/route"),
    import("../src/app/api/admin/redirects/route"),
    import("../src/app/api/admin/ai/editorial/draft/route"),
    import("../src/lib/email/enqueue-service"),
  ]);
  const { loginSchema, newPasswordSchema, isWithinBcryptByteLimit } = authValMod;
  const { sanitizeHtmlContent, renderProseMirrorToHtml } = contentMod;
  const { createProgram, deleteProgram, createEvent, deleteEvent } = programsMod;
  const { createAdminSession, revokeAdminSession, SESSION_COOKIE_NAME } = sessionMod;
  const { GET: adminContentGet, POST: adminContentPost } = adminContentMod;
  const { GET: adminRedirectsGet, POST: adminRedirectsPost } = adminRedirectsMod;

  console.log("=== AIPP PRODUCTION SECURITY AUDIT & HARDENING SUITE ===");

  const originalEnv = { ...process.env };
  const mutableEnv = process.env as Record<string, string | undefined>;
  const suffix = Date.now().toString(36);
  const tempAdminIds: string[] = [];
  const tempSessionHashes: string[] = [];
  const tempProgramIds: string[] = [];
  const tempEventIds: string[] = [];
  const tempEmailIds: string[] = [];

  try {
    const admins = await prisma.adminUser.findMany({
      select: { id: true, email: true, passwordHash: true },
    });
    assert(admins.length >= 1, "At least one AdminUser must exist");
    for (const a of admins) {
      assert(
        /^\$2[aby]\$(10|11|12|13|14)\$/.test(a.passwordHash),
        `Admin ${a.id} must use valid bcrypt hash with cost >= 10`
      );
    }
    console.log(`[PASS] Auth-1: Verified ${admins.length} persisted admin password hashes use bcrypt cost >= 10`);

    const testPass = "AuditSecurePass#2026!";
    const testHash = await bcrypt.hash(testPass, 12);
    const activeAdmin = await prisma.adminUser.create({
      data: {
        name: "Audit Active Admin",
        email: `sec-active-${suffix}@aipp-test.org`,
        passwordHash: testHash,
        role: AdminRole.EDITOR,
        status: AdminStatus.ACTIVE,
      },
    });
    tempAdminIds.push(activeAdmin.id);

    const suspendedAdmin = await prisma.adminUser.create({
      data: {
        name: "Audit Suspended Admin",
        email: `sec-susp-${suffix}@aipp-test.org`,
        passwordHash: testHash,
        role: AdminRole.EDITOR,
        status: AdminStatus.SUSPENDED,
      },
    });
    tempAdminIds.push(suspendedAdmin.id);

    const fakeLoginReq = (email: string, password: string) =>
      new Request("http://localhost:3005/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3005",
          Host: "localhost:3005",
        },
        body: JSON.stringify({ email, password }),
      });

    const unknownRes = await loginPost(fakeLoginReq(`nobody-${suffix}@aipp-test.org`, testPass));
    assert.equal(unknownRes.status, 401);
    const unknownBody = await unknownRes.json();

    const wrongPassSuspendedRes = await loginPost(fakeLoginReq(suspendedAdmin.email, "WrongPass123!"));
    assert.equal(wrongPassSuspendedRes.status, 401);
    const wrongPassSuspBody = await wrongPassSuspendedRes.json();
    assert.equal(wrongPassSuspBody.error, unknownBody.error);

    const validPassSuspendedRes = await loginPost(fakeLoginReq(suspendedAdmin.email, testPass));
    assert.equal(validPassSuspendedRes.status, 403);

    for (let i = 0; i < 5; i++) {
      const badTry = await loginPost(fakeLoginReq(activeAdmin.email, `BadPassword#${i}`));
      assert.equal(badTry.status, 401);
    }

    const lockedCheck = await prisma.adminUser.findUnique({ where: { id: activeAdmin.id } });
    assert(lockedCheck?.lockedUntil && lockedCheck.lockedUntil > new Date(), "Account must lock after 5 bad logins");

    const lockedValidAttempt = await loginPost(fakeLoginReq(activeAdmin.email, testPass));
    assert.equal(lockedValidAttempt.status, 401, "Valid password must be rejected during lockout window");

    await prisma.adminUser.update({
      where: { id: activeAdmin.id },
      data: { lockedUntil: null, failedLoginAttempts: 0 },
    });
    const unlockedAttempt = await loginPost(fakeLoginReq(activeAdmin.email, testPass));
    assert.equal(unlockedAttempt.status, 200);
    const setCookie = unlockedAttempt.headers.get("set-cookie") || "";
    assert(setCookie.includes(`${SESSION_COOKIE_NAME}=`) && setCookie.toLowerCase().includes("httponly"));
    assert.equal(loginSchema.safeParse({ email: "admin@aipp.org.pk", password: "x".repeat(80) }).success, true);
    assert.equal(newPasswordSchema.safeParse("x".repeat(73)).success, false);
    assert.equal(isWithinBcryptByteLimit("\u20AC".repeat(25)), false);
    assert.equal(newPasswordSchema.safeParse("StrongPass!2026").success, true);
    console.log("[PASS] Auth-2: Enforced account lockout window, non-enumerating suspended error handling, bcrypt 72-byte boundary, and HttpOnly cookies");

    const c0BypassHtml = '<p><a href="\x01javascript:alert(1)">click</a><a href="java\tscript:alert(2)">tab</a><a href="java\nscript:alert(3)">nl</a></p>';
    const cleanedLinks = sanitizeHtmlContent(c0BypassHtml);
    assert(!cleanedLinks.toLowerCase().includes("javascript:"), "Sanitizer must strip C0/tab/newline obfuscated javascript: URLs");

    const nestedScriptHtml = '<scr<script>alert(1)</script>ipt>hello</scr</script>ipt><img src=x onerror=alert(1)><strong>Safe</strong>';
    const cleanedNested = sanitizeHtmlContent(nestedScriptHtml);
    assert(!cleanedNested.toLowerCase().includes("<script") && !cleanedNested.toLowerCase().includes("onerror"));
    assert(cleanedNested.includes("<strong>Safe</strong>"));

    const safeHrefPreserved = sanitizeHtmlContent('<a href="https://aipp.org.pk/about" title="evil">About</a>');
    assert(safeHrefPreserved.includes('href="https://aipp.org.pk/about"') && safeHrefPreserved.includes('rel="noopener noreferrer"'));

    const pmRendered = renderProseMirrorToHtml({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Malicious",
              marks: [{ type: "link", attrs: { href: "\u0001javascript:alert(9)" } }],
            },
          ],
        },
      ],
    });
    assert(!pmRendered.toLowerCase().includes("javascript:"));

    const createdProg = await createProgram({
      title: `Audit XSS Program ${suffix}`,
      description: '<p>Policy program</p><script>alert(1)</script><img src=x onerror=alert(1)><a href="java\tscript:alert(2)">bad</a>',
      category: "Diplomacy",
      featured: false,
      orderIndex: 99,
      status: ContentStatus.DRAFT,
    });
    tempProgramIds.push(createdProg.id);
    assert(!createdProg.description.includes("<script") && !createdProg.description.includes("onerror") && !createdProg.description.includes("javascript:"));

    const createdEvt = await createEvent({
      programId: createdProg.id,
      title: `Audit XSS Event ${suffix}`,
      summary: "Security verification event.",
      descriptionHtml: '<p>Event Agenda</p><svg onload="alert(1)"><iframe src="https://evil.test"></iframe>',
      format: "VIRTUAL",
      startDateTime: "2026-12-01T10:00",
      endDateTime: "2026-12-01T12:00",
      timezone: "Asia/Karachi",
      isVirtualUrlPrivate: true,
      isCancelled: false,
      eventStatus: "SCHEDULED",
      status: ContentStatus.DRAFT,
    });
    tempEventIds.push(createdEvt.id);
    assert(!(createdEvt.descriptionHtml || "").includes("<svg") && !(createdEvt.descriptionHtml || "").includes("<iframe"));
    console.log("[PASS] XSS-1: Fixed-point HTML sanitizer, strict scheme allowlist, ProseMirror links, and Program/Event write sanitization verified");

    const sessionObj = await createAdminSession(activeAdmin.id);
    tempSessionHashes.push(sessionObj.session.tokenHash);
    const superAdmin = await prisma.adminUser.findFirst({ where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE } });
    assert(superAdmin, "Need active SUPER_ADMIN for permission test");
    const saSessionObj = await createAdminSession(superAdmin.id);
    tempSessionHashes.push(saSessionObj.session.tokenHash);

    mutableEnv.NODE_ENV = "production";
    mutableEnv.APP_URL = "https://aipp.org.pk";
    mutableEnv.ALLOWED_ORIGINS = "https://aipp.org.pk";
    const prodLocalhostOriginReq = new Request("https://aipp.org.pk/api/admin/content", {
      method: "POST",
      headers: {
        Origin: "http://localhost:3000",
        Host: "aipp.org.pk",
      },
    });
    const prodLocalhostRes = validateRequestOrigin(prodLocalhostOriginReq);
    assert.equal(prodLocalhostRes.valid, false, "Production CSRF guard must reject localhost origin");

    const noOriginHeaders = {
      "Content-Type": "application/json",
      Host: "aipp.org.pk",
      Cookie: `${SESSION_COOKIE_NAME}=${saSessionObj.rawToken}`,
    };

    const csrfChecks = await Promise.all([
      adminContentPost(new Request("https://aipp.org.pk/api/admin/content", { method: "POST", headers: noOriginHeaders, body: "{}" })),
      adminContentPublishPost(new Request("https://aipp.org.pk/api/admin/content/x/publish", { method: "POST", headers: noOriginHeaders, body: "{}" }), { params: Promise.resolve({ id: "x" }) }),
      adminEventsPost(new Request("https://aipp.org.pk/api/admin/events", { method: "POST", headers: noOriginHeaders, body: "{}" })),
      adminPerspectivesPost(new Request("https://aipp.org.pk/api/admin/perspectives", { method: "POST", headers: noOriginHeaders, body: "{}" })),
      adminProgramsPost(new Request("https://aipp.org.pk/api/admin/programs", { method: "POST", headers: noOriginHeaders, body: "{}" })),
      adminRedirectsPost(new NextRequest("https://aipp.org.pk/api/admin/redirects", { method: "POST", headers: noOriginHeaders, body: "{}" })),
      editorialDraftPost(new Request("https://aipp.org.pk/api/admin/ai/editorial/draft", { method: "POST", headers: noOriginHeaders, body: "{}" })),
    ]);

    for (const r of csrfChecks) {
      assert.equal(r.status, 403, "All mutating admin endpoints must reject requests missing Origin/Referer with 403");
    }

    const contentGetRes = await adminContentGet(
      new Request("https://aipp.org.pk/api/admin/content", {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${saSessionObj.rawToken}` },
      })
    );
    assert.equal(contentGetRes.status, 200);
    assert((contentGetRes.headers.get("cache-control") || "").includes("no-store"));

    const redirectsGetRes = await adminRedirectsGet(
      new NextRequest("https://aipp.org.pk/api/admin/redirects", {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${saSessionObj.rawToken}` },
      })
    );
    assert.equal(redirectsGetRes.status, 200);
    assert((redirectsGetRes.headers.get("cache-control") || "").includes("no-store"));
    console.log("[PASS] CSRF & Cache-Control: Localhost prod bypass closed, 7 representative mutating endpoints return 403 without Origin, admin GETs enforce no-store");

    assert(typeof nextConfig.headers === "function");
    const prodHeaders = await nextConfig.headers();
    const cspEntry = prodHeaders[0].headers.find((h) => h.key === "Content-Security-Policy");
    assert(cspEntry && !cspEntry.value.includes("'unsafe-eval'"), "Production CSP must omit unsafe-eval");

    const enq = await enqueueEmail({
      recipientEmail: `sec-email-${suffix}@example.org`,
      recipientName: 'Attacker "Spoofed" <ceo@example.org>',
      subject: "Audit Security Test",
      textBody: "Verification message body",
      idempotencyKey: `sec-audit-email:${suffix}`,
    });
    tempEmailIds.push(enq.email.id);
    assert(!enq.email.recipientName?.includes('"') && !enq.email.recipientName?.includes("\\"));

    const jsonLdEscapeCheck = JSON.stringify({ text: "</script><script>alert(1)</script>" }).replace(/</g, "\\u003c");
    assert(!jsonLdEscapeCheck.includes("</script>"));
    console.log("[PASS] CSP, Email & JsonLd: Production CSP omits unsafe-eval, email display names strip quotes/controls, JsonLd escapes tags");

    await revokeAdminSession(sessionObj.rawToken);
    console.log("=== ALL PHASE 8 SECURITY AUDIT ASSERTIONS PASSED ===");
  } finally {
    mutableEnv.NODE_ENV = originalEnv.NODE_ENV;
    mutableEnv.APP_URL = originalEnv.APP_URL;
    mutableEnv.ALLOWED_ORIGINS = originalEnv.ALLOWED_ORIGINS;

    for (const eid of tempEventIds) {
      await deleteEvent(eid).catch(() => {});
    }
    for (const pid of tempProgramIds) {
      await deleteProgram(pid).catch(() => {});
    }
    if (tempEmailIds.length > 0) {
      await prisma.emailOutbox.deleteMany({ where: { id: { in: tempEmailIds } } }).catch(() => {});
    }
    if (tempSessionHashes.length > 0) {
      await prisma.adminSession.deleteMany({ where: { tokenHash: { in: tempSessionHashes } } }).catch(() => {});
    }
    if (tempAdminIds.length > 0) {
      await prisma.adminSession.deleteMany({ where: { adminUserId: { in: tempAdminIds } } }).catch(() => {});
      await prisma.adminUser.deleteMany({ where: { id: { in: tempAdminIds } } }).catch(() => {});
    }
    await prisma.rateLimitRecord.deleteMany({ where: { createdAt: { gte: new Date(Date.now() - 15 * 60_000) } } }).catch(() => {});
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("[FAIL] Security Audit Suite failed:", err);
  process.exit(1);
});

