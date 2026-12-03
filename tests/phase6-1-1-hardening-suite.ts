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
  body: unknown,
  options: { origin?: string; ip?: string } = {}
): Request {
  const origin = options.origin ?? "http://localhost:3000";
  const ip = options.ip ?? "10.20.1.1";
  return new Request("http://localhost:3000/api/newsletter/subscribe", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Host: "localhost:3000",
      Origin: origin,
      "x-forwarded-for": ip,
      "user-agent": "AIPP-Phase-6-1-1-Hardening-Test-Harness",
      referer: "http://localhost:3000/",
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function runHardeningTests() {
  establishRehearsalDatabaseEnv();
  const [{ POST: subscribeHandler }, { prisma }, consentMod] = await Promise.all([
    import("../src/app/api/newsletter/subscribe/route"),
    import("../src/lib/prisma"),
    import("../src/lib/newsletter/consent"),
  ]);
  const {
    CANONICAL_CONSENT_TEXT,
    CANONICAL_POLICY_VERSION,
    generateAnonymizedEmail,
  } = consentMod;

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
  await prisma.subscriberActivity.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@deleted.local" } } },
  });
  await prisma.newsletterConsent.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@deleted.local" } } },
  });
  await prisma.newsletterSubscriptionToken.deleteMany({
    where: { subscriber: { normalizedEmail: { endsWith: "@deleted.local" } } },
  });
  await prisma.newsletterSubscriber.deleteMany({
    where: { normalizedEmail: { endsWith: "@deleted.local" } },
  });
  await prisma.rateLimitRecord.deleteMany({
    where: { keyHash: { not: "" } },
  });

  const initialOutboxCount = await prisma.emailOutbox.count();

  const req1 = createRequest(
    {
      email: "fk-test@hardening-test.org",
      consent: true,
      source: "FOOTER",
    },
    { ip: "10.20.1.101" }
  );
  const res1 = await subscribeHandler(req1);
  const data1 = await res1.json();
  const sub1 = await prisma.newsletterSubscriber.findUnique({
    where: { normalizedEmail: "fk-test@hardening-test.org" },
    include: { consents: true, activities: true },
  });

  let deleteFailedDueToFk = false;
  let deleteErrorMessage = "";
  if (sub1) {
    try {
      await prisma.newsletterSubscriber.delete({
        where: { id: sub1.id },
      });
    } catch (err: unknown) {
      deleteFailedDueToFk = true;
      deleteErrorMessage = String(err);
    }
  }

  const subStillExists1 = await prisma.newsletterSubscriber.findUnique({
    where: { id: sub1?.id },
  });
  const passed1 =
    res1.status === 200 &&
    data1.success === true &&
    deleteFailedDueToFk &&
    (deleteErrorMessage.includes("violates RESTRICT") || deleteErrorMessage.includes("23001")) &&
    subStillExists1 !== null;
  results.push({
    scenario: 1,
    name: "Foreign-key RESTRICT prevents hard cascade deletion when consent/activity records exist",
    passed: passed1,
    details: {
      status: res1.status,
      deleteFailedDueToFk,
      isRestrictViolation: deleteErrorMessage.includes("violates RESTRICT"),
      subPreserved: subStillExists1 !== null,
    },
  });

  const req2 = createRequest(
    {
      email: "anonymize-target@hardening-test.org",
      consent: true,
      source: "FOOTER",
    },
    { ip: "10.20.1.102" }
  );
  await subscribeHandler(req2);
  const sub2 = await prisma.newsletterSubscriber.findUnique({
    where: { normalizedEmail: "anonymize-target@hardening-test.org" },
    include: { consents: true, activities: true, tokens: true },
  });

  let passed2 = false;
  if (sub2) {
    const anonymizedEmail = generateAnonymizedEmail(sub2.id);
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      await tx.newsletterSubscriber.update({
        where: { id: sub2.id },
        data: {
          email: anonymizedEmail,
          normalizedEmail: anonymizedEmail,
          status: SubscriberStatus.UNSUBSCRIBED,
          deletedAt: now,
          anonymizedAt: now,
        },
      });
      await tx.newsletterSubscriptionToken.deleteMany({
        where: { subscriberId: sub2.id },
      });
      await tx.subscriberActivity.create({
        data: {
          subscriberId: sub2.id,
          action: "SUBSCRIBER_ANONYMIZED_AND_SOFT_DELETED",
          details: JSON.stringify({
            previousEmailHash: "sha256-mock-hash",
            anonymizedAt: now.toISOString(),
          }),
        },
      });
    });

    const updatedSub2 = await prisma.newsletterSubscriber.findUnique({
      where: { id: sub2.id },
      include: { consents: true, activities: true, tokens: true },
    });

    passed2 =
      updatedSub2 !== null &&
      updatedSub2.email === anonymizedEmail &&
      updatedSub2.normalizedEmail === anonymizedEmail &&
      updatedSub2.deletedAt !== null &&
      updatedSub2.anonymizedAt !== null &&
      updatedSub2.status === SubscriberStatus.UNSUBSCRIBED &&
      updatedSub2.tokens.length === 0 &&
      updatedSub2.consents.length === 1 &&
      updatedSub2.activities.length === 2;
  }

  results.push({
    scenario: 2,
    name: "GDPR subscriber anonymization and soft-delete preserves consent and audit history",
    passed: passed2,
    details: { passed: passed2 },
  });

  const req3 = createRequest(
    {
      email: "tamper-attempt@hardening-test.org",
      consent: true,
      consentText: "I only consent to receive cat memes and zero marketing.",
      policyVersion: "v999.9-hacked",
      source: "FOOTER",
    },
    { ip: "10.20.1.103" }
  );
  const res3 = await subscribeHandler(req3);
  const data3 = await res3.json();
  const sub3 = await prisma.newsletterSubscriber.findUnique({
    where: { normalizedEmail: "tamper-attempt@hardening-test.org" },
    include: { consents: true },
  });
  const consentRecord3 = sub3?.consents[0];
  const passed3 =
    res3.status === 200 &&
    data3.success === true &&
    consentRecord3 !== undefined &&
    consentRecord3.consentText === CANONICAL_CONSENT_TEXT &&
    consentRecord3.policyVersion === CANONICAL_POLICY_VERSION;
  results.push({
    scenario: 3,
    name: "Server overrides and ignores client-submitted consent wording and policy versions",
    passed: passed3,
    details: {
      persistedText: consentRecord3?.consentText,
      persistedVersion: consentRecord3?.policyVersion,
    },
  });

  const req4a = createRequest(
    {
      email: "no-consent@hardening-test.org",
      consent: false,
      source: "FOOTER",
    },
    { ip: "10.20.1.104" }
  );
  const res4a = await subscribeHandler(req4a);
  const data4a = await res4a.json();

  const req4b = createRequest(
    {
      email: "missing-consent@hardening-test.org",
      source: "FOOTER",
    },
    { ip: "10.20.1.105" }
  );
  const res4b = await subscribeHandler(req4b);
  const data4b = await res4b.json();

  const passed4 =
    res4a.status === 400 &&
    typeof data4a.error === "string" &&
    res4b.status === 400 &&
    typeof data4b.error === "string";
  results.push({
    scenario: 4,
    name: "Explicit consent is mandatory; false or missing consent is strictly rejected",
    passed: passed4,
    details: {
      falseConsentStatus: res4a.status,
      error4a: data4a.error,
      missingConsentStatus: res4b.status,
      error4b: data4b.error,
    },
  });

  const rateLimitIp = "198.51.100.77";
  const rateLimitResponses: number[] = [];
  let retryAfterValue: string | null = null;

  for (let i = 1; i <= 7; i++) {
    const req = createRequest(
      {
        email: `ratelimit-${i}@hardening-test.org`,
        consent: true,
        source: "FOOTER",
      },
      { ip: rateLimitIp }
    );
    const res = await subscribeHandler(req);
    rateLimitResponses.push(res.status);
    if (res.status === 429) {
      retryAfterValue = res.headers.get("Retry-After");
    }
  }

  const passed5 =
    rateLimitResponses.slice(0, 5).every((s) => s === 200) &&
    rateLimitResponses[5] === 429 &&
    rateLimitResponses[6] === 429 &&
    retryAfterValue !== null &&
    parseInt(retryAfterValue, 10) > 0;
  results.push({
    scenario: 5,
    name: "Rate limiting strictly enforces 5 requests per 10 minutes limit",
    passed: passed5,
    details: {
      responses: rateLimitResponses,
      retryAfter: retryAfterValue,
    },
  });

  const customPointsIp = "198.51.100.88";
  process.env.AIPP_NEWSLETTER_RATE_LIMIT_POINTS = "3";
  const customResponses: number[] = [];
  for (let i = 1; i <= 4; i++) {
    const req = createRequest(
      {
        email: `custom-rl-${i}@hardening-test.org`,
        consent: true,
        source: "FOOTER",
      },
      { ip: customPointsIp }
    );
    const res = await subscribeHandler(req);
    customResponses.push(res.status);
  }
  delete process.env.AIPP_NEWSLETTER_RATE_LIMIT_POINTS;

  const passed6 =
    customResponses[0] === 200 &&
    customResponses[1] === 200 &&
    customResponses[2] === 200 &&
    customResponses[3] === 429;
  results.push({
    scenario: 6,
    name: "Rate limiting points are configurable via AIPP_NEWSLETTER_RATE_LIMIT_POINTS",
    passed: passed6,
    details: {
      customResponses,
    },
  });

  const tokenSub = await prisma.newsletterSubscriber.create({
    data: {
      email: "token-cascade@hardening-test.org",
      normalizedEmail: "token-cascade@hardening-test.org",
      status: SubscriberStatus.PENDING_VERIFICATION,
      tokens: {
        create: {
          tokenHash: "test-hash-cascade-1234567890abcdef",
          type: SubscriptionTokenType.VERIFICATION,
          expiresAt: new Date(Date.now() + 86400000),
        },
      },
    },
    include: { tokens: true },
  });

  await prisma.newsletterSubscriber.delete({
    where: { id: tokenSub.id },
  });

  const orphanedTokens = await prisma.newsletterSubscriptionToken.count({
    where: { subscriberId: tokenSub.id },
  });
  const passed7 = tokenSub.tokens.length === 1 && orphanedTokens === 0;
  results.push({
    scenario: 7,
    name: "Tokens cascade-delete cleanly when subscriber record is removed without consent records",
    passed: passed7,
    details: {
      initialTokens: tokenSub.tokens.length,
      orphanedTokens,
    },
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

runHardeningTests()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
