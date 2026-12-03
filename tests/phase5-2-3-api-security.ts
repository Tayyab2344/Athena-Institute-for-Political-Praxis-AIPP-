import { NextRequest } from "next/server";
import { PrismaClient, AdminRole, AdminStatus } from "@prisma/client";
import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

const rehearsalConnection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = rehearsalConnection.url;

const prisma = new PrismaClient({
  datasources: { db: { url: rehearsalConnection.url } },
});

function assert(condition: boolean, message: string): void {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`PASS: ${message}`);
}

async function runSecurityTests() {
  const { GET: getReconciliation, POST: postReconciliation } = await import("../src/app/api/admin/email/reconciliation/route");
  const { POST: postContact } = await import("../src/app/api/contact/route");
  const { createAdminSession, SESSION_COOKIE_NAME } = await import("../src/lib/auth/session");

  console.log("====================================================");
  console.log(" AIPP PHASE 5.2.3: API RBAC & SECURITY TEST SUITE   ");
  console.log("====================================================");

  const unauthReq = new NextRequest("http://localhost:3000/api/admin/email/reconciliation", {
    method: "GET",
  });
  const unauthRes = await getReconciliation(unauthReq);
  assert(unauthRes.status === 401, "GET without authentication returns 401 Unauthorized");

  const unauthPostReq = new NextRequest("http://localhost:3000/api/admin/email/reconciliation", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Origin": "http://localhost:3000",
      "Host": "localhost:3000",
    },
    body: JSON.stringify({ dryRun: true }),
  });
  const unauthPostRes = await postReconciliation(unauthPostReq);
  assert(unauthPostRes.status === 401, "POST without authentication returns 401 Unauthorized");

  const badOriginReq = new NextRequest("http://localhost:3000/api/admin/email/reconciliation", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Origin": "http://evil-attacker.com",
      "Host": "localhost:3000",
    },
    body: JSON.stringify({ dryRun: true }),
  });
  const badOriginRes = await postReconciliation(badOriginReq);
  assert(badOriginRes.status === 403, "POST with untrusted cross-origin returns 403 Forbidden");

  const editorUser = await prisma.adminUser.findFirst({
    where: { role: AdminRole.EDITOR, status: AdminStatus.ACTIVE },
  });

  if (editorUser) {
    const { rawToken } = await createAdminSession(editorUser.id);
    const editorReq = new NextRequest("http://localhost:3000/api/admin/email/reconciliation", {
      method: "GET",
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${rawToken}`,
      },
    });
    const editorRes = await getReconciliation(editorReq);
    assert(editorRes.status === 403, "EDITOR role accessing reconciliation returns 403 Forbidden");
  } else {
    console.log("SKIP: No active EDITOR user found in database");
  }

  const superAdmin = await prisma.adminUser.findFirst({
    where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE },
  });

  if (superAdmin) {
    const { rawToken } = await createAdminSession(superAdmin.id);
    const superGetReq = new NextRequest("http://localhost:3000/api/admin/email/reconciliation", {
      method: "GET",
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${rawToken}`,
      },
    });
    const superGetRes = await getReconciliation(superGetReq);
    assert(superGetRes.status === 200, "SUPER_ADMIN accessing GET reconciliation returns 200 OK");
    const getData = await superGetRes.json();
    assert(Boolean(getData.stats), "Response includes queue overview stats");

    const superPostReq = new NextRequest("http://localhost:3000/api/admin/email/reconciliation", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Origin": "http://localhost:3000",
        "Host": "localhost:3000",
        Cookie: `${SESSION_COOKIE_NAME}=${rawToken}`,
      },
      body: JSON.stringify({ dryRun: true }),
    });
    const superPostRes = await postReconciliation(superPostReq);
    assert(superPostRes.status === 200, "SUPER_ADMIN accessing POST reconciliation returns 200 OK");
    const postData = await superPostRes.json();
    assert(Boolean(postData.report && postData.report.dryRun === true), "Report confirms dry-run mode executed");
  }

  const contactReq = new NextRequest("http://localhost:3000/api/contact", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Origin": "http://localhost:3000",
      "Host": "localhost:3000",
    },
    body: JSON.stringify({
      name: "Security Suite Submitter",
      email: "security-submitter@aipp.org.pk",
      subject: "Security Regression Test",
      message: "Testing contact API endpoint under Phase 5.2.3 hardening",
    }),
  });
  const contactRes = await postContact(contactReq);
  assert(contactRes.status === 200, "Contact API POST succeeds with 200 OK");
  const contactData = await contactRes.json();
  assert(contactData.success === true && Boolean(contactData.referenceId), "Contact API returns valid referenceId");

  console.log("\n====================================================");
  console.log(" ALL RBAC & SECURITY CHECKS PASSED WITH 0 ERRORS!   ");
  console.log("====================================================");
}

runSecurityTests()
  .catch((err) => {
    console.error("Security test failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
