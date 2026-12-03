import { SubscriberStatus, EmailStatus } from "@prisma/client";
import type { Transporter } from "nodemailer";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

interface TestResult {
  scenario: number;
  name: string;
  passed: boolean;
  details: Record<string, unknown>;
}

function createRequest(
  url: string,
  method: string = "GET",
  body?: unknown,
  options: {
    origin?: string;
    ip?: string;
    contentType?: string;
  } = {}
): Request {
  const origin = options.origin ?? "http://localhost:3000";
  const ip = options.ip ?? "10.60.1.1";
  const headers: Record<string, string> = {
    Host: "localhost:3000",
    Origin: origin,
    "x-forwarded-for": ip,
    "user-agent": "AIPP-Phase-6-4-1-Audit-Harness",
    referer: "http://localhost:3000/",
  };

  if (options.contentType) {
    headers["Content-Type"] = options.contentType;
  } else if (body !== undefined && typeof body !== "string") {
    headers["Content-Type"] = "application/json";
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

async function runPhase641AuditTests() {
  establishRehearsalDatabaseEnv();
  const [
    { GET: unsubscribeGetHandler, POST: unsubscribePostHandler },
    { POST: verifyPostHandler },
    { prisma },
    { generateVerificationToken },
    headersMod,
    unsubMod,
    enqueueMod,
    { processEmailOutboxBatch },
  ] = await Promise.all([
    import("../src/app/api/newsletter/unsubscribe/route"),
    import("../src/app/api/newsletter/verify/route"),
    import("../src/lib/prisma"),
    import("../src/lib/newsletter/tokens"),
    import("../src/lib/newsletter/headers"),
    import("../src/lib/newsletter/unsubscribe-service"),
    import("../src/lib/email/enqueue-service"),
    import("../src/lib/email/email-worker"),
  ]);
  const { buildListUnsubscribeHeaders, buildWebUnsubscribeUrl } = headersMod;
  const { createUnsubscribeToken, confirmUnsubscribe } = unsubMod;
  const { enqueueEmail, buildEventIdempotencyKey } = enqueueMod;

  try {
    await prisma.subscriberActivity.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@audit-phase641.org" } } },
  });
  await prisma.newsletterConsent.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@audit-phase641.org" } } },
  });
  await prisma.newsletterSubscriptionToken.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@audit-phase641.org" } } },
  });
  await prisma.newsletterSubscriber.deleteMany({
    where: { normalizedEmail: { endsWith: "@audit-phase641.org" } },
  });
  await prisma.emailOutbox.deleteMany({
    where: { recipientEmail: { endsWith: "@audit-phase641.org" } },
  });
  await prisma.rateLimitRecord.deleteMany({
    where: { keyHash: { not: "" } },
  });

  const results: TestResult[] = [];

  const rawToken1 = generateVerificationToken();
  const headers1 = buildListUnsubscribeHeaders({
    rawToken: rawToken1,
    baseUrl: "https://aipp.org.pk",
    mailtoAddress: "unsubscribe@aipp.org.pk",
  });
  const webUrl1 = buildWebUnsubscribeUrl(rawToken1, "https://aipp.org.pk");

  const passed1 =
    headers1["List-Unsubscribe"].includes(`https://aipp.org.pk/api/newsletter/unsubscribe?token=${rawToken1}`) &&
    headers1["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click" &&
    webUrl1 === `https://aipp.org.pk/newsletter/unsubscribe#token=${rawToken1}` &&
    !webUrl1.includes("?token=");

  results.push({
    scenario: 1,
    name: "List-Unsubscribe and List-Unsubscribe-Post headers comply with RFC 8058 and web URL uses fragment",
    passed: passed1,
    details: {
      listUnsubscribe: headers1["List-Unsubscribe"],
      listUnsubscribePost: headers1["List-Unsubscribe-Post"],
      webUrl: webUrl1,
    },
  });

  const mailtoPart2 = headers1["List-Unsubscribe"].split(",")[1]?.trim();
  const passed2 =
    mailtoPart2 === "<mailto:unsubscribe@aipp.org.pk?subject=unsubscribe>" &&
    !mailtoPart2.includes(rawToken1);

  results.push({
    scenario: 2,
    name: "Mailto unsubscribe header safely excludes raw bearer tokens from email subject and parameters",
    passed: passed2,
    details: {
      mailtoHeader: mailtoPart2,
      rawTokenExposedInMailto: mailtoPart2.includes(rawToken1),
    },
  });

  const email3 = "audit.leakcheck@audit-phase641.org";
  const sub3 = await prisma.newsletterSubscriber.create({
    data: {
      email: email3,
      normalizedEmail: email3,
      status: SubscriberStatus.ACTIVE,
    },
  });
  const { rawToken: unsubToken3 } = await createUnsubscribeToken(sub3.id);

  await confirmUnsubscribe(unsubToken3, {
    ip: "10.60.1.3",
    userAgent: "Audit-Browser/1.0",
    oneClick: false,
  });

  const activities3 = await prisma.subscriberActivity.findMany({
    where: { subscriberId: sub3.id },
  });
  const tokens3 = await prisma.newsletterSubscriptionToken.findMany({
    where: { subscriberId: sub3.id },
  });

  const rawTokenFoundInActivities = activities3.some((a) =>
    Boolean(a.details && a.details.includes(unsubToken3))
  );
  const rawTokenFoundInTokens = tokens3.some(
    (t) => t.tokenHash === unsubToken3
  );
  const tokenHashIsSha256 = tokens3.every(
    (t) => t.tokenHash.length === 64 && /^[0-9a-f]{64}$/.test(t.tokenHash)
  );

  const passed3 =
    !rawTokenFoundInActivities &&
    !rawTokenFoundInTokens &&
    tokenHashIsSha256 &&
    activities3.length === 1;

  results.push({
    scenario: 3,
    name: "Raw unsubscribe tokens are never persisted in database, activity logs, or monitoring records",
    passed: passed3,
    details: {
      rawTokenFoundInActivities,
      rawTokenFoundInTokens,
      tokenHashIsSha256,
      activityDetails: activities3[0]?.details,
    },
  });

  const email4 = "audit.headers@audit-phase641.org";
  const sub4 = await prisma.newsletterSubscriber.create({
    data: {
      email: email4,
      normalizedEmail: email4,
      status: SubscriberStatus.ACTIVE,
    },
  });
  const { rawToken: unsubToken4 } = await createUnsubscribeToken(sub4.id);

  const getReq4 = createRequest(
    `http://localhost:3000/api/newsletter/unsubscribe?token=${unsubToken4}`,
    "GET",
    undefined,
    { ip: "10.60.1.4" }
  );
  const getRes4 = await unsubscribeGetHandler(getReq4);

  const postReq4 = createRequest(
    `http://localhost:3000/api/newsletter/unsubscribe`,
    "POST",
    { token: unsubToken4, action: "preview" },
    { ip: "10.60.1.4" }
  );
  const postRes4 = await unsubscribePostHandler(postReq4);

  const passed4 =
    getRes4.headers.get("Cache-Control")?.includes("no-store") === true &&
    getRes4.headers.get("Referrer-Policy") === "no-referrer" &&
    getRes4.headers.get("X-Robots-Tag")?.includes("noindex") === true &&
    getRes4.headers.get("X-Content-Type-Options") === "nosniff" &&
    postRes4.headers.get("Cache-Control")?.includes("no-store") === true &&
    postRes4.headers.get("Referrer-Policy") === "no-referrer" &&
    postRes4.headers.get("X-Robots-Tag")?.includes("noindex") === true &&
    postRes4.headers.get("X-Content-Type-Options") === "nosniff";

  results.push({
    scenario: 4,
    name: "Comprehensive security and privacy headers enforced on all unsubscribe API endpoints",
    passed: passed4,
    details: {
      getCacheControl: getRes4.headers.get("Cache-Control"),
      getReferrerPolicy: getRes4.headers.get("Referrer-Policy"),
      getRobots: getRes4.headers.get("X-Robots-Tag"),
      postCacheControl: postRes4.headers.get("Cache-Control"),
      postReferrerPolicy: postRes4.headers.get("Referrer-Policy"),
    },
  });

  const email5 = "audit.scanner@audit-phase641.org";
  const sub5 = await prisma.newsletterSubscriber.create({
    data: {
      email: email5,
      normalizedEmail: email5,
      status: SubscriberStatus.ACTIVE,
    },
  });
  const { rawToken: unsubToken5 } = await createUnsubscribeToken(sub5.id);

  for (let i = 0; i < 3; i++) {
    const scanReq = createRequest(
      `http://localhost:3000/api/newsletter/unsubscribe?token=${unsubToken5}`,
      "GET",
      undefined,
      { ip: `10.60.1.${10 + i}` }
    );
    const scanRes = await unsubscribeGetHandler(scanReq);
    const scanData = await scanRes.json();
    if (scanRes.status !== 200 || !scanData.valid) {
      throw new Error("Scan preview unexpected response");
    }
  }

  const sub5After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub5.id },
  });
  const token5After = await prisma.newsletterSubscriptionToken.findFirst({
    where: { subscriberId: sub5.id },
  });
  const activities5 = await prisma.subscriberActivity.findMany({
    where: { subscriberId: sub5.id },
  });

  const passed5 =
    sub5After?.status === SubscriberStatus.ACTIVE &&
    sub5After?.unsubscribedAt === null &&
    token5After?.usedAt === null &&
    activities5.length === 0;

  results.push({
    scenario: 5,
    name: "GET previews never modify subscriber status, consume tokens, or generate activity records (Scanner Defense)",
    passed: passed5,
    details: {
      status: sub5After?.status,
      unsubscribedAt: sub5After?.unsubscribedAt,
      tokenUsedAt: token5After?.usedAt,
      activitiesCount: activities5.length,
    },
  });

  const email6 = "audit.oneclick@audit-phase641.org";
  const sub6 = await prisma.newsletterSubscriber.create({
    data: {
      email: email6,
      normalizedEmail: email6,
      status: SubscriberStatus.ACTIVE,
    },
  });
  const { rawToken: unsubToken6 } = await createUnsubscribeToken(sub6.id);

  const req6 = createRequest(
    `http://localhost:3000/api/newsletter/unsubscribe?token=${unsubToken6}`,
    "POST",
    "List-Unsubscribe=One-Click",
    {
      contentType: "application/x-www-form-urlencoded",
      ip: "10.60.1.20",
    }
  );
  const res6 = await unsubscribePostHandler(req6);
  const data6 = await res6.json();

  const sub6After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub6.id },
  });
  const activity6 = await prisma.subscriberActivity.findFirst({
    where: { subscriberId: sub6.id },
  });

  const passed6 =
    res6.status === 200 &&
    data6.code === "UNSUBSCRIBED" &&
    sub6After?.status === SubscriberStatus.UNSUBSCRIBED &&
    sub6After?.unsubscribedAt !== null &&
    activity6?.action === "UNSUBSCRIBED_ONE_CLICK";

  results.push({
    scenario: 6,
    name: "RFC 8058 one-click POST accepts required form payload and transitions subscriber cleanly",
    passed: passed6,
    details: {
      status: res6.status,
      code: data6.code,
      subStatus: sub6After?.status,
      action: activity6?.action,
    },
  });

  const req7 = createRequest(
    `http://localhost:3000/api/newsletter/unsubscribe?token=${unsubToken6}`,
    "POST",
    "List-Unsubscribe=One-Click",
    {
      contentType: "application/x-www-form-urlencoded",
      ip: "10.60.1.21",
    }
  );
  const res7 = await unsubscribePostHandler(req7);
  const data7 = await res7.json();

  const sub6AfterSecond = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub6.id },
  });

  const passed7 =
    res7.status === 200 &&
    data7.code === "ALREADY_UNSUBSCRIBED" &&
    data7.success === true &&
    sub6AfterSecond?.status === SubscriberStatus.UNSUBSCRIBED;

  results.push({
    scenario: 7,
    name: "Repeated RFC 8058 one-click POST behaves idempotently without state corruption",
    passed: passed7,
    details: {
      status: res7.status,
      code: data7.code,
      success: data7.success,
      subStatus: sub6AfterSecond?.status,
    },
  });

  const email8 = "audit.typeisolation@audit-phase641.org";
  const sub8 = await prisma.newsletterSubscriber.create({
    data: {
      email: email8,
      normalizedEmail: email8,
      status: SubscriberStatus.PENDING_VERIFICATION,
    },
  });
  const { rawToken: unsubToken8 } = await createUnsubscribeToken(sub8.id);

  const previewReq8 = createRequest(
    "http://localhost:3000/api/newsletter/verify",
    "POST",
    { token: unsubToken8, action: "preview" },
    { ip: "10.60.1.30" }
  );
  const previewRes8 = await verifyPostHandler(previewReq8);
  const previewData8 = await previewRes8.json();

  const confirmReq8 = createRequest(
    "http://localhost:3000/api/newsletter/verify",
    "POST",
    { token: unsubToken8, action: "confirm" },
    { ip: "10.60.1.31" }
  );
  const confirmRes8 = await verifyPostHandler(confirmReq8);
  const confirmData8 = await confirmRes8.json();

  const sub8After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub8.id },
  });

  const passed8 =
    previewRes8.status === 400 &&
    previewData8.valid === false &&
    previewData8.state === "INVALID" &&
    confirmRes8.status === 400 &&
    confirmData8.code === "INVALID_TOKEN" &&
    sub8After?.status === SubscriberStatus.PENDING_VERIFICATION;

  results.push({
    scenario: 8,
    name: "Unsubscribe tokens strictly cannot activate subscribers or execute double opt-in verification",
    passed: passed8,
    details: {
      previewStatus: previewRes8.status,
      previewState: previewData8.state,
      confirmStatus: confirmRes8.status,
      confirmCode: confirmData8.code,
      subStatus: sub8After?.status,
    },
  });

  const email9 = "audit.suppression@audit-phase641.org";
  const sub9 = await prisma.newsletterSubscriber.create({
    data: {
      email: email9,
      normalizedEmail: email9,
      status: SubscriberStatus.SUPPRESSED,
      suppressedAt: new Date(),
      suppressionReason: "Permanent administrative compliance lock.",
    },
  });
  const { rawToken: unsubToken9 } = await createUnsubscribeToken(sub9.id);

  const req9 = createRequest(
    `http://localhost:3000/api/newsletter/unsubscribe?token=${unsubToken9}`,
    "POST",
    "List-Unsubscribe=One-Click",
    {
      contentType: "application/x-www-form-urlencoded",
      ip: "10.60.1.40",
    }
  );
  const res9 = await unsubscribePostHandler(req9);
  const data9 = await res9.json();

  const sub9After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub9.id },
  });

  const passed9 =
    res9.status === 400 &&
    data9.code === "SUBSCRIBER_SUPPRESSED" &&
    sub9After?.status === SubscriberStatus.SUPPRESSED &&
    sub9After?.suppressionReason === "Permanent administrative compliance lock.";

  results.push({
    scenario: 9,
    name: "Unsubscribe tokens cannot bypass or modify suppressed subscriber state",
    passed: passed9,
    details: {
      status: res9.status,
      code: data9.code,
      subStatus: sub9After?.status,
      suppressionReason: sub9After?.suppressionReason,
    },
  });

  const email10 = "audit.transactional@audit-phase641.org";
  const sub10 = await prisma.newsletterSubscriber.create({
    data: {
      email: email10,
      normalizedEmail: email10,
      status: SubscriberStatus.UNSUBSCRIBED,
      unsubscribedAt: new Date(),
    },
  });

  const ackKey = buildEventIdempotencyKey("audit-ack", email10);
  const ackRecord = await enqueueEmail({
    recipientEmail: email10,
    subject: "AIPP Inquiry Received | REF-AUDIT-10-ACK",
    textBody: "Your research submission has been registered.",
    category: "INQUIRY_ACKNOWLEDGEMENT",
    idempotencyKey: ackKey,
  });

  const replyKey = buildEventIdempotencyKey("audit-reply", email10);
  const replyRecord = await enqueueEmail({
    recipientEmail: email10,
    subject: "AIPP Executive Response | REF-AUDIT-10-REPLY",
    textBody: "Official analysis and feedback on your inquiry.",
    category: "INQUIRY_REPLY",
    idempotencyKey: replyKey,
  });

  await prisma.emailOutbox.update({
    where: { id: ackRecord.email.id },
    data: { scheduledAt: new Date("1960-01-01T00:00:00Z") },
  });
  await prisma.emailOutbox.update({
    where: { id: replyRecord.email.id },
    data: { scheduledAt: new Date("1960-01-01T00:00:01Z") },
  });

  const mockTransporter: Transporter = {
    sendMail: async () => ({
      messageId: "<audit-delivery-250@aipp.org.pk>",
      response: "250 2.0.0 OK: Delivered",
    }),
  } as unknown as Transporter;

  const workerResult = await processEmailOutboxBatch({
    batchSize: 2,
    customTransporter: mockTransporter,
    sendTimeoutMs: 5000,
    maxExecutionSeconds: 45,
  });

  const ackAfter = await prisma.emailOutbox.findUnique({
    where: { id: ackRecord.email.id },
  });
  const replyAfter = await prisma.emailOutbox.findUnique({
    where: { id: replyRecord.email.id },
  });

  const passed10 =
    workerResult.succeeded >= 2 &&
    ackAfter?.status === EmailStatus.ACCEPTED_BY_SMTP &&
    replyAfter?.status === EmailStatus.ACCEPTED_BY_SMTP;

  results.push({
    scenario: 10,
    name: "Existing inquiry acknowledgement and reply workflows remain completely unaffected by newsletter unsubscribe status",
    passed: passed10,
    details: {
      succeeded: workerResult.succeeded,
      ackStatus: ackAfter?.status,
      replyStatus: replyAfter?.status,
      recipientStatus: sub10.status,
    },
  });

  const allPassed = results.every((r) => r.passed);
  console.log(JSON.stringify({ totalTests: results.length, allPassed, results }, null, 2));

  if (!allPassed) {
    process.exitCode = 1;
  }
  } finally {
    await prisma.subscriberActivity.deleteMany({
      where: { subscriber: { normalizedEmail: { endsWith: "@audit-phase641.org" } } },
    }).catch(() => {});
    await prisma.newsletterConsent.deleteMany({
      where: { subscriber: { normalizedEmail: { endsWith: "@audit-phase641.org" } } },
    }).catch(() => {});
    await prisma.newsletterSubscriptionToken.deleteMany({
      where: { subscriber: { normalizedEmail: { endsWith: "@audit-phase641.org" } } },
    }).catch(() => {});
    await prisma.newsletterSubscriber.deleteMany({
      where: { normalizedEmail: { endsWith: "@audit-phase641.org" } },
    }).catch(() => {});
    await prisma.emailOutbox.deleteMany({
      where: { recipientEmail: { endsWith: "@audit-phase641.org" } },
    }).catch(() => {});
    await prisma.$disconnect();
  }
}

runPhase641AuditTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});

