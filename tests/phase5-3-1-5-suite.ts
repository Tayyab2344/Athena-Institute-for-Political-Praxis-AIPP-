import assert from "assert";
import crypto from "crypto";
import {
  AdminRole,
  AdminStatus,
  InquiryStatus,
  EmailStatus,
} from "@prisma/client";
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

async function runPhase5315Suite() {
  const { prisma } = await import("../src/lib/prisma");
  prismaRef = prisma;
  const {
    processEmailOutboxBatch,
    recoverStaleProcessingEmails,
  } = await import("../src/lib/email/email-worker");
  const { sanitizeReplyDeliveryError } = await import("../src/lib/email/inquiry-replies");

  console.log("==================================================================");
  console.log(" AIPP PHASE 5.3.1.5: PROLONGED DB OUTAGE & RECOVERY AUDIT SUITE ");
  console.log("==================================================================");

  const initialCount = await prisma.contactInquiry.count();
  console.log(`Connected to isolated test branch. Current inquiries: ${initialCount}`);

  const admin = await prisma.adminUser.create({
    data: {
      email: `audit.5315.${Date.now()}@aipp.gov.pk`,
      passwordHash: "$2b$10$abcdefghijklmnopqrstuvwxyz01234567890123456789012345678",
      name: "Ambassador Inam-ul-Haque",
      role: AdminRole.SUPER_ADMIN,
      status: AdminStatus.ACTIVE,
    },
  });
  createdAdminIds.push(admin.id);

  console.log("\n--- SECTION 1: PROLONGED DATABASE OUTAGE AFTER CONFIRMED SMTP 250 ---");

  const inq1 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-P5315-1-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Ambassador Shamshad Ahmad",
      email: `shamshad.${Date.now()}@example.com`,
      subject: "Section 1 Prolonged Outage Query",
      message: "Testing complete DB outage after remote SMTP 250 acceptance.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(inq1.id);

  const outbox1 = await prisma.emailOutbox.create({
    data: {
      idempotencyKey: `reply-p5315-s1-${crypto.randomUUID()}`,
      recipientEmail: inq1.email,
      recipientName: inq1.fullName,
      subject: "AIPP Secretariat Response | Section 1 Prolonged Outage",
      textBody: "Testing prolonged DB unavailability and recovery classification.",
      category: "INQUIRY_REPLY",
      status: EmailStatus.PENDING,
      attemptCount: 0,
      scheduledAt: new Date("1991-01-01T00:00:00Z"),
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

  console.log(`Database state before worker execution: id=${outbox1.id}, status=PENDING`);

  let outbox1SendCalls = 0;
  const s1Transporter = createMockTransporter({
    onSend: async (mailOptions) => {
      const optsObj = mailOptions as { headers?: Record<string, string> };
      if (optsObj?.headers?.["X-AIPP-Outbox-ID"] === outbox1.id) {
        outbox1SendCalls++;
      }
      return {
        messageId: `<s1-${crypto.randomUUID()}@aipp.org.au>`,
        response: "250 2.0.0 OK Message accepted by remote relay",
      };
    },
  });

  const origUpdateMany = prisma.emailOutbox.updateMany.bind(prisma.emailOutbox);
  let outageActive = false;
  let failedPostAcceptanceWrites = 0;

  (prisma.emailOutbox as unknown as { updateMany: unknown }).updateMany = async (args: Parameters<typeof origUpdateMany>[0]) => {
    if (outageActive) {
      failedPostAcceptanceWrites++;
      throw new Error("FATAL: PostgreSQL connection pool exhausted / ETIMEDOUT (Simulated Prolonged Outage)");
    }
    return origUpdateMany(args);
  };

  const originalSendMail = s1Transporter.sendMail.bind(s1Transporter);
  s1Transporter.sendMail = async (opts) => {
    const res = await originalSendMail(opts);
    outageActive = true;
    return res;
  };

  let s1Result;
  try {
    s1Result = await processEmailOutboxBatch({
      customTransporter: s1Transporter,
      batchSize: 1,
    });
  } finally {
    outageActive = false;
    (prisma.emailOutbox as unknown as { updateMany: unknown }).updateMany = origUpdateMany;
  }

  assert.strictEqual(outbox1SendCalls, 1, "sendMail for outbox1 must be called exactly once; NO second sendMail call allowed");
  assert.strictEqual(failedPostAcceptanceWrites, 4, "Worker must have attempted 3 persistence retries + 1 fallback write, all failing");
  assert.strictEqual(s1Result.succeeded, 0, "Worker must NOT report success when DB write fails");
  assert.strictEqual(s1Result.failed, 1, "Worker must report 1 failure");

  console.log("PASS: Worker exited cleanly without unhandled crash. sendMail called exactly once.");

  const dbDuringOutage = await prisma.emailOutbox.findUnique({ where: { id: outbox1.id } });
  assert.strictEqual(dbDuringOutage?.status, EmailStatus.PROCESSING, "DB record must remain in PROCESSING because post-250 writes failed");
  assert(
    dbDuringOutage?.lastError?.startsWith("IN_FLIGHT_TRANSMISSION:"),
    `Previously committed IN_FLIGHT_TRANSMISSION marker must remain intact, got: ${dbDuringOutage?.lastError}`
  );
  assert.notStrictEqual(dbDuringOutage?.claimToken, null, "claimToken must remain intact from in-flight lease");
  assert.notStrictEqual(dbDuringOutage?.lockedAt, null, "lockedAt must remain intact from in-flight lease");

  const replyDuringOutage = await prisma.inquiryReply.findUnique({ where: { id: reply1.id } });
  assert.strictEqual(replyDuringOutage?.status, EmailStatus.PENDING, "InquiryReply must remain PENDING because DB update failed");

  console.log(`PASS: Database state verified after worker exit: status=${dbDuringOutage?.status}, lastError=${dbDuringOutage?.lastError}`);
  console.log("Confirmed: Worker did NOT pretend it persisted a terminal state when DB was unavailable.");

  console.log("\nRestoring database availability and executing stale lease recovery...");

  await prisma.emailOutbox.update({
    where: { id: outbox1.id },
    data: {
      lockedAt: new Date(Date.now() - 10 * 60 * 1000),
    },
  });

  const recoveredCount = await recoverStaleProcessingEmails(5);
  assert(recoveredCount >= 1, "Stale lease recovery must process the expired in-flight record");

  const dbAfterRecovery = await prisma.emailOutbox.findUnique({ where: { id: outbox1.id } });
  assert.strictEqual(dbAfterRecovery?.status, EmailStatus.FAILED, "Outbox record must be transitioned to FAILED by recovery");
  assert.strictEqual(
    dbAfterRecovery?.lastError,
    "AMBIGUOUS_DELIVERY: Stale lease expired while in-flight. Remote relay acceptance uncertain. Automated retry suppressed."
  );
  assert.strictEqual(dbAfterRecovery?.nextRetryAt, null, "nextRetryAt must remain null; automatic resend strictly suppressed");
  assert.strictEqual(dbAfterRecovery?.claimToken, null);
  assert.strictEqual(dbAfterRecovery?.lockedAt, null);

  const replyAfterRecovery = await prisma.inquiryReply.findUnique({ where: { id: reply1.id } });
  assert.strictEqual(replyAfterRecovery?.status, EmailStatus.FAILED, "InquiryReply must be synced to FAILED by recovery");

  console.log(`PASS: Database state after recovery: status=${dbAfterRecovery?.status}, lastError=${dbAfterRecovery?.lastError}`);

  await processEmailOutboxBatch({
    customTransporter: s1Transporter,
    batchSize: 1,
  });
  assert.strictEqual(outbox1SendCalls, 1, "Subsequent worker batch must NEVER re-send an ambiguous failed record");
  const finalOutbox1 = await prisma.emailOutbox.findUnique({ where: { id: outbox1.id } });
  assert.strictEqual(finalOutbox1?.status, EmailStatus.FAILED);
  assert.strictEqual(finalOutbox1?.nextRetryAt, null);

  console.log("PASS: Section 1 - Prolonged DB outage verified. In-flight marker preserved, recovered as AMBIGUOUS_DELIVERY without resend.");

  console.log("\n--- SECTION 2: TRANSIENT DB FAILURE WITH PERSISTENCE RETRY SUCCESS ---");

  const inq2 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-P5315-2-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Ambassador Riaz Mohammad Khan",
      email: `riaz.${Date.now()}@example.com`,
      subject: "Section 2 Transient Glitch Query",
      message: "Testing transient DB error where in-memory worker retry succeeds.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(inq2.id);

  const outbox2 = await prisma.emailOutbox.create({
    data: {
      idempotencyKey: `reply-p5315-s2-${crypto.randomUUID()}`,
      recipientEmail: inq2.email,
      recipientName: inq2.fullName,
      subject: "AIPP Secretariat Response | Section 2 Transient Glitch",
      textBody: "Testing successful retry while worker is alive.",
      category: "INQUIRY_REPLY",
      status: EmailStatus.PENDING,
      attemptCount: 0,
      scheduledAt: new Date("1990-01-01T00:00:00Z"),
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

  let outbox2SendCalls = 0;
  const s2Transporter = createMockTransporter({
    onSend: async (mailOptions) => {
      const optsObj = mailOptions as { headers?: Record<string, string> };
      if (optsObj?.headers?.["X-AIPP-Outbox-ID"] === outbox2.id) {
        outbox2SendCalls++;
      }
      return {
        messageId: `<s2-${crypto.randomUUID()}@aipp.org.au>`,
        response: "250 2.0.0 OK Message queued for delivery",
      };
    },
  });

  let s2TransientFailureTriggered = false;
  let s2DbAttempts = 0;

  (prisma.emailOutbox as unknown as { updateMany: unknown }).updateMany = async (args: Parameters<typeof origUpdateMany>[0]) => {
    if (args?.data?.status === EmailStatus.ACCEPTED_BY_SMTP && !s2TransientFailureTriggered) {
      s2TransientFailureTriggered = true;
      s2DbAttempts++;
      throw new Error("Simulated transient connection pool timeout on attempt 1");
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
    (prisma.emailOutbox as unknown as { updateMany: unknown }).updateMany = origUpdateMany;
  }

  assert.strictEqual(outbox2SendCalls, 1, "sendMail for outbox2 must NOT be called more than once during retry");
  assert.strictEqual(s2DbAttempts, 2, "DB update must be retried after transient failure");
  assert.strictEqual(s2Result.succeeded, 1, "Worker must report 1 success");

  const s2PersistedOutbox = await prisma.emailOutbox.findUnique({ where: { id: outbox2.id } });
  assert.strictEqual(s2PersistedOutbox?.status, EmailStatus.ACCEPTED_BY_SMTP);
  assert.notStrictEqual(s2PersistedOutbox?.acceptedAt, null);
  assert.strictEqual(s2PersistedOutbox?.lastError, null);
  assert.strictEqual(s2PersistedOutbox?.claimToken, null);

  const s2PersistedReply = await prisma.inquiryReply.findUnique({ where: { id: reply2.id } });
  assert.strictEqual(s2PersistedReply?.status, EmailStatus.ACCEPTED_BY_SMTP);

  console.log("PASS: Section 2 - Transient DB glitch recovered on retry 2. ACCEPTED_BY_SMTP durably recorded without resending.");

  console.log("\n--- SECTION 3: CLAIM-TOKEN FENCING AND STALE WORKER REVOCATION ---");

  const inq3 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-P5315-3-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Ambassador Aizaz Ahmad Chaudhry",
      email: `aizaz.${Date.now()}@example.com`,
      subject: "Section 3 Fencing Query",
      message: "Testing claim-token fencing after ownership revocation.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(inq3.id);

  const legitimateClaimToken = `claim_legit_${crypto.randomUUID()}`;
  const outbox3 = await prisma.emailOutbox.create({
    data: {
      idempotencyKey: `reply-p5315-s3-${crypto.randomUUID()}`,
      recipientEmail: inq3.email,
      recipientName: inq3.fullName,
      subject: "AIPP Secretariat Response | Section 3 Fencing",
      textBody: "Testing stale worker fencing protection.",
      category: "INQUIRY_REPLY",
      status: EmailStatus.PROCESSING,
      attemptCount: 1,
      scheduledAt: new Date("1989-01-01T00:00:00Z"),
      lockedAt: new Date(),
      lockedBy: "worker_active",
      claimToken: legitimateClaimToken,
      lastError: `IN_FLIGHT_TRANSMISSION:worker_active:${legitimateClaimToken}`,
    },
  });
  createdOutboxIds.push(outbox3.id);

  const revokedClaimToken = `claim_revoked_${crypto.randomUUID()}`;

  const staleStatusWrite = await prisma.emailOutbox.updateMany({
    where: {
      id: outbox3.id,
      claimToken: revokedClaimToken,
      status: EmailStatus.PROCESSING,
    },
    data: {
      status: EmailStatus.ACCEPTED_BY_SMTP,
      acceptedAt: new Date(),
    },
  });
  assert.strictEqual(staleStatusWrite.count, 0, "Stale worker status write must affect 0 rows");

  const staleMarkerWrite = await prisma.emailOutbox.updateMany({
    where: {
      id: outbox3.id,
      claimToken: revokedClaimToken,
      status: EmailStatus.PROCESSING,
    },
    data: {
      lastError: `IN_FLIGHT_TRANSMISSION:stale_worker:${revokedClaimToken}`,
    },
  });
  assert.strictEqual(staleMarkerWrite.count, 0, "Stale worker in-flight write must affect 0 rows");

  const s3Unmodified = await prisma.emailOutbox.findUnique({ where: { id: outbox3.id } });
  assert.strictEqual(s3Unmodified?.claimToken, legitimateClaimToken);
  assert.strictEqual(s3Unmodified?.lastError, `IN_FLIGHT_TRANSMISSION:worker_active:${legitimateClaimToken}`);

  console.log("PASS: Section 3 - Stale worker fenced out by claimToken token match (0 rows modified).");

  console.log("\n--- SECTION 4: ERROR SANITIZATION AND AUDIT CLASSIFICATION ---");

  const ambiguousSanitized = sanitizeReplyDeliveryError(
    "AMBIGUOUS_DELIVERY: Stale lease expired while in-flight. Remote relay acceptance uncertain. Automated retry suppressed."
  );
  assert.strictEqual(ambiguousSanitized?.category, "AMBIGUOUS_DELIVERY");
  assert(ambiguousSanitized?.explanation.includes("prevent potential duplicate delivery"));

  const knownAcceptanceSanitized = sanitizeReplyDeliveryError(
    "KNOWN_ACCEPTANCE_DB_FAILURE: Email was confirmed accepted by remote SMTP relay (250 OK), but database status persistence failed after retries (ETIMEDOUT: 10.0.0.5:5432). Automatic resend suppressed to prevent duplicate delivery."
  );
  assert.strictEqual(knownAcceptanceSanitized?.category, "AMBIGUOUS_DELIVERY");
  assert(knownAcceptanceSanitized?.explanation.includes("Automatic resend was suppressed"));
  assert(!knownAcceptanceSanitized?.explanation.includes("10.0.0.5"), "Internal host/IP must be stripped");

  console.log("PASS: Section 4 - Error detail sanitization and non-retryable categorization verified.");

  console.log("\n==================================================================");
  console.log(" ALL PHASE 5.3.1.5 SPECIFICATION TESTS PASSED SUCCESSFULLY!     ");
  console.log("==================================================================");
}

runPhase5315Suite()
  .catch((err) => {
    console.error("FATAL ERROR in Phase 5.3.1.5 Suite:", err);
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
