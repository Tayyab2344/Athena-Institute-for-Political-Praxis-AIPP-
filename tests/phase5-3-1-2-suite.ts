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

async function runPhase5312Suite() {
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
  console.log(" AIPP PHASE 5.3.1.2: FINAL CONCURRENCY & TOKEN LIFECYCLE SUITE   ");
  console.log("==================================================================");

  const baselineInquiries = await prisma.contactInquiry.count();
  console.log(`Connected to isolated test database. Current inquiries: ${baselineInquiries}`);

  const createdAdminIds: string[] = [];
  const createdInquiryIds: string[] = [];
  const createdReplyIds: string[] = [];
  const createdOutboxIds: string[] = [];

  const superAdmin = await prisma.adminUser.upsert({
    where: { email: "phase5312.superadmin@aipp.gov.pk" },
    update: { status: AdminStatus.ACTIVE },
    create: {
      email: "phase5312.superadmin@aipp.gov.pk",
      passwordHash: "$2b$10$abcdefghijklmnopqrstuvwxyz01234567890123456789012345678",
      name: "Dr. Phase5312 SuperAdmin",
      role: AdminRole.SUPER_ADMIN,
      status: AdminStatus.ACTIVE,
    },
  });
  createdAdminIds.push(superAdmin.id);

  const secondAdmin = await prisma.adminUser.upsert({
    where: { email: "phase5312.secondadmin@aipp.gov.pk" },
    update: { status: AdminStatus.ACTIVE },
    create: {
      email: "phase5312.secondadmin@aipp.gov.pk",
      passwordHash: "$2b$10$abcdefghijklmnopqrstuvwxyz01234567890123456789012345678",
      name: "Sohail Case Officer",
      role: AdminRole.INQUIRY_MANAGER,
      status: AdminStatus.ACTIVE,
    },
  });
  createdAdminIds.push(secondAdmin.id);

  const superSession = await createAdminSession(superAdmin.id);
  const secondSession = await createAdminSession(secondAdmin.id);

  console.log("\n--- SECTION 1: REPLY FORM IDEMPOTENCY-TOKEN LIFECYCLE ---");

  const testInquiry1 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-SEC1-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Naveed Qureshi",
      email: `naveed.sec1.${Date.now()}@example.com`,
      subject: "Token Lifecycle Inquiry",
      message: "Testing strict token lifecycle rules across multiple logical submissions.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(testInquiry1.id);

  const token1 = randomUUID();
  const payload1 = "First logical official reply message sent to verify successful creation.";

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
        content: payload1,
        clientToken: token1,
      }),
    }
  );
  const res1 = await postInquiryReply(req1, { params: Promise.resolve({ id: testInquiry1.id }) });
  assert.strictEqual(res1.status, 201, "Test 1.1: First reply succeeds with 201 Created");
  const json1 = await res1.json();
  const reply1Id = json1.reply.id;
  createdReplyIds.push(reply1Id);
  if (json1.reply.outboxId) createdOutboxIds.push(json1.reply.outboxId);

  const retryUncertainReq = new NextRequest(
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
        content: payload1,
        clientToken: token1,
      }),
    }
  );
  const retryUncertainRes = await postInquiryReply(retryUncertainReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert.strictEqual(retryUncertainRes.status, 200, "Test 1.3: Uncertain network retry returns 200 OK");
  const retryUncertainJson = await retryUncertainRes.json();
  assert.strictEqual(retryUncertainJson.reply.id, reply1Id, "Replay returns identical reply record");
  assert.strictEqual(retryUncertainJson.idempotent, true);

  const diffAdminTokenReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${secondSession.rawToken}`,
      },
      body: JSON.stringify({
        content: payload1,
        clientToken: token1,
      }),
    }
  );
  const diffAdminTokenRes = await postInquiryReply(diffAdminTokenReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert.strictEqual(
    diffAdminTokenRes.status,
    409,
    "Test 1.6: Token cannot be reused by another administrator (409 Conflict)"
  );
  const diffAdminTokenJson = await diffAdminTokenRes.json();
  assert(Boolean(diffAdminTokenJson.error && diffAdminTokenJson.error.includes("different administrator")));

  const modifiedContentTokenReq = new NextRequest(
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
        content: "Completely altered payload content submitted with the retired token.",
        clientToken: token1,
      }),
    }
  );
  const modifiedContentTokenRes = await postInquiryReply(modifiedContentTokenReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert.strictEqual(
    modifiedContentTokenRes.status,
    409,
    "Test 1.5: Token cannot be reused with modified content (409 Conflict)"
  );
  const modifiedContentTokenJson = await modifiedContentTokenRes.json();
  assert(Boolean(modifiedContentTokenJson.error && modifiedContentTokenJson.error.includes("different reply content")));

  const agedOutbox = await prisma.emailOutbox.create({
    data: {
      recipientEmail: testInquiry1.email,
      subject: "Re: Token Lifecycle Inquiry",
      textBody: "Past duplicate test body",
      htmlBody: "<p>Past duplicate test body</p>",
      category: "INQUIRY_REPLY",
      idempotencyKey: `aged-sec1-outbox-${Date.now()}`,
      status: EmailStatus.ACCEPTED_BY_SMTP,
      attemptCount: 1,
    },
  });
  createdOutboxIds.push(agedOutbox.id);

  const agedReplyContent = "Second intentional reply message that is sent after duplicate window elapsed.";
  const agedReplyRecord = await prisma.inquiryReply.create({
    data: {
      inquiryId: testInquiry1.id,
      adminUserId: superAdmin.id,
      authorName: superAdmin.name,
      authorEmail: superAdmin.email,
      idempotencyKey: `aged-sec1-reply-${Date.now()}`,
      recipientEmail: testInquiry1.email,
      subject: "Re: Token Lifecycle Inquiry",
      content: agedReplyContent,
      outboxId: agedOutbox.id,
      status: EmailStatus.ACCEPTED_BY_SMTP,
      createdAt: new Date(Date.now() - 75000),
    },
  });
  createdReplyIds.push(agedReplyRecord.id);

  const token2 = randomUUID();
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
        content: agedReplyContent,
        clientToken: token2,
      }),
    }
  );
  const res2 = await postInquiryReply(req2, { params: Promise.resolve({ id: testInquiry1.id }) });
  assert.strictEqual(res2.status, 201, "Test 1.2: Second intentional reply with new token succeeds with 201");
  const json2 = await res2.json();
  createdReplyIds.push(json2.reply.id);
  if (json2.reply.outboxId) createdOutboxIds.push(json2.reply.outboxId);

  assert.notStrictEqual(token1, token2, "Token 1 and Token 2 are distinct");
  assert.notStrictEqual(reply1Id, json2.reply.id, "Distinct reply ID created for second intentional reply");
  console.log("PASS: Section 1 - Form idempotency-token lifecycle rules verified.");

  console.log("\n--- SECTION 2: CONCURRENT UNIQUE-TOKEN COLLISION HANDLING ---");

  const testInquiry2A = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-SEC2A-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Inquiry A Collision",
      email: `collision.a.${Date.now()}@example.com`,
      subject: "Collision Subject A",
      message: "Testing collision across inquiries with shared token.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(testInquiry2A.id);

  const testInquiry2B = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-SEC2B-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Inquiry B Collision",
      email: `collision.b.${Date.now()}@example.com`,
      subject: "Collision Subject B",
      message: "Testing collision across inquiries with shared token.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(testInquiry2B.id);

  const crossInquirySharedToken = randomUUID();
  const crossInquiryContent = "Simultaneous submissions across different inquiries with the exact same clientToken.";

  const crossReqA = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry2A.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: crossInquiryContent,
        clientToken: crossInquirySharedToken,
      }),
    }
  );

  const crossReqB = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry2B.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: crossInquiryContent,
        clientToken: crossInquirySharedToken,
      }),
    }
  );

  const [crossResA, crossResB] = await Promise.all([
    postInquiryReply(crossReqA, { params: Promise.resolve({ id: testInquiry2A.id }) }),
    postInquiryReply(crossReqB, { params: Promise.resolve({ id: testInquiry2B.id }) }),
  ]);

  const crossStatuses = [crossResA.status, crossResB.status].sort();
  assert.strictEqual(crossStatuses[0], 201, "One request must succeed with 201");
  assert.strictEqual(crossStatuses[1], 409, "Conflicting cross-inquiry request must return 409 Conflict");

  const successCrossRes = crossResA.status === 201 ? crossResA : crossResB;
  const conflictCrossRes = crossResA.status === 409 ? crossResA : crossResB;

  const successCrossJson = await successCrossRes.json();
  const conflictCrossJson = await conflictCrossRes.json();
  createdReplyIds.push(successCrossJson.reply.id);
  if (successCrossJson.reply.outboxId) createdOutboxIds.push(successCrossJson.reply.outboxId);

  assert(Boolean(conflictCrossJson.error && conflictCrossJson.error.includes("different inquiry")));
  assert.notStrictEqual(conflictCrossRes.status, 500, "Must NEVER return 500 on token collision");

  const crossAdminSharedToken = randomUUID();
  const crossAdminContent = "Simultaneous submissions by different administrators using the same clientToken.";

  const admReq1 = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry2A.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: crossAdminContent,
        clientToken: crossAdminSharedToken,
      }),
    }
  );

  const admReq2 = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry2A.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${secondSession.rawToken}`,
      },
      body: JSON.stringify({
        content: crossAdminContent,
        clientToken: crossAdminSharedToken,
      }),
    }
  );

  const [admRes1, admRes2] = await Promise.all([
    postInquiryReply(admReq1, { params: Promise.resolve({ id: testInquiry2A.id }) }),
    postInquiryReply(admReq2, { params: Promise.resolve({ id: testInquiry2A.id }) }),
  ]);

  const admStatuses = [admRes1.status, admRes2.status].sort();
  assert.strictEqual(admStatuses[0], 201, "One administrator creates the reply (201)");
  assert.strictEqual(admStatuses[1], 409, "Second administrator gets 409 Conflict");

  const successAdmRes = admRes1.status === 201 ? admRes1 : admRes2;
  const conflictAdmRes = admRes1.status === 409 ? admRes1 : admRes2;

  const successAdmJson = await successAdmRes.json();
  const conflictAdmJson = await conflictAdmRes.json();
  createdReplyIds.push(successAdmJson.reply.id);
  if (successAdmJson.reply.outboxId) createdOutboxIds.push(successAdmJson.reply.outboxId);

  assert(Boolean(conflictAdmJson.error && conflictAdmJson.error.includes("different administrator")));
  assert.notStrictEqual(conflictAdmRes.status, 500, "Must NEVER return 500 on admin collision");

  const countOutboxForCrossAdm = await prisma.emailOutbox.count({
    where: { idempotencyKey: `inquiry-reply-outbox:${crossAdminSharedToken}` },
  });
  assert.strictEqual(countOutboxForCrossAdm, 1, "Exactly one outbox record created for token");

  const countRepliesForCrossAdm = await prisma.inquiryReply.count({
    where: { idempotencyKey: `reply-token:${crossAdminSharedToken}` },
  });
  assert.strictEqual(countRepliesForCrossAdm, 1, "Exactly one reply record created for token");
  console.log("PASS: Section 2 - Concurrent unique-token collisions handled cleanly without 500s.");

  console.log("\n--- SECTION 3: HARD-DELETE CONCURRENCY PROTECTION ---");

  const testInquiry3 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-SEC3-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Delete Race Candidate",
      email: `delete.race.${Date.now()}@example.com`,
      subject: "Hard Delete Race Test",
      message: "Testing atomic row locking and foreign key restriction under delete races.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(testInquiry3.id);

  const replyTokenSec3 = randomUUID();
  const preDeleteReplyReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry3.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Official reply attached prior to hard delete attempt.",
        clientToken: replyTokenSec3,
      }),
    }
  );
  const preDeleteReplyRes = await postInquiryReply(preDeleteReplyReq, {
    params: Promise.resolve({ id: testInquiry3.id }),
  });
  assert.strictEqual(preDeleteReplyRes.status, 201);
  const preDeleteReplyJson = await preDeleteReplyRes.json();
  createdReplyIds.push(preDeleteReplyJson.reply.id);
  if (preDeleteReplyJson.reply.outboxId) createdOutboxIds.push(preDeleteReplyJson.reply.outboxId);

  const hardDeleteWithRepliesReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry3.id}?hard=true`,
    {
      method: "DELETE",
      headers: {
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
    }
  );
  const hardDeleteWithRepliesRes = await deleteInquiry(hardDeleteWithRepliesReq, {
    params: Promise.resolve({ id: testInquiry3.id }),
  });
  assert.strictEqual(
    hardDeleteWithRepliesRes.status,
    409,
    "Hard delete when replies exist must return 409 Conflict"
  );
  const hardDeleteWithRepliesJson = await hardDeleteWithRepliesRes.json();
  assert.strictEqual(hardDeleteWithRepliesJson.code, "INQUIRY_HAS_REPLIES");

  const cleanInquirySec3 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-SEC3C-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Clean Race Inquiry",
      email: `clean.race.${Date.now()}@example.com`,
      subject: "Clean Race Hard Delete vs Reply",
      message: "Testing simultaneous race between hard delete and reply submission.",
      status: InquiryStatus.NEW,
    },
  });

  const raceToken = randomUUID();
  const raceReplyReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${cleanInquirySec3.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Concurrent reply attempting insertion during hard delete race.",
        clientToken: raceToken,
      }),
    }
  );

  const raceDeleteReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${cleanInquirySec3.id}?hard=true`,
    {
      method: "DELETE",
      headers: {
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
    }
  );

  const [raceReplyRes, raceDeleteRes] = await Promise.all([
    postInquiryReply(raceReplyReq, { params: Promise.resolve({ id: cleanInquirySec3.id }) }),
    deleteInquiry(raceDeleteReq, { params: Promise.resolve({ id: cleanInquirySec3.id }) }),
  ]);

  if (raceReplyRes.status === 201) {
    const raceReplyJson = await raceReplyRes.json();
    createdReplyIds.push(raceReplyJson.reply.id);
    if (raceReplyJson.reply.outboxId) createdOutboxIds.push(raceReplyJson.reply.outboxId);
    assert.strictEqual(
      raceDeleteRes.status,
      409,
      "If reply commits first, hard delete MUST be rejected with 409 Conflict"
    );
    createdInquiryIds.push(cleanInquirySec3.id);
  } else {
    assert.strictEqual(raceDeleteRes.status, 200, "If delete commits first, delete returns 200");
    assert(
      raceReplyRes.status === 404 || raceReplyRes.status === 409,
      "Reply must fail safely (404/409) if inquiry was already removed, never creating an orphan"
    );
  }

  const archivedInquiryCheck = await prisma.contactInquiry.findUnique({
    where: { id: testInquiry3.id },
  });
  assert(Boolean(archivedInquiryCheck), "Inquiry with replies preserved intact");
  console.log("PASS: Section 3 - Hard-delete concurrency protection and row-locking verified.");

  console.log("\n--- SECTION 4: SMTP CLASSIFICATION ACCURACY ---");

  const errDns = { code: "ENOTFOUND", message: "getaddrinfo ENOTFOUND smtp.gmail.com" };
  const cDns = classifySmtpStageError(errDns);
  assert.strictEqual(cDns.stage, "PRE_SUBMISSION");
  assert.strictEqual(cDns.classification, "DNS_FAILURE");
  assert.strictEqual(cDns.isRetryable, true);
  const sDns = sanitizeReplyDeliveryError(cDns.reason);
  assert.strictEqual(sDns?.category, "DNS_RESOLUTION_ERROR");
  assert(Boolean(sDns?.explanation.includes("DNS error")));
  console.log("PASS: Stage 1 - DNS failure accurately categorized as DNS_RESOLUTION_ERROR.");

  const errTcp = { code: "ETIMEDOUT", command: "CONN", message: "connect ETIMEDOUT 142.250.102.108:587" };
  const cTcp = classifySmtpStageError(errTcp);
  assert.strictEqual(cTcp.stage, "PRE_SUBMISSION");
  assert.strictEqual(cTcp.classification, "TCP_CONNECTION_FAILURE");
  assert.strictEqual(cTcp.isRetryable, true);
  const sTcp = sanitizeReplyDeliveryError(cTcp.reason);
  assert.strictEqual(sTcp?.category, "NETWORK_TIMEOUT");
  console.log("PASS: Stage 2 - TCP connection failure classified as PRE_SUBMISSION retryable.");

  const errTls = { code: "CERT_HAS_EXPIRED", stage: "TLS_HANDSHAKE", message: "certificate has expired" };
  const cTls = classifySmtpStageError(errTls);
  assert.strictEqual(cTls.stage, "PRE_SUBMISSION");
  assert.strictEqual(cTls.classification, "TLS_HANDSHAKE_FAILURE");
  assert.strictEqual(cTls.isPermanent, true);
  assert.strictEqual(cTls.isRetryable, false);
  const sTls = sanitizeReplyDeliveryError(cTls.reason);
  assert.strictEqual(sTls?.category, "TLS_CERTIFICATE_ERROR");
  console.log("PASS: Stage 3 - TLS negotiation failure classified as permanent TLS_CERTIFICATE_ERROR.");

  const errAuth535 = { responseCode: 535, command: "AUTH", message: "535 5.7.8 Username and Password not accepted" };
  const cAuth535 = classifySmtpStageError(errAuth535);
  assert.strictEqual(cAuth535.stage, "PRE_SUBMISSION");
  assert.strictEqual(cAuth535.classification, "AUTHENTICATION_FAILURE");
  assert.strictEqual(cAuth535.isPermanent, true);
  assert.strictEqual(cAuth535.isRetryable, false);
  console.log("PASS: Stage 4 - SMTP auth failure 535 classified as permanent.");

  const errAuth454 = { responseCode: 454, command: "AUTH", message: "454 4.7.0 Temporary authentication failure" };
  const cAuth454 = classifySmtpStageError(errAuth454);
  assert.strictEqual(cAuth454.stage, "PRE_SUBMISSION");
  assert.strictEqual(cAuth454.classification, "AUTHENTICATION_TEMPORARY");
  assert.strictEqual(cAuth454.isPermanent, false);
  assert.strictEqual(cAuth454.isRetryable, true);
  console.log("PASS: Stage 5 - Temporary 454 response classified as retryable AUTHENTICATION_TEMPORARY.");

  const errMailFrom550 = { responseCode: 550, command: "MAIL", message: "550 5.7.1 Sender address rejected: SPF check failed" };
  const cMailFrom550 = classifySmtpStageError(errMailFrom550);
  assert.strictEqual(cMailFrom550.stage, "PRE_SUBMISSION");
  assert.strictEqual(cMailFrom550.classification, "SENDER_REJECTED");
  assert.strictEqual(cMailFrom550.isPermanent, true);
  assert.strictEqual(cMailFrom550.isRetryable, false);
  console.log("PASS: Stage 6 - 550 on MAIL FROM confirmed as SENDER_REJECTED (not recipient rejection).");

  const errRcptTo550 = { responseCode: 550, command: "RCPT", message: "550 5.1.1 User unknown" };
  const cRcptTo550 = classifySmtpStageError(errRcptTo550);
  assert.strictEqual(cRcptTo550.stage, "PRE_SUBMISSION");
  assert.strictEqual(cRcptTo550.classification, "RECIPIENT_REJECTED");
  assert.strictEqual(cRcptTo550.isPermanent, true);
  assert.strictEqual(cRcptTo550.isRetryable, false);
  const sRcptTo550 = sanitizeReplyDeliveryError(cRcptTo550.reason);
  assert.strictEqual(sRcptTo550?.category, "RECIPIENT_REJECTED");
  console.log("PASS: Stage 7 - 550 on RCPT TO confirmed as RECIPIENT_REJECTED.");

  const errDataCmd = { stage: "DATA_COMMAND", responseCode: 554, message: "554 5.7.1 Relay access denied" };
  const cDataCmd = classifySmtpStageError(errDataCmd);
  assert.strictEqual(cDataCmd.stage, "PRE_SUBMISSION");
  assert.strictEqual(cDataCmd.classification, "PRE_DATA_REJECTION");
  assert.strictEqual(cDataCmd.isPermanent, true);
  console.log("PASS: Stage 8 - DATA command rejection before body stream classified as PRE_SUBMISSION.");

  const errBodyStream = { stage: "BODY_STREAM", code: "ECONNRESET", message: "Connection reset by peer during message body streaming" };
  const cBodyStream = classifySmtpStageError(errBodyStream);
  assert.strictEqual(cBodyStream.stage, "PRE_SUBMISSION");
  assert.strictEqual(cBodyStream.classification, "PRE_TERMINATOR_CONNECTION_LOSS");
  assert.strictEqual(cBodyStream.isRetryable, true);
  assert.strictEqual(cBodyStream.isAmbiguous, false);
  console.log("PASS: Stage 9 - Error before end-of-data terminator is safely retryable (unterminated body).");

  const errPostTerm = { stage: "POST_TERMINATOR", code: "ETIMEDOUT", message: "Timeout waiting for 250 OK after transmitting end-of-data terminator" };
  const cPostTerm = classifySmtpStageError(errPostTerm);
  assert.strictEqual(cPostTerm.stage, "POST_DATA");
  assert.strictEqual(cPostTerm.classification, "POST_DATA_AMBIGUOUS");
  assert.strictEqual(cPostTerm.isAmbiguous, true);
  assert.strictEqual(cPostTerm.isRetryable, false);
  const sPostTerm = sanitizeReplyDeliveryError(cPostTerm.reason);
  assert.strictEqual(sPostTerm?.category, "AMBIGUOUS_DELIVERY");
  console.log("PASS: Stage 10 - Error after terminator transmission fails closed as AMBIGUOUS_DELIVERY.");

  const errGenericData = { command: "DATA", code: "ETIMEDOUT", message: "SMTP timeout during DATA command" };
  const cGenericData = classifySmtpStageError(errGenericData);
  assert.strictEqual(cGenericData.stage, "POST_DATA");
  assert.strictEqual(cGenericData.classification, "POST_DATA_AMBIGUOUS");
  assert.strictEqual(cGenericData.isAmbiguous, true);
  assert.strictEqual(cGenericData.isRetryable, false);
  console.log("PASS: Stage 11 - Transport without sub-stage info fails closed to ambiguous.");

  const errPostAcceptance = { stage: "POST_ACCEPTANCE", message: "PrismaClientKnownRequestError: DB connection pool exhausted" };
  const cPostAcceptance = classifySmtpStageError(errPostAcceptance);
  assert.strictEqual(cPostAcceptance.stage, "POST_DATA");
  assert.strictEqual(cPostAcceptance.classification, "POST_ACCEPTANCE_DB_FAILURE");
  assert.strictEqual(cPostAcceptance.isAmbiguous, true);
  assert.strictEqual(cPostAcceptance.isRetryable, false);
  const sPostAcceptance = sanitizeReplyDeliveryError(cPostAcceptance.reason);
  assert.strictEqual(sPostAcceptance?.category, "AMBIGUOUS_DELIVERY");
  console.log("PASS: Stage 12 - Post-acceptance DB failure fails closed as AMBIGUOUS_DELIVERY.");

  console.log("\n==================================================================");
  console.log(" ALL PHASE 5.3.1.2 HARDENING AND CONCURRENCY TESTS PASSED!       ");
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

runPhase5312Suite()
  .catch((err) => {
    console.error("FATAL ERROR in Phase 5.3.1.2 Suite:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

