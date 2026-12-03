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
  } = await import("../src/lib/email/reconciliation-service");
  const { buildEventIdempotencyKey } = await import("../src/lib/email/enqueue-service");
  const {
    classifySmtpStageError,
    recoverStaleProcessingEmails,
    claimPendingBatch,
  } = await import("../src/lib/email/email-worker");
  const { POST: postReconciliationRoute } = await import("../src/app/api/admin/email/reconciliation/route");
  const { POST: postContactRoute } = await import("../src/app/api/contact/route");
  const { createAdminSession, SESSION_COOKIE_NAME } = await import("../src/lib/auth/session");

  console.log("===============================================================");
  console.log(" AIPP PHASE 5.2.3.2: CRASH CONSISTENCY & ROLLOUT TEST SUITE    ");
  console.log("===============================================================");

  assert(
    !rehearsalConnection.host.includes("ep-bitter-haze"),
    "Safety check: Target database is confirmed isolated Neon rehearsal branch"
  );

  const originalNodeEnv = process.env.NODE_ENV;
  const originalRollout = process.env.AIPP_EMAIL_ROLLOUT_TIMESTAMP;
  const originalInquiryFlag = process.env.AIPP_INQUIRY_EMAILS_ENABLED;
  const originalAdminEmail = process.env.INQUIRY_NOTIFICATION_EMAIL;

  let superAdminUser: { id: string; email: string } | null = null;
  let editorUser: { id: string; email: string } | null = null;
  let inquiryManagerUser: { id: string; email: string } | null = null;

  const testInquiryIds: string[] = [];
  const testOutboxIds: string[] = [];

  try {
    console.log("\n--- TEST 1: CUTOFF TIMESTAMP REPRESENTS ACTIVATION RATHER THAN DEPLOYMENT ---");
    const deploymentTimestamp = new Date("2026-11-13T10:00:00.000Z");
    const activationTimestamp = new Date("2026-11-13T14:00:00.000Z");

    process.env.AIPP_EMAIL_ROLLOUT_TIMESTAMP = activationTimestamp.toISOString();
    const resolvedCutoff = getRolloutCutoffTimestamp();

    assert(resolvedCutoff !== null, "Resolved rollout cutoff is valid Date");
    assert(
      resolvedCutoff?.getTime() === activationTimestamp.getTime(),
      "Rollout cutoff matches activation timestamp exactly"
    );
    assert(
      resolvedCutoff?.getTime() !== deploymentTimestamp.getTime(),
      "Rollout cutoff does not use deployment timestamp"
    );

    console.log("\n--- TEST 2: INQUIRY SUBMITTED BEFORE ACTIVATION IS NEVER RECONCILED ---");
    process.env.AIPP_INQUIRY_EMAILS_ENABLED = "true";
    process.env.INQUIRY_NOTIFICATION_EMAIL = "admin@aipp.org.pk";

    const preActivationRef = `AIPP-PREACT-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const preActivationInquiry = await prisma.contactInquiry.create({
      data: {
        referenceNumber: preActivationRef,
        inquiryType: "Pre-Activation Test",
        fullName: "Pre-Activation Submitter",
        email: "preact@aipp.org.pk",
        subject: "Submitted In Gap Between Deploy and Activation",
        message: "This inquiry must never be reconciled or emailed",
        status: "NEW",
        createdAt: new Date("2026-11-13T12:00:00.000Z"),
      },
    });
    testInquiryIds.push(preActivationInquiry.id);

    const report2 = await reconcileInquiryEmails({
      dryRun: false,
      inquiryId: preActivationInquiry.id,
    });

    assert(report2.historicalInquiriesSkipped >= 1, "Inquiry in deployment gap classified historical");
    assert(report2.acknowledgementsRepaired === 0, "No acknowledgement queued for pre-activation inquiry");
    assert(report2.adminNotificationsRepaired === 0, "No admin notification queued for pre-activation inquiry");

    const outboxPreCount = await prisma.emailOutbox.count({
      where: {
        idempotencyKey: {
          contains: preActivationInquiry.id,
        },
      },
    });
    assert(outboxPreCount === 0, "Zero outbox records created for pre-activation inquiry");

    console.log("\n--- TEST 3: INQUIRY SUBMITTED AFTER ACTIVATION IS ELIGIBLE ---");
    const postActivationRef = `AIPP-POSTACT-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const postActivationInquiry = await prisma.contactInquiry.create({
      data: {
        referenceNumber: postActivationRef,
        inquiryType: "Post-Activation Test",
        fullName: "Post-Activation Submitter",
        email: "postact@aipp.org.pk",
        subject: "Submitted After Activation",
        message: "Eligible for transactional email",
        status: "NEW",
        createdAt: new Date("2026-11-13T15:00:00.000Z"),
        activities: {
          create: {
            action: "TRANSACTIONAL_EMAIL_ELIGIBLE",
            details: "{}",
          },
        },
      },
    });
    testInquiryIds.push(postActivationInquiry.id);

    const report3 = await reconcileInquiryEmails({
      dryRun: false,
      inquiryId: postActivationInquiry.id,
    });

    assert(report3.eligibleInquiries >= 1, "Post-activation inquiry classified eligible");
    assert(report3.acknowledgementsRepaired === 1, "Eligible inquiry acknowledgement queued");
    assert(report3.adminNotificationsRepaired === 1, "Eligible inquiry admin notification queued");

    const outboxPostRecords = await prisma.emailOutbox.findMany({
      where: {
        idempotencyKey: {
          contains: postActivationInquiry.id,
        },
      },
    });
    assert(outboxPostRecords.length === 2, "Both outbox records created for eligible inquiry");
    outboxPostRecords.forEach((r) => testOutboxIds.push(r.id));

    console.log("\n--- TEST 4: FEATURE FLAG DISABLED DOES NOT CREATE EMAIL RECORDS ---");
    process.env.AIPP_INQUIRY_EMAILS_ENABLED = "false";

    const report4 = await reconcileInquiryEmails({
      dryRun: false,
      inquiryId: postActivationInquiry.id,
    });
    assert(report4.reconciliationDisabled === true, "Live reconciliation refused when feature flag is false");

    const contactDisabledReq = new NextRequest("http://localhost:3000/api/contact", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Origin": "http://localhost:3000",
        "Host": "localhost:3000",
      },
      body: JSON.stringify({
        name: "Flag Disabled Visitor",
        email: "flagdisabled@aipp.org.pk",
        subject: "Inquiry with Flag Disabled",
        message: "Should not generate outbox records",
      }),
    });

    const contactRes = await postContactRoute(contactDisabledReq);
    assert(contactRes.status === 200, "Contact submission succeeds when email flag is false");
    const contactJson = await contactRes.json();
    const createdInq = await prisma.contactInquiry.findFirst({
      where: { referenceNumber: contactJson.referenceId },
    });
    assert(createdInq !== null, "Contact inquiry found in database");
    if (createdInq) {
      testInquiryIds.push(createdInq.id);

      const outboxFlagDisabledCount = await prisma.emailOutbox.count({
        where: {
          idempotencyKey: {
            contains: createdInq.id,
          },
        },
      });
      assert(outboxFlagDisabledCount === 0, "Zero outbox records created when feature flag is false");
    }

    process.env.AIPP_INQUIRY_EMAILS_ENABLED = "true";

    console.log("\n--- TEST 5: CONNECTION FAILURE BEFORE SMTP DATA CLASSIFIED CORRECTLY ---");
    const tcpErr = {
      code: "ECONNREFUSED",
      command: "CONN",
      message: "connect ECONNREFUSED 127.0.0.1:587",
    };
    const class5 = classifySmtpStageError(tcpErr);
    assert(class5.classification === "TCP_CONNECTION_FAILURE", "Classified as TCP_CONNECTION_FAILURE");
    assert(class5.stage === "PRE_SUBMISSION", "Stage identified as PRE_SUBMISSION");
    assert(class5.isAmbiguous === false, "TCP connection failure is not ambiguous");
    assert(class5.isRetryable === true, "TCP connection failure is safely retryable");
    assert(class5.isPermanent === false, "TCP connection failure is not permanent");

    console.log("\n--- TEST 6: TLS FAILURE IS CLASSIFIED CORRECTLY ---");
    const tlsErr = {
      code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
      command: "STARTTLS",
      message: "unable to verify the first certificate",
    };
    const class6 = classifySmtpStageError(tlsErr);
    assert(class6.classification === "TLS_HANDSHAKE_FAILURE", "Classified as TLS_HANDSHAKE_FAILURE");
    assert(class6.stage === "PRE_SUBMISSION", "Stage identified as PRE_SUBMISSION");
    assert(class6.isAmbiguous === false, "TLS failure is not ambiguous");

    console.log("\n--- TEST 7: AUTHENTICATION REJECTION IS CLASSIFIED CORRECTLY ---");
    const authErr = {
      code: "EAUTH",
      command: "AUTH",
      responseCode: 535,
      message: "535 5.7.8 Username and Password not accepted",
    };
    const class7 = classifySmtpStageError(authErr);
    assert(class7.classification === "AUTHENTICATION_FAILURE", "Classified as AUTHENTICATION_FAILURE");
    assert(class7.stage === "PRE_SUBMISSION", "Stage identified as PRE_SUBMISSION");
    assert(class7.isAmbiguous === false, "Authentication failure is not ambiguous");
    assert(class7.isPermanent === true, "Authentication failure is permanent");
    assert(class7.isRetryable === false, "Authentication failure is not auto-retryable");

    console.log("\n--- TEST 8: SMTP REJECTION BEFORE DATA IS CLASSIFIED CORRECTLY ---");
    const preDataErr = {
      command: "RCPT",
      responseCode: 550,
      message: "550 5.1.1 User unknown",
    };
    const class8 = classifySmtpStageError(preDataErr);
    assert(class8.classification === "PRE_DATA_REJECTION", "Classified as PRE_DATA_REJECTION");
    assert(class8.stage === "PRE_SUBMISSION", "Stage identified as PRE_SUBMISSION");
    assert(class8.isAmbiguous === false, "Pre-DATA rejection is not ambiguous");
    assert(class8.isPermanent === true, "550 pre-DATA rejection is permanent");

    console.log("\n--- TEST 9: TIMEOUT AFTER DATA SUBMISSION IS AMBIGUOUS ---");
    const timeoutDataErr = {
      command: "DATA",
      code: "ETIMEDOUT",
      message: "Operation timed out waiting for server response after DATA",
    };
    const class9 = classifySmtpStageError(timeoutDataErr);
    assert(class9.classification === "POST_DATA_AMBIGUOUS", "Classified as POST_DATA_AMBIGUOUS");
    assert(class9.stage === "POST_DATA", "Stage identified as POST_DATA");
    assert(class9.isAmbiguous === true, "Timeout after DATA is ambiguous");
    assert(class9.isRetryable === false, "Timeout after DATA suppresses auto-retry");

    console.log("\n--- TEST 10: LOST FINAL SMTP RESPONSE IS AMBIGUOUS ---");
    const lostResponseErr = {
      command: "DATA",
      code: "ECONNRESET",
      message: "read ECONNRESET while awaiting final 250 response",
    };
    const class10 = classifySmtpStageError(lostResponseErr);
    assert(class10.classification === "POST_DATA_AMBIGUOUS", "Classified as POST_DATA_AMBIGUOUS");
    assert(class10.stage === "POST_DATA", "Stage identified as POST_DATA");
    assert(class10.isAmbiguous === true, "Lost response after DATA is ambiguous");
    assert(class10.isRetryable === false, "Lost response suppresses auto-retry");

    console.log("\n--- TEST 11: SMTP ACCEPTED FOLLOWED BY DATABASE UPDATE FAILURE IS AMBIGUOUS ---");
    const postAcceptDbErr = {
      stage: "POST_ACCEPTANCE",
      message: "DB connection terminated while updating status to ACCEPTED_BY_SMTP",
    };
    const class11 = classifySmtpStageError(postAcceptDbErr);
    assert(class11.classification === "POST_ACCEPTANCE_DB_FAILURE", "Classified as POST_ACCEPTANCE_DB_FAILURE");
    assert(class11.stage === "POST_DATA", "Stage identified as POST_DATA");
    assert(class11.isAmbiguous === true, "Post-acceptance DB failure is ambiguous");

    console.log("\n--- TEST 12: HARD WORKER TERMINATION AFTER SMTP SUBMISSION IS SAFELY RECOVERED ---");
    const staleTime = new Date(Date.now() - 10 * 60 * 1000);
    const crashedOutboxKey = `test-crash-${crypto.randomBytes(4).toString("hex")}`;
    const crashedOutbox = await prisma.emailOutbox.create({
      data: {
        recipientEmail: "crashed-worker@aipp.org.pk",
        subject: "Hard Worker Termination Test",
        htmlBody: "<p>Test</p>",
        textBody: "Test",
        category: "INQUIRY_ACKNOWLEDGEMENT",
        status: EmailStatus.PROCESSING,
        lockedAt: staleTime,
        lockedBy: "worker_dead_1",
        claimToken: "claim_dead_token_1",
        lastError: "IN_FLIGHT_TRANSMISSION:worker_dead_1:claim_dead_token_1",
        idempotencyKey: crashedOutboxKey,
      },
    });
    testOutboxIds.push(crashedOutbox.id);

    const recoveredCount12 = await recoverStaleProcessingEmails(5);
    assert(recoveredCount12 >= 1, "Stale crash lease recovered");

    const crashedRecordAfter = await prisma.emailOutbox.findUnique({
      where: { id: crashedOutbox.id },
    });
    assert(
      crashedRecordAfter?.status === EmailStatus.FAILED,
      "Crashed in-flight transmission safely transitioned to FAILED (never PENDING)"
    );
    assert(
      crashedRecordAfter?.lastError?.startsWith("AMBIGUOUS_DELIVERY:") ?? false,
      "Crashed in-flight record has AMBIGUOUS_DELIVERY prefix"
    );
    assert(crashedRecordAfter?.claimToken === null, "Claim token cleared on crash recovery");
    assert(crashedRecordAfter?.nextRetryAt === null, "nextRetryAt is null; auto-retry suppressed");

    console.log("\n--- TEST 13: EXPIRED PROCESSING LEASE CANNOT AUTOMATICALLY RESEND AMBIGUOUS MESSAGE ---");
    const claimedAfterCrash = await claimPendingBatch(10, "test-worker-alive");
    const claimedIdsAfterCrash = claimedAfterCrash.map((r) => r.id);
    assert(
      !claimedIdsAfterCrash.includes(crashedOutbox.id),
      "Worker claim query never claims ambiguous crashed record"
    );

    console.log("\n--- TEST 14: PROVEN PRE-TRANSMISSION FAILURE CAN STILL RECOVER SAFELY ---");
    const preTransOutboxKey = `test-pretrans-${crypto.randomBytes(4).toString("hex")}`;
    const preTransOutbox = await prisma.emailOutbox.create({
      data: {
        recipientEmail: "pretrans-worker@aipp.org.pk",
        subject: "Pre-Transmission Worker Termination Test",
        htmlBody: "<p>Test</p>",
        textBody: "Test",
        category: "INQUIRY_ACKNOWLEDGEMENT",
        status: EmailStatus.PROCESSING,
        lockedAt: staleTime,
        lockedBy: "worker_pretrans_1",
        claimToken: "claim_pretrans_token_1",
        lastError: null,
        idempotencyKey: preTransOutboxKey,
      },
    });
    testOutboxIds.push(preTransOutbox.id);

    await recoverStaleProcessingEmails(5);

    const preTransRecordAfter = await prisma.emailOutbox.findUnique({
      where: { id: preTransOutbox.id },
    });
    assert(
      preTransRecordAfter?.status === EmailStatus.PENDING,
      "Proven pre-transmission record safely recovered to PENDING"
    );
    assert(preTransRecordAfter?.claimToken === null, "Claim token cleared for pre-transmission recovery");

    const claimedPreTrans = await claimPendingBatch(10, "test-worker-claimer");
    const claimedPreTransIds = claimedPreTrans.map((r) => r.id);
    assert(
      claimedPreTransIds.includes(preTransOutbox.id),
      "Proven pre-transmission record can be safely re-claimed by worker"
    );

    console.log("\n--- TEST 15: STALE WORKER CLAIMTOKEN CANNOT OVERWRITE NEWER STATE ---");
    const staleZombieKey = `test-zombie-${crypto.randomBytes(4).toString("hex")}`;
    const zombieOutbox = await prisma.emailOutbox.create({
      data: {
        recipientEmail: "zombie-worker@aipp.org.pk",
        subject: "Zombie Worker Fencing Test",
        htmlBody: "<p>Test</p>",
        textBody: "Test",
        category: "INQUIRY_ACKNOWLEDGEMENT",
        status: EmailStatus.PROCESSING,
        lockedAt: staleTime,
        lockedBy: "worker_zombie_1",
        claimToken: "claim_zombie_token_1",
        lastError: null,
        idempotencyKey: staleZombieKey,
      },
    });
    testOutboxIds.push(zombieOutbox.id);

    await recoverStaleProcessingEmails(5);

    const zombieAttempt = await prisma.emailOutbox.updateMany({
      where: {
        id: zombieOutbox.id,
        claimToken: "claim_zombie_token_1",
        status: EmailStatus.PROCESSING,
      },
      data: {
        status: EmailStatus.ACCEPTED_BY_SMTP,
      },
    });
    assert(zombieAttempt.count === 0, "Zombie worker update rejected (0 records modified)");

    const zombieRecordState = await prisma.emailOutbox.findUnique({
      where: { id: zombieOutbox.id },
    });
    assert(
      zombieRecordState?.status === EmailStatus.PENDING,
      "Record state preserved against stale worker overwrite"
    );

    console.log("\n--- TEST 16: SUPER_ADMIN MANUAL RETRY IS AUTHORIZED AND AUDITED ---");
    superAdminUser = await prisma.adminUser.create({
      data: {
        email: `superadmin-5232-${crypto.randomBytes(3).toString("hex")}@aipp.org.pk`,
        name: "Test Super Admin 5232",
        passwordHash: "dummy-hash",
        role: AdminRole.SUPER_ADMIN,
        status: AdminStatus.ACTIVE,
      },
    });

    const ambiguousInquiryRef = `AIPP-AMBAUDIT-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const ambiguousAuditInquiry = await prisma.contactInquiry.create({
      data: {
        referenceNumber: ambiguousInquiryRef,
        inquiryType: "Ambiguous Audit Test",
        fullName: "Audit Submitter",
        email: "audit-submitter@aipp.org.pk",
        subject: "Audit Test Inquiry",
        message: "Testing audit trail generation on ambiguous retry",
        status: "NEW",
        createdAt: new Date("2026-11-13T16:00:00.000Z"),
        activities: {
          create: {
            action: "TRANSACTIONAL_EMAIL_ELIGIBLE",
            details: "{}",
          },
        },
      },
    });
    testInquiryIds.push(ambiguousAuditInquiry.id);

    const ambAckKey = buildEventIdempotencyKey("inquiry-acknowledgement", ambiguousAuditInquiry.id);
    const ambAdminKey = buildEventIdempotencyKey("inquiry-admin-notification", ambiguousAuditInquiry.id);

    const ambAckRecord = await prisma.emailOutbox.create({
      data: {
        recipientEmail: ambiguousAuditInquiry.email,
        subject: "Inquiry Acknowledgement",
        htmlBody: "<p>Ack</p>",
        textBody: "Ack",
        category: "INQUIRY_ACKNOWLEDGEMENT",
        status: EmailStatus.FAILED,
        attemptCount: 1,
        lastError: "AMBIGUOUS_DELIVERY: Connection dropped after DATA",
        idempotencyKey: ambAckKey,
        nextRetryAt: null,
      },
    });
    testOutboxIds.push(ambAckRecord.id);

    const ambAdminRecord = await prisma.emailOutbox.create({
      data: {
        recipientEmail: "admin@aipp.org.pk",
        subject: "Admin Notification",
        htmlBody: "<p>Admin</p>",
        textBody: "Admin",
        category: "INQUIRY_ADMIN_NOTIFICATION",
        status: EmailStatus.ACCEPTED_BY_SMTP,
        idempotencyKey: ambAdminKey,
      },
    });
    testOutboxIds.push(ambAdminRecord.id);

    const { rawToken: superAdminToken } = await createAdminSession(superAdminUser.id);

    const retrySuperAdminReq = new NextRequest("http://localhost:3000/api/admin/email/reconciliation", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Origin": "http://localhost:3000",
        "Host": "localhost:3000",
        "Cookie": `${SESSION_COOKIE_NAME}=${superAdminToken}`,
      },
      body: JSON.stringify({
        dryRun: false,
        retryFailed: true,
        allowAmbiguousRetry: true,
        inquiryId: ambiguousAuditInquiry.id,
      }),
    });

    const superAdminRes = await postReconciliationRoute(retrySuperAdminReq);
    assert(superAdminRes.status === 200, "Super admin retry authorization succeeds (HTTP 200)");

    const ambAckRecordAfter = await prisma.emailOutbox.findUnique({
      where: { id: ambAckRecord.id },
    });
    assert(
      ambAckRecordAfter?.status === EmailStatus.PENDING,
      "Ambiguous record transitioned to PENDING on authorized retry"
    );
    assert(ambAckRecordAfter?.attemptCount === 0, "Attempt count reset to 0 for rescheduled attempt");
    assert(
      ambAckRecordAfter?.lastError?.includes("previousAttempts=1") ?? false,
      "Previous attempt count preserved in lastError history"
    );
    assert(
      ambAckRecordAfter?.lastError?.includes(superAdminUser.email) ?? false,
      "Authorizing admin recorded in lastError history"
    );

    const activityRecords = await prisma.inquiryActivity.findMany({
      where: {
        inquiryId: ambiguousAuditInquiry.id,
        action: "AMBIGUOUS_EMAIL_RETRY_AUTHORIZED",
      },
    });
    assert(activityRecords.length >= 1, "InquiryActivity audit record created for ambiguous retry");
    assert(
      activityRecords[0].adminUserId === superAdminUser.id,
      "InquiryActivity correctly attributes authorization to Super Admin ID"
    );

    console.log("\n--- TEST 17: EDITOR AND INQUIRY MANAGER CANNOT AUTHORIZE RETRIES ---");
    editorUser = await prisma.adminUser.create({
      data: {
        email: `editor-5232-${crypto.randomBytes(3).toString("hex")}@aipp.org.pk`,
        name: "Test Editor 5232",
        passwordHash: "dummy-hash",
        role: AdminRole.EDITOR,
        status: AdminStatus.ACTIVE,
      },
    });

    inquiryManagerUser = await prisma.adminUser.create({
      data: {
        email: `inqmgr-5232-${crypto.randomBytes(3).toString("hex")}@aipp.org.pk`,
        name: "Test Inquiry Manager 5232",
        passwordHash: "dummy-hash",
        role: AdminRole.INQUIRY_MANAGER,
        status: AdminStatus.ACTIVE,
      },
    });

    const { rawToken: editorToken } = await createAdminSession(editorUser.id);
    const { rawToken: inqMgrToken } = await createAdminSession(inquiryManagerUser.id);

    const editorReq = new NextRequest("http://localhost:3000/api/admin/email/reconciliation", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Origin": "http://localhost:3000",
        "Host": "localhost:3000",
        "Cookie": `${SESSION_COOKIE_NAME}=${editorToken}`,
      },
      body: JSON.stringify({
        dryRun: false,
        retryFailed: true,
        allowAmbiguousRetry: true,
      }),
    });
    const editorRes = await postReconciliationRoute(editorReq);
    assert(editorRes.status === 403, "Editor retry request rejected with HTTP 403 Forbidden");

    const inqMgrReq = new NextRequest("http://localhost:3000/api/admin/email/reconciliation", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Origin": "http://localhost:3000",
        "Host": "localhost:3000",
        "Cookie": `${SESSION_COOKIE_NAME}=${inqMgrToken}`,
      },
      body: JSON.stringify({
        dryRun: false,
        retryFailed: true,
        allowAmbiguousRetry: true,
      }),
    });
    const inqMgrRes = await postReconciliationRoute(inqMgrReq);
    assert(inqMgrRes.status === 403, "Inquiry Manager retry request rejected with HTTP 403 Forbidden");

    console.log("\n--- TEST 18: ACCEPTED RECORDS ARE NEVER CHANGED BY RECOVERY ---");
    const acceptedInquiryRef = `AIPP-ACC-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const acceptedInquiry = await prisma.contactInquiry.create({
      data: {
        referenceNumber: acceptedInquiryRef,
        inquiryType: "Accepted Invariance Test",
        fullName: "Accepted Submitter",
        email: "accepted-invariance@aipp.org.pk",
        subject: "Accepted Message Test",
        message: "Testing status invariance",
        status: "NEW",
        createdAt: new Date("2026-11-13T17:00:00.000Z"),
      },
    });
    testInquiryIds.push(acceptedInquiry.id);

    const accAckKey = buildEventIdempotencyKey("inquiry-acknowledgement", acceptedInquiry.id);
    const accRecord = await prisma.emailOutbox.create({
      data: {
        recipientEmail: acceptedInquiry.email,
        subject: "Accepted Acknowledgement",
        htmlBody: "<p>Accepted</p>",
        textBody: "Accepted",
        category: "INQUIRY_ACKNOWLEDGEMENT",
        status: EmailStatus.ACCEPTED_BY_SMTP,
        idempotencyKey: accAckKey,
      },
    });
    testOutboxIds.push(accRecord.id);

    await recoverStaleProcessingEmails(5);
    await reconcileInquiryEmails({
      dryRun: false,
      retryFailed: true,
      allowAmbiguousRetry: true,
      inquiryId: acceptedInquiry.id,
    });

    const accRecordAfter = await prisma.emailOutbox.findUnique({
      where: { id: accRecord.id },
    });
    assert(
      accRecordAfter?.status === EmailStatus.ACCEPTED_BY_SMTP,
      "ACCEPTED_BY_SMTP record remained invariant across recovery and reconciliation"
    );

    console.log("\n--- TEST 19: RECONCILIATION REMAINS IDEMPOTENT ---");
    await reconcileInquiryEmails({
      dryRun: false,
      inquiryId: postActivationInquiry.id,
    });
    const report19b = await reconcileInquiryEmails({
      dryRun: false,
      inquiryId: postActivationInquiry.id,
    });

    assert(report19b.acknowledgementsRepaired === 0, "Second reconciliation run enqueues 0 acknowledgements");
    assert(report19b.adminNotificationsRepaired === 0, "Second reconciliation run enqueues 0 admin notifications");

    const duplicateCheck = await prisma.emailOutbox.count({
      where: {
        idempotencyKey: {
          contains: postActivationInquiry.id,
        },
      },
    });
    assert(duplicateCheck === 2, "Outbox count for eligible inquiry remains exactly 2 (strictly idempotent)");

    console.log("\n--- CLEANUP OF TEST FIXTURES FROM TEST DATABASE ---");
    if (testOutboxIds.length > 0) {
      await prisma.emailOutbox.deleteMany({
        where: { id: { in: testOutboxIds } },
      });
    }
    if (testInquiryIds.length > 0) {
      await prisma.inquiryActivity.deleteMany({
        where: { inquiryId: { in: testInquiryIds } },
      });
      await prisma.contactInquiry.deleteMany({
        where: { id: { in: testInquiryIds } },
      });
    }

    const testAdminIds = [
      superAdminUser?.id,
      editorUser?.id,
      inquiryManagerUser?.id,
    ].filter((id): id is string => Boolean(id));

    if (testAdminIds.length > 0) {
      await prisma.adminSession.deleteMany({
        where: { adminUserId: { in: testAdminIds } },
      });
      await prisma.adminUser.deleteMany({
        where: { id: { in: testAdminIds } },
      });
    }

    console.log("\n===============================================================");
    console.log(" ALL 19 PHASE 5.2.3.2 VERIFICATION REQUIREMENTS PASSED!        ");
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
  console.error("Phase 5.2.3.2 Test Suite Failed:", err);
  process.exit(1);
});
