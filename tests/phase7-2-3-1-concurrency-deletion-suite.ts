import assert from "assert";
import type { AdminRole as AdminRoleType } from "@prisma/client";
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

async function runSuite() {
  const { AdminRole, AdminStatus, MediaAssetType, MediaProvider, MediaAssetStatus } = await import("@prisma/client");
  const { prisma } = await import("@/lib/prisma");
  const { PUT: updatePublicationRoute, DELETE: deletePublicationRoute } = await import("@/app/api/publications/[slug]/route");
  const { createAdminSession } = await import("@/lib/auth/session");

  console.log("=== PHASE 7.2.3.1 CONCURRENCY & DELETION VERIFICATION SUITE ===");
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

  const { rawToken: adminToken } = await createAdminSession(superAdmin.id);

  let testAuthor = await prisma.author.findFirst();
  if (!testAuthor) {
    testAuthor = await prisma.author.create({
      data: {
        name: "Dr. Concurrency Tester",
        slug: `dr-concurrency-${Date.now()}`,
        biography: "Bio for concurrency testing"
      }
    });
  }

  const runId = Date.now().toString().slice(-6);

  try {
    try {
      const sharedCover = await prisma.mediaAsset.create({
        data: {
          publicId: `aipp/test/phase7-3-1/shared-cover-${runId}`,
          mediaType: MediaAssetType.IMAGE,
          provider: MediaProvider.CLOUDINARY,
          secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/v1/aipp/test/phase7-3-1/shared-cover-${runId}.jpg`,
          originalFilename: `shared-cover-${runId}.jpg`,
          format: "jpg",
          mimeType: "image/jpeg",
          bytes: 18000,
          folder: "aipp/test/phase7-3-1",
          status: MediaAssetStatus.ATTACHED,
          uploadedById: superAdmin.id
        }
      });

      const pub1 = await prisma.publication.create({
        data: {
          title: `Concurrent Clear Pub 1 ${runId}`,
          slug: `conc-clear-1-${runId}`,
          abstract: "Abstract for concurrent clear test pub 1.",
          type: "RESEARCH_PAPER",
          coverImageAssetId: sharedCover.id,
          coverImageUrl: sharedCover.secureUrl,
          year: 2026,
          authors: { create: [{ authorId: testAuthor.id, order: 0 }] }
        }
      });

      const pub2 = await prisma.publication.create({
        data: {
          title: `Concurrent Clear Pub 2 ${runId}`,
          slug: `conc-clear-2-${runId}`,
          abstract: "Abstract for concurrent clear test pub 2.",
          type: "RESEARCH_PAPER",
          coverImageAssetId: sharedCover.id,
          coverImageUrl: sharedCover.secureUrl,
          year: 2026,
          authors: { create: [{ authorId: testAuthor.id, order: 0 }] }
        }
      });

      const req1 = makeJsonRequest(
        `http://localhost:3000/api/publications/${pub1.id}`,
        "PUT",
        { coverImageAssetId: null },
        adminToken
      );
      const req2 = makeJsonRequest(
        `http://localhost:3000/api/publications/${pub2.id}`,
        "PUT",
        { coverImageAssetId: null },
        adminToken
      );

      const [res1, res2] = await Promise.all([
        updatePublicationRoute(req1, { params: Promise.resolve({ slug: pub1.id }) }),
        updatePublicationRoute(req2, { params: Promise.resolve({ slug: pub2.id }) })
      ]);

      assert.strictEqual(res1.status, 200);
      assert.strictEqual(res2.status, 200);

      const remainingRefs = await prisma.publication.count({
        where: {
          OR: [
            { coverImageAssetId: sharedCover.id },
            { pdfAssetId: sharedCover.id }
          ]
        }
      });
      assert.strictEqual(remainingRefs, 0, "All references must be removed");

      const assetAfter = await prisma.mediaAsset.findUnique({ where: { id: sharedCover.id } });
      assert.strictEqual(
        assetAfter?.status,
        MediaAssetStatus.UPLOADED,
        "Asset status must be UPLOADED when all concurrent references are cleared"
      );

      await prisma.publicationAuthor.deleteMany({ where: { publicationId: { in: [pub1.id, pub2.id] } } });
      await prisma.publication.deleteMany({ where: { id: { in: [pub1.id, pub2.id] } } });
      await prisma.mediaAsset.delete({ where: { id: sharedCover.id } });

      recordPass("1. Concurrent removal of shared references results in correct UPLOADED status");
    } catch (e: any) {
      recordFail("1. Concurrent removal of shared references", e);
    }

    try {
      const coverOnlyAsset = await prisma.mediaAsset.create({
        data: {
          publicId: `aipp/test/phase7-3-1/del-cover-only-${runId}`,
          mediaType: MediaAssetType.IMAGE,
          provider: MediaProvider.CLOUDINARY,
          secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/v1/aipp/test/phase7-3-1/del-cover-only-${runId}.jpg`,
          originalFilename: `del-cover-only-${runId}.jpg`,
          format: "jpg",
          mimeType: "image/jpeg",
          bytes: 12000,
          folder: "aipp/test/phase7-3-1",
          status: MediaAssetStatus.ATTACHED,
          uploadedById: superAdmin.id
        }
      });

      const pub = await prisma.publication.create({
        data: {
          title: `Delete Cover Only Pub ${runId}`,
          slug: `del-cover-only-${runId}`,
          abstract: "Abstract for delete cover only test.",
          type: "REPORT",
          coverImageAssetId: coverOnlyAsset.id,
          coverImageUrl: coverOnlyAsset.secureUrl,
          year: 2026,
          authors: { create: [{ authorId: testAuthor.id, order: 0 }] }
        }
      });

      const delReq = makeJsonRequest(`http://localhost:3000/api/publications/${pub.id}`, "DELETE", undefined, adminToken);
      const delRes = await deletePublicationRoute(delReq, { params: Promise.resolve({ slug: pub.id }) });
      assert.strictEqual(delRes.status, 200);

      const pubInDb = await prisma.publication.findUnique({ where: { id: pub.id } });
      assert.strictEqual(pubInDb, null, "Publication must be deleted");

      const assetInDb = await prisma.mediaAsset.findUnique({ where: { id: coverOnlyAsset.id } });
      assert.strictEqual(assetInDb?.status, MediaAssetStatus.UPLOADED, "Unshared cover asset must transition to UPLOADED");

      await prisma.mediaAsset.delete({ where: { id: coverOnlyAsset.id } });
      recordPass("2. Deletion of publication with cover image only transitions asset to UPLOADED");
    } catch (e: any) {
      recordFail("2. Deletion of publication with cover image only", e);
    }

    try {
      const pdfOnlyAsset = await prisma.mediaAsset.create({
        data: {
          publicId: `aipp/test/phase7-3-1/del-pdf-only-${runId}`,
          mediaType: MediaAssetType.DOCUMENT,
          provider: MediaProvider.CLOUDINARY,
          secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/v1/aipp/test/phase7-3-1/del-pdf-only-${runId}.pdf`,
          originalFilename: `del-pdf-only-${runId}.pdf`,
          format: "pdf",
          mimeType: "application/pdf",
          bytes: 45000,
          pages: 5,
          folder: "aipp/test/phase7-3-1",
          status: MediaAssetStatus.ATTACHED,
          uploadedById: superAdmin.id
        }
      });

      const pub = await prisma.publication.create({
        data: {
          title: `Delete PDF Only Pub ${runId}`,
          slug: `del-pdf-only-${runId}`,
          abstract: "Abstract for delete PDF only test.",
          type: "POLICY_BRIEF",
          pdfAssetId: pdfOnlyAsset.id,
          pdfUrl: pdfOnlyAsset.secureUrl,
          pdfFileName: pdfOnlyAsset.originalFilename,
          pdfFileSize: pdfOnlyAsset.bytes,
          pdfMimeType: pdfOnlyAsset.mimeType,
          year: 2026,
          authors: { create: [{ authorId: testAuthor.id, order: 0 }] }
        }
      });

      const delReq = makeJsonRequest(`http://localhost:3000/api/publications/${pub.id}`, "DELETE", undefined, adminToken);
      const delRes = await deletePublicationRoute(delReq, { params: Promise.resolve({ slug: pub.id }) });
      assert.strictEqual(delRes.status, 200);

      const pubInDb = await prisma.publication.findUnique({ where: { id: pub.id } });
      assert.strictEqual(pubInDb, null, "Publication must be deleted");

      const assetInDb = await prisma.mediaAsset.findUnique({ where: { id: pdfOnlyAsset.id } });
      assert.strictEqual(assetInDb?.status, MediaAssetStatus.UPLOADED, "Unshared PDF asset must transition to UPLOADED");

      await prisma.mediaAsset.delete({ where: { id: pdfOnlyAsset.id } });
      recordPass("3. Deletion of publication with PDF only transitions asset to UPLOADED");
    } catch (e: any) {
      recordFail("3. Deletion of publication with PDF only", e);
    }

    try {
      const coverAsset = await prisma.mediaAsset.create({
        data: {
          publicId: `aipp/test/phase7-3-1/del-both-cover-${runId}`,
          mediaType: MediaAssetType.IMAGE,
          provider: MediaProvider.CLOUDINARY,
          secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/v1/aipp/test/phase7-3-1/del-both-cover-${runId}.jpg`,
          originalFilename: `del-both-cover-${runId}.jpg`,
          format: "jpg",
          mimeType: "image/jpeg",
          bytes: 14000,
          folder: "aipp/test/phase7-3-1",
          status: MediaAssetStatus.ATTACHED,
          uploadedById: superAdmin.id
        }
      });

      const pdfAsset = await prisma.mediaAsset.create({
        data: {
          publicId: `aipp/test/phase7-3-1/del-both-pdf-${runId}`,
          mediaType: MediaAssetType.DOCUMENT,
          provider: MediaProvider.CLOUDINARY,
          secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/v1/aipp/test/phase7-3-1/del-both-pdf-${runId}.pdf`,
          originalFilename: `del-both-pdf-${runId}.pdf`,
          format: "pdf",
          mimeType: "application/pdf",
          bytes: 60000,
          pages: 8,
          folder: "aipp/test/phase7-3-1",
          status: MediaAssetStatus.ATTACHED,
          uploadedById: superAdmin.id
        }
      });

      const pub = await prisma.publication.create({
        data: {
          title: `Delete Both Media Pub ${runId}`,
          slug: `del-both-media-${runId}`,
          abstract: "Abstract for delete both media test.",
          type: "RESEARCH_PAPER",
          coverImageAssetId: coverAsset.id,
          coverImageUrl: coverAsset.secureUrl,
          pdfAssetId: pdfAsset.id,
          pdfUrl: pdfAsset.secureUrl,
          pdfFileName: pdfAsset.originalFilename,
          year: 2026,
          authors: { create: [{ authorId: testAuthor.id, order: 0 }] }
        }
      });

      const delReq = makeJsonRequest(`http://localhost:3000/api/publications/${pub.id}`, "DELETE", undefined, adminToken);
      const delRes = await deletePublicationRoute(delReq, { params: Promise.resolve({ slug: pub.id }) });
      assert.strictEqual(delRes.status, 200);

      const pubInDb = await prisma.publication.findUnique({ where: { id: pub.id } });
      assert.strictEqual(pubInDb, null);

      const coverAfter = await prisma.mediaAsset.findUnique({ where: { id: coverAsset.id } });
      const pdfAfter = await prisma.mediaAsset.findUnique({ where: { id: pdfAsset.id } });
      assert.strictEqual(coverAfter?.status, MediaAssetStatus.UPLOADED);
      assert.strictEqual(pdfAfter?.status, MediaAssetStatus.UPLOADED);

      await prisma.mediaAsset.deleteMany({ where: { id: { in: [coverAsset.id, pdfAsset.id] } } });
      recordPass("4. Deletion of publication with both image and PDF transitions both to UPLOADED");
    } catch (e: any) {
      recordFail("4. Deletion of publication with both image and PDF", e);
    }

    try {
      const sharedCover = await prisma.mediaAsset.create({
        data: {
          publicId: `aipp/test/phase7-3-1/del-shared-cover-${runId}`,
          mediaType: MediaAssetType.IMAGE,
          provider: MediaProvider.CLOUDINARY,
          secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/v1/aipp/test/phase7-3-1/del-shared-cover-${runId}.jpg`,
          originalFilename: `del-shared-cover-${runId}.jpg`,
          format: "jpg",
          mimeType: "image/jpeg",
          bytes: 15000,
          folder: "aipp/test/phase7-3-1",
          status: MediaAssetStatus.ATTACHED,
          uploadedById: superAdmin.id
        }
      });

      const p1 = await prisma.publication.create({
        data: {
          title: `Shared Cover Delete P1 ${runId}`,
          slug: `shared-cover-del-1-${runId}`,
          abstract: "Abstract shared cover del 1.",
          type: "RESEARCH_PAPER",
          coverImageAssetId: sharedCover.id,
          coverImageUrl: sharedCover.secureUrl,
          year: 2026,
          authors: { create: [{ authorId: testAuthor.id, order: 0 }] }
        }
      });

      const p2 = await prisma.publication.create({
        data: {
          title: `Shared Cover Delete P2 ${runId}`,
          slug: `shared-cover-del-2-${runId}`,
          abstract: "Abstract shared cover del 2.",
          type: "RESEARCH_PAPER",
          coverImageAssetId: sharedCover.id,
          coverImageUrl: sharedCover.secureUrl,
          year: 2026,
          authors: { create: [{ authorId: testAuthor.id, order: 0 }] }
        }
      });

      const delReq1 = makeJsonRequest(`http://localhost:3000/api/publications/${p1.id}`, "DELETE", undefined, adminToken);
      const delRes1 = await deletePublicationRoute(delReq1, { params: Promise.resolve({ slug: p1.id }) });
      assert.strictEqual(delRes1.status, 200);

      const coverAfterP1 = await prisma.mediaAsset.findUnique({ where: { id: sharedCover.id } });
      assert.strictEqual(
        coverAfterP1?.status,
        MediaAssetStatus.ATTACHED,
        "Shared cover must remain ATTACHED while P2 still references it"
      );

      const delReq2 = makeJsonRequest(`http://localhost:3000/api/publications/${p2.id}`, "DELETE", undefined, adminToken);
      const delRes2 = await deletePublicationRoute(delReq2, { params: Promise.resolve({ slug: p2.id }) });
      assert.strictEqual(delRes2.status, 200);

      const coverAfterP2 = await prisma.mediaAsset.findUnique({ where: { id: sharedCover.id } });
      assert.strictEqual(
        coverAfterP2?.status,
        MediaAssetStatus.UPLOADED,
        "Shared cover must transition to UPLOADED once P2 is also deleted"
      );

      await prisma.mediaAsset.delete({ where: { id: sharedCover.id } });
      recordPass("5. Deletion of publication with shared cover keeps asset ATTACHED until last reference is deleted");
    } catch (e: any) {
      recordFail("5. Deletion of publication with shared cover", e);
    }

    try {
      const sharedPdf = await prisma.mediaAsset.create({
        data: {
          publicId: `aipp/test/phase7-3-1/del-shared-pdf-${runId}`,
          mediaType: MediaAssetType.DOCUMENT,
          provider: MediaProvider.CLOUDINARY,
          secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/v1/aipp/test/phase7-3-1/del-shared-pdf-${runId}.pdf`,
          originalFilename: `del-shared-pdf-${runId}.pdf`,
          format: "pdf",
          mimeType: "application/pdf",
          bytes: 75000,
          pages: 10,
          folder: "aipp/test/phase7-3-1",
          status: MediaAssetStatus.ATTACHED,
          uploadedById: superAdmin.id
        }
      });

      const p1 = await prisma.publication.create({
        data: {
          title: `Shared PDF Delete P1 ${runId}`,
          slug: `shared-pdf-del-1-${runId}`,
          abstract: "Abstract shared PDF del 1.",
          type: "REPORT",
          pdfAssetId: sharedPdf.id,
          pdfUrl: sharedPdf.secureUrl,
          year: 2026,
          authors: { create: [{ authorId: testAuthor.id, order: 0 }] }
        }
      });

      const p2 = await prisma.publication.create({
        data: {
          title: `Shared PDF Delete P2 ${runId}`,
          slug: `shared-pdf-del-2-${runId}`,
          abstract: "Abstract shared PDF del 2.",
          type: "REPORT",
          pdfAssetId: sharedPdf.id,
          pdfUrl: sharedPdf.secureUrl,
          year: 2026,
          authors: { create: [{ authorId: testAuthor.id, order: 0 }] }
        }
      });

      const delReq1 = makeJsonRequest(`http://localhost:3000/api/publications/${p1.id}`, "DELETE", undefined, adminToken);
      const delRes1 = await deletePublicationRoute(delReq1, { params: Promise.resolve({ slug: p1.id }) });
      assert.strictEqual(delRes1.status, 200);

      const pdfAfterP1 = await prisma.mediaAsset.findUnique({ where: { id: sharedPdf.id } });
      assert.strictEqual(
        pdfAfterP1?.status,
        MediaAssetStatus.ATTACHED,
        "Shared PDF must remain ATTACHED while P2 still references it"
      );

      const delReq2 = makeJsonRequest(`http://localhost:3000/api/publications/${p2.id}`, "DELETE", undefined, adminToken);
      const delRes2 = await deletePublicationRoute(delReq2, { params: Promise.resolve({ slug: p2.id }) });
      assert.strictEqual(delRes2.status, 200);

      const pdfAfterP2 = await prisma.mediaAsset.findUnique({ where: { id: sharedPdf.id } });
      assert.strictEqual(
        pdfAfterP2?.status,
        MediaAssetStatus.UPLOADED,
        "Shared PDF must transition to UPLOADED once P2 is also deleted"
      );

      await prisma.mediaAsset.delete({ where: { id: sharedPdf.id } });
      recordPass("6. Deletion of publication with shared PDF keeps asset ATTACHED until last reference is deleted");
    } catch (e: any) {
      recordFail("6. Deletion of publication with shared PDF", e);
    }

    try {
      const rollbackAsset = await prisma.mediaAsset.create({
        data: {
          publicId: `aipp/test/phase7-3-1/del-rollback-${runId}`,
          mediaType: MediaAssetType.IMAGE,
          provider: MediaProvider.CLOUDINARY,
          secureUrl: `https://res.cloudinary.com/m6hmnmpc/image/upload/v1/aipp/test/phase7-3-1/del-rollback-${runId}.jpg`,
          originalFilename: `del-rollback-${runId}.jpg`,
          format: "jpg",
          mimeType: "image/jpeg",
          bytes: 11000,
          folder: "aipp/test/phase7-3-1",
          status: MediaAssetStatus.ATTACHED,
          uploadedById: superAdmin.id
        }
      });

      const pub = await prisma.publication.create({
        data: {
          title: `Delete Rollback Pub ${runId}`,
          slug: `del-rollback-${runId}`,
          abstract: "Abstract for delete rollback test.",
          type: "REPORT",
          coverImageAssetId: rollbackAsset.id,
          coverImageUrl: rollbackAsset.secureUrl,
          year: 2026,
          authors: { create: [{ authorId: testAuthor.id, order: 0 }] }
        }
      });

      const origTx = prisma.$transaction;
      (prisma as any).$transaction = async () => {
        throw new Error("Simulated database connection failure during delete transaction");
      };

      try {
        const delReq = makeJsonRequest(`http://localhost:3000/api/publications/${pub.id}`, "DELETE", undefined, adminToken);
        const delRes = await deletePublicationRoute(delReq, { params: Promise.resolve({ slug: pub.id }) });
        assert.strictEqual(delRes.status, 500);
      } finally {
        prisma.$transaction = origTx;
      }

      const pubAfter = await prisma.publication.findUnique({ where: { id: pub.id } });
      assert.ok(pubAfter, "Publication must still exist after rollback");

      const assetAfter = await prisma.mediaAsset.findUnique({ where: { id: rollbackAsset.id } });
      assert.strictEqual(
        assetAfter?.status,
        MediaAssetStatus.ATTACHED,
        "Asset status must remain ATTACHED when delete transaction fails"
      );

      await prisma.publicationAuthor.deleteMany({ where: { publicationId: pub.id } });
      await prisma.publication.delete({ where: { id: pub.id } });
      await prisma.mediaAsset.delete({ where: { id: rollbackAsset.id } });

      recordPass("7. Transaction failure during deletion rolls back publication and leaves asset ATTACHED");
    } catch (e: any) {
      recordFail("7. Transaction failure during deletion", e);
    }
  } finally {
    console.log(`\nTEST RESULTS: ${passed} passed, ${failed} failed`);
  }

  if (failed > 0) {
    process.exit(1);
  }
}

runSuite().catch((e) => {
  console.error("FATAL ERROR IN SUITE:", e);
  process.exit(1);
});
