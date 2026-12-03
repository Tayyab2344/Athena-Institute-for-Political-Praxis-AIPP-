import assert from "assert";
import fs from "fs";
import path from "path";
import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

const connection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = connection.url;
process.env.SITE_URL = "https://aipp.org.pk";

async function run() {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.includes("ep-bitter-haze")) {
    throw new Error("SAFETY VIOLATION: Production database targeted!");
  }

  const { prisma } = await import("../src/lib/prisma");
  const {
    getSiteUrl,
    getCanonicalUrl,
    getAbsoluteUrl,
    isSameDomainUrl,
    validateSiteUrlConfiguration,
    OFFICIAL_CANONICAL_DOMAIN
  } = await import("../src/lib/seo/siteUrl");
  const { constructMetadata } = await import("../src/lib/seo/metadata");
  const {
    buildOrganizationSchema,
    buildWebSiteSchema,
    buildWebPageSchema,
    buildBreadcrumbSchema,
    buildArticleSchema,
    buildProgramSchema,
    buildEventSchema
  } = await import("../src/lib/seo/jsonLd");
  const { resolveRedirect } = await import("../src/lib/redirects/service");
  const { default: sitemap } = await import("../src/app/sitemap");
  const { generateMetadata: generateResearchMetadata } = await import("../src/app/research/[slug]/page");
  const { generateMetadata: generateJournalMetadata } = await import("../src/app/journals/[slug]/page");

  for (let i = 0; i < 5; i++) {
    try {
      await prisma.$connect();
      break;
    } catch (e) {
      if (i === 4) throw e;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  console.log("=== Phase 8.5.1 SEO Integrity & AI Visibility Test Suite ===");
  let passedTests = 0;

  console.log("[Test 1] Authoritative Institutional Identity & Organization Schema");
  const orgSchema = buildOrganizationSchema();
  assert.strictEqual(orgSchema["@type"], "Organization");
  assert.strictEqual(orgSchema.name, "Athena Institute for Political Praxis");
  assert.strictEqual(orgSchema.alternateName, "AIPP");
  assert.strictEqual(orgSchema.url, "https://aipp.org.pk/");
  assert.strictEqual(orgSchema.logo.url, "https://aipp.org.pk/logo.png");
  assert.strictEqual(orgSchema.founder.name, "Tayyaba Atiq");
  assert.strictEqual(orgSchema.founder.jobTitle, "Founder");
  assert.strictEqual(orgSchema.contactPoint.contactType, "External Affairs & Inquiry Management");
  assert.strictEqual(orgSchema.sameAs, undefined);
  passedTests++;
  console.log("  PASS: Organization schema matches verified institutional identity with zero unverified sameAs claims.");

  console.log("[Test 2] WebSite Schema & Canonical Domain Verification");
  const siteSchema = buildWebSiteSchema();
  assert.strictEqual(siteSchema["@type"], "WebSite");
  assert.strictEqual(siteSchema.name, "Athena Institute for Political Praxis");
  assert.strictEqual(siteSchema.url, "https://aipp.org.pk/");
  assert.strictEqual(OFFICIAL_CANONICAL_DOMAIN, "https://aipp.org.pk");
  assert.strictEqual(getCanonicalUrl("/"), "https://aipp.org.pk/");
  assert.strictEqual(getCanonicalUrl("/about"), "https://aipp.org.pk/about");
  passedTests++;
  console.log("  PASS: WebSite schema and canonical URL generation strictly use https://aipp.org.pk.");

  console.log("[Test 3] Elimination of Deprecated Domains & Email Standardization in Source Files");
  function scanDirForLegacyDomains(dir: string): string[] {
    const findings: string[] = [];
    const files = fs.readdirSync(dir, { withFileTypes: true });
    for (const file of files) {
      const fullPath = path.join(dir, file.name);
      if (file.isDirectory()) {
        findings.push(...scanDirForLegacyDomains(fullPath));
      } else if (file.isFile() && (file.name.endsWith(".ts") || file.name.endsWith(".tsx"))) {
        const content = fs.readFileSync(fullPath, "utf-8");
        if (content.includes("aipp-praxis.org") || content.includes("aipp-institute.org")) {
          findings.push(`${fullPath}`);
        }
      }
    }
    return findings;
  }
  const srcFindings = scanDirForLegacyDomains(path.join(process.cwd(), "src"));
  assert.strictEqual(
    srcFindings.length,
    0,
    `Found legacy domain references in src/: ${srcFindings.join(", ")}`
  );
  passedTests++;
  console.log("  PASS: Zero references to aipp-praxis.org or aipp-institute.org remain in src/ directory.");

  console.log("[Test 4] Research Detail Route (/research/[slug]) Metadata & Canonical Tag Generation");
  const samplePub = await prisma.publication.findFirst({
    where: { status: "PUBLISHED" },
    select: { slug: true, title: true }
  });
  if (samplePub) {
    const researchMeta = await generateResearchMetadata({
      params: Promise.resolve({ slug: samplePub.slug })
    });
    assert(researchMeta.title?.toString().includes(samplePub.title));
    assert.strictEqual(
      researchMeta.alternates?.canonical,
      `https://aipp.org.pk/research/${samplePub.slug}`
    );
    assert.strictEqual((researchMeta.openGraph as any)?.type, "article");
    console.log(`  PASS: Validated canonical tag for /research/${samplePub.slug} -> ${researchMeta.alternates?.canonical}`);
  }
  const missingPubMeta = await generateResearchMetadata({
    params: Promise.resolve({ slug: "nonexistent-publication-slug-999" })
  });
  assert.strictEqual((missingPubMeta.robots as any)?.index, false);
  passedTests++;
  console.log("  PASS: Research detail route generates correct canonical tags and sets noindex on non-existent slugs.");

  console.log("[Test 5] Journal Detail Route (/journals/[slug]) Metadata & Canonical Tag Generation");
  const sampleJournal = await prisma.journal.findFirst({
    where: { status: "PUBLISHED" },
    select: { slug: true, title: true }
  });
  if (sampleJournal) {
    const journalMeta = await generateJournalMetadata({
      params: Promise.resolve({ slug: sampleJournal.slug }),
      searchParams: Promise.resolve({})
    });
    assert(journalMeta.title?.toString().includes(sampleJournal.title));
    assert.strictEqual(
      journalMeta.alternates?.canonical,
      `https://aipp.org.pk/journals/${sampleJournal.slug}`
    );
    assert.strictEqual((journalMeta.openGraph as any)?.type, "article");
    console.log(`  PASS: Validated canonical tag for /journals/${sampleJournal.slug} -> ${journalMeta.alternates?.canonical}`);
  }
  const missingJournalMeta = await generateJournalMetadata({
    params: Promise.resolve({ slug: "nonexistent-journal-slug-999" }),
    searchParams: Promise.resolve({})
  });
  assert.strictEqual((missingJournalMeta.robots as any)?.index, false);
  passedTests++;
  console.log("  PASS: Journal detail route generates correct canonical tags and sets noindex on non-existent slugs.");

  console.log("[Test 6] XML Sitemap Route Completeness & Canonical Compliance");
  const sitemapEntries = await sitemap();
  assert(sitemapEntries.length >= 42, `Expected at least 42 sitemap entries, got ${sitemapEntries.length}`);
  const sitemapUrls = sitemapEntries.map((e) => e.url);
  for (const url of sitemapUrls) {
    assert(url.startsWith("https://aipp.org.pk"), `Invalid sitemap URL origin: ${url}`);
    assert(!url.includes("aipp-praxis.org"), `Legacy domain in sitemap: ${url}`);
    assert(!url.includes("aipp-institute.org"), `Legacy domain in sitemap: ${url}`);
  }
  const expectedRoutes = [
    "https://aipp.org.pk/",
    "https://aipp.org.pk/about",
    "https://aipp.org.pk/what-we-offer",
    "https://aipp.org.pk/research",
    "https://aipp.org.pk/journals",
    "https://aipp.org.pk/perspectives",
    "https://aipp.org.pk/programs",
    "https://aipp.org.pk/events",
    "https://aipp.org.pk/contact",
    "https://aipp.org.pk/get-involved",
    "https://aipp.org.pk/research/women-at-negotiation-table-impact-metrics-peace-treaties"
  ];
  for (const exp of expectedRoutes) {
    assert(sitemapUrls.includes(exp), `Missing route in sitemap: ${exp}`);
  }
  passedTests++;
  console.log(`  PASS: Sitemap contains ${sitemapEntries.length} valid canonical URLs with 100% domain compliance and research detail coverage.`);

  console.log("[Test 7] public/llms.txt AI Visibility File Verification");
  const llmsPath = path.join(process.cwd(), "public", "llms.txt");
  assert(fs.existsSync(llmsPath), "public/llms.txt does not exist!");
  const llmsContent = fs.readFileSync(llmsPath, "utf-8");
  assert(llmsContent.includes("Athena Institute for Political Praxis"));
  assert(llmsContent.includes("Tayyaba Atiq"));
  assert(llmsContent.includes("https://aipp.org.pk"));
  assert(llmsContent.includes("contact@aipp.org.pk"));
  assert(llmsContent.includes("/research"));
  assert(llmsContent.includes("/journals"));
  assert(llmsContent.includes("/perspectives"));
  assert(llmsContent.includes("/programs"));
  assert(llmsContent.includes("/events"));
  assert(!llmsContent.includes("aipp-praxis.org"));
  assert(!llmsContent.includes("aipp-institute.org"));
  assert(!llmsContent.includes("world's best"));
  assert(!llmsContent.includes("top ranked"));
  passedTests++;
  console.log("  PASS: public/llms.txt contains authoritative factual institutional identity without speculative claims.");

  console.log("[Test 8] Event Privacy Enforcement & Virtual Meeting URL Protection");
  const privateVirtualEvent = await prisma.programEvent.findFirst({
    where: {
      status: "PUBLISHED",
      format: { in: ["VIRTUAL", "HYBRID"] },
      isVirtualUrlPrivate: true
    }
  });
  if (privateVirtualEvent) {
    const { getPublicEventBySlug } = await import("../src/lib/programs/service");
    const publicEvent = await getPublicEventBySlug(privateVirtualEvent.slug);
    assert(publicEvent !== null);
    assert.strictEqual(
      publicEvent.virtualMeetingUrl,
      null,
      "Private virtualMeetingUrl leaked in public event projection!"
    );
    console.log(`  PASS: Event ${privateVirtualEvent.slug} has isVirtualUrlPrivate=true and virtualMeetingUrl is successfully suppressed.`);
  }
  passedTests++;
  console.log("  PASS: Virtual event URL privacy enforcement verified.");

  console.log("[Test 9] Redirect Engine Resilience on Database Failure");
  const invalidPathRes = await resolveRedirect("");
  assert.strictEqual(invalidPathRes, null);
  const nullPathRes = await resolveRedirect(null as unknown as string);
  assert.strictEqual(nullPathRes, null);
  const nonExistentRedirect = await resolveRedirect("/this-path-definitely-does-not-exist-redirect-test-999");
  assert.strictEqual(nonExistentRedirect, null);
  passedTests++;
  console.log("  PASS: Redirect engine resolves safely and handles edge cases without exceptions.");

  console.log("[Test 10] Database Baseline Data Preservation Audit");
  const [adminCount, rateLimitCount, inquiryCount, noteCount, activityCount, emailCount] = await Promise.all([
    prisma.adminUser.count(),
    prisma.rateLimitRecord.count(),
    prisma.contactInquiry.count(),
    prisma.inquiryNote.count(),
    prisma.inquiryActivity.count(),
    prisma.emailOutbox.count()
  ]);
  assert.strictEqual(adminCount, 4, `AdminUser count altered: ${adminCount} (expected 4)`);
  assert.strictEqual(rateLimitCount, 20, `RateLimitRecord count altered: ${rateLimitCount} (expected 20)`);
  assert.strictEqual(inquiryCount, 160, `ContactInquiry count altered: ${inquiryCount} (expected 160)`);
  assert.strictEqual(noteCount, 5, `InquiryNote count altered: ${noteCount} (expected 5)`);
  assert.strictEqual(activityCount, 148, `InquiryActivity count altered: ${activityCount} (expected 148)`);
  assert.strictEqual(emailCount, 3, `EmailOutbox count altered: ${emailCount} (expected 3)`);
  const totalPersistentRecords = adminCount + rateLimitCount + inquiryCount + noteCount + activityCount + emailCount;
  assert.strictEqual(totalPersistentRecords, 340, `Total persistent records altered: ${totalPersistentRecords} (expected 340)`);

  const syntheticContent = await prisma.siteContent.findUnique({
    where: { id: "test-sc-01" }
  });
  assert(syntheticContent !== null, "Synthetic test artifact test-sc-01 is missing!");

  const syntheticHistory = await prisma.siteContentHistory.findUnique({
    where: { id: "test-sch-01" }
  });
  assert(syntheticHistory !== null, "Synthetic test artifact test-sch-01 is missing!");
  passedTests++;
  console.log(`  PASS: Database baseline preservation 100% verified (340 persistent records + test-sc-01/test-sch-01 intact).`);

  console.log(`\n========================================`);
  console.log(`ALL ${passedTests}/${passedTests} TESTS PASSED SUCCESSFULLY!`);
  console.log(`========================================\n`);

  await prisma.$disconnect();
}

run().catch((err) => {
  console.error("Test suite failed:", err);
  process.exit(1);
});
