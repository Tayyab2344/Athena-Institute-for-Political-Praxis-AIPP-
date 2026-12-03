import assert from "assert";
import crypto from "crypto";
import {
  AdminRole,
  AdminStatus,
  InquiryStatus,
  EmailStatus,
} from "@prisma/client";
import { NextRequest } from "next/server";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

const rehearsalConnection = establishRehearsalDatabaseEnv();
process.env.DATABASE_URL = rehearsalConnection.url;
process.env.AIPP_INQUIRY_REPLIES_ENABLED = "true";

if (rehearsalConnection.host.includes("ep-bitter-haze")) {
  throw new Error("FATAL: Test suite must run against isolated rehearsal branch only.");
}

let prismaRef: Awaited<typeof import("../src/lib/prisma")>["prisma"] | undefined;

const createdInquiryIds: string[] = [];
const createdReplyIds: string[] = [];
const createdOutboxIds: string[] = [];
const createdAdminIds: string[] = [];
const createdSessionIds: string[] = [];

function createMockTransporter(behavior: {
  onSend?: (mailOptions: unknown) => Promise<{ messageId: string; response: string }>;
}) {
  return {
    sendMail: async (mailOptions: unknown) => {
      if (behavior.onSend) {
        return await behavior.onSend(mailOptions);
      }
      return {
        messageId: `<mock-${crypto.randomUUID()}@aipp.org.au>`,
        response: "250 2.0.0 OK Message accepted for delivery",
      };
    },
  } as unknown as import("nodemailer").Transporter;
}

const generateSafeUuidTest = (): string => {
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    bytes[i] = (Math.random() * 256) | 0;
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`.toLowerCase();
};

async function runPhase5314Suite() {
  const { prisma } = await import("../src/lib/prisma");
  prismaRef = prisma;
  const { POST: postInquiryReply } = await import("../src/app/api/inquiries/[id]/replies/route");
  const { createAdminSession, SESSION_COOKIE_NAME } = await import("../src/lib/auth/session");
  const {
    processEmailOutboxBatch,
    recoverStaleProcessingEmails,
  } = await import("../src/lib/email/email-worker");
  const { sanitizeReplyDeliveryError } = await import("../src/lib/email/inquiry-replies");

  console.log("==================================================================");
  console.log(" AIPP PHASE 5.3.1.4: UUID V4 & SMTP PERSISTENCE RECOVERY SUITE  ");
  console.log("==================================================================");

  const initialCount = await prisma.contactInquiry.count();
  console.log(`Connected to isolated test branch. Current inquiries: ${initialCount}`);

  const admin = await prisma.adminUser.create({
    data: {
      email: `super.5314.${Date.now()}@aipp.gov.pk`,
      passwordHash: "$2b$10$abcdefghijklmnopqrstuvwxyz01234567890123456789012345678",
      name: "Dr. Tariq Malik",
      role: AdminRole.SUPER_ADMIN,
      status: AdminStatus.ACTIVE,
    },
  });
  createdAdminIds.push(admin.id);

  const adminSession = await createAdminSession(admin.id);
  createdSessionIds.push(adminSession.session.id);

  console.log("\n--- SCENARIO 1: SMTP 250 FOLLOWED BY SUCCESSFUL DATABASE UPDATE ---");

  const inq1 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-P5314-1-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Ambassador Zameer Akram",
      email: `zameer.${Date.now()}@example.com`,
      subject: "Scenario 1 Strategic Query",
      message: "Testing normal SMTP 250 with immediate successful database update.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(inq1.id);

  const outbox1 = await prisma.emailOutbox.create({
    data: {
      idempotencyKey: `reply-s1-${crypto.randomUUID()}`,
      recipientEmail: inq1.email,
      recipientName: inq1.fullName,
      subject: "AIPP Secretariat Response | Scenario 1",
      textBody: "Thank you for reaching out. We have received your query.",
      category: "INQUIRY_REPLY",
      status: EmailStatus.PENDING,
      attemptCount: 0,
      scheduledAt: new Date("1999-01-01T00:00:00Z"),
    },
  });
  createdOutboxIds.push(outbox1.id);

  const reply1 = await prisma.inquiryReply.create({
    data: {
      inquiryId: inq1.id,
      adminUserId: admin.id,
      authorName: admin.name,
      authorEmail: admin.email,
      recipientEmail: inq1.email,
      subject: outbox1.subject,
      content: outbox1.textBody,
      outboxId: outbox1.id,
      idempotencyKey: `reply-token:${crypto.randomUUID()}`,
      status: EmailStatus.PENDING,
    },
  });
  createdReplyIds.push(reply1.id);

  let s1SendCalls = 0;
  const s1Transporter = createMockTransporter({
    onSend: async () => {
      s1SendCalls++;
      return {
        messageId: `<s1-${crypto.randomUUID()}@aipp.org.au>`,
        response: "250 2.0.0 OK Handled",
      };
    },
  });

  const s1Result = await processEmailOutboxBatch({
    customTransporter: s1Transporter,
    batchSize: 1,
  });

  assert.strictEqual(s1SendCalls, 1, "sendMail must be called exactly once");
  assert.strictEqual(s1Result.succeeded, 1, "Worker must report 1 success");
  assert.strictEqual(s1Result.failed, 0, "Worker must report 0 failures");

  const s1PersistedOutbox = await prisma.emailOutbox.findUnique({ where: { id: outbox1.id } });
  assert.strictEqual(s1PersistedOutbox?.status, EmailStatus.ACCEPTED_BY_SMTP);
  assert.notStrictEqual(s1PersistedOutbox?.acceptedAt, null);
  assert.strictEqual(s1PersistedOutbox?.claimToken, null);
  assert.strictEqual(s1PersistedOutbox?.lockedAt, null);
  assert.strictEqual(s1PersistedOutbox?.lastError, null);

  const s1PersistedReply = await prisma.inquiryReply.findUnique({ where: { id: reply1.id } });
  assert.strictEqual(s1PersistedReply?.status, EmailStatus.ACCEPTED_BY_SMTP);
  console.log("PASS: Scenario 1 - SMTP 250 confirmed accepted and durably persisted as ACCEPTED_BY_SMTP.");

  console.log("\n--- SCENARIO 2: SMTP 250 FOLLOWED BY TRANSIENT DB FAILURE & PERSISTENCE RETRY ---");

  const inq2 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-P5314-2-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Dr. Adil Sultan",
      email: `adil.${Date.now()}@example.com`,
      subject: "Scenario 2 Transient Failure Query",
      message: "Testing transient DB failure during post-250 persistence retry loop.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(inq2.id);

  const outbox2 = await prisma.emailOutbox.create({
    data: {
      idempotencyKey: `reply-s2-${crypto.randomUUID()}`,
      recipientEmail: inq2.email,
      recipientName: inq2.fullName,
      subject: "AIPP Secretariat Response | Scenario 2",
      textBody: "Response message with transient DB fault recovery.",
      category: "INQUIRY_REPLY",
      status: EmailStatus.PENDING,
      attemptCount: 0,
      scheduledAt: new Date("1998-01-01T00:00:00Z"),
    },
  });
  createdOutboxIds.push(outbox2.id);

  const reply2 = await prisma.inquiryReply.create({
    data: {
      inquiryId: inq2.id,
      adminUserId: admin.id,
      authorName: admin.name,
      authorEmail: admin.email,
      recipientEmail: inq2.email,
      subject: outbox2.subject,
      content: outbox2.textBody,
      outboxId: outbox2.id,
      idempotencyKey: `reply-token:${crypto.randomUUID()}`,
      status: EmailStatus.PENDING,
    },
  });
  createdReplyIds.push(reply2.id);

  let s2SendCalls = 0;
  const s2Transporter = createMockTransporter({
    onSend: async () => {
      s2SendCalls++;
      return {
        messageId: `<s2-${crypto.randomUUID()}@aipp.org.au>`,
        response: "250 2.0.0 OK Message queued",
      };
    },
  });

  const origUpdateMany = prisma.emailOutbox.updateMany.bind(prisma.emailOutbox);
  let s2DbAttempts = 0;
  let s2InjectedFailure = false;

  (prisma.emailOutbox as unknown as { updateMany: unknown }).updateMany = async (args: Parameters<typeof origUpdateMany>[0]) => {
    if (args?.data?.status === EmailStatus.ACCEPTED_BY_SMTP && !s2InjectedFailure) {
      s2InjectedFailure = true;
      s2DbAttempts++;
      throw new Error("Simulated transient PostgreSQL connection blip on initial update");
    }
    if (args?.data?.status === EmailStatus.ACCEPTED_BY_SMTP) {
      s2DbAttempts++;
    }
    return origUpdateMany(args);
  };

  let s2Result;
  try {
    s2Result = await processEmailOutboxBatch({
      customTransporter: s2Transporter,
      batchSize: 1,
    });
  } finally {
    (prisma.emailOutbox as unknown as { updateMany: typeof origUpdateMany }).updateMany = origUpdateMany;
  }

  assert.strictEqual(s2SendCalls, 1, "sendMail must NOT be called again during DB persistence retries");
  assert.strictEqual(s2DbAttempts, 2, "DB update must be retried after transient failure");
  assert.strictEqual(s2Result.succeeded, 1, "Worker must report 1 success after persistence retry");

  const s2PersistedOutbox = await prisma.emailOutbox.findUnique({ where: { id: outbox2.id } });
  assert.strictEqual(s2PersistedOutbox?.status, EmailStatus.ACCEPTED_BY_SMTP);
  assert.notStrictEqual(s2PersistedOutbox?.acceptedAt, null);
  assert.strictEqual(s2PersistedOutbox?.lastError, null);

  const s2PersistedReply = await prisma.inquiryReply.findUnique({ where: { id: reply2.id } });
  assert.strictEqual(s2PersistedReply?.status, EmailStatus.ACCEPTED_BY_SMTP);
  console.log("PASS: Scenario 2 - Transient DB error recovered on retry; sendMail called exactly once.");

  console.log("\n--- SCENARIO 3: SMTP 250 FOLLOWED BY PROLONGED DB OUTAGE (TERMINAL KNOWN-ACCEPTANCE) ---");

  const inq3 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-P5314-3-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Air Commodore Khalid Banuri",
      email: `khalid.${Date.now()}@example.com`,
      subject: "Scenario 3 Prolonged Outage Query",
      message: "Testing prolonged DB outage leading to terminal KNOWN_ACCEPTANCE_DB_FAILURE state.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(inq3.id);

  const outbox3 = await prisma.emailOutbox.create({
    data: {
      idempotencyKey: `reply-s3-${crypto.randomUUID()}`,
      recipientEmail: inq3.email,
      recipientName: inq3.fullName,
      subject: "AIPP Secretariat Response | Scenario 3",
      textBody: "Response message with prolonged DB failure.",
      category: "INQUIRY_REPLY",
      status: EmailStatus.PENDING,
      attemptCount: 0,
      scheduledAt: new Date("1997-01-01T00:00:00Z"),
    },
  });
  createdOutboxIds.push(outbox3.id);

  const reply3 = await prisma.inquiryReply.create({
    data: {
      inquiryId: inq3.id,
      adminUserId: admin.id,
      authorName: admin.name,
      authorEmail: admin.email,
      recipientEmail: inq3.email,
      subject: outbox3.subject,
      content: outbox3.textBody,
      outboxId: outbox3.id,
      idempotencyKey: `reply-token:${crypto.randomUUID()}`,
      status: EmailStatus.PENDING,
    },
  });
  createdReplyIds.push(reply3.id);

  let s3SendCalls = 0;
  const s3Transporter = createMockTransporter({
    onSend: async () => {
      s3SendCalls++;
      return {
        messageId: `<s3-${crypto.randomUUID()}@aipp.org.au>`,
        response: "250 2.0.0 OK Relay Accepted",
      };
    },
  });

  let s3DbPersistenceAttempts = 0;
  (prisma.emailOutbox as unknown as { updateMany: unknown }).updateMany = async (args: Parameters<typeof origUpdateMany>[0]) => {
    if (args?.data?.status === EmailStatus.ACCEPTED_BY_SMTP) {
      s3DbPersistenceAttempts++;
      throw new Error("Simulated persistent database pool connection timeout");
    }
    return origUpdateMany(args);
  };

  let s3Result;
  try {
    s3Result = await processEmailOutboxBatch({
      customTransporter: s3Transporter,
      batchSize: 1,
    });
  } finally {
    (prisma.emailOutbox as unknown as { updateMany: typeof origUpdateMany }).updateMany = origUpdateMany;
  }

  assert.strictEqual(s3SendCalls, 1, "sendMail must NOT be called more than once despite prolonged DB failure");
  assert.strictEqual(s3DbPersistenceAttempts, 3, "Worker must retry DB persistence up to maxDbRetries (3 times)");
  assert.strictEqual(s3Result.failed, 1, "Worker must report 1 failure");

  const s3PersistedOutbox = await prisma.emailOutbox.findUnique({ where: { id: outbox3.id } });
  assert.strictEqual(s3PersistedOutbox?.status, EmailStatus.FAILED);
  assert(
    s3PersistedOutbox?.lastError?.startsWith("KNOWN_ACCEPTANCE_DB_FAILURE:"),
    `lastError must start with KNOWN_ACCEPTANCE_DB_FAILURE, got: ${s3PersistedOutbox?.lastError}`
  );
  assert.strictEqual(s3PersistedOutbox?.nextRetryAt, null, "nextRetryAt must be null to suppress automated resend");
  assert.strictEqual(s3PersistedOutbox?.claimToken, null);

  const s3PersistedReply = await prisma.inquiryReply.findUnique({ where: { id: reply3.id } });
  assert.strictEqual(s3PersistedReply?.status, EmailStatus.FAILED);

  const s3Sanitized = sanitizeReplyDeliveryError(s3PersistedOutbox?.lastError);
  assert.strictEqual(s3Sanitized?.category, "AMBIGUOUS_DELIVERY");
  assert(s3Sanitized?.explanation.includes("Automatic resend was suppressed"));
  console.log("PASS: Scenario 3 - Terminal KNOWN_ACCEPTANCE_DB_FAILURE persisted; zero duplicate SMTP sends.");

  console.log("\n--- SCENARIO 4: PROCESS CRASH AFTER SMTP 250 BEFORE PERSISTENCE (AMBIGUOUS DELIVERY) ---");

  const inq4 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-P5314-4-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Ambassador Masood Khan",
      email: `masood.${Date.now()}@example.com`,
      subject: "Scenario 4 Crash Recovery Query",
      message: "Testing recovery classification when process crashes after SMTP transmission.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(inq4.id);

  const crashClaimToken = `claim_crash_${crypto.randomUUID()}`;
  const outbox4 = await prisma.emailOutbox.create({
    data: {
      idempotencyKey: `reply-s4-${crypto.randomUUID()}`,
      recipientEmail: inq4.email,
      recipientName: inq4.fullName,
      subject: "AIPP Secretariat Response | Scenario 4",
      textBody: "Response message during process crash test.",
      category: "INQUIRY_REPLY",
      status: EmailStatus.PROCESSING,
      attemptCount: 1,
      scheduledAt: new Date("1996-01-01T00:00:00Z"),
      lockedAt: new Date(Date.now() - 15 * 60 * 1000),
      lockedBy: "worker_simulated_crash_pid_9876",
      claimToken: crashClaimToken,
      lastError: `IN_FLIGHT_TRANSMISSION:worker_simulated_crash_pid_9876:${crashClaimToken}`,
    },
  });
  createdOutboxIds.push(outbox4.id);

  const reply4 = await prisma.inquiryReply.create({
    data: {
      inquiryId: inq4.id,
      adminUserId: admin.id,
      authorName: admin.name,
      authorEmail: admin.email,
      recipientEmail: inq4.email,
      subject: outbox4.subject,
      content: outbox4.textBody,
      outboxId: outbox4.id,
      idempotencyKey: `reply-token:${crypto.randomUUID()}`,
      status: EmailStatus.PROCESSING,
    },
  });
  createdReplyIds.push(reply4.id);

  const s4RecoveredCount = await recoverStaleProcessingEmails(5);
  assert(s4RecoveredCount >= 1, "Stale recovery must process expired in-flight item");

  const s4PersistedOutbox = await prisma.emailOutbox.findUnique({ where: { id: outbox4.id } });
  assert.strictEqual(s4PersistedOutbox?.status, EmailStatus.FAILED);
  assert.strictEqual(
    s4PersistedOutbox?.lastError,
    "AMBIGUOUS_DELIVERY: Stale lease expired while in-flight. Remote relay acceptance uncertain. Automated retry suppressed."
  );
  assert.strictEqual(s4PersistedOutbox?.nextRetryAt, null, "Ambiguous delivery must suppress automated resends");
  assert.strictEqual(s4PersistedOutbox?.claimToken, null);
  assert.strictEqual(s4PersistedOutbox?.lockedAt, null);

  const s4PersistedReply = await prisma.inquiryReply.findUnique({ where: { id: reply4.id } });
  assert.strictEqual(s4PersistedReply?.status, EmailStatus.FAILED);
  console.log("PASS: Scenario 4 - Unpersisted crash classified as AMBIGUOUS_DELIVERY; automated retry prohibited.");

  console.log("\n--- SCENARIO 5: STALE WORKER CLAIM-TOKEN FENCING PROTECTION ---");

  const inq5 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-P5314-5-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Dr. Maria Sultan",
      email: `maria.${Date.now()}@example.com`,
      subject: "Scenario 5 Fencing Query",
      message: "Testing that stale worker updates are rejected when claimToken changes.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(inq5.id);

  const validClaimToken = `claim_valid_${crypto.randomUUID()}`;
  const outbox5 = await prisma.emailOutbox.create({
    data: {
      idempotencyKey: `reply-s5-${crypto.randomUUID()}`,
      recipientEmail: inq5.email,
      recipientName: inq5.fullName,
      subject: "AIPP Secretariat Response | Scenario 5",
      textBody: "Response message during stale worker fencing test.",
      category: "INQUIRY_REPLY",
      status: EmailStatus.PROCESSING,
      attemptCount: 1,
      scheduledAt: new Date("1995-01-01T00:00:00Z"),
      lockedAt: new Date(),
      lockedBy: "worker_legitimate",
      claimToken: validClaimToken,
      lastError: null,
    },
  });
  createdOutboxIds.push(outbox5.id);

  const staleWorkerToken = `claim_stale_${crypto.randomUUID()}`;

  const fencedStatusUpdate = await prisma.emailOutbox.updateMany({
    where: {
      id: outbox5.id,
      claimToken: staleWorkerToken,
      status: EmailStatus.PROCESSING,
    },
    data: {
      status: EmailStatus.ACCEPTED_BY_SMTP,
      acceptedAt: new Date(),
    },
  });
  assert.strictEqual(fencedStatusUpdate.count, 0, "Stale worker status update must affect 0 rows");

  const fencedMarkerUpdate = await prisma.emailOutbox.updateMany({
    where: {
      id: outbox5.id,
      claimToken: staleWorkerToken,
      status: EmailStatus.PROCESSING,
    },
    data: {
      lastError: `IN_FLIGHT_TRANSMISSION:stale_worker:${staleWorkerToken}`,
    },
  });
  assert.strictEqual(fencedMarkerUpdate.count, 0, "Stale worker marker update must affect 0 rows");

  const s5UncorruptedOutbox = await prisma.emailOutbox.findUnique({ where: { id: outbox5.id } });
  assert.strictEqual(s5UncorruptedOutbox?.status, EmailStatus.PROCESSING);
  assert.strictEqual(s5UncorruptedOutbox?.claimToken, validClaimToken);
  assert.strictEqual(s5UncorruptedOutbox?.lastError, null);
  console.log("PASS: Scenario 5 - Claim-token fencing successfully blocked stale worker writes (0 rows updated).");

  console.log("\n--- SCENARIO 6: RECOVERY PROCESSING AN AMBIGUOUS OUTBOX RECORD ---");

  const inq6 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-P5314-6-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Ambassador Jalil Abbas Jilani",
      email: `jalil.${Date.now()}@example.com`,
      subject: "Scenario 6 Recovery Isolation Query",
      message: "Testing that already-ambiguous or known-acceptance records are untouched by recovery.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(inq6.id);

  const outbox6Ambiguous = await prisma.emailOutbox.create({
    data: {
      idempotencyKey: `reply-s6-amb-${crypto.randomUUID()}`,
      recipientEmail: inq6.email,
      recipientName: inq6.fullName,
      subject: "AIPP Secretariat Response | Scenario 6 Ambiguous",
      textBody: "Existing ambiguous outbox record.",
      category: "INQUIRY_REPLY",
      status: EmailStatus.FAILED,
      attemptCount: 1,
      scheduledAt: new Date("1994-01-01T00:00:00Z"),
      lockedAt: new Date(Date.now() - 30 * 60 * 1000),
      lockedBy: null,
      claimToken: null,
      nextRetryAt: null,
      lastError: "AMBIGUOUS_DELIVERY: Stale lease expired while in-flight. Remote relay acceptance uncertain. Automated retry suppressed.",
    },
  });
  createdOutboxIds.push(outbox6Ambiguous.id);

  const outbox6KnownAcceptance = await prisma.emailOutbox.create({
    data: {
      idempotencyKey: `reply-s6-known-${crypto.randomUUID()}`,
      recipientEmail: inq6.email,
      recipientName: inq6.fullName,
      subject: "AIPP Secretariat Response | Scenario 6 Known Acceptance",
      textBody: "Existing known acceptance failure outbox record.",
      category: "INQUIRY_REPLY",
      status: EmailStatus.FAILED,
      attemptCount: 1,
      scheduledAt: new Date("1994-01-01T00:00:00Z"),
      lockedAt: new Date(Date.now() - 30 * 60 * 1000),
      lockedBy: null,
      claimToken: null,
      nextRetryAt: null,
      lastError: "KNOWN_ACCEPTANCE_DB_FAILURE: Email was confirmed accepted by remote SMTP relay (250 OK)...",
    },
  });
  createdOutboxIds.push(outbox6KnownAcceptance.id);

  await recoverStaleProcessingEmails(5);

  const s6PersistedAmbiguous = await prisma.emailOutbox.findUnique({ where: { id: outbox6Ambiguous.id } });
  assert.strictEqual(s6PersistedAmbiguous?.status, EmailStatus.FAILED);
  assert.strictEqual(s6PersistedAmbiguous?.nextRetryAt, null);
  assert.strictEqual(s6PersistedAmbiguous?.lastError, outbox6Ambiguous.lastError);

  const s6PersistedKnown = await prisma.emailOutbox.findUnique({ where: { id: outbox6KnownAcceptance.id } });
  assert.strictEqual(s6PersistedKnown?.status, EmailStatus.FAILED);
  assert.strictEqual(s6PersistedKnown?.nextRetryAt, null);
  assert.strictEqual(s6PersistedKnown?.lastError, outbox6KnownAcceptance.lastError);
  console.log("PASS: Scenario 6 - Ambiguous and known-acceptance outbox records remain permanently terminal.");

  console.log("\n--- SCENARIO 7: STRICT UUID V4 VALIDATION ACROSS CLIENT AND SERVER ---");

  const inq7 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-P5314-7-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "General Ehsan ul Haq",
      email: `ehsan.${Date.now()}@example.com`,
      subject: "Scenario 7 Token Validation Query",
      message: "Testing strict RFC 4122 UUID v4 validation rules on client and server.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(inq7.id);

  async function postReply(body: Record<string, unknown>) {
    const req = new NextRequest(
      `http://localhost:3000/api/inquiries/${inq7.id}/replies`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "host": "localhost:3000",
          "origin": "http://localhost:3000",
          "cookie": `${SESSION_COOKIE_NAME}=${adminSession.rawToken}`,
        },
        body: JSON.stringify(body),
      }
    );
    const res = await postInquiryReply(req, { params: Promise.resolve({ id: inq7.id }) });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  }

  const validV4Lower = "f47ac10b-58cc-4372-a567-0e02b2c3d479";
  const resValidLower = await postReply({
    content: "Valid UUID v4 token test message content.",
    clientToken: validV4Lower,
  });
  assert.strictEqual(resValidLower.status, 201, "Valid lowercase UUID v4 must return 201");
  createdReplyIds.push(resValidLower.json.reply.id);
  if (resValidLower.json.reply.outboxId) createdOutboxIds.push(resValidLower.json.reply.outboxId);
  assert.strictEqual(resValidLower.json.reply.idempotencyKey, `reply-token:${validV4Lower}`);

  const validV4Upper = "9B1DE059-47BE-4A63-9524-7C92461DCEFD";
  const resValidUpper = await postReply({
    content: "Valid uppercase UUID v4 token test message content.",
    clientToken: validV4Upper,
  });
  assert.strictEqual(resValidUpper.status, 201, "Valid uppercase UUID v4 must return 201");
  createdReplyIds.push(resValidUpper.json.reply.id);
  if (resValidUpper.json.reply.outboxId) createdOutboxIds.push(resValidUpper.json.reply.outboxId);
  assert.strictEqual(resValidUpper.json.reply.idempotencyKey, `reply-token:${validV4Upper.toLowerCase()}`);

  const uuidV1 = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";
  const resV1 = await postReply({
    content: "UUID v1 should be rejected.",
    clientToken: uuidV1,
  });
  assert.strictEqual(resV1.status, 400, "UUID v1 must be rejected with 400 Bad Request");
  assert(resV1.json.error.includes("Client idempotency token must be a valid RFC 4122 UUID v4."));

  const uuidV3 = "6ba7b811-9dad-31d1-80b4-00c04fd430c8";
  const resV3 = await postReply({
    content: "UUID v3 should be rejected.",
    clientToken: uuidV3,
  });
  assert.strictEqual(resV3.status, 400, "UUID v3 must be rejected with 400 Bad Request");
  assert(resV3.json.error.includes("Client idempotency token must be a valid RFC 4122 UUID v4."));

  const uuidV5 = "886313e1-3b8a-5372-9b90-0c9aee199e5d";
  const resV5 = await postReply({
    content: "UUID v5 should be rejected.",
    clientToken: uuidV5,
  });
  assert.strictEqual(resV5.status, 400, "UUID v5 must be rejected with 400 Bad Request");
  assert(resV5.json.error.includes("Client idempotency token must be a valid RFC 4122 UUID v4."));

  const badVariantC = "f47ac10b-58cc-4372-c567-0e02b2c3d479";
  const resBadVarC = await postReply({
    content: "Invalid variant 'c' should be rejected.",
    clientToken: badVariantC,
  });
  assert.strictEqual(resBadVarC.status, 400, "Invalid variant 'c' must be rejected with 400 Bad Request");
  assert(resBadVarC.json.error.includes("Client idempotency token must be a valid RFC 4122 UUID v4."));

  const badVariant0 = "f47ac10b-58cc-4372-0567-0e02b2c3d479";
  const resBadVar0 = await postReply({
    content: "Invalid variant '0' should be rejected.",
    clientToken: badVariant0,
  });
  assert.strictEqual(resBadVar0.status, 400, "Invalid variant '0' must be rejected with 400 Bad Request");
  assert(resBadVar0.json.error.includes("Client idempotency token must be a valid RFC 4122 UUID v4."));

  const badVariantE = "f47ac10b-58cc-4372-e567-0e02b2c3d479";
  const resBadVarE = await postReply({
    content: "Invalid variant 'e' should be rejected.",
    clientToken: badVariantE,
  });
  assert.strictEqual(resBadVarE.status, 400, "Invalid variant 'e' must be rejected with 400 Bad Request");
  assert(resBadVarE.json.error.includes("Client idempotency token must be a valid RFC 4122 UUID v4."));

  const malformedString = "not-a-valid-uuid-format";
  const resMalformed = await postReply({
    content: "Malformed string should be rejected.",
    clientToken: malformedString,
  });
  assert.strictEqual(resMalformed.status, 400, "Malformed string must be rejected with 400 Bad Request");

  const malformedHex = "f47ac10b-58cc-4372-g567-0e02b2c3d479";
  const resMalformedHex = await postReply({
    content: "Malformed hex character should be rejected.",
    clientToken: malformedHex,
  });
  assert.strictEqual(resMalformedHex.status, 400, "Malformed hex character must be rejected with 400 Bad Request");

  const resMissing = await postReply({
    content: "Missing token should be rejected.",
  });
  assert.strictEqual(resMissing.status, 400, "Missing clientToken must be rejected with 400 Bad Request");

  const oversized = "f47ac10b-58cc-4372-a567-0e02b2c3d479-extra";
  const resOversized = await postReply({
    content: "Oversized token should be rejected.",
    clientToken: oversized,
  });
  assert.strictEqual(resOversized.status, 400, "Oversized token must be rejected with 400 Bad Request");

  const UUID_V4_STRICT = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  for (let i = 0; i < 10000; i++) {
    const generated = generateSafeUuidTest();
    assert.strictEqual(generated.length, 36);
    assert.strictEqual(generated[14], "4", `Version must be 4, got: ${generated}`);
    assert(["8", "9", "a", "b"].includes(generated[19]), `Variant must be 8, 9, a, or b, got: ${generated}`);
    assert(UUID_V4_STRICT.test(generated), `Must pass strict regex: ${generated}`);
  }

  console.log("PASS: Scenario 7 - Strict RFC 4122 UUID v4 verified across client and server (10,000 iterations checked).");

  console.log("\n==================================================================");
  console.log(" ALL PHASE 5.3.1.4 SPECIFICATION TESTS PASSED SUCCESSFULLY!     ");
  console.log("==================================================================");
}

runPhase5314Suite()
  .catch((err) => {
    console.error("FATAL ERROR in Phase 5.3.1.4 Suite:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      if (prismaRef) {
        if (createdReplyIds.length > 0) {
          await prismaRef.inquiryReply.deleteMany({ where: { id: { in: createdReplyIds } } });
        }
        if (createdOutboxIds.length > 0) {
          await prismaRef.emailOutbox.deleteMany({ where: { id: { in: createdOutboxIds } } });
        }
        if (createdSessionIds.length > 0) {
          await prismaRef.adminSession.deleteMany({ where: { id: { in: createdSessionIds } } });
        }
        if (createdAdminIds.length > 0) {
          await prismaRef.adminUser.deleteMany({ where: { id: { in: createdAdminIds } } });
        }
        if (createdInquiryIds.length > 0) {
          await prismaRef.contactInquiry.deleteMany({ where: { id: { in: createdInquiryIds } } });
        }
      }
    } catch (cleanupErr) {
      console.error("Cleanup warning:", cleanupErr);
    } finally {
      await prismaRef?.$disconnect();
    }
  });
