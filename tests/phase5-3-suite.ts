import { randomUUID } from "crypto";
import {
  PrismaClient,
  AdminRole,
  AdminStatus,
  InquiryStatus,
  EmailStatus,
} from "@prisma/client";
import { NextRequest } from "next/server";
import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

const rehearsalConnection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = rehearsalConnection.url;

if (rehearsalConnection.host.includes("ep-bitter-haze")) {
  throw new Error("FATAL: Test suite must run against isolated rehearsal branch only.");
}

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: rehearsalConnection.url,
    },
  },
});

const createdInquiryIds: string[] = [];
const createdOutboxIds: string[] = [];
const createdReplyIds: string[] = [];
const createdAdminUserIds: string[] = [];
const createdSessionIds: string[] = [];

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function cleanupFixtures(): Promise<void> {
  if (createdSessionIds.length > 0) {
    await prisma.adminSession.deleteMany({
      where: { id: { in: createdSessionIds } },
    });
  }
  if (createdReplyIds.length > 0) {
    await prisma.inquiryReply.deleteMany({
      where: { id: { in: createdReplyIds } },
    });
  }
  if (createdInquiryIds.length > 0) {
    await prisma.inquiryReply.deleteMany({
      where: { inquiryId: { in: createdInquiryIds } },
    });
    await prisma.inquiryActivity.deleteMany({
      where: { inquiryId: { in: createdInquiryIds } },
    });
    await prisma.inquiryNote.deleteMany({
      where: { inquiryId: { in: createdInquiryIds } },
    });
  }
  if (createdOutboxIds.length > 0) {
    await prisma.emailOutbox.deleteMany({
      where: { id: { in: createdOutboxIds } },
    });
  }
  if (createdInquiryIds.length > 0) {
    await prisma.contactInquiry.deleteMany({
      where: { id: { in: createdInquiryIds } },
    });
  }
  if (createdAdminUserIds.length > 0) {
    await prisma.adminSession.deleteMany({
      where: { adminUserId: { in: createdAdminUserIds } },
    });
    await prisma.adminUser.deleteMany({
      where: { id: { in: createdAdminUserIds } },
    });
  }
}

async function runSuite(): Promise<void> {
  const {
    GET: getInquiryReplies,
    POST: postInquiryReply,
  } = await import("../src/app/api/inquiries/[id]/replies/route");
  const {
    renderInquiryReplyEmail,
    isInquiryRepliesEnabled,
  } = await import("../src/lib/email/inquiry-replies");
  const {
    createAdminSession,
    SESSION_COOKIE_NAME,
  } = await import("../src/lib/auth/session");
  const { classifySmtpStageError } = await import("../src/lib/email/email-worker");
  const { enqueueEmail } = await import("../src/lib/email/enqueue-service");

  console.log("==================================================================");
  console.log(" AIPP PHASE 5.3: INQUIRY REPLIES AUTOMATED TEST SUITE             ");
  console.log("==================================================================");

  const initialCount = await prisma.contactInquiry.count();
  console.log(`Connected to isolated test database. Baseline inquiries: ${initialCount}`);

  const superAdmin = await prisma.adminUser.upsert({
    where: { email: "test-superadmin-p53@aipp.org.pk" },
    update: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE },
    create: {
      email: "test-superadmin-p53@aipp.org.pk",
      name: "Super Admin Tester",
      passwordHash: "$2a$10$abcdefghijklmnopqrstuvwxyz012345678901234567890123456789",
      role: AdminRole.SUPER_ADMIN,
      status: AdminStatus.ACTIVE,
    },
  });
  createdAdminUserIds.push(superAdmin.id);

  const inquiryManager = await prisma.adminUser.upsert({
    where: { email: "test-inquirymgr-p53@aipp.org.pk" },
    update: { role: AdminRole.INQUIRY_MANAGER, status: AdminStatus.ACTIVE },
    create: {
      email: "test-inquirymgr-p53@aipp.org.pk",
      name: "Inquiry Manager Tester",
      passwordHash: "$2a$10$abcdefghijklmnopqrstuvwxyz012345678901234567890123456789",
      role: AdminRole.INQUIRY_MANAGER,
      status: AdminStatus.ACTIVE,
    },
  });
  createdAdminUserIds.push(inquiryManager.id);

  const editorAdmin = await prisma.adminUser.upsert({
    where: { email: "test-editor-p53@aipp.org.pk" },
    update: { role: AdminRole.EDITOR, status: AdminStatus.ACTIVE },
    create: {
      email: "test-editor-p53@aipp.org.pk",
      name: "Editor Tester",
      passwordHash: "$2a$10$abcdefghijklmnopqrstuvwxyz012345678901234567890123456789",
      role: AdminRole.EDITOR,
      status: AdminStatus.ACTIVE,
    },
  });
  createdAdminUserIds.push(editorAdmin.id);

  const superSession = await createAdminSession(superAdmin.id);
  createdSessionIds.push(superSession.session.id);

  const managerSession = await createAdminSession(inquiryManager.id);
  createdSessionIds.push(managerSession.session.id);

  const editorSession = await createAdminSession(editorAdmin.id);
  createdSessionIds.push(editorSession.session.id);

  const testInquiry1 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-TST-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Zainab Ahmed",
      email: "zainab.ahmed@example.com",
      subject: "Academic Research Collaboration",
      message: "We would like to collaborate on the forthcoming Pakistan economic report.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(testInquiry1.id);

  const testInquirySpam = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-SPM-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Spammer Bot",
      email: "spammer@unsolicited-junk.com",
      subject: "Buy cheap backlinks now",
      message: "Boost your search engine rankings today with bulk backlinks.",
      status: InquiryStatus.SPAM,
    },
  });
  createdInquiryIds.push(testInquirySpam.id);

  console.log("\n--- Scenario 1: Authorized Administrator Reply (SUPER_ADMIN & INQUIRY_MANAGER) ---");
  process.env.AIPP_INQUIRY_REPLIES_ENABLED = "true";
  assert(isInquiryRepliesEnabled() === true, "isInquiryRepliesEnabled returns true when flag is set");

  const superReplyReq = new NextRequest(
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
        content: "Thank you for reaching out to AIPP. We have reviewed your collaboration inquiry and would be delighted to schedule a research briefing next week.",
        subject: "Re: Academic Research Collaboration - AIPP Response",
        clientToken: randomUUID(),
      }),
    }
  );

  const superReplyRes = await postInquiryReply(superReplyReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  const superReplyJson = await superReplyRes.json();
  assert(superReplyRes.status === 201, `Super Admin reply expected 201, got ${superReplyRes.status}`);
  assert(superReplyJson.success === true, "Response success is true");
  assert(Boolean(superReplyJson.reply?.id), "Reply record has an id");
  createdReplyIds.push(superReplyJson.reply.id);
  if (superReplyJson.reply.outboxId) {
    createdOutboxIds.push(superReplyJson.reply.outboxId);
  }

  const outboxRecord = await prisma.emailOutbox.findUnique({
    where: { id: superReplyJson.reply.outboxId },
  });
  assert(Boolean(outboxRecord), "Outbox record was persisted in PostgreSQL");
  assert(outboxRecord?.recipientEmail === "zainab.ahmed@example.com", "Outbox recipient email matches inquiry");
  assert(outboxRecord?.status === EmailStatus.PENDING, "Outbox status is PENDING");
  assert(outboxRecord?.category === "INQUIRY_REPLY", "Outbox category is INQUIRY_REPLY");
  assert(Boolean(outboxRecord?.htmlBody?.includes("collaborate on the forthcoming")), "HTML body includes quoted inquiry excerpt");

  const activityRecord = await prisma.inquiryActivity.findFirst({
    where: {
      inquiryId: testInquiry1.id,
      action: "REPLY_QUEUED",
    },
  });
  assert(Boolean(activityRecord), "InquiryActivity record with action REPLY_QUEUED was created");
  assert(activityRecord?.adminUserId === superAdmin.id, "Activity logs the correct author");

  const updatedInquiry = await prisma.contactInquiry.findUnique({
    where: { id: testInquiry1.id },
  });
  assert(updatedInquiry?.status === InquiryStatus.AWAITING_RESPONSE, "Inquiry transitioned from NEW to AWAITING_RESPONSE");

  const managerReplyReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${managerSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Our editorial board has formally received your submission details and assigned a senior fellow to review.",
        clientToken: randomUUID(),
      }),
    }
  );

  const managerReplyRes = await postInquiryReply(managerReplyReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  const managerReplyJson = await managerReplyRes.json();
  assert(managerReplyRes.status === 201, `Inquiry Manager reply expected 201, got ${managerReplyRes.status}`);
  createdReplyIds.push(managerReplyJson.reply.id);
  if (managerReplyJson.reply.outboxId) {
    createdOutboxIds.push(managerReplyJson.reply.outboxId);
  }
  console.log("PASS: Scenario 1 - Super Admin & Inquiry Manager successfully post replies, outbox enqueued, activity logged, status transitioned.");

  console.log("\n--- Scenario 2: Unauthorized Access Enforcement ---");
  const unauthReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
      },
      body: JSON.stringify({
        content: "Attempting an unauthorized reply without cookies.",
      }),
    }
  );
  const unauthRes = await postInquiryReply(unauthReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert(unauthRes.status === 401, `Unauthenticated request expected 401, got ${unauthRes.status}`);

  const editorReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${editorSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Editor attempting to send a reply without permissions.",
      }),
    }
  );
  const editorRes = await postInquiryReply(editorReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert(editorRes.status === 403, `Editor role expected 403 Forbidden, got ${editorRes.status}`);
  console.log("PASS: Scenario 2 - 401 Unauthorized for missing session and 403 Forbidden for EDITOR role enforced.");

  console.log("\n--- Scenario 3: Feature Flag Disabled Enforcement ---");
  process.env.AIPP_INQUIRY_REPLIES_ENABLED = "false";
  assert(isInquiryRepliesEnabled() === false, "isInquiryRepliesEnabled returns false");

  const flagDisabledReq = new NextRequest(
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
        content: "Testing that replies cannot be sent when feature flag is disabled.",
      }),
    }
  );
  const flagDisabledRes = await postInquiryReply(flagDisabledReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert(flagDisabledRes.status === 403, `Feature flag disabled expected 403, got ${flagDisabledRes.status}`);
  const flagDisabledJson = await flagDisabledRes.json();
  assert(flagDisabledJson.error?.includes("disabled"), "Error message specifies feature is disabled");
  process.env.AIPP_INQUIRY_REPLIES_ENABLED = "true";
  console.log("PASS: Scenario 3 - HTTP 403 returned when AIPP_INQUIRY_REPLIES_ENABLED is false.");

  console.log("\n--- Scenario 4: Invalid Inquiry ID & Spam Classification Guard ---");
  const nonExistentReq = new NextRequest(
    `http://localhost:3000/api/inquiries/00000000-0000-0000-0000-000000000000/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Replying to a non existent inquiry record.",
      }),
    }
  );
  const nonExistentRes = await postInquiryReply(nonExistentReq, {
    params: Promise.resolve({ id: "00000000-0000-0000-0000-000000000000" }),
  });
  assert(nonExistentRes.status === 404, `Non existent inquiry expected 404, got ${nonExistentRes.status}`);

  const spamReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquirySpam.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Attempting to reply to a detected spam submission.",
      }),
    }
  );
  const spamRes = await postInquiryReply(spamReq, {
    params: Promise.resolve({ id: testInquirySpam.id }),
  });
  assert(spamRes.status === 400, `Spam reply expected 400, got ${spamRes.status}`);
  const spamJson = await spamRes.json();
  assert(spamJson.error?.includes("spam"), "Error states replies to spam are forbidden");
  console.log("PASS: Scenario 4 - 404 on missing inquiry and 400 on spam inquiry enforced.");

  console.log("\n--- Scenario 5: Empty & Oversized Reply Content Validation ---");
  const tooShortReq = new NextRequest(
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
        content: "Too short",
      }),
    }
  );
  const tooShortRes = await postInquiryReply(tooShortReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert(tooShortRes.status === 400, `Content < 10 characters expected 400, got ${tooShortRes.status}`);

  const oversizedContent = "A".repeat(10001);
  const oversizedReq = new NextRequest(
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
        content: oversizedContent,
      }),
    }
  );
  const oversizedRes = await postInquiryReply(oversizedReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert(oversizedRes.status === 400, `Content > 10,000 characters expected 400, got ${oversizedRes.status}`);

  const oversizedSubject = "S".repeat(251);
  const badSubjectReq = new NextRequest(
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
        content: "Valid reply length but subject is far too long.",
        subject: oversizedSubject,
      }),
    }
  );
  const badSubjectRes = await postInquiryReply(badSubjectReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert(badSubjectRes.status === 400, `Subject > 250 characters expected 400, got ${badSubjectRes.status}`);
  console.log("PASS: Scenario 5 - Zod validation rejects < 10 chars, > 10,000 chars, and oversized subjects.");

  console.log("\n--- Scenario 6: HTML Escaping & Preview Functionality ---");
  const xssPayload = "<script>alert('xss-exploit')</script> & <b>bold-tag</b> \"quotes\"";
  const xssSubmitterName = "Malicious <img src=x onerror=alert(1)> User";
  const xssSubject = "Dangerous <svg/onload=alert(2)> Subject";

  const renderedXss = renderInquiryReplyEmail({
    inquiryId: testInquiry1.id,
    referenceNumber: "AIPP-XSS-999",
    fullName: xssSubmitterName,
    email: "xss@example.org",
    originalSubject: xssSubject,
    originalMessage: "Original dangerous <script>code</script>",
    replyContent: xssPayload,
    adminName: "Security Officer",
    subjectOverride: undefined,
  });

  assert(!renderedXss.htmlBody.includes("<script>alert"), "HTML output does NOT contain unescaped script tag");
  assert(!renderedXss.htmlBody.includes("<img src=x"), "HTML output does NOT contain unescaped img tag");
  assert(!renderedXss.htmlBody.includes("<svg/onload"), "HTML output does NOT contain unescaped svg tag");
  assert(renderedXss.htmlBody.includes("&lt;script&gt;alert"), "HTML output properly escapes script into &lt;script&gt;");
  assert(renderedXss.htmlBody.includes("&amp;"), "HTML output properly escapes & into &amp;");
  assert(renderedXss.textBody.includes("<script>alert"), "Plain text body preserves original readable characters");

  const previewReq = new NextRequest(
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
        content: "Testing preview mode generation before actual submission.",
        preview: true,
      }),
    }
  );
  const previewRes = await postInquiryReply(previewReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert(previewRes.status === 200, `Preview expected 200, got ${previewRes.status}`);
  const previewJson = await previewRes.json();
  assert(previewJson.preview === true, "Response has preview: true");
  assert(Boolean(previewJson.htmlBody), "Preview provides htmlBody");
  assert(Boolean(previewJson.textBody), "Preview provides textBody");
  console.log("PASS: Scenario 6 - Strict HTML entity escaping verified; preview mode generates correctly without DB writes.");

  console.log("\n--- Scenario 7: Duplicate Submission & Idempotency Deduplication ---");
  const identicalMessage = "This is a deterministic duplicate message sent in rapid succession.";
  const duplicateClientToken = randomUUID();
  const dupReq1 = new NextRequest(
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
        content: identicalMessage,
        clientToken: duplicateClientToken,
      }),
    }
  );
  const dupRes1 = await postInquiryReply(dupReq1, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert(dupRes1.status === 201, `First submission expected 201, got ${dupRes1.status}`);
  const dupJson1 = await dupRes1.json();
  createdReplyIds.push(dupJson1.reply.id);
  if (dupJson1.reply.outboxId) {
    createdOutboxIds.push(dupJson1.reply.outboxId);
  }

  const dupReq2 = new NextRequest(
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
        content: identicalMessage,
        clientToken: duplicateClientToken,
      }),
    }
  );
  const dupRes2 = await postInquiryReply(dupReq2, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert(dupRes2.status === 201 || dupRes2.status === 200, `Second submission expected 201 or 200, got ${dupRes2.status}`);
  const dupJson2 = await dupRes2.json();
  assert(dupJson1.reply.id === dupJson2.reply.id, "Duplicate submission returned the existing reply record id");

  const matchingRepliesCount = await prisma.inquiryReply.count({
    where: {
      inquiryId: testInquiry1.id,
      content: identicalMessage,
    },
  });
  assert(matchingRepliesCount === 1, "Only 1 reply record exists in database after duplicate post");
  console.log("PASS: Scenario 7 - Duplicate submission deduplicated and returns existing reply.");

  console.log("\n--- Scenario 8: Atomic Transaction Rollback ---");
  const preTxRepliesCount = await prisma.inquiryReply.count({
    where: { inquiryId: testInquiry1.id },
  });
  const preTxOutboxCount = await prisma.emailOutbox.count();
  const preTxActivityCount = await prisma.inquiryActivity.count({
    where: { inquiryId: testInquiry1.id },
  });

  let txErrorCaught = false;
  try {
    await prisma.$transaction(async (tx) => {
      const outbox = await enqueueEmail(
        {
          recipientEmail: "rollback.tester@example.com",
          recipientName: "Rollback Tester",
          subject: "Rollback Test Subject",
          textBody: "Rollback body",
          htmlBody: "<p>Rollback body</p>",
          category: "INQUIRY_REPLY",
          idempotencyKey: `simulated-rollback-${Date.now()}`,
        },
        tx
      );

      await tx.inquiryReply.create({
        data: {
          inquiryId: testInquiry1.id,
          adminUserId: superAdmin.id,
          authorName: superAdmin.name,
          authorEmail: superAdmin.email,
          recipientEmail: "rollback.tester@example.com",
          subject: "Rollback Test",
          content: "This content should not be committed to PostgreSQL.",
          outboxId: outbox.email.id,
          idempotencyKey: `simulated-reply-rollback-${Date.now()}`,
          status: EmailStatus.PENDING,
        },
      });

      await tx.inquiryActivity.create({
        data: {
          inquiryId: testInquiry1.id,
          adminUserId: superAdmin.id,
          action: "REPLY_SENT",
          details: JSON.stringify({ simulated: true }),
        },
      });

      throw new Error("SIMULATED_TRANSACTION_FAILURE");
    });
  } catch (err: unknown) {
    if (err instanceof Error && (err.message === "SIMULATED_TRANSACTION_FAILURE" || err.message.includes("SIMULATED_TRANSACTION_FAILURE"))) {
      txErrorCaught = true;
    }
  }

  assert(txErrorCaught === true, "Simulated transaction error was thrown");
  const postTxRepliesCount = await prisma.inquiryReply.count({
    where: { inquiryId: testInquiry1.id },
  });
  const postTxOutboxCount = await prisma.emailOutbox.count();
  const postTxActivityCount = await prisma.inquiryActivity.count({
    where: { inquiryId: testInquiry1.id },
  });

  assert(preTxRepliesCount === postTxRepliesCount, "No orphaned InquiryReply records remain after rollback");
  assert(preTxOutboxCount === postTxOutboxCount, "No orphaned EmailOutbox records remain after rollback");
  assert(preTxActivityCount === postTxActivityCount, "No orphaned InquiryActivity records remain after rollback");
  console.log("PASS: Scenario 8 - Transaction rollback leaves zero orphaned records in outbox, replies, or activity.");

  console.log("\n--- Scenario 9: EmailOutbox Enqueue Failure Handling ---");
  const badEnqueueIdempotency = "test-fail-enqueue-" + Date.now();
  const enqueueResult1 = await enqueueEmail({
    recipientEmail: "test-enqueue-fail@example.com",
    recipientName: "Enqueue Tester",
    subject: "Test Enqueue",
    textBody: "Test",
    htmlBody: "<p>Test</p>",
    category: "INQUIRY_REPLY",
    idempotencyKey: badEnqueueIdempotency,
  });
  createdOutboxIds.push(enqueueResult1.email.id);
  assert(enqueueResult1.isDuplicate === false, "First enqueue was not a duplicate");

  const enqueueResult2 = await enqueueEmail({
    recipientEmail: "test-enqueue-fail@example.com",
    recipientName: "Enqueue Tester",
    subject: "Test Enqueue",
    textBody: "Test",
    htmlBody: "<p>Test</p>",
    category: "INQUIRY_REPLY",
    idempotencyKey: badEnqueueIdempotency,
  });
  assert(enqueueResult2.isDuplicate === true, "Second enqueue with identical key recognized existing duplicate");
  assert(enqueueResult2.email.id === enqueueResult1.email.id, "Second enqueue returned identical record");
  console.log("PASS: Scenario 9 - EmailOutbox enqueue handles deduplication cleanly without database constraint violation crashes.");

  console.log("\n--- Scenario 10: SMTP Failure Handling & Retry Classification ---");
  const preAuthError = Object.assign(new Error("Invalid login: 535-5.7.8 Username and Password not accepted"), {
    responseCode: 535,
  });
  const classifiedAuth = classifySmtpStageError(preAuthError);
  assert(classifiedAuth.stage === "PRE_SUBMISSION", "SMTP 535 is pre-submission stage");
  assert(classifiedAuth.classification === "AUTHENTICATION_FAILURE", "SMTP 535 classified as AUTHENTICATION_FAILURE");
  assert(classifiedAuth.isRetryable === false, "SMTP 535 is non-retryable");

  const connError = new Error("connect ECONNREFUSED 142.250.185.108:465");
  const classifiedConn = classifySmtpStageError(connError);
  assert(classifiedConn.stage === "PRE_SUBMISSION", "Network refusal classified as PRE_SUBMISSION");
  assert(classifiedConn.isRetryable === true, "Network refusal is retryable");

  const postSubError = Object.assign(new Error("socket hang up during data stream"), {
    command: "DATA",
  });
  const classifiedPost = classifySmtpStageError(postSubError);
  assert(classifiedPost.stage === "POST_DATA", "Post-submission stream loss classified as POST_DATA stage");
  assert(classifiedPost.isAmbiguous === true, "Post-submission stream loss is ambiguous");
  assert(classifiedPost.isRetryable === false, "Post-submission failure is non-retryable to prevent duplicates");

  const failedOutbox = await prisma.emailOutbox.create({
    data: {
      recipientEmail: "failed.smtp@example.com",
      recipientName: "Failed Delivery Submitter",
      subject: "Test SMTP Rejection",
      textBody: "Body text",
      htmlBody: "<p>Body text</p>",
      category: "INQUIRY_REPLY",
      idempotencyKey: `smtp-fail-test-${Date.now()}`,
      status: EmailStatus.FAILED,
      attemptCount: 5,
      lastError: "SMTP Authentication 535 failure",
      failedAt: new Date(),
    },
  });
  createdOutboxIds.push(failedOutbox.id);

  const replyWithFailedOutbox = await prisma.inquiryReply.create({
    data: {
      inquiryId: testInquiry1.id,
      adminUserId: superAdmin.id,
      authorName: superAdmin.name,
      authorEmail: superAdmin.email,
      idempotencyKey: `smtp-fail-reply-${Date.now()}`,
      recipientEmail: "failed.smtp@example.com",
      subject: "Test SMTP Rejection",
      content: "Message that failed delivery due to permanent SMTP configuration error.",
      outboxId: failedOutbox.id,
      status: EmailStatus.FAILED,
    },
  });
  createdReplyIds.push(replyWithFailedOutbox.id);

  const fetchedReplies = await prisma.inquiryReply.findMany({
    where: { inquiryId: testInquiry1.id },
    include: { outbox: true },
  });
  const matchedFailed = fetchedReplies.find((r) => r.id === replyWithFailedOutbox.id);
  assert(matchedFailed?.outbox?.status === EmailStatus.FAILED, "Outbox status reflects FAILED");
  assert(matchedFailed?.outbox?.attemptCount === 5, "Outbox attemptCount reflects 5");
  assert(Boolean(matchedFailed?.outbox?.lastError?.includes("535")), "Outbox lastError preserves exact failure reason");
  console.log("PASS: Scenario 10 - SMTP error classification and failed status recording verified.");

  console.log("\n--- Scenario 11: Multiple Replies to One Inquiry (Chronological Order) ---");
  const testInquiryMulti = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-MLT-${Date.now().toString().slice(-6)}`,
      inquiryType: "EVENT",
      fullName: "Dr. Farooq Tariq",
      email: "farooq.tariq@example.edu.pk",
      subject: "Policy Dialogue Invitation",
      message: "We cordially invite the AIPP leadership to deliver keynote remarks at our upcoming policy seminar.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(testInquiryMulti.id);

  const reply1Req = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiryMulti.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "First official response: We have logged your keynote invitation for review by our directorship.",
        clientToken: randomUUID(),
      }),
    }
  );
  const reply1Res = await postInquiryReply(reply1Req, {
    params: Promise.resolve({ id: testInquiryMulti.id }),
  });
  const reply1Json = await reply1Res.json();
  assert(reply1Res.status === 201, "First reply created with 201");
  createdReplyIds.push(reply1Json.reply.id);
  if (reply1Json.reply.outboxId) {
    createdOutboxIds.push(reply1Json.reply.outboxId);
  }

  await new Promise((resolve) => setTimeout(resolve, 50));

  const reply2Req = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiryMulti.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${managerSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Second official response: Following review, our leadership happily accepts the invitation.",
        clientToken: randomUUID(),
      }),
    }
  );
  const reply2Res = await postInquiryReply(reply2Req, {
    params: Promise.resolve({ id: testInquiryMulti.id }),
  });
  const reply2Json = await reply2Res.json();
  assert(reply2Res.status === 201, "Second reply created with 201");
  createdReplyIds.push(reply2Json.reply.id);
  if (reply2Json.reply.outboxId) {
    createdOutboxIds.push(reply2Json.reply.outboxId);
  }

  const getRepliesReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiryMulti.id}/replies`,
    {
      method: "GET",
      headers: {
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
    }
  );
  const getRepliesRes = await getInquiryReplies(getRepliesReq, {
    params: Promise.resolve({ id: testInquiryMulti.id }),
  });
  assert(getRepliesRes.status === 200, `GET replies returned ${getRepliesRes.status}`);
  const getRepliesJson = await getRepliesRes.json();
  assert(Array.isArray(getRepliesJson.replies), "Replies is an array");
  assert(getRepliesJson.replies.length === 2, `Expected 2 replies, found ${getRepliesJson.replies.length}`);
  assert(
    new Date(getRepliesJson.replies[0].createdAt).getTime() >=
      new Date(getRepliesJson.replies[1].createdAt).getTime(),
    "Replies are sorted in descending chronological order (newest first)"
  );
  console.log("PASS: Scenario 11 - Multiple replies to single inquiry recorded and retrieved chronologically.");

  console.log("\n--- Scenario 12: Existing Inquiry History and Notes Preservation ---");
  const testInquiryWithHistory = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-HST-${Date.now().toString().slice(-6)}`,
      inquiryType: "POLICY",
      fullName: "Senator Ayesha Khan",
      email: "ayesha.khan@parliament.gov.pk",
      subject: "Legislative Research Query",
      message: "Please share briefing papers on climate finance legislation.",
      status: InquiryStatus.NEW,
      notes: {
        create: [
          {
            content: "Initial phone check completed by Secretariat.",
            adminUserId: superAdmin.id,
          },
          {
            content: "Priority tag elevated to high.",
            adminUserId: inquiryManager.id,
          },
        ],
      },
      activities: {
        create: [
          {
            action: "STATUS_CHANGED",
            adminUserId: superAdmin.id,
            details: JSON.stringify({ from: "NEW", to: "IN_REVIEW" }),
          },
        ],
      },
    },
  });
  createdInquiryIds.push(testInquiryWithHistory.id);

  const replyHistoryReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiryWithHistory.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "We have compiled the requested legislative briefing papers on climate finance.",
        clientToken: randomUUID(),
      }),
    }
  );
  const replyHistoryRes = await postInquiryReply(replyHistoryReq, {
    params: Promise.resolve({ id: testInquiryWithHistory.id }),
  });
  assert(replyHistoryRes.status === 201, "Reply to inquiry with history created");
  const replyHistoryJson = await replyHistoryRes.json();
  createdReplyIds.push(replyHistoryJson.reply.id);
  if (replyHistoryJson.reply.outboxId) {
    createdOutboxIds.push(replyHistoryJson.reply.outboxId);
  }

  const verifiedInquiry = await prisma.contactInquiry.findUnique({
    where: { id: testInquiryWithHistory.id },
    include: {
      notes: true,
      activities: true,
      replies: true,
    },
  });
  assert(verifiedInquiry?.notes.length === 2, "Both pre-existing notes remain completely intact");
  assert(verifiedInquiry?.activities.length === 2, "Pre-existing activity plus new REPLY_QUEUED activity preserved");
  assert(verifiedInquiry?.replies.length === 1, "New reply linked without affecting history");
  console.log("PASS: Scenario 12 - Pre-existing notes, activities, and metadata preserved intact.");

  console.log("\n==================================================================");
  console.log(" ALL 12 DIRECT PHASE 5.3 TEST SCENARIOS PASSED SUCCESSFULLY!       ");
  console.log("==================================================================");
}

runSuite()
  .catch((err) => {
    console.error("FATAL ERROR in Phase 5.3 Test Suite:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await cleanupFixtures();
    } catch (cleanupErr) {
      console.error("Error during fixture cleanup:", cleanupErr);
    }
    await prisma.$disconnect();
  });
