import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

const connection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = connection.url;

function makeRequest(
  url: string,
  options?: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: Record<string, unknown>;
    sessionToken?: string;
  }
): Request {
  const headers: Record<string, string> = {
    Host: "localhost:3000",
    Origin: "http://localhost:3000",
    "Content-Type": "application/json"
  };
  if (options?.sessionToken) {
    headers["Cookie"] = `aipp_admin_session=${options.sessionToken}`;
  }
  return new Request(url, {
    method: options?.method ?? "GET",
    headers,
    body: options?.body ? JSON.stringify(options.body) : undefined
  });
}

async function run() {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.includes("ep-bitter-haze")) {
    throw new Error("SAFETY VIOLATION: Production database targeted!");
  }

  const {
    AdminRole,
    AdminStatus,
    ContentStatus,
    MediaAssetStatus,
    MediaAssetType,
    MediaProvider,
    PerspectiveType
  } = await import("@prisma/client");
  const { prisma: client } = await import("@/lib/prisma");
  const { createAdminSession } = await import("@/lib/auth/session");
  const { GET: adminPerspectivesGet, POST: adminPerspectivesPost } = await import("@/app/api/admin/perspectives/route");
  const {
    GET: adminPerspectiveIdGet,
    PATCH: adminPerspectiveIdPatch,
    DELETE: adminPerspectiveIdDelete
  } = await import("@/app/api/admin/perspectives/[id]/route");
  const { GET: publicPerspectivesGet } = await import("@/app/api/perspectives/route");
  const { GET: publicPerspectiveSlugGet } = await import("@/app/api/perspectives/[slug]/route");

  for (let i = 0; i < 5; i++) {
    try {
      await client.$connect();
      break;
    } catch (e) {
      if (i === 4) throw e;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  console.log(`=== STARTING PHASE 8.2.1 PERSPECTIVES CMS BACKEND SUITE ON ${connection.host} ===`);

  const superAdmin = await client.adminUser.findFirstOrThrow({
    where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE }
  });

  let editorUser = await client.adminUser.findFirst({
    where: { role: AdminRole.EDITOR, status: AdminStatus.ACTIVE }
  });
  let createdEditorId: string | undefined;
  if (!editorUser) {
    editorUser = await client.adminUser.create({
      data: {
        email: `p821-editor-${Date.now()}@aipp-test.local`,
        name: "P821 Editor",
        passwordHash: "not-used",
        role: AdminRole.EDITOR,
        status: AdminStatus.ACTIVE
      }
    });
    createdEditorId = editorUser.id;
  }

  let inquiryUser = await client.adminUser.findFirst({
    where: { role: AdminRole.INQUIRY_MANAGER, status: AdminStatus.ACTIVE }
  });
  let createdInquiryId: string | undefined;
  if (!inquiryUser) {
    inquiryUser = await client.adminUser.create({
      data: {
        email: `p821-inquiry-${Date.now()}@aipp-test.local`,
        name: "P821 Inquiry Mgr",
        passwordHash: "not-used",
        role: AdminRole.INQUIRY_MANAGER,
        status: AdminStatus.ACTIVE
      }
    });
    createdInquiryId = inquiryUser.id;
  }

  const superSession = await createAdminSession(superAdmin.id);
  const editorSession = await createAdminSession(editorUser.id);
  const inquirySession = await createAdminSession(inquiryUser.id);

  const runId = Date.now().toString().slice(-6);
  const createdPerspectiveIds: string[] = [];
  const createdAssetIds: string[] = [];
  const createdTagIds: string[] = [];
  const createdAuthorIds: string[] = [];

  async function makeAsset(tag: string) {
    const asset = await client.mediaAsset.create({
      data: {
        publicId: `aipp/perspectives/covers/test-${tag}-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/aipp/perspectives/covers/test-${tag}-${runId}.jpg`,
        originalFilename: `test-${tag}-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 45000,
        folder: "aipp/perspectives/covers",
        status: MediaAssetStatus.UPLOADED
      }
    });
    createdAssetIds.push(asset.id);
    return asset;
  }

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition: boolean, msg: string) {
    totalTests++;
    if (!condition) {
      console.error(`FAIL: ${msg}`);
      throw new Error(`Assertion failed: ${msg}`);
    }
    passedTests++;
    console.log(`PASS (${passedTests}): ${msg}`);
  }

  try {
    const unauthGetReq = makeRequest("http://localhost:3000/api/admin/perspectives");
    const unauthGetRes = await adminPerspectivesGet(unauthGetReq);
    assert(unauthGetRes.status === 401, "Unauthenticated GET /api/admin/perspectives returns 401");

    const unauthPostReq = makeRequest("http://localhost:3000/api/admin/perspectives", {
      method: "POST",
      body: { title: "Test Title" }
    });
    const unauthPostRes = await adminPerspectivesPost(unauthPostReq);
    assert(unauthPostRes.status === 401, "Unauthenticated POST /api/admin/perspectives returns 401");

    const inquiryGetReq = makeRequest("http://localhost:3000/api/admin/perspectives", {
      sessionToken: inquirySession.rawToken
    });
    const inquiryGetRes = await adminPerspectivesGet(inquiryGetReq);
    assert(inquiryGetRes.status === 403, "INQUIRY_MANAGER role GET /api/admin/perspectives returns 403");

    const inquiryPostReq = makeRequest("http://localhost:3000/api/admin/perspectives", {
      method: "POST",
      sessionToken: inquirySession.rawToken,
      body: { title: "Test Title" }
    });
    const inquiryPostRes = await adminPerspectivesPost(inquiryPostReq);
    assert(inquiryPostRes.status === 403, "INQUIRY_MANAGER role POST /api/admin/perspectives returns 403");

    const editorGetReq = makeRequest("http://localhost:3000/api/admin/perspectives", {
      sessionToken: editorSession.rawToken
    });
    const editorGetRes = await adminPerspectivesGet(editorGetReq);
    assert(editorGetRes.status === 200, "EDITOR role GET /api/admin/perspectives returns 200");

    const superGetReq = makeRequest("http://localhost:3000/api/admin/perspectives", {
      sessionToken: superSession.rawToken
    });
    const superGetRes = await adminPerspectivesGet(superGetReq);
    assert(superGetRes.status === 200, "SUPER_ADMIN role GET /api/admin/perspectives returns 200");

    const invalidShortTitleReq = makeRequest("http://localhost:3000/api/admin/perspectives", {
      method: "POST",
      sessionToken: editorSession.rawToken,
      body: {
        title: "Ab",
        excerpt: "Valid excerpt for perspective",
        contentJson: { type: "doc", content: [] }
      }
    });
    const invalidShortTitleRes = await adminPerspectivesPost(invalidShortTitleReq);
    assert(invalidShortTitleRes.status === 400, "Validation failure on short title returns 400");

    const invalidReadingTimeReq = makeRequest("http://localhost:3000/api/admin/perspectives", {
      method: "POST",
      sessionToken: editorSession.rawToken,
      body: {
        title: `Valid Title ${runId}`,
        excerpt: "Valid excerpt for perspective",
        contentJson: { type: "doc", content: [] },
        readingTimeMinutes: 0
      }
    });
    const invalidReadingTimeRes = await adminPerspectivesPost(invalidReadingTimeReq);
    assert(invalidReadingTimeRes.status === 400, "Validation failure on non-positive readingTimeMinutes returns 400");

    const author = await client.author.create({
      data: {
        name: `Test Scholar ${runId}`,
        slug: `test-scholar-${runId}`,
        affiliation: "AIPP Research Fellow",
        position: "Senior Analyst"
      }
    });
    createdAuthorIds.push(author.id);

    const asset1 = await makeAsset("cover1");
    const asset2 = await makeAsset("og1");
    assert(asset1.status === MediaAssetStatus.UPLOADED, "New cover asset initially UPLOADED");
    assert(asset2.status === MediaAssetStatus.UPLOADED, "New OG asset initially UPLOADED");

    const createSuccessReq = makeRequest("http://localhost:3000/api/admin/perspectives", {
      method: "POST",
      sessionToken: editorSession.rawToken,
      body: {
        title: `AI Safety Horizon ${runId}`,
        type: PerspectiveType.POLICY_BRIEF,
        excerpt: "An in-depth analysis of emerging AI safety trajectories.",
        contentJson: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "Autonomous safety verification is " },
                { type: "text", text: "vital", marks: [{ type: "bold" }] },
                { type: "text", text: " for mission critical infrastructure." }
              ]
            },
            {
              type: "heading",
              attrs: { level: 2 },
              content: [{ type: "text", text: "Policy Directives" }]
            }
          ]
        },
        status: ContentStatus.DRAFT,
        authorId: author.id,
        institutionalByline: "AIPP Safety Taskforce",
        coverImageAssetId: asset1.id,
        ogImageAssetId: asset2.id,
        tagNames: [`ai-ethics-${runId}`, `governance-${runId}`],
        seoTitle: "AI Safety Horizon SEO",
        seoDescription: "AI Safety Horizon description for search engines"
      }
    });
    const createSuccessRes = await adminPerspectivesPost(createSuccessReq);
    if (createSuccessRes.status !== 201) {
      console.error("Create failed with status:", createSuccessRes.status, await createSuccessRes.json());
    }
    assert(createSuccessRes.status === 201, "POST /api/admin/perspectives returns 201 Created");
    const createdPersp = await createSuccessRes.json();
    createdPerspectiveIds.push(createdPersp.id);
    assert(createdPersp.slug === `ai-safety-horizon-${runId}`, "Auto-generated slug matches title");
    assert(createdPersp.status === ContentStatus.DRAFT, "Initial status is DRAFT");
    assert(createdPersp.contentHtml.includes("<strong>vital</strong>"), "ProseMirror bold rendered to strong HTML");
    assert(createdPersp.contentHtml.includes("<h2>Policy Directives</h2>"), "ProseMirror heading rendered to h2 HTML");
    assert(createdPersp.readingTimeMinutes >= 1, "Reading time computed as positive integer");
    assert(createdPersp.tags.length === 2, "Two tags successfully associated");
    createdPersp.tags.forEach((t: { tag: { id: string } }) => createdTagIds.push(t.tag.id));

    const refreshedAsset1 = await client.mediaAsset.findUniqueOrThrow({ where: { id: asset1.id } });
    const refreshedAsset2 = await client.mediaAsset.findUniqueOrThrow({ where: { id: asset2.id } });
    assert(refreshedAsset1.status === MediaAssetStatus.ATTACHED, "Cover asset status transitioned to ATTACHED");
    assert(refreshedAsset2.status === MediaAssetStatus.ATTACHED, "OG asset status transitioned to ATTACHED");

    const duplicateTitleReq = makeRequest("http://localhost:3000/api/admin/perspectives", {
      method: "POST",
      sessionToken: editorSession.rawToken,
      body: {
        title: `AI Safety Horizon ${runId}`,
        excerpt: "Another duplicate perspective title.",
        contentJson: { type: "doc", content: [] }
      }
    });
    const duplicateTitleRes = await adminPerspectivesPost(duplicateTitleReq);
    assert(duplicateTitleRes.status === 201, "Creating perspective with existing title generates slug-2");
    const duplicatePersp = await duplicateTitleRes.json();
    createdPerspectiveIds.push(duplicatePersp.id);
    assert(duplicatePersp.slug === `ai-safety-horizon-${runId}-2`, "Duplicate slug handled cleanly with suffix -2");

    const explicitConflictReq = makeRequest("http://localhost:3000/api/admin/perspectives", {
      method: "POST",
      sessionToken: editorSession.rawToken,
      body: {
        title: "Distinct Title",
        slug: `ai-safety-horizon-${runId}`,
        excerpt: "Explicit conflicting slug.",
        contentJson: { type: "doc", content: [] }
      }
    });
    const explicitConflictRes = await adminPerspectivesPost(explicitConflictReq);
    assert(explicitConflictRes.status === 409, "Explicit conflicting slug returns 409 Conflict");

    const xssReq = makeRequest("http://localhost:3000/api/admin/perspectives", {
      method: "POST",
      sessionToken: editorSession.rawToken,
      body: {
        title: `XSS Sanitization Test ${runId}`,
        excerpt: "Testing defense against malicious injection.",
        contentJson: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Malicious link",
                  marks: [{ type: "link", attrs: { href: "javascript:alert('xss')" } }]
                }
              ]
            }
          ]
        },
        contentHtml: `<p>Safe text</p><script>alert('xss')</script><img src="x" onerror="alert(1)" /><a href="javascript:void(0)">Bad Link</a>`
      }
    });
    const xssRes = await adminPerspectivesPost(xssReq);
    assert(xssRes.status === 201, "Perspective created with sanitized HTML");
    const xssPersp = await xssRes.json();
    createdPerspectiveIds.push(xssPersp.id);
    assert(!xssPersp.contentHtml.includes("<script>"), "Sanitizer stripped script tag");
    assert(!xssPersp.contentHtml.includes("onerror"), "Sanitizer stripped onerror handler");
    assert(!xssPersp.contentHtml.includes("javascript:"), "Sanitizer stripped javascript: URI");
    assert(xssPersp.contentHtml.includes("<p>Safe text</p>"), "Sanitizer preserved valid HTML paragraph");

    const publicListReq = makeRequest("http://localhost:3000/api/perspectives");
    const publicListRes = await publicPerspectivesGet(publicListReq);
    assert(publicListRes.status === 200, "Public GET /api/perspectives returns 200");
    const publicList = await publicListRes.json();
    const draftFoundInPublic = publicList.items.some((item: { id: string }) => item.id === createdPersp.id);
    assert(!draftFoundInPublic, "Draft perspective is hidden from public listing");

    const publicSlugReq = makeRequest(`http://localhost:3000/api/perspectives/${createdPersp.slug}`);
    const publicSlugRes = await publicPerspectiveSlugGet(publicSlugReq, {
      params: Promise.resolve({ slug: createdPersp.slug })
    });
    assert(publicSlugRes.status === 404, "Draft perspective returns 404 on public slug lookup for unauthenticated users");

    const adminPreviewReq = makeRequest(`http://localhost:3000/api/perspectives/${createdPersp.slug}`, {
      sessionToken: editorSession.rawToken
    });
    const adminPreviewRes = await publicPerspectiveSlugGet(adminPreviewReq, {
      params: Promise.resolve({ slug: createdPersp.slug })
    });
    assert(adminPreviewRes.status === 200, "Draft perspective returns 200 for authorized admin session preview");
    const adminPreviewJson = await adminPreviewRes.json();
    assert(adminPreviewJson.isPreview === true, "Admin draft preview sets isPreview flag to true");

    const publishReq = makeRequest(`http://localhost:3000/api/admin/perspectives/${createdPersp.id}`, {
      method: "PATCH",
      sessionToken: editorSession.rawToken,
      body: {
        status: ContentStatus.PUBLISHED
      }
    });
    const publishRes = await adminPerspectiveIdPatch(publishReq, {
      params: Promise.resolve({ id: createdPersp.id })
    });
    assert(publishRes.status === 200, "PATCH /api/admin/perspectives/[id] transitions status to PUBLISHED");
    const publishedPersp = await publishRes.json();
    assert(publishedPersp.status === ContentStatus.PUBLISHED, "Status is now PUBLISHED");
    assert(publishedPersp.publishedAt !== null, "publishedAt timestamp automatically set on publish");

    const publishedPublicSlugReq = makeRequest(`http://localhost:3000/api/perspectives/${createdPersp.slug}`);
    const publishedPublicSlugRes = await publicPerspectiveSlugGet(publishedPublicSlugReq, {
      params: Promise.resolve({ slug: createdPersp.slug })
    });
    assert(publishedPublicSlugRes.status === 200, "Published perspective returns 200 on public slug lookup");
    const publishedPublicJson = await publishedPublicSlugRes.json();
    assert(publishedPublicJson.publishingClaimedAt === undefined, "Internal publishingClaimedAt excluded from public payload");
    assert(publishedPublicJson.publishingWorkerId === undefined, "Internal publishingWorkerId excluded from public payload");
    assert(publishedPublicJson.publishAttempts === undefined, "Internal publishAttempts excluded from public payload");
    assert(publishedPublicJson.lastPublishError === undefined, "Internal lastPublishError excluded from public payload");
    assert(publishedPublicJson.author.name === `Test Scholar ${runId}`, "Author relation populated in public payload");
    assert(publishedPublicJson.coverImageAsset.secureUrl.includes("cover1"), "Cover image populated in public payload");

    const filterTypeReq = makeRequest(`http://localhost:3000/api/perspectives?type=${PerspectiveType.POLICY_BRIEF}`);
    const filterTypeRes = await publicPerspectivesGet(filterTypeReq);
    const filterTypeJson = await filterTypeRes.json();
    assert(filterTypeJson.items.some((i: { id: string }) => i.id === createdPersp.id), "Public type filter includes target perspective");

    const searchReq = makeRequest(`http://localhost:3000/api/perspectives?search=emerging%20AI%20safety`);
    const searchRes = await publicPerspectivesGet(searchReq);
    const searchJson = await searchRes.json();
    assert(searchJson.items.some((i: { id: string }) => i.id === createdPersp.id), "Public full-text search matches excerpt");

    const updateReq = makeRequest(`http://localhost:3000/api/admin/perspectives/${createdPersp.id}`, {
      method: "PATCH",
      sessionToken: editorSession.rawToken,
      body: {
        coverImageAssetId: null,
        title: `Updated Safety Horizon ${runId}`
      }
    });
    const updateRes = await adminPerspectiveIdPatch(updateReq, {
      params: Promise.resolve({ id: createdPersp.id })
    });
    assert(updateRes.status === 200, "PATCH successfully updates title and removes cover image");
    const unlinkedAsset1 = await client.mediaAsset.findUniqueOrThrow({ where: { id: asset1.id } });
    assert(unlinkedAsset1.status === MediaAssetStatus.UPLOADED, "Unlinked cover asset status reverts to UPLOADED");

    const getAdminReq = makeRequest(`http://localhost:3000/api/admin/perspectives/${createdPersp.id}`, {
      sessionToken: editorSession.rawToken
    });
    const getAdminRes = await adminPerspectiveIdGet(getAdminReq, {
      params: Promise.resolve({ id: createdPersp.id })
    });
    assert(getAdminRes.status === 200, "GET /api/admin/perspectives/[id] returns 200");
    const getAdminJson = await getAdminRes.json();
    assert(getAdminJson.title === `Updated Safety Horizon ${runId}`, "Admin detail view returns updated title");

    const deleteReq = makeRequest(`http://localhost:3000/api/admin/perspectives/${createdPersp.id}`, {
      method: "DELETE",
      sessionToken: editorSession.rawToken
    });
    const deleteRes = await adminPerspectiveIdDelete(deleteReq, {
      params: Promise.resolve({ id: createdPersp.id })
    });
    assert(deleteRes.status === 200, "DELETE /api/admin/perspectives/[id] returns 200");
    const unlinkedAsset2 = await client.mediaAsset.findUniqueOrThrow({ where: { id: asset2.id } });
    assert(unlinkedAsset2.status === MediaAssetStatus.UPLOADED, "Deleted perspective's OG asset reverts to UPLOADED");

    console.log(`\nALL ${passedTests}/${totalTests} TESTS PASSED SUCCESSFULLY!`);
  } finally {
    console.log("Cleaning up test records...");
    if (createdPerspectiveIds.length > 0) {
      await client.perspective.deleteMany({ where: { id: { in: createdPerspectiveIds } } }).catch(() => {});
    }
    if (createdAssetIds.length > 0) {
      await client.mediaAsset.deleteMany({ where: { id: { in: createdAssetIds } } }).catch(() => {});
    }
    if (createdAuthorIds.length > 0) {
      await client.author.deleteMany({ where: { id: { in: createdAuthorIds } } }).catch(() => {});
    }
    if (createdTagIds.length > 0) {
      await client.tag.deleteMany({ where: { id: { in: createdTagIds } } }).catch(() => {});
    }
    if (superSession?.session?.id) {
      await client.adminSession.delete({ where: { id: superSession.session.id } }).catch(() => {});
    }
    if (editorSession?.session?.id) {
      await client.adminSession.delete({ where: { id: editorSession.session.id } }).catch(() => {});
    }
    if (inquirySession?.session?.id) {
      await client.adminSession.delete({ where: { id: inquirySession.session.id } }).catch(() => {});
    }
    if (createdEditorId) {
      await client.adminUser.delete({ where: { id: createdEditorId } }).catch(() => {});
    }
    if (createdInquiryId) {
      await client.adminUser.delete({ where: { id: createdInquiryId } }).catch(() => {});
    }
    await client.$disconnect();
    console.log("Cleanup complete.");
  }
}

run().catch((err) => {
  console.error("Test suite execution failed:", err);
  process.exit(1);
});
