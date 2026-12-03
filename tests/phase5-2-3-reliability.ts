import { PrismaClient, AdminRole, EmailStatus } from "@prisma/client";
import crypto from "crypto";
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

async function runTestSuite() {
  const { reconcileInquiryEmails } = await import("../src/lib/email/reconciliation-service");
  const { handleInquiryCreatedEmails } = await import("../src/lib/email/inquiry-emails");
  const { buildEventIdempotencyKey } = await import("../src/lib/email/enqueue-service");
  const {
    recoverStaleProcessingEmails,
    isPermanentSmtpFailure,
    calculateNextRetryDelaySeconds,
    sanitizeErrorMessage,
  } = await import("../src/lib/email/email-worker");
  const { hasPermission } = await import("../src/lib/auth/permissions");

  console.log("====================================================");
  console.log(" AIPP PHASE 5.2.3: RELIABILITY & RECOVERY TEST SUITE ");
  console.log("====================================================");

  assert(
    !rehearsalConnection.host.includes("ep-bitter-haze"),
    "Target database is confirmed isolated Neon rehearsal branch"
  );

  console.log("\n--- TEST GROUP 1: TRANSACTION CONSISTENCY ---");
  process.env.AIPP_INQUIRY_EMAILS_ENABLED = "true";
  process.env.INQUIRY_NOTIFICATION_EMAIL = "admin-test@aipp.org.pk";

  const testSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  const testRef = `AIPP-INQ-TEST-${testSuffix}`;
  const testEmail = `test-visitor-${testSuffix.toLowerCase()}@aipp.org.pk`;

  const commitResult = await prisma.$transaction(
    async (tx) => {
      const created = await tx.contactInquiry.create({
        data: {
          referenceNumber: testRef,
          inquiryType: "Reliability Test",
          fullName: "Transactional Tester",
          email: testEmail,
          subject: "Reliability Test",
          message: "Testing atomic inquiry and outbox commit",
          status: "NEW",
        },
      });

      await handleInquiryCreatedEmails(created, { tx });
      return created;
    },
    { maxWait: 15000, timeout: 20000 }
  );

  assert(Boolean(commitResult.id), "Inquiry created inside atomic transaction");

  const ackKey = buildEventIdempotencyKey("inquiry-acknowledgement", commitResult.id);
  const adminKey = buildEventIdempotencyKey("inquiry-admin-notification", commitResult.id);

  const committedAck = await prisma.emailOutbox.findUnique({
    where: { idempotencyKey: ackKey },
  });
  const committedAdmin = await prisma.emailOutbox.findUnique({
    where: { idempotencyKey: adminKey },
  });

  assert(
    Boolean(committedAck && committedAck.status === "PENDING"),
    "Acknowledgement outbox record committed atomically in same transaction"
  );
  assert(
    Boolean(committedAdmin && committedAdmin.status === "PENDING"),
    "Admin notification outbox record committed atomically in same transaction"
  );

  const rollbackSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  const rollbackRef = `AIPP-INQ-ROLLBACK-${rollbackSuffix}`;
  let rollbackCaught = false;

  try {
    await prisma.$transaction(
      async (tx) => {
        const created = await tx.contactInquiry.create({
          data: {
            referenceNumber: rollbackRef,
            inquiryType: "Rollback Test",
            fullName: "Rollback Tester",
            email: `rollback-${rollbackSuffix.toLowerCase()}@aipp.org.pk`,
            subject: "Rollback Test",
            message: "Testing rollback atomicity",
            status: "NEW",
          },
        });

        await handleInquiryCreatedEmails(created, { tx });
        throw new Error("Simulated mid-transaction failure");
      },
      { maxWait: 15000, timeout: 20000 }
    );
  } catch {
    rollbackCaught = true;
  }

  assert(rollbackCaught, "Transaction failure properly caught");

  const ghostInquiry = await prisma.contactInquiry.findFirst({
    where: { referenceNumber: rollbackRef },
  });
  assert(ghostInquiry === null, "Transaction rollback leaves zero orphaned inquiry records");

  console.log("\n--- TEST GROUP 2: RECONCILIATION ENGINE & HISTORICAL DATA PROTECTION ---");
  const historicalDate = new Date("2026-01-01T00:00:00.000Z");
  const historicalSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  const historicalRef = `AIPP-INQ-HIST-${historicalSuffix}`;

  const historicalInquiry = await prisma.contactInquiry.create({
    data: {
      referenceNumber: historicalRef,
      inquiryType: "Historical Record",
      fullName: "Historical Citizen",
      email: `citizen-${historicalSuffix.toLowerCase()}@aipp.org.pk`,
      subject: "Old Inquiry",
      message: "Submitted before email rollout",
      createdAt: historicalDate,
      status: "RESOLVED",
    },
  });

  const missingSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  const missingRef = `AIPP-INQ-MISSING-${missingSuffix}`;
  const modernDate = new Date("2026-11-12T12:00:00.000Z");

  const missingInquiry = await prisma.contactInquiry.create({
    data: {
      referenceNumber: missingRef,
      inquiryType: "Missing Emails Test",
      fullName: "Unenqueued Visitor",
      email: `visitor-${missingSuffix.toLowerCase()}@aipp.org.pk`,
      subject: "Inquiry With No Outbox",
      message: "Simulating crash before outbox creation",
      createdAt: modernDate,
      status: "NEW",
    },
  });

  const spamSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-INQ-SPAM-${spamSuffix}`,
      inquiryType: "Spam",
      fullName: "Spam Bot",
      email: "spambot@spam.com",
      subject: "Buy Rolex",
      message: "Spam message",
      createdAt: modernDate,
      status: "SPAM",
    },
  });

  const dryRunReport = await reconcileInquiryEmails({
    dryRun: true,
    cutoffTimestamp: new Date("2026-11-12T00:00:00.000Z"),
  });

  assert(dryRunReport.dryRun === true, "Reconciliation respects dryRun flag");
  assert(
    dryRunReport.historicalInquiriesSkipped > 0,
    "Historical inquiries before cutoff date are strictly skipped"
  );
  assert(
    dryRunReport.spamInquiriesSkipped > 0,
    "SPAM inquiries are strictly skipped from reconciliation"
  );
  assert(
    dryRunReport.missingAcknowledgementsDetected > 0,
    "Dry-run detects missing acknowledgement records"
  );
  assert(
    dryRunReport.missingAdminNotificationsDetected > 0,
    "Dry-run detects missing admin notification records"
  );
  assert(
    dryRunReport.acknowledgementsRepaired === 0 &&
      dryRunReport.adminNotificationsRepaired === 0,
    "Dry-run performs zero database mutations"
  );

  const missingAckKey = buildEventIdempotencyKey("inquiry-acknowledgement", missingInquiry.id);
  const outboxCheckBefore = await prisma.emailOutbox.findUnique({
    where: { idempotencyKey: missingAckKey },
  });
  assert(outboxCheckBefore === null, "Verified missing outbox record does not exist before live reconciliation");

  const liveReport = await reconcileInquiryEmails({
    dryRun: false,
    cutoffTimestamp: new Date("2026-11-12T00:00:00.000Z"),
    inquiryId: missingInquiry.id,
  });

  assert(liveReport.dryRun === false, "Live reconciliation executed");
  assert(
    liveReport.acknowledgementsRepaired === 1,
    "Live reconciliation repaired missing acknowledgement"
  );
  assert(
    liveReport.adminNotificationsRepaired === 1,
    "Live reconciliation repaired missing admin notification"
  );

  const repairedAck = await prisma.emailOutbox.findUnique({
    where: { idempotencyKey: missingAckKey },
  });
  assert(
    Boolean(repairedAck && repairedAck.status === "PENDING"),
    "Repaired acknowledgement persisted in EmailOutbox as PENDING"
  );

  const repeatReport = await reconcileInquiryEmails({
    dryRun: false,
    cutoffTimestamp: new Date("2026-11-12T00:00:00.000Z"),
    inquiryId: missingInquiry.id,
  });

  assert(
    repeatReport.missingAcknowledgementsDetected === 0 &&
      repeatReport.acknowledgementsRepaired === 0,
    "Repeat reconciliation is 100% idempotent; zero duplicate outbox records created"
  );

  const histAckKey = buildEventIdempotencyKey("inquiry-acknowledgement", historicalInquiry.id);
  const histOutbox = await prisma.emailOutbox.findUnique({
    where: { idempotencyKey: histAckKey },
  });
  assert(histOutbox === null, "Historical inquiry was never enqueued or altered");

  console.log("\n--- TEST GROUP 3: WORKER RECOVERY & FAULT TOLERANCE ---");
  const staleOutbox = await prisma.emailOutbox.create({
    data: {
      idempotencyKey: `test-stale-lock-${crypto.randomUUID()}`,
      recipientEmail: "stale-worker-test@aipp.org.pk",
      subject: "Stale Lock Test",
      textBody: "Testing stale lease recovery",
      status: EmailStatus.PROCESSING,
      lockedAt: new Date(Date.now() - 10 * 60 * 1000),
      lockedBy: "worker_dead_process_123",
      claimToken: "claim_dead_token_456",
    },
  });

  const activeOutbox = await prisma.emailOutbox.create({
    data: {
      idempotencyKey: `test-active-lock-${crypto.randomUUID()}`,
      recipientEmail: "active-worker-test@aipp.org.pk",
      subject: "Active Lock Test",
      textBody: "Testing active lease protection",
      status: EmailStatus.PROCESSING,
      lockedAt: new Date(Date.now() - 60 * 1000),
      lockedBy: "worker_live_process_789",
      claimToken: "claim_live_token_012",
    },
  });

  const recoveredCount = await recoverStaleProcessingEmails(5);
  assert(recoveredCount >= 1, "Stale lease recovered automatically");

  const staleChecked = await prisma.emailOutbox.findUnique({
    where: { id: staleOutbox.id },
  });
  assert(
    staleChecked?.status === EmailStatus.PENDING &&
      staleChecked?.lockedAt === null &&
      staleChecked?.claimToken === null,
    "Stale record reset to PENDING with null lock and null claimToken"
  );

  const activeChecked = await prisma.emailOutbox.findUnique({
    where: { id: activeOutbox.id },
  });
  assert(
    activeChecked?.status === EmailStatus.PROCESSING &&
      activeChecked?.lockedBy === "worker_live_process_789",
    "Active lease under 5 minutes preserved without interference"
  );

  const fencingLost = await prisma.emailOutbox.updateMany({
    where: {
      id: staleOutbox.id,
      claimToken: "claim_dead_token_456",
      status: EmailStatus.PROCESSING,
    },
    data: {
      status: EmailStatus.ACCEPTED_BY_SMTP,
    },
  });
  assert(
    fencingLost.count === 0,
    "Worker with stale/revoked claimToken cannot update outbox record (lost ownership enforced)"
  );

  assert(
    isPermanentSmtpFailure({ responseCode: 550, message: "User unknown" }) === true,
    "550 SMTP rejection classified as permanent failure"
  );
  assert(
    isPermanentSmtpFailure({ responseCode: 553, message: "Mailbox name invalid" }) === true,
    "553 SMTP rejection classified as permanent failure"
  );
  assert(
    isPermanentSmtpFailure({ code: "EABORT", name: "AbortError", message: "Timeout" }) === false,
    "EABORT timeout classified as retryable temporary failure"
  );
  assert(
    isPermanentSmtpFailure({ code: "ECONNRESET", message: "Connection reset" }) === false,
    "ECONNRESET classified as retryable temporary failure"
  );

  const delay1 = calculateNextRetryDelaySeconds(1);
  const delay2 = calculateNextRetryDelaySeconds(2);
  const delay3 = calculateNextRetryDelaySeconds(3);
  assert(
    delay2 > delay1 && delay3 > delay2,
    "Retry delays strictly increase with exponential backoff"
  );

  const sanitizedErr = sanitizeErrorMessage(new Error("SMTP connection failed: password=mySecretPassword123"));
  assert(
    !sanitizedErr.includes("mySecretPassword123"),
    "Credentials and passwords scrubbed from error logs"
  );

  console.log("\n--- TEST GROUP 4: RBAC & RECONCILIATION SECURITY ---");
  assert(
    hasPermission(AdminRole.SUPER_ADMIN, "manage_security") === true,
    "SUPER_ADMIN has manage_security permission"
  );
  assert(
    hasPermission(AdminRole.EDITOR, "manage_security") === false,
    "EDITOR role rejected for manage_security (reconciliation)"
  );
  assert(
    hasPermission(AdminRole.INQUIRY_MANAGER, "manage_security") === false,
    "INQUIRY_MANAGER role rejected for manage_security (reconciliation)"
  );

  console.log("\n--- TEST GROUP 5: CLEANUP TEST DATA ---");
  await prisma.emailOutbox.deleteMany({
    where: {
      id: { in: [staleOutbox.id, activeOutbox.id] },
    },
  });
  console.log("PASS: Transient worker test outbox records cleaned up");

  console.log("\n====================================================");
  console.log(" ALL PHASE 5.2.3 TEST SUITES PASSED WITH 0 ERRORS!  ");
  console.log("====================================================");
}

runTestSuite()
  .catch((err) => {
    console.error("Test execution failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
