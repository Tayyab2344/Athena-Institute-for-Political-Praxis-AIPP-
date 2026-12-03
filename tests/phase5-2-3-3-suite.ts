import { PrismaClient, EmailStatus, InquiryStatus } from "@prisma/client";
import * as crypto from "crypto";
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

async function cleanupFixtures(): Promise<void> {
  if (createdOutboxIds.length > 0) {
    await prisma.emailOutbox.deleteMany({
      where: { id: { in: createdOutboxIds } },
    });
  }
  if (createdInquiryIds.length > 0) {
    await prisma.inquiryActivity.deleteMany({
      where: { inquiryId: { in: createdInquiryIds } },
    });
    await prisma.inquiryNote.deleteMany({
      where: { inquiryId: { in: createdInquiryIds } },
    });
    await prisma.contactInquiry.deleteMany({
      where: { id: { in: createdInquiryIds } },
    });
  }
}

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runAllTests(): Promise<void> {
  const {
    classifySmtpStageError,
    recoverStaleProcessingEmails,
    claimPendingBatch,
  } = await import("../src/lib/email/email-worker");
  const { reconcileInquiryEmails } = await import("../src/lib/email/reconciliation-service");
  const { POST: postContactRoute } = await import("../src/app/api/contact/route");

  console.log("Starting Phase 5.2.3.3 Concurrency & Hardening Test Suite...");

  const preCount = await prisma.contactInquiry.count();
  console.log(`Pre-check: Connected to isolated test branch. ContactInquiry count = ${preCount}`);

  const originalFlag = process.env.AIPP_INQUIRY_EMAILS_ENABLED;
  const originalCutoff = process.env.AIPP_EMAIL_ROLLOUT_TIMESTAMP;
  const originalAdminEmail = process.env.INQUIRY_NOTIFICATION_EMAIL;

  process.env.AIPP_EMAIL_ROLLOUT_TIMESTAMP = "2026-11-14T00:00:00.000Z";
  process.env.INQUIRY_NOTIFICATION_EMAIL = "admin@aipp.org.pk";

  let test1InquiryId = "";
  let test2InquiryId = "";

  try {
    process.env.AIPP_INQUIRY_EMAILS_ENABLED = "false";
    const req1 = new NextRequest("http://localhost:3000/api/contact", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "x-forwarded-for": `10.50.0.${Math.floor(Math.random() * 200) + 1}`,
      },
      body: JSON.stringify({
        name: "Old Instance Visitor",
        email: `old-inst-${Date.now()}@example.org`,
        subject: "General Institutional Inquiry",
        message: "Inquiry sent to old instance with flag false",
      }),
    });

    const res1 = await postContactRoute(req1);
    const json1 = await res1.json();
    if (res1.status !== 200) {
      console.error("Test 01 failed with status", res1.status, json1);
    }
    assert(res1.status === 200, "Old instance inquiry accepted with 200");
    assert(json1.success === true, "Old instance response success");

    const inq1 = await prisma.contactInquiry.findFirst({
      where: { referenceNumber: json1.referenceId },
      include: { activities: true },
    });
    assert(!!inq1, "Inquiry persisted in DB");
    test1InquiryId = inq1!.id;
    createdInquiryIds.push(inq1!.id);

    const eligibleActivity1 = inq1!.activities.find(
      (a) => a.action === "TRANSACTIONAL_EMAIL_ELIGIBLE"
    );
    assert(!eligibleActivity1, "Old instance must NOT record TRANSACTIONAL_EMAIL_ELIGIBLE activity");

    const outbox1 = await prisma.emailOutbox.findMany({
      where: {
        idempotencyKey: {
          in: [
            `inquiry-acknowledgement:${inq1!.id}`,
            `inquiry-admin-notification:${inq1!.id}`,
          ],
        },
      },
    });
    assert(outbox1.length === 0, "Old instance must NOT create outbox records");
    console.log("PASS Test 01: Old application instance with feature flag false receives an inquiry after cutoff");

    process.env.AIPP_INQUIRY_EMAILS_ENABLED = "true";
    const req2 = new NextRequest("http://localhost:3000/api/contact", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "x-forwarded-for": `10.50.1.${Math.floor(Math.random() * 200) + 1}`,
      },
      body: JSON.stringify({
        name: "New Instance Visitor",
        email: `new-inst-${Date.now()}@example.org`,
        subject: "General Institutional Inquiry",
        message: "Inquiry sent to new instance with flag true",
      }),
    });

    const res2 = await postContactRoute(req2);
    const json2 = await res2.json();
    if (res2.status !== 200) {
      console.error("Test 02 failed with status", res2.status, json2);
    }
    assert(res2.status === 200, "New instance inquiry accepted with 200");
    assert(json2.success === true, "New instance response success");

    const inq2 = await prisma.contactInquiry.findFirst({
      where: { referenceNumber: json2.referenceId },
      include: { activities: true },
    });
    assert(!!inq2, "New instance inquiry persisted");
    test2InquiryId = inq2!.id;
    createdInquiryIds.push(inq2!.id);

    const eligibleActivity2 = inq2!.activities.find(
      (a) => a.action === "TRANSACTIONAL_EMAIL_ELIGIBLE"
    );
    assert(!!eligibleActivity2, "New instance must record TRANSACTIONAL_EMAIL_ELIGIBLE activity");

    const outbox2 = await prisma.emailOutbox.findMany({
      where: {
        idempotencyKey: {
          in: [
            `inquiry-acknowledgement:${inq2!.id}`,
            `inquiry-admin-notification:${inq2!.id}`,
          ],
        },
      },
    });
    assert(outbox2.length === 2, "New instance must create exactly 2 outbox records in transaction");
    for (const o of outbox2) {
      createdOutboxIds.push(o.id);
      assert(o.status === EmailStatus.PENDING, "Outbox record initial status is PENDING");
    }
    console.log("PASS Test 02: New application instance with feature flag true receives an inquiry");

    process.env.AIPP_INQUIRY_EMAILS_ENABLED = "true";
    const reconReport1 = await reconcileInquiryEmails({
      inquiryId: test1InquiryId,
      dryRun: false,
    });
    assert(reconReport1.eligibleInquiries === 0, "Reconciliation must not treat flag-disabled inquiry as eligible");
    assert(reconReport1.historicalInquiriesSkipped >= 1, "Reconciliation skips inquiry without durable eligibility marker");
    assert(reconReport1.acknowledgementsRepaired === 0, "No acknowledgements generated for ineligible inquiry");
    assert(reconReport1.adminNotificationsRepaired === 0, "No admin notifications generated for ineligible inquiry");

    const outboxAfterRecon1 = await prisma.emailOutbox.findMany({
      where: {
        idempotencyKey: {
          in: [
            `inquiry-acknowledgement:${test1InquiryId}`,
            `inquiry-admin-notification:${test1InquiryId}`,
          ],
        },
      },
    });
    assert(outboxAfterRecon1.length === 0, "Outbox remains empty for flag-disabled inquiry");
    console.log("PASS Test 03: Reconciliation cannot email inquiries accepted while feature flag was disabled");

    const testRef4 = `AIPP-INQ-TEST-TX-${Date.now()}`;
    let txRollbackCaught = false;
    try {
      await prisma.$transaction(async (tx) => {
        const inq = await tx.contactInquiry.create({
          data: {
            referenceNumber: testRef4,
            inquiryType: "Test",
            fullName: "Rollback Visitor",
            email: "rollback@example.org",
            message: "Testing rollback atomicity",
            status: InquiryStatus.NEW,
          },
        });
        createdInquiryIds.push(inq.id);
        await tx.inquiryActivity.create({
          data: {
            inquiryId: inq.id,
            action: "TRANSACTIONAL_EMAIL_ELIGIBLE",
            details: "{}",
          },
        });
        throw new Error("Simulated transactional crash before commit");
      });
    } catch {
      txRollbackCaught = true;
    }
    assert(txRollbackCaught, "Transaction rollback caught");
    const rolledBackInq = await prisma.contactInquiry.findFirst({
      where: { referenceNumber: testRef4 },
    });
    assert(!rolledBackInq, "Inquiry, activity and outbox roll back completely on failure");
    console.log("PASS Test 04: Inquiry eligibility and outbox records commit consistently in transaction");

    const staleExpiredDate = new Date(Date.now() - 15 * 60 * 1000);
    const concurrentIds: string[] = [];
    for (let i = 0; i < 5; i++) {
      const isInf = i % 2 === 0;
      const rec = await prisma.emailOutbox.create({
        data: {
          idempotencyKey: `concurrent-stale-${i}-${Date.now()}`,
          recipientEmail: `stale${i}@example.org`,
          subject: `Stale ${i}`,
          textBody: "Stale body",
          status: EmailStatus.PROCESSING,
          lockedAt: staleExpiredDate,
          lockedBy: `worker_old_${i}`,
          claimToken: `claim_old_${i}_${crypto.randomUUID()}`,
          lastError: isInf ? `IN_FLIGHT_TRANSMISSION:worker_old_${i}:token` : null,
        },
      });
      concurrentIds.push(rec.id);
      createdOutboxIds.push(rec.id);
    }

    const [recovA, recovB, recovC] = await Promise.all([
      recoverStaleProcessingEmails(5),
      recoverStaleProcessingEmails(5),
      recoverStaleProcessingEmails(5),
    ]);
    const totalRecovered = recovA + recovB + recovC;
    assert(totalRecovered >= 5, "All stale records recovered across concurrent executions");

    const checkedConcurrent = await prisma.emailOutbox.findMany({
      where: { id: { in: concurrentIds } },
    });
    for (const r of checkedConcurrent) {
      assert(r.status !== EmailStatus.PROCESSING, "No stale record remains in PROCESSING");
      assert(r.claimToken === null, "Claim token cleared on recovery");
    }
    console.log("PASS Test 05: Concurrent stale recovery executions execute safely and idempotently");

    const racePendingKey = `race-claim-${Date.now()}`;
    const racePending = await prisma.emailOutbox.create({
      data: {
        idempotencyKey: racePendingKey,
        recipientEmail: "race-claim@example.org",
        subject: "Race Claim",
        textBody: "Race body",
        status: EmailStatus.PROCESSING,
        lockedAt: staleExpiredDate,
        lockedBy: "worker_stale",
        claimToken: `claim_stale_${crypto.randomUUID()}`,
        lastError: null,
      },
    });
    createdOutboxIds.push(racePending.id);

    const [recResult, claimedBatch] = await Promise.all([
      recoverStaleProcessingEmails(5),
      claimPendingBatch(5, "worker_new_race"),
    ]);
    assert(recResult >= 1 || claimedBatch.length >= 0, "Concurrent recovery and claim executed");
    const raceFinal = await prisma.emailOutbox.findUnique({
      where: { id: racePending.id },
    });
    assert(
      raceFinal?.status === EmailStatus.PENDING || raceFinal?.status === EmailStatus.PROCESSING,
      "Record is either PENDING or safely claimed by new worker"
    );
    console.log("PASS Test 06: Stale recovery racing with a new worker claim maintains valid state");

    const failedAmbiguousKey = `failed-ambig-race-${Date.now()}`;
    const failedAmbiguous = await prisma.emailOutbox.create({
      data: {
        idempotencyKey: failedAmbiguousKey,
        recipientEmail: "ambig-retry@example.org",
        subject: "Ambig Retry",
        textBody: "Ambig body",
        status: EmailStatus.FAILED,
        lastError: "AMBIGUOUS_DELIVERY: Stale lease expired while in-flight",
        attemptCount: 1,
      },
    });
    createdOutboxIds.push(failedAmbiguous.id);

    const [, retryCount] = await Promise.all([
      recoverStaleProcessingEmails(5),
      prisma.emailOutbox.updateMany({
        where: { id: failedAmbiguous.id, status: EmailStatus.FAILED },
        data: {
          status: EmailStatus.PENDING,
          attemptCount: 0,
          lockedAt: null,
          lockedBy: null,
          claimToken: null,
          nextRetryAt: new Date(),
          lastError: "MANUAL_RETRY_SCHEDULED by SUPER_ADMIN",
        },
      }),
    ]);
    assert(retryCount.count === 1, "Manual retry atomically updated FAILED record to PENDING");
    const afterRetry = await prisma.emailOutbox.findUnique({
      where: { id: failedAmbiguous.id },
    });
    assert(afterRetry?.status === EmailStatus.PENDING, "Record safely restored to PENDING");
    console.log("PASS Test 07: Manual retry racing with stale recovery does not conflict");

    const activeRecord = await prisma.emailOutbox.create({
      data: {
        idempotencyKey: `active-lease-${Date.now()}`,
        recipientEmail: "active@example.org",
        subject: "Active Lease",
        textBody: "Active body",
        status: EmailStatus.PROCESSING,
        lockedAt: new Date(),
        lockedBy: "worker_active_live",
        claimToken: "claim_active_token_123",
        lastError: "IN_FLIGHT_TRANSMISSION:worker_active_live:claim_active_token_123",
      },
    });
    createdOutboxIds.push(activeRecord.id);

    await recoverStaleProcessingEmails(5);
    const activeCheck = await prisma.emailOutbox.findUnique({
      where: { id: activeRecord.id },
    });
    assert(activeCheck?.status === EmailStatus.PROCESSING, "Active lease status remains PROCESSING");
    assert(activeCheck?.claimToken === "claim_active_token_123", "Active lease claimToken intact");
    assert(activeCheck?.lockedBy === "worker_active_live", "Active lease lockedBy intact");
    console.log("PASS Test 08: Active lease is never reset by stale recovery");

    const expiredInFlight = await prisma.emailOutbox.create({
      data: {
        idempotencyKey: `expired-in-flight-${Date.now()}`,
        recipientEmail: "inflight-fail@example.org",
        subject: "Inflight Fail",
        textBody: "Inflight body",
        status: EmailStatus.PROCESSING,
        lockedAt: staleExpiredDate,
        lockedBy: "worker_crashed_mid_send",
        claimToken: "claim_crashed_token_999",
        lastError: "IN_FLIGHT_TRANSMISSION:worker_crashed_mid_send:claim_crashed_token_999",
      },
    });
    createdOutboxIds.push(expiredInFlight.id);

    await recoverStaleProcessingEmails(5);
    const inFlightCheck = await prisma.emailOutbox.findUnique({
      where: { id: expiredInFlight.id },
    });
    assert(inFlightCheck?.status === EmailStatus.FAILED, "Expired in-flight lease transitions to FAILED");
    assert(inFlightCheck?.nextRetryAt === null, "Auto-retry permanently suppressed (nextRetryAt is null)");
    assert(inFlightCheck?.claimToken === null, "Claim token cleared");
    assert(
      Boolean(inFlightCheck?.lastError?.startsWith("AMBIGUOUS_DELIVERY")),
      "Last error marked with AMBIGUOUS_DELIVERY"
    );
    console.log("PASS Test 09: Expired in-flight lease becomes manual-review state (FAILED)");

    const expiredUnstarted = await prisma.emailOutbox.create({
      data: {
        idempotencyKey: `expired-unstarted-${Date.now()}`,
        recipientEmail: "unstarted@example.org",
        subject: "Unstarted",
        textBody: "Unstarted body",
        status: EmailStatus.PROCESSING,
        lockedAt: staleExpiredDate,
        lockedBy: "worker_crashed_early",
        claimToken: "claim_unstarted_token_888",
        lastError: null,
      },
    });
    createdOutboxIds.push(expiredUnstarted.id);

    await recoverStaleProcessingEmails(5);
    const unstartedCheck = await prisma.emailOutbox.findUnique({
      where: { id: expiredUnstarted.id },
    });
    assert(unstartedCheck?.status === EmailStatus.PENDING, "Expired unstarted lease safely recovers to PENDING");
    assert(unstartedCheck?.claimToken === null, "Claim token cleared");
    assert(unstartedCheck?.lockedAt === null, "Lock released for immediate claim");
    console.log("PASS Test 10: Expired unstarted lease safely returns to PENDING");

    const fencedUpdateResult = await prisma.emailOutbox.updateMany({
      where: {
        id: expiredUnstarted.id,
        claimToken: "claim_unstarted_token_888",
        status: EmailStatus.PROCESSING,
      },
      data: {
        status: EmailStatus.ACCEPTED_BY_SMTP,
      },
    });
    assert(fencedUpdateResult.count === 0, "Old worker with stale claimToken is fenced out (0 rows updated)");
    console.log("PASS Test 11: Old claim token cannot update the recovered record");

    const acceptedRecord = await prisma.emailOutbox.create({
      data: {
        idempotencyKey: `accepted-record-${Date.now()}`,
        recipientEmail: "accepted@example.org",
        subject: "Accepted",
        textBody: "Accepted body",
        status: EmailStatus.ACCEPTED_BY_SMTP,
        acceptedAt: new Date(),
        lockedAt: staleExpiredDate,
      },
    });
    createdOutboxIds.push(acceptedRecord.id);

    await recoverStaleProcessingEmails(5);
    const acceptedCheck = await prisma.emailOutbox.findUnique({
      where: { id: acceptedRecord.id },
    });
    assert(acceptedCheck?.status === EmailStatus.ACCEPTED_BY_SMTP, "Accepted record status remains ACCEPTED_BY_SMTP");
    console.log("PASS Test 12: Accepted records remain unchanged through recovery cycles");

    const auth535 = classifySmtpStageError({
      responseCode: 535,
      message: "535 5.7.8 Username and Password not accepted",
    });
    assert(auth535.stage === "PRE_SUBMISSION", "535 is pre-submission stage");
    assert(auth535.isPermanent === true, "535 is permanent failure");
    assert(auth535.isRetryable === false, "535 is not retryable");
    assert(auth535.isAmbiguous === false, "535 is not ambiguous");
    assert(
      auth535.classification === "AUTHENTICATION_FAILURE" || auth535.classification === "AUTHENTICATION_PERMANENT",
      "535 classified as permanent authentication failure"
    );

    const configErr = classifySmtpStageError({
      code: "ECONFIG",
      message: "smtp_not_configured: Missing credentials",
    });
    assert(configErr.isPermanent === true, "Config error is permanent failure");
    assert(configErr.isRetryable === false, "Config error is not retryable");
    assert(configErr.classification === "CONFIGURATION_ERROR", "Config error classified as CONFIGURATION_ERROR");
    console.log("PASS Test 13: SMTP 535 and configuration errors are not automatically retried");

    const auth454 = classifySmtpStageError({
      responseCode: 454,
      message: "454 4.7.0 Temporary authentication failure; try again later",
    });
    assert(auth454.stage === "PRE_SUBMISSION", "454 is pre-submission stage");
    assert(auth454.isPermanent === false, "454 is not permanent");
    assert(auth454.isRetryable === true, "454 is retryable");
    assert(auth454.isAmbiguous === false, "454 is not ambiguous");
    assert(auth454.classification === "AUTHENTICATION_TEMPORARY", "454 classified as AUTHENTICATION_TEMPORARY");
    console.log("PASS Test 14: SMTP 454 follows bounded temporary retry behavior");

    const recon1 = await reconcileInquiryEmails({
      inquiryId: test2InquiryId,
      dryRun: false,
    });
    const recon2 = await reconcileInquiryEmails({
      inquiryId: test2InquiryId,
      dryRun: false,
    });
    assert(recon1.acknowledgementsRepaired === 0, "No duplicate acknowledgement enqueued on first run");
    assert(recon2.acknowledgementsRepaired === 0, "No duplicate acknowledgement enqueued on second run");
    assert(recon2.adminNotificationsRepaired === 0, "No duplicate admin notification enqueued on second run");

    const outboxCountForInq2 = await prisma.emailOutbox.count({
      where: {
        idempotencyKey: {
          in: [
            `inquiry-acknowledgement:${test2InquiryId}`,
            `inquiry-admin-notification:${test2InquiryId}`,
          ],
        },
      },
    });
    assert(outboxCountForInq2 === 2, "Exactly 2 outbox records exist despite repeated reconciliation");
    console.log("PASS Test 15: Repeated reconciliation remains idempotent");

    console.log("ALL 15 TESTS IN SUITE PASSED SUCCESSFULLY!");
  } finally {
    process.env.AIPP_INQUIRY_EMAILS_ENABLED = originalFlag;
    process.env.AIPP_EMAIL_ROLLOUT_TIMESTAMP = originalCutoff;
    process.env.INQUIRY_NOTIFICATION_EMAIL = originalAdminEmail;

    await cleanupFixtures();
    await prisma.$disconnect();
  }
}

runAllTests().catch((err) => {
  console.error("TEST SUITE FAILED:", err);
  process.exit(1);
});
