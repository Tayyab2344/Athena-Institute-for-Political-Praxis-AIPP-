import {
  AdminRole,
  AdminStatus,
  MediaAssetType,
  MediaProvider,
  MediaAssetStatus,
  PublicationType,
  PublicationStatus
} from "@prisma/client";
import type { CloudinaryResourceSummary } from "@/lib/cloudinary";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

function makeJsonRequest(url: string, sessionToken?: string): Request {
  const headers: Record<string, string> = {
    Host: "localhost:3000",
    Origin: "http://localhost:3000",
    "Content-Type": "application/json"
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
    { runMediaReconciliation },
    { GET: reconciliationApiGet },
    { createAdminSession }
  ] = await Promise.all([
    import("@/lib/prisma"),
    import("@/lib/media/reconciliation"),
    import("@/app/api/admin/media/reconciliation/route"),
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

  const superAdmin = await client.adminUser.findFirst({
    where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE }
  });
  if (!superAdmin) {
    throw new Error("No active SUPER_ADMIN user found in test database");
  }

  const lowerRoleAdmin = await client.adminUser.findFirst({
    where: {
      role: { in: [AdminRole.EDITOR, AdminRole.INQUIRY_MANAGER] },
      status: AdminStatus.ACTIVE
    }
  });

  const { rawToken: superAdminToken, session: superAdminSession } =
    await createAdminSession(superAdmin.id);

  let lowerRoleToken: string | undefined;
  let lowerRoleSessionId: string | undefined;
  let createdTempEditorId: string | undefined;

  if (lowerRoleAdmin) {
    const sess = await createAdminSession(lowerRoleAdmin.id);
    lowerRoleToken = sess.rawToken;
    lowerRoleSessionId = sess.session.id;
  } else {
    const tempEditor = await client.adminUser.create({
      data: {
        email: `audit-editor-${Date.now()}@aipp-test.local`,
        name: "Temporary Audit Editor",
        passwordHash: "not-used-in-session-test",
        role: AdminRole.EDITOR,
        status: AdminStatus.ACTIVE
      }
    });
    createdTempEditorId = tempEditor.id;
    const sess = await createAdminSession(tempEditor.id);
    lowerRoleToken = sess.rawToken;
    lowerRoleSessionId = sess.session.id;
  }

  const runId = Date.now().toString().slice(-6);

  console.log("=== STARTING PHASE 7.2.5 RECONCILIATION TEST SUITE ===");

  const initialAssetCount = await client.mediaAsset.count();
  const initialPubCount = await client.publication.count();
  const initialJournalCount = await client.journal.count();
  const initialIssueCount = await client.journalIssue.count();
  const initialAuthorCount = await client.author.count();

  const liveBaselineBefore = await runMediaReconciliation({ limit: 100 });
  const initialCloudinaryCount = liveBaselineBefore.cloudinaryApi.scannedResourcesInApprovedFolders;

  const createdAssetIds: string[] = [];
  const createdPubIds: string[] = [];
  const createdJournalIds: string[] = [];
  const createdIssueIds: string[] = [];
  const createdAuthorIds: string[] = [];

  try {
    const assetUnref = await client.mediaAsset.create({
      data: {
        publicId: `aipp/test/phase7-2/unref-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/test/phase7-2/unref-${runId}.jpg`,
        originalFilename: `unref-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 20000,
        folder: "aipp/test/phase7-2",
        status: MediaAssetStatus.UPLOADED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(assetUnref.id);

    const assetShared = await client.mediaAsset.create({
      data: {
        publicId: `aipp/test/phase7-2/shared-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/test/phase7-2/shared-${runId}.jpg`,
        originalFilename: `shared-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 25000,
        folder: "aipp/test/phase7-2",
        status: MediaAssetStatus.ATTACHED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(assetShared.id);

    const assetIssuePdf = await client.mediaAsset.create({
      data: {
        publicId: `aipp/test/phase7-2/issue-pdf-${runId}`,
        mediaType: MediaAssetType.DOCUMENT,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/test/phase7-2/issue-pdf-${runId}.pdf`,
        originalFilename: `issue-pdf-${runId}.pdf`,
        format: "pdf",
        mimeType: "application/pdf",
        bytes: 48000,
        folder: "aipp/test/phase7-2",
        status: MediaAssetStatus.ATTACHED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(assetIssuePdf.id);

    const testPub = await client.publication.create({
      data: {
        title: `Audit Test Pub ${runId}`,
        slug: `audit-test-pub-${runId}`,
        abstract: "Reconciliation audit test abstract",
        type: PublicationType.REPORT,
        status: PublicationStatus.PUBLISHED,
        coverImageAssetId: assetShared.id,
        coverImageUrl: assetShared.secureUrl
      }
    });
    createdPubIds.push(testPub.id);

    const testJournal = await client.journal.create({
      data: {
        title: `Audit Test Journal ${runId}`,
        slug: `audit-test-journal-${runId}`,
        coverImageAssetId: assetShared.id,
        coverImageUrl: assetShared.secureUrl
      }
    });
    createdJournalIds.push(testJournal.id);

    const testIssue = await client.journalIssue.create({
      data: {
        journalId: testJournal.id,
        title: `Audit Test Issue ${runId}`,
        volume: 1,
        issue: 1,
        coverImageAssetId: assetShared.id,
        coverImageUrl: assetShared.secureUrl,
        pdfAssetId: assetIssuePdf.id,
        pdfUrl: assetIssuePdf.secureUrl
      }
    });
    createdIssueIds.push(testIssue.id);

    const testAuthor = await client.author.create({
      data: {
        name: `Audit Test Author ${runId}`,
        slug: `audit-test-author-${runId}`,
        photoAssetId: assetShared.id,
        photoUrl: assetShared.secureUrl
      }
    });
    createdAuthorIds.push(testAuthor.id);

    const assetMismatchZeroRef = await client.mediaAsset.create({
      data: {
        publicId: `aipp/test/phase7-2/mismatch-zero-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/test/phase7-2/mismatch-zero-${runId}.jpg`,
        originalFilename: `mismatch-zero-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 18000,
        folder: "aipp/test/phase7-2",
        status: MediaAssetStatus.ATTACHED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(assetMismatchZeroRef.id);

    const assetMismatchWithRef = await client.mediaAsset.create({
      data: {
        publicId: `aipp/test/phase7-2/mismatch-ref-${runId}`,
        mediaType: MediaAssetType.DOCUMENT,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/test/phase7-2/mismatch-ref-${runId}.pdf`,
        originalFilename: `mismatch-ref-${runId}.pdf`,
        format: "pdf",
        mimeType: "application/pdf",
        bytes: 65000,
        folder: "aipp/test/phase7-2",
        status: MediaAssetStatus.UPLOADED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(assetMismatchWithRef.id);

    const testPub2 = await client.publication.create({
      data: {
        title: `Audit Test Pub 2 ${runId}`,
        slug: `audit-test-pub-2-${runId}`,
        abstract: "Reconciliation audit mismatch test abstract",
        type: PublicationType.POLICY_BRIEF,
        status: PublicationStatus.PUBLISHED,
        pdfAssetId: assetMismatchWithRef.id,
        pdfUrl: assetMismatchWithRef.secureUrl
      }
    });
    createdPubIds.push(testPub2.id);

    const assetArchived = await client.mediaAsset.create({
      data: {
        publicId: `aipp/test/phase7-2/archived-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/test/phase7-2/archived-${runId}.jpg`,
        originalFilename: `archived-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 15000,
        folder: "aipp/test/phase7-2",
        status: MediaAssetStatus.ARCHIVED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(assetArchived.id);

    const assetDeleted = await client.mediaAsset.create({
      data: {
        publicId: `aipp/test/phase7-2/deleted-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/test/phase7-2/deleted-${runId}.jpg`,
        originalFilename: `deleted-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 12000,
        folder: "aipp/test/phase7-2",
        status: MediaAssetStatus.DELETED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(assetDeleted.id);

    const fullReport = await runMediaReconciliation({ limit: 100 });

    const unrefItem = fullReport.items.find((i) => i.id === assetUnref.id);
    if (
      !unrefItem ||
      unrefItem.referenceClassification !== "UPLOADED" ||
      unrefItem.totalReferences !== 0 ||
      unrefItem.expectedStatus !== MediaAssetStatus.UPLOADED ||
      !unrefItem.orphanFlags.includes("UPLOADED_UNREFERENCED")
    ) {
      throw new Error(`Test 1 Failed: Unreferenced asset classification failed: ${JSON.stringify(unrefItem)}`);
    }
    console.log("[PASS] Test 1: Zero-reference asset classified as UPLOADED + UPLOADED_UNREFERENCED");

    const sharedItem = fullReport.items.find((i) => i.id === assetShared.id);
    const issuePdfItem = fullReport.items.find((i) => i.id === assetIssuePdf.id);
    if (
      !sharedItem ||
      sharedItem.referenceClassification !== "ATTACHED" ||
      sharedItem.totalReferences !== 4 ||
      sharedItem.referencesByModel.publications !== 1 ||
      sharedItem.referencesByModel.journals !== 1 ||
      sharedItem.referencesByModel.journalIssues !== 1 ||
      sharedItem.referencesByModel.authors !== 1 ||
      !issuePdfItem ||
      issuePdfItem.totalReferences !== 1 ||
      issuePdfItem.referencesByModel.journalIssues !== 1
    ) {
      throw new Error(`Test 2 Failed: Cross-model reference counts incorrect: ${JSON.stringify(sharedItem)}`);
    }
    console.log("[PASS] Test 2: Shared asset across Publication, Journal, JournalIssue, and Author counted (4 refs, ATTACHED) + JournalIssue PDF counted");

    const mismatchZeroItem = fullReport.items.find((i) => i.id === assetMismatchZeroRef.id);
    if (
      !mismatchZeroItem ||
      mismatchZeroItem.referenceClassification !== "STATUS_MISMATCH" ||
      mismatchZeroItem.storedStatus !== MediaAssetStatus.ATTACHED ||
      mismatchZeroItem.expectedStatus !== MediaAssetStatus.UPLOADED ||
      !mismatchZeroItem.orphanFlags.includes("INCONSISTENT_STATUS_UNREFERENCED")
    ) {
      throw new Error(`Test 3 Failed: Mismatch zero ref failed: ${JSON.stringify(mismatchZeroItem)}`);
    }
    console.log("[PASS] Test 3: Status mismatch detected (stored ATTACHED with 0 references)");

    const mismatchRefItem = fullReport.items.find((i) => i.id === assetMismatchWithRef.id);
    if (
      !mismatchRefItem ||
      mismatchRefItem.referenceClassification !== "STATUS_MISMATCH" ||
      mismatchRefItem.storedStatus !== MediaAssetStatus.UPLOADED ||
      mismatchRefItem.expectedStatus !== MediaAssetStatus.ATTACHED ||
      !mismatchRefItem.orphanFlags.includes("REFERENCED_BUT_MARKED_INCORRECTLY")
    ) {
      throw new Error(`Test 4 Failed: Mismatch with ref failed: ${JSON.stringify(mismatchRefItem)}`);
    }
    console.log("[PASS] Test 4: Status mismatch detected (stored UPLOADED with active Publication PDF reference)");

    const archivedItem = fullReport.items.find((i) => i.id === assetArchived.id);
    const deletedItem = fullReport.items.find((i) => i.id === assetDeleted.id);
    if (!archivedItem || archivedItem.referenceClassification !== "ARCHIVED") {
      throw new Error("Test 5 Failed: Archived asset classification failed");
    }
    if (!deletedItem || deletedItem.referenceClassification !== "DELETED") {
      throw new Error("Test 5 Failed: Deleted asset classification failed");
    }
    console.log("[PASS] Test 5: Archived and Deleted statuses reported distinctly");

    if (
      unrefItem.cloudinaryStatus.classification !== "REGISTERED_BUT_MISSING_IN_CLOUDINARY" ||
      !unrefItem.orphanFlags.includes("DB_RECORD_MISSING_IN_CLOUDINARY")
    ) {
      throw new Error(`Test 6 Failed: Missing Cloudinary resource not flagged: ${JSON.stringify(unrefItem.cloudinaryStatus)}`);
    }
    console.log("[PASS] Test 6: Missing Cloudinary resource flagged as REGISTERED_BUT_MISSING_IN_CLOUDINARY");

    const simulatedCloudinary: CloudinaryResourceSummary[] = [
      {
        public_id: assetShared.publicId,
        format: "jpg",
        resource_type: "image",
        bytes: 25000,
        secure_url: assetShared.secureUrl,
        created_at: new Date().toISOString()
      },
      {
        public_id: assetIssuePdf.publicId,
        format: "pdf",
        resource_type: "raw",
        bytes: 48000,
        secure_url: assetIssuePdf.secureUrl,
        created_at: new Date().toISOString()
      },
      {
        public_id: assetMismatchWithRef.publicId,
        format: "png",
        resource_type: "image",
        bytes: 99999,
        secure_url: "https://res.cloudinary.com/m6hmnmpc/image/upload/changed-url.png",
        created_at: new Date().toISOString()
      },
      {
        public_id: `aipp/test/phase7-2/unregistered-orphan-${runId}`,
        format: "jpg",
        resource_type: "image",
        bytes: 11111,
        secure_url: `https://res.cloudinary.com/m6hmnmpc/image/upload/aipp/test/phase7-2/unregistered-orphan-${runId}.jpg`,
        created_at: new Date().toISOString()
      },
      {
        public_id: `unrelated-account-folder/personal-photo-${runId}`,
        format: "jpg",
        resource_type: "image",
        bytes: 22222,
        secure_url: `https://res.cloudinary.com/m6hmnmpc/image/upload/unrelated-account-folder/personal-photo-${runId}.jpg`,
        created_at: new Date().toISOString()
      }
    ];

    const simulatedReport = await runMediaReconciliation({
      limit: 100,
      cloudinaryResourcesOverride: simulatedCloudinary
    });

    const simPresent = simulatedReport.items.find((i) => i.id === assetShared.id);
    const simTypeMismatch = simulatedReport.items.find((i) => i.id === assetIssuePdf.id);
    const simMetaDiff = simulatedReport.items.find((i) => i.id === assetMismatchWithRef.id);
    const simUnregApproved = simulatedReport.unregisteredCloudinaryResources.find(
      (r) => r.public_id === `aipp/test/phase7-2/unregistered-orphan-${runId}`
    );
    const simUnrelated = simulatedReport.unregisteredCloudinaryResources.find(
      (r) => r.public_id === `unrelated-account-folder/personal-photo-${runId}`
    );

    if (!simPresent || simPresent.cloudinaryStatus.classification !== "REGISTERED_AND_PRESENT") {
      throw new Error(`Test 7 Failed: REGISTERED_AND_PRESENT mismatch: ${JSON.stringify(simPresent?.cloudinaryStatus)}`);
    }
    if (!simTypeMismatch || simTypeMismatch.cloudinaryStatus.classification !== "RESOURCE_TYPE_MISMATCH") {
      throw new Error(`Test 7 Failed: RESOURCE_TYPE_MISMATCH not detected: ${JSON.stringify(simTypeMismatch?.cloudinaryStatus)}`);
    }
    if (
      !simMetaDiff ||
      simMetaDiff.cloudinaryStatus.classification !== "METADATA_DIFFERENCE" ||
      !simMetaDiff.cloudinaryStatus.metadataDifferences ||
      simMetaDiff.cloudinaryStatus.metadataDifferences.length < 3
    ) {
      throw new Error(`Test 7 Failed: METADATA_DIFFERENCE not detected: ${JSON.stringify(simMetaDiff?.cloudinaryStatus)}`);
    }
    if (!simUnregApproved || simUnregApproved.classification !== "CLOUDINARY_UNREGISTERED") {
      throw new Error("Test 7 Failed: Approved-folder unregistered Cloudinary asset not detected");
    }
    if (simUnrelated) {
      throw new Error("Test 7 Failed: Unrelated Cloudinary account folder leaked into reconciliation report");
    }
    console.log("[PASS] Test 7: REGISTERED_AND_PRESENT, RESOURCE_TYPE_MISMATCH, METADATA_DIFFERENCE, CLOUDINARY_UNREGISTERED, and approved-folder isolation verified");

    const pagedReport = await runMediaReconciliation({ page: 1, limit: 2 });
    if (
      pagedReport.items.length > 2 ||
      pagedReport.pagination.limit !== 2 ||
      pagedReport.pagination.totalPages < 1
    ) {
      throw new Error(`Test 8 Failed: Pagination limit exceeded: ${pagedReport.items.length}`);
    }
    console.log("[PASS] Test 8: Safe pagination limits enforced (limit: 2)");

    const apiReqAuth = makeJsonRequest(
      "http://localhost:3000/api/admin/media/reconciliation?page=1&limit=5",
      superAdminToken
    );
    const apiResAuth = await reconciliationApiGet(apiReqAuth);
    const apiDataAuth = await apiResAuth.json();
    if (
      apiResAuth.status !== 200 ||
      !apiDataAuth.summary ||
      !apiDataAuth.summary.orphanBreakdown ||
      !apiDataAuth.items ||
      !apiDataAuth.cloudinaryApi
    ) {
      throw new Error(`Test 9 Failed: Authenticated SUPER_ADMIN API call failed: ${apiResAuth.status}`);
    }
    console.log("[PASS] Test 9: Protected admin API GET /api/admin/media/reconciliation returns 200 OK for SUPER_ADMIN");

    const apiReqUnauth = makeJsonRequest("http://localhost:3000/api/admin/media/reconciliation");
    const apiResUnauth = await reconciliationApiGet(apiReqUnauth);
    if (apiResUnauth.status !== 401) {
      throw new Error(`Test 10 Failed: Unauthenticated request should return 401, got ${apiResUnauth.status}`);
    }

    const apiReqForbidden = makeJsonRequest(
      "http://localhost:3000/api/admin/media/reconciliation",
      lowerRoleToken
    );
    const apiResForbidden = await reconciliationApiGet(apiReqForbidden);
    if (apiResForbidden.status !== 403) {
      throw new Error(`Test 10 Failed: Non-SUPER_ADMIN request should return 403, got ${apiResForbidden.status}`);
    }

    const apiReqBadLimit = makeJsonRequest(
      "http://localhost:3000/api/admin/media/reconciliation?limit=500",
      superAdminToken
    );
    const apiResBadLimit = await reconciliationApiGet(apiReqBadLimit);
    if (apiResBadLimit.status !== 400) {
      throw new Error(`Test 10 Failed: Out-of-bounds limit should return 400, got ${apiResBadLimit.status}`);
    }

    const apiReqBadFolder = makeJsonRequest(
      "http://localhost:3000/api/admin/media/reconciliation?folder=other/private",
      superAdminToken
    );
    const apiResBadFolder = await reconciliationApiGet(apiReqBadFolder);
    if (apiResBadFolder.status !== 400) {
      throw new Error(`Test 10 Failed: Unapproved folder filter should return 400, got ${apiResBadFolder.status}`);
    }
    console.log("[PASS] Test 10: RBAC (401 unauth, 403 non-SUPER_ADMIN) and strict query validation (400) verified");

    const mismatchZeroAfter = await client.mediaAsset.findUnique({
      where: { id: assetMismatchZeroRef.id }
    });
    const mismatchRefAfter = await client.mediaAsset.findUnique({
      where: { id: assetMismatchWithRef.id }
    });
    if (
      mismatchZeroAfter?.status !== MediaAssetStatus.ATTACHED ||
      mismatchRefAfter?.status !== MediaAssetStatus.UPLOADED
    ) {
      throw new Error("Test 11 Failed: Reconciliation mutated MediaAsset status in violation of read-only guarantee");
    }
    console.log("[PASS] Test 11: Intentional status mismatches remained untouched in DB (strict read-only confirmed)");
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
    if (createdAssetIds.length > 0) {
      await client.mediaAsset.deleteMany({ where: { id: { in: createdAssetIds } } });
    }
    const sessionIdsToDelete = [
      superAdminSession.id,
      ...(lowerRoleSessionId ? [lowerRoleSessionId] : [])
    ];
    await client.adminSession.deleteMany({
      where: {
        id: {
          in: sessionIdsToDelete
        }
      }
    });
    if (createdTempEditorId) {
      await client.adminUser.delete({ where: { id: createdTempEditorId } });
    }
  }

  const finalAssetCount = await client.mediaAsset.count();
  const finalPubCount = await client.publication.count();
  const finalJournalCount = await client.journal.count();
  const finalIssueCount = await client.journalIssue.count();
  const finalAuthorCount = await client.author.count();
  const liveBaselineAfter = await runMediaReconciliation({ limit: 100 });
  const finalCloudinaryCount = liveBaselineAfter.cloudinaryApi.scannedResourcesInApprovedFolders;

  if (
    finalAssetCount !== initialAssetCount ||
    finalPubCount !== initialPubCount ||
    finalJournalCount !== initialJournalCount ||
    finalIssueCount !== initialIssueCount ||
    finalAuthorCount !== initialAuthorCount ||
    finalCloudinaryCount !== initialCloudinaryCount
  ) {
    throw new Error(
      `Test 12 Failed: Read-only baseline mismatch: assets (${initialAssetCount}->${finalAssetCount}), pubs (${initialPubCount}->${finalPubCount}), journals (${initialJournalCount}->${finalJournalCount}), issues (${initialIssueCount}->${finalIssueCount}), authors (${initialAuthorCount}->${finalAuthorCount}), cloudinary (${initialCloudinaryCount}->${finalCloudinaryCount})`
    );
  }
  console.log(
    `[PASS] Test 12: Before/after DB counts (assets=${finalAssetCount}, pubs=${finalPubCount}, journals=${finalJournalCount}, issues=${finalIssueCount}, authors=${finalAuthorCount}) and Cloudinary count (${finalCloudinaryCount}) match exactly`
  );
  console.log("=== ALL 12 RECONCILIATION TESTS PASSED SUCCESSFULLY ===");
  } finally {
    await client.$disconnect();
  }
}

run().catch((e) => {
  console.error("Reconciliation test suite failed:", e);
  process.exit(1);
});
