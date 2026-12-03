import {
  AdminRole,
  AdminStatus,
  MediaAssetType,
  MediaProvider,
  MediaAssetStatus,
  PublicationType,
  PublicationStatus
} from "@prisma/client";
import { v2 as cloudinary } from "cloudinary";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

function makeGetRequest(url: string, sessionToken?: string): Request {
  const headers: Record<string, string> = {
    Host: "localhost:3000",
    Origin: "http://localhost:3000"
  };
  if (sessionToken) {
    headers["Cookie"] = `aipp_admin_session=${sessionToken}`;
  }
  return new Request(url, {
    method: "GET",
    headers
  });
}

async function run() {
  establishRehearsalDatabaseEnv();
  const [
    { prisma: client },
    { GET: mediaCatalogGet },
    { GET: mediaDetailGet },
    { createAdminSession }
  ] = await Promise.all([
    import("@/lib/prisma"),
    import("@/app/api/admin/media/route"),
    import("@/app/api/admin/media/[id]/route"),
    import("@/lib/auth/session")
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

  const origCldResources = cloudinary.api.resources;
  let cloudinaryCalled = false;
  (cloudinary.api as unknown as { resources: () => never }).resources = () => {
    cloudinaryCalled = true;
    throw new Error("VIOLATION: Catalog/Detail API must never call Cloudinary Admin API");
  };

  const superAdmin = await client.adminUser.findFirst({
    where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE }
  });
  if (!superAdmin) {
    throw new Error("No active SUPER_ADMIN found in test database");
  }

  const createdTempUsers: string[] = [];
  const createdSessions: string[] = [];
  const createdAssetIds: string[] = [];
  const createdPubIds: string[] = [];
  const createdJournalIds: string[] = [];
  const createdIssueIds: string[] = [];
  const createdAuthorIds: string[] = [];

  const runId = Date.now().toString().slice(-6);

  const initialAssetCount = await client.mediaAsset.count();
  const initialPubCount = await client.publication.count();
  const initialJournalCount = await client.journal.count();
  const initialIssueCount = await client.journalIssue.count();
  const initialAuthorCount = await client.author.count();

  console.log("=== STARTING PHASE 7.3.1 MEDIA CATALOG & DETAIL API SUITE ===");

  try {
    let editor = await client.adminUser.findFirst({
      where: { role: AdminRole.EDITOR, status: AdminStatus.ACTIVE }
    });
    if (!editor) {
      editor = await client.adminUser.create({
        data: {
          email: `catalog-editor-${runId}@aipp-test.local`,
          name: "Catalog Test Editor",
          passwordHash: "not-used",
          role: AdminRole.EDITOR,
          status: AdminStatus.ACTIVE
        }
      });
      createdTempUsers.push(editor.id);
    }

    let inquiryMgr = await client.adminUser.findFirst({
      where: { role: AdminRole.INQUIRY_MANAGER, status: AdminStatus.ACTIVE }
    });
    if (!inquiryMgr) {
      inquiryMgr = await client.adminUser.create({
        data: {
          email: `catalog-inq-${runId}@aipp-test.local`,
          name: "Catalog Test Inquiry Manager",
          passwordHash: "not-used",
          role: AdminRole.INQUIRY_MANAGER,
          status: AdminStatus.ACTIVE
        }
      });
      createdTempUsers.push(inquiryMgr.id);
    }

    const saSession = await createAdminSession(superAdmin.id);
    createdSessions.push(saSession.session.id);

    const edSession = await createAdminSession(editor.id);
    createdSessions.push(edSession.session.id);

    const imSession = await createAdminSession(inquiryMgr.id);
    createdSessions.push(imSession.session.id);

    const assetShared = await client.mediaAsset.create({
      data: {
        publicId: `aipp/publications/covers/cat-shared-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/publications/covers/cat-shared-${runId}.jpg`,
        originalFilename: `diplomatic-summit-cover-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 320000,
        width: 1600,
        height: 900,
        checksumSha256: "a".repeat(64),
        folder: "aipp/publications/covers",
        status: MediaAssetStatus.ATTACHED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(assetShared.id);

    const assetDoc = await client.mediaAsset.create({
      data: {
        publicId: `aipp/publications/documents/cat-doc-${runId}`,
        mediaType: MediaAssetType.DOCUMENT,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/publications/documents/cat-doc-${runId}.pdf`,
        originalFilename: `alpha-policy-monograph-${runId}.pdf`,
        format: "pdf",
        mimeType: "application/pdf",
        bytes: 1850000,
        pages: 24,
        checksumSha256: "b".repeat(64),
        folder: "aipp/publications/documents",
        status: MediaAssetStatus.UPLOADED,
        uploadedById: editor.id
      }
    });
    createdAssetIds.push(assetDoc.id);

    const assetArchived = await client.mediaAsset.create({
      data: {
        publicId: `aipp/authors/avatars/cat-archived-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/authors/avatars/cat-archived-${runId}.png`,
        originalFilename: `zebra-archived-portrait-${runId}.png`,
        format: "png",
        mimeType: "image/png",
        bytes: 42000,
        folder: "aipp/authors/avatars",
        status: MediaAssetStatus.ARCHIVED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(assetArchived.id);

    const assetMismatch = await client.mediaAsset.create({
      data: {
        publicId: `aipp/journals/covers/cat-mismatch-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/journals/covers/cat-mismatch-${runId}.jpg`,
        originalFilename: `mismatch-zero-ref-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 95000,
        folder: "aipp/journals/covers",
        status: MediaAssetStatus.ATTACHED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(assetMismatch.id);

    const pub = await client.publication.create({
      data: {
        title: `Catalog Test Pub ${runId}`,
        slug: `catalog-test-pub-${runId}`,
        abstract: "Test publication abstract for media detail resolution",
        type: PublicationType.REPORT,
        status: PublicationStatus.PUBLISHED,
        coverImageAssetId: assetShared.id,
        coverImageUrl: assetShared.secureUrl
      }
    });
    createdPubIds.push(pub.id);

    const journal = await client.journal.create({
      data: {
        title: `Catalog Test Journal ${runId}`,
        slug: `catalog-test-journal-${runId}`,
        coverImageAssetId: assetShared.id,
        coverImageUrl: assetShared.secureUrl
      }
    });
    createdJournalIds.push(journal.id);

    const issue = await client.journalIssue.create({
      data: {
        journalId: journal.id,
        volume: 3,
        issue: 2,
        title: `Catalog Test Issue ${runId}`,
        coverImageAssetId: assetShared.id,
        coverImageUrl: assetShared.secureUrl
      }
    });
    createdIssueIds.push(issue.id);

    const author = await client.author.create({
      data: {
        name: `Catalog Test Author ${runId}`,
        slug: `catalog-test-author-${runId}`,
        affiliation: "Athena Fellow",
        photoAssetId: assetShared.id,
        photoUrl: assetShared.secureUrl
      }
    });
    createdAuthorIds.push(author.id);

    const unauthListRes = await mediaCatalogGet(makeGetRequest("http://localhost:3000/api/admin/media"));
    const unauthDetailRes = await mediaDetailGet(
      makeGetRequest(`http://localhost:3000/api/admin/media/${assetShared.id}`),
      { params: Promise.resolve({ id: assetShared.id }) }
    );
    if (unauthListRes.status !== 401 || unauthDetailRes.status !== 401) {
      throw new Error(`Test 1 Failed: Expected 401, got list=${unauthListRes.status}, detail=${unauthDetailRes.status}`);
    }
    console.log("[PASS] Test 1: Unauthenticated catalog and detail requests rejected with HTTP 401");

    const imListRes = await mediaCatalogGet(
      makeGetRequest("http://localhost:3000/api/admin/media", imSession.rawToken)
    );
    const imDetailRes = await mediaDetailGet(
      makeGetRequest(`http://localhost:3000/api/admin/media/${assetShared.id}`, imSession.rawToken),
      { params: Promise.resolve({ id: assetShared.id }) }
    );
    if (imListRes.status !== 403 || imDetailRes.status !== 403) {
      throw new Error(`Test 2 Failed: Expected 403 for INQUIRY_MANAGER, got list=${imListRes.status}, detail=${imDetailRes.status}`);
    }
    console.log("[PASS] Test 2: INQUIRY_MANAGER rejected with HTTP 403 on catalog and detail endpoints");

    const saListRes = await mediaCatalogGet(
      makeGetRequest("http://localhost:3000/api/admin/media?limit=100", saSession.rawToken)
    );
    const edListRes = await mediaCatalogGet(
      makeGetRequest("http://localhost:3000/api/admin/media?limit=100", edSession.rawToken)
    );
    const edDetailRes = await mediaDetailGet(
      makeGetRequest(`http://localhost:3000/api/admin/media/${assetShared.id}`, edSession.rawToken),
      { params: Promise.resolve({ id: assetShared.id }) }
    );
    if (saListRes.status !== 200 || edListRes.status !== 200 || edDetailRes.status !== 200) {
      throw new Error(`Test 3 Failed: Expected 200 for SUPER_ADMIN/EDITOR`);
    }
    if (!saListRes.headers.get("cache-control")?.includes("no-store")) {
      throw new Error("Test 3 Failed: Missing private no-store Cache-Control header");
    }
    console.log("[PASS] Test 3: SUPER_ADMIN and EDITOR authorized (200 OK) with no-store headers");

    const saCatalog = await saListRes.json();
    if (
      saCatalog.summary.totalRegistered !== initialAssetCount + 4 ||
      saCatalog.summary.statusMismatches < 1 ||
      saCatalog.summary.archived < 1
    ) {
      throw new Error(`Test 4 Failed: Unexpected summary counts: ${JSON.stringify(saCatalog.summary)}`);
    }
    console.log("[PASS] Test 4: Overview summary counts match live PostgreSQL database state");

    const searchRes = await mediaCatalogGet(
      makeGetRequest(`http://localhost:3000/api/admin/media?search=DIPLOMATIC-SUMMIT-COVER-${runId}`, edSession.rawToken)
    );
    const searchData = await searchRes.json();
    if (searchData.items.length !== 1 || searchData.items[0].id !== assetShared.id) {
      throw new Error(`Test 5 Failed: Case-insensitive filename search failed: ${JSON.stringify(searchData.items)}`);
    }
    console.log("[PASS] Test 5: Case-insensitive filename search returns exact match");

    const docFilterRes = await mediaCatalogGet(
      makeGetRequest(
        `http://localhost:3000/api/admin/media?mediaType=DOCUMENT&folder=aipp/publications/documents&search=${runId}`,
        edSession.rawToken
      )
    );
    const docFilterData = await docFilterRes.json();
    if (docFilterData.items.length !== 1 || docFilterData.items[0].id !== assetDoc.id) {
      throw new Error(`Test 6 Failed: MediaType + folder filter failed`);
    }

    const selectableRes = await mediaCatalogGet(
      makeGetRequest(
        `http://localhost:3000/api/admin/media?selectableOnly=true&search=${runId}`,
        edSession.rawToken
      )
    );
    const selectableData = await selectableRes.json();
    const hasArchivedInSelectable = selectableData.items.some(
      (i: { id: string }) => i.id === assetArchived.id
    );
    if (hasArchivedInSelectable || selectableData.items.length !== 3) {
      throw new Error(`Test 6 Failed: selectableOnly=true did not exclude ARCHIVED asset`);
    }

    const mismatchFilterRes = await mediaCatalogGet(
      makeGetRequest(
        `http://localhost:3000/api/admin/media?referenceClassification=STATUS_MISMATCH&search=${runId}`,
        saSession.rawToken
      )
    );
    const mismatchFilterData = await mismatchFilterRes.json();
    if (
      mismatchFilterData.items.length !== 1 ||
      mismatchFilterData.items[0].id !== assetMismatch.id
    ) {
      throw new Error(`Test 6 Failed: referenceClassification=STATUS_MISMATCH filter failed`);
    }
    console.log("[PASS] Test 6: mediaType, folder, selectableOnly, and referenceClassification filters verified");

    const largestSortRes = await mediaCatalogGet(
      makeGetRequest(
        `http://localhost:3000/api/admin/media?sort=largest&search=${runId}&page=1&limit=2`,
        edSession.rawToken
      )
    );
    const largestSortData = await largestSortRes.json();
    if (
      largestSortData.items.length !== 2 ||
      largestSortData.items[0].id !== assetDoc.id ||
      largestSortData.items[1].id !== assetShared.id ||
      largestSortData.pagination.totalItems !== 4 ||
      largestSortData.pagination.totalPages !== 2
    ) {
      throw new Error(`Test 7 Failed: Largest sort + pagination mismatch: ${JSON.stringify(largestSortData)}`);
    }

    const nameSortRes = await mediaCatalogGet(
      makeGetRequest(`http://localhost:3000/api/admin/media?sort=name&search=${runId}`, edSession.rawToken)
    );
    const nameSortData = await nameSortRes.json();
    if (nameSortData.items[0].id !== assetDoc.id) {
      throw new Error("Test 7 Failed: Name A-Z sort order incorrect");
    }
    console.log("[PASS] Test 7: Sorting (largest, name) and pagination (page/limit/totalPages) verified");

    const invalidUrls = [
      "http://localhost:3000/api/admin/media?limit=500",
      "http://localhost:3000/api/admin/media?page=0",
      "http://localhost:3000/api/admin/media?folder=private/unapproved",
      "http://localhost:3000/api/admin/media?mediaType=VIDEO",
      "http://localhost:3000/api/admin/media?status=UNKNOWN",
      "http://localhost:3000/api/admin/media?sort=random",
      "http://localhost:3000/api/admin/media?selectableOnly=yes"
    ];
    for (const badUrl of invalidUrls) {
      const r = await mediaCatalogGet(makeGetRequest(badUrl, saSession.rawToken));
      if (r.status !== 400) {
        throw new Error(`Test 8 Failed: Expected 400 for ${badUrl}, got ${r.status}`);
      }
    }
    console.log("[PASS] Test 8: Strict query validation rejects all 7 invalid parameter cases with HTTP 400");

    const detailData = await edDetailRes.json();
    if (
      detailData.id !== assetShared.id ||
      detailData.checksumSha256 !== "a".repeat(64) ||
      detailData.totalReferences !== 4 ||
      detailData.referencesByModel.publications !== 1 ||
      detailData.referencesByModel.journals !== 1 ||
      detailData.referencesByModel.journalIssues !== 1 ||
      detailData.referencesByModel.authors !== 1 ||
      detailData.uploadedBy?.name !== superAdmin.name ||
      "email" in (detailData.uploadedBy || {})
    ) {
      throw new Error(`Test 9 Failed: Asset detail payload invalid: ${JSON.stringify(detailData)}`);
    }
    const pubRef = detailData.references.find((r: { model: string }) => r.model === "Publication");
    const journalRef = detailData.references.find((r: { model: string }) => r.model === "Journal");
    const issueRef = detailData.references.find((r: { model: string }) => r.model === "JournalIssue");
    const authorRef = detailData.references.find((r: { model: string }) => r.model === "Author");
    if (
      pubRef?.adminHref !== `/admin/publications/${pub.id}/edit` ||
      pubRef?.publicHref !== `/research/${pub.slug}` ||
      (journalRef?.adminHref !== "/admin/journals" && journalRef?.adminHref !== `/admin/journals/${journal.id}/edit`) ||
      (issueRef?.adminHref !== "/admin/journals" && issueRef?.adminHref !== `/admin/journals/${journal.id}/issues/${issue.id}/edit`) ||
      !issueRef?.subtitle?.includes("Vol. 3, Issue 2") ||
      (authorRef?.adminHref !== null && authorRef?.adminHref !== `/admin/authors/${author.id}/edit`)
    ) {
      throw new Error(`Test 9 Failed: Reference links incorrect: ${JSON.stringify(detailData.references)}`);
    }
    console.log("[PASS] Test 9: Detail endpoint resolves all 4 content models, accurate admin/public links, checksum, and safe uploader identity");

    const missingRes = await mediaDetailGet(
      makeGetRequest("http://localhost:3000/api/admin/media/nonexistent_asset_id_999", edSession.rawToken),
      { params: Promise.resolve({ id: "nonexistent_asset_id_999" }) }
    );
    if (missingRes.status !== 404) {
      throw new Error(`Test 10 Failed: Expected 404 for nonexistent asset, got ${missingRes.status}`);
    }
    console.log("[PASS] Test 10: Nonexistent asset detail request returns HTTP 404");

    if (cloudinaryCalled) {
      throw new Error("Test 11 Failed: Cloudinary Admin API was called during catalog/detail operations");
    }
    console.log("[PASS] Test 11: Zero Cloudinary Admin API calls made during all catalog & detail requests");

    const mismatchAfter = await client.mediaAsset.findUnique({ where: { id: assetMismatch.id } });
    if (mismatchAfter?.status !== MediaAssetStatus.ATTACHED) {
      throw new Error("Test 12 Failed: Read-only catalog mutated mismatched asset status");
    }
    console.log("[PASS] Test 12: Intentional status mismatch untouched in PostgreSQL (read-only verified)");
  } finally {
    (cloudinary.api as unknown as { resources: typeof origCldResources }).resources = origCldResources;

    if (createdIssueIds.length > 0) {
      await client.journalIssue.deleteMany({ where: { id: { in: createdIssueIds } } });
    }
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
    if (createdSessions.length > 0) {
      await client.adminSession.deleteMany({ where: { id: { in: createdSessions } } });
    }
    if (createdTempUsers.length > 0) {
      await client.adminUser.deleteMany({ where: { id: { in: createdTempUsers } } });
    }
  }

  const finalAssetCount = await client.mediaAsset.count();
  const finalPubCount = await client.publication.count();
  const finalJournalCount = await client.journal.count();
  const finalIssueCount = await client.journalIssue.count();
  const finalAuthorCount = await client.author.count();

  if (
    finalAssetCount !== initialAssetCount ||
    finalPubCount !== initialPubCount ||
    finalJournalCount !== initialJournalCount ||
    finalIssueCount !== initialIssueCount ||
    finalAuthorCount !== initialAuthorCount
  ) {
    throw new Error(
      `Cleanup/Read-only mismatch: assets(${initialAssetCount}->${finalAssetCount}), pubs(${initialPubCount}->${finalPubCount}), journals(${initialJournalCount}->${finalJournalCount}), issues(${initialIssueCount}->${finalIssueCount}), authors(${initialAuthorCount}->${finalAuthorCount})`
    );
  }

  console.log(
    `=== ALL 12 PHASE 7.3.1 TESTS PASSED (DB baseline preserved: assets=${finalAssetCount}, pubs=${finalPubCount}, journals=${finalJournalCount}, issues=${finalIssueCount}, authors=${finalAuthorCount}) ===`
  );
  } finally {
    await client.$disconnect();
  }
}

run().catch((e) => {
  console.error("Phase 7.3.1 test suite failed:", e);
  process.exit(1);
});

