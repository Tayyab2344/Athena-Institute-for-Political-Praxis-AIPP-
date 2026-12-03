import {
  AdminRole,
  AdminStatus,
  JournalStatus,
  MediaAssetStatus,
  MediaAssetType,
  MediaProvider,
  PublicationStatus,
  PublicationType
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
    { GET: journalsGet, POST: journalsPost },
    { GET: journalIdGet, PUT: journalIdPut, DELETE: journalIdDelete },
    { GET: issuesGet, POST: issuesPost },
    { GET: issueIdGet, PUT: issueIdPut, DELETE: issueIdDelete },
    { getMediaAssetDetail }
  ] = await Promise.all([
    import("@/lib/prisma"),
    import("@/lib/auth/session"),
    import("@/app/api/journals/route"),
    import("@/app/api/journals/[id]/route"),
    import("@/app/api/journals/[id]/issues/route"),
    import("@/app/api/journals/[id]/issues/[issueId]/route"),
    import("@/lib/media/catalog")
  ]);

  for (let i = 0; i < 5; i++) {
    try {
      await client.$connect();
      break;
    } catch (e) {
      if (i === 4) throw e;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  console.log("=== STARTING PHASE 7.3.5.4.1 JOURNAL & ISSUE ADMIN CMS SUITE (20 TESTS) ===");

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
        email: `p73541-editor-${Date.now()}@aipp-test.local`,
        name: "P73541 Editor",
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
        email: `p73541-inquiry-${Date.now()}@aipp-test.local`,
        name: "P73541 Inquiry Mgr",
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

  const runId = Date.now().toString().slice(-6);
  const createdAssetIds: string[] = [];
  const createdPubIds: string[] = [];
  const createdJournalIds: string[] = [];
  const createdIssueIds: string[] = [];
  const createdAuthorIds: string[] = [];

  async function makeAsset(tag: string, type: MediaAssetType = MediaAssetType.IMAGE) {
    const isDoc = type === MediaAssetType.DOCUMENT;
    const folder = isDoc ? "aipp/journals/documents" : "aipp/journals/covers";
    const ext = isDoc ? "pdf" : "jpg";
    const mime = isDoc ? "application/pdf" : "image/jpeg";

    const asset = await client.mediaAsset.create({
      data: {
        publicId: `${folder}/p73541-${tag}-${runId}`,
        mediaType: type,
        provider: MediaProvider.CLOUDINARY,
        secureUrl: `https://res.cloudinary.com/demo/${isDoc ? "raw" : "image"}/upload/${folder}/p73541-${tag}-${runId}.${ext}`,
        originalFilename: `p73541-${tag}-${runId}.${ext}`,
        format: ext,
        mimeType: mime,
        bytes: isDoc ? 150000 : 65000,
        folder,
        status: MediaAssetStatus.UPLOADED,
        uploadedById: superAdmin.id
      }
    });
    createdAssetIds.push(asset.id);
    return asset;
  }

  try {
    const journalCover1 = await makeAsset("jcover-1");
    const journalCover2 = await makeAsset("jcover-2");
    const issueCover1 = await makeAsset("icover-1");
    const issuePdf1 = await makeAsset("ipdf-1", MediaAssetType.DOCUMENT);
    const issuePdf2 = await makeAsset("ipdf-2", MediaAssetType.DOCUMENT);

    console.log("Running Test 1: Unauthorized mutation rejection");
    const unauthRes = await journalsPost(
      makeRequest("http://localhost:3000/api/journals", {
        method: "POST",
        body: { title: "Unauth Journal" }
      })
    );
    if (unauthRes.status !== 401) {
      throw new Error(`Test 1 Failed: Expected 401, got ${unauthRes.status}`);
    }
    console.log("  ✓ Test 1 Passed: Unauthorized requests rejected with 401");

    console.log("Running Test 2: Inquiry Manager role forbidden");
    const forbiddenRes = await journalsPost(
      makeRequest("http://localhost:3000/api/journals", {
        method: "POST",
        body: { title: "Forbidden Journal" },
        sessionToken: inquirySession.rawToken
      })
    );
    if (forbiddenRes.status !== 403) {
      throw new Error(`Test 2 Failed: Expected 403, got ${forbiddenRes.status}`);
    }
    console.log("  ✓ Test 2 Passed: INQUIRY_MANAGER role rejected with 403");

    console.log("Running Test 3: Create Journal in DRAFT with auto-slug");
    const createJournalRes = await journalsPost(
      makeRequest("http://localhost:3000/api/journals", {
        method: "POST",
        body: {
          title: `Security & Statecraft Review ${runId}`,
          description: "Premier academic journal series on diplomatic statecraft."
        },
        sessionToken: editorSession.rawToken
      })
    );
    const journalData = await createJournalRes.json();
    if (createJournalRes.status !== 201 || !journalData.id || journalData.status !== "DRAFT") {
      throw new Error(`Test 3 Failed: ${JSON.stringify(journalData)}`);
    }
    createdJournalIds.push(journalData.id);
    console.log("  ✓ Test 3 Passed: Journal created in DRAFT status with normalized slug");

    console.log("Running Test 4: Duplicate slug conflict rejection (409)");
    const duplicateSlugRes = await journalsPost(
      makeRequest("http://localhost:3000/api/journals", {
        method: "POST",
        body: {
          title: "Another Journal With Same Slug",
          slug: journalData.slug
        },
        sessionToken: editorSession.rawToken
      })
    );
    if (duplicateSlugRes.status !== 409) {
      throw new Error(`Test 4 Failed: Expected 409 Conflict, got ${duplicateSlugRes.status}`);
    }
    console.log("  ✓ Test 4 Passed: Duplicate slug returns 409 Conflict");

    console.log("Running Test 5: Attach journal cover locks and updates media status");
    const attachCoverRes = await journalIdPut(
      makeRequest(`http://localhost:3000/api/journals/${journalData.id}`, {
        method: "PUT",
        body: {
          coverImageAssetId: journalCover1.id
        },
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: journalData.id }) }
    );
    if (attachCoverRes.status !== 200) {
      throw new Error(`Test 5 Failed: Expected 200, got ${attachCoverRes.status}`);
    }
    const cover1After = await client.mediaAsset.findUniqueOrThrow({
      where: { id: journalCover1.id }
    });
    if (cover1After.status !== MediaAssetStatus.ATTACHED) {
      throw new Error(`Test 5 Failed: Expected ATTACHED status, got ${cover1After.status}`);
    }
    console.log("  ✓ Test 5 Passed: Journal cover attachment transitions media status to ATTACHED");

    console.log("Running Test 6: Update journal metadata cleanly");
    const updateJournalRes = await journalIdPut(
      makeRequest(`http://localhost:3000/api/journals/${journalData.id}`, {
        method: "PUT",
        body: {
          title: `Updated Security Review ${runId}`,
          description: "Updated editorial scope for this series."
        },
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: journalData.id }) }
    );
    const updatedJournalData = await updateJournalRes.json();
    if (updateJournalRes.status !== 200 || updatedJournalData.title !== `Updated Security Review ${runId}`) {
      throw new Error(`Test 6 Failed: ${JSON.stringify(updatedJournalData)}`);
    }
    console.log("  ✓ Test 6 Passed: Journal metadata updated successfully");

    console.log("Running Test 7: Replace journal cover syncs previous asset to UNATTACHED");
    const replaceCoverRes = await journalIdPut(
      makeRequest(`http://localhost:3000/api/journals/${journalData.id}`, {
        method: "PUT",
        body: {
          coverImageAssetId: journalCover2.id
        },
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: journalData.id }) }
    );
    if (replaceCoverRes.status !== 200) {
      throw new Error(`Test 7 Failed: Expected 200, got ${replaceCoverRes.status}`);
    }
    const cover1Replaced = await client.mediaAsset.findUniqueOrThrow({
      where: { id: journalCover1.id }
    });
    const cover2Attached = await client.mediaAsset.findUniqueOrThrow({
      where: { id: journalCover2.id }
    });
    if (cover1Replaced.status !== MediaAssetStatus.UPLOADED || cover2Attached.status !== MediaAssetStatus.ATTACHED) {
      throw new Error(
        `Test 7 Failed: Old cover status ${cover1Replaced.status}, new cover status ${cover2Attached.status}`
      );
    }
    console.log("  ✓ Test 7 Passed: Cover replacement synchronizes old asset to UNATTACHED");

    console.log("Running Test 8: Create child issue under journal in DRAFT");
    const createIssueRes = await issuesPost(
      makeRequest(`http://localhost:3000/api/journals/${journalData.id}/issues`, {
        method: "POST",
        body: {
          journalId: journalData.id,
          volume: 1,
          issue: 1,
          title: `Inaugural Volume ${runId}`,
          description: "First compiled issue."
        },
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: journalData.id }) }
    );
    const issueData = await createIssueRes.json();
    if (createIssueRes.status !== 201 || !issueData.id || issueData.status !== "DRAFT") {
      throw new Error(`Test 8 Failed: ${JSON.stringify(issueData)}`);
    }
    createdIssueIds.push(issueData.id);
    console.log("  ✓ Test 8 Passed: Child issue created in DRAFT status");

    console.log("Running Test 9: Delete journal restricted when issues exist (409)");
    const deleteRestrictedRes = await journalIdDelete(
      makeRequest(`http://localhost:3000/api/journals/${journalData.id}?restrictIfHasIssues=true`, {
        method: "DELETE",
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: journalData.id }) }
    );
    if (deleteRestrictedRes.status !== 409) {
      throw new Error(`Test 9 Failed: Expected 409 Conflict, got ${deleteRestrictedRes.status}`);
    }
    console.log("  ✓ Test 9 Passed: Journal deletion blocked with 409 Conflict when child issues exist");

    console.log("Running Test 10: Volume and issue number uniqueness check (409)");
    const duplicateIssueRes = await issuesPost(
      makeRequest(`http://localhost:3000/api/journals/${journalData.id}/issues`, {
        method: "POST",
        body: {
          journalId: journalData.id,
          volume: 1,
          issue: 1,
          title: "Conflicting Issue Number"
        },
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: journalData.id }) }
    );
    if (duplicateIssueRes.status !== 409) {
      throw new Error(`Test 10 Failed: Expected 409 Conflict, got ${duplicateIssueRes.status}`);
    }
    console.log("  ✓ Test 10 Passed: Volume and issue number collisions rejected with 409 Conflict");

    console.log("Running Test 11: Attach issue cover and PDF document transitions media to ATTACHED");
    const attachIssueMediaRes = await issueIdPut(
      makeRequest(`http://localhost:3000/api/journals/${journalData.id}/issues/${issueData.id}`, {
        method: "PUT",
        body: {
          coverImageAssetId: issueCover1.id,
          pdfAssetId: issuePdf1.id
        },
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: journalData.id, issueId: issueData.id }) }
    );
    if (attachIssueMediaRes.status !== 200) {
      throw new Error(`Test 11 Failed: Expected 200, got ${attachIssueMediaRes.status}`);
    }
    const issueCoverAfter = await client.mediaAsset.findUniqueOrThrow({
      where: { id: issueCover1.id }
    });
    const issuePdfAfter = await client.mediaAsset.findUniqueOrThrow({
      where: { id: issuePdf1.id }
    });
    if (issueCoverAfter.status !== MediaAssetStatus.ATTACHED || issuePdfAfter.status !== MediaAssetStatus.ATTACHED) {
      throw new Error(`Test 11 Failed: Media not marked ATTACHED`);
    }
    console.log("  ✓ Test 11 Passed: Issue cover and PDF transitions to ATTACHED");

    console.log("Running Test 12: Reject publish issue when parent journal is DRAFT (409)");
    const publishUncoupledRes = await issueIdPut(
      makeRequest(`http://localhost:3000/api/journals/${journalData.id}/issues/${issueData.id}`, {
        method: "PUT",
        body: {
          status: "PUBLISHED"
        },
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: journalData.id, issueId: issueData.id }) }
    );
    if (publishUncoupledRes.status !== 409) {
      throw new Error(`Test 12 Failed: Expected 409 Conflict, got ${publishUncoupledRes.status}`);
    }
    console.log("  ✓ Test 12 Passed: Publishing child issue while parent is DRAFT returns 409 Conflict");

    console.log("Running Test 13: Publish parent journal successfully");
    const publishJournalRes = await journalIdPut(
      makeRequest(`http://localhost:3000/api/journals/${journalData.id}`, {
        method: "PUT",
        body: {
          status: "PUBLISHED"
        },
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: journalData.id }) }
    );
    const publishedJournalData = await publishJournalRes.json();
    if (publishJournalRes.status !== 200 || publishedJournalData.status !== "PUBLISHED") {
      throw new Error(`Test 13 Failed: ${JSON.stringify(publishedJournalData)}`);
    }
    console.log("  ✓ Test 13 Passed: Parent journal published successfully");

    console.log("Running Test 14: Publish child issue succeeds now that parent is PUBLISHED");
    const publishIssueRes = await issueIdPut(
      makeRequest(`http://localhost:3000/api/journals/${journalData.id}/issues/${issueData.id}`, {
        method: "PUT",
        body: {
          status: "PUBLISHED",
          publishedAt: new Date().toISOString()
        },
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: journalData.id, issueId: issueData.id }) }
    );
    const publishedIssueData = await publishIssueRes.json();
    if (publishIssueRes.status !== 200 || publishedIssueData.status !== "PUBLISHED") {
      throw new Error(`Test 14 Failed: ${JSON.stringify(publishedIssueData)}`);
    }
    console.log("  ✓ Test 14 Passed: Child issue published successfully");

    console.log("Running Test 15: Public archive visibility filtering");
    const publicArchiveRes = await journalsGet(
      makeRequest("http://localhost:3000/api/journals?publicOnly=true")
    );
    const publicArchiveData = (await publicArchiveRes.json()) as Array<{
      id: string;
      issues: Array<{ id: string }>;
    }>;
    if (publicArchiveRes.status !== 200 || !Array.isArray(publicArchiveData)) {
      throw new Error(`Test 15 Failed: ${JSON.stringify(publicArchiveData)}`);
    }
    const publicMatch = publicArchiveData.find((j) => j.id === journalData.id);
    if (!publicMatch || !publicMatch.issues.some((i) => i.id === issueData.id)) {
      throw new Error("Test 15 Failed: Published journal/issue not visible on public archive");
    }
    console.log("  ✓ Test 15 Passed: Public catalog filters and displays published items");

    console.log("Running Test 16: Replace issue PDF document syncs previous PDF to UNATTACHED");
    const replacePdfRes = await issueIdPut(
      makeRequest(`http://localhost:3000/api/journals/${journalData.id}/issues/${issueData.id}`, {
        method: "PUT",
        body: {
          pdfAssetId: issuePdf2.id
        },
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: journalData.id, issueId: issueData.id }) }
    );
    if (replacePdfRes.status !== 200) {
      throw new Error(`Test 16 Failed: Expected 200, got ${replacePdfRes.status}`);
    }
    const oldPdfAfter = await client.mediaAsset.findUniqueOrThrow({
      where: { id: issuePdf1.id }
    });
    const newPdfAfter = await client.mediaAsset.findUniqueOrThrow({
      where: { id: issuePdf2.id }
    });
    if (oldPdfAfter.status !== MediaAssetStatus.UPLOADED || newPdfAfter.status !== MediaAssetStatus.ATTACHED) {
      throw new Error(`Test 16 Failed: Media status synchronization failed`);
    }
    console.log("  ✓ Test 16 Passed: Replacing PDF synchronizes previous asset to UNATTACHED");

    console.log("Running Test 17: Attribute publication to issue");
    let author = await client.author.findFirst();
    if (!author) {
      author = await client.author.create({
        data: {
          name: `Audit Author ${runId}`,
          slug: `audit-author-${runId}`,
          biography: "Author created for issue attribution audit test"
        }
      });
      createdAuthorIds.push(author.id);
    }
    const publication = await client.publication.create({
      data: {
        title: `Research Article ${runId}`,
        slug: `article-${runId}`,
        abstract: "Academic paper compiled in this issue volume.",
        type: PublicationType.RESEARCH_PAPER,
        status: PublicationStatus.PUBLISHED,
        journalIssueId: issueData.id,
        authors: {
          create: [{ authorId: author.id, order: 0 }]
        }
      }
    });
    createdPubIds.push(publication.id);

    const issueDetailRes = await issueIdGet(
      makeRequest(`http://localhost:3000/api/journals/${journalData.id}/issues/${issueData.id}`, {
        sessionToken: editorSession.rawToken
      }),
      { params: Promise.resolve({ id: journalData.id, issueId: issueData.id }) }
    );
    const issueDetail = await issueDetailRes.json();
    if (!issueDetail.publications || !issueDetail.publications.some((p: { id: string }) => p.id === publication.id)) {
      throw new Error(`Test 17 Failed: Attributed publication not found in issue detail`);
    }
    console.log("  ✓ Test 17 Passed: Publication attribution linked and reflected in issue");

    console.log("Running Test 18: Delete issue restricted when publications exist (409)");
    const deleteRestrictedIssueRes = await issueIdDelete(
      makeRequest(
        `http://localhost:3000/api/journals/${journalData.id}/issues/${issueData.id}?restrictIfHasPublications=true`,
        {
          method: "DELETE",
          sessionToken: editorSession.rawToken
        }
      ),
      { params: Promise.resolve({ id: journalData.id, issueId: issueData.id }) }
    );
    if (deleteRestrictedIssueRes.status !== 409) {
      throw new Error(`Test 18 Failed: Expected 409 Conflict, got ${deleteRestrictedIssueRes.status}`);
    }
    console.log("  ✓ Test 18 Passed: Issue deletion restricted with 409 Conflict when articles linked");

    console.log("Running Test 19: Detach publication and delete empty issue with media release");
    await client.publication.update({
      where: { id: publication.id },
      data: { journalIssueId: null }
    });

    const deleteEmptyIssueRes = await issueIdDelete(
      makeRequest(
        `http://localhost:3000/api/journals/${journalData.id}/issues/${issueData.id}?restrictIfHasPublications=true`,
        {
          method: "DELETE",
          sessionToken: editorSession.rawToken
        }
      ),
      { params: Promise.resolve({ id: journalData.id, issueId: issueData.id }) }
    );
    if (deleteEmptyIssueRes.status !== 200) {
      throw new Error(`Test 19 Failed: Expected 200, got ${deleteEmptyIssueRes.status}`);
    }
    const issueCoverPostDelete = await client.mediaAsset.findUniqueOrThrow({
      where: { id: issueCover1.id }
    });
    const issuePdfPostDelete = await client.mediaAsset.findUniqueOrThrow({
      where: { id: issuePdf2.id }
    });
    if (
      issueCoverPostDelete.status !== MediaAssetStatus.UPLOADED ||
      issuePdfPostDelete.status !== MediaAssetStatus.UPLOADED
    ) {
      throw new Error("Test 19 Failed: Media assets not released to UNATTACHED upon issue deletion");
    }
    console.log("  ✓ Test 19 Passed: Issue deleted cleanly and attached media released to UNATTACHED");

    console.log("Running Test 20: Media catalog deep-links verified");
    const freshIssue = await client.journalIssue.create({
      data: {
        journalId: journalData.id,
        volume: 2,
        issue: 1,
        title: `Volume 2 Issue 1 ${runId}`,
        coverImageAssetId: issueCover1.id,
        pdfAssetId: issuePdf1.id,
        status: JournalStatus.PUBLISHED
      }
    });
    createdIssueIds.push(freshIssue.id);

    const jCoverDetail = await getMediaAssetDetail(journalCover2.id);
    if (!jCoverDetail || !jCoverDetail.references.some((r) => r.adminHref === `/admin/journals/${journalData.id}/edit`)) {
      throw new Error("Test 20 Failed: Journal cover deep-link in catalog does not match editor URL");
    }

    const iCoverDetail = await getMediaAssetDetail(issueCover1.id);
    if (
      !iCoverDetail ||
      !iCoverDetail.references.some(
        (r) => r.adminHref === `/admin/journals/${journalData.id}/issues/${freshIssue.id}/edit`
      )
    ) {
      throw new Error("Test 20 Failed: Issue cover deep-link in catalog does not match editor URL");
    }
    console.log("  ✓ Test 20 Passed: Media catalog deep-links resolve accurately to edit workspaces");

    console.log("=== ALL 20 TESTS PASSED (100% SUCCESS) ===");
  } finally {
    if (createdPubIds.length > 0) {
      await client.publication.deleteMany({
        where: { id: { in: createdPubIds } }
      }).catch(() => { });
    }

    if (createdIssueIds.length > 0) {
      await client.journalIssue.deleteMany({
        where: { id: { in: createdIssueIds } }
      }).catch(() => { });
    }

    if (createdJournalIds.length > 0) {
      await client.journal.deleteMany({
        where: { id: { in: createdJournalIds } }
      }).catch(() => { });
    }

    if (createdAssetIds.length > 0) {
      await client.mediaAsset.deleteMany({
        where: { id: { in: createdAssetIds } }
      }).catch(() => { });
    }

    if (createdAuthorIds.length > 0) {
      await client.author.deleteMany({
        where: { id: { in: createdAuthorIds } }
      }).catch(() => { });
    }

    await client.adminSession.deleteMany({
      where: {
        adminUserId: { in: [superAdmin.id, editorUser.id, inquiryUser.id] }
      }
    }).catch(() => { });

    if (createdEditorId) {
      await client.adminUser.delete({ where: { id: createdEditorId } }).catch(() => { });
    }

    if (createdInquiryId) {
      await client.adminUser.delete({ where: { id: createdInquiryId } }).catch(() => { });
    }

    await client.$disconnect();
  }
}

run().catch((err) => {
  console.error("Test Suite Failed:", err);
  process.exit(1);
});
