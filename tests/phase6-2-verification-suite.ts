import { SubscriberStatus, SubscriptionTokenType, EmailStatus } from "@prisma/client";
import type { Transporter } from "nodemailer";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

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
  options: { origin?: string; ip?: string } = {}
): Request {
  const origin = options.origin ?? "http://localhost:3000";
  const ip = options.ip ?? "10.30.1.1";
  const headers: Record<string, string> = {
    Host: "localhost:3000",
    Origin: origin,
    "x-forwarded-for": ip,
    "user-agent": "AIPP-Phase-6-2-Automated-Test-Harness",
    referer: "http://localhost:3000/",
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  return new Request(url, {
    method,
    headers,
    body: body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
}

function extractTokenFromHtml(html: string): string | null {
  const match = html.match(/token=([0-9a-fA-F]{64})/);
  return match ? match[1] : null;
}

async function runPhase62Tests() {
  establishRehearsalDatabaseEnv();
  const prevTrustedProxy = process.env.TRUSTED_PROXY_HEADER;
  process.env.TRUSTED_PROXY_HEADER = "x-forwarded-for";
  const [
    { POST: subscribeHandler },
    { GET: verifyGetHandler, POST: verifyPostHandler },
    { POST: resendHandler },
    { prisma },
    tokensMod,
    { processEmailOutboxBatch },
    enqueueMod,
  ] = await Promise.all([
    import("../src/app/api/newsletter/subscribe/route"),
    import("../src/app/api/newsletter/verify/route"),
    import("../src/app/api/newsletter/resend-verification/route"),
    import("../src/lib/prisma"),
    import("../src/lib/newsletter/tokens"),
    import("../src/lib/email/email-worker"),
    import("../src/lib/email/enqueue-service"),
  ]);
  const { generateVerificationToken, hashVerificationToken } = tokensMod;
  const { enqueueEmail, buildEventIdempotencyKey } = enqueueMod;

  try {
    await prisma.subscriberActivity.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@doubleoptin-test.org" } } },
  });
  await prisma.newsletterConsent.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@doubleoptin-test.org" } } },
  });
  await prisma.newsletterSubscriptionToken.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@doubleoptin-test.org" } } },
  });
  await prisma.newsletterSubscriber.deleteMany({
    where: { normalizedEmail: { endsWith: "@doubleoptin-test.org" } },
  });
  await prisma.emailOutbox.deleteMany({
    where: { recipientEmail: { endsWith: "@doubleoptin-test.org" } },
  });
  await prisma.rateLimitRecord.deleteMany({
    where: { keyHash: { not: "" } },
  });

  const email1 = "dr.ambassador@doubleoptin-test.org";
  const req1 = createRequest(
    "http://localhost:3000/api/newsletter/subscribe",
    "POST",
    { email: email1, consent: true, source: "FOOTER" },
    { ip: "10.30.1.101" }
  );
  const res1 = await subscribeHandler(req1);
  const data1 = await res1.json();

  const sub1 = await prisma.newsletterSubscriber.findUnique({
    where: { normalizedEmail: email1 },
    include: { tokens: true, activities: true },
  });

  const outbox1 = await prisma.emailOutbox.findFirst({
    where: { recipientEmail: email1, category: "NEWSLETTER_VERIFICATION" },
  });

  const passed1 =
    res1.status === 200 &&
    data1.success === true &&
    sub1 !== null &&
    sub1.status === SubscriberStatus.PENDING_VERIFICATION &&
    sub1.tokens.length === 1 &&
    sub1.tokens[0].type === SubscriptionTokenType.VERIFICATION &&
    sub1.tokens[0].usedAt === null &&
    outbox1 !== null &&
    outbox1.status === EmailStatus.PENDING &&
    outbox1.category === "NEWSLETTER_VERIFICATION" &&
    sub1.activities.some((a) => a.action === "VERIFICATION_EMAIL_ENQUEUED");

  results.push({
    scenario: 1,
    name: "New subscription generates a verification token and outbox record",
    passed: passed1,
    details: {
      status: res1.status,
      subStatus: sub1?.status,
      tokensCount: sub1?.tokens.length,
      outboxCategory: outbox1?.category,
    },
  });

  const rawToken1 = outbox1?.htmlBody ? extractTokenFromHtml(outbox1.htmlBody) : null;
  const tokenRecord1 = sub1?.tokens[0];

  const passed2 =
    rawToken1 !== null &&
    tokenRecord1 !== undefined &&
    tokenRecord1.tokenHash === hashVerificationToken(rawToken1) &&
    tokenRecord1.tokenHash !== rawToken1 &&
    tokenRecord1.tokenHash.length === 64;

  results.push({
    scenario: 2,
    name: "Raw token is never persisted in database (only 256-bit SHA-256 hash stored)",
    passed: passed2,
    details: {
      hashLength: tokenRecord1?.tokenHash.length,
      isHashed: tokenRecord1?.tokenHash !== rawToken1,
    },
  });

  const req3 = createRequest(
    "http://localhost:3000/api/newsletter/verify",
    "POST",
    { token: rawToken1 },
    { ip: "10.30.1.103" }
  );
  const res3 = await verifyPostHandler(req3);
  const data3 = await res3.json();

  const updatedSub3 = await prisma.newsletterSubscriber.findUnique({
    where: { normalizedEmail: email1 },
    include: { tokens: true, activities: true },
  });

  const passed3 =
    res3.status === 200 &&
    data3.success === true &&
    data3.code === "VERIFIED" &&
    updatedSub3 !== null &&
    updatedSub3.status === SubscriberStatus.ACTIVE &&
    updatedSub3.verifiedAt !== null &&
    updatedSub3.tokens[0].usedAt !== null &&
    updatedSub3.activities.some((a) => a.action === "SUBSCRIPTION_VERIFIED");

  results.push({
    scenario: 3,
    name: "Correct token verifies successfully, transitions to ACTIVE and records timestamp",
    passed: passed3,
    details: {
      status: res3.status,
      code: data3.code,
      subStatus: updatedSub3?.status,
      usedAt: updatedSub3?.tokens[0].usedAt !== null,
    },
  });

  const req4a = createRequest(
    "http://localhost:3000/api/newsletter/verify",
    "POST",
    { token: "malformed-short-token" },
    { ip: "10.30.1.104" }
  );
  const res4a = await verifyPostHandler(req4a);

  const fake64Token = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  const req4b = createRequest(
    "http://localhost:3000/api/newsletter/verify",
    "POST",
    { token: fake64Token },
    { ip: "10.30.1.104" }
  );
  const res4b = await verifyPostHandler(req4b);
  const data4b = await res4b.json();

  const passed4 =
    res4a.status === 400 &&
    res4b.status === 400 &&
    data4b.code === "INVALID_TOKEN";

  results.push({
    scenario: 4,
    name: "Invalid or malformed tokens are safely rejected",
    passed: passed4,
    details: {
      shortTokenStatus: res4a.status,
      nonExistentStatus: res4b.status,
      code: data4b.code,
    },
  });

  const email5 = "expired.token@doubleoptin-test.org";
  const rawToken5 = generateVerificationToken();
  const sub5 = await prisma.newsletterSubscriber.create({
    data: {
      email: email5,
      normalizedEmail: email5,
      status: SubscriberStatus.PENDING_VERIFICATION,
      tokens: {
        create: {
          tokenHash: hashVerificationToken(rawToken5),
          type: SubscriptionTokenType.VERIFICATION,
          expiresAt: new Date(Date.now() - 3600000),
        },
      },
    },
  });

  const req5 = createRequest(
    "http://localhost:3000/api/newsletter/verify",
    "POST",
    { token: rawToken5 },
    { ip: "10.30.1.105" }
  );
  const res5 = await verifyPostHandler(req5);
  const data5 = await res5.json();

  const sub5After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub5.id },
  });

  const passed5 =
    res5.status === 410 &&
    data5.code === "TOKEN_EXPIRED" &&
    sub5After !== null &&
    sub5After.status === SubscriberStatus.PENDING_VERIFICATION;

  results.push({
    scenario: 5,
    name: "Expired token is rejected and cannot activate subscriber",
    passed: passed5,
    details: {
      status: res5.status,
      code: data5.code,
      subStatus: sub5After?.status,
    },
  });

  const req6 = createRequest(
    "http://localhost:3000/api/newsletter/verify",
    "POST",
    { token: rawToken1 },
    { ip: "10.30.1.106" }
  );
  const res6 = await verifyPostHandler(req6);
  const data6 = await res6.json();

  const passed6 =
    res6.status === 200 &&
    (data6.code === "ALREADY_ACTIVE" || data6.code === "ALREADY_VERIFIED");

  results.push({
    scenario: 6,
    name: "Already used token cannot re-verify or create duplicate activation",
    passed: passed6,
    details: {
      status: res6.status,
      code: data6.code,
    },
  });

  const email7 = "concurrent.verify@doubleoptin-test.org";
  const rawToken7 = generateVerificationToken();
  await prisma.newsletterSubscriber.create({
    data: {
      email: email7,
      normalizedEmail: email7,
      status: SubscriberStatus.PENDING_VERIFICATION,
      tokens: {
        create: {
          tokenHash: hashVerificationToken(rawToken7),
          type: SubscriptionTokenType.VERIFICATION,
          expiresAt: new Date(Date.now() + 86400000),
        },
      },
    },
  });

  const concurrentRequests = Array.from({ length: 5 }, (_, i) =>
    createRequest(
      "http://localhost:3000/api/newsletter/verify",
      "POST",
      { token: rawToken7 },
      { ip: `10.30.1.${110 + i}` }
    )
  );

  const concurrentResponses = await Promise.all(
    concurrentRequests.map((req) => verifyPostHandler(req))
  );
  const concurrentStatuses = concurrentResponses.map((r) => r.status);
  const concurrentBodies = await Promise.all(
    concurrentResponses.map((r) => r.json())
  );

  const verifiedCount = concurrentBodies.filter((b) => b.code === "VERIFIED").length;
  const sub7 = await prisma.newsletterSubscriber.findUnique({
    where: { normalizedEmail: email7 },
    include: { activities: true },
  });

  const verifiedActivities = sub7?.activities.filter(
    (a) => a.action === "SUBSCRIPTION_VERIFIED"
  );

  const passed7 =
    verifiedCount === 1 &&
    sub7?.status === SubscriberStatus.ACTIVE &&
    verifiedActivities?.length === 1;

  results.push({
    scenario: 7,
    name: "Concurrent verification requests atomically allow exactly one activation",
    passed: passed7,
    details: {
      statuses: concurrentStatuses,
      codes: concurrentBodies.map((b) => b.code),
      verifiedCount,
      verifiedActivitiesCount: verifiedActivities?.length,
    },
  });

  const email8 = "get.preview@doubleoptin-test.org";
  const rawToken8 = generateVerificationToken();
  const sub8 = await prisma.newsletterSubscriber.create({
    data: {
      email: email8,
      normalizedEmail: email8,
      status: SubscriberStatus.PENDING_VERIFICATION,
      tokens: {
        create: {
          tokenHash: hashVerificationToken(rawToken8),
          type: SubscriptionTokenType.VERIFICATION,
          expiresAt: new Date(Date.now() + 86400000),
        },
      },
    },
    include: { tokens: true },
  });

  const req8 = createRequest(
    `http://localhost:3000/api/newsletter/verify?token=${rawToken8}`,
    "GET",
    undefined,
    { ip: "10.30.1.108" }
  );
  const res8 = await verifyGetHandler(req8);

  const req8Post = createRequest(
    "http://localhost:3000/api/newsletter/verify",
    "POST",
    { token: rawToken8, action: "preview" },
    { ip: "10.30.1.108" }
  );
  const res8Post = await verifyPostHandler(req8Post);
  const data8Post = await res8Post.json();

  const token8After = await prisma.newsletterSubscriptionToken.findUnique({
    where: { id: sub8.tokens[0].id },
  });
  const sub8After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub8.id },
  });

  const passed8 =
    res8.status === 405 &&
    res8Post.status === 200 &&
    data8Post.valid === true &&
    data8Post.state === "READY" &&
    token8After?.usedAt === null &&
    sub8After?.status === SubscriberStatus.PENDING_VERIFICATION;

  results.push({
    scenario: 8,
    name: "GET rejects query-string tokens and POST preview inspection does NOT consume token (Scanner Defense)",
    passed: passed8,
    details: {
      getStatus: res8.status,
      postStatus: res8Post.status,
      valid: data8Post.valid,
      tokenUsedAt: token8After?.usedAt,
      subStatus: sub8After?.status,
    },
  });

  const email9 = "suppressed@doubleoptin-test.org";
  const rawToken9 = generateVerificationToken();
  await prisma.newsletterSubscriber.create({
    data: {
      email: email9,
      normalizedEmail: email9,
      status: SubscriberStatus.SUPPRESSED,
      tokens: {
        create: {
          tokenHash: hashVerificationToken(rawToken9),
          type: SubscriptionTokenType.VERIFICATION,
          expiresAt: new Date(Date.now() + 86400000),
        },
      },
    },
  });

  const req9 = createRequest(
    "http://localhost:3000/api/newsletter/verify",
    "POST",
    { token: rawToken9 },
    { ip: "10.30.1.109" }
  );
  const res9 = await verifyPostHandler(req9);
  const data9 = await res9.json();

  const sub9After = await prisma.newsletterSubscriber.findUnique({
    where: { normalizedEmail: email9 },
  });

  const passed9 =
    res9.status === 400 &&
    data9.code === "SUBSCRIBER_SUPPRESSED" &&
    sub9After?.status === SubscriberStatus.SUPPRESSED;

  results.push({
    scenario: 9,
    name: "Suppressed subscriber cannot become active through verification token",
    passed: passed9,
    details: {
      status: res9.status,
      code: data9.code,
      subStatus: sub9After?.status,
    },
  });

  const email10 = "unsubscribed@doubleoptin-test.org";
  const rawToken10 = generateVerificationToken();
  await prisma.newsletterSubscriber.create({
    data: {
      email: email10,
      normalizedEmail: email10,
      status: SubscriberStatus.UNSUBSCRIBED,
      tokens: {
        create: {
          tokenHash: hashVerificationToken(rawToken10),
          type: SubscriptionTokenType.VERIFICATION,
          expiresAt: new Date(Date.now() + 86400000),
        },
      },
    },
  });

  const req10 = createRequest(
    "http://localhost:3000/api/newsletter/verify",
    "POST",
    { token: rawToken10 },
    { ip: "10.30.1.110" }
  );
  const res10 = await verifyPostHandler(req10);
  const data10 = await res10.json();

  const sub10After = await prisma.newsletterSubscriber.findUnique({
    where: { normalizedEmail: email10 },
  });

  const passed10 =
    res10.status === 400 &&
    data10.code === "SUBSCRIBER_UNSUBSCRIBED" &&
    sub10After?.status === SubscriberStatus.UNSUBSCRIBED;

  results.push({
    scenario: 10,
    name: "Unsubscribed subscriber cannot become active through verification token",
    passed: passed10,
    details: {
      status: res10.status,
      code: data10.code,
      subStatus: sub10After?.status,
    },
  });

  const email11 = "cooldown.test@doubleoptin-test.org";
  await subscribeHandler(
    createRequest(
      "http://localhost:3000/api/newsletter/subscribe",
      "POST",
      { email: email11, consent: true, source: "FOOTER" },
      { ip: "10.30.1.111" }
    )
  );

  const initialTokens11 = await prisma.newsletterSubscriptionToken.count({
    where: { subscriber: { normalizedEmail: email11 } },
  });
  const initialOutbox11 = await prisma.emailOutbox.count({
    where: { recipientEmail: email11 },
  });

  const req11 = createRequest(
    "http://localhost:3000/api/newsletter/resend-verification",
    "POST",
    { email: email11 },
    { ip: "10.30.1.112" }
  );
  const res11 = await resendHandler(req11);
  const data11 = await res11.json();

  const finalTokens11 = await prisma.newsletterSubscriptionToken.count({
    where: { subscriber: { normalizedEmail: email11 } },
  });
  const finalOutbox11 = await prisma.emailOutbox.count({
    where: { recipientEmail: email11 },
  });

  const sub11 = await prisma.newsletterSubscriber.findUnique({
    where: { normalizedEmail: email11 },
    include: { activities: true },
  });

  const throttledActivity = sub11?.activities.some(
    (a) => a.action === "RESEND_THROTTLED_BY_COOLDOWN"
  );

  const passed11 =
    res11.status === 200 &&
    data11.success === true &&
    initialTokens11 === 1 &&
    finalTokens11 === 1 &&
    initialOutbox11 === 1 &&
    finalOutbox11 === 1 &&
    throttledActivity === true;

  results.push({
    scenario: 11,
    name: "Resend cooldown prevents duplicate emails and records throttling activity",
    passed: passed11,
    details: {
      status: res11.status,
      tokensBefore: initialTokens11,
      tokensAfter: finalTokens11,
      outboxBefore: initialOutbox11,
      outboxAfter: finalOutbox11,
      throttledActivity,
    },
  });

  const email12 = "resend.eligible@doubleoptin-test.org";
  const sub12 = await prisma.newsletterSubscriber.create({
    data: {
      email: email12,
      normalizedEmail: email12,
      status: SubscriberStatus.PENDING_VERIFICATION,
      tokens: {
        create: {
          tokenHash: "old-token-hash-12345678901234567890123456789012345678901234567890",
          type: SubscriptionTokenType.VERIFICATION,
          expiresAt: new Date(Date.now() + 86400000),
          createdAt: new Date(Date.now() - 400 * 1000),
        },
      },
    },
    include: { tokens: true },
  });
  const oldTokenId = sub12.tokens[0].id;

  const req12 = createRequest(
    "http://localhost:3000/api/newsletter/resend-verification",
    "POST",
    { email: email12 },
    { ip: "10.30.1.115" }
  );
  const res12 = await resendHandler(req12);
  const data12 = await res12.json();

  const oldTokenAfter = await prisma.newsletterSubscriptionToken.findUnique({
    where: { id: oldTokenId },
  });
  const tokens12 = await prisma.newsletterSubscriptionToken.findMany({
    where: { subscriberId: sub12.id },
    orderBy: { createdAt: "desc" },
  });
  const outbox12 = await prisma.emailOutbox.findFirst({
    where: { recipientEmail: email12, category: "NEWSLETTER_VERIFICATION" },
  });

  const passed12 =
    res12.status === 200 &&
    data12.success === true &&
    oldTokenAfter?.usedAt !== null &&
    tokens12.length === 2 &&
    tokens12[0].usedAt === null &&
    outbox12 !== null;

  results.push({
    scenario: 12,
    name: "Eligible resend invalidates old token and enqueues fresh verification email",
    passed: passed12,
    details: {
      status: res12.status,
      oldTokenUsedAt: oldTokenAfter?.usedAt !== null,
      tokensCount: tokens12.length,
      newOutboxId: outbox12?.id,
    },
  });

  const email13 = "duplicate.sub@doubleoptin-test.org";
  const req13a = createRequest(
    "http://localhost:3000/api/newsletter/subscribe",
    "POST",
    { email: email13, consent: true, source: "FOOTER" },
    { ip: "10.30.1.120" }
  );
  const res13a = await subscribeHandler(req13a);

  const req13b = createRequest(
    "http://localhost:3000/api/newsletter/subscribe",
    "POST",
    { email: email13, consent: true, source: "FOOTER" },
    { ip: "10.30.1.121" }
  );
  const res13b = await subscribeHandler(req13b);

  const outboxCount13 = await prisma.emailOutbox.count({
    where: { recipientEmail: email13 },
  });
  const subCount13 = await prisma.newsletterSubscriber.count({
    where: { normalizedEmail: email13 },
  });

  const passed13 =
    res13a.status === 200 &&
    res13b.status === 200 &&
    subCount13 === 1 &&
    outboxCount13 === 1;

  results.push({
    scenario: 13,
    name: "Duplicate subscription intake attempts do not create duplicate outbox records",
    passed: passed13,
    details: {
      subCount: subCount13,
      outboxCount: outboxCount13,
    },
  });

  const email14 = "smtp.retry@doubleoptin-test.org";
  const idempotencyKey14 = buildEventIdempotencyKey("test-retry", "smtp-failure-test");
  const testOutbox = await enqueueEmail({
    recipientEmail: email14,
    subject: "Retry Policy Test",
    textBody: "Testing SMTP retry behavior",
    category: "NEWSLETTER_VERIFICATION",
    idempotencyKey: idempotencyKey14,
  });

  await prisma.emailOutbox.update({
    where: { id: testOutbox.email.id },
    data: { scheduledAt: new Date("1960-01-01T00:00:00Z") },
  });

  const failingTransporter = {
    sendMail: async () => {
      const err = new Error("421 4.3.0 Service not available, closing transmission channel");
      (err as unknown as Record<string, unknown>).responseCode = 421;
      (err as unknown as Record<string, unknown>).command = "MAIL";
      throw err;
    },
  } as unknown as Transporter;

  const workerResult14 = await processEmailOutboxBatch({
    batchSize: 1,
    customTransporter: failingTransporter,
  });

  const outbox14After = await prisma.emailOutbox.findUnique({
    where: { id: testOutbox.email.id },
  });

  const passed14 =
    workerResult14.retried >= 1 &&
    outbox14After !== null &&
    outbox14After.status === EmailStatus.PENDING &&
    outbox14After.attemptCount >= 1 &&
    outbox14After.nextRetryAt !== null &&
    outbox14After.lastError !== null &&
    outbox14After.lastError.includes("Temporary failure");

  results.push({
    scenario: 14,
    name: "SMTP failure on newsletter verification email follows existing retry policies",
    passed: passed14,
    details: {
      retried: workerResult14.retried,
      status: outbox14After?.status,
      attemptCount: outbox14After?.attemptCount,
      hasNextRetry: outbox14After?.nextRetryAt !== null,
    },
  });

  const inquiryKey15 = buildEventIdempotencyKey("inquiry-test", "inquiry-coexist-test");
  const inquiryOutbox = await enqueueEmail({
    recipientEmail: "inquirer@doubleoptin-test.org",
    subject: "AIPP has received your inquiry | REF-TEST-15",
    textBody: "Thank you for contacting the Athena Institute.",
    category: "INQUIRY_ACKNOWLEDGEMENT",
    idempotencyKey: inquiryKey15,
  });

  await prisma.emailOutbox.update({
    where: { id: inquiryOutbox.email.id },
    data: { scheduledAt: new Date("1960-01-01T00:00:00Z") },
  });

  await prisma.emailOutbox.update({
    where: { id: testOutbox.email.id },
    data: { status: EmailStatus.FAILED, nextRetryAt: null },
  });

  const mockSucceedingTransporter = {
    sendMail: async () => {
      return {
        messageId: "<test-msg-15@aipp.org.pk>",
        response: "250 2.0.0 OK Message Accepted",
      };
    },
  } as unknown as Transporter;

  const workerResult15 = await processEmailOutboxBatch({
    batchSize: 1,
    customTransporter: mockSucceedingTransporter,
  });

  const inquiryOutboxAfter = await prisma.emailOutbox.findUnique({
    where: { id: inquiryOutbox.email.id },
  });

  const passed15 =
    workerResult15.succeeded >= 1 &&
    inquiryOutboxAfter !== null &&
    inquiryOutboxAfter.status === EmailStatus.ACCEPTED_BY_SMTP &&
    inquiryOutboxAfter.acceptedAt !== null;

  results.push({
    scenario: 15,
    name: "Existing inquiry email workflows remain unaffected and dispatch cleanly",
    passed: passed15,
    details: {
      succeeded: workerResult15.succeeded,
      inquiryStatus: inquiryOutboxAfter?.status,
      acceptedAt: inquiryOutboxAfter?.acceptedAt !== null,
    },
  });

  const allPassed = results.every((r) => r.passed);
  console.log(
    JSON.stringify(
      {
        totalTests: results.length,
        allPassed,
        results,
      },
      null,
      2
    )
  );
  if (!allPassed) {
    process.exitCode = 1;
  }
  } finally {
    if (prevTrustedProxy === undefined) delete process.env.TRUSTED_PROXY_HEADER;
    else process.env.TRUSTED_PROXY_HEADER = prevTrustedProxy;
    await prisma.$disconnect();
  }
}

runPhase62Tests()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
