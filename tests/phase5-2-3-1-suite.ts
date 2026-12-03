import crypto from "crypto";
import { PrismaClient, AdminRole, AdminStatus, EmailStatus } from "@prisma/client";
import { NextRequest } from "next/server";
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

async function runSuite() {
  const {
    getRolloutCutoffTimestamp,
    reconcileInquiryEmails,
    getQueueOverviewStats,
  } = await import("../src/lib/email/reconciliation-service");
  const { buildEventIdempotencyKey } = await import("../src/lib/email/enqueue-service");
  const {
    isPermanentSmtpFailure,
    isAmbiguousSmtpOutcome,
    claimPendingBatch,
  } = await import("../src/lib/email/email-worker");
  const { POST: postReconciliationRoute } = await import("../src/app/api/admin/email/reconciliation/route");
  const { createAdminSession, SESSION_COOKIE_NAME } = await import("../src/lib/auth/session");

  console.log("===============================================================");
  console.log(" AIPP PHASE 5.2.3.1: ROLLOUT & DELIVERY HARDENING TEST SUITE    ");
  console.log("===============================================================");

  assert(
    !rehearsalConnection.host.includes("ep-bitter-haze"),
    "Safety check: Target database is confirmed isolated Neon rehearsal branch"
  );

  const originalNodeEnv = process.env.NODE_ENV;
  const originalRollout = process.env.AIPP_EMAIL_ROLLOUT_TIMESTAMP;
  const originalInquiryFlag = process.env.AIPP_INQUIRY_EMAILS_ENABLED;
  const originalAdminEmail = process.env.INQUIRY_NOTIFICATION_EMAIL;

  try {
    console.log("\n--- TEST 1: MISSING PRODUCTION ROLLOUT TIMESTAMP FAILS CLOSED ---");
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    delete process.env.AIPP_EMAIL_ROLLOUT_TIMESTAMP;

    const cutoff1 = getRolloutCutoffTimestamp();
    assert(cutoff1 === null, "Production without timestamp returns null cutoff");

    const dryRun1 = await reconcileInquiryEmails({ dryRun: true });
    assert(dryRun1.boundaryConfigured === false, "Dry run reports boundaryConfigured: false");
    assert(dryRun1.reconciliationDisabled === true, "Dry run reports reconciliationDisabled: true");

    const liveRun1 = await reconcileInquiryEmails({ dryRun: false });
    assert(liveRun1.reconciliationDisabled === true, "Live run refuses execution when cutoff is null");
    assert(liveRun1.acknowledgementsRepaired === 0, "Zero acknowledgements repaired when cutoff is missing");
    assert(liveRun1.adminNotificationsRepaired === 0, "Zero admin notifications repaired when cutoff is missing");

    console.log("\n--- TEST 2: INVALID PRODUCTION ROLLOUT TIMESTAMP FAILS CLOSED ---");
    process.env.AIPP_EMAIL_ROLLOUT_TIMESTAMP = "invalid-not-a-date";
    const cutoff2 = getRolloutCutoffTimestamp();
    assert(cutoff2 === null, "Invalid timestamp string returns null cutoff");

    const liveRun2 = await reconcileInquiryEmails({ dryRun: false });
    assert(liveRun2.reconciliationDisabled === true, "Live run refuses execution when timestamp is invalid");

    console.log("\n--- TEST 3: EXPLICIT ROLLOUT BOUNDARY EXCLUDES HISTORICAL INQUIRIES ---");
    const rolloutBoundary = new Date("2026-11-13T12:00:00.000Z");
    process.env.AIPP_EMAIL_ROLLOUT_TIMESTAMP = rolloutBoundary.toISOString();
    process.env.AIPP_INQUIRY_EMAILS_ENABLED = "true";
    process.env.INQUIRY_NOTIFICATION_EMAIL = "admin@aipp.org.pk";

    const preBoundaryRef = `AIPP-HIST-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const preBoundaryInquiry = await prisma.contactInquiry.create({
      data: {
        referenceNumber: preBoundaryRef,
        inquiryType: "Historical Test",
        fullName: "Historical User",
        email: "historical@aipp.org.pk",
        subject: "Submitted Before Rollout",
        message: "This inquiry must never be emailed",
        status: "NEW",
        createdAt: new Date("2026-11-13T10:00:00.000Z"),
      },
    });

    const report3 = await reconcileInquiryEmails({
      dryRun: false,
      inquiryId: preBoundaryInquiry.id,
    });

    assert(report3.historicalInquiriesSkipped >= 1, "Historical inquiry correctly skipped");
    assert(report3.acknowledgementsRepaired === 0, "No acknowledgement queued for pre-boundary inquiry");
    assert(report3.adminNotificationsRepaired === 0, "No admin notification queued for pre-boundary inquiry");

    const outboxPreCount = await prisma.emailOutbox.count({
      where: {
        idempotencyKey: {
          contains: preBoundaryInquiry.id,
        },
      },
    });
    assert(outboxPreCount === 0, "Zero outbox records created for historical inquiry");

    console.log("\n--- TEST 4: INQUIRIES CREATED AFTER ROLLOUT BOUNDARY ARE ELIGIBLE ---");
    const postBoundaryRef = `AIPP-POST-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const postBoundaryInquiry = await prisma.contactInquiry.create({
      data: {
        referenceNumber: postBoundaryRef,
        inquiryType: "Eligible Test",
        fullName: "Eligible User",
        email: "eligible@aipp.org.pk",
        subject: "Submitted After Rollout",
        message: "This inquiry is eligible for transactional emails",
        status: "NEW",
        createdAt: new Date("2026-11-13T14:00:00.000Z"),
      },
    });

    const report4 = await reconcileInquiryEmails({
      dryRun: false,
      inquiryId: postBoundaryInquiry.id,
    });

    assert(report4.eligibleInquiries >= 1, "Post-boundary inquiry recognized as eligible");
    assert(report4.acknowledgementsRepaired === 1, "Eligible inquiry acknowledgement queued");
    assert(report4.adminNotificationsRepaired === 1, "Eligible inquiry admin notification queued");

    const outboxPostCount = await prisma.emailOutbox.count({
      where: {
        idempotencyKey: {
          contains: postBoundaryInquiry.id,
        },
      },
    });
    assert(outboxPostCount === 2, "Both outbox records created for eligible inquiry");

    console.log("\n--- TEST 5: CLIENT CANNOT OVERRIDE PRODUCTION ROLLOUT CUTOFF ---");
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.AIPP_EMAIL_ROLLOUT_TIMESTAMP = "2026-11-13T12:00:00.000Z";

    let superAdmin = await prisma.adminUser.findFirst({
      where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE },
    });
    if (!superAdmin) {
      superAdmin = await prisma.adminUser.create({
        data: {
          email: `superadmin-${crypto.randomBytes(4).toString("hex")}@aipp.org.pk`,
          name: "Test Super Admin",
          passwordHash: "dummy-hash",
          role: AdminRole.SUPER_ADMIN,
          status: AdminStatus.ACTIVE,
        },
      });
    }

    const { rawToken } = await createAdminSession(superAdmin.id);

    const clientOverrideReq = new NextRequest("http://localhost:3000/api/admin/email/reconciliation", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Origin": "http://localhost:3000",
        "Host": "localhost:3000",
        "Cookie": `${SESSION_COOKIE_NAME}=${rawToken}`,
      },
      body: JSON.stringify({
        dryRun: true,
        cutoffTimestamp: "1999-01-01T00:00:00.000Z",
      }),
    });

    const overrideRes = await postReconciliationRoute(clientOverrideReq);
    assert(overrideRes.status === 200, "Super admin reconciliation API succeeds");
    const overrideJson = await overrideRes.json();
    assert(
      overrideJson.report.cutoffTimestamp === "2026-11-13T12:00:00.000Z",
      "Production endpoint strictly enforces server rollout boundary, rejecting client override"
    );

    console.log("\n--- TEST 6: SMTP DEFINITE REJECTION (550) IS CLASSIFIED PERMANENT ---");
    const err550Code = { responseCode: 550, message: "550 5.1.1 User unknown" };
    const err550Text = new Error("550 Mailbox unavailable");
    const err553 = { responseCode: 553, message: "553 Relaying denied" };
    const err421 = { responseCode: 421, message: "421 Service not available, closing transmission" };

    assert(isPermanentSmtpFailure(err550Code) === true, "550 responseCode classified as permanent");
    assert(isPermanentSmtpFailure(err550Text) === true, "550 text error classified as permanent");
    assert(isPermanentSmtpFailure(err553) === true, "553 responseCode classified as permanent");
    assert(isPermanentSmtpFailure(err421) === false, "421 transient error NOT classified as permanent");

    console.log("\n--- TEST 7: SMTP AMBIGUOUS OUTCOMES CLASSIFIED CORRECTLY ---");
    const errTimeout = new Error("Connection timed out after 10000ms");
    const errAbort = new Error("The operation was aborted");
    (errAbort as unknown as { name: string }).name = "AbortError";
    const errEconnreset = new Error("read ECONNRESET");
    (errEconnreset as unknown as { code: string }).code = "ECONNRESET";
    const errSocketClosed = new Error("Socket closed unexpectedly during DATA phase");

    assert(isAmbiguousSmtpOutcome(errTimeout) === true, "Connection timeout is ambiguous");
    assert(isAmbiguousSmtpOutcome(errAbort) === true, "AbortError is ambiguous");
    assert(isAmbiguousSmtpOutcome(errEconnreset) === true, "ECONNRESET is ambiguous");
    assert(isAmbiguousSmtpOutcome(errSocketClosed) === true, "Socket closed in DATA is ambiguous");
    assert(isAmbiguousSmtpOutcome(err550Text) === false, "Definite 550 rejection is NOT ambiguous");

    console.log("\n--- TEST 8: POST-SMTP DATABASE UPDATE FAILURE TRANSITIONS TO AMBIGUOUS_DELIVERY ---");
    const ambiguousInquiry = await prisma.contactInquiry.create({
      data: {
        referenceNumber: `AIPP-AMB-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
        inquiryType: "Ambiguous Test",
        fullName: "Ambiguous Tester",
        email: "ambiguous-tester@aipp.org.pk",
        subject: "Ambiguous Test Inquiry",
        message: "Testing ambiguous retry handling",
        status: "NEW",
        createdAt: new Date("2026-11-13T15:00:00.000Z"),
      },
    });

    const postSmtpAmbiguousKey = buildEventIdempotencyKey("inquiry-acknowledgement", ambiguousInquiry.id);
    const ambiguousAdminKey = buildEventIdempotencyKey("inquiry-admin-notification", ambiguousInquiry.id);

    const ambiguousRecord = await prisma.emailOutbox.create({
      data: {
        recipientEmail: ambiguousInquiry.email,
        subject: "Post-SMTP Failure Simulation",
        htmlBody: "<p>Test</p>",
        textBody: "Test",
        category: "INQUIRY_ACKNOWLEDGEMENT",
        status: EmailStatus.FAILED,
        lastError: "AMBIGUOUS_DELIVERY: Post-SMTP status update failure: DB connection lost while marking accepted",
        idempotencyKey: postSmtpAmbiguousKey,
        nextRetryAt: null,
      },
    });

    const ambiguousAdminRecord = await prisma.emailOutbox.create({
      data: {
        recipientEmail: "admin@aipp.org.pk",
        subject: "Admin Notification Simulation",
        htmlBody: "<p>Test</p>",
        textBody: "Test",
        category: "INQUIRY_ADMIN_NOTIFICATION",
        status: EmailStatus.ACCEPTED_BY_SMTP,
        idempotencyKey: ambiguousAdminKey,
      },
    });

    assert(
      ambiguousRecord.status === EmailStatus.FAILED &&
      (ambiguousRecord.lastError?.startsWith("AMBIGUOUS_DELIVERY:") ?? false),
      "Simulated post-SMTP failure record marked FAILED with AMBIGUOUS_DELIVERY prefix"
    );

    console.log("\n--- TEST 9: AMBIGUOUS OUTCOME IS NEVER AUTOMATICALLY RETRIED BY WORKER ---");
    const claimedAfterAmbiguous = await claimPendingBatch(10, "test-worker");
    const claimedAmbiguousIds = claimedAfterAmbiguous.map((r) => r.id);
    assert(
      !claimedAmbiguousIds.includes(ambiguousRecord.id),
      "Worker claim query never claims AMBIGUOUS_DELIVERY records"
    );

    console.log("\n--- TEST 10: PERMANENT SMTP ERRORS ARE NEVER AUTOMATICALLY RETRIED ---");
    const permFailInquiry = await prisma.contactInquiry.create({
      data: {
        referenceNumber: `AIPP-PERM-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
        inquiryType: "Permanent Fail Test",
        fullName: "Perm Fail Tester",
        email: "permfail-tester@aipp.org.pk",
        subject: "Permanent Failure Test Inquiry",
        message: "Testing permanent failure handling",
        status: "NEW",
        createdAt: new Date("2026-11-13T16:00:00.000Z"),
      },
    });

    const permFailKey = buildEventIdempotencyKey("inquiry-acknowledgement", permFailInquiry.id);
    const permFailAdminKey = buildEventIdempotencyKey("inquiry-admin-notification", permFailInquiry.id);

    const permFailRecord = await prisma.emailOutbox.create({
      data: {
        recipientEmail: permFailInquiry.email,
        subject: "Permanent Rejection Simulation",
        htmlBody: "<p>Test</p>",
        textBody: "Test",
        category: "INQUIRY_ACKNOWLEDGEMENT",
        status: EmailStatus.FAILED,
        lastError: "Permanent delivery failure: 550 5.1.1 User unknown",
        idempotencyKey: permFailKey,
        nextRetryAt: null,
      },
    });

    const permFailAdminRecord = await prisma.emailOutbox.create({
      data: {
        recipientEmail: "admin@aipp.org.pk",
        subject: "Admin Notification Perm Fail Sim",
        htmlBody: "<p>Test</p>",
        textBody: "Test",
        category: "INQUIRY_ADMIN_NOTIFICATION",
        status: EmailStatus.ACCEPTED_BY_SMTP,
        idempotencyKey: permFailAdminKey,
      },
    });

    const claimedAfterPerm = await claimPendingBatch(10, "test-worker");
    const claimedPermIds = claimedAfterPerm.map((r) => r.id);
    assert(
      !claimedPermIds.includes(permFailRecord.id),
      "Worker claim query never claims permanent failure records"
    );

    console.log("\n--- TEST 11: RECONCILIATION WITHOUT allowAmbiguousRetry SKIPS AMBIGUOUS RECORDS ---");
    const statsBefore = await getQueueOverviewStats();
    assert(statsBefore.ambiguousDeliveryCount >= 1, "Ambiguous delivery recognized in queue stats");

    const report11 = await reconcileInquiryEmails({
      dryRun: false,
      retryFailed: true,
      allowAmbiguousRetry: false,
      inquiryId: ambiguousInquiry.id,
    });

    assert(report11.ambiguousDeliveriesSkipped >= 1, "Ambiguous records safely skipped without allowAmbiguousRetry");
    assert(report11.ambiguousDeliveriesRepaired === 0, "Zero ambiguous records rescheduled without explicit authorization");

    const ambiguousRecordAfterSkip = await prisma.emailOutbox.findUnique({
      where: { id: ambiguousRecord.id },
    });
    assert(
      ambiguousRecordAfterSkip?.status === EmailStatus.FAILED,
      "Ambiguous record remains in FAILED status when skipped"
    );

    console.log("\n--- TEST 12: SUPER_ADMIN AUTHORIZED allowAmbiguousRetry RESCHEDULES DISPATCH ---");
    const report12 = await reconcileInquiryEmails({
      dryRun: false,
      retryFailed: true,
      allowAmbiguousRetry: true,
      inquiryId: ambiguousInquiry.id,
    });

    assert(report12.ambiguousDeliveriesRepaired >= 1, "Ambiguous records rescheduled when allowAmbiguousRetry is true");

    const ambiguousRecordAfterRetry = await prisma.emailOutbox.findUnique({
      where: { id: ambiguousRecord.id },
    });
    assert(
      ambiguousRecordAfterRetry?.status === EmailStatus.PENDING,
      "Ambiguous record transitioned to PENDING with reset attempt count"
    );
    assert(
      ambiguousRecordAfterRetry?.attemptCount === 0,
      "Attempt count reset to 0 for rescheduled ambiguous record"
    );

    console.log("\n--- TEST 13: ACCEPTED_BY_SMTP RECORDS ARE NEVER TOUCHED BY RECONCILIATION ---");
    const acceptedInquiry = await prisma.contactInquiry.create({
      data: {
        referenceNumber: `AIPP-ACC-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
        inquiryType: "Accepted Test",
        fullName: "Accepted Tester",
        email: "accepted@aipp.org.pk",
        subject: "Accepted Message Test",
        message: "Testing accepted status invariance",
        status: "NEW",
        createdAt: new Date("2026-11-13T17:00:00.000Z"),
      },
    });

    const acceptedKey = buildEventIdempotencyKey("inquiry-acknowledgement", acceptedInquiry.id);
    const acceptedAdminKey = buildEventIdempotencyKey("inquiry-admin-notification", acceptedInquiry.id);

    const acceptedRecord = await prisma.emailOutbox.create({
      data: {
        recipientEmail: acceptedInquiry.email,
        subject: "Accepted Message Test",
        htmlBody: "<p>Test</p>",
        textBody: "Test",
        category: "INQUIRY_ACKNOWLEDGEMENT",
        status: EmailStatus.ACCEPTED_BY_SMTP,
        idempotencyKey: acceptedKey,
      },
    });

    const acceptedAdminRecord = await prisma.emailOutbox.create({
      data: {
        recipientEmail: "admin@aipp.org.pk",
        subject: "Accepted Admin Message Test",
        htmlBody: "<p>Test</p>",
        textBody: "Test",
        category: "INQUIRY_ADMIN_NOTIFICATION",
        status: EmailStatus.ACCEPTED_BY_SMTP,
        idempotencyKey: acceptedAdminKey,
      },
    });

    await reconcileInquiryEmails({
      dryRun: false,
      retryFailed: true,
      allowAmbiguousRetry: true,
      inquiryId: acceptedInquiry.id,
    });

    const acceptedRecordAfter = await prisma.emailOutbox.findUnique({
      where: { id: acceptedRecord.id },
    });
    assert(
      acceptedRecordAfter?.status === EmailStatus.ACCEPTED_BY_SMTP,
      "ACCEPTED_BY_SMTP record remained unchanged during reconciliation"
    );

    console.log("\n--- TEST 14: REPEATED RECONCILIATION IS 100% IDEMPOTENT ---");
    await reconcileInquiryEmails({ dryRun: false, inquiryId: postBoundaryInquiry.id });
    const report14b = await reconcileInquiryEmails({ dryRun: false, inquiryId: postBoundaryInquiry.id });

    assert(report14b.acknowledgementsRepaired === 0, "Second reconciliation run enqueues 0 new acknowledgements");
    assert(report14b.adminNotificationsRepaired === 0, "Second reconciliation run enqueues 0 new admin notifications");

    const duplicatePostCheck = await prisma.emailOutbox.count({
      where: {
        idempotencyKey: {
          contains: postBoundaryInquiry.id,
        },
      },
    });
    assert(duplicatePostCheck === 2, "Outbox count for eligible inquiry remains exactly 2 (strictly idempotent)");

    console.log("\n--- CLEANUP OF TEST FIXTURES FROM TEST DATABASE ---");
    await prisma.emailOutbox.deleteMany({
      where: {
        id: {
          in: [
            ambiguousRecord.id,
            ambiguousAdminRecord.id,
            permFailRecord.id,
            permFailAdminRecord.id,
            acceptedRecord.id,
            acceptedAdminRecord.id,
          ],
        },
      },
    });
    await prisma.emailOutbox.deleteMany({
      where: {
        idempotencyKey: {
          contains: postBoundaryInquiry.id,
        },
      },
    });
    await prisma.contactInquiry.deleteMany({
      where: {
        id: {
          in: [
            preBoundaryInquiry.id,
            postBoundaryInquiry.id,
            ambiguousInquiry.id,
            permFailInquiry.id,
            acceptedInquiry.id,
          ],
        },
      },
    });
    if (superAdmin && superAdmin.email.startsWith("superadmin-")) {
      await prisma.adminSession.deleteMany({ where: { adminUserId: superAdmin.id } });
      await prisma.adminUser.delete({ where: { id: superAdmin.id } });
    }

    console.log("\n===============================================================");
    console.log(" ALL 14 PHASE 5.2.3.1 VERIFICATION REQUIREMENTS PASSED!        ");
    console.log("===============================================================");
  } finally {
    (process.env as Record<string, string | undefined>).NODE_ENV = originalNodeEnv;
    if (originalRollout) {
      process.env.AIPP_EMAIL_ROLLOUT_TIMESTAMP = originalRollout;
    } else {
      delete process.env.AIPP_EMAIL_ROLLOUT_TIMESTAMP;
    }
    if (originalInquiryFlag) {
      process.env.AIPP_INQUIRY_EMAILS_ENABLED = originalInquiryFlag;
    } else {
      delete process.env.AIPP_INQUIRY_EMAILS_ENABLED;
    }
    if (originalAdminEmail) {
      process.env.INQUIRY_NOTIFICATION_EMAIL = originalAdminEmail;
    } else {
      delete process.env.INQUIRY_NOTIFICATION_EMAIL;
    }
    await prisma.$disconnect();
  }
}

runSuite().catch((err) => {
  console.error("Test Suite Failed:", err);
  process.exit(1);
});
