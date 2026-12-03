import assert from "assert";
import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

const rehearsalConnection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = rehearsalConnection.url;

const ADMIN_SESSION_COOKIE = "aipp_admin_session";

function makeJsonRequest(url: string, method: string, body?: any, sessionCookie?: string): Request {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Origin": "http://localhost:3000",
    "Host": "localhost:3000"
  };
  if (sessionCookie) {
    headers["cookie"] = `${ADMIN_SESSION_COOKIE}=${sessionCookie}`;
  }
  return new Request(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
}

async function runTestSuite() {
  const { AdminRole, AdminStatus, MediaAssetType, MediaProvider, MediaAssetStatus, PublicationType, PublicationStatus } = await import("@prisma/client");
  const { prisma } = await import("@/lib/prisma");
  const { POST: createPublicationRoute } = await import("@/app/api/publications/route");
  const { PUT: updatePublicationRoute, DELETE: deletePublicationRoute } = await import("@/app/api/publications/[slug]/route");
  const { createAdminSession } = await import("@/lib/auth/session");

  console.log("=== PHASE 7.2.3 PUBLICATION MEDIA ASSOCIATION TEST SUITE ===");
  let passed = 0;
  let failed = 0;

  function recordPass(name: string) {
    passed++;
    console.log(`[PASS] ${name}`);
  }

  function recordFail(name: string, error: any) {
    failed++;
    console.error(`[FAIL] ${name}:`, error?.message || error);
  }

  assert(!rehearsalConnection.host.includes("ep-bitter-haze"), "Safety violation: production database targeted!");

  let superAdmin = await prisma.adminUser.findFirst({
    where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE }
  });
  if (!superAdmin) {
    superAdmin = await prisma.adminUser.findFirst({
      where: { status: AdminStatus.ACTIVE }
    });
  }
  assert(superAdmin, "Must have an active AdminUser");

  let inquiryManager = await prisma.adminUser.findFirst({
    where: { role: AdminRole.INQUIRY_MANAGER, status: AdminStatus.ACTIVE }
  });
  if (!inquiryManager) {
    inquiryManager = await prisma.adminUser.create({
      data: {
        email: `inquiry-${Date.now()}@aipp.org`,
        name: "Inquiry Tester",
        passwordHash: "test_password_hash_123",
        role: AdminRole.INQUIRY_MANAGER,
        status: AdminStatus.ACTIVE
      }
    });
  }

  const { rawToken: superAdminToken } = await createAdminSession(superAdmin.id);
  const { rawToken: inquiryToken } = await createAdminSession(inquiryManager.id);

  let testCategory = await prisma.category.findFirst();
  if (!testCategory) {
    testCategory = await prisma.category.create({
      data: {
        name: "Test Governance",
        slug: `test-governance-${Date.now()}`,
        description: "Test Category"
      }
    });
  }

  let testAuthor = await prisma.author.findFirst();
  if (!testAuthor) {
    testAuthor = await prisma.author.create({
      data: {
        name: "Dr. Test Author",
        slug: `dr-test-author-${Date.now()}`,
        biography: "Test author bio"
      }
    });
  }

  const runId = Date.now().toString().slice(-6);

  const testCoverAsset1 = await prisma.mediaAsset.create({
    data: {
      publicId: `aipp/test/phase7-3/cover-1-${runId}`,
      mediaType: MediaAssetType.IMAGE,
      provider: MediaProvider.CLOUDINARY,
      secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/v1/aipp/test/phase7-3/cover-1-${runId}.jpg`,
      originalFilename: `cover-1-${runId}.jpg`,
      format: "jpg",
      mimeType: "image/jpeg",
      bytes: 20480,
      width: 1200,
      height: 630,
      folder: "aipp/test/phase7-3",
      status: MediaAssetStatus.UPLOADED,
      uploadedById: superAdmin.id
    }
  });

  const testCoverAsset2 = await prisma.mediaAsset.create({
    data: {
      publicId: `aipp/test/phase7-3/cover-2-${runId}`,
      mediaType: MediaAssetType.IMAGE,
      provider: MediaProvider.CLOUDINARY,
      secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/v1/aipp/test/phase7-3/cover-2-${runId}.png`,
      originalFilename: `cover-2-${runId}.png`,
      format: "png",
      mimeType: "image/png",
      bytes: 35000,
      width: 1200,
      height: 630,
      folder: "aipp/test/phase7-3",
      status: MediaAssetStatus.UPLOADED,
      uploadedById: superAdmin.id
    }
  });

  const testPdfAsset1 = await prisma.mediaAsset.create({
    data: {
      publicId: `aipp/test/phase7-3/doc-1-${runId}`,
      mediaType: MediaAssetType.DOCUMENT,
      provider: MediaProvider.CLOUDINARY,
      secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/v1/aipp/test/phase7-3/doc-1-${runId}.pdf`,
      originalFilename: `document-1-${runId}.pdf`,
      format: "pdf",
      mimeType: "application/pdf",
      bytes: 84000,
      pages: 12,
      folder: "aipp/test/phase7-3",
      status: MediaAssetStatus.UPLOADED,
      uploadedById: superAdmin.id
    }
  });

  const testPdfAsset2 = await prisma.mediaAsset.create({
    data: {
      publicId: `aipp/test/phase7-3/doc-2-${runId}`,
      mediaType: MediaAssetType.DOCUMENT,
      provider: MediaProvider.CLOUDINARY,
      secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/v1/aipp/test/phase7-3/doc-2-${runId}.pdf`,
      originalFilename: `document-2-${runId}.pdf`,
      format: "pdf",
      mimeType: "application/pdf",
      bytes: 120000,
      pages: 18,
      folder: "aipp/test/phase7-3",
      status: MediaAssetStatus.UPLOADED,
      uploadedById: superAdmin.id
    }
  });

  const createdPubIds: string[] = [];

  try {
    try {
      const payload = {
        title: `Test Publication Full Media ${runId}`,
        slug: `test-pub-full-${runId}`,
        abstract: "This is an extensive abstract for a full media publication test scenario.",
        type: "RESEARCH_PAPER",
        status: "DRAFT",
        authorIds: [testAuthor.id],
        categoryId: testCategory.id,
        coverImageAssetId: testCoverAsset1.id,
        pdfAssetId: testPdfAsset1.id
      };
      const req = makeJsonRequest("http://localhost:3000/api/publications", "POST", payload, superAdminToken);
      const res = await createPublicationRoute(req);
      const data = await res.json();

      assert.strictEqual(res.status, 201);
      assert.strictEqual(data.coverImageAssetId, testCoverAsset1.id);
      assert.strictEqual(data.coverImageUrl, testCoverAsset1.secureUrl);
      assert.strictEqual(data.pdfAssetId, testPdfAsset1.id);
      assert.strictEqual(data.pdfUrl, testPdfAsset1.secureUrl);
      assert.strictEqual(data.pdfFileName, testPdfAsset1.originalFilename);
      assert.strictEqual(data.pdfFileSize, testPdfAsset1.bytes);
      assert.strictEqual(data.pdfMimeType, testPdfAsset1.mimeType);

      const coverAfter = await prisma.mediaAsset.findUnique({ where: { id: testCoverAsset1.id } });
      const pdfAfter = await prisma.mediaAsset.findUnique({ where: { id: testPdfAsset1.id } });
      assert.strictEqual(coverAfter?.status, MediaAssetStatus.ATTACHED);
      assert.strictEqual(pdfAfter?.status, MediaAssetStatus.ATTACHED);

      createdPubIds.push(data.id);
      recordPass("1. Publication creation with image and PDF");
    } catch (e: any) {
      recordFail("1. Publication creation with image and PDF", e);
    }

    try {
      const payload = {
        title: `Test Publication Only Cover ${runId}`,
        slug: `test-pub-cover-only-${runId}`,
        abstract: "This is an extensive abstract for cover only publication test scenario.",
        type: "POLICY_BRIEF",
        status: "DRAFT",
        authorIds: [testAuthor.id],
        categoryId: testCategory.id,
        coverImageAssetId: testCoverAsset2.id
      };
      const req = makeJsonRequest("http://localhost:3000/api/publications", "POST", payload, superAdminToken);
      const res = await createPublicationRoute(req);
      const data = await res.json();

      assert.strictEqual(res.status, 201);
      assert.strictEqual(data.coverImageAssetId, testCoverAsset2.id);
      assert.strictEqual(data.coverImageUrl, testCoverAsset2.secureUrl);
      assert.strictEqual(data.pdfAssetId, null);
      assert.strictEqual(data.pdfUrl, null);

      const coverAfter = await prisma.mediaAsset.findUnique({ where: { id: testCoverAsset2.id } });
      assert.strictEqual(coverAfter?.status, MediaAssetStatus.ATTACHED);

      createdPubIds.push(data.id);
      recordPass("2. Publication creation with only an image");
    } catch (e: any) {
      recordFail("2. Publication creation with only an image", e);
    }

    try {
      const payload = {
        title: `Test Publication Only PDF ${runId}`,
        slug: `test-pub-pdf-only-${runId}`,
        abstract: "This is an extensive abstract for PDF only publication test scenario.",
        type: "REPORT",
        status: "DRAFT",
        authorIds: [testAuthor.id],
        categoryId: testCategory.id,
        pdfAssetId: testPdfAsset2.id
      };
      const req = makeJsonRequest("http://localhost:3000/api/publications", "POST", payload, superAdminToken);
      const res = await createPublicationRoute(req);
      const data = await res.json();

      assert.strictEqual(res.status, 201);
      assert.strictEqual(data.coverImageAssetId, null);
      assert.strictEqual(data.coverImageUrl, null);
      assert.strictEqual(data.pdfAssetId, testPdfAsset2.id);
      assert.strictEqual(data.pdfUrl, testPdfAsset2.secureUrl);
      assert.strictEqual(data.pdfFileName, testPdfAsset2.originalFilename);

      const pdfAfter = await prisma.mediaAsset.findUnique({ where: { id: testPdfAsset2.id } });
      assert.strictEqual(pdfAfter?.status, MediaAssetStatus.ATTACHED);

      createdPubIds.push(data.id);
      recordPass("3. Publication creation with only a PDF");
    } catch (e: any) {
      recordFail("3. Publication creation with only a PDF", e);
    }

    try {
      const payload = {
        title: `Test Invalid Asset ${runId}`,
        abstract: "This is an extensive abstract for invalid asset testing scenario.",
        type: "REPORT",
        authorIds: [testAuthor.id],
        coverImageAssetId: "cuid_non_existent_asset_id_999"
      };
      const req = makeJsonRequest("http://localhost:3000/api/publications", "POST", payload, superAdminToken);
      const res = await createPublicationRoute(req);
      const data = await res.json();

      assert.strictEqual(res.status, 400);
      assert.ok(data.error.includes("Cover image asset not found"));
      recordPass("4. Invalid asset ID rejection");
    } catch (e: any) {
      recordFail("4. Invalid asset ID rejection", e);
    }

    try {
      const payloadWrongCover = {
        title: `Test Wrong Cover Type ${runId}`,
        abstract: "This is an extensive abstract for wrong media type cover scenario.",
        type: "REPORT",
        authorIds: [testAuthor.id],
        coverImageAssetId: testPdfAsset1.id
      };
      const reqCover = makeJsonRequest("http://localhost:3000/api/publications", "POST", payloadWrongCover, superAdminToken);
      const resCover = await createPublicationRoute(reqCover);
      const dataCover = await resCover.json();

      assert.strictEqual(resCover.status, 400);
      assert.ok(dataCover.error.includes("must be of type IMAGE"));

      const payloadWrongPdf = {
        title: `Test Wrong PDF Type ${runId}`,
        abstract: "This is an extensive abstract for wrong media type pdf scenario.",
        type: "REPORT",
        authorIds: [testAuthor.id],
        pdfAssetId: testCoverAsset1.id
      };
      const reqPdf = makeJsonRequest("http://localhost:3000/api/publications", "POST", payloadWrongPdf, superAdminToken);
      const resPdf = await createPublicationRoute(reqPdf);
      const dataPdf = await resPdf.json();

      assert.strictEqual(resPdf.status, 400);
      assert.ok(dataPdf.error.includes("must be of type DOCUMENT"));

      recordPass("5. Wrong media type rejection (IMAGE for PDF, DOCUMENT for cover)");
    } catch (e: any) {
      recordFail("5. Wrong media type rejection", e);
    }

    try {
      const payload = {
        title: `Test Unauthenticated ${runId}`,
        abstract: "This is an extensive abstract for unauthenticated test scenario.",
        type: "REPORT",
        authorIds: [testAuthor.id]
      };
      const req = makeJsonRequest("http://localhost:3000/api/publications", "POST", payload);
      const res = await createPublicationRoute(req);

      assert.strictEqual(res.status, 401);
      recordPass("6. Unauthenticated request rejected with HTTP 401");
    } catch (e: any) {
      recordFail("6. Unauthenticated request rejected", e);
    }

    try {
      const payload = {
        title: `Test Unauthorized Role ${runId}`,
        abstract: "This is an extensive abstract for unauthorized role test scenario.",
        type: "REPORT",
        authorIds: [testAuthor.id]
      };
      const req = makeJsonRequest("http://localhost:3000/api/publications", "POST", payload, inquiryToken);
      const res = await createPublicationRoute(req);

      assert.strictEqual(res.status, 403);
      recordPass("7. Unauthorized role rejected with HTTP 403");
    } catch (e: any) {
      recordFail("7. Unauthorized role rejected", e);
    }

    try {
      const pubId = createdPubIds[0];
      const payload = {
        title: `Updated Title Preserving Media ${runId}`
      };
      const req = makeJsonRequest(`http://localhost:3000/api/publications/${pubId}`, "PUT", payload, superAdminToken);
      const res = await updatePublicationRoute(req, { params: Promise.resolve({ slug: pubId }) });
      const data = await res.json();

      assert.strictEqual(res.status, 200);
      assert.strictEqual(data.title, payload.title);
      assert.strictEqual(data.coverImageAssetId, testCoverAsset1.id);
      assert.strictEqual(data.coverImageUrl, testCoverAsset1.secureUrl);
      assert.strictEqual(data.pdfAssetId, testPdfAsset1.id);
      assert.strictEqual(data.pdfUrl, testPdfAsset1.secureUrl);
      assert.strictEqual(data.pdfFileName, testPdfAsset1.originalFilename);

      recordPass("8. Publication editing while preserving omitted media fields");
    } catch (e: any) {
      recordFail("8. Publication editing while preserving omitted media fields", e);
    }

    try {
      const pubId = createdPubIds[0];
      const payload = {
        coverImageAssetId: testCoverAsset2.id
      };
      const req = makeJsonRequest(`http://localhost:3000/api/publications/${pubId}`, "PUT", payload, superAdminToken);
      const res = await updatePublicationRoute(req, { params: Promise.resolve({ slug: pubId }) });
      const data = await res.json();

      assert.strictEqual(res.status, 200);
      assert.strictEqual(data.coverImageAssetId, testCoverAsset2.id);
      assert.strictEqual(data.coverImageUrl, testCoverAsset2.secureUrl);

      const oldCover = await prisma.mediaAsset.findUnique({ where: { id: testCoverAsset1.id } });
      const newCover = await prisma.mediaAsset.findUnique({ where: { id: testCoverAsset2.id } });

      assert.strictEqual(newCover?.status, MediaAssetStatus.ATTACHED);
      assert.strictEqual(oldCover?.status, MediaAssetStatus.UPLOADED);

      recordPass("9. Replacing an image updates asset ID, URL, and status transition");
    } catch (e: any) {
      recordFail("9. Replacing an image", e);
    }

    try {
      const pubId = createdPubIds[0];
      const payload = {
        pdfAssetId: testPdfAsset2.id
      };
      const req = makeJsonRequest(`http://localhost:3000/api/publications/${pubId}`, "PUT", payload, superAdminToken);
      const res = await updatePublicationRoute(req, { params: Promise.resolve({ slug: pubId }) });
      const data = await res.json();

      assert.strictEqual(res.status, 200);
      assert.strictEqual(data.pdfAssetId, testPdfAsset2.id);
      assert.strictEqual(data.pdfUrl, testPdfAsset2.secureUrl);
      assert.strictEqual(data.pdfFileName, testPdfAsset2.originalFilename);
      assert.strictEqual(data.pdfFileSize, testPdfAsset2.bytes);
      assert.strictEqual(data.pdfMimeType, testPdfAsset2.mimeType);

      const oldPdf = await prisma.mediaAsset.findUnique({ where: { id: testPdfAsset1.id } });
      const newPdf = await prisma.mediaAsset.findUnique({ where: { id: testPdfAsset2.id } });

      assert.strictEqual(newPdf?.status, MediaAssetStatus.ATTACHED);
      assert.strictEqual(oldPdf?.status, MediaAssetStatus.UPLOADED);

      recordPass("10. Replacing a PDF updates asset ID, URL, metadata, and status transition");
    } catch (e: any) {
      recordFail("10. Replacing a PDF", e);
    }

    try {
      const pubId = createdPubIds[0];
      const payload = {
        coverImageAssetId: null,
        pdfAssetId: null
      };
      const req = makeJsonRequest(`http://localhost:3000/api/publications/${pubId}`, "PUT", payload, superAdminToken);
      const res = await updatePublicationRoute(req, { params: Promise.resolve({ slug: pubId }) });
      const data = await res.json();

      assert.strictEqual(res.status, 200);
      assert.strictEqual(data.coverImageAssetId, null);
      assert.strictEqual(data.coverImageUrl, null);
      assert.strictEqual(data.pdfAssetId, null);
      assert.strictEqual(data.pdfUrl, null);
      assert.strictEqual(data.pdfFileName, null);
      assert.strictEqual(data.pdfFileSize, null);
      assert.strictEqual(data.pdfMimeType, null);

      recordPass("11. Explicitly clearing media removes asset IDs, URLs, and metadata");
    } catch (e: any) {
      recordFail("11. Explicitly clearing media", e);
    }

    try {
      const sharedAsset = await prisma.mediaAsset.create({
        data: {
          publicId: `aipp/test/phase7-3/shared-${runId}`,
          mediaType: MediaAssetType.IMAGE,
          provider: MediaProvider.CLOUDINARY,
          secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/v1/aipp/test/phase7-3/shared-${runId}.jpg`,
          originalFilename: `shared-${runId}.jpg`,
          format: "jpg",
          mimeType: "image/jpeg",
          bytes: 15000,
          folder: "aipp/test/phase7-3",
          status: MediaAssetStatus.UPLOADED,
          uploadedById: superAdmin.id
        }
      });

      const p1 = await prisma.publication.create({
        data: {
          title: `Shared Reference Pub 1 ${runId}`,
          slug: `shared-pub-1-${runId}`,
          abstract: "Abstract for shared reference publication 1 test.",
          type: "RESEARCH_PAPER",
          coverImageAssetId: sharedAsset.id,
          coverImageUrl: sharedAsset.secureUrl,
          year: 2026,
          authors: { create: [{ authorId: testAuthor.id, order: 0 }] }
        }
      });
      createdPubIds.push(p1.id);

      const p2 = await prisma.publication.create({
        data: {
          title: `Shared Reference Pub 2 ${runId}`,
          slug: `shared-pub-2-${runId}`,
          abstract: "Abstract for shared reference publication 2 test.",
          type: "RESEARCH_PAPER",
          coverImageAssetId: sharedAsset.id,
          coverImageUrl: sharedAsset.secureUrl,
          year: 2026,
          authors: { create: [{ authorId: testAuthor.id, order: 0 }] }
        }
      });
      createdPubIds.push(p2.id);

      await prisma.mediaAsset.update({
        where: { id: sharedAsset.id },
        data: { status: MediaAssetStatus.ATTACHED }
      });

      const reqClear1 = makeJsonRequest(
        `http://localhost:3000/api/publications/${p1.id}`,
        "PUT",
        { coverImageAssetId: null },
        superAdminToken
      );
      const resClear1 = await updatePublicationRoute(reqClear1, { params: Promise.resolve({ slug: p1.id }) });
      assert.strictEqual(resClear1.status, 200);

      const assetAfterP1Clear = await prisma.mediaAsset.findUnique({ where: { id: sharedAsset.id } });
      assert.strictEqual(
        assetAfterP1Clear?.status,
        MediaAssetStatus.ATTACHED,
        "Shared asset must remain ATTACHED while still referenced by Pub 2"
      );

      const reqClear2 = makeJsonRequest(
        `http://localhost:3000/api/publications/${p2.id}`,
        "PUT",
        { coverImageAssetId: null },
        superAdminToken
      );
      const resClear2 = await updatePublicationRoute(reqClear2, { params: Promise.resolve({ slug: p2.id }) });
      assert.strictEqual(resClear2.status, 200);

      const assetAfterP2Clear = await prisma.mediaAsset.findUnique({ where: { id: sharedAsset.id } });
      assert.strictEqual(
        assetAfterP2Clear?.status,
        MediaAssetStatus.UPLOADED,
        "Shared asset transitions to UPLOADED only after all references are cleared"
      );

      await prisma.mediaAsset.delete({ where: { id: sharedAsset.id } });
      recordPass("12. Shared asset references keep status ATTACHED until last reference is cleared");
    } catch (e: any) {
      recordFail("12. Shared asset references", e);
    }

    try {
      const legacyPayload = {
        title: `Legacy Compatible Publication ${runId}`,
        slug: `legacy-pub-${runId}`,
        abstract: "This is an abstract for legacy publication with raw URLs and null asset IDs.",
        type: "REPORT",
        authorIds: [testAuthor.id],
        coverImageUrl: "https://example.com/legacy-cover.jpg",
        pdfUrl: "https://example.com/legacy-doc.pdf",
        pdfFileName: "legacy-doc.pdf",
        pdfFileSize: 54321,
        pdfMimeType: "application/pdf"
      };
      const req = makeJsonRequest("http://localhost:3000/api/publications", "POST", legacyPayload, superAdminToken);
      const res = await createPublicationRoute(req);
      const data = await res.json();

      assert.strictEqual(res.status, 201);
      assert.strictEqual(data.coverImageAssetId, null);
      assert.strictEqual(data.coverImageUrl, legacyPayload.coverImageUrl);
      assert.strictEqual(data.pdfAssetId, null);
      assert.strictEqual(data.pdfUrl, legacyPayload.pdfUrl);
      assert.strictEqual(data.pdfFileName, legacyPayload.pdfFileName);
      assert.strictEqual(data.pdfFileSize, legacyPayload.pdfFileSize);
      assert.strictEqual(data.pdfMimeType, legacyPayload.pdfMimeType);

      createdPubIds.push(data.id);
      recordPass("13. Legacy publication with URL but no asset ID succeeds and preserves URLs/metadata");
    } catch (e: any) {
      recordFail("13. Legacy publication compatibility", e);
    }

    try {
      const unattachedAsset = await prisma.mediaAsset.create({
        data: {
          publicId: `aipp/test/phase7-3/rollback-${runId}`,
          mediaType: MediaAssetType.IMAGE,
          provider: MediaProvider.CLOUDINARY,
          secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/v1/aipp/test/phase7-3/rollback-${runId}.jpg`,
          originalFilename: `rollback-${runId}.jpg`,
          format: "jpg",
          mimeType: "image/jpeg",
          bytes: 10000,
          folder: "aipp/test/phase7-3",
          status: MediaAssetStatus.UPLOADED,
          uploadedById: superAdmin.id
        }
      });

      const initialCount = await prisma.publication.count();

      const payload = {
        title: `Rollback Test Pub ${runId}`,
        abstract: "Abstract for transaction rollback test scenario.",
        type: "REPORT",
        authorIds: ["cuid_non_existent_author_999"],
        coverImageAssetId: unattachedAsset.id
      };
      const req = makeJsonRequest("http://localhost:3000/api/publications", "POST", payload, superAdminToken);
      const res = await createPublicationRoute(req);
      assert.strictEqual(res.status, 400);

      const postCount = await prisma.publication.count();
      assert.strictEqual(postCount, initialCount, "Publication count must remain unchanged after rollback");

      const assetAfterRollback = await prisma.mediaAsset.findUnique({ where: { id: unattachedAsset.id } });
      assert.strictEqual(
        assetAfterRollback?.status,
        MediaAssetStatus.UPLOADED,
        "Asset status must remain UPLOADED after transaction rollback"
      );

      await prisma.mediaAsset.delete({ where: { id: unattachedAsset.id } });
      recordPass("14. Transaction failure and rollback maintains consistent database state");
    } catch (e: any) {
      recordFail("14. Transaction failure and rollback", e);
    }
  } finally {
    for (const id of createdPubIds) {
      await prisma.publicationAuthor.deleteMany({ where: { publicationId: id } }).catch(() => {});
      await prisma.publication.delete({ where: { id } }).catch(() => {});
    }

    await prisma.mediaAsset.deleteMany({
      where: {
        id: {
          in: [testCoverAsset1.id, testCoverAsset2.id, testPdfAsset1.id, testPdfAsset2.id]
        }
      }
    }).catch(() => {});
  }

  console.log(`\nTEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((e) => {
  console.error("FATAL ERROR IN TEST SUITE:", e);
  process.exit(1);
});
