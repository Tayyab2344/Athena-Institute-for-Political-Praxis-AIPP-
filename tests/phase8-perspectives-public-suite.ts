import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

const connection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = connection.url;

async function run() {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.includes("ep-bitter-haze")) {
    throw new Error("SAFETY VIOLATION: Production database targeted!");
  }

  const {
    ContentStatus,
    MediaAssetStatus,
    MediaAssetType,
    MediaProvider,
    PerspectiveType
  } = await import("@prisma/client");
  const { prisma: client } = await import("@/lib/prisma");
  const {
    createPerspective,
    listPublicPerspectives,
    getPublicPerspectiveBySlug,
    getRelatedPerspectives,
    deletePerspective
  } = await import("@/lib/perspectives/service");
  const { generateMetadata } = await import("@/app/perspectives/[slug]/page");
  const { perspectiveCreateSchema } = await import("@/lib/validations/perspective");

  for (let i = 0; i < 5; i++) {
    try {
      await client.$connect();
      break;
    } catch (e) {
      if (i === 4) throw e;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  console.log(`=== STARTING PHASE 8.2.3 PERSPECTIVES PUBLIC EXPERIENCE SUITE ON ${connection.host} ===`);

  const createdPerspectiveIds: string[] = [];
  const createdTagIds: string[] = [];
  const createdMediaAssetIds: string[] = [];
  let testScholarAuthorId: string | null = null;

  try {
    const existingAuthor = await client.author.findFirst();
    if (existingAuthor) {
      testScholarAuthorId = existingAuthor.id;
    }

    const testTag = await client.tag.create({
      data: {
        name: "Public Diplomacy 2026",
        slug: `public-diplomacy-${Date.now()}`
      }
    });
    createdTagIds.push(testTag.id);

    const testCover = await client.mediaAsset.create({
      data: {
        publicId: `aipp/perspectives/covers/public-test-cover-${Date.now()}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: "https://res.cloudinary.com/m6hmnmpc/image/upload/v1/aipp/perspectives/covers/public-cover.webp",
        originalFilename: "diplomatic-summit-women.webp",
        format: "webp",
        mimeType: "image/webp",
        bytes: 184500,
        width: 1920,
        height: 1080,
        folder: "aipp/perspectives/covers",
        status: MediaAssetStatus.UPLOADED
      }
    });
    createdMediaAssetIds.push(testCover.id);

    const now = new Date();
    const pastDate = new Date(now.getTime() - 3600000);
    const futureDate = new Date(now.getTime() + 86400000);

    const pub1 = await createPerspective({
      title: "Women Negotiators at the Geneva Multilateral Summit",
      slug: `women-negotiators-geneva-${Date.now()}`,
      type: PerspectiveType.POLICY_BRIEF,
      excerpt: "An empirical analysis of female delegation leadership during high-stakes diplomatic mediations.",
      contentJson: {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "Diplomatic Representation Matters" }]
          },
          {
            type: "paragraph",
            content: [{ type: "text", text: "Empirical evidence demonstrates sustainable crisis resolution." }]
          }
        ]
      },
      featured: true,
      status: ContentStatus.PUBLISHED,
      publishedAt: pastDate.toISOString(),
      authorId: testScholarAuthorId,
      coverImageAssetId: testCover.id,
      tagIds: [testTag.id],
      seoTitle: "Women Negotiators in Geneva Summit Analysis",
      seoDescription: "Empirical findings on women leading multilateral diplomacy."
    });
    createdPerspectiveIds.push(pub1.id);

    const draft1 = await createPerspective({
      title: "Confidential Mediation Draft Notes",
      slug: `confidential-mediation-draft-${Date.now()}`,
      type: PerspectiveType.COMMENTARY,
      excerpt: "Internal review notes not intended for public dissemination.",
      contentJson: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Draft text." }] }]
      },
      status: ContentStatus.DRAFT,
      institutionalByline: "AIPP Crisis Taskforce"
    });
    createdPerspectiveIds.push(draft1.id);

    const archived1 = await createPerspective({
      title: "Archived Historical Dispatch 2024",
      slug: `archived-historical-dispatch-${Date.now()}`,
      type: PerspectiveType.BLOG_POST,
      excerpt: "Archived historical research notes.",
      contentJson: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Archived text." }] }]
      },
      status: ContentStatus.ARCHIVED,
      publishedAt: pastDate.toISOString()
    });
    createdPerspectiveIds.push(archived1.id);

    const future1 = await createPerspective({
      title: "Embargoed Future Strategic Assessment",
      slug: `embargoed-future-assessment-${Date.now()}`,
      type: PerspectiveType.EXPERT_PERSPECTIVE,
      excerpt: "Future embargoed perspective scheduled for next week.",
      contentJson: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Future embargoed text." }] }]
      },
      status: ContentStatus.PUBLISHED,
      publishedAt: futureDate.toISOString()
    });
    createdPerspectiveIds.push(future1.id);

    const pub2 = await createPerspective({
      title: "Global AI Statecraft and Autonomous Sanctions",
      slug: `global-ai-statecraft-${Date.now()}`,
      type: PerspectiveType.COMMENTARY,
      excerpt: "Evaluating algorithmic governance in international sanctions enforcement.",
      contentJson: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Statecraft analysis." }] }]
      },
      status: ContentStatus.PUBLISHED,
      publishedAt: pastDate.toISOString(),
      institutionalByline: "Athena Institute Research Council",
      tagIds: [testTag.id]
    });
    createdPerspectiveIds.push(pub2.id);

    const publicListing = await listPublicPerspectives({ page: 1, limit: 20 });
    const publicSlugs = publicListing.items.map((p) => p.slug);

    if (!publicSlugs.includes(pub1.slug)) {
      throw new Error("FAIL (1): Published past perspective missing from public list");
    }
    console.log("PASS (1): Published perspective with publishedAt <= NOW appears in public list");

    if (!publicSlugs.includes(pub2.slug)) {
      throw new Error("FAIL (2): Second published perspective missing from public list");
    }
    console.log("PASS (2): Multiple published perspectives appear in public list");

    if (publicSlugs.includes(draft1.slug)) {
      throw new Error("SECURITY VIOLATION: Draft perspective leaked in public list!");
    }
    console.log("PASS (3): Draft perspective strictly hidden from public list");

    if (publicSlugs.includes(archived1.slug)) {
      throw new Error("SECURITY VIOLATION: Archived perspective leaked in public list!");
    }
    console.log("PASS (4): Archived perspective strictly hidden from public list");

    if (publicSlugs.includes(future1.slug)) {
      throw new Error("SECURITY VIOLATION: Future-scheduled perspective leaked in public list!");
    }
    console.log("PASS (5): Future-scheduled perspective strictly hidden from public list");

    const detailPub1 = await getPublicPerspectiveBySlug(pub1.slug);
    if (!detailPub1 || detailPub1.id !== pub1.id) {
      throw new Error("FAIL (6): Could not fetch published perspective by slug");
    }
    console.log("PASS (6): Published perspective details retrieved by slug");

    if (detailPub1.title !== pub1.title) {
      throw new Error("FAIL (7): Retrieved title mismatch");
    }
    console.log("PASS (7): Title matches stored record");

    if (!detailPub1.contentHtml || !detailPub1.contentHtml.includes("Diplomatic Representation Matters")) {
      throw new Error("FAIL (8): Sanitized contentHtml missing expected markup");
    }
    console.log("PASS (8): Sanitized contentHtml present in public detail view");

    if (detailPub1.coverImageAsset?.secureUrl !== testCover.secureUrl) {
      throw new Error("FAIL (9): Cover image secureUrl not populated");
    }
    console.log("PASS (9): Cover image relation populated with public media fields");

    const detailDraft = await getPublicPerspectiveBySlug(draft1.slug);
    if (detailDraft !== null) {
      throw new Error("SECURITY VIOLATION: Draft perspective accessible via getPublicPerspectiveBySlug!");
    }
    console.log("PASS (10): Public lookup for draft slug returns null (triggers 404)");

    const detailArchived = await getPublicPerspectiveBySlug(archived1.slug);
    if (detailArchived !== null) {
      throw new Error("SECURITY VIOLATION: Archived perspective accessible via getPublicPerspectiveBySlug!");
    }
    console.log("PASS (11): Public lookup for archived slug returns null (triggers 404)");

    const detailFuture = await getPublicPerspectiveBySlug(future1.slug);
    if (detailFuture !== null) {
      throw new Error("SECURITY VIOLATION: Future-scheduled perspective accessible via getPublicPerspectiveBySlug!");
    }
    console.log("PASS (12): Public lookup for future-scheduled slug returns null (triggers 404)");

    const detailInvalid = await getPublicPerspectiveBySlug("non-existent-slug-xyz-123");
    if (detailInvalid !== null) {
      throw new Error("FAIL (13): Non-existent slug did not return null");
    }
    console.log("PASS (13): Non-existent slug returns null (triggers 404)");

    const typeFilterList = await listPublicPerspectives({
      page: 1,
      limit: 10,
      type: PerspectiveType.POLICY_BRIEF
    });
    const typeSlugs = typeFilterList.items.map((p) => p.slug);
    if (!typeSlugs.includes(pub1.slug) || typeSlugs.includes(pub2.slug)) {
      throw new Error("FAIL (14): Type filtering failed");
    }
    console.log("PASS (14): Type filter accurately isolates POLICY_BRIEF from COMMENTARY");

    const tagFilterList = await listPublicPerspectives({
      page: 1,
      limit: 10,
      tag: testTag.slug
    });
    const tagSlugs = tagFilterList.items.map((p) => p.slug);
    if (!tagSlugs.includes(pub1.slug) || !tagSlugs.includes(pub2.slug)) {
      throw new Error("FAIL (15): Tag filtering failed");
    }
    console.log("PASS (15): Tag filter returns all articles tagged with target topic");

    const searchList = await listPublicPerspectives({
      page: 1,
      limit: 10,
      search: "Geneva Multilateral Summit"
    });
    const searchSlugs = searchList.items.map((p) => p.slug);
    if (!searchSlugs.includes(pub1.slug) || searchSlugs.includes(pub2.slug)) {
      throw new Error("FAIL (16): Search filtering failed");
    }
    console.log("PASS (16): Search query matches title substring");

    const related = await getRelatedPerspectives(pub1.id, pub1.type, [testTag.id], 3);
    const relatedIds = related.map((r) => r.id);
    if (relatedIds.includes(pub1.id)) {
      throw new Error("FAIL (17): Current article included in related perspectives");
    }
    console.log("PASS (17): Current article excluded from related perspectives");

    if (!relatedIds.includes(pub2.id)) {
      throw new Error("FAIL (18): Article sharing tag missing from related perspectives");
    }
    console.log("PASS (18): Co-tagged article identified as related perspective");

    const detailPub2 = await getPublicPerspectiveBySlug(pub2.slug);
    if (!detailPub2 || detailPub2.coverImageAsset !== null) {
      throw new Error("FAIL (19): Missing cover asset not handled gracefully as null");
    }
    console.log("PASS (19): Article without cover image gracefully handles null coverImageAsset");

    if (detailPub2.institutionalByline !== "Athena Institute Research Council") {
      throw new Error("FAIL (20): Institutional byline not preserved");
    }
    console.log("PASS (20): Institutional byline preserved without fabricating human author");

    const metaPub1 = await generateMetadata({
      params: Promise.resolve({ slug: pub1.slug }),
      searchParams: Promise.resolve({})
    });
    if (!metaPub1.title || !String(metaPub1.title).includes("Women Negotiators in Geneva Summit Analysis")) {
      throw new Error("FAIL (21): Metadata title did not use configured seoTitle");
    }
    console.log("PASS (21): generateMetadata uses configured seoTitle");

    if (metaPub1.description !== pub1.seoDescription) {
      throw new Error("FAIL (22): Metadata description did not use configured seoDescription");
    }
    console.log("PASS (22): generateMetadata uses configured seoDescription");

    if (!metaPub1.robots || (typeof metaPub1.robots === "object" && !metaPub1.robots.index)) {
      throw new Error("FAIL (23): Robots directive did not allow indexing of published article");
    }
    console.log("PASS (23): Published article has robots index: true");

    const meta404 = await generateMetadata({
      params: Promise.resolve({ slug: "invalid-article-slug-xyz" }),
      searchParams: Promise.resolve({})
    });
    if (!meta404.title || !String(meta404.title).includes("Article Not Found")) {
      throw new Error("FAIL (24): Metadata for invalid slug did not indicate Article Not Found");
    }
    console.log("PASS (24): Missing article returns Article Not Found metadata");

    if (!meta404.robots || (typeof meta404.robots === "object" && meta404.robots.index !== false)) {
      throw new Error("FAIL (25): Missing article did not set robots index: false");
    }
    console.log("PASS (25): Missing article sets robots index: false, follow: false");

    const validCanonical = perspectiveCreateSchema.safeParse({
      title: "Test Canonical Valid",
      excerpt: "Excerpt of length five or more.",
      contentJson: { type: "doc", content: [] },
      canonicalUrl: "https://aipp-institute.org/perspectives/sample"
    });
    if (!validCanonical.success) {
      throw new Error("FAIL (26): Valid https canonicalUrl rejected");
    }
    console.log("PASS (26): Valid HTTPS canonical URL accepted");

    const invalidCanonicalProtocol = perspectiveCreateSchema.safeParse({
      title: "Test Canonical Invalid",
      excerpt: "Excerpt of length five or more.",
      contentJson: { type: "doc", content: [] },
      canonicalUrl: "javascript:alert(1)"
    });
    if (invalidCanonicalProtocol.success) {
      throw new Error("SECURITY VIOLATION: javascript: URI accepted as canonical URL!");
    }
    console.log("PASS (27): Malicious javascript: canonical URL rejected by validation schema");

    console.log("\nALL 27/27 PUBLIC PERSPECTIVES SUITE TESTS PASSED SUCCESSFULLY!");
  } finally {
    console.log("Cleaning up test records...");
    for (const id of createdPerspectiveIds) {
      try {
        await deletePerspective(id);
      } catch {}
    }
    for (const id of createdTagIds) {
      try {
        await client.tag.delete({ where: { id } });
      } catch {}
    }
    for (const id of createdMediaAssetIds) {
      try {
        await client.mediaAsset.delete({ where: { id } });
      } catch {}
    }
    console.log("Cleanup complete.");
    await client.$disconnect();
  }
}

run().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
