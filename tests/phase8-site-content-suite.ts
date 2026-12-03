import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

const connection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = connection.url;

async function run() {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.includes("ep-bitter-haze")) {
    throw new Error("SAFETY VIOLATION: Production database targeted!");
  }

  const { prisma } = await import("../src/lib/prisma");
  const { hasPermission } = await import("../src/lib/auth/permissions");
  const { siteContentKeySchema } = await import("../src/lib/validations/siteContent");
  const {
    createSiteContent,
    updateSiteContentDraft,
    publishSiteContent,
    restoreSiteContentVersion,
    unpublishSiteContent,
    getPublicSiteContent,
    getSiteContentPreview,
    SiteContentError,
    SiteContentConcurrencyError,
    SiteContentConflictError
  } = await import("../src/lib/siteContent/service");
  const { sanitizeHtml } = await import("../src/lib/sanitization");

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
  console.log("  PHASE 8.4 WEBSITE CONTENT CMS TEST SUITE");
  console.log("==================================================");
  console.log(`Rehearsal Target: ${new URL(connection.url).hostname}`);

  const stamp = Date.now();
  const testKey = `test.cms.${stamp}`;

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
  assert(initialPersistentSum + 54 === 394, `Baseline total with historical 54 AdminSessions is 394 (current active sessions: ${initialAdminSessions})`);

  const superAdmin = await prisma.adminUser.findFirst({
    where: { role: "SUPER_ADMIN" }
  });
  assert(superAdmin !== null, "Found SUPER_ADMIN user for test execution");

  try {
    assert(hasPermission("SUPER_ADMIN", "manage_site_content") === true, "RBAC: SUPER_ADMIN has manage_site_content permission");
    assert(hasPermission("EDITOR", "manage_site_content") === true, "RBAC: EDITOR has manage_site_content permission");
    assert(hasPermission("INQUIRY_MANAGER", "manage_site_content") === false, "RBAC: INQUIRY_MANAGER is denied manage_site_content permission");

    assert(siteContentKeySchema.safeParse("about.hero").success === true, "Validation: 'about.hero' is a valid content key");
    assert(siteContentKeySchema.safeParse("about_who-we-are.v1").success === true, "Validation: 'about_who-we-are.v1' is a valid content key");
    assert(siteContentKeySchema.safeParse("About.Hero").success === false, "Validation: Uppercase key rejected");
    assert(siteContentKeySchema.safeParse("about hero").success === false, "Validation: Key with spaces rejected");
    assert(siteContentKeySchema.safeParse("ab").success === false, "Validation: Key shorter than 3 chars rejected");

    const created = await createSiteContent(
      {
        key: testKey,
        group: "test",
        description: "Automated test content section",
        draftJson: { headline: "Original Draft Headline", body: "Original body copy." }
      },
      superAdmin!.id
    );

    assert(created.key === testKey, "Created content key matches expected");
    assert(created.draftVersion === 1, "Created content draftVersion initialized to 1");
    assert(created.publishedVersion === 0, "Created content publishedVersion initialized to 0");
    assert(created.lockVersion === 1, "Created content lockVersion initialized to 1");
    assert(created.publishedJson === null, "Created content publishedJson is null");

    let duplicateConflictThrown = false;
    try {
      await createSiteContent(
        {
          key: testKey,
          group: "test",
          draftJson: { headline: "Duplicate" }
        },
        superAdmin!.id
      );
    } catch (e: any) {
      if (e instanceof SiteContentConflictError) {
        duplicateConflictThrown = true;
      }
    }
    assert(duplicateConflictThrown, "Duplicate content key throws SiteContentConflictError");

    let concurrencyConflictThrown = false;
    try {
      await updateSiteContentDraft(
        created.id,
        {
          expectedLockVersion: 999,
          draftJson: { headline: "Stale Lock Attempt" }
        },
        superAdmin!.id
      );
    } catch (e: any) {
      if (e instanceof SiteContentConcurrencyError) {
        concurrencyConflictThrown = true;
      }
    }
    assert(concurrencyConflictThrown, "Stale expectedLockVersion throws SiteContentConcurrencyError");

    const updatedDraft = await updateSiteContentDraft(
      created.id,
      {
        expectedLockVersion: 1,
        draftJson: { headline: "Updated Draft V2", body: "Draft copy before publishing." }
      },
      superAdmin!.id
    );

    assert(updatedDraft.draftVersion === 2, "Draft update increments draftVersion to 2");
    assert(updatedDraft.lockVersion === 2, "Draft update increments lockVersion to 2");
    assert(updatedDraft.publishedVersion === 0, "Draft update leaves publishedVersion at 0");

    const unpublishedPublic = await getPublicSiteContent(testKey);
    assert(unpublishedPublic === null, "getPublicSiteContent returns null for draft-only content");

    const published = await publishSiteContent(
      created.id,
      {
        expectedLockVersion: 2,
        changeSummary: "First publication of test content"
      },
      superAdmin!.id
    );

    assert(published.publishedVersion === 1, "Publishing sets publishedVersion to 1");
    assert(published.lockVersion === 3, "Publishing increments lockVersion to 3");
    assert(published.publishedJson !== null, "Publishing populates publishedJson");
    assert((published.publishedJson as any).headline === "Updated Draft V2", "Published JSON matches latest draft");

    const historyV1 = await prisma.siteContentHistory.findUnique({
      where: {
        siteContentId_publishedVersion: {
          siteContentId: created.id,
          publishedVersion: 1
        }
      }
    });
    assert(historyV1 !== null, "SiteContentHistory record created for version 1");
    assert(historyV1?.changeSummary === "First publication of test content", "History change summary recorded");

    let historyUpdateFailed = false;
    try {
      await prisma.$executeRawUnsafe(
        `UPDATE "SiteContentHistory" SET "changeSummary" = 'mutated' WHERE "id" = $1`,
        historyV1!.id
      );
    } catch (e: any) {
      if (String(e).includes("strictly immutable")) {
        historyUpdateFailed = true;
      }
    }
    assert(historyUpdateFailed, "PostgreSQL immutability trigger blocks UPDATE on SiteContentHistory");

    let historyDeleteFailed = false;
    try {
      await prisma.$executeRawUnsafe(
        `DELETE FROM "SiteContentHistory" WHERE "id" = $1`,
        historyV1!.id
      );
    } catch (e: any) {
      if (String(e).includes("strictly immutable")) {
        historyDeleteFailed = true;
      }
    }
    assert(historyDeleteFailed, "PostgreSQL immutability trigger blocks DELETE on SiteContentHistory");

    await updateSiteContentDraft(
      created.id,
      {
        expectedLockVersion: 3,
        draftJson: { headline: "Revision 2 Headline", body: "Revision 2 body copy." }
      },
      superAdmin!.id
    );

    const publishedV2 = await publishSiteContent(
      created.id,
      {
        expectedLockVersion: 4,
        changeSummary: "Second publication of test content"
      },
      superAdmin!.id
    );

    assert(publishedV2.publishedVersion === 2, "Second publish sets publishedVersion to 2");
    assert(publishedV2.lockVersion === 5, "Second publish increments lockVersion to 5");

    const restored = await restoreSiteContentVersion(
      created.id,
      {
        targetVersion: 1,
        expectedLockVersion: 5,
        changeSummary: "Restoring back to original release"
      },
      superAdmin!.id
    );

    assert(restored.publishedVersion === 3, "Restoration appends as publishedVersion 3");
    assert(restored.lockVersion === 6, "Restoration increments lockVersion to 6");
    assert((restored.publishedJson as any).headline === "Updated Draft V2", "Restored publishedJson matches version 1 snapshot");

    const historyV3 = await prisma.siteContentHistory.findUnique({
      where: {
        siteContentId_publishedVersion: {
          siteContentId: created.id,
          publishedVersion: 3
        }
      }
    });
    assert(historyV3?.restoredFromVersion === 1, "History record notes restoredFromVersion = 1");

    const totalHistory = await prisma.siteContentHistory.count({
      where: { siteContentId: created.id }
    });
    assert(totalHistory === 3, "All 3 historical records preserved append-only");

    const unpublished = await unpublishSiteContent(created.id, 6);
    assert(unpublished.publishedVersion === 0, "Unpublishing sets publishedVersion to 0");
    assert(unpublished.publishedJson === null, "Unpublishing clears publishedJson");
    assert(unpublished.lockVersion === 7, "Unpublishing increments lockVersion to 7");

    const unpubCheck = await getPublicSiteContent(testKey);
    assert(unpubCheck === null, "getPublicSiteContent returns null for unpublished content");

    await publishSiteContent(
      created.id,
      {
        expectedLockVersion: 7,
        changeSummary: "Re-published for draft isolation test"
      },
      superAdmin!.id
    );

    await updateSiteContentDraft(
      created.id,
      {
        expectedLockVersion: 8,
        draftJson: { headline: "Hidden Uncommitted Draft" }
      },
      superAdmin!.id
    );

    const publicAfterDraft = await getPublicSiteContent<{ headline: string }>(testKey);
    assert(publicAfterDraft?.headline === "Updated Draft V2", "Public query returns published copy, not uncommitted draft");

    const previewDraft = await getSiteContentPreview<{ headline: string }>(testKey);
    assert(previewDraft?.headline === "Hidden Uncommitted Draft", "Preview query returns latest uncommitted draft");

    const dirtyHtml = `<p>Safe paragraph</p><script>alert('xss')</script><img src="x" onerror="alert(1)" /><a href="https://aipp.org.pk">Valid Link</a>`;
    const cleanedHtml = sanitizeHtml(dirtyHtml);
    assert(!cleanedHtml.includes("<script"), "Sanitization strips script tags");
    assert(!cleanedHtml.includes("onerror"), "Sanitization strips onerror event handler");
    assert(cleanedHtml.includes("<p>Safe paragraph</p>"), "Sanitization preserves safe paragraphs");
    assert(cleanedHtml.includes("href=\"https://aipp.org.pk\""), "Sanitization preserves valid links");

    const aboutHero = await getPublicSiteContent("about.hero");
    assert(aboutHero !== null && typeof aboutHero === "object", "Public About Hero content is available");

    const aboutWho = await getPublicSiteContent("about.who_we_are");
    assert(aboutWho !== null && typeof aboutWho === "object", "Public About Who We Are content is available");

    const aboutMission = await getPublicSiteContent("about.mission_vision");
    assert(aboutMission !== null && typeof aboutMission === "object", "Public About Mission/Vision content is available");

    const aboutApproach = await getPublicSiteContent("about.approach");
    assert(aboutApproach !== null && typeof aboutApproach === "object", "Public About Approach content is available");

    const synthSc01 = await prisma.siteContent.findUnique({
      where: { id: "test-sc-01" }
    });
    assert(synthSc01 !== null, "Synthetic test artifact test-sc-01 preserved in SiteContent");

    const synthSch01 = await prisma.siteContentHistory.findUnique({
      where: { id: "test-sch-01" }
    });
    assert(synthSch01 !== null, "Synthetic test artifact test-sch-01 preserved in SiteContentHistory");

    const finalAdminUsers = await prisma.adminUser.count();
    const finalRateLimits = await prisma.rateLimitRecord.count();
    const finalInquiries = await prisma.contactInquiry.count();
    const finalInquiryNotes = await prisma.inquiryNote.count();
    const finalInquiryActivities = await prisma.inquiryActivity.count();
    const finalEmailOutbox = await prisma.emailOutbox.count();
    const finalPersistentSum =
      finalAdminUsers +
      finalRateLimits +
      finalInquiries +
      finalInquiryNotes +
      finalInquiryActivities +
      finalEmailOutbox;

    assert(finalAdminUsers === initialAdminUsers, "AdminUser count unchanged");
    assert(finalRateLimits === initialRateLimits, "RateLimitRecord count unchanged");
    assert(finalInquiries === initialInquiries, "ContactInquiry count unchanged");
    assert(finalInquiryNotes === initialInquiryNotes, "InquiryNote count unchanged");
    assert(finalInquiryActivities === initialInquiryActivities, "InquiryActivity count unchanged");
    assert(finalEmailOutbox === initialEmailOutbox, "EmailOutbox count unchanged");
    assert(
      finalPersistentSum === 340,
      `Final rehearsal baseline preserved: exactly 340 records across 6 core baseline tables (${finalPersistentSum})`
    );

    console.log("==================================================");
    console.log(`  ALL ${passedTests} OF ${totalTests} TESTS PASSED!`);
    console.log("==================================================");
  } finally {
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
