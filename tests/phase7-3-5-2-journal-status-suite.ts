import {
  AdminRole,
  AdminStatus,
  JournalStatus,
  MediaAssetStatus,
  MediaAssetType,
  MediaProvider
} from "@prisma/client";
import { establishRehearsalDatabaseEnv } from "../scripts/phase8-safety-guard";

function makeRequest(
  url: string,
  options?: {
    method?: "GET" | "POST" | "PUT" | "DELETE";
    body?: Record<string, unknown>;
    sessionToken?: string;
  }
): Request {
  const headers: Record<string, string> = {
    Host: "localhost:3000",
    Origin: "http://localhost:3000",
    "Content-Type": "application/json"
  };
  if (options?.sessionToken) {
    headers["Cookie"] = `aipp_admin_session=${options.sessionToken}`;
  }
  return new Request(url, {
    method: options?.method ?? "GET",
    headers,
    body: options?.body ? JSON.stringify(options.body) : undefined
  });
}

async function run() {
  establishRehearsalDatabaseEnv();
  const [
    { prisma: client },
    { createAdminSession },
    { GET: journalsGet, POST: journalsPost, PUT: journalsPut },
    { GET: journalIdGet, PUT: journalIdPut },
    { GET: nestedIssuesGet, POST: nestedIssuesPost },
    { GET: nestedIssueIdGet, PUT: nestedIssueIdPut },
    { GET: mediaDetailGet }
  ] = await Promise.all([
    import("@/lib/prisma"),
    import("@/lib/auth/session"),
    import("@/app/api/journals/route"),
    import("@/app/api/journals/[id]/route"),
    import("@/app/api/journals/[id]/issues/route"),
    import("@/app/api/journals/[id]/issues/[issueId]/route"),
    import("@/app/api/admin/media/[id]/route")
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

  console.log("=== STARTING PHASE 7.3.5.2 JOURNAL & ISSUE STATUS LIFECYCLE SUITE (20 TESTS) ===");

  const superAdmin = await client.adminUser.findFirstOrThrow({
    where: { role: AdminRole.SUPER_ADMIN, status: AdminStatus.ACTIVE }
  });

  let editorUser = await client.adminUser.findFirst({
    where: { role: AdminRole.EDITOR, status: AdminStatus.ACTIVE }
  });
  let createdEditorId: string | undefined;
  if (!editorUser) {
    editorUser = await client.adminUser.create({
      data: {
        email: `p7352-editor-${Date.now()}@aipp-test.local`,
        name: "P7352 Editor",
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
        email: `p7352-inquiry-${Date.now()}@aipp-test.local`,
        name: "P7352 Inquiry Mgr",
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

  const runId = Date.now().toString().slice(-6);
  const createdJournalIds: string[] = [];
  const createdAssetIds: string[] = [];

  try {
    const colDefaults = await client.$queryRaw<
      Array<{ table_name: string; column_default: string | null; is_nullable: string }>
    >`
      SELECT table_name, column_default, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name IN ('Journal', 'JournalIssue')
        AND column_name = 'status'
      ORDER BY table_name
    `;
    if (
      colDefaults.length !== 2 ||
      !colDefaults.every(
        (c) => c.is_nullable === "NO" && (c.column_default || "").includes("DRAFT")
      )
    ) {
      throw new Error(`Test 2 Failed: DB column defaults are not NOT NULL DEFAULT DRAFT: ${JSON.stringify(colDefaults)}`);
    }
    console.log("[PASS] Test 2: Migration DDL verified NOT NULL DEFAULT 'DRAFT' on both Journal and JournalIssue");

    const jCoverAsset = await client.mediaAsset.create({
      data: {
        publicId: `aipp/test/phase7-2/p7352-jcov-${runId}`,
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/aipp/test/phase7-2/p7352-jcov-${runId}.jpg`,
        originalFilename: `p7352-jcov-${runId}.jpg`,
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 24000,
        folder: "aipp/test/phase7-2",
        status: MediaAssetStatus.UPLOADED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(jCoverAsset.id);

    const iPdfAsset = await client.mediaAsset.create({
      data: {
        publicId: `aipp/test/phase7-2/p7352-ipdf-${runId}`,
        mediaType: MediaAssetType.DOCUMENT,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/aipp/test/phase7-2/p7352-ipdf-${runId}.pdf`,
        originalFilename: `p7352-ipdf-${runId}.pdf`,
        format: "pdf",
        mimeType: "application/pdf",
        bytes: 54000,
        folder: "aipp/test/phase7-2",
        status: MediaAssetStatus.UPLOADED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(iPdfAsset.id);

    const draftJournalRes = await journalsPost(
      makeRequest("http://localhost:3000/api/journals", {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          title: `Draft Journal ${runId}`,
          slug: `p7352-draft-journal-${runId}`,
          coverImageAssetId: jCoverAsset.id
        }
      })
    );
    const draftJournal = await draftJournalRes.json();
    if (draftJournalRes.status !== 201 || draftJournal.status !== JournalStatus.DRAFT) {
      throw new Error(`Test 1 Failed: Journal did not default to DRAFT: ${JSON.stringify(draftJournal)}`);
    }
    createdJournalIds.push(draftJournal.id);

    const draftIssueRes = await nestedIssuesPost(
      makeRequest(`http://localhost:3000/api/journals/${draftJournal.id}/issues`, {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          volume: 1,
          issue: 1,
          title: `Default Draft Issue ${runId}`,
          pdfAssetId: iPdfAsset.id
        }
      }),
      { params: Promise.resolve({ id: draftJournal.id }) }
    );
    const draftIssue = await draftIssueRes.json();
    if (draftIssueRes.status !== 201 || draftIssue.status !== JournalStatus.DRAFT) {
      throw new Error(`Test 1 Failed: JournalIssue did not default to DRAFT: ${JSON.stringify(draftIssue)}`);
    }
    console.log("[PASS] Test 1: Both Journal and JournalIssue default to DRAFT when status is omitted");

    const pastDateIso = "2020-05-15T00:00:00.000Z";
    const pastDateIssueRes = await nestedIssuesPost(
      makeRequest(`http://localhost:3000/api/journals/${draftJournal.id}/issues`, {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          volume: 1,
          issue: 2,
          title: `Past Date Draft Issue ${runId}`,
          publishedAt: pastDateIso
        }
      }),
      { params: Promise.resolve({ id: draftJournal.id }) }
    );
    const pastDateIssue = await pastDateIssueRes.json();
    if (
      pastDateIssueRes.status !== 201 ||
      pastDateIssue.status !== JournalStatus.DRAFT ||
      new Date(pastDateIssue.publishedAt).toISOString() !== pastDateIso
    ) {
      throw new Error(`Test 3 Failed: Past publishedAt auto-published or dropped date: ${JSON.stringify(pastDateIssue)}`);
    }
    console.log("[PASS] Test 3: Issue created with past publishedAt and omitted status stays DRAFT with date preserved");

    const archivedJournalRes = await journalsPost(
      makeRequest("http://localhost:3000/api/journals", {
        method: "POST",
        sessionToken: superSession.rawToken,
        body: {
          title: `Archived Journal ${runId}`,
          slug: `p7352-archived-journal-${runId}`,
          status: JournalStatus.ARCHIVED
        }
      })
    );
    const archivedJournal = await archivedJournalRes.json();
    createdJournalIds.push(archivedJournal.id);

    const publishedJournalRes = await journalsPost(
      makeRequest("http://localhost:3000/api/journals", {
        method: "POST",
        sessionToken: superSession.rawToken,
        body: {
          title: `Published Journal ${runId}`,
          slug: `p7352-published-journal-${runId}`,
          status: JournalStatus.PUBLISHED
        }
      })
    );
    const publishedJournal = await publishedJournalRes.json();
    createdJournalIds.push(publishedJournal.id);

    const pubListRes = await journalsGet(
      makeRequest(`http://localhost:3000/api/journals?search=${encodeURIComponent(runId)}`)
    );
    const pubList = (await pubListRes.json()) as Array<{ id: string }>;
    if (
      pubListRes.status !== 200 ||
      pubList.some((j) => j.id === draftJournal.id || j.id === archivedJournal.id) ||
      !pubList.some((j) => j.id === publishedJournal.id)
    ) {
      throw new Error(`Test 4 Failed: Public journal list leaked DRAFT/ARCHIVED: ${JSON.stringify(pubList)}`);
    }
    console.log("[PASS] Test 4: Public journal list excludes DRAFT and ARCHIVED journals");

    const draftUnderPubRes = await nestedIssuesPost(
      makeRequest(`http://localhost:3000/api/journals/${publishedJournal.id}/issues`, {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: { volume: 1, issue: 1, title: `Draft Issue Under Pub ${runId}` }
      }),
      { params: Promise.resolve({ id: publishedJournal.id }) }
    );
    const draftUnderPub = await draftUnderPubRes.json();

    const archivedUnderPubRes = await nestedIssuesPost(
      makeRequest(`http://localhost:3000/api/journals/${publishedJournal.id}/issues`, {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          volume: 1,
          issue: 2,
          title: `Archived Issue Under Pub ${runId}`,
          status: JournalStatus.ARCHIVED
        }
      }),
      { params: Promise.resolve({ id: publishedJournal.id }) }
    );
    const archivedUnderPub = await archivedUnderPubRes.json();

    const pubIssueUnderPubRes = await nestedIssuesPost(
      makeRequest(`http://localhost:3000/api/journals/${publishedJournal.id}/issues`, {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          volume: 1,
          issue: 3,
          title: `Published Issue Under Pub ${runId}`,
          status: JournalStatus.PUBLISHED
        }
      }),
      { params: Promise.resolve({ id: publishedJournal.id }) }
    );
    const pubIssueUnderPub = await pubIssueUnderPubRes.json();
    if (pubIssueUnderPubRes.status !== 201 || pubIssueUnderPub.status !== JournalStatus.PUBLISHED) {
      throw new Error(`Test 11 Failed: Publishing issue under published parent failed: ${JSON.stringify(pubIssueUnderPub)}`);
    }
    console.log("[PASS] Test 11: Publishing an issue under a PUBLISHED parent succeeds");

    const publicIssuesListRes = await nestedIssuesGet(
      makeRequest(`http://localhost:3000/api/journals/${publishedJournal.slug}/issues`),
      { params: Promise.resolve({ id: publishedJournal.slug }) }
    );
    const publicIssuesList = await publicIssuesListRes.json();
    if (
      publicIssuesListRes.status !== 200 ||
      publicIssuesList.issues.length !== 1 ||
      publicIssuesList.issues[0].id !== pubIssueUnderPub.id
    ) {
      throw new Error(`Test 5 Failed: Public issue list leaked DRAFT/ARCHIVED issues: ${JSON.stringify(publicIssuesList)}`);
    }
    console.log("[PASS] Test 5: Public issue list excludes DRAFT and ARCHIVED issues");

    const directDraftById = await journalIdGet(
      makeRequest(`http://localhost:3000/api/journals/${draftJournal.id}`),
      { params: Promise.resolve({ id: draftJournal.id }) }
    );
    const directDraftBySlug = await journalIdGet(
      makeRequest(`http://localhost:3000/api/journals/${draftJournal.slug}`),
      { params: Promise.resolve({ id: draftJournal.slug }) }
    );
    const directArchivedBySlug = await journalIdGet(
      makeRequest(`http://localhost:3000/api/journals/${archivedJournal.slug}`),
      { params: Promise.resolve({ id: archivedJournal.slug }) }
    );
    if (
      directDraftById.status !== 404 ||
      directDraftBySlug.status !== 404 ||
      directArchivedBySlug.status !== 404
    ) {
      throw new Error("Test 6 Failed: Direct ID/slug requests must return 404 for unpublished journals");
    }
    console.log("[PASS] Test 6: Direct journal ID and slug requests reject DRAFT and ARCHIVED journals with 404");

    const directDraftIssueRes = await journalIdGet(
      makeRequest(`http://localhost:3000/api/journals/${draftUnderPub.id}`),
      { params: Promise.resolve({ id: draftUnderPub.id }) }
    );
    const directArchivedIssueRes = await journalIdGet(
      makeRequest(`http://localhost:3000/api/journals/${archivedUnderPub.id}`),
      { params: Promise.resolve({ id: archivedUnderPub.id }) }
    );
    if (directDraftIssueRes.status !== 404 || directArchivedIssueRes.status !== 404) {
      throw new Error("Test 7 Failed: Direct issue ID lookup must return 404 for DRAFT/ARCHIVED issues");
    }
    console.log("[PASS] Test 7: Direct issue ID requests reject DRAFT and ARCHIVED issues with 404");

    const nestedDraftParentIssuesRes = await nestedIssuesGet(
      makeRequest(`http://localhost:3000/api/journals/${draftJournal.id}/issues`),
      { params: Promise.resolve({ id: draftJournal.id }) }
    );
    const nestedDraftIssueRes = await nestedIssueIdGet(
      makeRequest(`http://localhost:3000/api/journals/${publishedJournal.id}/issues/${draftUnderPub.id}`),
      { params: Promise.resolve({ id: publishedJournal.id, issueId: draftUnderPub.id }) }
    );
    if (nestedDraftParentIssuesRes.status !== 404 || nestedDraftIssueRes.status !== 404) {
      throw new Error("Test 8 Failed: Nested issue requests must enforce parent and issue visibility");
    }
    console.log("[PASS] Test 8: Nested issue requests enforce parent journal and issue visibility (404)");

    const unpublishParentRes = await journalIdPut(
      makeRequest(`http://localhost:3000/api/journals/${publishedJournal.id}`, {
        method: "PUT",
        sessionToken: superSession.rawToken,
        body: { status: JournalStatus.DRAFT }
      }),
      { params: Promise.resolve({ id: publishedJournal.id }) }
    );
    if (unpublishParentRes.status !== 200) {
      throw new Error("Test 9 Failed: Unpublishing parent journal failed");
    }
    const pubIssueDirectWhenParentDraft = await journalIdGet(
      makeRequest(`http://localhost:3000/api/journals/${pubIssueUnderPub.id}`),
      { params: Promise.resolve({ id: pubIssueUnderPub.id }) }
    );
    const pubIssueNestedWhenParentDraft = await nestedIssueIdGet(
      makeRequest(`http://localhost:3000/api/journals/${publishedJournal.id}/issues/${pubIssueUnderPub.id}`),
      { params: Promise.resolve({ id: publishedJournal.id, issueId: pubIssueUnderPub.id }) }
    );
    if (
      pubIssueDirectWhenParentDraft.status !== 404 ||
      pubIssueNestedWhenParentDraft.status !== 404
    ) {
      throw new Error("Test 9 Failed: Published issue under DRAFT parent remained publicly accessible");
    }
    await journalIdPut(
      makeRequest(`http://localhost:3000/api/journals/${publishedJournal.id}`, {
        method: "PUT",
        sessionToken: superSession.rawToken,
        body: { status: JournalStatus.ARCHIVED }
      }),
      { params: Promise.resolve({ id: publishedJournal.id }) }
    );
    const pubIssueWhenParentArchived = await journalIdGet(
      makeRequest(`http://localhost:3000/api/journals/${pubIssueUnderPub.id}`),
      { params: Promise.resolve({ id: pubIssueUnderPub.id }) }
    );
    if (pubIssueWhenParentArchived.status !== 404) {
      throw new Error("Test 9 Failed: Published issue under ARCHIVED parent remained publicly accessible");
    }
    await journalIdPut(
      makeRequest(`http://localhost:3000/api/journals/${publishedJournal.id}`, {
        method: "PUT",
        sessionToken: superSession.rawToken,
        body: { status: JournalStatus.PUBLISHED }
      }),
      { params: Promise.resolve({ id: publishedJournal.id }) }
    );
    console.log("[PASS] Test 9: Published issue under DRAFT or ARCHIVED parent remains hidden (404)");

    const pubUnderDraftCreate = await nestedIssuesPost(
      makeRequest(`http://localhost:3000/api/journals/${draftJournal.id}/issues`, {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          volume: 2,
          issue: 1,
          title: "Illegal Direct Publish Under Draft Journal",
          status: JournalStatus.PUBLISHED
        }
      }),
      { params: Promise.resolve({ id: draftJournal.id }) }
    );
    const pubUnderDraftUpdate = await nestedIssueIdPut(
      makeRequest(`http://localhost:3000/api/journals/${draftJournal.id}/issues/${draftIssue.id}`, {
        method: "PUT",
        sessionToken: editorSession.rawToken,
        body: { status: JournalStatus.PUBLISHED }
      }),
      { params: Promise.resolve({ id: draftJournal.id, issueId: draftIssue.id }) }
    );
    const pubUnderArchivedCreate = await journalsPost(
      makeRequest("http://localhost:3000/api/journals", {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          journalId: archivedJournal.id,
          volume: 1,
          issue: 1,
          title: "Illegal Publish Under Archived",
          status: JournalStatus.PUBLISHED
        }
      })
    );
    if (
      pubUnderDraftCreate.status !== 409 ||
      pubUnderDraftUpdate.status !== 409 ||
      pubUnderArchivedCreate.status !== 409
    ) {
      throw new Error(
        `Test 10 Failed: Publishing issue under unpublished parent should return 409, got create=${pubUnderDraftCreate.status}, update=${pubUnderDraftUpdate.status}, archived=${pubUnderArchivedCreate.status}`
      );
    }
    console.log("[PASS] Test 10: Publishing an issue under DRAFT or ARCHIVED parent returns HTTP 409");

    if (!pubIssueUnderPub.publishedAt) {
      throw new Error("Test 12 Failed: Issue created directly as PUBLISHED did not stamp publishedAt");
    }
    const stampOnTransitionRes = await nestedIssueIdPut(
      makeRequest(`http://localhost:3000/api/journals/${publishedJournal.id}/issues/${draftUnderPub.id}`, {
        method: "PUT",
        sessionToken: editorSession.rawToken,
        body: { status: JournalStatus.PUBLISHED }
      }),
      { params: Promise.resolve({ id: publishedJournal.id, issueId: draftUnderPub.id }) }
    );
    const stampedIssue = await stampOnTransitionRes.json();
    if (stampOnTransitionRes.status !== 200 || !stampedIssue.publishedAt) {
      throw new Error("Test 12 Failed: Transitioning null-date DRAFT issue to PUBLISHED did not stamp publishedAt");
    }
    console.log("[PASS] Test 12: First transition to PUBLISHED stamps publishedAt when null");

    const explicitDateIso = "2024-03-10T00:00:00.000Z";
    const explicitIssueRes = await nestedIssuesPost(
      makeRequest(`http://localhost:3000/api/journals/${publishedJournal.id}/issues`, {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          volume: 1,
          issue: 4,
          title: `Explicit Date Published Issue ${runId}`,
          status: JournalStatus.PUBLISHED,
          publishedAt: explicitDateIso
        }
      }),
      { params: Promise.resolve({ id: publishedJournal.id }) }
    );
    const explicitIssue = await explicitIssueRes.json();
    if (
      explicitIssueRes.status !== 201 ||
      new Date(explicitIssue.publishedAt).toISOString() !== explicitDateIso
    ) {
      throw new Error("Test 13 Failed: Explicit publishedAt value was not preserved");
    }
    console.log("[PASS] Test 13: Explicit publishedAt value is preserved on publication");

    const futureDateIso = "2030-11-01T00:00:00.000Z";
    const futureIssueRes = await nestedIssuesPost(
      makeRequest(`http://localhost:3000/api/journals/${publishedJournal.id}/issues`, {
        method: "POST",
        sessionToken: editorSession.rawToken,
        body: {
          volume: 1,
          issue: 5,
          title: `Future Cover Date Issue ${runId}`,
          status: JournalStatus.PUBLISHED,
          publishedAt: futureDateIso
        }
      }),
      { params: Promise.resolve({ id: publishedJournal.id }) }
    );
    const futureIssue = await futureIssueRes.json();
    const futurePublicRes = await nestedIssueIdGet(
      makeRequest(`http://localhost:3000/api/journals/${publishedJournal.id}/issues/${futureIssue.id}`),
      { params: Promise.resolve({ id: publishedJournal.id, issueId: futureIssue.id }) }
    );
    if (futureIssueRes.status !== 201 || futurePublicRes.status !== 200) {
      throw new Error("Test 14 Failed: Explicitly published issue with future publishedAt was hidden");
    }
    console.log("[PASS] Test 14: Future publishedAt does not embargo an explicitly PUBLISHED issue");

    const preserveJournalRes = await journalsPut(
      makeRequest("http://localhost:3000/api/journals", {
        method: "PUT",
        sessionToken: editorSession.rawToken,
        body: { id: publishedJournal.id, description: "Updated description only" }
      })
    );
    const preservedJournal = await preserveJournalRes.json();
    const preserveIssueRes = await nestedIssueIdPut(
      makeRequest(`http://localhost:3000/api/journals/${publishedJournal.id}/issues/${futureIssue.id}`, {
        method: "PUT",
        sessionToken: editorSession.rawToken,
        body: { description: "Updated issue description only" }
      }),
      { params: Promise.resolve({ id: publishedJournal.id, issueId: futureIssue.id }) }
    );
    const preservedIssue = await preserveIssueRes.json();
    if (
      preservedJournal.status !== JournalStatus.PUBLISHED ||
      preservedIssue.status !== JournalStatus.PUBLISHED
    ) {
      throw new Error("Test 15 Failed: Omitting status on update mutated existing status");
    }
    console.log("[PASS] Test 15: Update requests omitting status preserve existing status on Journal and JournalIssue");

    const adminAllRes = await journalsGet(
      makeRequest(`http://localhost:3000/api/journals?search=${encodeURIComponent(runId)}`, {
        sessionToken: editorSession.rawToken
      })
    );
    const adminAll = (await adminAllRes.json()) as Array<{ id: string; status: string }>;
    const adminCacheHeader = adminAllRes.headers.get("cache-control") || "";
    const adminDraftOnlyRes = await journalsGet(
      makeRequest(`http://localhost:3000/api/journals?status=DRAFT&search=${encodeURIComponent(runId)}`, {
        sessionToken: superSession.rawToken
      })
    );
    const adminDraftOnly = (await adminDraftOnlyRes.json()) as Array<{ id: string; status: string }>;
    if (
      adminAllRes.status !== 200 ||
      adminAll.length !== 3 ||
      !adminCacheHeader.includes("no-store") ||
      adminDraftOnlyRes.status !== 200 ||
      adminDraftOnly.length !== 1 ||
      adminDraftOnly[0].id !== draftJournal.id
    ) {
      throw new Error("Test 16 Failed: Authorized admin status inspection or filtering failed");
    }
    console.log("[PASS] Test 16: Authorized EDITOR/SUPER_ADMIN can inspect all statuses and filter by status with private no-store");

    const inquiryListRes = await journalsGet(
      makeRequest(`http://localhost:3000/api/journals?admin=true&search=${encodeURIComponent(runId)}`, {
        sessionToken: inquirySession.rawToken
      })
    );
    const inquiryList = (await inquiryListRes.json()) as Array<{ id: string; coverImageAsset?: unknown }>;
    const unauthSpoofRes = await journalsGet(
      makeRequest(`http://localhost:3000/api/journals?admin=true&status=DRAFT&search=${encodeURIComponent(runId)}`)
    );
    const unauthSpoof = (await unauthSpoofRes.json()) as Array<{ id: string }>;
    if (
      inquiryList.some((j) => j.id === draftJournal.id || j.id === archivedJournal.id) ||
      inquiryList.some((j) => "coverImageAsset" in j) ||
      unauthSpoof.length !== 0
    ) {
      throw new Error("Test 17 Failed: Unauthorized role or ?admin=true spoof accessed administrative projections or drafts");
    }
    console.log("[PASS] Test 17: Unauthorized roles and ?admin=true query spoofing cannot access drafts or admin projections");

    const invalidStatusJournals = await journalsGet(
      makeRequest("http://localhost:3000/api/journals?status=INVALID_STATE", {
        sessionToken: superSession.rawToken
      })
    );
    const invalidStatusIssues = await nestedIssuesGet(
      makeRequest(`http://localhost:3000/api/journals/${publishedJournal.id}/issues?status=PENDING`, {
        sessionToken: superSession.rawToken
      }),
      { params: Promise.resolve({ id: publishedJournal.id }) }
    );
    if (invalidStatusJournals.status !== 400 || invalidStatusIssues.status !== 400) {
      throw new Error("Test 18 Failed: Invalid status filter should return 400");
    }
    console.log("[PASS] Test 18: Invalid status filters return HTTP 400 on journal and nested issue endpoints");

    const draftCoverInspectorRes = await mediaDetailGet(
      makeRequest(`http://localhost:3000/api/admin/media/${jCoverAsset.id}`, {
        sessionToken: superSession.rawToken
      }),
      { params: Promise.resolve({ id: jCoverAsset.id }) }
    );
    const draftCoverInspector = await draftCoverInspectorRes.json();
    const draftPdfInspectorRes = await mediaDetailGet(
      makeRequest(`http://localhost:3000/api/admin/media/${iPdfAsset.id}`, {
        sessionToken: superSession.rawToken
      }),
      { params: Promise.resolve({ id: iPdfAsset.id }) }
    );
    const draftPdfInspector = await draftPdfInspectorRes.json();
    if (
      draftCoverInspector.references[0]?.status !== JournalStatus.DRAFT ||
      draftCoverInspector.references[0]?.publicHref !== null ||
      draftPdfInspector.references[0]?.status !== JournalStatus.DRAFT ||
      draftPdfInspector.references[0]?.publicHref !== null
    ) {
      throw new Error(
        `Test 19 Failed: Media inspector returned non-null publicHref for DRAFT journal/issue: ${JSON.stringify(draftCoverInspector.references)}`
      );
    }

    await journalIdPut(
      makeRequest(`http://localhost:3000/api/journals/${draftJournal.id}`, {
        method: "PUT",
        sessionToken: superSession.rawToken,
        body: { status: JournalStatus.PUBLISHED }
      }),
      { params: Promise.resolve({ id: draftJournal.id }) }
    );
    await nestedIssueIdPut(
      makeRequest(`http://localhost:3000/api/journals/${draftJournal.id}/issues/${draftIssue.id}`, {
        method: "PUT",
        sessionToken: superSession.rawToken,
        body: { status: JournalStatus.PUBLISHED }
      }),
      { params: Promise.resolve({ id: draftJournal.id, issueId: draftIssue.id }) }
    );

    const pubCoverInspectorRes = await mediaDetailGet(
      makeRequest(`http://localhost:3000/api/admin/media/${jCoverAsset.id}`, {
        sessionToken: superSession.rawToken
      }),
      { params: Promise.resolve({ id: jCoverAsset.id }) }
    );
    const pubCoverInspector = await pubCoverInspectorRes.json();
    const pubPdfInspectorRes = await mediaDetailGet(
      makeRequest(`http://localhost:3000/api/admin/media/${iPdfAsset.id}`, {
        sessionToken: superSession.rawToken
      }),
      { params: Promise.resolve({ id: iPdfAsset.id }) }
    );
    const pubPdfInspector = await pubPdfInspectorRes.json();
    if (
      pubCoverInspector.references[0]?.status !== JournalStatus.PUBLISHED ||
      pubCoverInspector.references[0]?.publicHref !== `/journals/${draftJournal.slug}` ||
      pubPdfInspector.references[0]?.status !== JournalStatus.PUBLISHED ||
      pubPdfInspector.references[0]?.publicHref !== `/journals/${draftJournal.slug}`
    ) {
      throw new Error("Test 19 Failed: Media inspector did not populate publicHref once journal and issue were PUBLISHED");
    }
    console.log(
      "[PASS] Test 19: Media inspector returns actual status, null publicHref for unpublished content, and publicHref when PUBLISHED"
    );

    const coverAssetBeforeCleanup = await client.mediaAsset.findUnique({ where: { id: jCoverAsset.id } });
    const pdfAssetBeforeCleanup = await client.mediaAsset.findUnique({ where: { id: iPdfAsset.id } });
    if (
      coverAssetBeforeCleanup?.status !== MediaAssetStatus.ATTACHED ||
      pdfAssetBeforeCleanup?.status !== MediaAssetStatus.ATTACHED
    ) {
      throw new Error("Test 20 Failed: MediaAsset statuses were not ATTACHED during journal/issue lifecycle");
    }
    console.log("[PASS] Test 20: MediaAsset association status integrity preserved across lifecycle transitions");
  } finally {
    if (createdJournalIds.length > 0) {
      await client.journal.deleteMany({ where: { id: { in: createdJournalIds } } });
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
  }

  const finalCounts = {
    assets: await client.mediaAsset.count(),
    pubs: await client.publication.count(),
    journals: await client.journal.count(),
    issues: await client.journalIssue.count(),
    authors: await client.author.count()
  };

  if (
    finalCounts.assets !== initialCounts.assets ||
    finalCounts.pubs !== initialCounts.pubs ||
    finalCounts.journals !== initialCounts.journals ||
    finalCounts.issues !== initialCounts.issues ||
    finalCounts.authors !== initialCounts.authors
  ) {
    throw new Error(
      `Baseline drift detected: before=${JSON.stringify(initialCounts)}, after=${JSON.stringify(finalCounts)}`
    );
  }
  console.log(
    `=== ALL 20 PHASE 7.3.5.2 STATUS LIFECYCLE TESTS PASSED (DB baseline preserved: ${JSON.stringify(finalCounts)}) ===`
  );
  } finally {
    await client.$disconnect();
  }
}

run()
  .catch((err) => {
    console.error("Phase 7.3.5.2 test suite failed:", err);
    process.exit(1);
  });

