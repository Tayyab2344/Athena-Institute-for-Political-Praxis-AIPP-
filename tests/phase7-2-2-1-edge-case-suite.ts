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

function createSyntheticJpeg(): Buffer {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43,
    0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09,
    0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
    0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20,
    0x24, 0x2e, 0x27, 0x20, 0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29,
    0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27, 0x39, 0x3d, 0x38, 0x32,
    0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
    0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x1f, 0x00, 0x00,
    0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08,
    0x09, 0x0a, 0x0b, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f,
    0x00, 0xbf, 0x80, 0xff, 0xd9,
  ]);
}

function createMultipartRequest(fileBuffer: Buffer, fileName: string, mimeType: string, cookieToken: string): Request {
  const boundary = "----EdgeCaseBoundary" + Math.random().toString(36).substring(2);
  const parts: Buffer[] = [];

  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: ${mimeType}\r\n\r\n`));
  parts.push(fileBuffer);
  parts.push(Buffer.from("\r\n"));
  parts.push(Buffer.from(`--${boundary}--\r\n`));

  return new Request("http://localhost:3000/api/upload", {
    method: "POST",
    headers: {
      "Content-Type": `multipart/form-data; boundary=${boundary}`,
      "Origin": "http://localhost:3000",
      "Host": "localhost:3000",
      "cookie": `${sessionCookieName}=${cookieToken}`,
    },
    body: Buffer.concat(parts),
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
  console.log("=== PHASE 7.2.2.1: UPLOAD REGISTRATION EDGE-CASE SUITE ===");
  let passed = 0;
  let failed = 0;

  function recordPass(name: string) {
    passed++;
    console.log(`[PASS] ${name}`);
  }

  function recordFail(name: string, err: any) {
    failed++;
    console.error(`[FAIL] ${name}:`, err.message || err);
  }

  let admin = await prisma.adminUser.findFirst({
    where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE },
  });
  if (!admin) {
    admin = await prisma.adminUser.findFirst({
      where: { status: AdminStatus.ACTIVE },
    });
  }
  assert(admin, "Must have active AdminUser");

  const { rawToken } = await createAdminSession(admin.id);

  const origUploadStream = cloudinary.uploader.upload_stream;
  const origDestroy = cloudinary.uploader.destroy;
  const origPrismaCreate = prisma.mediaAsset.create;

  try {
    try {
      let destroyCalledWith: any = null;
      (cloudinary.uploader as any).upload_stream = (options: any, callback: any) => {
        const pt = new PassThrough();
        pt.on("finish", () => {
          callback(null, {
            secure_url: "https://res.cloudinary.com/m6hmnmpc/image/upload/v12345/aipp/publications/covers/p2002_clean.png",
            public_id: "aipp/publications/covers/p2002_clean",
            format: "png",
            bytes: 1024,
            resource_type: "image",
          });
        });
        return pt;
      };

      (prisma.mediaAsset as any).create = async () => {
        throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed on the fields: (`publicId`)", {
          code: "P2002",
          clientVersion: "6.4.0",
        });
      };

      (cloudinary.uploader as any).destroy = (publicId: string, options: any, callback: any) => {
        destroyCalledWith = { publicId, options };
        callback(null, { result: "ok" });
      };

      const req = createMultipartRequest(createSyntheticJpeg(), "photo.jpg", "image/jpeg", rawToken);
      const res = await POST(req);
      const json = await res.json();

      assert.strictEqual(res.status, 409);
      assert.strictEqual(json.error, "Media asset with this identifier already exists.");
      assert.strictEqual(json.cleanupStatus, "CLEANED");
      assert.deepStrictEqual(destroyCalledWith, {
        publicId: "aipp/publications/covers/p2002_clean",
        options: { resource_type: "image", invalidate: true },
      });

      recordPass("P2002 collision attempts cleanup of newly uploaded asset and returns 409 with CLEANED");
    } catch (err) {
      recordFail("P2002 collision attempts cleanup of newly uploaded asset and returns 409 with CLEANED", err);
    }

    try {
      let destroyAttempted = false;
      (cloudinary.uploader as any).upload_stream = (options: any, callback: any) => {
        const pt = new PassThrough();
        pt.on("finish", () => {
          callback(null, {
            secure_url: "https://res.cloudinary.com/m6hmnmpc/image/upload/v12345/aipp/publications/covers/p2002_orphan.png",
            public_id: "aipp/publications/covers/p2002_orphan",
            format: "png",
            bytes: 1024,
            resource_type: "image",
          });
        });
        return pt;
      };

      (prisma.mediaAsset as any).create = async () => {
        throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed on the fields: (`publicId`)", {
          code: "P2002",
          clientVersion: "6.4.0",
        });
      };

      (cloudinary.uploader as any).destroy = (publicId: string, options: any, callback: any) => {
        destroyAttempted = true;
        callback(new Error("Cloudinary connection reset"));
      };

      const req = createMultipartRequest(createSyntheticJpeg(), "photo.jpg", "image/jpeg", rawToken);
      const res = await POST(req);
      const json = await res.json();

      assert.strictEqual(res.status, 409);
      assert.strictEqual(json.error, "Media asset with this identifier already exists.");
      assert.strictEqual(json.cleanupStatus, "ORPHANED");
      assert.strictEqual(destroyAttempted, true);

      recordPass("P2002 collision with failed cleanup returns 409 with ORPHANED without falsely reporting deletion");
    } catch (err) {
      recordFail("P2002 collision with failed cleanup returns 409 with ORPHANED without falsely reporting deletion", err);
    }

    try {
      let createdAssetData: any = null;
      (cloudinary.uploader as any).upload_stream = (options: any, callback: any) => {
        const pt = new PassThrough();
        pt.on("finish", () => {
          callback(null, {
            secure_url: "https://res.cloudinary.com/m6hmnmpc/image/upload/v12345/aipp/publications/covers/converted_chart.webp",
            public_id: "aipp/publications/covers/converted_chart",
            format: "webp",
            bytes: 1850,
            width: 800,
            height: 600,
            resource_type: "image",
          });
        });
        return pt;
      };

      (prisma.mediaAsset as any).create = async (args: any) => {
        createdAssetData = args.data;
        return {
          id: "asset_cuid_transcode_1",
          ...args.data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
      };

      const req = createMultipartRequest(createSyntheticJpeg(), "analytical_chart.jpg", "image/jpeg", rawToken);
      const res = await POST(req);
      const json = await res.json();

      assert.strictEqual(res.status, 200);

      assert.strictEqual(createdAssetData.originalFilename, "analytical_chart.jpg");
      assert.strictEqual(createdAssetData.mimeType, "image/jpeg");
      assert.strictEqual(createdAssetData.format, "webp");
      assert.strictEqual(createdAssetData.secureUrl, "https://res.cloudinary.com/m6hmnmpc/image/upload/v12345/aipp/publications/covers/converted_chart.webp");
      assert.strictEqual(createdAssetData.bytes, 1850);
      assert.strictEqual(createdAssetData.width, 800);
      assert.strictEqual(createdAssetData.height, 600);

      assert.strictEqual(json.fileName, "analytical_chart.jpg");
      assert.strictEqual(json.mimeType, "image/jpeg");
      assert.strictEqual(json.url, "https://res.cloudinary.com/m6hmnmpc/image/upload/v12345/aipp/publications/covers/converted_chart.webp");
      assert.strictEqual(json.fileSize, 1850);
      assert.strictEqual(json.assetId, "asset_cuid_transcode_1");
      assert.strictEqual(json.publicId, "aipp/publications/covers/converted_chart");

      recordPass("Image transcoding preserves distinct original filename/MIME vs delivered Cloudinary format/URL");
    } catch (err) {
      recordFail("Image transcoding preserves distinct original filename/MIME vs delivered Cloudinary format/URL", err);
    }

    try {
      const loggedMessages: string[] = [];
      const origConsoleError = console.error;
      console.error = (...args: any[]) => {
        loggedMessages.push(args.map(a => typeof a === "string" ? a : JSON.stringify(a)).join(" "));
      };

      try {
        (cloudinary.uploader as any).upload_stream = (options: any, callback: any) => {
          const pt = new PassThrough();
          pt.on("finish", () => {
            callback(null, {
              secure_url: "https://res.cloudinary.com/m6hmnmpc/image/upload/v12345/aipp/publications/covers/sec_test.png",
              public_id: "aipp/publications/covers/sec_test",
              format: "png",
              bytes: 1024,
              resource_type: "image",
            });
          });
          return pt;
        };

        (prisma.mediaAsset as any).create = async () => {
          throw new Error("Internal connection error with connection string postgresql://user:secretpass@host/db");
        };

        (cloudinary.uploader as any).destroy = (publicId: string, options: any, callback: any) => {
          callback(null, { result: "ok" });
        };

        const req = createMultipartRequest(createSyntheticJpeg(), "sec.jpg", "image/jpeg", rawToken);
        const res = await POST(req);
        const json = await res.json();

        assert.strictEqual(res.status, 500);
        assert.strictEqual(json.error, "Failed to register media asset in database.");
        assert.strictEqual(json.cleanupStatus, "CLEANED");

        const logOutput = loggedMessages.join("\n");
        assert(!logOutput.includes("secretpass"), "Logs must not leak passwords or credentials");
        assert(!logOutput.includes("CLOUDINARY_API_SECRET"), "Logs must not leak API secrets");
        assert(!logOutput.includes(rawToken), "Logs must not leak admin session tokens");
        assert(logOutput.includes("MEDIA_ASSET_REGISTRATION_FAILED"), "Logs must contain structured event");
        assert(logOutput.includes("dbErrorCode"), "Logs must contain sanitized error code");

        recordPass("Diagnostics and client responses protect secrets, tokens, and internal DB error details");
      } finally {
        console.error = origConsoleError;
      }
    } catch (err) {
      recordFail("Diagnostics and client responses protect secrets, tokens, and internal DB error details", err);
    }

  } finally {
    (cloudinary.uploader as any).upload_stream = origUploadStream;
    (cloudinary.uploader as any).destroy = origDestroy;
    (prisma.mediaAsset as any).create = origPrismaCreate;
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

