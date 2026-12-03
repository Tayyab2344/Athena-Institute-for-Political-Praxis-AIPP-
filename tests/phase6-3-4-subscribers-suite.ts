import { SubscriberStatus, SubscriptionTokenType, AdminRole, AdminStatus, EmailStatus } from "@prisma/client";
import type { Transporter } from "nodemailer";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

let sessionCookieName = "aipp_admin_session";

interface TestResult {
  scenario: number;
  name: string;
  passed: boolean;
  details: Record<string, unknown>;
}

const results: TestResult[] = [];

function createRequest(
  url: string,
  method: "GET" | "POST",
  body?: unknown,
  options: {
    origin?: string;
    ip?: string;
    sessionToken?: string;
    contentType?: string;
  } = {}
): Request {
  const origin = options.origin ?? "http://localhost:3000";
  const ip = options.ip ?? "10.50.1.1";
  const headers: Record<string, string> = {
    Host: "localhost:3000",
    Origin: origin,
    "x-forwarded-for": ip,
    "user-agent": "AIPP-Phase-6-3-4-Automated-Harness",
    referer: "http://localhost:3000/",
  };

  if (options.contentType) {
    headers["Content-Type"] = options.contentType;
  } else if (body !== undefined && typeof body !== "string") {
    headers["Content-Type"] = "application/json";
  }

  if (options.sessionToken) {
    headers["Cookie"] = `${sessionCookieName}=${options.sessionToken}`;
  }

  return new Request(url, {
    method,
    headers,
    body:
      body !== undefined
        ? typeof body === "string"
          ? body
          : JSON.stringify(body)
        : undefined,
  });
}

async function runPhase634Tests() {
  establishRehearsalDatabaseEnv();
  const [
    { POST: verifyPostHandler },
    { GET: unsubscribeGetHandler, POST: unsubscribePostHandler },
    { GET: adminSubscribersGetHandler },
    { GET: adminSubscriberDetailGetHandler },
    { POST: adminSuppressHandler },
    { POST: adminResendHandler },
    { prisma },
    sessionMod,
    tokensMod,
    { createUnsubscribeToken },
    enqueueMod,
    { processEmailOutboxBatch },
  ] = await Promise.all([
    import("../src/app/api/newsletter/verify/route"),
    import("../src/app/api/newsletter/unsubscribe/route"),
    import("../src/app/api/admin/subscribers/route"),
    import("../src/app/api/admin/subscribers/[id]/route"),
    import("../src/app/api/admin/subscribers/[id]/suppress/route"),
    import("../src/app/api/admin/subscribers/[id]/resend/route"),
    import("../src/lib/prisma"),
    import("../src/lib/auth/session"),
    import("../src/lib/newsletter/tokens"),
    import("../src/lib/newsletter/unsubscribe-service"),
    import("../src/lib/email/enqueue-service"),
    import("../src/lib/email/email-worker"),
  ]);
  const { createAdminSession, SESSION_COOKIE_NAME } = sessionMod;
  sessionCookieName = SESSION_COOKIE_NAME;
  const { generateVerificationToken, hashVerificationToken } = tokensMod;
  const { enqueueEmail, buildEventIdempotencyKey } = enqueueMod;

  try {
    await prisma.subscriberActivity.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@unsub-test.org" } } },
  });
  await prisma.newsletterConsent.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@unsub-test.org" } } },
  });
  await prisma.newsletterSubscriptionToken.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@unsub-test.org" } } },
  });
  await prisma.newsletterSubscriber.deleteMany({
    where: { normalizedEmail: { endsWith: "@unsub-test.org" } },
  });
  await prisma.emailOutbox.deleteMany({
    where: { recipientEmail: { endsWith: "@unsub-test.org" } },
  });
  await prisma.rateLimitRecord.deleteMany({
    where: { keyHash: { not: "" } },
  });

  let superAdmin = await prisma.adminUser.findFirst({
    where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE },
  });
  if (!superAdmin) {
    superAdmin = await prisma.adminUser.create({
      data: {
        email: "super.admin.test@aipp.org.pk",
        name: "Super Admin Test",
        passwordHash: "dummy-hash",
        role: AdminRole.SUPER_ADMIN,
        status: AdminStatus.ACTIVE,
      },
    });
  }

  let inquiryManager = await prisma.adminUser.findFirst({
    where: { role: AdminRole.INQUIRY_MANAGER, status: AdminStatus.ACTIVE },
  });
  if (!inquiryManager) {
    inquiryManager = await prisma.adminUser.create({
      data: {
        email: "inquiry.manager.test@aipp.org.pk",
        name: "Inquiry Manager Test",
        passwordHash: "dummy-hash",
        role: AdminRole.INQUIRY_MANAGER,
        status: AdminStatus.ACTIVE,
      },
    });
  }

  let editorUser = await prisma.adminUser.findFirst({
    where: { role: AdminRole.EDITOR, status: AdminStatus.ACTIVE },
  });
  if (!editorUser) {
    editorUser = await prisma.adminUser.create({
      data: {
        email: "editor.test@aipp.org.pk",
        name: "Editor Test",
        passwordHash: "dummy-hash",
        role: AdminRole.EDITOR,
        status: AdminStatus.ACTIVE,
      },
    });
  }

  const { rawToken: superAdminSession } = await createAdminSession(superAdmin.id);
  const { rawToken: inquiryManagerSession } = await createAdminSession(inquiryManager.id);
  const { rawToken: editorSession } = await createAdminSession(editorUser.id);

  const email1 = "valid.unsub@unsub-test.org";
  const sub1 = await prisma.newsletterSubscriber.create({
    data: {
      email: email1,
      normalizedEmail: email1,
      status: SubscriberStatus.ACTIVE,
      verifiedAt: new Date(),
    },
  });
  const { rawToken: unsubToken1 } = await createUnsubscribeToken(sub1.id);

  const req1 = createRequest(
    "http://localhost:3000/api/newsletter/unsubscribe",
    "POST",
    { token: unsubToken1, action: "confirm" },
    { ip: "10.50.1.101" }
  );
  const res1 = await unsubscribePostHandler(req1);
  const data1 = await res1.json();

  const sub1After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub1.id },
    include: { activities: true },
  });

  const passed1 =
    res1.status === 200 &&
    data1.success === true &&
    data1.code === "UNSUBSCRIBED" &&
    sub1After !== null &&
    sub1After.status === SubscriberStatus.UNSUBSCRIBED &&
    sub1After.unsubscribedAt !== null &&
    sub1After.activities.some((a) => a.action === "SUBSCRIPTION_UNSUBSCRIBED");

  results.push({
    scenario: 1,
    name: "Valid unsubscribe token successfully transitions subscriber to UNSUBSCRIBED",
    passed: passed1,
    details: {
      status: res1.status,
      code: data1.code,
      subStatus: sub1After?.status,
      unsubscribedAt: sub1After?.unsubscribedAt !== null,
    },
  });

  const req2 = createRequest(
    "http://localhost:3000/api/newsletter/unsubscribe",
    "POST",
    { token: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef" },
    { ip: "10.50.1.102" }
  );
  const res2 = await unsubscribePostHandler(req2);
  const data2 = await res2.json();

  const passed2 = res2.status === 400 && data2.code === "INVALID_TOKEN";
  results.push({
    scenario: 2,
    name: "Invalid or non-existent unsubscribe token is safely rejected",
    passed: passed2,
    details: {
      status: res2.status,
      code: data2.code,
    },
  });

  const email3 = "expired.unsub@unsub-test.org";
  const rawToken3 = generateVerificationToken();
  const sub3 = await prisma.newsletterSubscriber.create({
    data: {
      email: email3,
      normalizedEmail: email3,
      status: SubscriberStatus.ACTIVE,
      tokens: {
        create: {
          tokenHash: hashVerificationToken(rawToken3),
          type: SubscriptionTokenType.UNSUBSCRIBE,
          expiresAt: new Date(Date.now() - 3600000),
        },
      },
    },
  });

  const req3 = createRequest(
    "http://localhost:3000/api/newsletter/unsubscribe",
    "POST",
    { token: rawToken3, action: "confirm" },
    { ip: "10.50.1.103" }
  );
  const res3 = await unsubscribePostHandler(req3);
  const data3 = await res3.json();

  const sub3After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub3.id },
  });

  const passed3 =
    res3.status === 410 &&
    data3.code === "TOKEN_EXPIRED" &&
    sub3After?.status === SubscriberStatus.ACTIVE;

  results.push({
    scenario: 3,
    name: "Expired unsubscribe token is rejected and leaves subscriber status untouched",
    passed: passed3,
    details: {
      status: res3.status,
      code: data3.code,
      subStatus: sub3After?.status,
    },
  });

  const email4 = "scanner.preview@unsub-test.org";
  const sub4 = await prisma.newsletterSubscriber.create({
    data: {
      email: email4,
      normalizedEmail: email4,
      status: SubscriberStatus.ACTIVE,
    },
  });
  const { rawToken: unsubToken4 } = await createUnsubscribeToken(sub4.id);

  const req4 = createRequest(
    `http://localhost:3000/api/newsletter/unsubscribe?token=${unsubToken4}`,
    "GET",
    undefined,
    { ip: "10.50.1.104" }
  );
  const res4 = await unsubscribeGetHandler(req4);
  const data4 = await res4.json();

  const sub4After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub4.id },
  });

  const passed4 =
    res4.status === 200 &&
    data4.valid === true &&
    data4.state === "READY" &&
    sub4After !== null &&
    sub4After.status === SubscriberStatus.ACTIVE &&
    sub4After.unsubscribedAt === null;

  results.push({
    scenario: 4,
    name: "GET link preview does NOT unsubscribe subscriber (Scanner Protection)",
    passed: passed4,
    details: {
      status: res4.status,
      valid: data4.valid,
      subStatus: sub4After?.status,
    },
  });

  const email5 = "oneclick.unsub@unsub-test.org";
  const sub5 = await prisma.newsletterSubscriber.create({
    data: {
      email: email5,
      normalizedEmail: email5,
      status: SubscriberStatus.ACTIVE,
    },
  });
  const { rawToken: unsubToken5 } = await createUnsubscribeToken(sub5.id);

  const req5 = createRequest(
    `http://localhost:3000/api/newsletter/unsubscribe?token=${unsubToken5}`,
    "POST",
    "List-Unsubscribe=One-Click",
    {
      ip: "10.50.1.105",
      contentType: "application/x-www-form-urlencoded",
    }
  );
  const res5 = await unsubscribePostHandler(req5);
  const data5 = await res5.json();

  const sub5After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub5.id },
    include: { activities: true },
  });

  const passed5 =
    res5.status === 200 &&
    data5.success === true &&
    data5.code === "UNSUBSCRIBED" &&
    sub5After !== null &&
    sub5After.status === SubscriberStatus.UNSUBSCRIBED &&
    sub5After.activities.some((a) => a.action === "UNSUBSCRIBED_ONE_CLICK");

  results.push({
    scenario: 5,
    name: "RFC 8058 One-Click POST successfully unsubscribes and logs dedicated activity",
    passed: passed5,
    details: {
      status: res5.status,
      code: data5.code,
      subStatus: sub5After?.status,
      action: sub5After?.activities[0]?.action,
    },
  });

  const req6 = createRequest(
    "http://localhost:3000/api/newsletter/unsubscribe",
    "POST",
    { token: unsubToken1 },
    { ip: "10.50.1.106" }
  );
  const res6 = await unsubscribePostHandler(req6);
  const data6 = await res6.json();

  const passed6 =
    res6.status === 200 &&
    data6.success === true &&
    data6.code === "ALREADY_UNSUBSCRIBED";

  results.push({
    scenario: 6,
    name: "Repeated unsubscribe POST is safe, idempotent, and returns ALREADY_UNSUBSCRIBED",
    passed: passed6,
    details: {
      status: res6.status,
      code: data6.code,
    },
  });

  const email7 = "suppressed.unsub@unsub-test.org";
  const sub7 = await prisma.newsletterSubscriber.create({
    data: {
      email: email7,
      normalizedEmail: email7,
      status: SubscriberStatus.SUPPRESSED,
      suppressionReason: "Legal compliance order",
    },
  });
  const { rawToken: unsubToken7 } = await createUnsubscribeToken(sub7.id);

  const req7 = createRequest(
    "http://localhost:3000/api/newsletter/unsubscribe",
    "POST",
    { token: unsubToken7 },
    { ip: "10.50.1.107" }
  );
  const res7 = await unsubscribePostHandler(req7);
  const data7 = await res7.json();

  const sub7After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub7.id },
  });

  const passed7 =
    res7.status === 400 &&
    data7.code === "SUBSCRIBER_SUPPRESSED" &&
    sub7After?.status === SubscriberStatus.SUPPRESSED;

  results.push({
    scenario: 7,
    name: "Suppressed subscriber cannot be altered or reactivated via unsubscribe token",
    passed: passed7,
    details: {
      status: res7.status,
      code: data7.code,
      subStatus: sub7After?.status,
    },
  });

  const rawVerifyToken8 = generateVerificationToken();
  await prisma.newsletterSubscriptionToken.create({
    data: {
      subscriberId: sub1.id,
      tokenHash: hashVerificationToken(rawVerifyToken8),
      type: SubscriptionTokenType.VERIFICATION,
      expiresAt: new Date(Date.now() + 86400000),
    },
  });

  const req8 = createRequest(
    "http://localhost:3000/api/newsletter/verify",
    "POST",
    { token: rawVerifyToken8, action: "confirm" },
    { ip: "10.50.1.108" }
  );
  const res8 = await verifyPostHandler(req8);
  const data8 = await res8.json();

  const sub8After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub1.id },
  });

  const passed8 =
    res8.status === 400 &&
    data8.code === "SUBSCRIBER_UNSUBSCRIBED" &&
    sub8After?.status === SubscriberStatus.UNSUBSCRIBED;

  results.push({
    scenario: 8,
    name: "Unsubscribed subscriber cannot reactivate through double opt-in verification token",
    passed: passed8,
    details: {
      status: res8.status,
      code: data8.code,
      subStatus: sub8After?.status,
    },
  });

  const inquiryKey9 = buildEventIdempotencyKey("inquiry-unsub-test", email1);
  const outbox9 = await enqueueEmail({
    recipientEmail: email1,
    subject: "AIPP Inquiry Received | REF-UNSUB-9",
    textBody: "Your research inquiry has been acknowledged.",
    category: "INQUIRY_ACKNOWLEDGEMENT",
    idempotencyKey: inquiryKey9,
  });

  await prisma.emailOutbox.update({
    where: { id: outbox9.email.id },
    data: { scheduledAt: new Date("1960-01-01T00:00:00Z") },
  });

  const mockTransporter9 = {
    sendMail: async () => ({
      messageId: "<test-msg-unsub-9@aipp.org.pk>",
      response: "250 2.0.0 OK Message Accepted",
    }),
  } as unknown as Transporter;

  const workerResult9 = await processEmailOutboxBatch({
    batchSize: 1,
    customTransporter: mockTransporter9,
  });

  const outbox9After = await prisma.emailOutbox.findUnique({
    where: { id: outbox9.email.id },
  });

  const passed9 =
    workerResult9.succeeded >= 1 &&
    outbox9After?.status === EmailStatus.ACCEPTED_BY_SMTP &&
    sub1After?.status === SubscriberStatus.UNSUBSCRIBED;

  results.push({
    scenario: 9,
    name: "Newsletter unsubscribe does NOT block transactional inquiry emails",
    passed: passed9,
    details: {
      succeeded: workerResult9.succeeded,
      outboxStatus: outbox9After?.status,
      recipientSubStatus: sub1After?.status,
    },
  });

  const req10 = createRequest(
    "http://localhost:3000/api/admin/subscribers",
    "GET",
    undefined,
    { sessionToken: superAdminSession, ip: "10.50.1.110" }
  );
  const res10 = await adminSubscribersGetHandler(req10);
  const data10 = await res10.json();

  const passed10 =
    res10.status === 200 &&
    typeof data10.stats.total === "number" &&
    Array.isArray(data10.subscribers);

  results.push({
    scenario: 10,
    name: "SUPER_ADMIN role has full access to subscriber management API and database statistics",
    passed: passed10,
    details: {
      status: res10.status,
      totalStats: data10.stats?.total,
      subscribersCount: data10.subscribers?.length,
    },
  });

  const req11 = createRequest(
    "http://localhost:3000/api/admin/subscribers",
    "GET",
    undefined,
    { sessionToken: inquiryManagerSession, ip: "10.50.1.111" }
  );
  const res11 = await adminSubscribersGetHandler(req11);
  const data11 = await res11.json();

  const passed11 =
    res11.status === 200 &&
    typeof data11.stats.total === "number" &&
    Array.isArray(data11.subscribers);

  results.push({
    scenario: 11,
    name: "INQUIRY_MANAGER role has authorization to view and manage subscriber records",
    passed: passed11,
    details: {
      status: res11.status,
      totalStats: data11.stats?.total,
    },
  });

  const req12 = createRequest(
    "http://localhost:3000/api/admin/subscribers",
    "GET",
    undefined,
    { sessionToken: editorSession, ip: "10.50.1.112" }
  );
  const res12 = await adminSubscribersGetHandler(req12);

  const passed12 = res12.status === 403;
  results.push({
    scenario: 12,
    name: "EDITOR role is strictly denied access and receives 403 Forbidden",
    passed: passed12,
    details: {
      status: res12.status,
    },
  });

  const req13 = createRequest(
    "http://localhost:3000/api/admin/subscribers?search=valid.unsub&page=1&limit=10",
    "GET",
    undefined,
    { sessionToken: superAdminSession, ip: "10.50.1.113" }
  );
  const res13 = await adminSubscribersGetHandler(req13);
  const data13 = await res13.json();

  const passed13 =
    res13.status === 200 &&
    data13.subscribers.length === 1 &&
    data13.subscribers[0].email === email1 &&
    data13.pagination.page === 1;

  results.push({
    scenario: 13,
    name: "Subscriber search and pagination accurately filter and paginate database records",
    passed: passed13,
    details: {
      count: data13.subscribers?.length,
      matchedEmail: data13.subscribers?.[0]?.email,
      pagination: data13.pagination,
    },
  });

  const req14 = createRequest(
    `http://localhost:3000/api/admin/subscribers/${sub1.id}`,
    "GET",
    undefined,
    { sessionToken: superAdminSession, ip: "10.50.1.114" }
  );
  const res14 = await adminSubscriberDetailGetHandler(req14, {
    params: Promise.resolve({ id: sub1.id }),
  });
  const data14 = await res14.json();

  const passed14 =
    res14.status === 200 &&
    data14.subscriber.id === sub1.id &&
    Array.isArray(data14.subscriber.activities) &&
    data14.subscriber.activities.length >= 1;

  results.push({
    scenario: 14,
    name: "Subscriber detail view delivers complete audit trail and activity history",
    passed: passed14,
    details: {
      status: res14.status,
      activitiesCount: data14.subscriber?.activities?.length,
      consentsCount: data14.subscriber?.consents?.length,
    },
  });

  const email15 = "manual.suppress@unsub-test.org";
  const sub15 = await prisma.newsletterSubscriber.create({
    data: {
      email: email15,
      normalizedEmail: email15,
      status: SubscriberStatus.ACTIVE,
    },
  });

  const req15 = createRequest(
    `http://localhost:3000/api/admin/subscribers/${sub15.id}/suppress`,
    "POST",
    { reason: "Excessive hard bounces and spam complaints from recipient domain." },
    { sessionToken: superAdminSession, ip: "10.50.1.115" }
  );
  const res15 = await adminSuppressHandler(req15, {
    params: Promise.resolve({ id: sub15.id }),
  });
  const data15 = await res15.json();

  const sub15After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub15.id },
    include: { activities: true },
  });

  const passed15 =
    res15.status === 200 &&
    data15.success === true &&
    sub15After !== null &&
    sub15After.status === SubscriberStatus.SUPPRESSED &&
    Boolean(sub15After.suppressionReason?.includes("hard bounces")) &&
    sub15After.activities.some((a) => a.action === "SUBSCRIBER_MANUALLY_SUPPRESSED");

  results.push({
    scenario: 15,
    name: "Manual suppression stores reason, marks SUPPRESSED, and records administrative activity",
    passed: passed15,
    details: {
      status: res15.status,
      subStatus: sub15After?.status,
      suppressionReason: sub15After?.suppressionReason,
      hasSuppressedActivity: sub15After?.activities.some(
        (a) => a.action === "SUBSCRIBER_MANUALLY_SUPPRESSED"
      ),
    },
  });

  const email16 = "concurrent.unsub@unsub-test.org";
  const sub16 = await prisma.newsletterSubscriber.create({
    data: {
      email: email16,
      normalizedEmail: email16,
      status: SubscriberStatus.ACTIVE,
    },
  });
  const { rawToken: unsubToken16 } = await createUnsubscribeToken(sub16.id);

  const concurrentUnsubRequests = Array.from({ length: 5 }, (_, i) =>
    createRequest(
      "http://localhost:3000/api/newsletter/unsubscribe",
      "POST",
      { token: unsubToken16, action: "confirm" },
      { ip: `10.50.1.${120 + i}` }
    )
  );

  const concurrentUnsubResponses = await Promise.all(
    concurrentUnsubRequests.map((req) => unsubscribePostHandler(req))
  );
  const concurrentUnsubBodies = await Promise.all(
    concurrentUnsubResponses.map((r) => r.json())
  );

  const unsubscribedCount = concurrentUnsubBodies.filter((b) => b.code === "UNSUBSCRIBED").length;
  const alreadyUnsubscribedCount = concurrentUnsubBodies.filter((b) => b.code === "ALREADY_UNSUBSCRIBED").length;
  const sub16After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub16.id },
  });

  const passed16 =
    unsubscribedCount === 1 &&
    alreadyUnsubscribedCount === 4 &&
    sub16After?.status === SubscriberStatus.UNSUBSCRIBED;

  results.push({
    scenario: 16,
    name: "Concurrent unsubscribe requests execute safely with atomic transition and idempotent completions",
    passed: passed16,
    details: {
      unsubscribedCount,
      alreadyUnsubscribedCount,
      totalConcurrent: concurrentUnsubRequests.length,
      finalStatus: sub16After?.status,
    },
  });

  const email17 = "resend.admin.test@unsub-test.org";
  const sub17 = await prisma.newsletterSubscriber.create({
    data: {
      email: email17,
      normalizedEmail: email17,
      status: SubscriberStatus.PENDING_VERIFICATION,
      tokens: {
        create: {
          tokenHash: "old-token-hash-admin-test-123456789012345678901234567890",
          type: SubscriptionTokenType.VERIFICATION,
          expiresAt: new Date(Date.now() + 86400000),
          createdAt: new Date(Date.now() - 400 * 1000),
        },
      },
    },
  });

  const req17 = createRequest(
    `http://localhost:3000/api/admin/subscribers/${sub17.id}/resend`,
    "POST",
    undefined,
    { sessionToken: superAdminSession, ip: "10.50.1.130" }
  );
  const res17 = await adminResendHandler(req17, {
    params: Promise.resolve({ id: sub17.id }),
  });
  const data17 = await res17.json();

  const sub17After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub17.id },
    include: { activities: true, tokens: true },
  });

  const passed17 =
    res17.status === 200 &&
    data17.success === true &&
    sub17After?.tokens.length === 2 &&
    sub17After?.activities.some((a) => a.action === "ADMIN_TRIGGERED_RESEND");

  results.push({
    scenario: 17,
    name: "Admin-triggered resend enqueues fresh verification email and logs administrative audit record",
    passed: passed17,
    details: {
      status: res17.status,
      tokensCount: sub17After?.tokens.length,
      hasAdminActivity: sub17After?.activities.some((a) => a.action === "ADMIN_TRIGGERED_RESEND"),
    },
  });

  const email18 = "inquiry.regression@unsub-test.org";
  await prisma.newsletterSubscriber.create({
    data: {
      email: email18,
      normalizedEmail: email18,
      status: SubscriberStatus.ACTIVE,
    },
  });

  const inquiryKey18 = buildEventIdempotencyKey("inquiry-reply-test", "reply-coexist-test");
  const replyOutbox = await enqueueEmail({
    recipientEmail: email18,
    subject: "AIPP Inquiry Response | REF-REGRESS-18",
    textBody: "Response from the executive research team.",
    category: "INQUIRY_REPLY",
    idempotencyKey: inquiryKey18,
  });

  await prisma.emailOutbox.update({
    where: { id: replyOutbox.email.id },
    data: { scheduledAt: new Date("1960-01-01T00:00:00Z") },
  });

  const mockTransporter18 = {
    sendMail: async () => ({
      messageId: "<test-msg-reply-18@aipp.org.pk>",
      response: "250 2.0.0 OK Message Accepted",
    }),
  } as unknown as Transporter;

  const workerResult18 = await processEmailOutboxBatch({
    batchSize: 1,
    customTransporter: mockTransporter18,
  });

  const replyOutboxAfter = await prisma.emailOutbox.findUnique({
    where: { id: replyOutbox.email.id },
  });

  const passed18 =
    workerResult18.succeeded >= 1 &&
    replyOutboxAfter?.status === EmailStatus.ACCEPTED_BY_SMTP &&
    replyOutboxAfter.acceptedAt !== null;

  results.push({
    scenario: 18,
    name: "Existing inquiry reply transactional workflows remain operational and unaffected",
    passed: passed18,
    details: {
      succeeded: workerResult18.succeeded,
      replyStatus: replyOutboxAfter?.status,
      acceptedAt: replyOutboxAfter?.acceptedAt !== null,
    },
  });

  console.log(
    JSON.stringify(
      {
        totalTests: results.length,
        allPassed: results.every((r) => r.passed),
        results,
      },
      null,
      2
    )
  );
  } finally {
    await prisma.$disconnect();
  }
}

runPhase634Tests()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });

