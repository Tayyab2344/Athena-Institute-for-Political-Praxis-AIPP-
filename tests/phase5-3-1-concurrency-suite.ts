import {
  PrismaClient,
  AdminRole,
  AdminStatus,
  InquiryStatus,
  EmailStatus,
} from "@prisma/client";
import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import assert from "assert";
import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

const rehearsalConnection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = rehearsalConnection.url;
process.env.AIPP_INQUIRY_REPLIES_ENABLED = "true";
process.env.AIPP_INQUIRY_EMAILS_ENABLED = "true";

if (rehearsalConnection.host.includes("ep-bitter-haze")) {
  throw new Error("FATAL: Concurrency test suite must run against isolated rehearsal branch only.");
}

const prisma = new PrismaClient({
  datasources: {
    db: { url: rehearsalConnection.url },
  },
});

async function runConcurrencySuite() {
  const {
    GET: getInquiryReplies,
    POST: postInquiryReply,
  } = await import("../src/app/api/inquiries/[id]/replies/route");
  const { GET: getInquiryDetail } = await import("../src/app/api/inquiries/[id]/route");
  const {
    createAdminSession,
    SESSION_COOKIE_NAME,
  } = await import("../src/lib/auth/session");
  const { syncInquiryReplyOnOutboxTransition } = await import("../src/lib/email/email-worker");
  const { sanitizeReplyDeliveryError } = await import("../src/lib/email/inquiry-replies");

  console.log("==================================================================");
  console.log(" AIPP PHASE 5.3.1: CONCURRENCY & RELIABILITY TEST SUITE           ");
  console.log("==================================================================");

  const baselineInquiries = await prisma.contactInquiry.count();
  console.log(`Connected to isolated test database. Current inquiries: ${baselineInquiries}`);

  const createdAdminIds: string[] = [];
  const createdInquiryIds: string[] = [];
  const createdReplyIds: string[] = [];
  const createdOutboxIds: string[] = [];

  const superAdmin = await prisma.adminUser.upsert({
    where: { email: "concurrency.superadmin@aipp.gov.pk" },
    update: { status: AdminStatus.ACTIVE },
    create: {
      email: "concurrency.superadmin@aipp.gov.pk",
      passwordHash: "$2b$10$abcdefghijklmnopqrstuvwxyz01234567890123456789012345678",
      name: "Dr. Concurrency SuperAdmin",
      role: AdminRole.SUPER_ADMIN,
      status: AdminStatus.ACTIVE,
    },
  });
  createdAdminIds.push(superAdmin.id);

  const inquiryManager = await prisma.adminUser.upsert({
    where: { email: "concurrency.manager@aipp.gov.pk" },
    update: { status: AdminStatus.ACTIVE },
    create: {
      email: "concurrency.manager@aipp.gov.pk",
      passwordHash: "$2b$10$abcdefghijklmnopqrstuvwxyz01234567890123456789012345678",
      name: "Tariq Manager",
      role: AdminRole.INQUIRY_MANAGER,
      status: AdminStatus.ACTIVE,
    },
  });
  createdAdminIds.push(inquiryManager.id);

  const superSession = await createAdminSession(superAdmin.id);
  const managerSession = await createAdminSession(inquiryManager.id);

  const testInquiry1Email = `maryam.nawaz.${Date.now()}@example.com`;
  const testInquiry1 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-CNC-${Date.now().toString().slice(-6)}`,
      inquiryType: "PARTNERSHIP",
      fullName: "Maryam Nawaz Khan",
      organization: "Sustainable Development Policy Institute",
      email: testInquiry1Email,
      phone: "+92 51 9876543",
      subject: "Partnership on Clean Air Parliamentary Working Group",
      message: "We request formal engagement on the upcoming clean air framework.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(testInquiry1.id);

  console.log("\n--- Scenario 1: Two Simultaneous Identical Submissions (Advisory Lock Serialization) ---");
  const identicalContent1 = "This is an official response acknowledging your partnership proposal for clean air.";
  const burstSharedToken1 = randomUUID();

  const req1 = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: identicalContent1,
        clientToken: burstSharedToken1,
      }),
    }
  );

  const req2 = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: identicalContent1,
        clientToken: burstSharedToken1,
      }),
    }
  );

  const [res1, res2] = await Promise.all([
    postInquiryReply(req1, { params: Promise.resolve({ id: testInquiry1.id }) }),
    postInquiryReply(req2, { params: Promise.resolve({ id: testInquiry1.id }) }),
  ]);

  assert(res1.status === 201 || res1.status === 200, "Request 1 succeeds");
  assert(res2.status === 201 || res2.status === 200, "Request 2 succeeds");

  const json1 = await res1.json();
  const json2 = await res2.json();

  assert.strictEqual(json1.success, true, "Response 1 success is true");
  assert.strictEqual(json2.success, true, "Response 2 success is true");
  assert.strictEqual(
    json1.reply.id,
    json2.reply.id,
    "Both concurrent requests resolve to the identical reply ID"
  );

  createdReplyIds.push(json1.reply.id);
  if (json1.reply.outboxId) {
    createdOutboxIds.push(json1.reply.outboxId);
  }

  const repliesScenario1 = await prisma.inquiryReply.findMany({
    where: { inquiryId: testInquiry1.id },
  });
  assert.strictEqual(repliesScenario1.length, 1, "Exactly one reply persisted in database");

  const outboxScenario1 = await prisma.emailOutbox.findMany({
    where: { recipientEmail: testInquiry1Email },
  });
  assert.strictEqual(outboxScenario1.length, 1, "Exactly one outbox record created for submission");
  console.log("PASS: Scenario 1 - Two simultaneous identical submissions serialized; exactly 1 reply and 1 outbox record created.");

  console.log("\n--- Scenario 2: Five Simultaneous Identical Submissions ---");
  const testInquiry2Email = `kamran.yousaf.${Date.now()}@example.com`;
  const testInquiry2 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-CNC-${Date.now().toString().slice(-6)}`,
      inquiryType: "MEDIA",
      fullName: "Kamran Yousaf",
      organization: "The Express Tribune",
      email: testInquiry2Email,
      phone: "+92 300 1234567",
      subject: "Press Query on AI Ethics Summit",
      message: "Requesting details on keynote speakers for the ethics summit.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(testInquiry2.id);

  const burstContent = "Press briefing credentials have been reserved for your editorial team.";
  const burstSharedToken2 = randomUUID();
  const burstRequests = Array.from({ length: 5 }, () =>
    new NextRequest(
      `http://localhost:3000/api/inquiries/${testInquiry2.id}/replies`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "host": "localhost:3000",
          "origin": "http://localhost:3000",
          "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
        },
        body: JSON.stringify({
          content: burstContent,
          clientToken: burstSharedToken2,
        }),
      }
    )
  );

  const burstResponses = await Promise.all(
    burstRequests.map((req) =>
      postInquiryReply(req, { params: Promise.resolve({ id: testInquiry2.id }) })
    )
  );

  const burstJsonList = await Promise.all(burstResponses.map((r) => r.json()));
  for (const resp of burstResponses) {
    assert(resp.status === 201 || resp.status === 200, "Each burst response succeeds");
  }

  const burstReplyIds = new Set(burstJsonList.map((j) => j.reply.id));
  assert.strictEqual(burstReplyIds.size, 1, "All five concurrent requests returned the identical reply ID");

  const burstFirstReply = burstJsonList[0].reply;
  createdReplyIds.push(burstFirstReply.id);
  if (burstFirstReply.outboxId) {
    createdOutboxIds.push(burstFirstReply.outboxId);
  }

  const burstReplies = await prisma.inquiryReply.findMany({
    where: { inquiryId: testInquiry2.id },
  });
  assert.strictEqual(burstReplies.length, 1, "Exactly one reply persisted for burst");

  const burstOutbox = await prisma.emailOutbox.findMany({
    where: { recipientEmail: testInquiry2Email },
  });
  assert.strictEqual(burstOutbox.length, 1, "Exactly one outbox record created for burst");
  console.log("PASS: Scenario 2 - Five simultaneous submissions serialized; exactly 1 created, all deduplicated.");

  console.log("\n--- Scenario 3: Same Content Submitted Concurrently by Different Administrators ---");
  const sharedContent = "Thank you for reaching out. Both coordinators have verified this program update.";
  const diffAdminTok1 = randomUUID();
  const diffAdminTok2 = randomUUID();
  const admin1Req = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry2.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: sharedContent,
        clientToken: diffAdminTok1,
      }),
    }
  );

  const admin2Req = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry2.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${managerSession.rawToken}`,
      },
      body: JSON.stringify({
        content: sharedContent,
        clientToken: diffAdminTok2,
      }),
    }
  );

  const [diffAdminRes1, diffAdminRes2] = await Promise.all([
    postInquiryReply(admin1Req, { params: Promise.resolve({ id: testInquiry2.id }) }),
    postInquiryReply(admin2Req, { params: Promise.resolve({ id: testInquiry2.id }) }),
  ]);

  assert.strictEqual(diffAdminRes1.status, 201, "Admin 1 submission must succeed with 201");
  assert.strictEqual(diffAdminRes2.status, 201, "Admin 2 submission must succeed with 201");

  const diffAdminJson1 = await diffAdminRes1.json();
  const diffAdminJson2 = await diffAdminRes2.json();

  createdReplyIds.push(diffAdminJson1.reply.id, diffAdminJson2.reply.id);
  if (diffAdminJson1.reply.outboxId) createdOutboxIds.push(diffAdminJson1.reply.outboxId);
  if (diffAdminJson2.reply.outboxId) createdOutboxIds.push(diffAdminJson2.reply.outboxId);

  assert.notStrictEqual(
    diffAdminJson1.reply.id,
    diffAdminJson2.reply.id,
    "Separate replies created for separate administrators"
  );
  assert.strictEqual(diffAdminJson1.reply.adminUserId, superAdmin.id);
  assert.strictEqual(diffAdminJson2.reply.adminUserId, inquiryManager.id);
  console.log("PASS: Scenario 3 - Different administrators submitting identical content simultaneously both succeed.");

  console.log("\n--- Scenario 4: Same Content Submitted Intentionally After Duplicate Window (> 60s) ---");
  const olderOutbox = await prisma.emailOutbox.create({
    data: {
      recipientEmail: testInquiry1Email,
      subject: "Re: Partnership on Clean Air Parliamentary Working Group",
      textBody: "Past duplicate test body",
      htmlBody: "<p>Past duplicate test body</p>",
      category: "INQUIRY_REPLY",
      idempotencyKey: `old-window-outbox-${Date.now()}`,
      status: EmailStatus.ACCEPTED_BY_SMTP,
      attemptCount: 1,
    },
  });
  createdOutboxIds.push(olderOutbox.id);

  const contentAfterWindow = "This is a recurring status reminder message that needs to be sent periodically.";
  const olderReply = await prisma.inquiryReply.create({
    data: {
      inquiryId: testInquiry1.id,
      adminUserId: superAdmin.id,
      authorName: superAdmin.name,
      authorEmail: superAdmin.email,
      idempotencyKey: `old-reply-key-${Date.now()}`,
      recipientEmail: testInquiry1Email,
      subject: "Re: Partnership on Clean Air Parliamentary Working Group",
      content: contentAfterWindow,
      outboxId: olderOutbox.id,
      status: EmailStatus.ACCEPTED_BY_SMTP,
      createdAt: new Date(Date.now() - 75000),
    },
  });
  createdReplyIds.push(olderReply.id);

  const afterWindowReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: contentAfterWindow,
        clientToken: randomUUID(),
      }),
    }
  );

  const afterWindowRes = await postInquiryReply(afterWindowReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert.strictEqual(afterWindowRes.status, 201, "Identical content after > 60s window succeeds with 201");
  const afterWindowJson = await afterWindowRes.json();
  createdReplyIds.push(afterWindowJson.reply.id);
  if (afterWindowJson.reply.outboxId) createdOutboxIds.push(afterWindowJson.reply.outboxId);

  assert.notStrictEqual(afterWindowJson.reply.id, olderReply.id, "New distinct reply created");
  console.log("PASS: Scenario 4 - Identical content submitted after 60s window creates new reply and outbox record.");

  console.log("\n--- Scenario 5: Same Request Retried with Original Idempotency Token ---");
  const idempotentToken = randomUUID();
  const originalReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Idempotent submission message to test retry safety without duplication.",
        clientToken: idempotentToken,
      }),
    }
  );

  const originalRes = await postInquiryReply(originalReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert.strictEqual(originalRes.status, 201, "Initial request creates reply (201)");
  const originalJson = await originalRes.json();
  createdReplyIds.push(originalJson.reply.id);
  if (originalJson.reply.outboxId) createdOutboxIds.push(originalJson.reply.outboxId);

  const retryReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Idempotent submission message to test retry safety without duplication.",
        clientToken: idempotentToken,
      }),
    }
  );

  const retryRes = await postInquiryReply(retryReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert(retryRes.status === 200 || retryRes.status === 201, "Retried request returns existing reply");
  const retryJson = await retryRes.json();
  assert.strictEqual(retryJson.reply.id, originalJson.reply.id, "Returned reply ID matches original");

  const matchingReplies = await prisma.inquiryReply.findMany({
    where: { idempotencyKey: originalJson.reply.idempotencyKey },
  });
  assert.strictEqual(matchingReplies.length, 1, "Exactly one reply with this idempotency key in DB");
  console.log("PASS: Scenario 5 - Retried request with original client token safely returns existing reply.");

  console.log("\n--- Scenario 6: Different Idempotency Tokens for Separate Intentional Replies ---");
  const diffToken1 = randomUUID();
  const diffToken2 = randomUUID();

  const diffReq1 = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "First intentional distinct message with its own unique token.",
        clientToken: diffToken1,
      }),
    }
  );

  const diffReq2 = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Second intentional distinct message with a different unique token.",
        clientToken: diffToken2,
      }),
    }
  );

  const diffRes1 = await postInquiryReply(diffReq1, { params: Promise.resolve({ id: testInquiry1.id }) });
  const diffRes2 = await postInquiryReply(diffReq2, { params: Promise.resolve({ id: testInquiry1.id }) });

  assert.strictEqual(diffRes1.status, 201, "Distinct reply 1 returns 201");
  assert.strictEqual(diffRes2.status, 201, "Distinct reply 2 returns 201");

  const diffJson1 = await diffRes1.json();
  const diffJson2 = await diffRes2.json();
  createdReplyIds.push(diffJson1.reply.id, diffJson2.reply.id);
  if (diffJson1.reply.outboxId) createdOutboxIds.push(diffJson1.reply.outboxId);
  if (diffJson2.reply.outboxId) createdOutboxIds.push(diffJson2.reply.outboxId);

  assert.notStrictEqual(diffJson1.reply.id, diffJson2.reply.id, "Two distinct replies created");
  console.log("PASS: Scenario 6 - Separate intentional replies with distinct tokens both succeed.");

  console.log("\n--- Scenario 7: Administrator Account Deletion Safety (onDelete: SetNull & Author Preservation) ---");
  const disposableAdmin = await prisma.adminUser.create({
    data: {
      email: `disposable.officer.${Date.now()}@aipp.gov.pk`,
      passwordHash: "$2b$10$abcdefghijklmnopqrstuvwxyz01234567890123456789012345678",
      name: "Temporary Case Officer",
      role: AdminRole.INQUIRY_MANAGER,
      status: AdminStatus.ACTIVE,
    },
  });
  createdAdminIds.push(disposableAdmin.id);

  const disposableSession = await createAdminSession(disposableAdmin.id);

  const disposableReplyReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${disposableSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Official assessment submitted by temporary case officer regarding proposal.",
        clientToken: randomUUID(),
      }),
    }
  );

  const disposableReplyRes = await postInquiryReply(disposableReplyReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert.strictEqual(disposableReplyRes.status, 201, "Disposable officer reply created");
  const disposableReplyJson = await disposableReplyRes.json();
  const disposableReplyId = disposableReplyJson.reply.id;
  createdReplyIds.push(disposableReplyId);
  if (disposableReplyJson.reply.outboxId) createdOutboxIds.push(disposableReplyJson.reply.outboxId);

  const replyBeforeDelete = await prisma.inquiryReply.findUnique({
    where: { id: disposableReplyId },
  });
  assert.strictEqual(replyBeforeDelete?.adminUserId, disposableAdmin.id);
  assert.strictEqual(replyBeforeDelete?.authorName, "Temporary Case Officer");
  assert.strictEqual(replyBeforeDelete?.authorEmail, disposableAdmin.email);

  await prisma.adminSession.deleteMany({ where: { adminUserId: disposableAdmin.id } });
  await prisma.adminUser.delete({ where: { id: disposableAdmin.id } });

  const replyAfterDelete = await prisma.inquiryReply.findUnique({
    where: { id: disposableReplyId },
  });
  assert(Boolean(replyAfterDelete), "Reply record STILL EXISTS after AdminUser deletion");
  assert.strictEqual(replyAfterDelete?.adminUserId, null, "adminUserId set to null via SetNull cascade");
  assert.strictEqual(replyAfterDelete?.authorName, "Temporary Case Officer", "Author name preserved");
  assert.strictEqual(replyAfterDelete?.authorEmail, disposableAdmin.email, "Author email preserved");

  const getRepliesReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "GET",
      headers: {
        "host": "localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
    }
  );
  const getRepliesRes = await getInquiryReplies(getRepliesReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert.strictEqual(getRepliesRes.status, 200, "GET replies returns 200");
  const getRepliesJson = await getRepliesRes.json();
  const matchedReplyInList = getRepliesJson.replies.find((r: { id: string }) => r.id === disposableReplyId);
  assert(Boolean(matchedReplyInList), "Deleted admin's reply still listed in inquiry replies");
  assert.strictEqual(matchedReplyInList.authorName, "Temporary Case Officer");
  assert.strictEqual(matchedReplyInList.authorEmail, disposableAdmin.email);
  console.log("PASS: Scenario 7 - AdminUser deletion preserves InquiryReply with onDelete: SetNull and author details.");

  console.log("\n--- Scenario 8: Delivery Status Consistency & Retry Request Lifecycle ---");
  const lifecycleEmail = `lifecycle.test.${Date.now()}@example.com`;
  const lifecycleOutbox = await prisma.emailOutbox.create({
    data: {
      recipientEmail: lifecycleEmail,
      subject: "Lifecycle Synchronization Test",
      textBody: "Lifecycle body",
      htmlBody: "<p>Lifecycle body</p>",
      category: "INQUIRY_REPLY",
      idempotencyKey: `lifecycle-outbox-${Date.now()}`,
      status: EmailStatus.PENDING,
      attemptCount: 0,
    },
  });
  createdOutboxIds.push(lifecycleOutbox.id);

  const lifecycleReply = await prisma.inquiryReply.create({
    data: {
      inquiryId: testInquiry1.id,
      adminUserId: superAdmin.id,
      authorName: superAdmin.name,
      authorEmail: superAdmin.email,
      idempotencyKey: `lifecycle-reply-${Date.now()}`,
      recipientEmail: lifecycleEmail,
      subject: "Lifecycle Synchronization Test",
      content: "Testing status synchronization across outbox state machine transitions.",
      outboxId: lifecycleOutbox.id,
      status: EmailStatus.PENDING,
    },
  });
  createdReplyIds.push(lifecycleReply.id);

  await syncInquiryReplyOnOutboxTransition(lifecycleOutbox.id, EmailStatus.PROCESSING);
  const replyProcessing = await prisma.inquiryReply.findUnique({ where: { id: lifecycleReply.id } });
  assert.strictEqual(replyProcessing?.status, EmailStatus.PROCESSING, "Reply status synchronized to PROCESSING");

  await syncInquiryReplyOnOutboxTransition(lifecycleOutbox.id, EmailStatus.ACCEPTED_BY_SMTP);
  const replyAccepted = await prisma.inquiryReply.findUnique({ where: { id: lifecycleReply.id } });
  assert.strictEqual(replyAccepted?.status, EmailStatus.ACCEPTED_BY_SMTP, "Reply status synchronized to ACCEPTED_BY_SMTP");

  const acceptedActivity = await prisma.inquiryActivity.findFirst({
    where: { inquiryId: testInquiry1.id, action: "REPLY_ACCEPTED_BY_SMTP" },
  });
  assert(Boolean(acceptedActivity), "REPLY_ACCEPTED_BY_SMTP activity recorded in audit trail");

  await prisma.emailOutbox.update({
    where: { id: lifecycleOutbox.id },
    data: {
      status: EmailStatus.FAILED,
      attemptCount: 5,
      lastError: "Connection timeout while delivering message",
      failedAt: new Date(),
    },
  });
  await syncInquiryReplyOnOutboxTransition(lifecycleOutbox.id, EmailStatus.FAILED);

  const replyFailed = await prisma.inquiryReply.findUnique({ where: { id: lifecycleReply.id } });
  assert.strictEqual(replyFailed?.status, EmailStatus.FAILED, "Reply status synchronized to FAILED");

  const failedActivity = await prisma.inquiryActivity.findFirst({
    where: { inquiryId: testInquiry1.id, action: "REPLY_FAILED" },
  });
  assert(Boolean(failedActivity), "REPLY_FAILED activity recorded in audit trail");

  const lifecycleRetryReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        action: "retry",
        replyId: lifecycleReply.id,
      }),
    }
  );

  const lifecycleRetryRes = await postInquiryReply(lifecycleRetryReq, { params: Promise.resolve({ id: testInquiry1.id }) });
  assert.strictEqual(lifecycleRetryRes.status, 200, "Retry action returns 200 OK");
  const lifecycleRetryJson = await lifecycleRetryRes.json();
  assert.strictEqual(lifecycleRetryJson.reply.status, EmailStatus.PENDING, "Reply status reset to PENDING");

  const refreshedOutbox = await prisma.emailOutbox.findUnique({ where: { id: lifecycleOutbox.id } });
  assert.strictEqual(refreshedOutbox?.status, EmailStatus.PENDING, "Outbox status reset to PENDING");
  assert.strictEqual(refreshedOutbox?.attemptCount, 0, "Outbox attemptCount reset to 0");
  assert.strictEqual(refreshedOutbox?.lastError, null, "Outbox lastError cleared");

  const retryActivity = await prisma.inquiryActivity.findFirst({
    where: { inquiryId: testInquiry1.id, action: "REPLY_RETRY_REQUESTED" },
  });
  assert(Boolean(retryActivity), "REPLY_RETRY_REQUESTED activity recorded in audit trail");
  console.log("PASS: Scenario 8 - Delivery status transitions and retry action fully synchronized across outbox and reply.");

  console.log("\n--- Scenario 9: Error Detail Sanitization (Zero Raw SMTP Leaks) ---");
  const sensitiveEmail = `sensitive.error.${Date.now()}@example.com`;
  const sensitiveErrorOutbox = await prisma.emailOutbox.create({
    data: {
      recipientEmail: sensitiveEmail,
      subject: "Security Test Error Sanitization",
      textBody: "Sensitive error text",
      htmlBody: "<p>Sensitive error text</p>",
      category: "INQUIRY_REPLY",
      idempotencyKey: `sensitive-outbox-${Date.now()}`,
      status: EmailStatus.FAILED,
      attemptCount: 3,
      lastError: "Invalid login: 535-5.7.8 Username and Password not accepted. User: aipp.mailer@gmail.com, Host: smtp.gmail.com:587, Stack: at SMTPConnection._formatError (/var/app/node_modules/nodemailer/lib/smtp-connection/index.js:798:19)",
      failedAt: new Date(),
    },
  });
  createdOutboxIds.push(sensitiveErrorOutbox.id);

  const sensitiveReply = await prisma.inquiryReply.create({
    data: {
      inquiryId: testInquiry1.id,
      adminUserId: superAdmin.id,
      authorName: superAdmin.name,
      authorEmail: superAdmin.email,
      idempotencyKey: `sensitive-reply-${Date.now()}`,
      recipientEmail: sensitiveEmail,
      subject: "Security Test Error Sanitization",
      content: "Testing that raw credentials and stack traces are never exposed via APIs.",
      outboxId: sensitiveErrorOutbox.id,
      status: EmailStatus.FAILED,
    },
  });
  createdReplyIds.push(sensitiveReply.id);

  const getRepliesSecurityReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "GET",
      headers: {
        "host": "localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
    }
  );

  const getRepliesSecurityRes = await getInquiryReplies(getRepliesSecurityReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  const securityJson = await getRepliesSecurityRes.json();
  const securityMatched = securityJson.replies.find((r: { id: string }) => r.id === sensitiveReply.id);
  assert(Boolean(securityMatched), "Security test reply found in GET replies");
  assert.strictEqual(securityMatched.outbox.lastError, undefined, "Raw lastError must not be present");
  assert.strictEqual(securityMatched.outbox.errorCategory, "AUTHENTICATION_ERROR", "Sanitized error category matches AUTHENTICATION_ERROR");
  assert(
    securityMatched.outbox.errorExplanation.includes("authentication failed"),
    "Safe error explanation provided"
  );

  const jsonString = JSON.stringify(securityMatched);
  assert(!jsonString.includes("535-5.7.8"), "Raw SMTP code 535-5.7.8 must never leak in API output");
  assert(!jsonString.includes("nodemailer"), "Internal stack trace must never leak in API output");
  assert(!jsonString.includes("aipp.mailer@gmail.com"), "SMTP account credentials must never leak");

  const getInquirySecurityReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}`,
    {
      method: "GET",
      headers: {
        "host": "localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
    }
  );

  const getInquirySecurityRes = await getInquiryDetail(getInquirySecurityReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  const inquiryDetailJson = await getInquirySecurityRes.json();
  const inquiryReplyMatched = inquiryDetailJson.inquiry.replies.find(
    (r: { id: string }) => r.id === sensitiveReply.id
  );
  assert(Boolean(inquiryReplyMatched), "Reply found in inquiry detail response");
  assert.strictEqual(inquiryReplyMatched.outbox.lastError, undefined, "Detail API strips raw lastError");
  assert.strictEqual(inquiryReplyMatched.outbox.errorCategory, "AUTHENTICATION_ERROR");
  console.log("PASS: Scenario 9 - Internal error details, stack traces, and credentials strictly sanitized.");

  console.log("\n==================================================================");
  console.log(" ALL 9 DIRECT PHASE 5.3.1 CONCURRENCY & RELIABILITY TESTS PASSED! ");
  console.log("==================================================================");

  try {
    if (createdReplyIds.length > 0) {
      await prisma.inquiryReply.deleteMany({ where: { id: { in: createdReplyIds } } });
    }
    if (createdOutboxIds.length > 0) {
      await prisma.emailOutbox.deleteMany({ where: { id: { in: createdOutboxIds } } });
    }
    if (createdInquiryIds.length > 0) {
      await prisma.inquiryActivity.deleteMany({ where: { inquiryId: { in: createdInquiryIds } } });
      await prisma.inquiryNote.deleteMany({ where: { inquiryId: { in: createdInquiryIds } } });
      await prisma.contactInquiry.deleteMany({ where: { id: { in: createdInquiryIds } } });
    }
    if (createdAdminIds.length > 0) {
      await prisma.adminSession.deleteMany({ where: { adminUserId: { in: createdAdminIds } } });
      await prisma.adminUser.deleteMany({ where: { id: { in: createdAdminIds } } });
    }
  } catch (cleanErr) {
    console.error("Cleanup warning:", cleanErr);
  }
}

runConcurrencySuite()
  .catch((err) => {
    console.error("FATAL ERROR in Phase 5.3.1 Concurrency Suite:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
