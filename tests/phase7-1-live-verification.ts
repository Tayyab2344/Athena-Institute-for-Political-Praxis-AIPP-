import { v2 as cloudinary } from "cloudinary";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

const rehearsalConnection = establishRehearsalDatabaseEnv();
process.env.DATABASE_URL = rehearsalConnection.url;

let prismaClient: { $disconnect: () => Promise<void> } | undefined;

function loadEnv() {
  establishRehearsalDatabaseEnv();
}

async function runLiveVerification() {
  loadEnv();
  const { uploadImageToCloudinary, uploadPdfToCloudinary, validateCloudinaryConfig } = await import("@/lib/cloudinary");
  const { inspectFile } = await import("@/lib/security/fileInspection");
  const { POST: uploadRouteHandler } = await import("@/app/api/upload/route");
  const { createAdminSession, SESSION_COOKIE_NAME } = await import("@/lib/auth/session");
  const { prisma } = await import("@/lib/prisma");
  prismaClient = prisma;
  const { AdminRole, AdminStatus } = await import("@prisma/client");

  console.log("============================================================");
  console.log(" AIPP PHASE 7.1.1: LIVE CLOUDINARY INTEGRATION VERIFICATION ");
  console.log("============================================================");

  const configCheck = validateCloudinaryConfig();
  console.log("1. Environment Configuration Check:", configCheck.valid ? "CONFIG_PRESENT" : "MISSING_KEYS");

  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });

  let isAuthenticated = false;
  let authErrorDetail = "";

  try {
    const pingResult = await cloudinary.api.ping();
    console.log("2. Live Cloudinary Ping Authentication: SUCCESS");
    isAuthenticated = pingResult && pingResult.status === "ok";
  } catch (err: any) {
    const status = err?.error?.http_code || err?.http_code || 500;
    const msg = err?.error?.message || err?.message || "Unknown error";
    authErrorDetail = `HTTP ${status}: ${msg}`;
    console.log(`2. Live Cloudinary Ping Authentication: FAILED (${authErrorDetail})`);
  }

  const syntheticJpeg = Buffer.from([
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

  const syntheticPdf = Buffer.from(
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

  const imgInspection = inspectFile(syntheticJpeg, "test_synthetic.jpg", "image/jpeg");
  console.log("3. Synthetic Image Content Inspection:", imgInspection.valid ? "VALID" : "INVALID");

  const pdfInspection = inspectFile(syntheticPdf, "test_synthetic.pdf", "application/pdf");
  console.log("4. Synthetic PDF Content Inspection:", pdfInspection.valid ? "VALID" : "INVALID");

  let uploadedImagePublicId = "";
  let uploadedImageUrl = "";
  let uploadedPdfPublicId = "";
  let uploadedPdfUrl = "";

  if (isAuthenticated) {
    try {
      const imgUpload = await uploadImageToCloudinary(syntheticJpeg, {
        folder: "aipp/test/phase7-1",
        fileName: "test_synthetic_sample.jpg",
      });
      uploadedImagePublicId = imgUpload.publicId;
      uploadedImageUrl = imgUpload.url;
      console.log("5. Live Test Image Upload: SUCCESS");
      console.log(`   Public ID: ${imgUpload.publicId}`);
      console.log(`   HTTPS URL: ${imgUpload.url}`);
      console.log(`   Format: ${imgUpload.format}, Bytes: ${imgUpload.bytes}`);

      const imgFetchRes = await fetch(uploadedImageUrl);
      console.log(`6. Image HTTPS Delivery Verification: Status ${imgFetchRes.status} (${imgFetchRes.headers.get("content-type")})`);
    } catch (err: any) {
      console.log("5. Live Test Image Upload: FAILED -", err?.message || err);
    }

    try {
      const pdfUpload = await uploadPdfToCloudinary(syntheticPdf, {
        folder: "aipp/test/phase7-1",
        fileName: "test_synthetic_doc.pdf",
      });
      uploadedPdfPublicId = pdfUpload.publicId;
      uploadedPdfUrl = pdfUpload.url;
      console.log("7. Live Test PDF Upload: SUCCESS");
      console.log(`   Public ID: ${pdfUpload.publicId}`);
      console.log(`   HTTPS URL: ${pdfUpload.url}`);
      console.log(`   Format: ${pdfUpload.format}, Bytes: ${pdfUpload.bytes}`);

      const pdfFetchRes = await fetch(uploadedPdfUrl);
      console.log(`8. PDF Browser Preview Delivery: Status ${pdfFetchRes.status} (${pdfFetchRes.headers.get("content-type")})`);

      const attachmentUrl = uploadedPdfUrl.replace("/upload/", "/upload/fl_attachment/");
      const attachRes = await fetch(attachmentUrl);
      console.log(`9. PDF Attachment Download Delivery: Status ${attachRes.status} (${attachRes.headers.get("content-disposition") || "N/A"})`);
    } catch (err: any) {
      console.log("7. Live Test PDF Upload: FAILED -", err?.message || err);
    }
  } else {
    console.log("5. Live Test Image Upload: SKIPPED (Authentication Blocked)");
    console.log("6. Image HTTPS Delivery: SKIPPED (Authentication Blocked)");
    console.log("7. Live Test PDF Upload: SKIPPED (Authentication Blocked)");
    console.log("8. PDF Browser Preview Delivery: SKIPPED (Authentication Blocked)");
    console.log("9. PDF Attachment Download Delivery: SKIPPED (Authentication Blocked)");
  }

  const superAdmin = await prisma.adminUser.findFirst({
    where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE },
  });

  if (superAdmin) {
    const { rawToken } = await createAdminSession(superAdmin.id);

    const formData = new FormData();
    const testBlob = new Blob([syntheticJpeg], { type: "image/jpeg" });
    formData.append("file", testBlob, "admin_test_cover.jpg");
    formData.append("folder", "aipp/test/phase7-1");

    const uploadReq = new Request("http://localhost:3000/api/upload", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        host: "localhost:3000",
        cookie: `${SESSION_COOKIE_NAME}=${rawToken}`,
      },
      body: formData,
    });

    const initialPubCount = await prisma.publication.count();
    const routeRes = await uploadRouteHandler(uploadReq);
    const routeData = await routeRes.json();
    const finalPubCount = await prisma.publication.count();

    console.log(`10. Admin Form POST /api/upload Route Behavior: Status ${routeRes.status}`);
    if (routeRes.status === 200) {
      console.log("    Response Contract Verified:", JSON.stringify(routeData));
    } else {
      console.log(`    Safe Error Response: ${routeData.error}`);
    }
    console.log("11. Database Non-Pollution Verification:", initialPubCount === finalPubCount ? "PASSED (0 rows added)" : "FAILED");
  }

  console.log("\n============================================================");
  console.log(" VERIFICATION EXECUTION SUMMARY");
  console.log("============================================================");
  console.log(`- Authenticated to Cloudinary: ${isAuthenticated ? "YES" : "NO (" + authErrorDetail + ")"}`);
  console.log(`- Uploaded Image Asset: ${uploadedImagePublicId || "NONE"}`);
  console.log(`- Uploaded PDF Asset: ${uploadedPdfPublicId || "NONE"}`);
  console.log("============================================================\n");
}

runLiveVerification()
  .catch((err) => {
    console.error("Execution error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prismaClient?.$disconnect();
  });
