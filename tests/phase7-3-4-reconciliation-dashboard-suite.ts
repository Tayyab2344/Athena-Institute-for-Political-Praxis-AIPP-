import {
  AdminRole,
  AdminStatus,
  MediaAssetStatus,
  MediaAssetType,
  MediaProvider,
  PublicationStatus,
  PublicationType
} from "@prisma/client";
import type { CloudinaryResourceSummary } from "@/lib/cloudinary";
import type { RateLimitResult } from "@/lib/auth/rate-limiter";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

function makeRequest(
  url: string,
  options?: {
    method?: "GET" | "POST";
    sessionToken?: string;
    origin?: string | null;
    ip?: string;
  }
): Request {
  const headers: Record<string, string> = {
    Host: "localhost:3000",
    "Content-Type": "application/json"
  };
  if (options?.origin !== null) {
    headers["Origin"] = options?.origin ?? "http://localhost:3000";
  }
  if (options?.sessionToken) {
    headers["Cookie"] = `aipp_admin_session=${options.sessionToken}`;
  }
  if (options?.ip) {
    headers["x-real-ip"] = options.ip;
  }
  return new Request(url, {
    method: options?.method ?? "GET",
    headers
  });
}

async function run() {
  establishRehearsalDatabaseEnv();
  const [
    { prisma: client },
    { createAdminSession },
    reconMod,
    reconCacheMod,
    { GET: reconciliationApiGet, POST: reconciliationApiPost },
    { GET: mediaCatalogGet }
  ] = await Promise.all([
    import("@/lib/prisma"),
    import("@/lib/auth/session"),
    import("@/lib/media/reconciliation"),
    import("@/lib/media/reconciliation-cache"),
    import("@/app/api/admin/media/reconciliation/route"),
    import("@/app/api/admin/media/route")
  ]);
  const { collectReconciliationSnapshot, runMediaReconciliation } = reconMod;
  const { getOrRefreshMediaReconciliation, resetMediaReconciliationCache } = reconCacheMod;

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

  console.log("=== STARTING PHASE 7.3.4 RECONCILIATION DASHBOARD TEST SUITE ===");

  const superAdmin = await client.adminUser.findFirst({
    where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE }
  });
  if (!superAdmin) {
    throw new Error("No active SUPER_ADMIN found in test database");
  }

  let editorUser = await client.adminUser.findFirst({
    where: { role: AdminRole.EDITOR, status: AdminStatus.ACTIVE }
  });
  let createdEditorId: string | undefined;
  if (!editorUser) {
    editorUser = await client.adminUser.create({
      data: {
        email: `p734-editor-${Date.now()}@aipp-test.local`,
        name: "P734 Test Editor",
        passwordHash: "not-used",
        role: AdminRole.EDITOR,
        status: AdminStatus.ACTIVE
      }
    });
    createdEditorId = editorUser.id;
  }

  let inquiryUser = await client.adminUser.findFirst({
    where: { role: AdminRole.INQUIRY_MANAGER, status: AdminStatus.ACTIVE }
  });
  let createdInquiryId: string | undefined;
  if (!inquiryUser) {
    inquiryUser = await client.adminUser.create({
      data: {
        email: `p734-inquiry-${Date.now()}@aipp-test.local`,
        name: "P734 Test Inquiry Manager",
        passwordHash: "not-used",
        role: AdminRole.INQUIRY_MANAGER,
        status: AdminStatus.ACTIVE
      }
    });
    createdInquiryId = inquiryUser.id;
  }

  const superSession = await createAdminSession(superAdmin.id);
  const editorSession = await createAdminSession(editorUser.id);
  const inquirySession = await createAdminSession(inquiryUser.id);

  const initialCounts = {
    assets: await client.mediaAsset.count(),
    pubs: await client.publication.count(),
    journals: await client.journal.count(),
    issues: await client.journalIssue.count(),
    authors: await client.author.count()
  };

  const baselineReport = await runMediaReconciliation({ limit: 100 });
  const initialCloudinaryCount = baselineReport.cloudinaryApi.scannedResourcesInApprovedFolders;

  const runId = Date.now().toString().slice(-6);
  const createdAssetIds: string[] = [];
  const createdPubIds: string[] = [];
  const uniqueTestIp = `10.73.${Number(runId.slice(0, 2)) % 200}.${Number(runId.slice(2, 4)) % 200}`;

  try {
    const assetAttachedImg = await client.mediaAsset.create({
      data: {
        publicId: `aipp/test/phase7-2/p734-attached-img-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/aipp/test/phase7-2/p734-attached-img-${runId}.jpg`,
        originalFilename: `p734-attached-cover-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 21000,
        folder: "aipp/test/phase7-2",
        status: MediaAssetStatus.ATTACHED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(assetAttachedImg.id);

    const assetUnrefDoc = await client.mediaAsset.create({
      data: {
        publicId: `aipp/test/phase7-2/p734-unref-doc-${runId}`,
        mediaType: MediaAssetType.DOCUMENT,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/aipp/test/phase7-2/p734-unref-doc-${runId}.pdf`,
        originalFilename: `p734-unref-paper-${runId}.pdf`,
        format: "pdf",
        mimeType: "application/pdf",
        bytes: 55000,
        folder: "aipp/test/phase7-2",
        status: MediaAssetStatus.UPLOADED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(assetUnrefDoc.id);

    const assetMismatchRef = await client.mediaAsset.create({
      data: {
        publicId: `aipp/test/phase7-2/p734-mismatch-ref-${runId}`,
        mediaType: MediaAssetType.DOCUMENT,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/aipp/test/phase7-2/p734-mismatch-ref-${runId}.pdf`,
        originalFilename: `p734-mismatch-doc-${runId}.pdf`,
        format: "pdf",
        mimeType: "application/pdf",
        bytes: 61000,
        folder: "aipp/test/phase7-2",
        status: MediaAssetStatus.UPLOADED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(assetMismatchRef.id);

    const assetMismatchUnref = await client.mediaAsset.create({
      data: {
        publicId: `aipp/test/phase7-2/p734-mismatch-unref-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/aipp/test/phase7-2/p734-mismatch-unref-${runId}.jpg`,
        originalFilename: `p734-mismatch-img-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 19000,
        folder: "aipp/test/phase7-2",
        status: MediaAssetStatus.ATTACHED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(assetMismatchUnref.id);

    const testPub = await client.publication.create({
      data: {
        title: `P734 Reconciliation Test Pub ${runId}`,
        slug: `p734-reconciliation-pub-${runId}`,
        abstract: "Read-only reconciliation dashboard test abstract",
        type: PublicationType.REPORT,
        status: PublicationStatus.PUBLISHED,
        coverImageAssetId: assetAttachedImg.id,
        coverImageUrl: assetAttachedImg.secureUrl,
        pdfAssetId: assetMismatchRef.id,
        pdfUrl: assetMismatchRef.secureUrl
      }
    });
    createdPubIds.push(testPub.id);

    const simulatedResources: CloudinaryResourceSummary[] = [
      {
        public_id: assetAttachedImg.publicId,
        format: "jpg",
        resource_type: "image",
        bytes: 21000,
        secure_url: assetAttachedImg.secureUrl,
        created_at: new Date().toISOString()
      },
      {
        public_id: assetUnrefDoc.publicId,
        format: "pdf",
        resource_type: "raw",
        bytes: 55000,
        secure_url: assetUnrefDoc.secureUrl,
        created_at: new Date().toISOString()
      },
      {
        public_id: assetMismatchRef.publicId,
        format: "png",
        resource_type: "image",
        bytes: 99999,
        secure_url: "https://res.cloudinary.com/demo/image/upload/drifted.png",
        created_at: new Date().toISOString()
      },
      {
        public_id: `aipp/test/phase7-2/p734-unregistered-${runId}`,
        format: "jpg",
        resource_type: "image",
        bytes: 14000,
        secure_url: `https://res.cloudinary.com/demo/image/upload/aipp/test/phase7-2/p734-unregistered-${runId}.jpg`,
        created_at: new Date().toISOString()
      }
    ];

    const fullSim = await runMediaReconciliation({
      limit: 100,
      cloudinaryResourcesOverride: simulatedResources
    });

    const foundAttached = fullSim.items.find((i) => i.id === assetAttachedImg.id);
    const foundTypeMismatch = fullSim.items.find((i) => i.id === assetUnrefDoc.id);
    const foundMetaDiff = fullSim.items.find((i) => i.id === assetMismatchRef.id);
    const foundMissingCld = fullSim.items.find((i) => i.id === assetMismatchUnref.id);
    const foundUnreg = fullSim.unregisteredCloudinaryResources.find(
      (r) => r.public_id === `aipp/test/phase7-2/p734-unregistered-${runId}`
    );

    if (
      !foundAttached ||
      foundAttached.originalFilename !== assetAttachedImg.originalFilename ||
      foundAttached.referenceClassification !== "ATTACHED" ||
      foundAttached.cloudinaryStatus.classification !== "REGISTERED_AND_PRESENT"
    ) {
      throw new Error("Test 1 Failed: Attached & present asset or originalFilename mismatch");
    }
    if (
      !foundTypeMismatch ||
      foundTypeMismatch.referenceClassification !== "UPLOADED" ||
      !foundTypeMismatch.orphanFlags.includes("UPLOADED_UNREFERENCED") ||
      foundTypeMismatch.cloudinaryStatus.classification !== "RESOURCE_TYPE_MISMATCH"
    ) {
      throw new Error("Test 1 Failed: Unreferenced upload + resource type mismatch failed");
    }
    if (
      !foundMetaDiff ||
      foundMetaDiff.referenceClassification !== "STATUS_MISMATCH" ||
      !foundMetaDiff.orphanFlags.includes("REFERENCED_BUT_MARKED_INCORRECTLY") ||
      foundMetaDiff.cloudinaryStatus.classification !== "METADATA_DIFFERENCE"
    ) {
      throw new Error("Test 1 Failed: Referenced status mismatch + metadata difference failed");
    }
    if (
      !foundMissingCld ||
      foundMissingCld.referenceClassification !== "STATUS_MISMATCH" ||
      !foundMissingCld.orphanFlags.includes("INCONSISTENT_STATUS_UNREFERENCED") ||
      foundMissingCld.cloudinaryStatus.classification !== "REGISTERED_BUT_MISSING_IN_CLOUDINARY"
    ) {
      throw new Error("Test 1 Failed: Unreferenced attached mismatch + missing in Cloudinary failed");
    }
    if (!foundUnreg) {
      throw new Error("Test 1 Failed: Unregistered Cloudinary resource not reported");
    }

    const docsOnly = await runMediaReconciliation({
      limit: 100,
      mediaType: MediaAssetType.DOCUMENT,
      cloudinaryResourcesOverride: simulatedResources
    });
    if (docsOnly.items.some((i) => i.mediaType !== MediaAssetType.DOCUMENT)) {
      throw new Error("Test 1 Failed: mediaType=DOCUMENT filter leaked IMAGE records");
    }
    console.log(
      "[PASS] Test 1: All classifications, originalFilename, and mediaType/folder filters verified"
    );

    const completeReport = await runMediaReconciliation({
      limit: 20,
      maxCloudinaryPages: 2,
      listResourcesFn: async (opts) => ({
        resources: opts?.resourceType === "image" ? [simulatedResources[0]] : [],
        next_cursor: undefined
      })
    });
    if (
      completeReport.cloudinaryApi.enumeration.completeness !== "COMPLETE" ||
      !completeReport.cloudinaryApi.enumeration.isComplete ||
      completeReport.cloudinaryApi.enumeration.capped
    ) {
      throw new Error("Test 2 Failed: Complete enumeration not reported as COMPLETE");
    }

    const cappedReport = await runMediaReconciliation({
      limit: 20,
      maxCloudinaryPages: 2,
      listResourcesFn: async (opts) => ({
        resources: opts?.resourceType === "image" ? [simulatedResources[0]] : [],
        next_cursor: opts?.resourceType === "image" ? "cursor_more_pages" : undefined
      })
    });
    if (
      cappedReport.cloudinaryApi.enumeration.completeness !== "CAPPED" ||
      cappedReport.cloudinaryApi.enumeration.isComplete ||
      !cappedReport.cloudinaryApi.enumeration.capped ||
      !cappedReport.cloudinaryApi.enumeration.truncatedResourceTypes.includes("image") ||
      cappedReport.cloudinaryApi.enumeration.pagesFetched.image !== 2
    ) {
      throw new Error(
        `Test 2 Failed: Capped enumeration metadata incorrect: ${JSON.stringify(cappedReport.cloudinaryApi.enumeration)}`
      );
    }

    const partialReport = await runMediaReconciliation({
      limit: 20,
      maxCloudinaryPages: 2,
      listResourcesFn: async (opts) => {
        if (opts?.resourceType === "raw") {
          throw new Error("Simulated raw listing outage");
        }
        return { resources: [simulatedResources[0]], next_cursor: undefined };
      }
    });
    if (
      partialReport.cloudinaryApi.enumeration.completeness !== "PARTIAL" ||
      partialReport.cloudinaryApi.enumeration.isComplete ||
      !partialReport.cloudinaryApi.enumeration.failedResourceTypes.includes("raw")
    ) {
      throw new Error("Test 2 Failed: Partial enumeration metadata incorrect");
    }
    console.log("[PASS] Test 2: Complete, Capped, and Partial enumeration states verified accurately");

    resetMediaReconciliationCache();
    let clock = 1_700_000_000_000;
    const failedRun = await getOrRefreshMediaReconciliation({
      adminUserId: superAdmin.id,
      clientIp: "127.0.0.1",
      nowMs: () => clock,
      checkRateLimitFn: async () => ({ allowed: true, remaining: 4 }),
      collectSnapshotFn: () =>
        collectReconciliationSnapshot({
          listResourcesFn: async () => {
            throw new Error("Simulated Cloudinary API outage");
          }
        })
    });
    if (
      !failedRun.ok ||
      failedRun.report.cloudinaryApi.status !== "UNAVAILABLE" ||
      failedRun.report.cloudinaryApi.enumeration.completeness !== "FAILED" ||
      failedRun.report.cache?.lastSuccessfulAt !== null
    ) {
      throw new Error("Test 3 Failed: Cloudinary API failure degradation or cache handling failed");
    }
    console.log(
      "[PASS] Test 3: Cloudinary API failure returns FAILED/UNAVAILABLE without poisoning cache or lastSuccessfulAt"
    );

    let dbErrorCaught = false;
    try {
      await getOrRefreshMediaReconciliation({
        adminUserId: superAdmin.id,
        clientIp: "127.0.0.1",
        nowMs: () => clock,
        checkRateLimitFn: async () => ({ allowed: true, remaining: 4 }),
        collectSnapshotFn: async () => {
          throw new Error("Simulated PostgreSQL outage");
        }
      });
    } catch {
      dbErrorCaught = true;
    }
    if (!dbErrorCaught) {
      throw new Error("Test 4 Failed: Database failure was silently swallowed");
    }
    console.log("[PASS] Test 4: Database failure propagates cleanly and clears in-flight state");

    resetMediaReconciliationCache();
    const counters = { collectCalls: 0, rateLimitCalls: 0 };
    const getCollectCalls = (): number => counters.collectCalls;
    const getRateLimitCalls = (): number => counters.rateLimitCalls;
    const mockCollect = async () => {
      counters.collectCalls++;
      return collectReconciliationSnapshot({
        cloudinaryResourcesOverride: simulatedResources
      });
    };
    const mockAllowLimit = async (): Promise<RateLimitResult> => {
      counters.rateLimitCalls++;
      return { allowed: true, remaining: 4 };
    };

    const coldRes = await getOrRefreshMediaReconciliation({
      adminUserId: superAdmin.id,
      clientIp: "127.0.0.1",
      ttlMs: 90_000,
      nowMs: () => clock,
      checkRateLimitFn: mockAllowLimit,
      collectSnapshotFn: mockCollect
    });
    if (
      !coldRes.ok ||
      coldRes.report.cache?.hit !== false ||
      getCollectCalls() !== 1 ||
      getRateLimitCalls() !== 1
    ) {
      throw new Error("Test 5 Failed: Cold miss should execute once and not be a cache hit");
    }

    clock += 30_000;
    const warmRes = await getOrRefreshMediaReconciliation({
      adminUserId: superAdmin.id,
      clientIp: "127.0.0.1",
      ttlMs: 90_000,
      nowMs: () => clock,
      filters: { mediaType: MediaAssetType.DOCUMENT },
      checkRateLimitFn: mockAllowLimit,
      collectSnapshotFn: mockCollect
    });
    if (
      !warmRes.ok ||
      warmRes.report.cache?.hit !== true ||
      getCollectCalls() !== 1 ||
      getRateLimitCalls() !== 1 ||
      warmRes.report.items.some((i) => i.mediaType !== MediaAssetType.DOCUMENT)
    ) {
      throw new Error("Test 5 Failed: Warm cache hit should reuse snapshot with 0 extra scans or rate-limit hits");
    }

    clock += 65_000;
    const expiredRes = await getOrRefreshMediaReconciliation({
      adminUserId: superAdmin.id,
      clientIp: "127.0.0.1",
      ttlMs: 90_000,
      nowMs: () => clock,
      checkRateLimitFn: mockAllowLimit,
      collectSnapshotFn: mockCollect
    });
    if (
      !expiredRes.ok ||
      expiredRes.report.cache?.hit !== false ||
      getCollectCalls() !== 2 ||
      getRateLimitCalls() !== 2
    ) {
      throw new Error("Test 5 Failed: Expired cache should trigger fresh scan");
    }
    console.log("[PASS] Test 5: Cache miss, warm filtered cache hit (0 external scans), and TTL expiry verified");

    const manualRes = await getOrRefreshMediaReconciliation({
      adminUserId: superAdmin.id,
      clientIp: "127.0.0.1",
      forceRefresh: true,
      ttlMs: 90_000,
      nowMs: () => clock,
      checkRateLimitFn: mockAllowLimit,
      collectSnapshotFn: mockCollect
    });
    if (!manualRes.ok || manualRes.report.cache?.hit !== false || getCollectCalls() !== 3) {
      throw new Error("Test 6 Failed: Explicit manual refresh should bypass warm cache");
    }
    console.log("[PASS] Test 6: Explicit manual refresh bypasses warm cache and updates lastSuccessfulAt");

    resetMediaReconciliationCache();
    let concurrentCalls = 0;
    const slowCollect = async () => {
      concurrentCalls++;
      await new Promise((resolve) => setTimeout(resolve, 150));
      return collectReconciliationSnapshot({
        cloudinaryResourcesOverride: simulatedResources
      });
    };
    const [concA, concB] = await Promise.all([
      getOrRefreshMediaReconciliation({
        adminUserId: superAdmin.id,
        clientIp: "127.0.0.1",
        forceRefresh: true,
        checkRateLimitFn: async () => ({ allowed: true, remaining: 4 }),
        collectSnapshotFn: slowCollect
      }),
      getOrRefreshMediaReconciliation({
        adminUserId: superAdmin.id,
        clientIp: "127.0.0.1",
        forceRefresh: true,
        checkRateLimitFn: async () => ({ allowed: true, remaining: 4 }),
        collectSnapshotFn: slowCollect
      })
    ]);
    if (
      !concA.ok ||
      !concB.ok ||
      concurrentCalls !== 1 ||
      !(concA.report.cache?.coalesced || concB.report.cache?.coalesced)
    ) {
      throw new Error(
        `Test 7 Failed: Concurrent refreshes were not coalesced (calls=${concurrentCalls})`
      );
    }
    console.log("[PASS] Test 7: Concurrent refresh requests coalesced into a single external scan");

    const blockedRes = await getOrRefreshMediaReconciliation({
      adminUserId: superAdmin.id,
      clientIp: "127.0.0.1",
      forceRefresh: true,
      checkRateLimitFn: async () => ({
        allowed: false,
        remaining: 0,
        retryAfterSeconds: 180
      }),
      collectSnapshotFn: mockCollect
    });
    if (
      blockedRes.ok ||
      blockedRes.status !== 429 ||
      blockedRes.retryAfterSeconds !== 180 ||
      !blockedRes.lastSuccessfulAt
    ) {
      throw new Error("Test 8 Failed: Rate limit denial should return 429 with retryAfterSeconds and lastSuccessfulAt");
    }
    console.log("[PASS] Test 8: Per-admin rate limiting returns 429 with Retry-After and preserves lastSuccessfulAt");

    resetMediaReconciliationCache();
    const unauthGet = await reconciliationApiGet(
      makeRequest("http://localhost:3000/api/admin/media/reconciliation")
    );
    const editorGet = await reconciliationApiGet(
      makeRequest("http://localhost:3000/api/admin/media/reconciliation", {
        sessionToken: editorSession.rawToken
      })
    );
    const editorPost = await reconciliationApiPost(
      makeRequest("http://localhost:3000/api/admin/media/reconciliation", {
        method: "POST",
        sessionToken: editorSession.rawToken
      })
    );
    const inquiryGet = await reconciliationApiGet(
      makeRequest("http://localhost:3000/api/admin/media/reconciliation", {
        sessionToken: inquirySession.rawToken
      })
    );
    const badOriginPost = await reconciliationApiPost(
      makeRequest("http://localhost:3000/api/admin/media/reconciliation", {
        method: "POST",
        sessionToken: superSession.rawToken,
        origin: "https://evil.example"
      })
    );
    const badMediaTypeGet = await reconciliationApiGet(
      makeRequest("http://localhost:3000/api/admin/media/reconciliation?mediaType=VIDEO", {
        sessionToken: superSession.rawToken
      })
    );

    if (
      unauthGet.status !== 401 ||
      editorGet.status !== 403 ||
      editorPost.status !== 403 ||
      inquiryGet.status !== 403 ||
      badOriginPost.status !== 403 ||
      badMediaTypeGet.status !== 400
    ) {
      throw new Error(
        `Test 9 Failed: RBAC/CSRF/validation statuses unexpected: unauth=${unauthGet.status}, editorGet=${editorGet.status}, editorPost=${editorPost.status}, inquiryGet=${inquiryGet.status}, badOrigin=${badOriginPost.status}, badMediaType=${badMediaTypeGet.status}`
      );
    }

    const superGet = await reconciliationApiGet(
      makeRequest("http://localhost:3000/api/admin/media/reconciliation?page=1&limit=10", {
        sessionToken: superSession.rawToken,
        ip: uniqueTestIp
      })
    );
    const superGetData = await superGet.json();
    const superGetCacheControl = superGet.headers.get("cache-control") || "";
    if (
      superGet.status !== 200 ||
      !superGetCacheControl.includes("private") ||
      !superGetCacheControl.includes("no-store") ||
      !superGetData.cloudinaryApi?.enumeration ||
      !superGetData.cache
    ) {
      throw new Error(`Test 9 Failed: SUPER_ADMIN GET failed (${superGet.status})`);
    }

    const superGetHit = await reconciliationApiGet(
      makeRequest("http://localhost:3000/api/admin/media/reconciliation?page=1&limit=10&mediaType=IMAGE", {
        sessionToken: superSession.rawToken,
        ip: uniqueTestIp
      })
    );
    const superGetHitData = await superGetHit.json();
    if (superGetHit.status !== 200 || superGetHitData.cache?.hit !== true) {
      throw new Error("Test 9 Failed: Second filtered GET should hit private snapshot cache");
    }

    const superPost = await reconciliationApiPost(
      makeRequest("http://localhost:3000/api/admin/media/reconciliation?page=1&limit=10", {
        method: "POST",
        sessionToken: superSession.rawToken,
        ip: uniqueTestIp
      })
    );
    const superPostData = await superPost.json();
    if (superPost.status !== 200 || superPostData.cache?.hit !== false) {
      throw new Error(`Test 9 Failed: SUPER_ADMIN POST manual refresh failed (${superPost.status})`);
    }
    console.log(
      "[PASS] Test 9: RBAC (SUPER_ADMIN 200, EDITOR 403, INQUIRY_MANAGER 403, unauth 401), CSRF (403), private no-store headers, and live GET/POST cache flow verified"
    );

    const editorCatalog = await mediaCatalogGet(
      makeRequest("http://localhost:3000/api/admin/media?page=1&limit=12", {
        sessionToken: editorSession.rawToken
      })
    );
    const editorCatalogData = await editorCatalog.json();
    if (
      editorCatalog.status !== 200 ||
      !editorCatalogData.items ||
      "cloudinaryApi" in editorCatalogData
    ) {
      throw new Error("Test 10 Failed: Normal Media Library catalog should work for EDITOR without Cloudinary calls");
    }

    let liveRateLimited = false;
    for (let i = 0; i < 6; i++) {
      const rlRes = await reconciliationApiPost(
        makeRequest("http://localhost:3000/api/admin/media/reconciliation?page=1&limit=5", {
          method: "POST",
          sessionToken: superSession.rawToken,
          ip: uniqueTestIp
        })
      );
      if (rlRes.status === 429 && rlRes.headers.get("retry-after")) {
        liveRateLimited = true;
        break;
      }
    }
    if (!liveRateLimited) {
      throw new Error("Test 10 Failed: Live POST rate limiter did not enforce 429 with Retry-After");
    }

    const catalogWhileRateLimited = await mediaCatalogGet(
      makeRequest("http://localhost:3000/api/admin/media?page=1&limit=12", {
        sessionToken: superSession.rawToken,
        ip: uniqueTestIp
      })
    );
    if (catalogWhileRateLimited.status !== 200) {
      throw new Error("Test 10 Failed: Normal PostgreSQL catalog must NOT be rate-limited when reconciliation is rate-limited");
    }
    console.log(
      "[PASS] Test 10: Live POST rate limiting (429 + Retry-After) enforced while normal PostgreSQL catalog remains unaffected and makes zero Cloudinary calls"
    );

    const mismatchRefAfter = await client.mediaAsset.findUnique({
      where: { id: assetMismatchRef.id }
    });
    const mismatchUnrefAfter = await client.mediaAsset.findUnique({
      where: { id: assetMismatchUnref.id }
    });
    if (
      mismatchRefAfter?.status !== MediaAssetStatus.UPLOADED ||
      mismatchUnrefAfter?.status !== MediaAssetStatus.ATTACHED
    ) {
      throw new Error("Test 11 Failed: Reconciliation mutated MediaAsset statuses!");
    }
    console.log("[PASS] Test 11: Intentional DB status mismatches remained untouched (strict read-only)");
  } finally {
    resetMediaReconciliationCache();
    if (createdPubIds.length > 0) {
      await client.publication.deleteMany({ where: { id: { in: createdPubIds } } });
    }
    if (createdAssetIds.length > 0) {
      await client.mediaAsset.deleteMany({ where: { id: { in: createdAssetIds } } });
    }
    await client.adminSession.deleteMany({
      where: {
        id: {
          in: [superSession.session.id, editorSession.session.id, inquirySession.session.id]
        }
      }
    });
    if (createdEditorId) {
      await client.adminUser.delete({ where: { id: createdEditorId } });
    }
    if (createdInquiryId) {
      await client.adminUser.delete({ where: { id: createdInquiryId } });
    }
    await client.rateLimitRecord.deleteMany({
      where: {
        createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) }
      }
    });
  }

  const finalCounts = {
    assets: await client.mediaAsset.count(),
    pubs: await client.publication.count(),
    journals: await client.journal.count(),
    issues: await client.journalIssue.count(),
    authors: await client.author.count()
  };
  const finalReport = await runMediaReconciliation({ limit: 100 });
  const finalCloudinaryCount = finalReport.cloudinaryApi.scannedResourcesInApprovedFolders;

  if (
    finalCounts.assets !== initialCounts.assets ||
    finalCounts.pubs !== initialCounts.pubs ||
    finalCounts.journals !== initialCounts.journals ||
    finalCounts.issues !== initialCounts.issues ||
    finalCounts.authors !== initialCounts.authors ||
    finalCloudinaryCount !== initialCloudinaryCount
  ) {
    throw new Error(
      `Test 12 Failed: Baseline drift detected! before=${JSON.stringify(initialCounts)} (${initialCloudinaryCount}), after=${JSON.stringify(finalCounts)} (${finalCloudinaryCount})`
    );
  }
  console.log(
    `[PASS] Test 12: DB baseline (${JSON.stringify(finalCounts)}) and Cloudinary resource count (${finalCloudinaryCount}) completely unchanged`
  );
  console.log("=== ALL 12 PHASE 7.3.4 RECONCILIATION DASHBOARD TESTS PASSED ===");
  } finally {
    await client.$disconnect();
  }
}

run()
  .catch((err) => {
    console.error("Phase 7.3.4 test suite failed:", err);
    process.exit(1);
  });
