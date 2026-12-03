import { SubscriberStatus } from "@prisma/client";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

interface TestResult {
  scenario: number;
  name: string;
  passed: boolean;
  details: Record<string, unknown>;
}

const results: TestResult[] = [];

function createRequest(
  body: unknown,
  options: { origin?: string; ip?: string } = {}
): Request {
  const origin = options.origin ?? "http://localhost:3000";
  const ip = options.ip ?? "10.10.1.1";
  return new Request("http://localhost:3000/api/newsletter/subscribe", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Host: "localhost:3000",
      Origin: origin,
      "x-forwarded-for": ip,
      "user-agent": "AIPP-Phase-6-1-Automated-Test-Harness",
      referer: "http://localhost:3000/",
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function runTests() {
  establishRehearsalDatabaseEnv();
  const [{ POST: subscribeHandler }, { prisma }] = await Promise.all([
    import("../src/app/api/newsletter/subscribe/route"),
    import("../src/lib/prisma"),
  ]);

  try {
    await prisma.subscriberActivity.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@aipp-test.org" } } },
  });
  await prisma.newsletterConsent.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@aipp-test.org" } } },
  });
  await prisma.newsletterSubscriptionToken.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@aipp-test.org" } } },
  });
  await prisma.newsletterSubscriber.deleteMany({
    where: { normalizedEmail: { endsWith: "@aipp-test.org" } },
  });
  await prisma.rateLimitRecord.deleteMany({
    where: { keyHash: { not: "" } },
  });

  const initialOutboxCount = await prisma.emailOutbox.count();

  const req1 = createRequest(
    {
      email: "ambassador.sarah@aipp-test.org",
      consent: true,
      source: "FOOTER",
    },
    { ip: "10.10.1.1" }
  );
  const res1 = await subscribeHandler(req1);
  const data1 = await res1.json();
  const sub1 = await prisma.newsletterSubscriber.findUnique({
    where: { normalizedEmail: "ambassador.sarah@aipp-test.org" },
    include: { consents: true, activities: true },
  });
  const passed1 =
    res1.status === 200 &&
    data1.success === true &&
    sub1 !== null &&
    sub1.status === SubscriberStatus.PENDING_VERIFICATION &&
    sub1.consents.length === 1 &&
    sub1.activities.length === 1 &&
    sub1.activities[0].action === "SUBSCRIPTION_REQUESTED";
  results.push({
    scenario: 1,
    name: "Valid subscription intake",
    passed: passed1,
    details: { status: res1.status, subId: sub1?.id, consents: sub1?.consents.length },
  });

  const req2 = createRequest(
    {
      consent: true,
      source: "FOOTER",
    },
    { ip: "10.10.1.2" }
  );
  const res2 = await subscribeHandler(req2);
  const data2 = await res2.json();
  const passed2 = res2.status === 400 && typeof data2.error === "string";
  results.push({
    scenario: 2,
    name: "Missing email validation",
    passed: passed2,
    details: { status: res2.status, error: data2.error },
  });

  const req3 = createRequest(
    {
      email: "not-a-valid-email",
      consent: true,
      source: "FOOTER",
    },
    { ip: "10.10.1.3" }
  );
  const res3 = await subscribeHandler(req3);
  const data3 = await res3.json();
  const passed3 = res3.status === 400 && typeof data3.error === "string";
  results.push({
    scenario: 3,
    name: "Invalid email validation",
    passed: passed3,
    details: { status: res3.status, error: data3.error },
  });

  const req4 = createRequest(
    {
      email: "noconsent@aipp-test.org",
      consent: false,
      source: "FOOTER",
    },
    { ip: "10.10.1.4" }
  );
  const res4 = await subscribeHandler(req4);
  const data4 = await res4.json();
  const passed4 = res4.status === 400 && typeof data4.error === "string";
  results.push({
    scenario: 4,
    name: "Missing consent validation",
    passed: passed4,
    details: { status: res4.status, error: data4.error },
  });

  const req5 = createRequest(
    {
      email: "ambassador.sarah@aipp-test.org",
      consent: true,
      source: "FOOTER",
    },
    { ip: "10.10.1.5" }
  );
  const res5 = await subscribeHandler(req5);
  const data5 = await res5.json();
  const totalSub5 = await prisma.newsletterSubscriber.count({
    where: { normalizedEmail: "ambassador.sarah@aipp-test.org" },
  });
  const activities5 = await prisma.subscriberActivity.findMany({
    where: { subscriber: { normalizedEmail: "ambassador.sarah@aipp-test.org" } },
  });
  const passed5 =
    res5.status === 200 &&
    data5.success === true &&
    totalSub5 === 1 &&
    activities5.some((a) => a.action === "SUBSCRIPTION_REQUEST_REPEATED");
  results.push({
    scenario: 5,
    name: "Duplicate subscription handling",
    passed: passed5,
    details: { status: res5.status, totalSub: totalSub5, activitiesCount: activities5.length },
  });

  const req6 = createRequest(
    {
      email: "AMBASSADOR.SARAH@AIPP-TEST.ORG",
      consent: true,
      source: "RESEARCH_PORTAL",
    },
    { ip: "10.10.1.6" }
  );
  const res6 = await subscribeHandler(req6);
  const data6 = await res6.json();
  const totalSub6 = await prisma.newsletterSubscriber.count({
    where: { normalizedEmail: "ambassador.sarah@aipp-test.org" },
  });
  const passed6 = res6.status === 200 && data6.success === true && totalSub6 === 1;
  results.push({
    scenario: 6,
    name: "Case-insensitive duplicate prevention",
    passed: passed6,
    details: { status: res6.status, totalSub: totalSub6 },
  });

  const concurrentEmail = "concurrent.fellow@aipp-test.org";
  const concurrentRequests = Array.from({ length: 5 }).map((_, idx) =>
    subscribeHandler(
      createRequest(
        {
          email: concurrentEmail,
          consent: true,
          source: "FOOTER",
        },
        { ip: `10.10.7.${idx + 1}` }
      )
    )
  );
  const concurrentResponses = await Promise.all(concurrentRequests);
  const totalSub7 = await prisma.newsletterSubscriber.count({
    where: { normalizedEmail: concurrentEmail },
  });
  const all200 = concurrentResponses.every((r) => r.status === 200);
  const passed7 = all200 && totalSub7 === 1;
  results.push({
    scenario: 7,
    name: "Concurrent duplicate requests",
    passed: passed7,
    details: { all200, totalSub: totalSub7, responsesCount: concurrentResponses.length },
  });

  const activeEmail = "active.scholar@aipp-test.org";
  const activeSub = await prisma.newsletterSubscriber.create({
    data: {
      email: activeEmail,
      normalizedEmail: activeEmail,
      status: SubscriberStatus.ACTIVE,
      verifiedAt: new Date(),
    },
  });
  const req8 = createRequest(
    {
      email: activeEmail,
      consent: true,
      source: "FOOTER",
    },
    { ip: "10.10.1.8" }
  );
  const res8 = await subscribeHandler(req8);
  const data8 = await res8.json();
  const subAfter8 = await prisma.newsletterSubscriber.findUnique({
    where: { id: activeSub.id },
    include: { activities: true },
  });
  const passed8 =
    res8.status === 200 &&
    data8.success === true &&
    subAfter8?.status === SubscriberStatus.ACTIVE &&
    subAfter8?.activities.some((a) => a.action === "SUBSCRIPTION_ATTEMPTED_WHILE_ACTIVE");
  results.push({
    scenario: 8,
    name: "Existing active subscriber handling",
    passed: passed8,
    details: { status: res8.status, subStatus: subAfter8?.status },
  });

  const pendingEmail = "pending.researcher@aipp-test.org";
  const pendingSub = await prisma.newsletterSubscriber.create({
    data: {
      email: pendingEmail,
      normalizedEmail: pendingEmail,
      status: SubscriberStatus.PENDING_VERIFICATION,
    },
  });
  const req9 = createRequest(
    {
      email: pendingEmail,
      consent: true,
      source: "HOMEPAGE",
    },
    { ip: "10.10.1.9" }
  );
  const res9 = await subscribeHandler(req9);
  const subAfter9 = await prisma.newsletterSubscriber.findUnique({
    where: { id: pendingSub.id },
    include: { consents: true, activities: true },
  });
  const passed9 =
    res9.status === 200 &&
    subAfter9?.status === SubscriberStatus.PENDING_VERIFICATION &&
    subAfter9?.consents.length === 1 &&
    subAfter9?.activities.some((a) => a.action === "SUBSCRIPTION_REQUEST_REPEATED");
  results.push({
    scenario: 9,
    name: "Existing pending subscriber handling",
    passed: passed9,
    details: { status: res9.status, subStatus: subAfter9?.status, consents: subAfter9?.consents.length },
  });

  const unsubEmail = "unsub.diplomat@aipp-test.org";
  const unsubSub = await prisma.newsletterSubscriber.create({
    data: {
      email: unsubEmail,
      normalizedEmail: unsubEmail,
      status: SubscriberStatus.UNSUBSCRIBED,
      unsubscribedAt: new Date(),
    },
  });
  const req10 = createRequest(
    {
      email: unsubEmail,
      consent: true,
      source: "FOOTER",
    },
    { ip: "10.10.1.10" }
  );
  const res10 = await subscribeHandler(req10);
  const subAfter10 = await prisma.newsletterSubscriber.findUnique({
    where: { id: unsubSub.id },
    include: { consents: true, activities: true },
  });
  const passed10 =
    res10.status === 200 &&
    subAfter10?.status === SubscriberStatus.UNSUBSCRIBED &&
    subAfter10?.consents.length === 1 &&
    subAfter10?.activities.some((a) => a.action === "RESUBSCRIPTION_CONSENT_RECORDED");
  results.push({
    scenario: 10,
    name: "Previously unsubscribed subscriber requires fresh consent",
    passed: passed10,
    details: { status: res10.status, subStatus: subAfter10?.status, consents: subAfter10?.consents.length },
  });

  const suppressedEmail = "suppressed.actor@aipp-test.org";
  const suppressedSub = await prisma.newsletterSubscriber.create({
    data: {
      email: suppressedEmail,
      normalizedEmail: suppressedEmail,
      status: SubscriberStatus.SUPPRESSED,
      suppressedAt: new Date(),
      suppressionReason: "Automated hard bounce rate",
    },
  });
  const req11 = createRequest(
    {
      email: suppressedEmail,
      consent: true,
      source: "FOOTER",
    },
    { ip: "10.10.1.11" }
  );
  const res11 = await subscribeHandler(req11);
  const subAfter11 = await prisma.newsletterSubscriber.findUnique({
    where: { id: suppressedSub.id },
    include: { activities: true },
  });
  const passed11 =
    res11.status === 200 &&
    subAfter11?.status === SubscriberStatus.SUPPRESSED &&
    subAfter11?.activities.some((a) => a.action === "SUBSCRIPTION_ATTEMPTED_WHILE_SUPPRESSED");
  results.push({
    scenario: 11,
    name: "Suppressed subscriber status protection",
    passed: passed11,
    details: { status: res11.status, subStatus: subAfter11?.status },
  });

  const honeypotEmail = "honeypot.bot@aipp-test.org";
  const req12 = createRequest(
    {
      email: honeypotEmail,
      consent: true,
      source: "FOOTER",
      hp_organization: "MaliciousSpamCorp",
    },
    { ip: "10.10.1.12" }
  );
  const res12 = await subscribeHandler(req12);
  const subCount12 = await prisma.newsletterSubscriber.count({
    where: { normalizedEmail: honeypotEmail },
  });
  const passed12 = res12.status === 200 && subCount12 === 0;
  results.push({
    scenario: 12,
    name: "Honeypot trap catches bot submissions",
    passed: passed12,
    details: { status: res12.status, subCount: subCount12 },
  });

  const rateLimitIp = "203.0.113.199";
  let rateLimitEnforced = false;
  let rateLimitStatus = 0;
  let retryAfterHeader: string | null = null;
  for (let i = 1; i <= 12; i++) {
    const req = createRequest(
      {
        email: `ratelimit.${i}@aipp-test.org`,
        consent: true,
        source: "FOOTER",
      },
      { ip: rateLimitIp }
    );
    const res = await subscribeHandler(req);
    if (res.status === 429) {
      rateLimitEnforced = true;
      rateLimitStatus = res.status;
      retryAfterHeader = res.headers.get("Retry-After");
      break;
    }
  }
  const passed13 = rateLimitEnforced && rateLimitStatus === 429 && retryAfterHeader !== null;
  results.push({
    scenario: 13,
    name: "Rate limit enforcement",
    passed: passed13,
    details: { rateLimitEnforced, rateLimitStatus, retryAfter: retryAfterHeader },
  });

  const req14 = createRequest(
    {
      email: "csrf.test@aipp-test.org",
      consent: true,
      source: "FOOTER",
    },
    { origin: "https://unauthorized-cross-site-attacker.com", ip: "10.10.1.14" }
  );
  const res14 = await subscribeHandler(req14);
  const subCount14 = await prisma.newsletterSubscriber.count({
    where: { normalizedEmail: "csrf.test@aipp-test.org" },
  });
  const passed14 = res14.status === 403 && subCount14 === 0;
  results.push({
    scenario: 14,
    name: "Request origin validation (CSRF defense)",
    passed: passed14,
    details: { status: res14.status, subCount: subCount14 },
  });

  const rollbackEmail = "rollback.test@aipp-test.org";
  let rollbackErrorCaught = false;
  try {
    await prisma.$transaction(async (tx) => {
      await tx.newsletterSubscriber.create({
        data: {
          email: rollbackEmail,
          normalizedEmail: rollbackEmail,
          status: SubscriberStatus.PENDING_VERIFICATION,
        },
      });
      throw new Error("Simulated transactional failure during consent persistence");
    });
  } catch {
    rollbackErrorCaught = true;
  }
  const subCount15 = await prisma.newsletterSubscriber.count({
    where: { normalizedEmail: rollbackEmail },
  });
  const passed15 = rollbackErrorCaught && subCount15 === 0;
  results.push({
    scenario: 15,
    name: "Database transaction atomic rollback",
    passed: passed15,
    details: { rollbackErrorCaught, subCount: subCount15 },
  });

  const finalOutboxCount = await prisma.emailOutbox.count();
  const outboxEmailsCreated = finalOutboxCount - initialOutboxCount;
  const zeroOutboxVerified = outboxEmailsCreated === 0;

  const allPassed = results.every((r) => r.passed);
  console.log(
    JSON.stringify(
      {
        totalTests: results.length,
        allPassed,
        zeroOutboxVerified,
        outboxEmailsCreated,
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
    await prisma.$disconnect();
  }
}

runTests()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
