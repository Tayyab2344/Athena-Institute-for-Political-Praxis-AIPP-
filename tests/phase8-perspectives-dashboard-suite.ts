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

  console.log(`=== STARTING PHASE 8.2.2 PERSPECTIVES EDITORIAL DASHBOARD SUITE ON ${connection.host} ===`);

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
        email: `p822-editor-${Date.now()}@aipp-test.local`,
        name: "P822 Editor",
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
        email: `p822-inquiry-${Date.now()}@aipp-test.local`,
        name: "P822 Inquiry Mgr",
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
        publicId: `aipp/perspectives/covers/p822-${tag}-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/aipp/perspectives/covers/p822-${tag}-${runId}.jpg`,
        originalFilename: `p822-${tag}-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 52000,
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
    const unauthGetRes = await adminPerspectivesGet(makeRequest("http://localhost:3000/api/admin/perspectives"));
    assert(unauthGetRes.status === 401, "Editorial listing endpoint rejects unauthenticated access (401)");

    const inquiryGetRes = await adminPerspectivesGet(
      makeRequest("http://localhost:3000/api/admin/perspectives", {
        sessionToken: inquirySession.rawToken
      })
    );
    assert(inquiryGetRes.status === 403, "Editorial listing endpoint forbids INQUIRY_MANAGER role (403)");

    const editorGetRes = await adminPerspectivesGet(
      makeRequest("http://localhost:3000/api/admin/perspectives", {
        sessionToken: editorSession.rawToken
      })
    );
    assert(editorGetRes.status === 200, "Editorial listing endpoint authorizes EDITOR role (200)");

    const author = await client.author.create({
      data: {
        name: `Senior Scholar ${runId}`,
        slug: `senior-scholar-${runId}`,
        affiliation: "Athena Policy Institute",
        position: "Senior Director"
      }
    });
    createdAuthorIds.push(author.id);

    const coverAsset = await makeAsset("cover");
    const ogAsset = await makeAsset("og");

    const article1Req = makeRequest("http://localhost:3000/api/admin/perspectives", {
      method: "POST",
      sessionToken: editorSession.rawToken,
      body: {
        title: `Editorial Analysis Alpha ${runId}`,
        type: PerspectiveType.POLICY_BRIEF,
        excerpt: "An executive briefing on strategic technological sovereignty.",
        contentJson: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "Technological sovereignty constitutes a " },
                { type: "text", text: "cornerstone", marks: [{ type: "bold" }] },
                { type: "text", text: " of modern institutional strategy." }
              ]
            },
            {
              type: "heading",
              attrs: { level: 2 },
              content: [{ type: "text", text: "Key Strategic Findings" }]
            },
            {
              type: "bulletList",
              content: [
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "Strengthen resilient computational infrastructure" }]
                    }
                  ]
                },
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "Establish verified multi-tier audit mechanisms" }]
                    }
                  ]
                }
              ]
            },
            {
              type: "blockquote",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Sovereignty requires proactive institutional foresight." }]
                }
              ]
            }
          ]
        },
        status: ContentStatus.DRAFT,
        authorId: author.id,
        institutionalByline: "AIPP Strategic Taskforce",
        coverImageAssetId: coverAsset.id,
        ogImageAssetId: ogAsset.id,
        featured: true,
        tagNames: [`strategy-${runId}`, `sovereignty-${runId}`],
        seoTitle: "Editorial Analysis Alpha SEO",
        seoDescription: "Analysis Alpha search engine description"
      }
    });

    const article1Res = await adminPerspectivesPost(article1Req);
    assert(article1Res.status === 201, "Admin dashboard creates new perspective (201 Created)");
    const article1 = await article1Res.json();
    createdPerspectiveIds.push(article1.id);

    assert(article1.slug === `editorial-analysis-alpha-${runId}`, "Auto-derives URL slug from title");
    assert(article1.type === PerspectiveType.POLICY_BRIEF, "Persists Policy Brief type");
    assert(article1.status === ContentStatus.DRAFT, "Initial state saved as DRAFT");
    assert(article1.featured === true, "Persists featured flag as true");
    assert(article1.contentHtml.includes("<strong>cornerstone</strong>"), "TipTap ProseMirror bold rendered to HTML");
    assert(article1.contentHtml.includes("<h2>Key Strategic Findings</h2>"), "TipTap ProseMirror H2 rendered to HTML");
    assert(article1.contentHtml.includes("<ul><li><p>Strengthen resilient"), "TipTap ProseMirror list rendered to HTML");
    assert(article1.contentHtml.includes("<blockquote><p>Sovereignty requires"), "TipTap ProseMirror blockquote rendered to HTML");
    assert(article1.readingTimeMinutes >= 1, "Computes positive reading time");
    assert(article1.tags.length === 2, "Associates 2 topic tags");
    article1.tags.forEach((t: { tag: { id: string } }) => createdTagIds.push(t.tag.id));

    const refreshedCover = await client.mediaAsset.findUniqueOrThrow({ where: { id: coverAsset.id } });
    const refreshedOg = await client.mediaAsset.findUniqueOrThrow({ where: { id: ogAsset.id } });
    assert(refreshedCover.status === MediaAssetStatus.ATTACHED, "Cover asset synchronized to ATTACHED status");
    assert(refreshedOg.status === MediaAssetStatus.ATTACHED, "OG asset synchronized to ATTACHED status");

    const article2Req = makeRequest("http://localhost:3000/api/admin/perspectives", {
      method: "POST",
      sessionToken: editorSession.rawToken,
      body: {
        title: `Commentary Beta ${runId}`,
        type: PerspectiveType.COMMENTARY,
        excerpt: "A sharp reflection on global regulatory harmonisation.",
        contentJson: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Regulatory alignment remains fragmented across borders." }]
            }
          ]
        },
        status: ContentStatus.PUBLISHED,
        featured: false,
        tagNames: [`governance-${runId}`]
      }
    });
    const article2Res = await adminPerspectivesPost(article2Req);
    assert(article2Res.status === 201, "Creates second perspective article");
    const article2 = await article2Res.json();
    createdPerspectiveIds.push(article2.id);
    article2.tags.forEach((t: { tag: { id: string } }) => createdTagIds.push(t.tag.id));

    const listAllRes = await adminPerspectivesGet(
      makeRequest("http://localhost:3000/api/admin/perspectives", {
        sessionToken: editorSession.rawToken
      })
    );
    assert(listAllRes.status === 200, "Dashboard retrieves perspectives list (200)");
    const listAllJson = await listAllRes.json();
    assert(listAllJson.items.some((i: { id: string }) => i.id === article1.id), "Listing contains article 1");
    assert(listAllJson.items.some((i: { id: string }) => i.id === article2.id), "Listing contains article 2");
    assert(listAllJson.pagination.total >= 2, "Pagination total count accurately reflects database items");

    const filterStatusDraftRes = await adminPerspectivesGet(
      makeRequest("http://localhost:3000/api/admin/perspectives?status=DRAFT", {
        sessionToken: editorSession.rawToken
      })
    );
    const filterStatusDraftJson = await filterStatusDraftRes.json();
    assert(filterStatusDraftJson.items.some((i: { id: string }) => i.id === article1.id), "Status filter DRAFT includes article 1");
    assert(!filterStatusDraftJson.items.some((i: { id: string }) => i.id === article2.id), "Status filter DRAFT excludes article 2");

    const filterStatusPubRes = await adminPerspectivesGet(
      makeRequest("http://localhost:3000/api/admin/perspectives?status=PUBLISHED", {
        sessionToken: editorSession.rawToken
      })
    );
    const filterStatusPubJson = await filterStatusPubRes.json();
    assert(filterStatusPubJson.items.some((i: { id: string }) => i.id === article2.id), "Status filter PUBLISHED includes article 2");
    assert(!filterStatusPubJson.items.some((i: { id: string }) => i.id === article1.id), "Status filter PUBLISHED excludes article 1");

    const filterTypeRes = await adminPerspectivesGet(
      makeRequest(`http://localhost:3000/api/admin/perspectives?type=${PerspectiveType.POLICY_BRIEF}`, {
        sessionToken: editorSession.rawToken
      })
    );
    const filterTypeJson = await filterTypeRes.json();
    assert(filterTypeJson.items.some((i: { id: string }) => i.id === article1.id), "Type filter POLICY_BRIEF includes article 1");
    assert(!filterTypeJson.items.some((i: { id: string }) => i.id === article2.id), "Type filter POLICY_BRIEF excludes article 2");

    const filterAuthorRes = await adminPerspectivesGet(
      makeRequest(`http://localhost:3000/api/admin/perspectives?authorId=${author.id}`, {
        sessionToken: editorSession.rawToken
      })
    );
    const filterAuthorJson = await filterAuthorRes.json();
    assert(filterAuthorJson.items.some((i: { id: string }) => i.id === article1.id), "Author filter includes article 1");
    assert(!filterAuthorJson.items.some((i: { id: string }) => i.id === article2.id), "Author filter excludes article 2");

    const filterFeaturedRes = await adminPerspectivesGet(
      makeRequest("http://localhost:3000/api/admin/perspectives?featured=true", {
        sessionToken: editorSession.rawToken
      })
    );
    const filterFeaturedJson = await filterFeaturedRes.json();
    assert(filterFeaturedJson.items.some((i: { id: string }) => i.id === article1.id), "Featured filter includes article 1");
    assert(!filterFeaturedJson.items.some((i: { id: string }) => i.id === article2.id), "Featured filter excludes article 2");

    const searchRes = await adminPerspectivesGet(
      makeRequest(`http://localhost:3000/api/admin/perspectives?search=technological%20sovereignty`, {
        sessionToken: editorSession.rawToken
      })
    );
    const searchJson = await searchRes.json();
    assert(searchJson.items.some((i: { id: string }) => i.id === article1.id), "Search query matches article 1 excerpt");

    const fetchDetailRes = await adminPerspectiveIdGet(
      makeRequest(`http://localhost:3000/api/admin/perspectives/${article1.id}`, {
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: article1.id }) }
    );
    assert(fetchDetailRes.status === 200, "Admin can retrieve perspective detail by ID (200)");
    const detailJson = await fetchDetailRes.json();
    assert(detailJson.title === `Editorial Analysis Alpha ${runId}`, "Detail view returns verified title");
    assert(detailJson.author.name === `Senior Scholar ${runId}`, "Detail view populates author scholar relation");
    assert(detailJson.coverImageAsset.secureUrl.includes("cover"), "Detail view populates cover media asset");

    const previewDraftRes = await publicPerspectiveSlugGet(
      makeRequest(`http://localhost:3000/api/perspectives/${article1.slug}`, {
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ slug: article1.slug }) }
    );
    assert(previewDraftRes.status === 200, "Admin preview returns 200 for draft perspective");
    const previewJson = await previewDraftRes.json();
    assert(previewJson.isPreview === true, "Admin draft preview sets isPreview flag to true");

    const unauthPreviewRes = await publicPerspectiveSlugGet(
      makeRequest(`http://localhost:3000/api/perspectives/${article1.slug}`),
      { params: Promise.resolve({ slug: article1.slug }) }
    );
    assert(unauthPreviewRes.status === 404, "Public request cannot preview draft perspective (404 Not Found)");

    const editReq = makeRequest(`http://localhost:3000/api/admin/perspectives/${article1.id}`, {
      method: "PATCH",
      sessionToken: editorSession.rawToken,
      body: {
        title: `Updated Analysis Alpha ${runId}`,
        status: ContentStatus.PUBLISHED,
        coverImageAssetId: null
      }
    });
    const editRes = await adminPerspectiveIdPatch(editReq, {
      params: Promise.resolve({ id: article1.id })
    });
    assert(editRes.status === 200, "PATCH updates title, transitions to PUBLISHED, and removes cover image");
    const editedPersp = await editRes.json();
    assert(editedPersp.title === `Updated Analysis Alpha ${runId}`, "Title updated");
    assert(editedPersp.status === ContentStatus.PUBLISHED, "Status transitioned to PUBLISHED");
    assert(editedPersp.publishedAt !== null, "publishedAt timestamp automatically assigned upon publish");

    const unlinkedCover = await client.mediaAsset.findUniqueOrThrow({ where: { id: coverAsset.id } });
    assert(unlinkedCover.status === MediaAssetStatus.UPLOADED, "Unlinked cover image status automatically reverts to UPLOADED");

    const publicViewRes = await publicPerspectiveSlugGet(
      makeRequest(`http://localhost:3000/api/perspectives/${article1.slug}`),
      { params: Promise.resolve({ slug: article1.slug }) }
    );
    assert(publicViewRes.status === 200, "Published perspective now publicly accessible (200 OK)");

    const archiveReq = makeRequest(`http://localhost:3000/api/admin/perspectives/${article1.id}`, {
      method: "PATCH",
      sessionToken: editorSession.rawToken,
      body: {
        status: ContentStatus.ARCHIVED
      }
    });
    const archiveRes = await adminPerspectiveIdPatch(archiveReq, {
      params: Promise.resolve({ id: article1.id })
    });
    assert(archiveRes.status === 200, "PATCH transitions perspective to ARCHIVED");
    const archivedPersp = await archiveRes.json();
    assert(archivedPersp.status === ContentStatus.ARCHIVED, "Status is now ARCHIVED");

    const publicArchivedRes = await publicPerspectiveSlugGet(
      makeRequest(`http://localhost:3000/api/perspectives/${article1.slug}`),
      { params: Promise.resolve({ slug: article1.slug }) }
    );
    assert(publicArchivedRes.status === 404, "Archived perspective is hidden from public view (404)");

    const delete1Res = await adminPerspectiveIdDelete(
      makeRequest(`http://localhost:3000/api/admin/perspectives/${article1.id}`, {
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: article1.id }) }
    );
    assert(delete1Res.status === 200, "DELETE deletes article 1 (200 OK)");

    const delete2Res = await adminPerspectiveIdDelete(
      makeRequest(`http://localhost:3000/api/admin/perspectives/${article2.id}`, {
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: article2.id }) }
    );
    assert(delete2Res.status === 200, "DELETE deletes article 2 (200 OK)");

    const unlinkedOg = await client.mediaAsset.findUniqueOrThrow({ where: { id: ogAsset.id } });
    assert(unlinkedOg.status === MediaAssetStatus.UPLOADED, "Deleted article's OG asset status reverts to UPLOADED");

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

