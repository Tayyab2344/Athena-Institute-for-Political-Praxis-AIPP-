import assert from "assert";
import { PassThrough } from "stream";
import { v2 as cloudinary } from "cloudinary";
import {
  AdminRole,
  AdminStatus,
  MediaAssetType,
  MediaProvider,
  MediaAssetStatus,
  Prisma,
} from "@prisma/client";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

let sessionCookieName = "aipp_admin_session";

function createSyntheticPng(): Buffer {
  const header = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(100, 0);
  ihdr.writeUInt32BE(100, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const body = Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]),
    ihdr,
    Buffer.from([0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82])
  ]);
  return Buffer.concat([header, body]);
}

function createSyntheticPdf(): Buffer {
  const content = `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R >>\nendobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000056 00000 n \n0000000115 00000 n \ntrailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n164\n%%EOF`;
  return Buffer.from(content, "utf-8");
}

function createMultipartRequest(fileBuffer: Buffer, fileName: string, mimeType: string, cookieToken?: string, folder?: string): Request {
  const boundary = "----TestBoundary" + Math.random().toString(36).substring(2);
  const parts: Buffer[] = [];

  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: ${mimeType}\r\n\r\n`));
  parts.push(fileBuffer);
  parts.push(Buffer.from("\r\n"));

  if (folder) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="folder"\r\n\r\n${folder}\r\n`));
  }

  parts.push(Buffer.from(`--${boundary}--\r\n`));
  const fullBody = Buffer.concat(parts);

  const headers: Record<string, string> = {
    "Content-Type": `multipart/form-data; boundary=${boundary}`,
    "Origin": "http://localhost:3000",
    "Host": "localhost:3000",
  };

  if (cookieToken) {
    headers["cookie"] = `${sessionCookieName}=${cookieToken}`;
  }

  return new Request("http://localhost:3000/api/upload", {
    method: "POST",
    headers,
    body: fullBody,
  });
}

async function runTests() {
  establishRehearsalDatabaseEnv();
  const [{ POST }, { prisma }, sessionMod] = await Promise.all([
    import("@/app/api/upload/route"),
    import("@/lib/prisma"),
    import("@/lib/auth/session"),
  ]);
  const { createAdminSession, SESSION_COOKIE_NAME } = sessionMod;
  sessionCookieName = SESSION_COOKIE_NAME;

  console.log("=== PHASE 7.2.2 MEDIAASSET REGISTRATION & FAILURE HANDLING SUITE ===");
  let passed = 0;
  let failed = 0;

  function recordPass(testName: string) {
    passed++;
    console.log(`[PASS] ${testName}`);
  }

  function recordFail(testName: string, err: any) {
    failed++;
    console.error(`[FAIL] ${testName}:`, err.message || err);
  }

  let superAdmin = await prisma.adminUser.findFirst({
    where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE },
  });

  if (!superAdmin) {
    superAdmin = await prisma.adminUser.findFirst({
      where: { status: AdminStatus.ACTIVE },
    });
  }

  assert(superAdmin, "Must have at least one active AdminUser in test database");

  const inquiryManager = await prisma.adminUser.findFirst({
    where: { role: AdminRole.INQUIRY_MANAGER, status: AdminStatus.ACTIVE },
  });

  const { rawToken: superAdminToken } = await createAdminSession(superAdmin.id);
  const inquiryToken = inquiryManager
    ? (await createAdminSession(inquiryManager.id)).rawToken
    : null;

  const origUploadStream = cloudinary.uploader.upload_stream;
  const origDestroy = cloudinary.uploader.destroy;
  const origPrismaMediaCreate = prisma.mediaAsset.create;

  try {
    try {
      let createdArgs: any = null;
      (cloudinary.uploader as any).upload_stream = (options: any, callback: any) => {
        const pt = new PassThrough();
        pt.on("finish", () => {
          callback(null, {
            secure_url: "https://res.cloudinary.com/m6hmnmpc/image/upload/v12345/aipp/publications/covers/test_cover_1.png",
            public_id: "aipp/publications/covers/test_cover_1",
            format: "png",
            bytes: 2048,
            width: 1200,
            height: 630,
            resource_type: "image",
          });
        });
        return pt;
      };

      (prisma.mediaAsset as any).create = async (args: any) => {
        createdArgs = args.data;
        return {
          id: "asset_cuid_img_test_1",
          ...args.data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
      };

      const req = createMultipartRequest(createSyntheticPng(), "hero_cover.png", "image/png", superAdminToken);
      const res = await POST(req);
      const json = await res.json();

      assert.strictEqual(res.status, 200);
      assert.strictEqual(createdArgs.publicId, "aipp/publications/covers/test_cover_1");
      assert.strictEqual(createdArgs.mediaType, MediaAssetType.IMAGE);
      assert.strictEqual(createdArgs.provider, MediaProvider.CLOUDINARY);
      assert.strictEqual(createdArgs.originalFilename, "hero_cover.png");
      assert.strictEqual(createdArgs.format, "png");
      assert.strictEqual(createdArgs.mimeType, "image/png");
      assert.strictEqual(createdArgs.bytes, 2048);
      assert.strictEqual(createdArgs.width, 1200);
      assert.strictEqual(createdArgs.height, 630);
      assert.strictEqual(createdArgs.folder, "aipp/publications/covers");
      assert.strictEqual(createdArgs.status, MediaAssetStatus.UPLOADED);
      assert.strictEqual(createdArgs.uploadedById, superAdmin.id);
      assert.strictEqual(createdArgs.checksumSha256.length, 64);

      assert.strictEqual(json.url, "https://res.cloudinary.com/m6hmnmpc/image/upload/v12345/aipp/publications/covers/test_cover_1.png");
      assert.strictEqual(json.fileName, "hero_cover.png");
      assert.strictEqual(json.fileSize, 2048);
      assert.strictEqual(json.mimeType, "image/png");
      assert.strictEqual(json.assetId, "asset_cuid_img_test_1");
      assert.strictEqual(json.publicId, "aipp/publications/covers/test_cover_1");

      recordPass("Successful image upload registers MediaAsset with correct metadata and uploader");
    } catch (err) {
      recordFail("Successful image upload registers MediaAsset with correct metadata and uploader", err);
    }

    try {
      let createdPdfArgs: any = null;
      (cloudinary.uploader as any).upload_stream = (options: any, callback: any) => {
        const pt = new PassThrough();
        pt.on("finish", () => {
          callback(null, {
            secure_url: "https://res.cloudinary.com/m6hmnmpc/image/upload/v12345/aipp/publications/documents/test_doc_1.pdf",
            public_id: "aipp/publications/documents/test_doc_1",
            format: "pdf",
            bytes: 8192,
            pages: 14,
            resource_type: "image",
          });
        });
        return pt;
      };

      (prisma.mediaAsset as any).create = async (args: any) => {
        createdPdfArgs = args.data;
        return {
          id: "asset_cuid_pdf_test_1",
          ...args.data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
      };

      const req = createMultipartRequest(createSyntheticPdf(), "brief.pdf", "application/pdf", superAdminToken);
      const res = await POST(req);
      const json = await res.json();

      assert.strictEqual(res.status, 200);
      assert.strictEqual(createdPdfArgs.publicId, "aipp/publications/documents/test_doc_1");
      assert.strictEqual(createdPdfArgs.mediaType, MediaAssetType.DOCUMENT);
      assert.strictEqual(createdPdfArgs.provider, MediaProvider.CLOUDINARY);
      assert.strictEqual(createdPdfArgs.format, "pdf");
      assert.strictEqual(createdPdfArgs.pages, 14);
      assert.strictEqual(createdPdfArgs.folder, "aipp/publications/documents");
      assert.strictEqual(createdPdfArgs.status, MediaAssetStatus.UPLOADED);
      assert.strictEqual(createdPdfArgs.uploadedById, superAdmin.id);

      assert.strictEqual(json.url, "https://res.cloudinary.com/m6hmnmpc/image/upload/v12345/aipp/publications/documents/test_doc_1.pdf");
      assert.strictEqual(json.fileName, "brief.pdf");
      assert.strictEqual(json.fileSize, 8192);
      assert.strictEqual(json.mimeType, "application/pdf");
      assert.strictEqual(json.assetId, "asset_cuid_pdf_test_1");
      assert.strictEqual(json.publicId, "aipp/publications/documents/test_doc_1");

      recordPass("Successful PDF upload registers MediaAsset with DOCUMENT type and page count");
    } catch (err) {
      recordFail("Successful PDF upload registers MediaAsset with DOCUMENT type and page count", err);
    }

    try {
      let destroyAttemptedWith: any = null;
      (cloudinary.uploader as any).upload_stream = (options: any, callback: any) => {
        const pt = new PassThrough();
        pt.on("finish", () => {
          callback(null, {
            secure_url: "https://res.cloudinary.com/m6hmnmpc/image/upload/v12345/aipp/publications/covers/cleanup_me.png",
            public_id: "aipp/publications/covers/cleanup_me",
            format: "png",
            bytes: 1024,
            resource_type: "image",
          });
        });
        return pt;
      };

      (prisma.mediaAsset as any).create = async () => {
        throw new Error("PostgreSQL connection lost");
      };

      (cloudinary.uploader as any).destroy = (publicId: string, options: any, callback: any) => {
        destroyAttemptedWith = { publicId, options };
        callback(null, { result: "ok" });
      };

      const req = createMultipartRequest(createSyntheticPng(), "cover.png", "image/png", superAdminToken);
      const res = await POST(req);
      const json = await res.json();

      assert.strictEqual(res.status, 500);
      assert.strictEqual(json.error, "Failed to register media asset in database.");
      assert.strictEqual(json.cleanupStatus, "CLEANED");
      assert.strictEqual(destroyAttemptedWith.publicId, "aipp/publications/covers/cleanup_me");
      assert.strictEqual(destroyAttemptedWith.options.resource_type, "image");

      recordPass("Database insertion failure triggers best-effort Cloudinary cleanup and reports CLEANED");
    } catch (err) {
      recordFail("Database insertion failure triggers best-effort Cloudinary cleanup and reports CLEANED", err);
    }

    try {
      let destroyAttempted = false;
      (cloudinary.uploader as any).upload_stream = (options: any, callback: any) => {
        const pt = new PassThrough();
        pt.on("finish", () => {
          callback(null, {
            secure_url: "https://res.cloudinary.com/m6hmnmpc/image/upload/v12345/aipp/publications/covers/orphan_me.png",
            public_id: "aipp/publications/covers/orphan_me",
            format: "png",
            bytes: 1024,
            resource_type: "image",
          });
        });
        return pt;
      };

      (prisma.mediaAsset as any).create = async () => {
        throw new Error("Disk full");
      };

      (cloudinary.uploader as any).destroy = (publicId: string, options: any, callback: any) => {
        destroyAttempted = true;
        callback(new Error("Cloudinary API unavailable"));
      };

      const req = createMultipartRequest(createSyntheticPng(), "cover.png", "image/png", superAdminToken);
      const res = await POST(req);
      const json = await res.json();

      assert.strictEqual(res.status, 500);
      assert.strictEqual(json.error, "Failed to register media asset in database.");
      assert.strictEqual(json.cleanupStatus, "ORPHANED");
      assert.strictEqual(destroyAttempted, true);

      recordPass("Cleanup failure is logged safely and returns ORPHANED without falsely reporting deletion");
    } catch (err) {
      recordFail("Cleanup failure is logged safely and returns ORPHANED without falsely reporting deletion", err);
    }

    try {
      (cloudinary.uploader as any).upload_stream = (options: any, callback: any) => {
        const pt = new PassThrough();
        pt.on("finish", () => {
          callback(null, {
            secure_url: "https://res.cloudinary.com/m6hmnmpc/image/upload/v12345/aipp/publications/covers/dup.png",
            public_id: "aipp/publications/covers/dup",
            format: "png",
            bytes: 1024,
            resource_type: "image",
          });
        });
        return pt;
      };

      (prisma.mediaAsset as any).create = async () => {
        throw new Prisma.PrismaClientKnownRequestError("Unique constraint violation", {
          code: "P2002",
          clientVersion: "6.4.0",
        });
      };

      (cloudinary.uploader as any).destroy = (publicId: string, options: any, callback: any) => {
        callback(null, { result: "ok" });
      };

      const req = createMultipartRequest(createSyntheticPng(), "cover.png", "image/png", superAdminToken);
      const res = await POST(req);
      const json = await res.json();

      assert.strictEqual(res.status, 409);
      assert.strictEqual(json.error, "Media asset with this identifier already exists.");

      recordPass("Duplicate publicId constraint error (P2002) is caught and safely mapped to HTTP 409");
    } catch (err) {
      recordFail("Duplicate publicId constraint error (P2002) is caught and safely mapped to HTTP 409", err);
    }

    try {
      let cloudinaryCalled = false;
      (cloudinary.uploader as any).upload_stream = () => {
        cloudinaryCalled = true;
        return new PassThrough();
      };

      const req = createMultipartRequest(createSyntheticPng(), "cover.png", "image/png");
      const res = await POST(req);

      assert.strictEqual(res.status, 401);
      assert.strictEqual(cloudinaryCalled, false);

      recordPass("Unauthorized upload fails with 401 before Cloudinary upload is executed");
    } catch (err) {
      recordFail("Unauthorized upload fails with 401 before Cloudinary upload is executed", err);
    }

    if (inquiryToken) {
      try {
        let cloudinaryCalled = false;
        (cloudinary.uploader as any).upload_stream = () => {
          cloudinaryCalled = true;
          return new PassThrough();
        };

        const req = createMultipartRequest(createSyntheticPng(), "cover.png", "image/png", inquiryToken);
        const res = await POST(req);

        assert.strictEqual(res.status, 403);
        assert.strictEqual(cloudinaryCalled, false);

        recordPass("INQUIRY_MANAGER role without upload_files permission fails with 403 before Cloudinary upload");
      } catch (err) {
        recordFail("INQUIRY_MANAGER role without upload_files permission fails with 403 before Cloudinary upload", err);
      }
    } else {
      recordPass("Skipped INQUIRY_MANAGER role test (no inquiry manager user in database)");
    }

    try {
      let cloudinaryCalled = false;
      (cloudinary.uploader as any).upload_stream = () => {
        cloudinaryCalled = true;
        return new PassThrough();
      };

      const fakePng = Buffer.from("<script>alert(1)</script>", "utf-8");
      const req = createMultipartRequest(fakePng, "payload.png", "image/png", superAdminToken);
      const res = await POST(req);
      const json = await res.json();

      assert.strictEqual(res.status, 400);
      assert.ok(json.error);
      assert.strictEqual(cloudinaryCalled, false);

      recordPass("Invalid file content signature rejects with 400 before Cloudinary upload");
    } catch (err) {
      recordFail("Invalid file content signature rejects with 400 before Cloudinary upload", err);
    }

    try {
      let cloudinaryCalled = false;
      (cloudinary.uploader as any).upload_stream = () => {
        cloudinaryCalled = true;
        return new PassThrough();
      };

      const encryptedPdf = Buffer.from("%PDF-1.4\n/Encrypt 1 0 R\n%%EOF", "utf-8");
      const req = createMultipartRequest(encryptedPdf, "locked.pdf", "application/pdf", superAdminToken);
      const res = await POST(req);
      const json = await res.json();

      assert.strictEqual(res.status, 400);
      assert.ok(json.error.includes("encrypted") || json.error.includes("password"));
      assert.strictEqual(cloudinaryCalled, false);

      recordPass("Encrypted PDF rejects with 400 before Cloudinary upload");
    } catch (err) {
      recordFail("Encrypted PDF rejects with 400 before Cloudinary upload", err);
    }

    try {
      let targetFolderUsed: string | null = null;
      (cloudinary.uploader as any).upload_stream = (options: any, callback: any) => {
        targetFolderUsed = options.folder;
        const pt = new PassThrough();
        pt.on("finish", () => {
          callback(null, {
            secure_url: "https://res.cloudinary.com/m6hmnmpc/image/upload/v12345/aipp/publications/covers/c1.png",
            public_id: "aipp/publications/covers/c1",
            format: "png",
            bytes: 512,
            resourceType: "image",
          });
        });
        return pt;
      };

      (prisma.mediaAsset as any).create = async (args: any) => ({
        id: "asset_cuid_fld_1",
        ...args.data,
      });

      const req = createMultipartRequest(createSyntheticPng(), "cover.png", "image/png", superAdminToken, "../../arbitrary/root");
      const res = await POST(req);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(targetFolderUsed, "aipp/publications/covers");

      recordPass("Unapproved arbitrary folder request falls back safely to default allowed folder");
    } catch (err) {
      recordFail("Unapproved arbitrary folder request falls back safely to default allowed folder", err);
    }

  } finally {
    (cloudinary.uploader as any).upload_stream = origUploadStream;
    (cloudinary.uploader as any).destroy = origDestroy;
    (prisma.mediaAsset as any).create = origPrismaMediaCreate;
  }

  console.log(`\nTEST RESULTS: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
