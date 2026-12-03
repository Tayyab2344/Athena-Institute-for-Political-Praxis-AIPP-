import { SubscriberStatus, SubscriptionTokenType } from "@prisma/client";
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
  const ip = options.ip ?? "10.40.1.1";
  const headers: Record<string, string> = {
    Host: "localhost:3000",
    Origin: origin,
    "x-forwarded-for": ip,
    "user-agent": "AIPP-Phase-6-2-1-Hardening-Test-Harness",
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

async function runHardeningTests() {
  establishRehearsalDatabaseEnv();
  const [
    { POST: subscribeHandler },
    { GET: verifyGetHandler, POST: verifyPostHandler },
    { POST: resendHandler },
    { prisma },
    tokensMod,
    { renderNewsletterVerificationEmail },
  ] = await Promise.all([
    import("../src/app/api/newsletter/subscribe/route"),
    import("../src/app/api/newsletter/verify/route"),
    import("../src/app/api/newsletter/resend-verification/route"),
    import("../src/lib/prisma"),
    import("../src/lib/newsletter/tokens"),
    import("../src/lib/email/templates/newsletter-verification"),
  ]);
  const { generateVerificationToken, hashVerificationToken } = tokensMod;

  try {
    await prisma.subscriberActivity.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@hardening-test.org" } } },
  });
  await prisma.newsletterConsent.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@hardening-test.org" } } },
  });
  await prisma.newsletterSubscriptionToken.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@hardening-test.org" } } },
  });
  await prisma.newsletterSubscriber.deleteMany({
    where: { normalizedEmail: { endsWith: "@hardening-test.org" } },
  });
  await prisma.emailOutbox.deleteMany({
    where: { recipientEmail: { endsWith: "@hardening-test.org" } },
  });
  await prisma.rateLimitRecord.deleteMany({
    where: { keyHash: { not: "" } },
  });

  const rawToken1 = generateVerificationToken();
  const emailContent1 = renderNewsletterVerificationEmail({
    recipientEmail: "reader@hardening-test.org",
    rawToken: rawToken1,
    baseUrl: "https://aipp.org",
  });

  const hasFragmentInText = emailContent1.textBody.includes(`https://aipp.org/newsletter/verify#token=${rawToken1}`);
  const hasFragmentInHtml = emailContent1.htmlBody.includes(`https://aipp.org/newsletter/verify#token=${rawToken1}`);
  const hasQueryInText = emailContent1.textBody.includes("/newsletter/verify?token=");
  const hasQueryInHtml = emailContent1.htmlBody.includes("/newsletter/verify?token=");

  const passed1 = hasFragmentInText && hasFragmentInHtml && !hasQueryInText && !hasQueryInHtml;
  results.push({
    scenario: 1,
    name: "Verification tokens are emitted as URL fragments and never in GET query strings",
    passed: passed1,
    details: {
      hasFragmentInText,
      hasFragmentInHtml,
      hasQueryInText,
      hasQueryInHtml,
    },
  });

  const email2 = "subscriber.preview@hardening-test.org";
  const req2 = createRequest(
    "http://localhost:3000/api/newsletter/subscribe",
    "POST",
    { email: email2, consent: true, source: "FOOTER" },
    { ip: "10.40.1.201" }
  );
  const res2 = await subscribeHandler(req2);
  const outbox2 = await prisma.emailOutbox.findFirst({
    where: { recipientEmail: email2, category: "NEWSLETTER_VERIFICATION" },
  });

  const match2 = outbox2?.htmlBody?.match(/#token=([0-9a-fA-F]{64})/);
  const rawToken2 = match2 ? match2[1] : null;

  const passed2 = res2.status === 200 && rawToken2 !== null && rawToken2.length === 64;
  results.push({
    scenario: 2,
    name: "New subscription intake enqueues verification email carrying URL fragment token",
    passed: passed2,
    details: {
      status: res2.status,
      tokenExtracted: rawToken2 !== null,
      tokenLength: rawToken2?.length,
    },
  });

  const req3 = createRequest(
    "http://localhost:3000/api/newsletter/verify",
    "POST",
    { token: rawToken2, action: "preview" },
    { ip: "10.40.1.203" }
  );
  const res3 = await verifyPostHandler(req3);
  const data3 = await res3.json();

  const sub2 = await prisma.newsletterSubscriber.findUnique({
    where: { normalizedEmail: email2 },
    include: { tokens: true, activities: true },
  });

  const passed3 =
    res3.status === 200 &&
    data3.valid === true &&
    data3.state === "READY" &&
    data3.obfuscatedEmail?.includes("@hardening-test.org") &&
    sub2 !== null &&
    sub2.status === SubscriberStatus.PENDING_VERIFICATION &&
    sub2.tokens[0].usedAt === null;

  results.push({
    scenario: 3,
    name: "POST preview inspection returns token state without consuming token or activating subscriber",
    passed: passed3,
    details: {
      status: res3.status,
      valid: data3.valid,
      state: data3.state,
      tokenUsedAt: sub2?.tokens[0].usedAt,
      subscriberStatus: sub2?.status,
    },
  });

  const req4 = createRequest(
    "http://localhost:3000/api/newsletter/verify",
    "POST",
    { token: rawToken2, action: "confirm" },
    { ip: "10.40.1.204" }
  );
  const res4 = await verifyPostHandler(req4);
  const data4 = await res4.json();

  const sub2AfterConfirm = await prisma.newsletterSubscriber.findUnique({
    where: { normalizedEmail: email2 },
    include: { tokens: true, activities: true },
  });

  const passed4 =
    res4.status === 200 &&
    data4.success === true &&
    data4.code === "VERIFIED" &&
    sub2AfterConfirm !== null &&
    sub2AfterConfirm.status === SubscriberStatus.ACTIVE &&
    sub2AfterConfirm.verifiedAt !== null &&
    sub2AfterConfirm.tokens[0].usedAt !== null &&
    sub2AfterConfirm.activities.some((a) => a.action === "SUBSCRIPTION_VERIFIED");

  results.push({
    scenario: 4,
    name: "POST confirmation explicitly activates subscriber and records timestamp",
    passed: passed4,
    details: {
      status: res4.status,
      code: data4.code,
      subscriberStatus: sub2AfterConfirm?.status,
      tokenUsedAt: sub2AfterConfirm?.tokens[0].usedAt !== null,
    },
  });

  const email5 = "concurrent.hardening@hardening-test.org";
  const rawToken5 = generateVerificationToken();
  await prisma.newsletterSubscriber.create({
    data: {
      email: email5,
      normalizedEmail: email5,
      status: SubscriberStatus.PENDING_VERIFICATION,
      tokens: {
        create: {
          tokenHash: hashVerificationToken(rawToken5),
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
      { token: rawToken5, action: "confirm" },
      { ip: `10.40.1.${210 + i}` }
    )
  );
  const concurrentResponses = await Promise.all(
    concurrentRequests.map((req) => verifyPostHandler(req))
  );
  const concurrentBodies = await Promise.all(
    concurrentResponses.map((r) => r.json())
  );

  const verifiedCount = concurrentBodies.filter((b) => b.code === "VERIFIED").length;
  const sub5 = await prisma.newsletterSubscriber.findUnique({
    where: { normalizedEmail: email5 },
    include: { activities: true },
  });

  const passed5 =
    verifiedCount === 1 &&
    sub5?.status === SubscriberStatus.ACTIVE &&
    sub5?.activities.filter((a) => a.action === "SUBSCRIPTION_VERIFIED").length === 1;

  results.push({
    scenario: 5,
    name: "Concurrent POST confirmation calls atomically allow single activation",
    passed: passed5,
    details: {
      verifiedCount,
      totalRequests: concurrentRequests.length,
      subscriberStatus: sub5?.status,
    },
  });

  const email6 = "expired.hardening@hardening-test.org";
  const rawToken6 = generateVerificationToken();
  await prisma.newsletterSubscriber.create({
    data: {
      email: email6,
      normalizedEmail: email6,
      status: SubscriberStatus.PENDING_VERIFICATION,
      tokens: {
        create: {
          tokenHash: hashVerificationToken(rawToken6),
          type: SubscriptionTokenType.VERIFICATION,
          expiresAt: new Date(Date.now() - 3600000),
        },
      },
    },
  });

  const req6Preview = createRequest(
    "http://localhost:3000/api/newsletter/verify",
    "POST",
    { token: rawToken6, action: "preview" },
    { ip: "10.40.1.220" }
  );
  const res6Preview = await verifyPostHandler(req6Preview);
  const data6Preview = await res6Preview.json();

  const req6Confirm = createRequest(
    "http://localhost:3000/api/newsletter/verify",
    "POST",
    { token: rawToken6, action: "confirm" },
    { ip: "10.40.1.221" }
  );
  const res6Confirm = await verifyPostHandler(req6Confirm);
  const data6Confirm = await res6Confirm.json();

  const passed6 =
    res6Preview.status === 400 &&
    data6Preview.state === "EXPIRED" &&
    res6Confirm.status === 410 &&
    data6Confirm.code === "TOKEN_EXPIRED";

  results.push({
    scenario: 6,
    name: "Expired token safely returns EXPIRED on preview and rejects activation on confirmation",
    passed: passed6,
    details: {
      previewStatus: res6Preview.status,
      previewState: data6Preview.state,
      confirmStatus: res6Confirm.status,
      confirmCode: data6Confirm.code,
    },
  });

  const sub2Activities = await prisma.subscriberActivity.findMany({
    where: { subscriber: { normalizedEmail: email2 } },
  });
  const sub5Activities = await prisma.subscriberActivity.findMany({
    where: { subscriber: { normalizedEmail: email5 } },
  });

  const allActivityDetails = [...sub2Activities, ...sub5Activities]
    .map((a) => a.details)
    .filter((d): d is string => Boolean(d));
  const leakedRawToken2 = allActivityDetails.some((d) => d.includes(rawToken2!));
  const leakedRawToken5 = allActivityDetails.some((d) => d.includes(rawToken5));

  const tokensInDb = await prisma.newsletterSubscriptionToken.findMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@hardening-test.org" } } },
  });
  const rawTokenFoundInDb = tokensInDb.some(
    (t) => t.tokenHash === rawToken2 || t.tokenHash === rawToken5
  );

  const passed7 = !leakedRawToken2 && !leakedRawToken5 && !rawTokenFoundInDb;
  results.push({
    scenario: 7,
    name: "Raw tokens are never persisted in database or stored in activity details",
    passed: passed7,
    details: {
      leakedRawToken2,
      leakedRawToken5,
      rawTokenFoundInDb,
      totalActivityRecordsChecked: allActivityDetails.length,
    },
  });

  const headersPostPreview = res3.headers;
  const headersPostConfirm = res4.headers;

  const reqResendHeaders = createRequest(
    "http://localhost:3000/api/newsletter/resend-verification",
    "POST",
    { email: email2 },
    { ip: "10.40.1.230" }
  );
  const resResendHeaders = await resendHandler(reqResendHeaders);

  const checkHeaders = (h: Headers) => {
    const cacheControl = h.get("cache-control") || "";
    const referrerPolicy = h.get("referrer-policy") || "";
    const robotsTag = h.get("x-robots-tag") || "";
    return {
      hasNoStore: cacheControl.includes("no-store"),
      hasNoReferrer: referrerPolicy.includes("no-referrer"),
      hasNoRobots: robotsTag.includes("noindex") && robotsTag.includes("nofollow"),
    };
  };

  const previewH = checkHeaders(headersPostPreview);
  const confirmH = checkHeaders(headersPostConfirm);
  const resendH = checkHeaders(resResendHeaders.headers);

  const passed8 =
    previewH.hasNoStore &&
    previewH.hasNoReferrer &&
    previewH.hasNoRobots &&
    confirmH.hasNoStore &&
    confirmH.hasNoReferrer &&
    confirmH.hasNoRobots &&
    resendH.hasNoStore &&
    resendH.hasNoReferrer &&
    resendH.hasNoRobots;

  results.push({
    scenario: 8,
    name: "HTTP security headers (no-store, no-referrer, noindex nofollow) present on all verification routes",
    passed: passed8,
    details: {
      previewHeaders: previewH,
      confirmHeaders: confirmH,
      resendHeaders: resendH,
    },
  });

  const email9 = "get.preview.scanner@hardening-test.org";
  const rawToken9 = generateVerificationToken();
  const sub9 = await prisma.newsletterSubscriber.create({
    data: {
      email: email9,
      normalizedEmail: email9,
      status: SubscriberStatus.PENDING_VERIFICATION,
      tokens: {
        create: {
          tokenHash: hashVerificationToken(rawToken9),
          type: SubscriptionTokenType.VERIFICATION,
          expiresAt: new Date(Date.now() + 86400000),
        },
      },
    },
    include: { tokens: true },
  });

  const req9 = createRequest(
    `http://localhost:3000/api/newsletter/verify?token=${rawToken9}`,
    "GET",
    undefined,
    { ip: "10.40.1.240" }
  );
  const res9 = await verifyGetHandler(req9);
  const data9 = await res9.json();

  const token9After = await prisma.newsletterSubscriptionToken.findUnique({
    where: { id: sub9.tokens[0].id },
  });
  const sub9After = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub9.id },
  });

  const passed9 =
    res9.status === 405 &&
    data9.error?.includes("GET query parameters") &&
    token9After?.usedAt === null &&
    sub9After?.status === SubscriberStatus.PENDING_VERIFICATION;

  results.push({
    scenario: 9,
    name: "GET requests with query parameters are rejected and never mutate database or consume tokens",
    passed: passed9,
    details: {
      status: res9.status,
      error: data9.error,
      tokenUsedAt: token9After?.usedAt,
      subscriberStatus: sub9After?.status,
    },
  });

  const email10 = "nonexistent.user@hardening-test.org";
  const req10 = createRequest(
    "http://localhost:3000/api/newsletter/resend-verification",
    "POST",
    { email: email10 },
    { ip: "10.40.1.250" }
  );
  const res10 = await resendHandler(req10);
  const data10 = await res10.json();

  const outboxCount10 = await prisma.emailOutbox.count({
    where: { recipientEmail: email10 },
  });

  const passed10 =
    res10.status === 200 &&
    data10.success === true &&
    data10.message.includes("If this email address is registered") &&
    outboxCount10 === 0;

  results.push({
    scenario: 10,
    name: "Resend endpoint returns anti-enumeration generic response without dispatching email",
    passed: passed10,
    details: {
      status: res10.status,
      message: data10.message,
      outboxCount: outboxCount10,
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

runHardeningTests()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
