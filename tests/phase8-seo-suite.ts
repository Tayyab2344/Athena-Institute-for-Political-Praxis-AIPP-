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
  const {
    normalizeRedirectPath,
    normalizeDestinationPath,
    validateSourcePath,
    validateDestination,
    detectRedirectCycle,
    createRedirectRuleSchema,
    updateRedirectRuleSchema
  } = await import("../src/lib/validations/redirect");
  const {
    createRedirectRule,
    getRedirectRuleById,
    updateRedirectRule,
    toggleRedirectRuleActive,
    deleteRedirectRule,
    resolveRedirect,
    listRedirectRules
  } = await import("../src/lib/redirects/service");
  const { default: sitemap } = await import("../src/app/sitemap");
  const { default: robots } = await import("../src/app/robots");

  for (let i = 0; i < 5; i++) {
    try {
      await prisma.$connect();
      break;
    } catch (e) {
      if (i === 4) throw e;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  let totalTests = 0;
  let passedTests = 0;

  function assert(condition: boolean, message: string) {
    totalTests++;
    if (!condition) {
      console.error(`FAILED: ${message}`);
      throw new Error(`Assertion failed: ${message}`);
    }
    passedTests++;
    console.log(`PASSED: ${message}`);
  }

  console.log("==================================================");
  console.log("  PHASE 8.5 TECHNICAL & ON-PAGE SEO TEST SUITE");
  console.log("==================================================");
  console.log(`Rehearsal Target: ${new URL(connection.url).hostname}`);

  const initialAdminUsers = await prisma.adminUser.count();
  const initialRateLimits = await prisma.rateLimitRecord.count();
  const initialInquiries = await prisma.contactInquiry.count();
  const initialInquiryNotes = await prisma.inquiryNote.count();
  const initialInquiryActivities = await prisma.inquiryActivity.count();
  const initialEmailOutbox = await prisma.emailOutbox.count();
  const initialAdminSessions = await prisma.adminSession.count();
  const initialPersistentSum =
    initialAdminUsers +
    initialRateLimits +
    initialInquiries +
    initialInquiryNotes +
    initialInquiryActivities +
    initialEmailOutbox;

  assert(initialAdminUsers === 4, `Baseline AdminUser count is 4 (actual: ${initialAdminUsers})`);
  assert(initialRateLimits === 20, `Baseline RateLimitRecord count is 20 (actual: ${initialRateLimits})`);
  assert(initialInquiries === 160, `Baseline ContactInquiry count is 160 (actual: ${initialInquiries})`);
  assert(initialInquiryNotes === 5, `Baseline InquiryNote count is 5 (actual: ${initialInquiryNotes})`);
  assert(initialInquiryActivities === 148, `Baseline InquiryActivity count is 148 (actual: ${initialInquiryActivities})`);
  assert(initialEmailOutbox === 3, `Baseline EmailOutbox count is 3 (actual: ${initialEmailOutbox})`);
  assert(initialPersistentSum === 340, `Core persistent baseline records sum to exactly 340 (actual: ${initialPersistentSum})`);
  assert(initialAdminSessions >= 1, `Active AdminSession count present (actual: ${initialAdminSessions})`);

  const initialTestSc = await prisma.siteContent.findUnique({ where: { id: "test-sc-01" } });
  const initialTestSch = await prisma.siteContentHistory.findUnique({ where: { id: "test-sch-01" } });
  assert(initialTestSc !== null, "Synthetic test artifact test-sc-01 exists in SiteContent");
  assert(initialTestSch !== null, "Synthetic test artifact test-sch-01 exists in SiteContentHistory");

  console.log("\n--- Category 1: Canonical & Absolute URL Utilities ---");
  const siteUrl = getSiteUrl();
  assert(siteUrl === "https://aipp.org.pk", `getSiteUrl() resolves to https://aipp.org.pk (got: ${siteUrl})`);

  const rootCanonical = getCanonicalUrl("/");
  assert(rootCanonical === "https://aipp.org.pk/", `Root canonical URL is https://aipp.org.pk/ (got: ${rootCanonical})`);

  const emptyCanonical = getCanonicalUrl("");
  assert(emptyCanonical === "https://aipp.org.pk/", `Empty string canonical URL is https://aipp.org.pk/ (got: ${emptyCanonical})`);

  const aboutCanonical = getCanonicalUrl("/about");
  assert(aboutCanonical === "https://aipp.org.pk/about", `Subpath canonical URL has no trailing slash (got: ${aboutCanonical})`);

  const aboutTrailing = getCanonicalUrl("/about/");
  assert(aboutTrailing === "https://aipp.org.pk/about", `Trailing slash on subpath is stripped (got: ${aboutTrailing})`);

  const doubleSlash = getCanonicalUrl("//perspectives///slug");
  assert(doubleSlash === "https://aipp.org.pk/perspectives/slug", `Double slashes normalized (got: ${doubleSlash})`);

  const withQuery = getCanonicalUrl("/events?page=2&tab=past");
  assert(withQuery === "https://aipp.org.pk/events", `Query string stripped from canonical (got: ${withQuery})`);

  const withHash = getCanonicalUrl("/about#who-we-are");
  assert(withHash === "https://aipp.org.pk/about", `Fragment stripped from canonical (got: ${withHash})`);

  const fullUrlCanonical = getCanonicalUrl("https://aipp.org.pk/programs/track");
  assert(fullUrlCanonical === "https://aipp.org.pk/programs/track", `Full URL passed to getCanonicalUrl preserves path (got: ${fullUrlCanonical})`);

  const absoluteImg = getAbsoluteUrl("/ideas-strategy.jpg");
  assert(absoluteImg === "https://aipp.org.pk/ideas-strategy.jpg", `getAbsoluteUrl generates full URL (got: ${absoluteImg})`);

  assert(isSameDomainUrl("https://aipp.org.pk/about") === true, "isSameDomainUrl returns true for official canonical domain");
  assert(isSameDomainUrl("https://aipp.org.pk/programs/simulation") === true, "isSameDomainUrl returns true for nested subpath");
  assert(isSameDomainUrl("https://aipp-institute.org/about") === false, "isSameDomainUrl returns false for legacy domain");
  assert(isSameDomainUrl("https://aipp-praxis.org/contact") === false, "isSameDomainUrl returns false for alternate legacy domain");
  assert(isSameDomainUrl("http://aipp.org.pk/about") === false, "isSameDomainUrl returns false for insecure HTTP");
  assert(isSameDomainUrl("https://evil.com/phishing") === false, "isSameDomainUrl returns false for external domain");
  assert(isSameDomainUrl("/relative/path") === false, "isSameDomainUrl returns false for relative path without domain");

  console.log("\n--- Category 2: Production Domain Safety Guard ---");
  const prodValid = validateSiteUrlConfiguration("https://aipp.org.pk", "production");
  assert(prodValid.valid === true, "validateSiteUrlConfiguration passes for https://aipp.org.pk in production");

  const prodHttp = validateSiteUrlConfiguration("http://aipp.org.pk", "production");
  assert(Boolean(prodHttp.valid === false && prodHttp.error?.includes("HTTPS")), "validateSiteUrlConfiguration rejects HTTP in production");

  const prodLocal = validateSiteUrlConfiguration("http://localhost:3000", "production");
  assert(Boolean(prodLocal.valid === false && prodLocal.error?.includes("localhost")), "validateSiteUrlConfiguration rejects localhost in production");

  const prodVercel = validateSiteUrlConfiguration("https://aipp-preview.vercel.app", "production");
  assert(Boolean(prodVercel.valid === false && prodVercel.error?.includes("vercel.app")), "validateSiteUrlConfiguration rejects vercel preview in production");

  console.log("\n--- Category 3: Centralized Metadata Generator ---");
  const homeMeta = constructMetadata();
  assert(homeMeta.metadataBase !== undefined, "metadataBase is configured");
  assert(homeMeta.metadataBase?.toString() === "https://aipp.org.pk/", `metadataBase matches canonical (got: ${homeMeta.metadataBase?.toString()})`);
  assert(typeof homeMeta.title === "string" || typeof homeMeta.title === "object", "Title is structured");
  assert(homeMeta.alternates?.canonical === "https://aipp.org.pk/", "Root canonical alternate is https://aipp.org.pk/");
  assert(homeMeta.openGraph?.url === "https://aipp.org.pk/", "OpenGraph url matches canonical");
  assert(homeMeta.openGraph?.siteName === "Athena Institute for Political Praxis", "OpenGraph siteName matches");
  assert(homeMeta.openGraph?.locale === "en_US", "OpenGraph locale matches");
  assert((homeMeta.twitter as any)?.card === "summary_large_image", "Twitter card is summary_large_image");

  const articleMeta = constructMetadata({
    title: "Sovereign AI Infrastructure",
    description: "Policy monograph on national computing reserves.",
    path: "/perspectives/sovereign-ai",
    type: "article",
    publishedTime: "2026-11-20T00:00:00Z",
    modifiedTime: "2026-11-21T00:00:00Z",
    authors: ["Tayyaba Atiq"]
  });
  assert(articleMeta.alternates?.canonical === "https://aipp.org.pk/perspectives/sovereign-ai", "Article canonical alternate set correctly");
  assert((articleMeta.openGraph as any)?.type === "article", "OpenGraph type is article");

  const noIndexMeta = constructMetadata({ noIndex: true });
  assert(noIndexMeta.robots !== undefined, "Robots directive present in noIndexMeta");
  assert((noIndexMeta.robots as any)?.index === false, "noIndex sets index: false");
  assert((noIndexMeta.robots as any)?.follow === false, "noIndex sets follow: false");

  console.log("\n--- Category 4: Schema.org JSON-LD Builders ---");
  const orgSchema = buildOrganizationSchema();
  assert(orgSchema["@context"] === "https://schema.org", "Organization schema context valid");
  assert(orgSchema["@type"] === "Organization", "Organization schema @type valid");
  assert(orgSchema.name === "Athena Institute for Political Praxis", "Organization schema name valid");
  assert(orgSchema.founder.name === "Tayyaba Atiq", "Organization schema founder valid");
  assert(orgSchema.url === "https://aipp.org.pk/", "Organization schema url valid");

  const webSiteSchema = buildWebSiteSchema();
  assert(webSiteSchema["@type"] === "WebSite", "WebSite schema @type valid");
  assert(webSiteSchema.url === "https://aipp.org.pk/", "WebSite schema url valid");

  const webPageSchema = buildWebPageSchema({
    title: "About Athena Institute",
    description: "About page overview",
    path: "/about",
    pageType: "AboutPage"
  });
  assert(webPageSchema["@type"] === "AboutPage", "WebPage schema @type matches AboutPage");
  assert(webPageSchema.url === "https://aipp.org.pk/about", "WebPage schema url matches /about");

  const breadcrumbs = buildBreadcrumbSchema([
    { name: "Perspectives", item: "/perspectives" },
    { name: "Strategic Autonomy", item: "/perspectives/strategic-autonomy" }
  ]);
  assert(breadcrumbs["@type"] === "BreadcrumbList", "Breadcrumb schema @type matches BreadcrumbList");
  assert(breadcrumbs.itemListElement.length === 3, `Breadcrumb list has 3 elements (Home, Perspectives, Item) (actual: ${breadcrumbs.itemListElement.length})`);
  assert(breadcrumbs.itemListElement[0].position === 1 && breadcrumbs.itemListElement[0].name === "Home", "First breadcrumb is Home with position 1");
  assert(breadcrumbs.itemListElement[1].position === 2 && breadcrumbs.itemListElement[1].name === "Perspectives", "Second breadcrumb is Perspectives with position 2");
  assert(breadcrumbs.itemListElement[2].position === 3 && breadcrumbs.itemListElement[2].name === "Strategic Autonomy", "Third breadcrumb has position 3");

  const articleSchema = buildArticleSchema({
    title: "Treaty Design Principles",
    description: "Analysis of bilateral diplomatic accords",
    path: "/perspectives/treaty-design",
    publishedAt: "2026-11-20T10:00:00Z",
    authorName: "Ambassador Sarah Khan"
  });
  assert(articleSchema["@type"] === "Article", "Article schema @type valid");
  assert(articleSchema.headline === "Treaty Design Principles", "Article schema headline matches");
  assert(articleSchema.url === "https://aipp.org.pk/perspectives/treaty-design", "Article schema url is absolute canonical");

  const programSchema = buildProgramSchema({
    title: "Diplomatic Crisis Simulation",
    description: "Simulated bilateral treaty crisis negotiations",
    path: "/programs/crisis-simulation",
    category: "Strategic Action & Simulation"
  });
  assert(programSchema["@type"] === "EducationalOccupationalProgram", "Program schema @type valid");
  assert(programSchema.url === "https://aipp.org.pk/programs/crisis-simulation", "Program schema url is canonical");

  const eventInPerson = buildEventSchema({
    title: "Ambassadorial Roundtable",
    description: "High-level bilateral dialogue",
    path: "/events/ambassadorial-roundtable",
    startDateTime: "2026-12-01T09:00:00Z",
    endDateTime: "2026-12-01T17:00:00Z",
    format: "IN_PERSON",
    locationName: "Serena Diplomatic Enclave",
    status: "SCHEDULED"
  });
  assert(eventInPerson["@type"] === "Event", "Event schema @type valid");
  assert(eventInPerson.eventAttendanceMode === "https://schema.org/OfflineEventAttendanceMode", "In-person event has OfflineEventAttendanceMode");
  assert(eventInPerson.eventStatus === "https://schema.org/EventScheduled", "Scheduled event has EventScheduled status");

  const eventVirtual = buildEventSchema({
    title: "Global Compute Symposium",
    description: "Virtual multilateral symposium",
    path: "/events/compute-symposium",
    startDateTime: "2026-12-05T14:00:00Z",
    format: "VIRTUAL",
    status: "SCHEDULED"
  });
  assert(eventVirtual.eventAttendanceMode === "https://schema.org/OnlineEventAttendanceMode", "Virtual event has OnlineEventAttendanceMode");

  const eventCancelled = buildEventSchema({
    title: "Postponed Session",
    description: "Session postponed",
    path: "/events/postponed-session",
    startDateTime: "2026-12-10T10:00:00Z",
    format: "HYBRID",
    status: "CANCELLED"
  });
  assert(eventCancelled.eventStatus === "https://schema.org/EventCancelled", "Cancelled event has EventCancelled status");
  assert(eventCancelled.eventAttendanceMode === "https://schema.org/MixedEventAttendanceMode", "Hybrid event has MixedEventAttendanceMode");

  console.log("\n--- Category 5: Dynamic XML Sitemap Verification ---");
  const sitemapEntries = await sitemap();
  assert(Array.isArray(sitemapEntries) && sitemapEntries.length > 0, `Sitemap generated ${sitemapEntries.length} entries`);

  let allAbsolute = true;
  let allCanonicalDomain = true;
  let hasProhibitedDomains = false;

  for (const entry of sitemapEntries) {
    if (!entry.url.startsWith("https://")) allAbsolute = false;
    if (!entry.url.startsWith("https://aipp.org.pk")) allCanonicalDomain = false;
    if (
      entry.url.includes("aipp-institute.org") ||
      entry.url.includes("aipp-praxis.org") ||
      entry.url.includes("localhost") ||
      entry.url.includes("vercel.app")
    ) {
      hasProhibitedDomains = true;
    }
  }

  assert(allAbsolute, "All sitemap URLs start with https://");
  assert(allCanonicalDomain, "All sitemap URLs strictly belong to https://aipp.org.pk");
  assert(!hasProhibitedDomains, "Zero prohibited legacy or preview domains in sitemap");

  const sitemapUrls = new Set(sitemapEntries.map((e) => e.url));
  assert(sitemapUrls.has("https://aipp.org.pk/"), "Sitemap includes root /");
  assert(sitemapUrls.has("https://aipp.org.pk/about"), "Sitemap includes /about");
  assert(sitemapUrls.has("https://aipp.org.pk/what-we-offer"), "Sitemap includes /what-we-offer");
  assert(sitemapUrls.has("https://aipp.org.pk/perspectives"), "Sitemap includes /perspectives");
  assert(sitemapUrls.has("https://aipp.org.pk/programs"), "Sitemap includes /programs");
  assert(sitemapUrls.has("https://aipp.org.pk/events"), "Sitemap includes /events");
  assert(sitemapUrls.has("https://aipp.org.pk/contact"), "Sitemap includes /contact");
  assert(sitemapUrls.has("https://aipp.org.pk/get-involved"), "Sitemap includes /get-involved");

  console.log("\n--- Category 6: Robots.txt Rules Verification ---");
  const robotsConfig = robots();
  assert(robotsConfig.sitemap === "https://aipp.org.pk/sitemap.xml", `Robots sitemap directive points to absolute canonical: ${robotsConfig.sitemap}`);
  const rules = Array.isArray(robotsConfig.rules) ? robotsConfig.rules[0] : robotsConfig.rules;
  assert(rules.userAgent === "*", "Robots userAgent is *");
  assert(rules.allow === "/", "Robots allows /");

  const disallows = Array.isArray(rules.disallow) ? rules.disallow : [rules.disallow];
  assert(disallows.includes("/admin") && disallows.includes("/admin/"), "Robots disallows /admin and /admin/");
  assert(disallows.includes("/api/admin") && disallows.includes("/api/admin/"), "Robots disallows /api/admin and /api/admin/");
  assert(disallows.includes("/newsletter/verify"), "Robots disallows /newsletter/verify");
  assert(disallows.includes("/newsletter/unsubscribe"), "Robots disallows /newsletter/unsubscribe");

  console.log("\n--- Category 7: Redirect Rule Validations & Cycle Detection ---");
  const normSource = normalizeRedirectPath("/OLD-PATH//");
  assert(normSource === "/old-path", `normalizeRedirectPath lowercases and removes trailing slash (got: ${normSource})`);

  const validSource = validateSourcePath("/valid-source-slug");
  assert(validSource.valid === true, "Valid source path passes validation");

  const invalidSourceNoSlash = validateSourcePath("no-slash");
  assert(invalidSourceNoSlash.valid === true && invalidSourceNoSlash.normalized === "/no-slash", "Source path prepends forward slash if omitted");

  const invalidSourceSystemAdmin = validateSourcePath("/admin/users");
  assert(invalidSourceSystemAdmin.valid === false, "Source path rejects /admin system paths");

  const invalidSourceSystemApi = validateSourcePath("/api/content/key");
  assert(invalidSourceSystemApi.valid === false, "Source path rejects /api system paths");

  const invalidSourceWithQuery = validateSourcePath("/path?query=val");
  assert(invalidSourceWithQuery.valid === false, "Source path rejects query strings");

  const invalidSourceWithChars = validateSourcePath("/path\\backslash");
  assert(invalidSourceWithChars.valid === false, "Source path rejects backslashes");

  const validDestRelative = validateDestination("/new-destination");
  assert(validDestRelative.valid === true, "Relative destination passes validation");

  const validDestAbsoluteSameDomain = validateDestination("https://aipp.org.pk/perspectives/new");
  assert(validDestAbsoluteSameDomain.valid === true, "Absolute destination within canonical domain passes validation");

  const invalidDestOpenRedirect = validateDestination("https://malicious-site.com/steal-creds");
  assert(Boolean(invalidDestOpenRedirect.valid === false && invalidDestOpenRedirect.error?.includes("External")), "External destination rejected as open redirect");

  const invalidDestProtocol = validateDestination("javascript:alert(1)");
  assert(invalidDestProtocol.valid === false, "javascript: scheme destination rejected");

  const invalidDestControlChars = validateDestination("/path\r\nLocation: other");
  assert(invalidDestControlChars.valid === false, "Control characters in destination rejected");

  const selfCycle = detectRedirectCycle("/path-a", "/path-a", []);
  assert(selfCycle.hasCycle === true, "Self-redirect (A -> A) detected and rejected");

  const selfCycleAbsolute = detectRedirectCycle("/path-a", "https://aipp.org.pk/path-a", []);
  assert(selfCycleAbsolute.hasCycle === true, "Self-redirect with absolute canonical domain detected and rejected");

  const directCycle = detectRedirectCycle("/path-a", "/path-b", [
    { sourcePath: "/path-b", destination: "/path-a", isActive: true }
  ]);
  assert(directCycle.hasCycle === true, "Direct cycle (A -> B when B -> A exists) detected and rejected");

  const indirectCycle = detectRedirectCycle("/path-a", "/path-b", [
    { sourcePath: "/path-b", destination: "/path-c", isActive: true },
    { sourcePath: "/path-c", destination: "/path-a", isActive: true }
  ]);
  assert(indirectCycle.hasCycle === true, "Indirect multi-hop cycle (A -> B -> C -> A) detected and rejected");

  const validNoCycle = detectRedirectCycle("/path-a", "/path-b", [
    { sourcePath: "/path-b", destination: "/path-c", isActive: true },
    { sourcePath: "/path-c", destination: "/final-destination", isActive: true }
  ]);
  assert(validNoCycle.hasCycle === false, "Linear non-cyclic redirect chain permitted");

  console.log("\n--- Category 8: Redirect Rule Engine CRUD & Resolution ---");
  const stamp = Date.now();
  const testSource = `/test-legacy-seo-${stamp}`;
  const testDest = "/perspectives";

  const createdRule = await createRedirectRule({
    sourcePath: testSource,
    destination: testDest,
    statusCode: 301,
    isActive: true
  });
  assert(createdRule.id !== undefined, "Redirect rule created successfully in database");
  assert(createdRule.sourcePath === testSource, "Source path stored correctly");
  assert(createdRule.destination === testDest, "Destination stored correctly");
  assert(createdRule.statusCode === 301, "Status code is 301");
  assert(createdRule.isActive === true, "Rule is active");

  let duplicateThrew = false;
  try {
    await createRedirectRule({
      sourcePath: testSource,
      destination: "/somewhere-else",
      statusCode: 301,
      isActive: true
    });
  } catch {
    duplicateThrew = true;
  }
  assert(duplicateThrew, "Duplicate sourcePath creation threw error");

  const resolved = await resolveRedirect(testSource);
  assert(resolved !== null, "resolveRedirect successfully resolves active rule");
  assert(resolved?.destination === testDest, `Resolved destination matches ${testDest}`);
  assert(resolved?.statusCode === 301, "Resolved statusCode is 301");

  const resolvedUppercase = await resolveRedirect(testSource.toUpperCase());
  assert(resolvedUppercase !== null && resolvedUppercase.destination === testDest, "resolveRedirect handles uppercase path input");

  const resolvedTrailing = await resolveRedirect(`${testSource}/`);
  assert(resolvedTrailing !== null && resolvedTrailing.destination === testDest, "resolveRedirect handles trailing slash input");

  await new Promise((resolve) => setTimeout(resolve, 500));
  const ruleAfterHit = await getRedirectRuleById(createdRule.id);
  assert(ruleAfterHit !== null && ruleAfterHit.hitCount >= 1, `Hit count incremented (actual: ${ruleAfterHit?.hitCount})`);

  const updatedRule = await updateRedirectRule(createdRule.id, {
    statusCode: 308
  });
  assert(updatedRule.statusCode === 308, "Rule updated to status code 308");

  await toggleRedirectRuleActive(createdRule.id, false);
  const resolvedInactive = await resolveRedirect(testSource);
  assert(resolvedInactive === null, "Inactive redirect rule is not resolved");

  const ruleListing = await listRedirectRules({ search: `test-legacy-seo-${stamp}` });
  assert(ruleListing.items.length >= 1, "listRedirectRules finds rule by search query");

  await deleteRedirectRule(createdRule.id);
  const deletedCheck = await getRedirectRuleById(createdRule.id);
  assert(deletedCheck === null, "Rule deleted successfully");

  console.log("\n--- Category 9: Database Preservation Verification ---");
  const finalAdminUsers = await prisma.adminUser.count();
  const finalRateLimits = await prisma.rateLimitRecord.count();
  const finalInquiries = await prisma.contactInquiry.count();
  const finalInquiryNotes = await prisma.inquiryNote.count();
  const finalInquiryActivities = await prisma.inquiryActivity.count();
  const finalEmailOutbox = await prisma.emailOutbox.count();
  const finalAdminSessions = await prisma.adminSession.count();
  const finalPersistentSum =
    finalAdminUsers +
    finalRateLimits +
    finalInquiries +
    finalInquiryNotes +
    finalInquiryActivities +
    finalEmailOutbox;

  assert(finalAdminUsers === 4, `Final AdminUser count is 4 (variance: ${finalAdminUsers - initialAdminUsers})`);
  assert(finalRateLimits === 20, `Final RateLimitRecord count is 20 (variance: ${finalRateLimits - initialRateLimits})`);
  assert(finalInquiries === 160, `Final ContactInquiry count is 160 (variance: ${finalInquiries - initialInquiries})`);
  assert(finalInquiryNotes === 5, `Final InquiryNote count is 5 (variance: ${finalInquiryNotes - initialInquiryNotes})`);
  assert(finalInquiryActivities === 148, `Final InquiryActivity count is 148 (variance: ${finalInquiryActivities - initialInquiryActivities})`);
  assert(finalEmailOutbox === 3, `Final EmailOutbox count is 3 (variance: ${finalEmailOutbox - initialEmailOutbox})`);
  assert(finalPersistentSum === 340, `Core persistent baseline records sum to exactly 340 (variance: ${finalPersistentSum - initialPersistentSum})`);
  assert(finalAdminSessions >= 1, `Active AdminSession count preserved (final: ${finalAdminSessions}, initial: ${initialAdminSessions})`);

  const finalTestSc = await prisma.siteContent.findUnique({ where: { id: "test-sc-01" } });
  const finalTestSch = await prisma.siteContentHistory.findUnique({ where: { id: "test-sch-01" } });
  assert(finalTestSc !== null, "Synthetic test artifact test-sc-01 remains intact");
  assert(finalTestSch !== null, "Synthetic test artifact test-sch-01 remains intact");

  await prisma.$disconnect();

  console.log("==================================================");
  console.log(`  ALL ${passedTests} OF ${totalTests} TESTS PASSED PERFECTLY!`);
  console.log("  100% DATABASE BASELINE & TEST ARTIFACTS PRESERVED");
  console.log("==================================================");
}

run().catch((err) => {
  console.error("Test Suite Failed:", err);
  process.exit(1);
});

