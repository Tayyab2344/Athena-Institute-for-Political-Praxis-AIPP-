import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { AdminRole, AdminStatus } from "@prisma/client";
import { evaluateAdminLayoutGuard } from "../src/lib/auth/adminLayoutGuard";
import {
  detectEditorialFieldConflicts,
  htmlToSimpleProseMirrorDoc,
  normalizeComparableValue
} from "../src/lib/ai/client/editorialClient";

async function runTests() {
  const { establishRehearsalDatabaseEnv } = await import("../scripts/phase8-safety-guard");
  const conn = establishRehearsalDatabaseEnv();
  const [{ prisma }, { hasPermission }, { createAdminSession, SESSION_COOKIE_NAME }, { GET: getAuthMe }] =
    await Promise.all([
      import("../src/lib/prisma"),
      import("../src/lib/auth/permissions"),
      import("../src/lib/auth/session"),
      import("../src/app/api/auth/me/route"),
    ]);
  assert.equal(conn.host, "ep-young-shape-becmcu09-pooler.c-9.us-east-2.aws.neon.tech");

  console.log("=== Phase 8.6.5 Admin Editorial UI & Auth Redirect Regression Suite ===");

  const sampleUser = {
    id: "adm_01",
    name: "Editor User",
    email: "editor@aipp.org.pk",
    role: AdminRole.EDITOR,
    status: AdminStatus.ACTIVE,
    lastLoginAt: null,
    createdAt: new Date()
  };

  assert.deepEqual(
    evaluateAdminLayoutGuard({ currentPath: "/admin/login", user: null }),
    { action: "BYPASS_LOGIN" }
  );
  assert.deepEqual(
    evaluateAdminLayoutGuard({ currentPath: "/admin/login/", user: null }),
    { action: "BYPASS_LOGIN" }
  );
  assert.deepEqual(
    evaluateAdminLayoutGuard({ currentPath: "/admin", user: null }),
    { action: "REDIRECT", destination: "/admin/login?from=%2Fadmin" }
  );
  assert.deepEqual(
    evaluateAdminLayoutGuard({ currentPath: "/admin/perspectives/new", user: null }),
    { action: "REDIRECT", destination: "/admin/login?from=%2Fadmin%2Fperspectives%2Fnew" }
  );
  assert.deepEqual(
    evaluateAdminLayoutGuard({
      currentPath: "/admin",
      user: { ...sampleUser, status: AdminStatus.SUSPENDED }
    }),
    { action: "REDIRECT", destination: "/admin/login?error=account_unavailable" }
  );
  const allowed = evaluateAdminLayoutGuard({ currentPath: "/admin", user: sampleUser });
  assert.equal(allowed.action, "ALLOW");

  const proxySrc = readFileSync(path.resolve(process.cwd(), "src/proxy.ts"), "utf8");
  assert.ok(proxySrc.includes('requestHeaders.set("x-admin-path", pathname)'), "proxy.ts must forward x-admin-path for /admin/*");

  assert.equal(hasPermission(AdminRole.SUPER_ADMIN, "use_editorial_ai"), true);
  assert.equal(hasPermission(AdminRole.EDITOR, "use_editorial_ai"), true);
  assert.equal(hasPermission(AdminRole.INQUIRY_MANAGER, "use_editorial_ai"), false);
  assert.equal(hasPermission(AdminRole.INQUIRY_MANAGER, "manage_perspectives"), false);
  assert.equal(hasPermission(AdminRole.INQUIRY_MANAGER, "manage_programs"), false);
  assert.equal(hasPermission(AdminRole.INQUIRY_MANAGER, "manage_events"), false);
  assert.equal(hasPermission(AdminRole.INQUIRY_MANAGER, "manage_publications"), false);
  console.log("[Test 1] Admin Login Redirect Fix, Suspended Account Guard & RBAC Matrix: PASS");

  const ts = Date.now();
  const pwHash = await bcrypt.hash("SyntheticUi#865", 4);
  const userIds: string[] = [];
  const tokenHashes: string[] = [];

  try {
    const editor = await prisma.adminUser.create({
      data: {
        name: "UI Regression Editor",
        email: `p865-ed-${ts}@aipp-test.org`,
        passwordHash: pwHash,
        role: AdminRole.EDITOR,
        status: AdminStatus.ACTIVE
      }
    });
    const inquiryMgr = await prisma.adminUser.create({
      data: {
        name: "UI Regression InquiryMgr",
        email: `p865-im-${ts}@aipp-test.org`,
        passwordHash: pwHash,
        role: AdminRole.INQUIRY_MANAGER,
        status: AdminStatus.ACTIVE
      }
    });
    userIds.push(editor.id, inquiryMgr.id);

    const edSess = await createAdminSession(editor.id);
    const imSess = await createAdminSession(inquiryMgr.id);
    tokenHashes.push(edSess.session.tokenHash, imSess.session.tokenHash);

    const edMe = await getAuthMe(
      new Request("http://localhost:3005/api/auth/me", {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${edSess.rawToken}` }
      })
    );
    assert.equal(edMe.status, 200);
    const edJson = await edMe.json();
    assert.equal(edJson.permissions.use_editorial_ai, true);

    const imMe = await getAuthMe(
      new Request("http://localhost:3005/api/auth/me", {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${imSess.rawToken}` }
      })
    );
    assert.equal(imMe.status, 200);
    const imJson = await imMe.json();
    assert.equal(imJson.permissions.use_editorial_ai, false);
    console.log("[Test 2] Session /api/auth/me Editorial AI Permission Exposure: PASS");
  } finally {
    if (tokenHashes.length > 0) {
      await prisma.adminSession.deleteMany({ where: { tokenHash: { in: tokenHashes } } });
    }
    if (userIds.length > 0) {
      await prisma.adminUser.deleteMany({ where: { id: { in: userIds } } });
    }
  }

  assert.equal(normalizeComparableValue("  hello  "), "hello");
  const conflictRes = detectEditorialFieldConflicts({
    baseSnapshot: { title: "Initial Title", excerpt: "Initial Excerpt" },
    currentSnapshot: { title: "Manually Edited Title", excerpt: "Initial Excerpt" },
    selectedKeys: ["title", "excerpt"],
    labels: { title: "Article Title", excerpt: "Executive Excerpt" }
  });
  assert.equal(conflictRes.hasConflicts, true);
  assert.equal(conflictRes.conflicts.length, 1);
  assert.equal(conflictRes.conflicts[0].key, "title");

  const resolvedRes = detectEditorialFieldConflicts({
    baseSnapshot: { title: "Initial Title", excerpt: "Initial Excerpt" },
    currentSnapshot: { title: "Manually Edited Title", excerpt: "Initial Excerpt" },
    selectedKeys: ["excerpt"],
    labels: { title: "Article Title", excerpt: "Executive Excerpt" }
  });
  assert.equal(resolvedRes.hasConflicts, false);

  const tiptapDoc = htmlToSimpleProseMirrorDoc(
    `<script>alert(1)</script><h2>Institutional Finding</h2><p>Policy analysis paragraph.</p><ul><li>Bullet item A</li></ul>`
  );
  assert.equal(tiptapDoc.type, "doc");
  const contentArr = tiptapDoc.content as Array<{ type: string }>;
  assert.ok(contentArr.some((n) => n.type === "heading"));
  assert.ok(contentArr.some((n) => n.type === "paragraph"));
  assert.ok(contentArr.some((n) => n.type === "bulletList"));
  assert.ok(!JSON.stringify(tiptapDoc).includes("alert(1)"));
  console.log("[Test 3] Concurrent Edit Conflict Detection & TipTap Doc Conversion: PASS");

  const uiFiles = [
    path.resolve(process.cwd(), "src/lib/ai/client/editorialClient.ts"),
    ...readdirSync(path.resolve(process.cwd(), "src/components/admin/ai")).map((f) =>
      path.resolve(process.cwd(), "src/components/admin/ai", f)
    )
  ];
  for (const file of uiFiles) {
    const src = readFileSync(file, "utf8");
    assert.ok(!src.includes("localStorage"), `Privacy breach: localStorage in ${file}`);
    assert.ok(!src.includes("sessionStorage"), `Privacy breach: sessionStorage in ${file}`);
    assert.ok(!src.includes("GEMINI_API_KEY"), `Secret exposure in ${file}`);
    assert.ok(!src.includes("LANGSMITH"), `Tracing violation in ${file}`);
    assert.ok(!src.includes("process.env"), `Server env usage in client module ${file}`);
    assert.ok(!src.includes("/api/admin/perspectives"), `Auto-publish route called inside ${file}`);
    assert.ok(!src.includes("/api/admin/programs"), `Auto-publish route called inside ${file}`);
    assert.ok(!src.includes("/api/admin/events"), `Auto-publish route called inside ${file}`);
  }

  const progEvUi = readFileSync(
    path.resolve(process.cwd(), "src/components/admin/ai/EditorialProgramEventAssistant.tsx"),
    "utf8"
  );
  assert.ok(!progEvUi.includes("virtualMeetingUrl"));
  assert.ok(!progEvUi.includes("internalNotes"));
  assert.ok(!progEvUi.includes("registrationUrl"));

  const researchUi = readFileSync(
    path.resolve(process.cwd(), "src/components/admin/ai/ApprovedResearchSummarizer.tsx"),
    "utf8"
  );
  assert.ok(researchUi.includes("does not constitute"));
  assert.ok(researchUi.includes("missingInformation"));
  assert.ok(researchUi.includes("excludedSourceRefs"));

  console.log("[Test 4] Editorial UI Privacy, No Auto-Publish & Credential Hygiene Audit: PASS");
  console.log("ALL 4/4 PHASE 8.6.5 ADMIN EDITORIAL UI & REGRESSION TESTS PASSED!");
  await prisma.$disconnect();
}

runTests().catch((err) => {
  console.error("PHASE8_AI_EDITORIAL_UI_SUITE_FAILED:", err);
  process.exit(1);
});

