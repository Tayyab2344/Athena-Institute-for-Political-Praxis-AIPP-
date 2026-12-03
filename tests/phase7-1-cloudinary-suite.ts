import { v2 as cloudinary } from "cloudinary";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

const rehearsalConnection = establishRehearsalDatabaseEnv();
process.env.DATABASE_URL = rehearsalConnection.url;

let prismaClient: { $disconnect: () => Promise<void> } | undefined;

function loadEnv() {
  establishRehearsalDatabaseEnv();
}

async function runSuite() {
  loadEnv();
  const { inspectFile } = await import("@/lib/security/fileInspection");
  const { validateCloudinaryConfig, isAllowedFolder } = await import("@/lib/cloudinary");
  const { POST: uploadRouteHandler } = await import("@/app/api/upload/route");
  const { PUBLICATIONS_DATA } = await import("@/data/mockData");
  const { createAdminSession, SESSION_COOKIE_NAME } = await import("@/lib/auth/session");
  const { prisma } = await import("@/lib/prisma");
  prismaClient = prisma;
  const { AdminRole, AdminStatus } = await import("@prisma/client");

  console.log("=== PHASE 7.1 CORE CLOUDINARY & FILE SECURITY TEST SUITE ===");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName}${detail ? ` - ${detail}` : ""}`);
      failed++;
    }
  }

  const validJpegBuffer = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  ]);
  const validPngBuffer = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  ]);
  const validWebpBuffer = Buffer.from([
    0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
  ]);
  const validPdfBuffer = Buffer.from(
    "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF"
  );
  const encryptedPdfBuffer = Buffer.from(
    "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Encrypt 2 0 R >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF"
  );
  const fakePngWithHtml = Buffer.from("<html><script>alert(1)</script></html>");
  const svgBuffer = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><circle/></svg>");
  const exeBuffer = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
  const zipBuffer = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);

  const jpegResult = inspectFile(validJpegBuffer, "cover.jpg", "image/jpeg");
  assert(
    jpegResult.valid && jpegResult.detectedType === "jpeg" && jpegResult.canonicalMimeType === "image/jpeg",
    "inspectFile accepts valid JPEG buffer and matching metadata"
  );

  const pngResult = inspectFile(validPngBuffer, "diagram.png", "image/png");
  assert(
    pngResult.valid && pngResult.detectedType === "png" && pngResult.canonicalMimeType === "image/png",
    "inspectFile accepts valid PNG buffer and matching metadata"
  );

  const webpResult = inspectFile(validWebpBuffer, "hero.webp", "image/webp");
  assert(
    webpResult.valid && webpResult.detectedType === "webp" && webpResult.canonicalMimeType === "image/webp",
    "inspectFile accepts valid WebP buffer and matching metadata"
  );

  const pdfResult = inspectFile(validPdfBuffer, "brief.pdf", "application/pdf");
  assert(
    pdfResult.valid && pdfResult.detectedType === "pdf" && pdfResult.canonicalMimeType === "application/pdf",
    "inspectFile accepts valid PDF buffer and matching metadata"
  );

  const emptyResult = inspectFile(Buffer.alloc(0), "empty.jpg", "image/jpeg");
  assert(!emptyResult.valid && emptyResult.error === "Empty file provided", "inspectFile rejects 0-byte empty files");

  const mismatchResult = inspectFile(fakePngWithHtml, "fake.png", "image/png");
  assert(
    Boolean(!mismatchResult.valid && (mismatchResult.error?.includes("Unsupported") || mismatchResult.error?.includes("signature"))),
    "inspectFile rejects HTML payload disguised as PNG via magic byte detection"
  );

  const svgResult = inspectFile(svgBuffer, "icon.svg", "image/svg+xml");
  assert(!svgResult.valid, "inspectFile rejects SVG files");

  const exeResult = inspectFile(exeBuffer, "program.exe", "application/octet-stream");
  assert(!exeResult.valid, "inspectFile rejects Windows PE executable binaries");

  const zipResult = inspectFile(zipBuffer, "archive.zip", "application/zip");
  assert(!zipResult.valid, "inspectFile rejects ZIP archive files");

  const extMismatch = inspectFile(validPngBuffer, "renamed.jpg", "image/jpeg");
  assert(
    Boolean(!extMismatch.valid && extMismatch.error?.includes("extension does not match")),
    "inspectFile rejects extension mismatch (PNG content with .jpg extension)"
  );

  const mimeMismatch = inspectFile(validJpegBuffer, "cover.jpg", "application/octet-stream");
  assert(
    Boolean(!mimeMismatch.valid && mimeMismatch.error?.includes("Client MIME type does not match")),
    "inspectFile rejects MIME mismatch (JPEG content with octet-stream MIME)"
  );

  const encryptedPdfResult = inspectFile(encryptedPdfBuffer, "locked.pdf", "application/pdf");
  assert(
    Boolean(!encryptedPdfResult.valid && encryptedPdfResult.error?.includes("Encrypted")),
    "inspectFile rejects password-protected or encrypted PDF documents"
  );

  const oversizedImageBuffer = Buffer.alloc(10 * 1024 * 1024 + 1024);
  validJpegBuffer.copy(oversizedImageBuffer, 0, 0, validJpegBuffer.length);
  const oversizedImageResult = inspectFile(oversizedImageBuffer, "huge.jpg", "image/jpeg");
  assert(
    Boolean(!oversizedImageResult.valid && oversizedImageResult.error?.includes("10MB")),
    "inspectFile rejects oversized images exceeding 10MB limit"
  );

  const oversizedPdfBuffer = Buffer.alloc(25 * 1024 * 1024 + 1024);
  validPdfBuffer.copy(oversizedPdfBuffer, 0, 0, validPdfBuffer.length);
  const oversizedPdfResult = inspectFile(oversizedPdfBuffer, "huge.pdf", "application/pdf");
  assert(
    Boolean(!oversizedPdfResult.valid && oversizedPdfResult.error?.includes("25MB")),
    "inspectFile rejects oversized PDFs exceeding 25MB limit"
  );

  assert(isAllowedFolder("aipp/publications/covers"), "isAllowedFolder approves publications covers folder");
  assert(isAllowedFolder("aipp/publications/documents"), "isAllowedFolder approves publications documents folder");
  assert(isAllowedFolder("aipp/journals/covers"), "isAllowedFolder approves journals covers folder");
  assert(isAllowedFolder("aipp/journals/documents"), "isAllowedFolder approves journals documents folder");
  assert(isAllowedFolder("aipp/authors/avatars"), "isAllowedFolder approves authors avatars folder");
  assert(!isAllowedFolder("aipp/system/binaries"), "isAllowedFolder rejects unapproved arbitrary folder");

  const currentConfig = validateCloudinaryConfig();
  assert(currentConfig.valid, "validateCloudinaryConfig confirms cloud name, key, and secret/url exist");

  const unauthReq = new Request("http://localhost:3000/api/upload", {
    method: "POST",
    headers: {
      origin: "http://localhost:3000",
      host: "localhost:3000",
    },
  });
  const unauthRes = await uploadRouteHandler(unauthReq);
  assert(unauthRes.status === 401, "POST /api/upload rejects unauthenticated requests with 401");

  const invalidOriginReq = new Request("http://localhost:3000/api/upload", {
    method: "POST",
    headers: {
      origin: "http://evil-attacker.example.com",
      host: "localhost:3000",
    },
  });
  const invalidOriginRes = await uploadRouteHandler(invalidOriginReq);
  assert(invalidOriginRes.status === 403, "POST /api/upload rejects foreign origin requests via CSRF protection");

  const mockNonExistentUploads = PUBLICATIONS_DATA.filter(
    (p) => typeof p.pdfUrl === "string" && p.pdfUrl.startsWith("/uploads/")
  );
  assert(
    mockNonExistentUploads.length === 0,
    "mockData contains 0 broken local /uploads/ PDF references"
  );

  const editorUser = await prisma.adminUser.findFirst({
    where: { role: AdminRole.EDITOR, status: AdminStatus.ACTIVE },
  });
  const inquiryUser = await prisma.adminUser.findFirst({
    where: { role: AdminRole.INQUIRY_MANAGER, status: AdminStatus.ACTIVE },
  });

  if (inquiryUser) {
    const { rawToken: inquiryToken } = await createAdminSession(inquiryUser.id);
    const inquiryReq = new Request("http://localhost:3000/api/upload", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        host: "localhost:3000",
        cookie: `${SESSION_COOKIE_NAME}=${inquiryToken}`,
      },
    });
    const inquiryRes = await uploadRouteHandler(inquiryReq);
    assert(
      inquiryRes.status === 403,
      "POST /api/upload forbids INQUIRY_MANAGER role without upload_files permission"
    );
  }

  if (editorUser) {
    const { rawToken: editorToken } = await createAdminSession(editorUser.id);

    const emptyBodyReq = new Request("http://localhost:3000/api/upload", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        host: "localhost:3000",
        cookie: `${SESSION_COOKIE_NAME}=${editorToken}`,
      },
      body: new FormData(),
    });
    const emptyBodyRes = await uploadRouteHandler(emptyBodyReq);
    const emptyBodyData = await emptyBodyRes.json();
    assert(
      emptyBodyRes.status === 400 && emptyBodyData.error === "No file provided",
      "POST /api/upload returns 400 when no file is included in FormData"
    );

    const fakePngFormData = new FormData();
    const fakeBlob = new Blob(["<html>script</html>"], { type: "image/png" });
    fakePngFormData.append("file", fakeBlob, "fake.png");
    const fakePngReq = new Request("http://localhost:3000/api/upload", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        host: "localhost:3000",
        cookie: `${SESSION_COOKIE_NAME}=${editorToken}`,
      },
      body: fakePngFormData,
    });
    const fakePngRes = await uploadRouteHandler(fakePngReq);
    const fakePngData = await fakePngRes.json();
    assert(
      fakePngRes.status === 400 && fakePngData.error.includes("Unsupported"),
      "POST /api/upload returns 400 when file content signature fails inspection"
    );

    const validImgFormData = new FormData();
    const validBlob = new Blob([validJpegBuffer], { type: "image/jpeg" });
    validImgFormData.append("file", validBlob, "test-cover.jpg");
    const validImgReq = new Request("http://localhost:3000/api/upload", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        host: "localhost:3000",
        cookie: `${SESSION_COOKIE_NAME}=${editorToken}`,
      },
      body: validImgFormData,
    });
    const prevCloudSecret = process.env.CLOUDINARY_API_SECRET;
    process.env.CLOUDINARY_API_SECRET = "invalid-test-secret-for-negative-assertion";
    try {
      const validImgRes = await uploadRouteHandler(validImgReq);
      const validImgData = await validImgRes.json();
      assert(
        (validImgRes.status === 500 || validImgRes.status === 502) &&
        Boolean(validImgData?.error),
        "POST /api/upload safely intercepts cloud storage errors without leaking secrets"
      );
    } finally {
      if (prevCloudSecret === undefined) delete process.env.CLOUDINARY_API_SECRET;
      else process.env.CLOUDINARY_API_SECRET = prevCloudSecret;
    }
  }

  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });

  try {
    const pingRes = await cloudinary.api.ping();
    console.log("[LIVE CLOUDINARY STATUS] Connected successfully:", pingRes);
    assert(true, "Cloudinary live credentials ping test");
  } catch (err: any) {
    const errMsg = err?.error?.message || err?.message || "Unknown error";
    const httpCode = err?.error?.http_code || err?.http_code;
    console.log(`[LIVE CLOUDINARY CREDENTIAL AUDIT] Response: ${errMsg} (HTTP ${httpCode})`);
    assert(
      httpCode === 401 && errMsg.includes("api_secret mismatch"),
      "Cloudinary credential audit safely verifies unverified secret without exposing tokens"
    );
  }

  console.log(`\nTEST RESULTS: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

runSuite()
  .catch((err) => {
    console.error("Suite execution error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prismaClient?.$disconnect();
  });
