import {
  AdminRole,
  AdminStatus,
  MediaAssetStatus,
  MediaAssetType,
  MediaProvider,
  PublicationStatus,
  PublicationType
} from "@prisma/client";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

function makeRequest(
  url: string,
  options?: {
    method?: "GET" | "POST" | "PUT" | "DELETE";
    body?: Record<string, unknown>;
    sessionToken?: string;
    origin?: string | null;
  }
): Request {
  const headers: Record<string, string> = {
    Host: "localhost:3000",
    "Content-Type": "application/json"
  };
  if (options?.origin !== null) {
    headers["Origin"] = options?.origin ?? "http://localhost:3000";
  }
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
  establishRehearsalDatabaseEnv();
  const [
    { prisma: client },
    { createAdminSession },
    { GET: authorsGet, POST: authorsPost },
    { GET: authorIdGet, PUT: authorIdPut, DELETE: authorIdDelete },
    { GET: journalsGet, POST: journalsPost },
    { GET: journalIdGet, PUT: journalIdPut, DELETE: journalIdDelete },
    { GET: nestedIssuesGet, POST: nestedIssuesPost },
    { GET: nestedIssueIdGet, PUT: nestedIssueIdPut, DELETE: nestedIssueIdDelete }
  ] = await Promise.all([
    import("@/lib/prisma"),
    import("@/lib/auth/session"),
    import("@/app/api/authors/route"),
    import("@/app/api/authors/[id]/route"),
    import("@/app/api/journals/route"),
    import("@/app/api/journals/[id]/route"),
    import("@/app/api/journals/[id]/issues/route"),
    import("@/app/api/journals/[id]/issues/[issueId]/route")
  ]);

  try {
    for (let i = 0; i < 5; i++) {
    try {
      await client.$connect();
      break;
    } catch (e) {
      if (i === 4) throw e;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  console.log("=== STARTING PHASE 7.3.5.1 API HARDENING & ISSUE ROUTES TEST SUITE ===");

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
        email: `p7351-editor-${Date.now()}@aipp-test.local`,
        name: "P7351 Editor",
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
        email: `p7351-inquiry-${Date.now()}@aipp-test.local`,
        name: "P7351 Inquiry Mgr",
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

  const initialCounts = {
    assets: await client.mediaAsset.count(),
    pubs: await client.publication.count(),
    journals: await client.journal.count(),
    issues: await client.journalIssue.count(),
    authors: await client.author.count()
  };

  const runId = Date.now().toString().slice(-6);
  const createdAssetIds: string[] = [];
  const createdPubIds: string[] = [];
  const createdJournalIds: string[] = [];
  const createdAuthorIds: string[] = [];

  async function makeAsset(type: MediaAssetType, tag: string) {
    const asset = await client.mediaAsset.create({
      data: {
        publicId: `aipp/test/phase7-2/p7351-${tag}-${runId}`,
        mediaType: type,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/aipp/test/phase7-2/p7351-${tag}-${runId}.${type === MediaAssetType.IMAGE ? "jpg" : "pdf"}`,
        originalFilename: `p7351-${tag}-${runId}.${type === MediaAssetType.IMAGE ? "jpg" : "pdf"}`,
        format: type === MediaAssetType.IMAGE ? "jpg" : "pdf",
        mimeType: type === MediaAssetType.IMAGE ? "image/jpeg" : "application/pdf",
        bytes: 32000,
        folder: "aipp/test/phase7-2",
        status: MediaAssetStatus.UPLOADED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(asset.id);
    return asset;
  }

  try {
    const photoAsset = await makeAsset(MediaAssetType.IMAGE, "author-photo");
    const journalCoverAsset = await makeAsset(MediaAssetType.IMAGE, "journal-cover");
    const issueCoverAsset = await makeAsset(MediaAssetType.IMAGE, "issue-cover");
    const issuePdfAsset = await makeAsset(MediaAssetType.DOCUMENT, "issue-pdf");
    const sharedAsset = await makeAsset(MediaAssetType.IMAGE, "shared-conc");

    const createAuthRes = await authorsPost(
      makeRequest("http://localhost:3000/api/authors", {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          name: `Dr. Salma Qureshi ${runId}`,
          slug: `--salma-qureshi-${runId}--`,
          affiliation: "AIPP Diplomatic Research Fellowship",
          position: "Senior Fellow",
          biography: "Researcher in regional treaty governance.",
          email: `salma.private.${runId}@aipp-test.local`,
          photoAssetId: photoAsset.id
        }
      })
    );
    const createdAuthor = await createAuthRes.json();
    if (
      createAuthRes.status !== 201 ||
      createdAuthor.slug !== `salma-qureshi-${runId}` ||
      createdAuthor.photoAssetId !== photoAsset.id
    ) {
      throw new Error(`Test 1 Failed: Author creation/slug normalization failed: ${JSON.stringify(createdAuthor)}`);
    }
    createdAuthorIds.push(createdAuthor.id);

    const dupAuthorRes = await authorsPost(
      makeRequest("http://localhost:3000/api/authors", {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          name: "Duplicate Slug Author",
          slug: `salma-qureshi-${runId}`
        }
      })
    );
    if (dupAuthorRes.status !== 409) {
      throw new Error(`Test 1 Failed: Duplicate author slug should return 409, got ${dupAuthorRes.status}`);
    }
    console.log("[PASS] Test 1: Author creation, slug normalization, and 409 duplicate slug conflict verified");

    const createJ1Res = await journalsPost(
      makeRequest("http://localhost:3000/api/journals", {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          title: `Athena Review ${runId}`,
          slug: `--athena-review-${runId}--`,
          description: "Institutional policy review",
          coverImageAssetId: journalCoverAsset.id
        }
      })
    );
    const journal1 = await createJ1Res.json();
    if (createJ1Res.status !== 201 || journal1.slug !== `athena-review-${runId}`) {
      throw new Error(`Test 2 Failed: Journal creation failed: ${JSON.stringify(journal1)}`);
    }
    createdJournalIds.push(journal1.id);

    const createJ2Res = await journalsPost(
      makeRequest("http://localhost:3000/api/journals", {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          title: `Second Journal ${runId}`,
          slug: `second-journal-${runId}`
        }
      })
    );
    const journal2 = await createJ2Res.json();
    createdJournalIds.push(journal2.id);

    const dupJournalRes = await journalsPost(
      makeRequest("http://localhost:3000/api/journals", {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          title: "Dup Journal",
          slug: `athena-review-${runId}`
        }
      })
    );
    if (dupJournalRes.status !== 409) {
      throw new Error(`Test 2 Failed: Duplicate journal slug should return 409, got ${dupJournalRes.status}`);
    }
    console.log("[PASS] Test 2: Journal creation, slug normalization, and 409 duplicate slug conflict verified");

    const nestedCreateRes = await nestedIssuesPost(
      makeRequest(`http://localhost:3000/api/journals/${journal1.slug}/issues`, {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          journalId: journal2.id,
          volume: 1,
          issue: 1,
          title: `Inaugural Issue ${runId}`,
          description: "Editorial focus on multilateral governance",
          coverImageAssetId: issueCoverAsset.id,
          pdfAssetId: issuePdfAsset.id
        }
      }),
      { params: Promise.resolve({ id: journal1.slug }) }
    );
    const issue1 = await nestedCreateRes.json();
    if (
      nestedCreateRes.status !== 201 ||
      issue1.journalId !== journal1.id ||
      issue1.publishedAt !== null ||
      issue1.coverImageAssetId !== issueCoverAsset.id ||
      issue1.pdfAssetId !== issuePdfAsset.id
    ) {
      throw new Error(`Test 3 Failed: Nested issue creation failed: ${JSON.stringify(issue1)}`);
    }

    const dupIssueRes = await nestedIssuesPost(
      makeRequest(`http://localhost:3000/api/journals/${journal1.id}/issues`, {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          journalId: journal1.id,
          volume: 1,
          issue: 1,
          title: "Duplicate Vol 1 Issue 1"
        }
      }),
      { params: Promise.resolve({ id: journal1.id }) }
    );
    if (dupIssueRes.status !== 409) {
      throw new Error(`Test 3 Failed: Duplicate (journalId, volume, issue) should return 409, got ${dupIssueRes.status}`);
    }

    const crossScopeGet = await nestedIssueIdGet(
      makeRequest(`http://localhost:3000/api/journals/${journal2.id}/issues/${issue1.id}`, {
        sessionToken: superSession.rawToken
      }),
      { params: Promise.resolve({ id: journal2.id, issueId: issue1.id }) }
    );
    const crossScopePut = await nestedIssueIdPut(
      makeRequest(`http://localhost:3000/api/journals/${journal2.id}/issues/${issue1.id}`, {
        method: "PUT",
        sessionToken: superSession.rawToken,
        body: { title: "Cross-scope hijack attempt" }
      }),
      { params: Promise.resolve({ id: journal2.id, issueId: issue1.id }) }
    );
    if (crossScopeGet.status !== 404 || crossScopePut.status !== 404) {
      throw new Error("Test 3 Failed: Cross-journal issue scoping must return 404");
    }
    console.log(
      "[PASS] Test 3: Nested issue CRUD, parent-journal scoping (404), null publishedAt preservation, and 409 duplicate volume/issue verified"
    );

    const draftPub = await client.publication.create({
      data: {
        title: `Secret Draft Paper ${runId}`,
        slug: `p7351-draft-pub-${runId}`,
        abstract: "Unpublished draft abstract that must never leak publicly",
        type: PublicationType.RESEARCH_PAPER,
        status: PublicationStatus.DRAFT,
        journalIssueId: issue1.id,
        authors: { create: [{ authorId: createdAuthor.id, order: 0 }] }
      }
    });
    createdPubIds.push(draftPub.id);

    const publishedPub = await client.publication.create({
      data: {
        title: `Public Policy Paper ${runId}`,
        slug: `p7351-published-pub-${runId}`,
        abstract: "Published abstract visible to public",
        type: PublicationType.POLICY_BRIEF,
        status: PublicationStatus.PUBLISHED,
        journalIssueId: issue1.id,
        authors: { create: [{ authorId: createdAuthor.id, order: 0 }] }
      }
    });
    createdPubIds.push(publishedPub.id);

    const publicAuthorDetailRes = await authorIdGet(
      makeRequest(`http://localhost:3000/api/authors/${createdAuthor.slug}`),
      { params: Promise.resolve({ id: createdAuthor.slug }) }
    );
    const publicAuthorDetail = await publicAuthorDetailRes.json();
    if (
      publicAuthorDetailRes.status !== 200 ||
      "email" in publicAuthorDetail ||
      "photoAsset" in publicAuthorDetail ||
      "photoAssetId" in publicAuthorDetail ||
      publicAuthorDetail.publications.length !== 1 ||
      publicAuthorDetail.publications[0].publication.id !== publishedPub.id
    ) {
      throw new Error(
        `Test 4 Failed: Public GET /api/authors/[id] leaked PII, asset metadata, or DRAFT publication: ${JSON.stringify(publicAuthorDetail)}`
      );
    }

    const publicAuthorsListRes = await authorsGet(
      makeRequest(`http://localhost:3000/api/authors?search=${encodeURIComponent(runId)}`)
    );
    const publicAuthorsList = await publicAuthorsListRes.json();
    if (
      publicAuthorsListRes.status !== 200 ||
      !Array.isArray(publicAuthorsList) ||
      publicAuthorsList.length !== 1 ||
      "email" in publicAuthorsList[0] ||
      "photoAsset" in publicAuthorsList[0] ||
      publicAuthorsList[0]._count.publications !== 1
    ) {
      throw new Error(
        `Test 4 Failed: Public GET /api/authors leaked PII or counted DRAFT publications: ${JSON.stringify(publicAuthorsList)}`
      );
    }

    const inquiryAuthorDetailRes = await authorIdGet(
      makeRequest(`http://localhost:3000/api/authors/${createdAuthor.slug}`, {
        sessionToken: inquirySession.rawToken
      }),
      { params: Promise.resolve({ id: createdAuthor.slug }) }
    );
    const inquiryAuthorDetail = await inquiryAuthorDetailRes.json();
    if ("email" in inquiryAuthorDetail || inquiryAuthorDetail.publications.length !== 1) {
      throw new Error("Test 4 Failed: INQUIRY_MANAGER must not receive manage_authors admin projection");
    }

    const adminAuthorDetailRes = await authorIdGet(
      makeRequest(`http://localhost:3000/api/authors/${createdAuthor.id}`, {
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: createdAuthor.id }) }
    );
    const adminAuthorDetail = await adminAuthorDetailRes.json();
    const adminAuthCache = adminAuthorDetailRes.headers.get("cache-control") || "";
    if (
      adminAuthorDetailRes.status !== 200 ||
      adminAuthorDetail.email !== `salma.private.${runId}@aipp-test.local` ||
      adminAuthorDetail.publications.length !== 2 ||
      !adminAuthorDetail.photoAsset?.originalFilename ||
      !adminAuthCache.includes("no-store")
    ) {
      throw new Error("Test 4 Failed: Authorized EDITOR GET /api/authors/[id] missing admin fields or no-store");
    }
    console.log(
      "[PASS] Test 4: Public Author endpoints redact email PII, internal MediaAsset rows, and DRAFT publications; authorized admins see full projection with private no-store"
    );

    const draftPublicJournalRes = await journalIdGet(
      makeRequest(`http://localhost:3000/api/journals/${journal1.slug}`),
      { params: Promise.resolve({ id: journal1.slug }) }
    );
    if (draftPublicJournalRes.status !== 404) {
      throw new Error(`Test 5 Failed: DRAFT journal should return 404 publicly, got ${draftPublicJournalRes.status}`);
    }

    await journalIdPut(
      makeRequest(`http://localhost:3000/api/journals/${journal1.id}`, {
        method: "PUT",
        sessionToken: editorSession.rawToken,
        body: { status: "PUBLISHED" }
      }),
      { params: Promise.resolve({ id: journal1.id }) }
    );
    await nestedIssueIdPut(
      makeRequest(`http://localhost:3000/api/journals/${journal1.id}/issues/${issue1.id}`, {
        method: "PUT",
        sessionToken: editorSession.rawToken,
        body: { status: "PUBLISHED" }
      }),
      { params: Promise.resolve({ id: journal1.id, issueId: issue1.id }) }
    );

    const publicJournalRes = await journalIdGet(
      makeRequest(`http://localhost:3000/api/journals/${journal1.slug}`),
      { params: Promise.resolve({ id: journal1.slug }) }
    );
    const publicJournal = await publicJournalRes.json();
    if (
      publicJournalRes.status !== 200 ||
      "coverImageAsset" in publicJournal ||
      "coverImageAssetId" in publicJournal ||
      "pdfAsset" in publicJournal.issues[0] ||
      publicJournal.issues[0].publications.length !== 1 ||
      publicJournal.issues[0].publications[0].id !== publishedPub.id
    ) {
      throw new Error(
        `Test 5 Failed: Public GET /api/journals/[id] leaked internal asset metadata or DRAFT publications: ${JSON.stringify(publicJournal)}`
      );
    }

    const adminNestedIssuesRes = await nestedIssuesGet(
      makeRequest(`http://localhost:3000/api/journals/${journal1.id}/issues`, {
        sessionToken: superSession.rawToken
      }),
      { params: Promise.resolve({ id: journal1.id }) }
    );
    const adminNestedIssues = await adminNestedIssuesRes.json();
    if (
      adminNestedIssuesRes.status !== 200 ||
      adminNestedIssues.issues.length !== 1 ||
      adminNestedIssues.issues[0].publications.length !== 2 ||
      !adminNestedIssues.issues[0].pdfAsset?.originalFilename
    ) {
      throw new Error("Test 5 Failed: Admin GET /api/journals/[id]/issues missing drafts or safe pdfAsset");
    }
    console.log(
      "[PASS] Test 5: Public Journal & Issue endpoints strip internal MediaAsset rows and DRAFT publications; admins see all statuses + safe asset summaries"
    );

    const pagedAuthorsRes = await authorsGet(
      makeRequest(`http://localhost:3000/api/authors?paginated=true&page=1&limit=5&search=${encodeURIComponent(runId)}`, {
        sessionToken: editorSession.rawToken
      })
    );
    const pagedAuthors = await pagedAuthorsRes.json();
    const pagedJournalsRes = await journalsGet(
      makeRequest(`http://localhost:3000/api/journals?paginated=true&page=1&limit=5&search=${encodeURIComponent(runId)}`, {
        sessionToken: editorSession.rawToken
      })
    );
    const pagedJournals = await pagedJournalsRes.json();
    const badPageRes = await journalsGet(
      makeRequest("http://localhost:3000/api/journals?page=0")
    );
    if (
      pagedAuthorsRes.status !== 200 ||
      pagedAuthors.authors.length !== 1 ||
      pagedAuthors.pagination.total !== 1 ||
      pagedJournalsRes.status !== 200 ||
      pagedJournals.journals.length !== 2 ||
      badPageRes.status !== 400
    ) {
      throw new Error("Test 6 Failed: Search/pagination contract check failed");
    }
    console.log("[PASS] Test 6: Search and bounded pagination verified on Authors & Journals (preserving default array compatibility)");

    const legacyPhotoRes = await authorIdPut(
      makeRequest(`http://localhost:3000/api/authors/${createdAuthor.id}`, {
        method: "PUT",
        sessionToken: editorSession.rawToken,
        body: { photoUrl: "https://legacy.example.org/portrait.jpg" }
      }),
      { params: Promise.resolve({ id: createdAuthor.id }) }
    );
    const legacyPhotoData = await legacyPhotoRes.json();
    const photoAfterLegacy = await client.mediaAsset.findUnique({ where: { id: photoAsset.id } });
    if (
      legacyPhotoRes.status !== 200 ||
      legacyPhotoData.photoAssetId !== null ||
      legacyPhotoData.photoUrl !== "https://legacy.example.org/portrait.jpg" ||
      photoAfterLegacy?.status !== MediaAssetStatus.UPLOADED
    ) {
      throw new Error("Test 7 Failed: Switching to legacy photoUrl did not detach old MediaAsset cleanly");
    }

    const legacyIssuePdfRes = await nestedIssueIdPut(
      makeRequest(`http://localhost:3000/api/journals/${journal1.id}/issues/${issue1.id}`, {
        method: "PUT",
        sessionToken: editorSession.rawToken,
        body: { pdfUrl: "https://legacy.example.org/issue.pdf" }
      }),
      { params: Promise.resolve({ id: journal1.id, issueId: issue1.id }) }
    );
    const legacyIssuePdfData = await legacyIssuePdfRes.json();
    const pdfAfterLegacy = await client.mediaAsset.findUnique({ where: { id: issuePdfAsset.id } });
    if (
      legacyIssuePdfRes.status !== 200 ||
      legacyIssuePdfData.pdfAssetId !== null ||
      legacyIssuePdfData.pdfUrl !== "https://legacy.example.org/issue.pdf" ||
      pdfAfterLegacy?.status !== MediaAssetStatus.UPLOADED
    ) {
      throw new Error("Test 7 Failed: Switching to legacy issue pdfUrl did not detach old MediaAsset cleanly");
    }
    console.log("[PASS] Test 7: Replacing tracked asset with legacy external URL cleanly detaches asset ID and syncs status to UPLOADED");

    const delAuthorInUse = await authorIdDelete(
      makeRequest(`http://localhost:3000/api/authors/${createdAuthor.id}`, {
        method: "DELETE",
        sessionToken: superSession.rawToken
      }),
      { params: Promise.resolve({ id: createdAuthor.id }) }
    );
    const delAuthorInUseData = await delAuthorInUse.json();

    const delJournalRestricted = await journalIdDelete(
      makeRequest(`http://localhost:3000/api/journals/${journal1.id}?restrictIfHasIssues=true`, {
        method: "DELETE",
        sessionToken: superSession.rawToken
      }),
      { params: Promise.resolve({ id: journal1.id }) }
    );
    const delJournalRestrictedData = await delJournalRestricted.json();

    const delIssueRestricted = await nestedIssueIdDelete(
      makeRequest(
        `http://localhost:3000/api/journals/${journal1.id}/issues/${issue1.id}?restrictIfHasPublications=true`,
        {
          method: "DELETE",
          sessionToken: superSession.rawToken
        }
      ),
      { params: Promise.resolve({ id: journal1.id, issueId: issue1.id }) }
    );
    const delIssueRestrictedData = await delIssueRestricted.json();

    if (
      delAuthorInUse.status !== 409 ||
      delAuthorInUseData.publicationCount !== 2 ||
      delJournalRestricted.status !== 409 ||
      delJournalRestrictedData.issueCount !== 1 ||
      delIssueRestricted.status !== 409 ||
      delIssueRestrictedData.publicationCount !== 2
    ) {
      throw new Error(
        `Test 8 Failed: Deletion protection 409 guards failed: author=${delAuthorInUse.status}, journal=${delJournalRestricted.status}, issue=${delIssueRestricted.status}`
      );
    }
    console.log("[PASS] Test 8: Deletion 409 Conflict guards verified for attributed Authors, non-empty Journals, and referenced Issues");

    await authorIdPut(
      makeRequest(`http://localhost:3000/api/authors/${createdAuthor.id}`, {
        method: "PUT",
        sessionToken: superSession.rawToken,
        body: { photoAssetId: sharedAsset.id }
      }),
      { params: Promise.resolve({ id: createdAuthor.id }) }
    );
    await journalIdPut(
      makeRequest(`http://localhost:3000/api/journals/${journal2.id}`, {
        method: "PUT",
        sessionToken: superSession.rawToken,
        body: { coverImageAssetId: sharedAsset.id }
      }),
      { params: Promise.resolve({ id: journal2.id }) }
    );

    const [concAuthClear, concJClear] = await Promise.all([
      authorIdPut(
        makeRequest(`http://localhost:3000/api/authors/${createdAuthor.id}`, {
          method: "PUT",
          sessionToken: superSession.rawToken,
          body: { photoAssetId: null }
        }),
        { params: Promise.resolve({ id: createdAuthor.id }) }
      ),
      journalIdPut(
        makeRequest(`http://localhost:3000/api/journals/${journal2.id}`, {
          method: "PUT",
          sessionToken: superSession.rawToken,
          body: { coverImageAssetId: null }
        }),
        { params: Promise.resolve({ id: journal2.id }) }
      )
    ]);
    const sharedAfterConc = await client.mediaAsset.findUnique({ where: { id: sharedAsset.id } });
    if (
      concAuthClear.status !== 200 ||
      concJClear.status !== 200 ||
      sharedAfterConc?.status !== MediaAssetStatus.UPLOADED
    ) {
      throw new Error(
        `Test 9 Failed: Concurrent cross-model asset clear left inconsistent status: ${sharedAfterConc?.status}`
      );
    }
    console.log("[PASS] Test 9: Concurrent lock-before-validate detachment across Author and Journal safely reverted asset to UPLOADED");

    const unauthNestedPost = await nestedIssuesPost(
      makeRequest(`http://localhost:3000/api/journals/${journal1.id}/issues`, {
        method: "POST",
        body: { volume: 9, issue: 9, title: "Unauth" }
      }),
      { params: Promise.resolve({ id: journal1.id }) }
    );
    const inquiryNestedPost = await nestedIssuesPost(
      makeRequest(`http://localhost:3000/api/journals/${journal1.id}/issues`, {
        method: "POST",
        sessionToken: inquirySession.rawToken,
        body: { volume: 9, issue: 9, title: "Forbidden" }
      }),
      { params: Promise.resolve({ id: journal1.id }) }
    );
    const badOriginNestedPost = await nestedIssuesPost(
      makeRequest(`http://localhost:3000/api/journals/${journal1.id}/issues`, {
        method: "POST",
        sessionToken: superSession.rawToken,
        origin: "https://evil.example",
        body: { volume: 9, issue: 9, title: "CSRF" }
      }),
      { params: Promise.resolve({ id: journal1.id }) }
    );
    if (
      unauthNestedPost.status !== 401 ||
      inquiryNestedPost.status !== 403 ||
      badOriginNestedPost.status !== 403
    ) {
      throw new Error(
        `Test 10 Failed: RBAC/CSRF failed: unauth=${unauthNestedPost.status}, inquiry=${inquiryNestedPost.status}, csrf=${badOriginNestedPost.status}`
      );
    }
    console.log("[PASS] Test 10: RBAC (401 unauth, 403 INQUIRY_MANAGER) and CSRF (403 bad Origin) verified on nested issue routes");

    await client.publication.deleteMany({ where: { id: { in: createdPubIds } } });
    createdPubIds.length = 0;

    const delIssueOk = await nestedIssueIdDelete(
      makeRequest(
        `http://localhost:3000/api/journals/${journal1.id}/issues/${issue1.id}?restrictIfHasPublications=true`,
        {
          method: "DELETE",
          sessionToken: superSession.rawToken
        }
      ),
      { params: Promise.resolve({ id: journal1.id, issueId: issue1.id }) }
    );
    const issueCovAfterDel = await client.mediaAsset.findUnique({ where: { id: issueCoverAsset.id } });
    const delAuthorOk = await authorIdDelete(
      makeRequest(`http://localhost:3000/api/authors/${createdAuthor.id}`, {
        method: "DELETE",
        sessionToken: superSession.rawToken
      }),
      { params: Promise.resolve({ id: createdAuthor.id }) }
    );
    const delJ1Ok = await journalIdDelete(
      makeRequest(`http://localhost:3000/api/journals/${journal1.id}?restrictIfHasIssues=true`, {
        method: "DELETE",
        sessionToken: superSession.rawToken
      }),
      { params: Promise.resolve({ id: journal1.id }) }
    );
    const jCovAfterDel = await client.mediaAsset.findUnique({ where: { id: journalCoverAsset.id } });

    if (
      delIssueOk.status !== 200 ||
      issueCovAfterDel?.status !== MediaAssetStatus.UPLOADED ||
      delAuthorOk.status !== 200 ||
      delJ1Ok.status !== 200 ||
      jCovAfterDel?.status !== MediaAssetStatus.UPLOADED
    ) {
      throw new Error("Test 11 Failed: Clean deletions after detaching dependencies or asset status reversion failed");
    }
    console.log("[PASS] Test 11: Clean Issue, Author, and Journal deletion once dependencies cleared + MediaAsset status reverted to UPLOADED");
  } finally {
    if (createdPubIds.length > 0) {
      await client.publication.deleteMany({ where: { id: { in: createdPubIds } } });
    }
    if (createdJournalIds.length > 0) {
      await client.journal.deleteMany({ where: { id: { in: createdJournalIds } } });
    }
    if (createdAuthorIds.length > 0) {
      await client.author.deleteMany({ where: { id: { in: createdAuthorIds } } });
    }
    if (createdAssetIds.length > 0) {
      await client.mediaAsset.deleteMany({ where: { id: { in: createdAssetIds } } });
    }
    await client.adminSession.deleteMany({
      where: {
        id: {
          in: [superSession.session.id, editorSession.session.id, inquirySession.session.id]
        }
      }
    });
    if (createdEditorId) {
      await client.adminUser.delete({ where: { id: createdEditorId } });
    }
    if (createdInquiryId) {
      await client.adminUser.delete({ where: { id: createdInquiryId } });
    }
  }

  const finalCounts = {
    assets: await client.mediaAsset.count(),
    pubs: await client.publication.count(),
    journals: await client.journal.count(),
    issues: await client.journalIssue.count(),
    authors: await client.author.count()
  };

  if (
    finalCounts.assets !== initialCounts.assets ||
    finalCounts.pubs !== initialCounts.pubs ||
    finalCounts.journals !== initialCounts.journals ||
    finalCounts.issues !== initialCounts.issues ||
    finalCounts.authors !== initialCounts.authors
  ) {
    throw new Error(
      `Test 12 Failed: Baseline mismatch: before=${JSON.stringify(initialCounts)}, after=${JSON.stringify(finalCounts)}`
    );
  }
  console.log(
    `[PASS] Test 12: Exact test DB baseline preserved (${JSON.stringify(finalCounts)})`
  );
  console.log("=== ALL 12 PHASE 7.3.5.1 API HARDENING TESTS PASSED ===");
  } finally {
    await client.$disconnect();
  }
}

run()
  .catch((err) => {
    console.error("Phase 7.3.5.1 test suite failed:", err);
    process.exit(1);
  });

