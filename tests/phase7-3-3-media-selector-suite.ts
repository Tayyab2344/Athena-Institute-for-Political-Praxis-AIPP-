import {
  AdminRole,
  AdminStatus,
  MediaAssetType,
  MediaProvider,
  MediaAssetStatus,
  PublicationType,
  PublicationStatus
} from "@prisma/client";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

function makeJsonRequest(
  url: string,
  method: "GET" | "POST" | "PUT" | "DELETE",
  sessionToken?: string,
  body?: Record<string, unknown>
): Request {
  const headers: Record<string, string> = {
    Host: "localhost:3000",
    Origin: "http://localhost:3000"
  };
  if (body) {
    headers["Content-Type"] = "application/json";
  }
  if (sessionToken) {
    headers["Cookie"] = `aipp_admin_session=${sessionToken}`;
  }
  return new Request(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
}

async function run() {
  establishRehearsalDatabaseEnv();
  const [
    { prisma: client },
    { POST: pubPost },
    { PUT: pubPut, DELETE: pubDelete },
    { POST: journalPost },
    { POST: authorPost },
    { GET: mediaCatalogGet },
    { GET: mediaDetailGet },
    { POST: uploadPost },
    { GET: authMeGet },
    { createAdminSession },
    selectionMod
  ] = await Promise.all([
    import("@/lib/prisma"),
    import("@/app/api/publications/route"),
    import("@/app/api/publications/[slug]/route"),
    import("@/app/api/journals/route"),
    import("@/app/api/authors/route"),
    import("@/app/api/admin/media/route"),
    import("@/app/api/admin/media/[id]/route"),
    import("@/app/api/upload/route"),
    import("@/app/api/auth/me/route"),
    import("@/lib/auth/session"),
    import("@/lib/media/selection")
  ]);
  const { MEDIA_FIELD_CONFIGS, getAssetSelectionEligibility } = selectionMod;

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

  const runId = Date.now().toString().slice(-6);

  const initialCounts = {
    assets: await client.mediaAsset.count(),
    pubs: await client.publication.count(),
    journals: await client.journal.count(),
    issues: await client.journalIssue.count(),
    authors: await client.author.count()
  };

  console.log("=== STARTING PHASE 7.3.3 SHARED MEDIA SELECTOR TEST SUITE ===");

  const createdAssetIds: string[] = [];
  const createdPubIds: string[] = [];
  const createdJournalIds: string[] = [];
  const createdIssueIds: string[] = [];
  const createdAuthorIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const createdSessionIds: string[] = [];
  const createdTempUserIds: string[] = [];

  try {
    const superAdmin = await client.adminUser.findFirst({
      where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE }
    });
    if (!superAdmin) throw new Error("No active SUPER_ADMIN found");

    let editor = await client.adminUser.findFirst({
      where: { role: AdminRole.EDITOR, status: AdminStatus.ACTIVE }
    });
    if (!editor) {
      editor = await client.adminUser.create({
        data: {
          email: `sel-editor-${runId}@aipp-test.local`,
          name: "Selector Test Editor",
          passwordHash: "not-used",
          role: AdminRole.EDITOR,
          status: AdminStatus.ACTIVE
        }
      });
      createdTempUserIds.push(editor.id);
    }

    let inquiryMgr = await client.adminUser.findFirst({
      where: { role: AdminRole.INQUIRY_MANAGER, status: AdminStatus.ACTIVE }
    });
    if (!inquiryMgr) {
      inquiryMgr = await client.adminUser.create({
        data: {
          email: `sel-inq-${runId}@aipp-test.local`,
          name: "Selector Test Inquiry Manager",
          passwordHash: "not-used",
          role: AdminRole.INQUIRY_MANAGER,
          status: AdminStatus.ACTIVE
        }
      });
      createdTempUserIds.push(inquiryMgr.id);
    }

    const saSess = await createAdminSession(superAdmin.id);
    createdSessionIds.push(saSess.session.id);
    const edSess = await createAdminSession(editor.id);
    createdSessionIds.push(edSess.session.id);
    const imSess = await createAdminSession(inquiryMgr.id);
    createdSessionIds.push(imSess.session.id);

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
    let existingAuthor = await client.author.findFirst();
    if (!existingAuthor) {
      existingAuthor = await client.author.create({
        data: {
          name: `Rehearsal Author ${runId}`,
          slug: `rehearsal-author-${runId}`
        }
      });
      createdAuthorIds.push(existingAuthor.id);
    }

    if (
      MEDIA_FIELD_CONFIGS.publication_cover.allowedMediaType !== "IMAGE" ||
      MEDIA_FIELD_CONFIGS.publication_pdf.allowedMediaType !== "DOCUMENT" ||
      MEDIA_FIELD_CONFIGS.journal_cover.allowedMediaType !== "IMAGE" ||
      MEDIA_FIELD_CONFIGS.journal_issue_cover.allowedMediaType !== "IMAGE" ||
      MEDIA_FIELD_CONFIGS.journal_issue_pdf.allowedMediaType !== "DOCUMENT" ||
      MEDIA_FIELD_CONFIGS.author_photo.allowedMediaType !== "IMAGE"
    ) {
      throw new Error("Test 1 Failed: MEDIA_FIELD_CONFIGS compatibility table mismatch");
    }
    console.log("[PASS] Test 1: All 6 content media field compatibility presets verified");

    const imgAsset1 = await client.mediaAsset.create({
      data: {
        publicId: `aipp/publications/covers/sel-img1-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/publications/covers/sel-img1-${runId}.jpg`,
        originalFilename: `sel-img1-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 42000,
        folder: "aipp/publications/covers",
        status: MediaAssetStatus.UPLOADED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(imgAsset1.id);

    const imgAsset2 = await client.mediaAsset.create({
      data: {
        publicId: `aipp/journals/covers/sel-img2-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/journals/covers/sel-img2-${runId}.jpg`,
        originalFilename: `sel-img2-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 55000,
        folder: "aipp/journals/covers",
        status: MediaAssetStatus.UPLOADED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(imgAsset2.id);

    const pdfAsset1 = await client.mediaAsset.create({
      data: {
        publicId: `aipp/publications/documents/sel-pdf1-${runId}`,
        mediaType: MediaAssetType.DOCUMENT,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/publications/documents/sel-pdf1-${runId}.pdf`,
        originalFilename: `sel-pdf1-${runId}.pdf`,
        format: "pdf",
        mimeType: "application/pdf",
        bytes: 185000,
        pages: 10,
        folder: "aipp/publications/documents",
        status: MediaAssetStatus.UPLOADED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(pdfAsset1.id);

    const unapprovedFolderAsset = await client.mediaAsset.create({
      data: {
        publicId: `unapproved/rogue/sel-rogue-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/unapproved/rogue/sel-rogue-${runId}.jpg`,
        originalFilename: `sel-rogue-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 12000,
        folder: "unapproved/rogue",
        status: MediaAssetStatus.UPLOADED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(unapprovedFolderAsset.id);

    const archivedAsset = await client.mediaAsset.create({
      data: {
        publicId: `aipp/publications/covers/sel-arch-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/publications/covers/sel-arch-${runId}.jpg`,
        originalFilename: `sel-arch-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 14000,
        folder: "aipp/publications/covers",
        status: MediaAssetStatus.ARCHIVED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(archivedAsset.id);

    const deletedAsset = await client.mediaAsset.create({
      data: {
        publicId: `aipp/publications/documents/sel-del-${runId}`,
        mediaType: MediaAssetType.DOCUMENT,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/publications/documents/sel-del-${runId}.pdf`,
        originalFilename: `sel-del-${runId}.pdf`,
        format: "pdf",
        mimeType: "application/pdf",
        bytes: 19000,
        folder: "aipp/publications/documents",
        status: MediaAssetStatus.DELETED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(deletedAsset.id);

    const eligImgForImg = getAssetSelectionEligibility(
      { mediaType: "IMAGE", storedStatus: "UPLOADED", folder: imgAsset1.folder },
      "IMAGE"
    );
    const eligDocForImg = getAssetSelectionEligibility(
      { mediaType: "DOCUMENT", storedStatus: "UPLOADED", folder: pdfAsset1.folder },
      "IMAGE"
    );
    const eligImgForDoc = getAssetSelectionEligibility(
      { mediaType: "IMAGE", storedStatus: "UPLOADED", folder: imgAsset1.folder },
      "DOCUMENT"
    );
    const eligRogue = getAssetSelectionEligibility(
      { mediaType: "IMAGE", storedStatus: "UPLOADED", folder: unapprovedFolderAsset.folder },
      "IMAGE"
    );
    const eligArchived = getAssetSelectionEligibility(
      { mediaType: "IMAGE", storedStatus: "ARCHIVED", folder: archivedAsset.folder },
      "IMAGE"
    );
    if (
      !eligImgForImg.selectable ||
      eligDocForImg.selectable ||
      eligImgForDoc.selectable ||
      eligRogue.selectable ||
      eligArchived.selectable ||
      !eligDocForImg.reason ||
      !eligRogue.reason ||
      !eligArchived.reason
    ) {
      throw new Error("Test 2 Failed: Client eligibility guard did not classify all states cleanly");
    }
    console.log("[PASS] Test 2: Eligibility guard enforces IMAGE/DOCUMENT, status, and approved folder rules with reasons");

    const badPubTypeRes = await pubPost(
      makeJsonRequest("http://localhost:3000/api/publications", "POST", saSess.rawToken, {
        title: `Bad Type Pub ${runId}`,
        abstract: "Abstract text for bad type verification",
        type: PublicationType.REPORT,
        status: PublicationStatus.DRAFT,
        categoryId: category.id,
        authorIds: [existingAuthor.id],
        coverImageAssetId: pdfAsset1.id
      })
    );
    const badPubPdfRes = await pubPost(
      makeJsonRequest("http://localhost:3000/api/publications", "POST", saSess.rawToken, {
        title: `Bad Pdf Pub ${runId}`,
        abstract: "Abstract text for bad pdf verification",
        type: PublicationType.REPORT,
        status: PublicationStatus.DRAFT,
        categoryId: category.id,
        authorIds: [existingAuthor.id],
        pdfAssetId: imgAsset1.id
      })
    );
    const badJournalTypeRes = await journalPost(
      makeJsonRequest("http://localhost:3000/api/journals", "POST", saSess.rawToken, {
        title: `Bad Type Journal ${runId}`,
        slug: `bad-type-journal-${runId}`,
        coverImageAssetId: pdfAsset1.id
      })
    );
    const badAuthorTypeRes = await authorPost(
      makeJsonRequest("http://localhost:3000/api/authors", "POST", saSess.rawToken, {
        name: `Bad Type Author ${runId}`,
        slug: `bad-type-author-${runId}`,
        photoAssetId: pdfAsset1.id
      })
    );
    if (
      badPubTypeRes.status !== 400 ||
      badPubPdfRes.status !== 400 ||
      badJournalTypeRes.status !== 400 ||
      badAuthorTypeRes.status !== 400
    ) {
      throw new Error(
        `Test 3 Failed: Expected 400 for all type mismatches, got pubCover=${badPubTypeRes.status}, pubPdf=${badPubPdfRes.status}, journal=${badJournalTypeRes.status}, author=${badAuthorTypeRes.status}`
      );
    }
    console.log("[PASS] Test 3: Server rejects IMAGE/DOCUMENT mismatches across Publication, Journal, and Author");

    const badFolderPub = await pubPost(
      makeJsonRequest("http://localhost:3000/api/publications", "POST", saSess.rawToken, {
        title: `Rogue Folder Pub ${runId}`,
        abstract: "Abstract text for unapproved folder test",
        type: PublicationType.REPORT,
        status: PublicationStatus.DRAFT,
        categoryId: category.id,
        authorIds: [existingAuthor.id],
        coverImageAssetId: unapprovedFolderAsset.id
      })
    );
    const badFolderJournal = await journalPost(
      makeJsonRequest("http://localhost:3000/api/journals", "POST", saSess.rawToken, {
        title: `Rogue Folder Journal ${runId}`,
        slug: `rogue-folder-journal-${runId}`,
        coverImageAssetId: unapprovedFolderAsset.id
      })
    );
    const badFolderAuthor = await authorPost(
      makeJsonRequest("http://localhost:3000/api/authors", "POST", saSess.rawToken, {
        name: `Rogue Folder Author ${runId}`,
        slug: `rogue-folder-author-${runId}`,
        photoAssetId: unapprovedFolderAsset.id
      })
    );
    if (
      badFolderPub.status !== 400 ||
      badFolderJournal.status !== 400 ||
      badFolderAuthor.status !== 400
    ) {
      throw new Error(
        `Test 4 Failed: Unapproved folder not rejected (pub=${badFolderPub.status}, journal=${badFolderJournal.status}, author=${badFolderAuthor.status})`
      );
    }
    console.log("[PASS] Test 4: Server rejects unapproved folders across Publication, Journal, and Author");

    const badStatusArch = await pubPost(
      makeJsonRequest("http://localhost:3000/api/publications", "POST", saSess.rawToken, {
        title: `Archived Asset Pub ${runId}`,
        abstract: "Abstract for archived status test",
        type: PublicationType.REPORT,
        status: PublicationStatus.DRAFT,
        categoryId: category.id,
        authorIds: [existingAuthor.id],
        coverImageAssetId: archivedAsset.id
      })
    );
    const badStatusDel = await pubPost(
      makeJsonRequest("http://localhost:3000/api/publications", "POST", saSess.rawToken, {
        title: `Deleted Asset Pub ${runId}`,
        abstract: "Abstract for deleted status test",
        type: PublicationType.REPORT,
        status: PublicationStatus.DRAFT,
        categoryId: category.id,
        authorIds: [existingAuthor.id],
        pdfAssetId: deletedAsset.id
      })
    );
    if (badStatusArch.status !== 400 || badStatusDel.status !== 400) {
      throw new Error(`Test 5 Failed: Archived/Deleted asset not rejected (arch=${badStatusArch.status}, del=${badStatusDel.status})`);
    }
    console.log("[PASS] Test 5: Server rejects ARCHIVED and DELETED asset statuses");

    const createPubRes = await pubPost(
      makeJsonRequest("http://localhost:3000/api/publications", "POST", edSess.rawToken, {
        title: `Selector Pub ${runId}`,
        abstract: "Valid publication with image and PDF selected via shared selector",
        type: PublicationType.POLICY_BRIEF,
        status: PublicationStatus.DRAFT,
        categoryId: category.id,
        authorIds: [existingAuthor.id],
        coverImageAssetId: imgAsset1.id,
        pdfAssetId: pdfAsset1.id
      })
    );
    const createdPub = (await createPubRes.json()) as {
      id: string;
      coverImageAssetId: string;
      pdfAssetId: string;
    };
    if (
      createPubRes.status !== 201 ||
      createdPub.coverImageAssetId !== imgAsset1.id ||
      createdPub.pdfAssetId !== pdfAsset1.id
    ) {
      throw new Error(`Test 6 Failed: Publication creation failed (${createPubRes.status}): ${JSON.stringify(createdPub)}`);
    }
    createdPubIds.push(createdPub.id);

    const createJournalRes = await journalPost(
      makeJsonRequest("http://localhost:3000/api/journals", "POST", edSess.rawToken, {
        title: `Selector Journal ${runId}`,
        slug: `selector-journal-${runId}`,
        coverImageAssetId: imgAsset1.id
      })
    );
    const createdJournal = (await createJournalRes.json()) as { id: string };
    if (createJournalRes.status !== 201) {
      throw new Error(`Test 6 Failed: Journal creation failed (${createJournalRes.status})`);
    }
    createdJournalIds.push(createdJournal.id);

    const createIssueRes = await journalPost(
      makeJsonRequest("http://localhost:3000/api/journals", "POST", edSess.rawToken, {
        journalId: createdJournal.id,
        volume: 1,
        issue: 1,
        title: `Selector Issue ${runId}`,
        coverImageAssetId: imgAsset1.id,
        pdfAssetId: pdfAsset1.id
      })
    );
    const createdIssue = (await createIssueRes.json()) as { id: string };
    if (createIssueRes.status !== 201) {
      throw new Error(`Test 6 Failed: JournalIssue creation failed (${createIssueRes.status})`);
    }
    createdIssueIds.push(createdIssue.id);

    const createAuthorRes = await authorPost(
      makeJsonRequest("http://localhost:3000/api/authors", "POST", edSess.rawToken, {
        name: `Selector Author ${runId}`,
        slug: `selector-author-${runId}`,
        photoAssetId: imgAsset1.id
      })
    );
    const createdAuthor = (await createAuthorRes.json()) as { id: string };
    if (createAuthorRes.status !== 201) {
      throw new Error(`Test 6 Failed: Author creation failed (${createAuthorRes.status})`);
    }
    createdAuthorIds.push(createdAuthor.id);
    console.log("[PASS] Test 6: All 6 supported media fields attach cleanly via centralized assetRef logic");

    const preserveRes = await pubPut(
      makeJsonRequest(`http://localhost:3000/api/publications/${createdPub.id}`, "PUT", edSess.rawToken, {
        title: `Selector Pub Updated ${runId}`
      }),
      { params: Promise.resolve({ slug: createdPub.id }) }
    );
    const preservedPub = (await preserveRes.json()) as {
      coverImageAssetId: string | null;
      pdfAssetId: string | null;
    };
    if (
      preserveRes.status !== 200 ||
      preservedPub.coverImageAssetId !== imgAsset1.id ||
      preservedPub.pdfAssetId !== pdfAsset1.id
    ) {
      throw new Error("Test 7 Failed: Existing assets were not preserved when omitted during edit");
    }
    console.log("[PASS] Test 7: Existing publication media assets preserved when omitted on edit");

    const replaceRes = await pubPut(
      makeJsonRequest(`http://localhost:3000/api/publications/${createdPub.id}`, "PUT", edSess.rawToken, {
        coverImageAssetId: imgAsset2.id
      }),
      { params: Promise.resolve({ slug: createdPub.id }) }
    );
    const replacedPub = (await replaceRes.json()) as {
      coverImageAssetId: string | null;
      coverImageUrl: string | null;
    };
    const img2AfterReplace = await client.mediaAsset.findUnique({ where: { id: imgAsset2.id } });
    if (
      replaceRes.status !== 200 ||
      replacedPub.coverImageAssetId !== imgAsset2.id ||
      replacedPub.coverImageUrl !== imgAsset2.secureUrl ||
      img2AfterReplace?.status !== MediaAssetStatus.ATTACHED
    ) {
      throw new Error("Test 8 Failed: Cover replacement or status synchronization failed");
    }
    console.log("[PASS] Test 8: Asset replacement updates ID, canonical URL, and transitions new asset to ATTACHED");

    const clearRes = await pubPut(
      makeJsonRequest(`http://localhost:3000/api/publications/${createdPub.id}`, "PUT", edSess.rawToken, {
        coverImageAssetId: null,
        pdfAssetId: null
      }),
      { params: Promise.resolve({ slug: createdPub.id }) }
    );
    const clearedPub = (await clearRes.json()) as {
      coverImageAssetId: string | null;
      coverImageUrl: string | null;
      pdfAssetId: string | null;
      pdfUrl: string | null;
    };
    const img2AfterClear = await client.mediaAsset.findUnique({ where: { id: imgAsset2.id } });
    if (
      clearRes.status !== 200 ||
      clearedPub.coverImageAssetId !== null ||
      clearedPub.coverImageUrl !== null ||
      clearedPub.pdfAssetId !== null ||
      clearedPub.pdfUrl !== null ||
      img2AfterClear?.status !== MediaAssetStatus.UPLOADED
    ) {
      throw new Error("Test 9 Failed: Explicit clearing did not clear fields or revert asset status to UPLOADED");
    }
    console.log("[PASS] Test 9: Explicit null-clearing removes asset IDs/URLs and reverts unreferenced asset to UPLOADED");

    const concPub1Res = await pubPost(
      makeJsonRequest("http://localhost:3000/api/publications", "POST", saSess.rawToken, {
        title: `Concurrent Pub 1 ${runId}`,
        abstract: "Concurrency verification 1",
        type: PublicationType.REPORT,
        status: PublicationStatus.DRAFT,
        categoryId: category.id,
        authorIds: [existingAuthor.id],
        coverImageAssetId: imgAsset2.id
      })
    );
    const concPub2Res = await pubPost(
      makeJsonRequest("http://localhost:3000/api/publications", "POST", saSess.rawToken, {
        title: `Concurrent Pub 2 ${runId}`,
        abstract: "Concurrency verification 2",
        type: PublicationType.REPORT,
        status: PublicationStatus.DRAFT,
        categoryId: category.id,
        authorIds: [existingAuthor.id],
        coverImageAssetId: imgAsset2.id
      })
    );
    const concPub1 = (await concPub1Res.json()) as { id: string };
    const concPub2 = (await concPub2Res.json()) as { id: string };
    createdPubIds.push(concPub1.id, concPub2.id);

    const [clearC1, clearC2] = await Promise.all([
      pubPut(
        makeJsonRequest(`http://localhost:3000/api/publications/${concPub1.id}`, "PUT", saSess.rawToken, {
          coverImageAssetId: null
        }),
        { params: Promise.resolve({ slug: concPub1.id }) }
      ),
      pubPut(
        makeJsonRequest(`http://localhost:3000/api/publications/${concPub2.id}`, "PUT", saSess.rawToken, {
          coverImageAssetId: null
        }),
        { params: Promise.resolve({ slug: concPub2.id }) }
      )
    ]);
    const img2AfterConcurrent = await client.mediaAsset.findUnique({ where: { id: imgAsset2.id } });
    if (
      clearC1.status !== 200 ||
      clearC2.status !== 200 ||
      img2AfterConcurrent?.status !== MediaAssetStatus.UPLOADED
    ) {
      throw new Error(
        `Test 10 Failed: Concurrent clearing inconsistency (c1=${clearC1.status}, c2=${clearC2.status}, status=${img2AfterConcurrent?.status})`
      );
    }
    console.log("[PASS] Test 10: Concurrent removal of shared references safely transitions asset to UPLOADED");

    const saMeRes = await authMeGet(makeJsonRequest("http://localhost:3000/api/auth/me", "GET", saSess.rawToken));
    const edMeRes = await authMeGet(makeJsonRequest("http://localhost:3000/api/auth/me", "GET", edSess.rawToken));
    const imMeRes = await authMeGet(makeJsonRequest("http://localhost:3000/api/auth/me", "GET", imSess.rawToken));
    const saMe = (await saMeRes.json()) as { permissions: { view_media: boolean; upload_files: boolean } };
    const edMe = (await edMeRes.json()) as { permissions: { view_media: boolean; upload_files: boolean } };
    const imMe = (await imMeRes.json()) as { permissions: { view_media: boolean; upload_files: boolean } };

    const imCatalogRes = await mediaCatalogGet(
      makeJsonRequest("http://localhost:3000/api/admin/media", "GET", imSess.rawToken)
    );
    const imUploadRes = await uploadPost(
      new Request("http://localhost:3000/api/upload", {
        method: "POST",
        headers: {
          Host: "localhost:3000",
          Origin: "http://localhost:3000",
          Cookie: `aipp_admin_session=${imSess.rawToken}`
        },
        body: new FormData()
      })
    );

    if (
      !saMe.permissions.view_media ||
      !saMe.permissions.upload_files ||
      !edMe.permissions.view_media ||
      !edMe.permissions.upload_files ||
      imMe.permissions.view_media ||
      imMe.permissions.upload_files ||
      imCatalogRes.status !== 403 ||
      imUploadRes.status !== 403
    ) {
      throw new Error("Test 11 Failed: Permission matrix enforcement mismatch");
    }
    console.log("[PASS] Test 11: RBAC permission matrix verified for SUPER_ADMIN, EDITOR, and INQUIRY_MANAGER (403 on catalog & upload)");

    const browseRes = await mediaCatalogGet(
      makeJsonRequest(`http://localhost:3000/api/admin/media?search=${runId}`, "GET", edSess.rawToken)
    );
    const detailRes = await mediaDetailGet(
      makeJsonRequest(`http://localhost:3000/api/admin/media/${imgAsset2.id}`, "GET", edSess.rawToken),
      { params: Promise.resolve({ id: imgAsset2.id }) }
    );
    const img2AfterCancelBrowse = await client.mediaAsset.findUnique({ where: { id: imgAsset2.id } });
    if (
      browseRes.status !== 200 ||
      detailRes.status !== 200 ||
      img2AfterCancelBrowse?.status !== MediaAssetStatus.UPLOADED
    ) {
      throw new Error("Test 12 Failed: Browsing/canceling selector mutated asset status");
    }
    console.log("[PASS] Test 12: Selector browse/inspect/cancel leaves unreferenced assets untouched");

    for (const pid of createdPubIds) {
      await pubDelete(
        makeJsonRequest(`http://localhost:3000/api/publications/${pid}`, "DELETE", saSess.rawToken),
        { params: Promise.resolve({ slug: pid }) }
      );
    }
    createdPubIds.length = 0;
  } finally {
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
    if (createdCategoryIds.length > 0) {
      await client.category.deleteMany({ where: { id: { in: createdCategoryIds } } });
    }
    if (createdAssetIds.length > 0) {
      await client.mediaAsset.deleteMany({ where: { id: { in: createdAssetIds } } });
    }
    if (createdSessionIds.length > 0) {
      await client.adminSession.deleteMany({ where: { id: { in: createdSessionIds } } });
    }
    if (createdTempUserIds.length > 0) {
      await client.adminUser.deleteMany({ where: { id: { in: createdTempUserIds } } });
    }
  }

  const finalCounts = {
    assets: await client.mediaAsset.count(),
    pubs: await client.publication.count(),
    journals: await client.journal.count(),
    issues: await client.journalIssue.count(),
    authors: await client.author.count()
  };

  if (JSON.stringify(initialCounts) !== JSON.stringify(finalCounts)) {
    throw new Error(
      `DB baseline mismatch after cleanup: before=${JSON.stringify(initialCounts)} after=${JSON.stringify(finalCounts)}`
    );
  }

  console.log(
    `=== ALL 12 PHASE 7.3.3 TESTS PASSED (DB baseline preserved: ${JSON.stringify(finalCounts)}) ===`
  );
  } finally {
    await client.$disconnect();
  }
}

run().catch((e) => {
  console.error("Phase 7.3.3 test suite failed:", e);
  process.exit(1);
});

