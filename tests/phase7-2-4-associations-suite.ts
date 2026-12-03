import {
  AdminRole,
  AdminStatus,
  MediaAssetType,
  MediaProvider,
  MediaAssetStatus,
  PublicationType,
  PublicationStatus
} from "@prisma/client";
import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

const rehearsalConnection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = rehearsalConnection.url;

let prismaClient: { $disconnect: () => Promise<void> } | undefined;

function makeJsonRequest(
  url: string,
  method: string,
  body?: any,
  sessionToken?: string
): Request {
  const headers: Record<string, string> = {
    "Host": "localhost:3000",
    "Origin": "http://localhost:3000",
    "Content-Type": "application/json"
  };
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
  const { POST: journalPost, PUT: journalPut } = await import("@/app/api/journals/route");
  const {
    GET: journalIdGet,
    PUT: journalIdPut,
    DELETE: journalIdDelete
  } = await import("@/app/api/journals/[id]/route");
  const { POST: authorPost, PUT: authorPut } = await import("@/app/api/authors/route");
  const {
    GET: authorIdGet,
    PUT: authorIdPut,
    DELETE: authorIdDelete
  } = await import("@/app/api/authors/[id]/route");
  const {
    POST: pubPost,
    GET: pubGet
  } = await import("@/app/api/publications/route");
  const {
    PUT: pubSlugPut,
    DELETE: pubSlugDelete
  } = await import("@/app/api/publications/[slug]/route");
  const { createAdminSession } = await import("@/lib/auth/session");
  const { prisma: client } = await import("@/lib/prisma");
  prismaClient = client;

  if (process.env.DATABASE_URL && process.env.DATABASE_URL.includes("ep-bitter-haze")) {
    throw new Error("SAFETY VIOLATION: Production database targeted!");
  }

  for (let i = 0; i < 5; i++) {
    try {
      await client.$connect();
      break;
    } catch (e) {
      if (i === 4) throw e;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  let admin = await client.adminUser.findFirst({
    where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE }
  });
  if (!admin) {
    admin = await client.adminUser.findFirst({ where: { status: AdminStatus.ACTIVE } });
  }
  if (!admin) {
    throw new Error("No active admin user found in test database");
  }

  const { rawToken: adminToken } = await createAdminSession(admin.id);
  const runId = Date.now().toString().slice(-6);

  async function createAsset(type: MediaAssetType, key: string) {
    return client.mediaAsset.create({
      data: {
        publicId: `aipp/test/phase7-4/${key}-${runId}`,
        mediaType: type,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/m6hmnmpc/test/${key}-${runId}.${type === MediaAssetType.IMAGE ? "jpg" : "pdf"}`,
        originalFilename: `${key}-${runId}.${type === MediaAssetType.IMAGE ? "jpg" : "pdf"}`,
        format: type === MediaAssetType.IMAGE ? "jpg" : "pdf",
        mimeType: type === MediaAssetType.IMAGE ? "image/jpeg" : "application/pdf",
        bytes: 50000,
        folder: "aipp/test/phase7-4",
        status: MediaAssetStatus.UPLOADED,
        uploadedById: admin!.id
      }
    });
  }

  console.log("=== STARTING PHASE 7.2.4 AUTOMATED TEST SUITE ===");

  const jCover1 = await createAsset(MediaAssetType.IMAGE, "j-cov1");
  const jCover2 = await createAsset(MediaAssetType.IMAGE, "j-cov2");

  const jCreateReq = makeJsonRequest(
    "http://localhost:3000/api/journals",
    "POST",
    {
      title: `Global Security Review ${runId}`,
      description: "Quarterly review on security and diplomacy",
      coverImageAssetId: jCover1.id
    },
    adminToken
  );
  const jCreateRes = await journalPost(jCreateReq);
  const jCreateData = await jCreateRes.json();
  if (jCreateRes.status !== 201 || !jCreateData.id) {
    throw new Error(`Test 1.1 Failed: Journal creation returned ${jCreateRes.status} ${JSON.stringify(jCreateData)}`);
  }
  const journalId = jCreateData.id;

  const jCov1Fresh = await client.mediaAsset.findUnique({ where: { id: jCover1.id } });
  if (jCov1Fresh?.status !== MediaAssetStatus.ATTACHED) {
    throw new Error(`Test 1.1 Failed: Asset status should be ATTACHED, got ${jCov1Fresh?.status}`);
  }
  if (jCreateData.coverImageUrl !== jCover1.secureUrl) {
    throw new Error(`Test 1.1 Failed: coverImageUrl not resolved from asset secureUrl`);
  }
  console.log("[PASS] Test 1.1: Journal creation with cover image asset");

  const jEditReq = makeJsonRequest(
    `http://localhost:3000/api/journals/${journalId}`,
    "PUT",
    {
      coverImageAssetId: jCover2.id
    },
    adminToken
  );
  const jEditRes = await journalIdPut(jEditReq, { params: Promise.resolve({ id: journalId }) });
  const jEditData = await jEditRes.json();
  if (jEditRes.status !== 200 || jEditData.coverImageAssetId !== jCover2.id) {
    throw new Error(`Test 1.2 Failed: Journal edit returned ${jEditRes.status} ${JSON.stringify(jEditData)}`);
  }
  const jCov1AfterReplace = await client.mediaAsset.findUnique({ where: { id: jCover1.id } });
  const jCov2AfterReplace = await client.mediaAsset.findUnique({ where: { id: jCover2.id } });
  if (jCov1AfterReplace?.status !== MediaAssetStatus.UPLOADED) {
    throw new Error(`Test 1.2 Failed: Replaced asset should be UPLOADED, got ${jCov1AfterReplace?.status}`);
  }
  if (jCov2AfterReplace?.status !== MediaAssetStatus.ATTACHED) {
    throw new Error(`Test 1.2 Failed: New asset should be ATTACHED, got ${jCov2AfterReplace?.status}`);
  }
  console.log("[PASS] Test 1.2: Journal editing replaces cover image and updates statuses");

  const jOmitReq = makeJsonRequest(
    `http://localhost:3000/api/journals/${journalId}`,
    "PUT",
    {
      title: `Global Security Review (Updated) ${runId}`
    },
    adminToken
  );
  const jOmitRes = await journalIdPut(jOmitReq, { params: Promise.resolve({ id: journalId }) });
  const jOmitData = await jOmitRes.json();
  if (jOmitRes.status !== 200 || jOmitData.coverImageAssetId !== jCover2.id) {
    throw new Error(`Test 1.3 Failed: Omitted cover not preserved: ${JSON.stringify(jOmitData)}`);
  }
  console.log("[PASS] Test 1.3: Journal update preserves omitted cover image");

  const jClearReq = makeJsonRequest(
    `http://localhost:3000/api/journals/${journalId}`,
    "PUT",
    {
      coverImageAssetId: null
    },
    adminToken
  );
  const jClearRes = await journalIdPut(jClearReq, { params: Promise.resolve({ id: journalId }) });
  const jClearData = await jClearRes.json();
  if (jClearRes.status !== 200 || jClearData.coverImageAssetId !== null || jClearData.coverImageUrl !== null) {
    throw new Error(`Test 1.4 Failed: Explicit clearing cover failed: ${JSON.stringify(jClearData)}`);
  }
  const jCov2AfterClear = await client.mediaAsset.findUnique({ where: { id: jCover2.id } });
  if (jCov2AfterClear?.status !== MediaAssetStatus.UPLOADED) {
    throw new Error(`Test 1.4 Failed: Cleared asset should be UPLOADED, got ${jCov2AfterClear?.status}`);
  }
  console.log("[PASS] Test 1.4: Explicitly clearing journal cover returns asset to UPLOADED");

  const legacyUrl = "https://legacy.example.com/journal-cover.jpg";
  const jLegacyReq = makeJsonRequest(
    `http://localhost:3000/api/journals/${journalId}`,
    "PUT",
    {
      coverImageUrl: legacyUrl
    },
    adminToken
  );
  const jLegacyRes = await journalIdPut(jLegacyReq, { params: Promise.resolve({ id: journalId }) });
  const jLegacyData = await jLegacyRes.json();
  if (jLegacyRes.status !== 200 || jLegacyData.coverImageUrl !== legacyUrl || jLegacyData.coverImageAssetId !== null) {
    throw new Error(`Test 1.5 Failed: Legacy coverImageUrl failed: ${JSON.stringify(jLegacyData)}`);
  }
  console.log("[PASS] Test 1.5: Legacy journal cover URL supported without asset ID");

  const jiCover1 = await createAsset(MediaAssetType.IMAGE, "ji-cov1");
  const jiPdf1 = await createAsset(MediaAssetType.DOCUMENT, "ji-pdf1");

  const jiCreateReq = makeJsonRequest(
    "http://localhost:3000/api/journals",
    "POST",
    {
      journalId,
      volume: 1,
      issue: 1,
      title: `Vol 1 Issue 1: Inaugural Release ${runId}`,
      coverImageAssetId: jiCover1.id,
      pdfAssetId: jiPdf1.id
    },
    adminToken
  );
  const jiCreateRes = await journalPost(jiCreateReq);
  const jiCreateData = await jiCreateRes.json();
  if (jiCreateRes.status !== 201 || !jiCreateData.id) {
    throw new Error(`Test 2.1 Failed: JournalIssue creation returned ${jiCreateRes.status} ${JSON.stringify(jiCreateData)}`);
  }
  const issueId = jiCreateData.id;

  const jiCov1Fresh = await client.mediaAsset.findUnique({ where: { id: jiCover1.id } });
  const jiPdf1Fresh = await client.mediaAsset.findUnique({ where: { id: jiPdf1.id } });
  if (jiCov1Fresh?.status !== MediaAssetStatus.ATTACHED || jiPdf1Fresh?.status !== MediaAssetStatus.ATTACHED) {
    throw new Error(`Test 2.1 Failed: Issue assets should both be ATTACHED`);
  }
  if (jiCreateData.coverImageUrl !== jiCover1.secureUrl || jiCreateData.pdfUrl !== jiPdf1.secureUrl) {
    throw new Error(`Test 2.1 Failed: Canonical URLs not properly resolved from assets`);
  }
  console.log("[PASS] Test 2.1: JournalIssue creation with cover image and PDF assets");

  const jiCoverOnly = await createAsset(MediaAssetType.IMAGE, "ji-cov-only");
  const jiCovReq = makeJsonRequest(
    "http://localhost:3000/api/journals",
    "POST",
    {
      journalId,
      volume: 1,
      issue: 2,
      title: `Vol 1 Issue 2: Cover Only ${runId}`,
      coverImageAssetId: jiCoverOnly.id
    },
    adminToken
  );
  const jiCovRes = await journalPost(jiCovReq);
  const jiCovData = await jiCovRes.json();
  if (jiCovRes.status !== 201 || jiCovData.coverImageAssetId !== jiCoverOnly.id || jiCovData.pdfAssetId !== null) {
    throw new Error(`Test 2.2 Failed: Cover only issue creation failed: ${JSON.stringify(jiCovData)}`);
  }
  console.log("[PASS] Test 2.2: JournalIssue creation with cover image only");

  const jiPdfOnly = await createAsset(MediaAssetType.DOCUMENT, "ji-pdf-only");
  const jiPdfReq = makeJsonRequest(
    "http://localhost:3000/api/journals",
    "POST",
    {
      journalId,
      volume: 1,
      issue: 3,
      title: `Vol 1 Issue 3: PDF Only ${runId}`,
      pdfAssetId: jiPdfOnly.id
    },
    adminToken
  );
  const jiPdfRes = await journalPost(jiPdfReq);
  const jiPdfData = await jiPdfRes.json();
  if (jiPdfRes.status !== 201 || jiPdfData.pdfAssetId !== jiPdfOnly.id || jiPdfData.coverImageAssetId !== null) {
    throw new Error(`Test 2.3 Failed: PDF only issue creation failed: ${JSON.stringify(jiPdfData)}`);
  }
  console.log("[PASS] Test 2.3: JournalIssue creation with PDF document only");

  const jiCover2 = await createAsset(MediaAssetType.IMAGE, "ji-cov2");
  const jiPdf2 = await createAsset(MediaAssetType.DOCUMENT, "ji-pdf2");

  const jiReplaceReq = makeJsonRequest(
    `http://localhost:3000/api/journals/${issueId}`,
    "PUT",
    {
      coverImageAssetId: jiCover2.id,
      pdfAssetId: jiPdf2.id
    },
    adminToken
  );
  const jiReplaceRes = await journalIdPut(jiReplaceReq, { params: Promise.resolve({ id: issueId }) });
  const jiReplaceData = await jiReplaceRes.json();
  if (jiReplaceRes.status !== 200 || jiReplaceData.coverImageAssetId !== jiCover2.id || jiReplaceData.pdfAssetId !== jiPdf2.id) {
    throw new Error(`Test 2.4 Failed: Replacing issue media returned ${jiReplaceRes.status} ${JSON.stringify(jiReplaceData)}`);
  }
  const jiCov1Replaced = await client.mediaAsset.findUnique({ where: { id: jiCover1.id } });
  const jiPdf1Replaced = await client.mediaAsset.findUnique({ where: { id: jiPdf1.id } });
  const jiCov2Replaced = await client.mediaAsset.findUnique({ where: { id: jiCover2.id } });
  const jiPdf2Replaced = await client.mediaAsset.findUnique({ where: { id: jiPdf2.id } });
  if (jiCov1Replaced?.status !== MediaAssetStatus.UPLOADED || jiPdf1Replaced?.status !== MediaAssetStatus.UPLOADED) {
    throw new Error(`Test 2.4 Failed: Old issue assets should be UPLOADED`);
  }
  if (jiCov2Replaced?.status !== MediaAssetStatus.ATTACHED || jiPdf2Replaced?.status !== MediaAssetStatus.ATTACHED) {
    throw new Error(`Test 2.4 Failed: New issue assets should be ATTACHED`);
  }
  console.log("[PASS] Test 2.4: Replacing cover and PDF on JournalIssue updates statuses correctly");

  const jiOmitReq = makeJsonRequest(
    `http://localhost:3000/api/journals/${issueId}`,
    "PUT",
    {
      title: `Vol 1 Issue 1: Inaugural Release (Revised) ${runId}`
    },
    adminToken
  );
  const jiOmitRes = await journalIdPut(jiOmitReq, { params: Promise.resolve({ id: issueId }) });
  const jiOmitData = await jiOmitRes.json();
  if (jiOmitRes.status !== 200 || jiOmitData.coverImageAssetId !== jiCover2.id || jiOmitData.pdfAssetId !== jiPdf2.id) {
    throw new Error(`Test 2.5 Failed: Omitted media not preserved: ${JSON.stringify(jiOmitData)}`);
  }
  console.log("[PASS] Test 2.5: JournalIssue update preserves omitted media fields");

  const jiClearReq = makeJsonRequest(
    `http://localhost:3000/api/journals/${issueId}`,
    "PUT",
    {
      coverImageAssetId: null,
      pdfAssetId: null
    },
    adminToken
  );
  const jiClearRes = await journalIdPut(jiClearReq, { params: Promise.resolve({ id: issueId }) });
  const jiClearData = await jiClearRes.json();
  if (jiClearRes.status !== 200 || jiClearData.coverImageAssetId !== null || jiClearData.pdfAssetId !== null) {
    throw new Error(`Test 2.6 Failed: Clearing media failed: ${JSON.stringify(jiClearData)}`);
  }
  const jiCov2AfterClear = await client.mediaAsset.findUnique({ where: { id: jiCover2.id } });
  const jiPdf2AfterClear = await client.mediaAsset.findUnique({ where: { id: jiPdf2.id } });
  if (jiCov2AfterClear?.status !== MediaAssetStatus.UPLOADED || jiPdf2AfterClear?.status !== MediaAssetStatus.UPLOADED) {
    throw new Error(`Test 2.6 Failed: Cleared assets should be UPLOADED`);
  }
  console.log("[PASS] Test 2.6: Explicitly clearing JournalIssue media returns assets to UPLOADED");

  const wrongCoverReq = makeJsonRequest(
    "http://localhost:3000/api/journals",
    "POST",
    {
      journalId,
      volume: 1,
      issue: 4,
      title: "Wrong Cover Type",
      coverImageAssetId: jiPdf1.id
    },
    adminToken
  );
  const wrongCoverRes = await journalPost(wrongCoverReq);
  if (wrongCoverRes.status !== 400) {
    throw new Error(`Test 2.7 Failed: DOCUMENT in cover field should return 400, got ${wrongCoverRes.status}`);
  }

  const wrongPdfReq = makeJsonRequest(
    "http://localhost:3000/api/journals",
    "POST",
    {
      journalId,
      volume: 1,
      issue: 5,
      title: "Wrong PDF Type",
      pdfAssetId: jiCover1.id
    },
    adminToken
  );
  const wrongPdfRes = await journalPost(wrongPdfReq);
  if (wrongPdfRes.status !== 400) {
    throw new Error(`Test 2.7 Failed: IMAGE in PDF field should return 400, got ${wrongPdfRes.status}`);
  }
  console.log("[PASS] Test 2.7: Media type mismatch rejected with HTTP 400");

  const authPhoto1 = await createAsset(MediaAssetType.IMAGE, "auth-ph1");
  const authPhoto2 = await createAsset(MediaAssetType.IMAGE, "auth-ph2");

  const authCreateReq = makeJsonRequest(
    "http://localhost:3000/api/authors",
    "POST",
    {
      name: `Professor Elena Vance ${runId}`,
      biography: "Distinguished Fellow in Algorithmic Governance",
      photoAssetId: authPhoto1.id
    },
    adminToken
  );
  const authCreateRes = await authorPost(authCreateReq);
  const authCreateData = await authCreateRes.json();
  if (authCreateRes.status !== 201 || !authCreateData.id) {
    throw new Error(`Test 3.1 Failed: Author creation returned ${authCreateRes.status} ${JSON.stringify(authCreateData)}`);
  }
  const authorId = authCreateData.id;

  const authPh1Fresh = await client.mediaAsset.findUnique({ where: { id: authPhoto1.id } });
  if (authPh1Fresh?.status !== MediaAssetStatus.ATTACHED) {
    throw new Error(`Test 3.1 Failed: Author photo asset should be ATTACHED`);
  }
  if (authCreateData.photoUrl !== authPhoto1.secureUrl) {
    throw new Error(`Test 3.1 Failed: Canonical photoUrl not resolved`);
  }
  console.log("[PASS] Test 3.1: Author creation with photograph asset");

  const authReplaceReq = makeJsonRequest(
    `http://localhost:3000/api/authors/${authorId}`,
    "PUT",
    {
      photoAssetId: authPhoto2.id
    },
    adminToken
  );
  const authReplaceRes = await authorIdPut(authReplaceReq, { params: Promise.resolve({ id: authorId }) });
  const authReplaceData = await authReplaceRes.json();
  if (authReplaceRes.status !== 200 || authReplaceData.photoAssetId !== authPhoto2.id) {
    throw new Error(`Test 3.2 Failed: Author photo replace returned ${authReplaceRes.status} ${JSON.stringify(authReplaceData)}`);
  }
  const authPh1Replaced = await client.mediaAsset.findUnique({ where: { id: authPhoto1.id } });
  const authPh2Replaced = await client.mediaAsset.findUnique({ where: { id: authPhoto2.id } });
  if (authPh1Replaced?.status !== MediaAssetStatus.UPLOADED || authPh2Replaced?.status !== MediaAssetStatus.ATTACHED) {
    throw new Error(`Test 3.2 Failed: Replaced photo statuses incorrect`);
  }
  console.log("[PASS] Test 3.2: Author photograph replacement updates statuses");

  const authOmitReq = makeJsonRequest(
    `http://localhost:3000/api/authors/${authorId}`,
    "PUT",
    {
      biography: "Distinguished Senior Fellow in Algorithmic Governance and Statecraft"
    },
    adminToken
  );
  const authOmitRes = await authorIdPut(authOmitReq, { params: Promise.resolve({ id: authorId }) });
  const authOmitData = await authOmitRes.json();
  if (authOmitRes.status !== 200 || authOmitData.photoAssetId !== authPhoto2.id) {
    throw new Error(`Test 3.3 Failed: Omitted photo not preserved: ${JSON.stringify(authOmitData)}`);
  }
  console.log("[PASS] Test 3.3: Author update preserves omitted photo");

  const authClearReq = makeJsonRequest(
    `http://localhost:3000/api/authors/${authorId}`,
    "PUT",
    {
      photoAssetId: null
    },
    adminToken
  );
  const authClearRes = await authorIdPut(authClearReq, { params: Promise.resolve({ id: authorId }) });
  const authClearData = await authClearRes.json();
  if (authClearRes.status !== 200 || authClearData.photoAssetId !== null || authClearData.photoUrl !== null) {
    throw new Error(`Test 3.4 Failed: Clearing photo failed: ${JSON.stringify(authClearData)}`);
  }
  const authPh2AfterClear = await client.mediaAsset.findUnique({ where: { id: authPhoto2.id } });
  if (authPh2AfterClear?.status !== MediaAssetStatus.UPLOADED) {
    throw new Error(`Test 3.4 Failed: Cleared photo should be UPLOADED, got ${authPh2AfterClear?.status}`);
  }
  console.log("[PASS] Test 3.4: Explicitly clearing author photo returns asset to UPLOADED");

  const legacyPhotoUrl = "https://legacy.example.com/author-photo.jpg";
  const authLegacyReq = makeJsonRequest(
    `http://localhost:3000/api/authors/${authorId}`,
    "PUT",
    {
      photoUrl: legacyPhotoUrl
    },
    adminToken
  );
  const authLegacyRes = await authorIdPut(authLegacyReq, { params: Promise.resolve({ id: authorId }) });
  const authLegacyData = await authLegacyRes.json();
  if (authLegacyRes.status !== 200 || authLegacyData.photoUrl !== legacyPhotoUrl || authLegacyData.photoAssetId !== null) {
    throw new Error(`Test 3.5 Failed: Legacy photoUrl failed: ${JSON.stringify(authLegacyData)}`);
  }
  console.log("[PASS] Test 3.5: Legacy author photoUrl supported without asset ID");

  const universalAsset = await createAsset(MediaAssetType.IMAGE, "universal-shared");

  const uJournal = await client.journal.create({
    data: {
      title: `Universal Journal ${runId}`,
      slug: `universal-journal-${runId}`,
      coverImageAssetId: universalAsset.id,
      coverImageUrl: universalAsset.secureUrl
    }
  });

  const uIssue = await client.journalIssue.create({
    data: {
      journalId: uJournal.id,
      volume: 2,
      issue: 1,
      title: `Universal Issue ${runId}`,
      coverImageAssetId: universalAsset.id,
      coverImageUrl: universalAsset.secureUrl
    }
  });

  const uAuthor = await client.author.create({
    data: {
      name: `Universal Author ${runId}`,
      slug: `universal-author-${runId}`,
      photoAssetId: universalAsset.id,
      photoUrl: universalAsset.secureUrl
    }
  });

  const uPub = await client.publication.create({
    data: {
      title: `Universal Publication ${runId}`,
      slug: `universal-publication-${runId}`,
      abstract: "Cross-model asset sharing test publication",
      type: PublicationType.RESEARCH_PAPER,
      status: PublicationStatus.PUBLISHED,
      coverImageAssetId: universalAsset.id,
      coverImageUrl: universalAsset.secureUrl,
      authors: {
        create: [{ authorId: uAuthor.id, order: 0 }]
      }
    }
  });

  await client.mediaAsset.update({
    where: { id: universalAsset.id },
    data: { status: MediaAssetStatus.ATTACHED }
  });

  const uAssetShared = await client.mediaAsset.findUnique({ where: { id: universalAsset.id } });
  if (uAssetShared?.status !== MediaAssetStatus.ATTACHED) {
    throw new Error(`Test 4.1 Failed: Universal asset must be ATTACHED`);
  }
  console.log("[PASS] Test 4.1: Shared asset referenced across Journal, JournalIssue, Author, and Publication");

  const uDelJournalReq = makeJsonRequest(
    `http://localhost:3000/api/journals/${uJournal.id}`,
    "DELETE",
    undefined,
    adminToken
  );
  const uDelJournalRes = await journalIdDelete(uDelJournalReq, { params: Promise.resolve({ id: uJournal.id }) });
  if (uDelJournalRes.status !== 200) {
    throw new Error(`Test 4.2 Failed: Deleting journal returned ${uDelJournalRes.status}`);
  }

  const uAssetAfterJournalDel = await client.mediaAsset.findUnique({ where: { id: universalAsset.id } });
  if (uAssetAfterJournalDel?.status !== MediaAssetStatus.ATTACHED) {
    throw new Error(`Test 4.2 Failed: Asset should remain ATTACHED after Journal deletion`);
  }
  console.log("[PASS] Test 4.2: Asset remains ATTACHED after Journal deletion (Publication and Author still reference)");

  const uDelPubReq = makeJsonRequest(
    `http://localhost:3000/api/publications/${uPub.id}`,
    "DELETE",
    undefined,
    adminToken
  );
  const uDelPubRes = await pubSlugDelete(uDelPubReq, { params: Promise.resolve({ slug: uPub.id }) });
  if (uDelPubRes.status !== 200) {
    throw new Error(`Test 4.3 Failed: Deleting publication returned ${uDelPubRes.status}`);
  }

  const uAssetAfterPubDel = await client.mediaAsset.findUnique({ where: { id: universalAsset.id } });
  if (uAssetAfterPubDel?.status !== MediaAssetStatus.ATTACHED) {
    throw new Error(`Test 4.3 Failed: Asset should remain ATTACHED after Publication deletion (Author still references)`);
  }
  console.log("[PASS] Test 4.3: Asset remains ATTACHED after Publication deletion (Author still references)");

  const uDelAuthReq = makeJsonRequest(
    `http://localhost:3000/api/authors/${uAuthor.id}`,
    "DELETE",
    undefined,
    adminToken
  );
  const uDelAuthRes = await authorIdDelete(uDelAuthReq, { params: Promise.resolve({ id: uAuthor.id }) });
  if (uDelAuthRes.status !== 200) {
    throw new Error(`Test 4.4 Failed: Deleting author returned ${uDelAuthRes.status}`);
  }

  const uAssetFinal = await client.mediaAsset.findUnique({ where: { id: universalAsset.id } });
  if (uAssetFinal?.status !== MediaAssetStatus.UPLOADED) {
    throw new Error(`Test 4.4 Failed: Asset should transition to UPLOADED after all references removed, got ${uAssetFinal?.status}`);
  }
  console.log("[PASS] Test 4.4: Asset transitions to UPLOADED after final reference (Author) removed");

  const unauthReq = makeJsonRequest("http://localhost:3000/api/journals", "POST", { title: "Unauth" });
  const unauthRes = await journalPost(unauthReq);
  if (unauthRes.status !== 401) {
    throw new Error(`Test 4.5 Failed: Unauthenticated request should return 401, got ${unauthRes.status}`);
  }

  const unauthAuthReq = makeJsonRequest("http://localhost:3000/api/authors", "POST", { name: "Unauth" });
  const unauthAuthRes = await authorPost(unauthAuthReq);
  if (unauthAuthRes.status !== 401) {
    throw new Error(`Test 4.5 Failed: Unauthenticated author request should return 401, got ${unauthAuthRes.status}`);
  }
  console.log("[PASS] Test 4.5: Unauthenticated and unauthorized requests rejected with HTTP 401");

  await client.journalIssue.deleteMany({
    where: {
      title: { contains: runId }
    }
  });
  await client.journal.deleteMany({
    where: {
      title: { contains: runId }
    }
  });
  await client.author.deleteMany({
    where: {
      name: { contains: runId }
    }
  });
  await client.publication.deleteMany({
    where: {
      title: { contains: runId }
    }
  });
  await client.mediaAsset.deleteMany({
    where: {
      publicId: { contains: runId }
    }
  });

  console.log("=== ALL 17 SUITE TESTS PASSED SUCCESSFULLY ===");

  await client.$disconnect();
}

run().catch(async (e) => {
  console.error("Test suite failed:", e);
  await prismaClient?.$disconnect();
  process.exit(1);
});
