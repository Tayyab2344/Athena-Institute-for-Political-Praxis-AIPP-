import assert from "assert";
import crypto from "crypto";
import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";
import type { AdminRole as AdminRoleType, AdminStatus as AdminStatusType, MediaAssetType as MediaAssetTypeType, MediaProvider as MediaProviderType, MediaAssetStatus as MediaAssetStatusType } from "@prisma/client";

const rehearsalConnection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = rehearsalConnection.url;

const ADMIN_SESSION_COOKIE = "aipp_admin_session";
let prismaClient: { $disconnect: () => Promise<void> } | undefined;

function createValidSyntheticJpeg(): Buffer {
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

function createValidSyntheticPdf(): Buffer {
  return Buffer.from(
    "%PDF-1.4\n" +
    "1 0 obj\n" +
    "<< /Type /Catalog /Pages 2 0 R >>\n" +
    "endobj\n" +
    "2 0 obj\n" +
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>\n" +
    "endobj\n" +
    "3 0 obj\n" +
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources <<>> >>\n" +
    "endobj\n" +
    "trailer\n" +
    "<< /Size 4 /Root 1 0 R >>\n" +
    "%%EOF\n"
  );
}

function createMultipartRequest(fileBuffer: Buffer, fileName: string, mimeType: string, cookieToken: string, folder: string): Request {
  const boundary = "----TestLiveBoundary" + Math.random().toString(36).substring(2);
  const parts: Buffer[] = [];

  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: ${mimeType}\r\n\r\n`));
  parts.push(fileBuffer);
  parts.push(Buffer.from("\r\n"));

  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="folder"\r\n\r\n${folder}\r\n`));
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  const fullBody = Buffer.concat(parts);

  return new Request("http://localhost:3000/api/upload", {
    method: "POST",
    headers: {
      "Content-Type": `multipart/form-data; boundary=${boundary}`,
      "Origin": "http://localhost:3000",
      "Host": "localhost:3000",
      "cookie": `${ADMIN_SESSION_COOKIE}=${cookieToken}`,
    },
    body: fullBody,
  });
}

async function verifyHttpsDelivery(url: string): Promise<boolean> {
  const res = await fetch(url, { method: "HEAD" });
  return res.ok;
}

async function main() {
  const { POST } = await import("@/app/api/upload/route");
  const { prisma } = await import("@/lib/prisma");
  prismaClient = prisma;
  const { createAdminSession, SESSION_COOKIE_NAME } = await import("@/lib/auth/session");
  const {
    AdminRole,
    AdminStatus,
    MediaAssetType,
    MediaProvider,
    MediaAssetStatus,
  } = await import("@prisma/client");

  console.log("============================================================");
  console.log(" AIPP PHASE 7.2.2: LIVE CLOUDINARY UPLOAD REGISTRATION TEST ");
  console.log("============================================================");

  const host = rehearsalConnection.host;
  console.log("1. Active Database Host:", host);
  assert(!host.includes("ep-bitter-haze"), "Production branch must not be targeted");

  const admin = await prisma.adminUser.findFirst({
    where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE },
  });
  assert(admin, "Must have active super admin in database");
  console.log("2. Authenticated Admin Identity:", admin.email, `(${admin.id})`);

  const { rawToken } = await createAdminSession(admin.id);

  const initialCount = await prisma.mediaAsset.count();
  console.log("3. Initial MediaAsset Count on Test Branch:", initialCount);

  const syntheticJpeg = createValidSyntheticJpeg();
  const jpegChecksum = crypto.createHash("sha256").update(syntheticJpeg).digest("hex");
  const jpegFileName = `test_phase7_2_${Date.now()}.jpg`;

  console.log("4. Uploading Synthetic Image to aipp/test/phase7-2...");
  const imageReq = createMultipartRequest(syntheticJpeg, jpegFileName, "image/jpeg", rawToken, "aipp/test/phase7-2");
  const imageRes = await POST(imageReq);
  const imageJson = await imageRes.json();

  assert.strictEqual(imageRes.status, 200, `Image upload failed: ${JSON.stringify(imageJson)}`);
  assert.ok(imageJson.url, "Response must include url");
  assert.ok(imageJson.assetId, "Response must include assetId");
  assert.ok(imageJson.publicId, "Response must include publicId");
  assert.strictEqual(imageJson.fileName, jpegFileName);
  assert.strictEqual(imageJson.mimeType, "image/jpeg");

  console.log("   Image Upload Succeeded:");
  console.log("   - Asset ID:", imageJson.assetId);
  console.log("   - Public ID:", imageJson.publicId);
  console.log("   - Secure URL:", imageJson.url);

  const imageRecord = await prisma.mediaAsset.findUnique({
    where: { id: imageJson.assetId },
  });
  assert(imageRecord, "MediaAsset record must exist in PostgreSQL");
  assert.strictEqual(imageRecord.publicId, imageJson.publicId);
  assert.strictEqual(imageRecord.mediaType, MediaAssetType.IMAGE);
  assert.strictEqual(imageRecord.provider, MediaProvider.CLOUDINARY);
  assert.strictEqual(imageRecord.secureUrl, imageJson.url);
  assert.strictEqual(imageRecord.originalFilename, jpegFileName);
  console.log("   Actual imageRecord.format in DB:", imageRecord.format);
  assert.ok(imageRecord.format === "png" || imageRecord.format === "jpg" || imageRecord.format === "jpeg");
  assert.strictEqual(imageRecord.mimeType, "image/jpeg");
  assert.strictEqual(imageRecord.folder, "aipp/test/phase7-2");
  assert.strictEqual(imageRecord.status, MediaAssetStatus.UPLOADED);
  assert.strictEqual(imageRecord.uploadedById, admin.id);
  assert.strictEqual(imageRecord.checksumSha256, jpegChecksum);

  console.log("5. Verified Image MediaAsset Record in PostgreSQL (Match 100%)");

  const imageReachable = await verifyHttpsDelivery(imageJson.url);
  console.log("6. Image HTTPS Delivery Verified:", imageReachable ? "HTTP 200" : "FAILED");
  assert(imageReachable, "Image must be reachable over HTTPS");

  const syntheticPdf = createValidSyntheticPdf();
  const pdfChecksum = crypto.createHash("sha256").update(syntheticPdf).digest("hex");
  const pdfFileName = `test_phase7_2_${Date.now()}.pdf`;

  console.log("7. Uploading Synthetic PDF to aipp/test/phase7-2...");
  const pdfReq = createMultipartRequest(syntheticPdf, pdfFileName, "application/pdf", rawToken, "aipp/test/phase7-2");
  const pdfRes = await POST(pdfReq);
  const pdfJson = await pdfRes.json();

  assert.strictEqual(pdfRes.status, 200, `PDF upload failed: ${JSON.stringify(pdfJson)}`);
  assert.ok(pdfJson.url, "Response must include url");
  assert.ok(pdfJson.assetId, "Response must include assetId");
  assert.ok(pdfJson.publicId, "Response must include publicId");
  assert.strictEqual(pdfJson.fileName, pdfFileName);
  assert.strictEqual(pdfJson.mimeType, "application/pdf");

  console.log("   PDF Upload Succeeded:");
  console.log("   - Asset ID:", pdfJson.assetId);
  console.log("   - Public ID:", pdfJson.publicId);
  console.log("   - Secure URL:", pdfJson.url);

  const pdfRecord = await prisma.mediaAsset.findUnique({
    where: { id: pdfJson.assetId },
  });
  assert(pdfRecord, "MediaAsset record for PDF must exist in PostgreSQL");
  assert.strictEqual(pdfRecord.publicId, pdfJson.publicId);
  assert.strictEqual(pdfRecord.mediaType, MediaAssetType.DOCUMENT);
  assert.strictEqual(pdfRecord.provider, MediaProvider.CLOUDINARY);
  assert.strictEqual(pdfRecord.secureUrl, pdfJson.url);
  assert.strictEqual(pdfRecord.originalFilename, pdfFileName);
  assert.strictEqual(pdfRecord.format, "pdf");
  assert.strictEqual(pdfRecord.mimeType, "application/pdf");
  assert.strictEqual(pdfRecord.folder, "aipp/test/phase7-2");
  assert.strictEqual(pdfRecord.status, MediaAssetStatus.UPLOADED);
  assert.strictEqual(pdfRecord.uploadedById, admin.id);
  assert.strictEqual(pdfRecord.checksumSha256, pdfChecksum);

  console.log("8. Verified PDF MediaAsset Record in PostgreSQL (Match 100%)");

  const pdfReachable = await verifyHttpsDelivery(pdfJson.url);
  console.log("9. PDF HTTPS Delivery Verified:", pdfReachable ? "HTTP 200" : "FAILED");
  assert(pdfReachable, "PDF must be reachable over HTTPS");

  const finalCount = await prisma.mediaAsset.count();
  console.log("10. Final MediaAsset Count on Test Branch:", finalCount);
  assert.strictEqual(finalCount, initialCount + 2, "Exactly 2 new MediaAsset records must be created");

  console.log("\n============================================================");
  console.log(" LIVE VERIFICATION COMPLETED SUCCESSFULLY ");
  console.log("============================================================");
  console.log(JSON.stringify({
    success: true,
    testBranch: host,
    createdRecords: [
      {
        id: imageRecord.id,
        publicId: imageRecord.publicId,
        mediaType: imageRecord.mediaType,
        folder: imageRecord.folder,
        secureUrl: imageRecord.secureUrl,
        uploadedById: imageRecord.uploadedById,
        status: imageRecord.status,
      },
      {
        id: pdfRecord.id,
        publicId: pdfRecord.publicId,
        mediaType: pdfRecord.mediaType,
        folder: pdfRecord.folder,
        secureUrl: pdfRecord.secureUrl,
        uploadedById: pdfRecord.uploadedById,
        status: pdfRecord.status,
      }
    ]
  }, null, 2));
}

main()
  .catch((err) => {
    console.error("Live verification failed:", err);
    process.exit(1);
  })
  .finally(() => prismaClient?.$disconnect());
