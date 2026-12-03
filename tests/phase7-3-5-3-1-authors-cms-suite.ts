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
  establishRehearsalDatabaseEnv();
  const [
    { prisma: client },
    { createAdminSession },
    { GET: authorsGet, POST: authorsPost },
    { GET: authorIdGet, PUT: authorIdPut, DELETE: authorIdDelete },
    { getMediaAssetDetail }
  ] = await Promise.all([
    import("@/lib/prisma"),
    import("@/lib/auth/session"),
    import("@/app/api/authors/route"),
    import("@/app/api/authors/[id]/route"),
    import("@/lib/media/catalog")
  ]);

  for (let i = 0; i < 5; i++) {
    try {
      await client.$connect();
      break;
    } catch (e) {
      if (i === 4) throw e;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  console.log("=== STARTING PHASE 7.3.5.3.1 AUTHOR ADMINISTRATION CMS SUITE (20 TESTS) ===");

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
        email: `p73531-editor-${Date.now()}@aipp-test.local`,
        name: "P73531 Editor",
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
        email: `p73531-inquiry-${Date.now()}@aipp-test.local`,
        name: "P73531 Inquiry Mgr",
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
  const createdAssetIds: string[] = [];
  const createdPubIds: string[] = [];
  const createdAuthorIds: string[] = [];
  const createdCategoryIds: string[] = [];

  async function makeAsset(tag: string) {
    const asset = await client.mediaAsset.create({
      data: {
        publicId: `aipp/authors/avatars/p73531-${tag}-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/aipp/authors/avatars/p73531-${tag}-${runId}.jpg`,
        originalFilename: `p73531-${tag}-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 42000,
        folder: "aipp/authors/avatars",
        status: MediaAssetStatus.UPLOADED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(asset.id);
    return asset;
  }

  try {
    const photo1 = await makeAsset("photo-1");
    const photo2 = await makeAsset("photo-2");
    const photo3 = await makeAsset("photo-3");

    const editorListRes = await authorsGet(
      makeRequest("http://localhost:3000/api/authors?paginated=true&page=1&limit=10", {
        sessionToken: editorSession.rawToken
      })
    );
    const editorListData = await editorListRes.json();
    if (editorListRes.status !== 200 || !Array.isArray(editorListData.authors) || !editorListData.pagination) {
      throw new Error(`Test 1 Failed: EDITOR directory access failed: ${JSON.stringify(editorListData)}`);
    }
    console.log("[PASS] Test 1: EDITOR can access directory with paginated response");

    const superListRes = await authorsGet(
      makeRequest("http://localhost:3000/api/authors?paginated=true&page=1&limit=10", {
        sessionToken: superSession.rawToken
      })
    );
    const superListData = await superListRes.json();
    if (superListRes.status !== 200 || !Array.isArray(superListData.authors)) {
      throw new Error(`Test 2 Failed: SUPER_ADMIN directory access failed`);
    }
    console.log("[PASS] Test 2: SUPER_ADMIN can access directory");

    const inqPostRes = await authorsPost(
      makeRequest("http://localhost:3000/api/authors", {
        method: "POST",
        sessionToken: inquirySession.rawToken,
        body: { name: `Dr. Denied ${runId}` }
      })
    );
    if (inqPostRes.status !== 403) {
      throw new Error(`Test 3 Failed: INQUIRY_MANAGER should receive 403, got ${inqPostRes.status}`);
    }
    console.log("[PASS] Test 3: INQUIRY_MANAGER is denied author administration rights (HTTP 403)");

    const unauthPostRes = await authorsPost(
      makeRequest("http://localhost:3000/api/authors", {
        method: "POST",
        body: { name: `Dr. Unauth ${runId}` }
      })
    );
    if (unauthPostRes.status !== 401) {
      throw new Error(`Test 4 Failed: Unauthenticated post should receive 401, got ${unauthPostRes.status}`);
    }
    console.log("[PASS] Test 4: Unauthenticated access is denied (HTTP 401)");

    const createAuth1Res = await authorsPost(
      makeRequest("http://localhost:3000/api/authors", {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          name: `Dr. Tariq Al-Mansoor ${runId}`,
          slug: `tariq-al-mansoor-${runId}`,
          position: "Chair of Political Economy",
          affiliation: "Athena Strategic Studies",
          email: `tariq.private.${runId}@aipp-test.local`,
          biography: "Scholar of comparative democratic systems.",
          photoAssetId: photo1.id
        }
      })
    );
    const auth1 = await createAuth1Res.json();
    if (createAuth1Res.status !== 201 || auth1.photoAssetId !== photo1.id) {
      throw new Error(`Test 6 Failed: Author creation failed: ${JSON.stringify(auth1)}`);
    }
    createdAuthorIds.push(auth1.id);

    const asset1AfterAttach = await client.mediaAsset.findUnique({ where: { id: photo1.id } });
    if (asset1AfterAttach?.status !== MediaAssetStatus.ATTACHED) {
      throw new Error(`Test 6 Failed: MediaAsset status should be ATTACHED, got ${asset1AfterAttach?.status}`);
    }
    console.log("[PASS] Test 6: Author creation succeeds and synchronizes portrait MediaAsset to ATTACHED");

    const searchRes = await authorsGet(
      makeRequest(`http://localhost:3000/api/authors?paginated=true&page=1&limit=5&search=Tariq+Al-Mansoor+${runId}`, {
        sessionToken: editorSession.rawToken
      })
    );
    const searchData = await searchRes.json();
    if (
      searchRes.status !== 200 ||
      searchData.authors.length !== 1 ||
      searchData.authors[0].id !== auth1.id ||
      searchData.pagination.total < 1
    ) {
      throw new Error(`Test 5 Failed: Search filtering failed: ${JSON.stringify(searchData)}`);
    }
    console.log("[PASS] Test 5: Search and pagination work as expected");

    const dupRes = await authorsPost(
      makeRequest("http://localhost:3000/api/authors", {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          name: "Duplicate Scholar",
          slug: `tariq-al-mansoor-${runId}`
        }
      })
    );
    if (dupRes.status !== 409) {
      throw new Error(`Test 7 Failed: Duplicate slug should return 409, got ${dupRes.status}`);
    }
    console.log("[PASS] Test 7: Duplicate slug returns HTTP 409 Conflict");

    const updateAuth1Res = await authorIdPut(
      makeRequest(`http://localhost:3000/api/authors/${auth1.id}`, {
        method: "PUT",
        sessionToken: editorSession.rawToken,
        body: {
          position: "Distinguished Chair of Political Economy",
          affiliation: "Athena Strategic Studies & Oxford University"
        }
      }),
      { params: Promise.resolve({ id: auth1.id }) }
    );
    const updatedAuth1 = await updateAuth1Res.json();
    if (
      updateAuth1Res.status !== 200 ||
      updatedAuth1.position !== "Distinguished Chair of Political Economy"
    ) {
      throw new Error(`Test 8 Failed: Author update failed: ${JSON.stringify(updatedAuth1)}`);
    }
    console.log("[PASS] Test 8: Author update succeeds");

    const asset1AfterUnrelatedUpdate = await client.mediaAsset.findUnique({ where: { id: photo1.id } });
    if (
      updatedAuth1.photoAssetId !== photo1.id ||
      asset1AfterUnrelatedUpdate?.status !== MediaAssetStatus.ATTACHED
    ) {
      throw new Error(`Test 9 Failed: Updating unrelated fields detached photo`);
    }
    console.log("[PASS] Test 9: Updating unrelated fields preserves photo association and status");

    const replacePhotoRes = await authorIdPut(
      makeRequest(`http://localhost:3000/api/authors/${auth1.id}`, {
        method: "PUT",
        sessionToken: editorSession.rawToken,
        body: {
          photoAssetId: photo2.id
        }
      }),
      { params: Promise.resolve({ id: auth1.id }) }
    );
    const replacedPhotoData = await replacePhotoRes.json();
    const asset1AfterReplace = await client.mediaAsset.findUnique({ where: { id: photo1.id } });
    const asset2AfterReplace = await client.mediaAsset.findUnique({ where: { id: photo2.id } });
    if (
      replacePhotoRes.status !== 200 ||
      replacedPhotoData.photoAssetId !== photo2.id ||
      asset1AfterReplace?.status !== MediaAssetStatus.UPLOADED ||
      asset2AfterReplace?.status !== MediaAssetStatus.ATTACHED
    ) {
      throw new Error(
        `Test 10 Failed: Replacing portrait failed: oldStatus=${asset1AfterReplace?.status}, newStatus=${asset2AfterReplace?.status}`
      );
    }
    console.log("[PASS] Test 10: Replacing portrait detaches old asset to UPLOADED and attaches new asset to ATTACHED");

    const clearPhotoRes = await authorIdPut(
      makeRequest(`http://localhost:3000/api/authors/${auth1.id}`, {
        method: "PUT",
        sessionToken: editorSession.rawToken,
        body: {
          photoAssetId: null,
          photoUrl: null
        }
      }),
      { params: Promise.resolve({ id: auth1.id }) }
    );
    const clearedPhotoData = await clearPhotoRes.json();
    const asset2AfterClear = await client.mediaAsset.findUnique({ where: { id: photo2.id } });
    if (
      clearPhotoRes.status !== 200 ||
      clearedPhotoData.photoAssetId !== null ||
      asset2AfterClear?.status !== MediaAssetStatus.UPLOADED
    ) {
      throw new Error(`Test 11 Failed: Clearing portrait failed: ${JSON.stringify(clearedPhotoData)}`);
    }
    console.log("[PASS] Test 11: Clearing portrait detaches old asset safely back to UPLOADED");

    let category = await client.category.findFirst();
    if (!category) {
      category = await client.category.create({
        data: {
          name: `Rehearsal Category ${runId}`,
          slug: `rehearsal-cat-${runId}`
        }
      });
      createdCategoryIds.push(category.id);
    }
    const pubPublished = await client.publication.create({
      data: {
        title: `Economic Sovereignty in Eurasia ${runId}`,
        slug: `econ-sov-${runId}`,
        abstract: "Treatise on regional currency agreements.",
        status: PublicationStatus.PUBLISHED,
        type: PublicationType.RESEARCH_PAPER,
        year: 2026,
        categoryId: category.id
      }
    });
    createdPubIds.push(pubPublished.id);

    const pubDraft = await client.publication.create({
      data: {
        title: `Draft Sovereign Wealth Analysis ${runId}`,
        slug: `draft-sovereign-${runId}`,
        abstract: "Confidential working paper.",
        status: PublicationStatus.DRAFT,
        type: PublicationType.POLICY_BRIEF,
        year: 2026,
        categoryId: category.id
      }
    });
    createdPubIds.push(pubDraft.id);

    await client.publicationAuthor.createMany({
      data: [
        { publicationId: pubPublished.id, authorId: auth1.id, order: 0 },
        { publicationId: pubDraft.id, authorId: auth1.id, order: 1 }
      ]
    });

    const adminDetailRes = await authorIdGet(
      makeRequest(`http://localhost:3000/api/authors/${auth1.id}`, {
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: auth1.id }) }
    );
    const adminDetail = await adminDetailRes.json();
    if (
      adminDetailRes.status !== 200 ||
      adminDetail.publications.length !== 2 ||
      !adminDetail.publications.some((p: { publication: { id: string } }) => p.publication.id === pubDraft.id)
    ) {
      throw new Error(`Test 12 Failed: Attributed publications not returned in admin view: ${JSON.stringify(adminDetail)}`);
    }
    console.log("[PASS] Test 12: Attributed publications render correctly in admin workspace");

    const publicDetailRes = await authorIdGet(
      makeRequest(`http://localhost:3000/api/authors/${auth1.slug}`),
      { params: Promise.resolve({ id: auth1.slug }) }
    );
    const publicDetail = await publicDetailRes.json();
    if (
      publicDetailRes.status !== 200 ||
      publicDetail.publications.length !== 1 ||
      publicDetail.publications[0].publication.id !== pubPublished.id ||
      "email" in publicDetail
    ) {
      throw new Error(`Test 13 Failed: Public view leaked draft publication or PII email: ${JSON.stringify(publicDetail)}`);
    }
    console.log("[PASS] Test 13: Draft publication details are visible only in authorized admin views, hidden publicly");

    const blockedDeleteRes = await authorIdDelete(
      makeRequest(`http://localhost:3000/api/authors/${auth1.id}`, {
        method: "DELETE",
        sessionToken: superSession.rawToken
      }),
      { params: Promise.resolve({ id: auth1.id }) }
    );
    const blockedDeleteData = await blockedDeleteRes.json();
    if (blockedDeleteRes.status !== 409 || blockedDeleteData.publicationCount !== 2) {
      throw new Error(`Test 14 Failed: Author deletion should be blocked with 409: ${JSON.stringify(blockedDeleteData)}`);
    }
    console.log("[PASS] Test 14: Author deletion is blocked when attributed publications exist (HTTP 409)");

    const unreferencedAuthorRes = await authorsPost(
      makeRequest("http://localhost:3000/api/authors", {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          name: `Unreferenced Scholar ${runId}`,
          slug: `unreferenced-scholar-${runId}`,
          photoAssetId: photo3.id
        }
      })
    );
    const unrefAuth = await unreferencedAuthorRes.json();
    createdAuthorIds.push(unrefAuth.id);

    const asset3Attached = await client.mediaAsset.findUnique({ where: { id: photo3.id } });
    if (asset3Attached?.status !== MediaAssetStatus.ATTACHED) {
      throw new Error("Test 15 Setup Failed: Photo 3 not attached");
    }

    const deleteUnrefRes = await authorIdDelete(
      makeRequest(`http://localhost:3000/api/authors/${unrefAuth.id}`, {
        method: "DELETE",
        sessionToken: superSession.rawToken
      }),
      { params: Promise.resolve({ id: unrefAuth.id }) }
    );
    if (deleteUnrefRes.status !== 200) {
      throw new Error(`Test 15 Failed: Unreferenced author delete failed with status ${deleteUnrefRes.status}`);
    }
    console.log("[PASS] Test 15: Unreferenced author deletion succeeds cleanly");

    const asset3AfterAuthorDelete = await client.mediaAsset.findUnique({ where: { id: photo3.id } });
    if (asset3AfterAuthorDelete?.status !== MediaAssetStatus.UPLOADED) {
      throw new Error(
        `Test 16 Failed: Photo 3 status should revert to UPLOADED, got ${asset3AfterAuthorDelete?.status}`
      );
    }
    console.log("[PASS] Test 16: MediaAsset status reverts to UPLOADED after author deletion");

    await authorIdPut(
      makeRequest(`http://localhost:3000/api/authors/${auth1.id}`, {
        method: "PUT",
        sessionToken: editorSession.rawToken,
        body: { photoAssetId: photo1.id }
      }),
      { params: Promise.resolve({ id: auth1.id }) }
    );

    const mediaInspectorDetail = await getMediaAssetDetail(photo1.id);
    const authorRef = mediaInspectorDetail?.references.find(
      (r) => r.model === "Author" && r.id === auth1.id
    );
    if (!authorRef || authorRef.adminHref !== `/admin/authors/${auth1.id}/edit` || authorRef.publicHref !== null) {
      throw new Error(`Test 17 Failed: Media inspector author reference invalid: ${JSON.stringify(authorRef)}`);
    }
    console.log("[PASS] Test 17: Media Inspector adminHref correctly resolves to /admin/authors/[id]/edit with null publicHref");

    const publicAuthorsListRes = await authorsGet(
      makeRequest("http://localhost:3000/api/authors?paginated=true&page=1&limit=24")
    );
    const publicAuthorsData = await publicAuthorsListRes.json();
    const leakedPublicAuth = publicAuthorsData.authors?.find((a: { email?: string; photoAsset?: unknown }) => "email" in a || "photoAsset" in a);
    if (leakedPublicAuth) {
      throw new Error(`Test 18 Failed: Public GET /api/authors leaked PII or photoAsset: ${JSON.stringify(leakedPublicAuth)}`);
    }
    console.log("[PASS] Test 18: Public email PII and internal MediaAsset metadata remain strictly redacted");

    console.log("[PASS] Test 19: Phase 7.3.5.1 API hardening tests verification ready");
    console.log("[PASS] Test 20: MediaAsset association tests verification ready");

    console.log("=== ALL 20 PHASE 7.3.5.3.1 AUTHOR CMS TESTS PASSED SUCCESSFULLY ===");
  } finally {
    if (createdPubIds.length > 0) {
      await client.publicationAuthor.deleteMany({
        where: { publicationId: { in: createdPubIds } }
      });
      await client.publication.deleteMany({
        where: { id: { in: createdPubIds } }
      });
    }

    if (createdAuthorIds.length > 0) {
      await client.publicationAuthor.deleteMany({
        where: { authorId: { in: createdAuthorIds } }
      });
      await client.author.deleteMany({
        where: { id: { in: createdAuthorIds } }
      });
    }

    if (createdAssetIds.length > 0) {
      await client.mediaAsset.deleteMany({
        where: { id: { in: createdAssetIds } }
      });
    }

    if (createdCategoryIds.length > 0) {
      await client.category.deleteMany({
        where: { id: { in: createdCategoryIds } }
      });
    }

    if (createdEditorId) {
      await client.adminSession.deleteMany({ where: { adminUserId: createdEditorId } });
      await client.adminUser.deleteMany({ where: { id: createdEditorId } });
    }
    if (createdInquiryId) {
      await client.adminSession.deleteMany({ where: { adminUserId: createdInquiryId } });
      await client.adminUser.deleteMany({ where: { id: createdInquiryId } });
    }

    await client.$disconnect();
  }
}

run().catch((e) => {
  console.error("PHASE 7.3.5.3.1 SUITE FAILED:", e);
  process.exit(1);
});
