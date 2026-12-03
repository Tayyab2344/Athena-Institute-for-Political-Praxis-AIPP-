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
  throw new Error("FATAL: Test suite must run against isolated rehearsal branch only.");
}

const prisma = new PrismaClient({
  datasources: {
    db: { url: rehearsalConnection.url },
  },
});

async function runPhase5311Suite() {
  const {
    GET: getInquiryDetail,
    DELETE: deleteInquiry,
  } = await import("../src/app/api/inquiries/[id]/route");
  const {
    GET: getInquiryReplies,
    POST: postInquiryReply,
  } = await import("../src/app/api/inquiries/[id]/replies/route");
  const {
    createAdminSession,
    SESSION_COOKIE_NAME,
  } = await import("../src/lib/auth/session");
  const {
    classifySmtpStageError,
    syncInquiryReplyOnOutboxTransition,
  } = await import("../src/lib/email/email-worker");
  const { sanitizeReplyDeliveryError } = await import("../src/lib/email/inquiry-replies");

  console.log("==================================================================");
  console.log(" AIPP PHASE 5.3.1.1: FINAL SAFETY & DELIVERY AUDIT TEST SUITE    ");
  console.log("==================================================================");

  const baselineInquiries = await prisma.contactInquiry.count();
  console.log(`Connected to isolated test database. Current inquiries: ${baselineInquiries}`);

  const createdAdminIds: string[] = [];
  const createdInquiryIds: string[] = [];
  const createdReplyIds: string[] = [];
  const createdOutboxIds: string[] = [];

  const superAdmin = await prisma.adminUser.upsert({
    where: { email: "audit5311.superadmin@aipp.gov.pk" },
    update: { status: AdminStatus.ACTIVE },
    create: {
      email: "audit5311.superadmin@aipp.gov.pk",
      passwordHash: "$2b$10$abcdefghijklmnopqrstuvwxyz01234567890123456789012345678",
      name: "Dr. Audit SuperAdmin",
      role: AdminRole.SUPER_ADMIN,
      status: AdminStatus.ACTIVE,
    },
  });
  createdAdminIds.push(superAdmin.id);

  const inquiryManager = await prisma.adminUser.upsert({
    where: { email: "audit5311.manager@aipp.gov.pk" },
    update: { status: AdminStatus.ACTIVE },
    create: {
      email: "audit5311.manager@aipp.gov.pk",
      passwordHash: "$2b$10$abcdefghijklmnopqrstuvwxyz01234567890123456789012345678",
      name: "Haris Manager",
      role: AdminRole.INQUIRY_MANAGER,
      status: AdminStatus.ACTIVE,
    },
  });
  createdAdminIds.push(inquiryManager.id);

  const superSession = await createAdminSession(superAdmin.id);
  const managerSession = await createAdminSession(inquiryManager.id);

  console.log("\n--- PART 1: INQUIRY DELETION & ARCHIVAL PROTECTION ---");

  const inquiryWithReplies = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-AUD-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Zainab Tariq",
      email: `zainab.audit.${Date.now()}@example.com`,
      subject: "Audit Inquiry With Replies",
      message: "This inquiry will receive official replies and test deletion safeguards.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(inquiryWithReplies.id);

  const replyTokenPart1 = randomUUID();
  const initialReplyReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${inquiryWithReplies.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Official reply sent to test archival and deletion constraints.",
        clientToken: replyTokenPart1,
      }),
    }
  );
  const initialReplyRes = await postInquiryReply(initialReplyReq, {
    params: Promise.resolve({ id: inquiryWithReplies.id }),
  });
  assert.strictEqual(initialReplyRes.status, 201, "Initial reply created with 201");
  const initialReplyJson = await initialReplyRes.json();
  createdReplyIds.push(initialReplyJson.reply.id);
  if (initialReplyJson.reply.outboxId) createdOutboxIds.push(initialReplyJson.reply.outboxId);

  const hardDeleteAttemptReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${inquiryWithReplies.id}?hard=true`,
    {
      method: "DELETE",
      headers: {
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
    }
  );
  const hardDeleteAttemptRes = await deleteInquiry(hardDeleteAttemptReq, {
    params: Promise.resolve({ id: inquiryWithReplies.id }),
  });
  assert.strictEqual(
    hardDeleteAttemptRes.status,
    409,
    "Hard deletion of inquiry with replies must be blocked with HTTP 409 Conflict"
  );
  const hardDeleteAttemptJson = await hardDeleteAttemptRes.json();
  assert.strictEqual(hardDeleteAttemptJson.code, "INQUIRY_HAS_REPLIES");
  assert(hardDeleteAttemptJson.replyCount >= 1);

  let directDeleteThrew = false;
  try {
    await prisma.contactInquiry.delete({
      where: { id: inquiryWithReplies.id },
    });
  } catch (err: unknown) {
    directDeleteThrew = true;
    const errObj = err as { code?: string; message?: string };
    const errMsgLower = String(errObj.message || "").toLowerCase();
    assert(
      errObj.code === "P2003" ||
        errObj.code === "P2014" ||
        errMsgLower.includes("foreign key constraint") ||
        errMsgLower.includes("violates restrict setting") ||
        errMsgLower.includes("23001"),
      `Direct Prisma delete throws foreign key constraint violation (Restrict), got: ${errObj.message}`
    );
  }
  assert.strictEqual(directDeleteThrew, true, "Direct database delete strictly prevented by onDelete: Restrict");

  const softDeleteReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${inquiryWithReplies.id}`,
    {
      method: "DELETE",
      headers: {
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
    }
  );
  const softDeleteRes = await deleteInquiry(softDeleteReq, {
    params: Promise.resolve({ id: inquiryWithReplies.id }),
  });
  assert.strictEqual(softDeleteRes.status, 200, "Soft deletion / archival returns HTTP 200 OK");
  const softDeleteJson = await softDeleteRes.json();
  assert.strictEqual(softDeleteJson.success, true);
  assert.strictEqual(softDeleteJson.archived, true);

  const inquiryAfterArchival = await prisma.contactInquiry.findUnique({
    where: { id: inquiryWithReplies.id },
  });
  assert.strictEqual(inquiryAfterArchival?.status, InquiryStatus.ARCHIVED, "Inquiry transitioned to ARCHIVED status");

  const repliesAfterArchival = await prisma.inquiryReply.findMany({
    where: { inquiryId: inquiryWithReplies.id },
  });
  assert.strictEqual(repliesAfterArchival.length, 1, "Historical reply preserved in database after archival");

  const getArchivedInquiryReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${inquiryWithReplies.id}`,
    {
      method: "GET",
      headers: {
        "host": "localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
    }
  );
  const getArchivedInquiryRes = await getInquiryDetail(getArchivedInquiryReq, {
    params: Promise.resolve({ id: inquiryWithReplies.id }),
  });
  assert.strictEqual(getArchivedInquiryRes.status, 200, "GET detail on archived inquiry succeeds (200)");
  const archivedInquiryDetail = await getArchivedInquiryRes.json();
  assert.strictEqual(archivedInquiryDetail.inquiry.status, InquiryStatus.ARCHIVED);
  assert.strictEqual(archivedInquiryDetail.inquiry.replies.length, 1, "Replies accessible on archived inquiry detail");

  const getArchivedRepliesReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${inquiryWithReplies.id}/replies`,
    {
      method: "GET",
      headers: {
        "host": "localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
    }
  );
  const getArchivedRepliesRes = await getInquiryReplies(getArchivedRepliesReq, {
    params: Promise.resolve({ id: inquiryWithReplies.id }),
  });
  assert.strictEqual(getArchivedRepliesRes.status, 200, "GET /replies on archived inquiry succeeds (200)");
  const archivedRepliesList = await getArchivedRepliesRes.json();
  assert.strictEqual(archivedRepliesList.replies.length, 1, "Historical replies fully readable via API after archival");

  const cleanInquiry = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-CLN-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Clean Deletion Test",
      email: `clean.delete.${Date.now()}@example.com`,
      subject: "Zero Replies Clean Deletion",
      message: "This inquiry has zero replies and can safely be permanently removed.",
      status: InquiryStatus.NEW,
    },
  });

  const cleanDeleteReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${cleanInquiry.id}?hard=true`,
    {
      method: "DELETE",
      headers: {
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
    }
  );
  const cleanDeleteRes = await deleteInquiry(cleanDeleteReq, {
    params: Promise.resolve({ id: cleanInquiry.id }),
  });
  assert.strictEqual(cleanDeleteRes.status, 200, "Clean inquiry hard delete returns 200");
  const cleanDeleteJson = await cleanDeleteRes.json();
  assert.strictEqual(cleanDeleteJson.deleted, true);

  const verifyCleanDeleted = await prisma.contactInquiry.findUnique({
    where: { id: cleanInquiry.id },
  });
  assert.strictEqual(verifyCleanDeleted, null, "Clean inquiry permanently removed");
  console.log("PASS: Part 1 - Inquiry deletion and archival safeguards verified with database-level referential integrity.");

  console.log("\n--- PART 2: STAGE-AWARE SMTP ERROR CLASSIFICATION (10 SCENARIOS) ---");

  const err1 = { code: "ENOTFOUND", message: "getaddrinfo ENOTFOUND smtp.gmail.com" };
  const c1 = classifySmtpStageError(err1);
  assert.strictEqual(c1.stage, "PRE_SUBMISSION");
  assert.strictEqual(c1.classification, "DNS_FAILURE");
  assert.strictEqual(c1.isRetryable, true);
  assert.strictEqual(c1.isAmbiguous, false);
  const s1 = sanitizeReplyDeliveryError(c1.reason);
  assert.strictEqual(s1?.category, "DNS_RESOLUTION_ERROR");
  console.log("PASS: Scenario 1 - DNS failure correctly classified as PRE_SUBMISSION retryable.");

  const err2 = { code: "ETIMEDOUT", command: "CONN", message: "connect ETIMEDOUT 142.250.102.108:587" };
  const c2 = classifySmtpStageError(err2);
  assert.strictEqual(c2.stage, "PRE_SUBMISSION");
  assert.strictEqual(c2.classification, "TCP_CONNECTION_FAILURE");
  assert.strictEqual(c2.isRetryable, true);
  assert.strictEqual(c2.isAmbiguous, false);
  const s2 = sanitizeReplyDeliveryError(c2.reason);
  assert.strictEqual(s2?.category, "NETWORK_TIMEOUT");
  console.log("PASS: Scenario 2 - TCP connection timeout correctly classified as PRE_SUBMISSION retryable.");

  const err3 = { code: "CERT_HAS_EXPIRED", stage: "TLS_HANDSHAKE", message: "certificate has expired" };
  const c3 = classifySmtpStageError(err3);
  assert.strictEqual(c3.stage, "PRE_SUBMISSION");
  assert.strictEqual(c3.classification, "TLS_HANDSHAKE_FAILURE");
  assert.strictEqual(c3.isPermanent, true);
  assert.strictEqual(c3.isRetryable, false);
  const s3 = sanitizeReplyDeliveryError(c3.reason);
  assert.strictEqual(s3?.category, "TLS_CERTIFICATE_ERROR");
  console.log("PASS: Scenario 3 - TLS certificate expiry classified as PRE_SUBMISSION permanent.");

  const err4 = { responseCode: 535, command: "AUTH", message: "535 5.7.8 Username and Password not accepted" };
  const c4 = classifySmtpStageError(err4);
  assert.strictEqual(c4.stage, "PRE_SUBMISSION");
  assert.strictEqual(c4.classification, "AUTHENTICATION_FAILURE");
  assert.strictEqual(c4.isPermanent, true);
  assert.strictEqual(c4.isRetryable, false);
  const s4 = sanitizeReplyDeliveryError(c4.reason);
  assert.strictEqual(s4?.category, "AUTHENTICATION_ERROR");
  console.log("PASS: Scenario 4 - SMTP auth rejection (535) classified as PRE_SUBMISSION permanent.");

  const err5 = { responseCode: 454, message: "454 4.7.0 Temporary authentication failure" };
  const c5 = classifySmtpStageError(err5);
  assert.strictEqual(c5.stage, "PRE_SUBMISSION");
  assert.strictEqual(c5.classification, "AUTHENTICATION_TEMPORARY");
  assert.strictEqual(c5.isPermanent, false);
  assert.strictEqual(c5.isRetryable, true);
  const s5 = sanitizeReplyDeliveryError(c5.reason);
  assert.strictEqual(s5?.category, "AUTHENTICATION_ERROR");
  console.log("PASS: Scenario 5 - Temporary SMTP 454 classified as PRE_SUBMISSION retryable.");

  const err6 = { responseCode: 550, message: "550 5.1.1 User unknown" };
  const c6 = classifySmtpStageError(err6);
  assert.strictEqual(c6.classification, "PERMANENT_REJECTION");
  assert.strictEqual(c6.isPermanent, true);
  assert.strictEqual(c6.isRetryable, false);
  const s6 = sanitizeReplyDeliveryError(c6.reason);
  assert.strictEqual(s6?.category, "RECIPIENT_REJECTED");
  console.log("PASS: Scenario 6 - Recipient rejection (550) classified as PERMANENT_REJECTION.");

  const err7 = { code: "ETIMEDOUT", command: "MAIL", message: "Connection lost during MAIL FROM command" };
  const c7 = classifySmtpStageError(err7);
  assert.strictEqual(c7.stage, "PRE_SUBMISSION");
  assert.strictEqual(c7.classification, "PRE_DATA_CONNECTION_LOSS");
  assert.strictEqual(c7.isRetryable, true);
  assert.strictEqual(c7.isAmbiguous, false);
  const s7 = sanitizeReplyDeliveryError(c7.reason);
  assert.strictEqual(s7?.category, "NETWORK_TIMEOUT");
  console.log("PASS: Scenario 7 - Timeout before DATA correctly classified as PRE_SUBMISSION retryable.");

  const err8 = { code: "ETIMEDOUT", command: "DATA", message: "Connection timed out waiting for remote server response after DATA block" };
  const c8 = classifySmtpStageError(err8);
  assert.strictEqual(c8.stage, "POST_DATA");
  assert.strictEqual(c8.classification, "POST_DATA_AMBIGUOUS");
  assert.strictEqual(c8.isAmbiguous, true);
  assert.strictEqual(c8.isRetryable, false);
  assert.strictEqual(c8.isPermanent, false);
  const s8 = sanitizeReplyDeliveryError(c8.reason);
  assert.strictEqual(s8?.category, "AMBIGUOUS_DELIVERY");
  assert(Boolean(s8?.explanation.includes("uncertain") && s8?.explanation.includes("duplicate")));
  console.log("PASS: Scenario 8 - Timeout after DATA classified as POST_DATA ambiguous, fails closed to manual review.");

  const err9 = { stage: "POST_ACCEPTANCE", message: "PrismaClientKnownRequestError: DB connection pool exhausted after message acceptance" };
  const c9 = classifySmtpStageError(err9);
  assert.strictEqual(c9.stage, "POST_DATA");
  assert.strictEqual(c9.classification, "POST_ACCEPTANCE_DB_FAILURE");
  assert.strictEqual(c9.isAmbiguous, true);
  assert.strictEqual(c9.isRetryable, false);
  const s9 = sanitizeReplyDeliveryError(c9.reason);
  assert.strictEqual(s9?.category, "AMBIGUOUS_DELIVERY");
  console.log("PASS: Scenario 9 - Post-acceptance DB error classified as POST_DATA ambiguous.");

  const rawSensitiveString =
    "Error in nodemailer SMTP transport: 535-5.7.8 Username and Password not accepted. User: internal.mailer@gmail.com, Host: smtp.internal.gov:587 at SMTPConnection._formatError (/usr/local/node/lib/smtp.js:100:15)";
  const s10 = sanitizeReplyDeliveryError(rawSensitiveString);
  assert.strictEqual(s10?.category, "AUTHENTICATION_ERROR");
  assert(!JSON.stringify(s10).includes("internal.mailer@gmail.com"));
  assert(!JSON.stringify(s10).includes("smtp.internal.gov"));
  assert(!JSON.stringify(s10).includes("SMTPConnection._formatError"));
  assert(!JSON.stringify(s10).includes("535-5.7.8"));
  console.log("PASS: Scenario 10 - Sanitized API responses strip all credentials, internal hosts, and stack traces.");

  console.log("\n--- PART 3: REQUEST IDEMPOTENCY SEMANTICS ---");

  const testInquiryPart3 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-IDM-${Date.now().toString().slice(-6)}`,
      inquiryType: "POLICY",
      fullName: "Asad Umar",
      email: `asad.audit.${Date.now()}@example.com`,
      subject: "AI Governance Policy Paper",
      message: "Requesting guidance on regulatory sandbox standards.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(testInquiryPart3.id);

  const missingTokenReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiryPart3.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Attempting submission without clientToken to test strict validation.",
      }),
    }
  );
  const missingTokenRes = await postInquiryReply(missingTokenReq, {
    params: Promise.resolve({ id: testInquiryPart3.id }),
  });
  assert.strictEqual(missingTokenRes.status, 400, "Missing clientToken returns HTTP 400 Bad Request");
  const missingTokenJson = await missingTokenRes.json();
  assert(Boolean(missingTokenJson.error && missingTokenJson.error.includes("clientToken")));

  const shortTokenReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiryPart3.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Attempting submission with token less than 8 characters.",
        clientToken: "abc",
      }),
    }
  );
  const shortTokenRes = await postInquiryReply(shortTokenReq, {
    params: Promise.resolve({ id: testInquiryPart3.id }),
  });
  assert.strictEqual(shortTokenRes.status, 400, "Short clientToken returns HTTP 400 Bad Request");

  const stableToken = randomUUID();
  const initialPayloadContent = "Official response to your inquiry regarding regulatory sandbox standards.";

  const firstSubmissionReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiryPart3.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: initialPayloadContent,
        clientToken: stableToken,
      }),
    }
  );
  const firstSubmissionRes = await postInquiryReply(firstSubmissionReq, {
    params: Promise.resolve({ id: testInquiryPart3.id }),
  });
  assert.strictEqual(firstSubmissionRes.status, 201, "First submission succeeds with HTTP 201 Created");
  const firstSubmissionJson = await firstSubmissionRes.json();
  const initialReplyId = firstSubmissionJson.reply.id;
  createdReplyIds.push(initialReplyId);
  if (firstSubmissionJson.reply.outboxId) createdOutboxIds.push(firstSubmissionJson.reply.outboxId);

  const baselineOutboxCount = await prisma.emailOutbox.count({
    where: { recipientEmail: testInquiryPart3.email },
  });
  assert.strictEqual(baselineOutboxCount, 1, "Exactly one outbox record created initially");

  const retrySubmissionReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiryPart3.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: initialPayloadContent,
        clientToken: stableToken,
      }),
    }
  );
  const retrySubmissionRes = await postInquiryReply(retrySubmissionReq, {
    params: Promise.resolve({ id: testInquiryPart3.id }),
  });
  assert.strictEqual(retrySubmissionRes.status, 200, "Retried identical submission returns HTTP 200 OK");
  const retrySubmissionJson = await retrySubmissionRes.json();
  assert.strictEqual(retrySubmissionJson.reply.id, initialReplyId, "Retried request returns exact initial reply ID");

  const outboxCountAfterRetry = await prisma.emailOutbox.count({
    where: { recipientEmail: testInquiryPart3.email },
  });
  assert.strictEqual(outboxCountAfterRetry, 1, "Retry creates ZERO additional outbox records");

  const replyCountAfterRetry = await prisma.inquiryReply.count({
    where: { inquiryId: testInquiryPart3.id },
  });
  assert.strictEqual(replyCountAfterRetry, 1, "Retry creates ZERO additional reply records");

  const modifiedContentReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiryPart3.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Modified payload content using the exact same clientToken as before.",
        clientToken: stableToken,
      }),
    }
  );
  const modifiedContentRes = await postInquiryReply(modifiedContentReq, {
    params: Promise.resolve({ id: testInquiryPart3.id }),
  });
  assert.strictEqual(modifiedContentRes.status, 409, "Reusing token with modified content returns HTTP 409 Conflict");
  const modifiedContentJson = await modifiedContentRes.json();
  assert(Boolean(modifiedContentJson.error && modifiedContentJson.error.includes("different reply content")));

  const secondInquiryPart3 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-SEC-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Different Recipient",
      email: `diff.recipient.${Date.now()}@example.com`,
      subject: "Second Inquiry",
      message: "Testing cross-inquiry idempotency token isolation.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(secondInquiryPart3.id);

  const diffInquiryTokenReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${secondInquiryPart3.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: initialPayloadContent,
        clientToken: stableToken,
      }),
    }
  );
  const diffInquiryTokenRes = await postInquiryReply(diffInquiryTokenReq, {
    params: Promise.resolve({ id: secondInquiryPart3.id }),
  });
  assert.strictEqual(diffInquiryTokenRes.status, 409, "Reusing token for different inquiry returns HTTP 409 Conflict");
  const diffInquiryTokenJson = await diffInquiryTokenRes.json();
  assert(Boolean(diffInquiryTokenJson.error && diffInquiryTokenJson.error.includes("different inquiry")));

  const duplicateContentToken = randomUUID();
  const duplicateContentReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiryPart3.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: initialPayloadContent,
        clientToken: duplicateContentToken,
      }),
    }
  );
  const duplicateContentRes = await postInquiryReply(duplicateContentReq, {
    params: Promise.resolve({ id: testInquiryPart3.id }),
  });
  assert.strictEqual(duplicateContentRes.status, 409, "New token with duplicate content within 60s returns HTTP 409 Conflict");
  const duplicateContentJson = await duplicateContentRes.json();
  assert(Boolean(duplicateContentJson.error && duplicateContentJson.error.includes("60 seconds")));

  const olderOutboxPart3 = await prisma.emailOutbox.create({
    data: {
      recipientEmail: testInquiryPart3.email,
      subject: "Re: AI Governance Policy Paper",
      textBody: "Past duplicate test body",
      htmlBody: "<p>Past duplicate test body</p>",
      category: "INQUIRY_REPLY",
      idempotencyKey: `old-part3-outbox-${Date.now()}`,
      status: EmailStatus.ACCEPTED_BY_SMTP,
      attemptCount: 1,
    },
  });
  createdOutboxIds.push(olderOutboxPart3.id);

  const agedContent = "Recurring status report content that can legitimately be resent after the duplicate window.";
  const agedReply = await prisma.inquiryReply.create({
    data: {
      inquiryId: testInquiryPart3.id,
      adminUserId: superAdmin.id,
      authorName: superAdmin.name,
      authorEmail: superAdmin.email,
      idempotencyKey: `aged-reply-key-${Date.now()}`,
      recipientEmail: testInquiryPart3.email,
      subject: "Re: AI Governance Policy Paper",
      content: agedContent,
      outboxId: olderOutboxPart3.id,
      status: EmailStatus.ACCEPTED_BY_SMTP,
      createdAt: new Date(Date.now() - 75000),
    },
  });
  createdReplyIds.push(agedReply.id);

  const agedResendToken = randomUUID();
  const agedResendReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiryPart3.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: agedContent,
        clientToken: agedResendToken,
      }),
    }
  );
  const agedResendRes = await postInquiryReply(agedResendReq, {
    params: Promise.resolve({ id: testInquiryPart3.id }),
  });
  assert.strictEqual(agedResendRes.status, 201, "Intentional resend of same content with new token after 60s returns HTTP 201");
  const agedResendJson = await agedResendRes.json();
  createdReplyIds.push(agedResendJson.reply.id);
  if (agedResendJson.reply.outboxId) createdOutboxIds.push(agedResendJson.reply.outboxId);

  const concurrentToken = randomUUID();
  const concurrentContent = "Simultaneous double click test content for Part 3 concurrency verification.";

  const concReqA = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiryPart3.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: concurrentContent,
        clientToken: concurrentToken,
      }),
    }
  );

  const concReqB = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiryPart3.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: concurrentContent,
        clientToken: concurrentToken,
      }),
    }
  );

  const [concResA, concResB] = await Promise.all([
    postInquiryReply(concReqA, { params: Promise.resolve({ id: testInquiryPart3.id }) }),
    postInquiryReply(concReqB, { params: Promise.resolve({ id: testInquiryPart3.id }) }),
  ]);

  assert(concResA.status === 201 || concResA.status === 200);
  assert(concResB.status === 201 || concResB.status === 200);

  const concJsonA = await concResA.json();
  const concJsonB = await concResB.json();
  assert.strictEqual(concJsonA.reply.id, concJsonB.reply.id, "Concurrent submissions resolve to the exact same reply ID");
  createdReplyIds.push(concJsonA.reply.id);
  if (concJsonA.reply.outboxId) createdOutboxIds.push(concJsonA.reply.outboxId);

  const persistedConcurrentReplies = await prisma.inquiryReply.findMany({
    where: { idempotencyKey: `reply-token:${concurrentToken}` },
  });
  assert.strictEqual(persistedConcurrentReplies.length, 1, "Exactly one reply persisted for concurrent submissions");
  console.log("PASS: Part 3 - Request idempotency and token collision semantics strictly enforced.");

  console.log("\n--- PART 4: DELIVERY STATUS CONSISTENCY & AUDIT EVENTS ---");

  const testInquiryPart4 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-STS-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Audit Trail Verifier",
      email: `audit.trail.${Date.now()}@example.com`,
      subject: "Audit Trail Integrity Verification",
      message: "Testing lifecycle transitions and duplicate audit event suppression.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(testInquiryPart4.id);

  const outboxPart4 = await prisma.emailOutbox.create({
    data: {
      recipientEmail: testInquiryPart4.email,
      subject: "Lifecycle Audit Verification",
      textBody: "Lifecycle audit body",
      htmlBody: "<p>Lifecycle audit body</p>",
      category: "INQUIRY_REPLY",
      idempotencyKey: `lifecycle-part4-${Date.now()}`,
      status: EmailStatus.PENDING,
      attemptCount: 0,
    },
  });
  createdOutboxIds.push(outboxPart4.id);

  const replyPart4 = await prisma.inquiryReply.create({
    data: {
      inquiryId: testInquiryPart4.id,
      adminUserId: superAdmin.id,
      authorName: superAdmin.name,
      authorEmail: superAdmin.email,
      idempotencyKey: `reply-part4-${Date.now()}`,
      recipientEmail: testInquiryPart4.email,
      subject: "Lifecycle Audit Verification",
      content: "Verifying exact status synchronization across worker lifecycle.",
      outboxId: outboxPart4.id,
      status: EmailStatus.PENDING,
    },
  });
  createdReplyIds.push(replyPart4.id);

  await syncInquiryReplyOnOutboxTransition(outboxPart4.id, EmailStatus.PROCESSING);
  const replyProc = await prisma.inquiryReply.findUnique({ where: { id: replyPart4.id } });
  assert.strictEqual(replyProc?.status, EmailStatus.PROCESSING);

  await syncInquiryReplyOnOutboxTransition(outboxPart4.id, EmailStatus.ACCEPTED_BY_SMTP);
  const replyAcc = await prisma.inquiryReply.findUnique({ where: { id: replyPart4.id } });
  assert.strictEqual(replyAcc?.status, EmailStatus.ACCEPTED_BY_SMTP);

  const acceptedCount1 = await prisma.inquiryActivity.count({
    where: { inquiryId: testInquiryPart4.id, action: "REPLY_ACCEPTED_BY_SMTP" },
  });
  assert.strictEqual(acceptedCount1, 1, "Exactly 1 REPLY_ACCEPTED_BY_SMTP activity recorded");

  await syncInquiryReplyOnOutboxTransition(outboxPart4.id, EmailStatus.ACCEPTED_BY_SMTP);
  const acceptedCount2 = await prisma.inquiryActivity.count({
    where: { inquiryId: testInquiryPart4.id, action: "REPLY_ACCEPTED_BY_SMTP" },
  });
  assert.strictEqual(acceptedCount2, 1, "Repeated ACCEPTED_BY_SMTP call does NOT duplicate audit activity");

  await prisma.emailOutbox.update({
    where: { id: outboxPart4.id },
    data: {
      status: EmailStatus.FAILED,
      attemptCount: 3,
      lastError: "Connection lost during transmission",
      failedAt: new Date(),
    },
  });
  await syncInquiryReplyOnOutboxTransition(outboxPart4.id, EmailStatus.FAILED);
  const replyFail = await prisma.inquiryReply.findUnique({ where: { id: replyPart4.id } });
  assert.strictEqual(replyFail?.status, EmailStatus.FAILED);

  const failedCount1 = await prisma.inquiryActivity.count({
    where: { inquiryId: testInquiryPart4.id, action: "REPLY_FAILED" },
  });
  assert.strictEqual(failedCount1, 1, "Exactly 1 REPLY_FAILED activity recorded");

  await syncInquiryReplyOnOutboxTransition(outboxPart4.id, EmailStatus.FAILED);
  const failedCount2 = await prisma.inquiryActivity.count({
    where: { inquiryId: testInquiryPart4.id, action: "REPLY_FAILED" },
  });
  assert.strictEqual(failedCount2, 1, "Repeated FAILED call does NOT duplicate audit activity");

  const manualRetryReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiryPart4.id}/replies`,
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
        replyId: replyPart4.id,
      }),
    }
  );
  const manualRetryRes = await postInquiryReply(manualRetryReq, {
    params: Promise.resolve({ id: testInquiryPart4.id }),
  });
  assert.strictEqual(manualRetryRes.status, 200);
  const manualRetryJson = await manualRetryRes.json();
  assert.strictEqual(manualRetryJson.reply.status, EmailStatus.PENDING, "Reply status reset to PENDING (never a fictitious RETRY status)");

  const outboxAfterManualRetry = await prisma.emailOutbox.findUnique({
    where: { id: outboxPart4.id },
  });
  assert.strictEqual(outboxAfterManualRetry?.status, EmailStatus.PENDING, "Outbox status reset to PENDING");
  assert.strictEqual(outboxAfterManualRetry?.attemptCount, 0, "Outbox attemptCount reset to 0");
  assert.strictEqual(outboxAfterManualRetry?.lastError, null, "Outbox lastError cleared");

  const retryActivityCount = await prisma.inquiryActivity.count({
    where: { inquiryId: testInquiryPart4.id, action: "REPLY_RETRY_REQUESTED" },
  });
  assert.strictEqual(retryActivityCount, 1, "Exactly 1 REPLY_RETRY_REQUESTED activity recorded");
  console.log("PASS: Part 4 - Status lifecycle, outbox mirroring, and non-duplicative audit events verified.");

  console.log("\n==================================================================");
  console.log(" ALL PHASE 5.3.1.1 AUDIT & DELIVERY SAFETY TESTS PASSED!          ");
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

runPhase5311Suite()
  .catch((err) => {
    console.error("FATAL ERROR in Phase 5.3.1.1 Suite:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
