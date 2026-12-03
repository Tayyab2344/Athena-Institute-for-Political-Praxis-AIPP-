import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

const connection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = connection.url;

async function run() {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.includes("ep-bitter-haze")) {
    throw new Error("SAFETY VIOLATION: Production database targeted!");
  }

  const {
    ContentStatus,
    EventFormat,
    EventStatus,
    MediaAssetStatus,
    MediaAssetType,
    MediaProvider,
    AdminRole
  } = await import("@prisma/client");
  const { prisma: client } = await import("@/lib/prisma");
  const { hasPermission } = await import("@/lib/auth/permissions");
  const {
    createProgram,
    updateProgram,
    deleteProgram,
    getAdminProgramById,
    listAdminPrograms,
    listPublicPrograms,
    getPublicProgramBySlug,
    createEvent,
    updateEvent,
    deleteEvent,
    getAdminEventById,
    listAdminEvents,
    listPublicEvents,
    getPublicEventBySlug,
    ProgramError
  } = await import("@/lib/programs/service");
  const {
    isValidIanaTimeZone,
    parseEventDateTime,
    formatEventDate,
    formatEventTime,
    formatEventDateTime,
    formatEventTimeRange
  } = await import("@/lib/events/timezone");
  const {
    programCreateSchema,
    eventCreateSchema
  } = await import("@/lib/validations/program");

  for (let i = 0; i < 5; i++) {
    try {
      await client.$connect();
      break;
    } catch (e) {
      if (i === 4) throw e;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  console.log(`=== STARTING PHASE 8.3.2 PROGRAMS & EVENTS ADMIN SUITE ON ${connection.host} ===`);

  const createdProgramIds: string[] = [];
  const createdEventIds: string[] = [];
  const createdMediaAssetIds: string[] = [];

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition: boolean, testName: string, details?: string) {
    totalTests++;
    if (!condition) {
      console.error(`FAIL [${totalTests}]: ${testName}${details ? " - " + details : ""}`);
      throw new Error(`Test failed: ${testName}`);
    }
    passedTests++;
    console.log(`PASS [${totalTests}]: ${testName}`);
  }

  try {
    assert(
      hasPermission(AdminRole.SUPER_ADMIN, "manage_programs") === true,
      "Permissions: SUPER_ADMIN has manage_programs"
    );
    assert(
      hasPermission(AdminRole.SUPER_ADMIN, "manage_events") === true,
      "Permissions: SUPER_ADMIN has manage_events"
    );
    assert(
      hasPermission(AdminRole.EDITOR, "manage_programs") === true,
      "Permissions: EDITOR has manage_programs"
    );
    assert(
      hasPermission(AdminRole.EDITOR, "manage_events") === true,
      "Permissions: EDITOR has manage_events"
    );
    assert(
      hasPermission(AdminRole.INQUIRY_MANAGER, "manage_programs") === false,
      "Permissions: INQUIRY_MANAGER strictly denied manage_programs"
    );
    assert(
      hasPermission(AdminRole.INQUIRY_MANAGER, "manage_events") === false,
      "Permissions: INQUIRY_MANAGER strictly denied manage_events"
    );

    const testCoverAsset = await client.mediaAsset.create({
      data: {
        publicId: `p832-test-cover-${Date.now()}`,
        secureUrl: "https://res.cloudinary.com/aipp/image/upload/v1/aipp/programs/covers/p832-cover.jpg",
        originalFilename: "strategic-dialogue.jpg",
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 124000,
        folder: "aipp/programs/covers",
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        status: MediaAssetStatus.UPLOADED
      }
    });
    createdMediaAssetIds.push(testCoverAsset.id);

    const programA = await createProgram({
      title: "Regional Security & Economic Cooperation 2026",
      slug: `regional-security-${Date.now()}`,
      subtitle: "High-level multilateral diplomacy and economic corridor dialogue",
      description: "Comprehensive multi-track diplomatic initiative bringing together policy architects, regional strategists, and economists.",
      category: "Diplomacy & Security",
      featured: true,
      orderIndex: 5,
      coverImageAssetId: testCoverAsset.id
    });
    createdProgramIds.push(programA.id);

    assert(programA.status === ContentStatus.DRAFT, "Program Admin: Newly created program defaults to DRAFT");
    assert(programA.featured === true, "Program Admin: Featured boolean flag persisted");
    assert(programA.orderIndex === 5, "Program Admin: Custom order index persisted");
    assert(programA.coverImageAssetId === testCoverAsset.id, "Program Admin: Cover media asset linked");

    const coverAssetAfterAttach = await client.mediaAsset.findUnique({
      where: { id: testCoverAsset.id }
    });
    assert(
      coverAssetAfterAttach?.status === MediaAssetStatus.ATTACHED,
      "Media Lifecycle: MediaAsset status transitioned to ATTACHED"
    );

    const updatedProgramA = await updateProgram(programA.id, {
      subtitle: "Updated multilateral diplomacy and economic corridor dialogue",
      orderIndex: 2,
      status: "PUBLISHED"
    });
    assert(updatedProgramA.status === ContentStatus.PUBLISHED, "Program Admin: Updated status to PUBLISHED");
    assert(updatedProgramA.orderIndex === 2, "Program Admin: Updated order index to 2");

    const programListSearch = await listAdminPrograms({
      page: 1,
      limit: 10,
      search: "Regional Security",
      category: "Diplomacy & Security",
      status: "PUBLISHED",
      featured: "true",
      sort: "order"
    });
    assert(
      programListSearch.items.some(p => p.id === programA.id),
      "Program Admin Listing: Filter by search, category, status, featured, and sort returns created program"
    );

    const standaloneEvent = await createEvent({
      title: "Global South Technology Policy Forum 2026",
      slug: `tech-policy-forum-${Date.now()}`,
      summary: "Interdisciplinary forum on artificial intelligence, algorithmic governance, and sovereign compute in developing economies.",
      descriptionHtml: "<p>The Global South Technology Policy Forum explores emerging frameworks for technology equity.</p>",
      format: "HYBRID",
      locationName: "Islamabad Serena Hotel",
      locationAddress: "Khayaban-e-Suhrawardy, Sector G-5/1, Islamabad",
      virtualMeetingUrl: "https://zoom.us/j/1234567890",
      isVirtualUrlPrivate: true,
      internalNotes: "Private technical check at 08:30 PKT. Moderator briefing completed.",
      registrationUrl: "https://aipp.org.pk/register/tech-forum-2026",
      registrationDeadline: "2026-08-14T23:59:00",
      startDateTime: "2026-08-15T09:30:00",
      endDateTime: "2026-08-15T18:00:00",
      timezone: "Asia/Karachi",
      capacity: 200,
      eventStatus: "SCHEDULED",
      status: "PUBLISHED"
    });
    createdEventIds.push(standaloneEvent.id);

    assert(standaloneEvent.programId === null, "Event Admin: Standalone event created without programId");
    assert(standaloneEvent.eventStatus === EventStatus.SCHEDULED, "Event Admin: Operational status is SCHEDULED");
    assert(standaloneEvent.status === ContentStatus.PUBLISHED, "Event Admin: Editorial publication status is PUBLISHED");
    assert(standaloneEvent.startDateTime.toISOString() === "2026-08-15T04:30:00.000Z", "Timezone Engine: PKT 09:30 converted accurately to UTC 04:30");

    const nestedEventA = await createEvent({
      programId: programA.id,
      title: "Corridor Geopolitics Roundtable",
      slug: `corridor-geopolitics-${Date.now()}`,
      summary: "First working panel session of the Regional Security & Economic Cooperation Initiative.",
      format: "IN_PERSON",
      locationName: "AIPP Conference Suite",
      startDateTime: "2026-09-10T14:00:00",
      endDateTime: "2026-09-10T17:30:00",
      timezone: "Asia/Karachi",
      eventStatus: "SCHEDULED",
      status: "PUBLISHED"
    });
    createdEventIds.push(nestedEventA.id);

    assert(nestedEventA.programId === programA.id, "Event Admin: Nested event successfully associated with parent Program");

    const adminEventDetail = await getAdminEventById(nestedEventA.id);
    assert(adminEventDetail.program?.id === programA.id, "Event Admin: Admin detail includes parent program metadata");
    assert(typeof adminEventDetail.formattedDateTime === "string", "Event Admin: Formatted localized datetime present in admin detail");

    const publicStandaloneDetail = await getPublicEventBySlug(standaloneEvent.slug);
    assert(publicStandaloneDetail !== null, "Public DTO: Standalone published event is retrievable publicly");
    assert(publicStandaloneDetail?.virtualMeetingUrl === null, "Public Security: Private virtual meeting URL is masked (null)");
    assert(!("internalNotes" in (publicStandaloneDetail || {})), "Public Security: Internal notes stripped from public response");

    const draftProgram = await createProgram({
      title: "Internal Draft Strategic Study",
      slug: `internal-draft-study-${Date.now()}`,
      description: "An unpublished research program under editorial review.",
      category: "Research & Analytics",
      status: "DRAFT"
    });
    createdProgramIds.push(draftProgram.id);

    const nestedInDraft = await createEvent({
      programId: draftProgram.id,
      title: "Closed Door Advisory Working Group",
      slug: `closed-advisory-${Date.now()}`,
      summary: "Working group session within draft program.",
      startDateTime: "2026-10-05T11:00:00",
      endDateTime: "2026-10-05T13:00:00",
      timezone: "Asia/Karachi",
      status: "PUBLISHED"
    });
    createdEventIds.push(nestedInDraft.id);

    const publicListingBeforeParentPublish = await listPublicEvents({ page: 1, limit: 50 });
    assert(
      !publicListingBeforeParentPublish.items.some(e => e.id === nestedInDraft.id),
      "Visibility Inheritance: Nested event in DRAFT program is hidden from public events listing"
    );

    const publicDetailBeforeParentPublish = await getPublicEventBySlug(nestedInDraft.slug);
    assert(
      publicDetailBeforeParentPublish === null,
      "Visibility Inheritance: Nested event in DRAFT program is hidden from public event detail"
    );

    await updateProgram(draftProgram.id, { status: "PUBLISHED" });
    const publicListingAfterParentPublish = await listPublicEvents({ page: 1, limit: 50 });
    assert(
      publicListingAfterParentPublish.items.some(e => e.id === nestedInDraft.id),
      "Visibility Inheritance: Nested event becomes visible publicly once parent program is PUBLISHED"
    );

    let deleteProgramWithEventsBlocked = false;
    try {
      await deleteProgram(programA.id);
    } catch (err: any) {
      if (err instanceof ProgramError && err.status === 400 && err.message.includes("associated event")) {
        deleteProgramWithEventsBlocked = true;
      }
    }
    assert(deleteProgramWithEventsBlocked, "Deletion Restriction: Cannot delete program with existing associated events");

    let deletePublishedEventBlocked = false;
    try {
      await deleteEvent(standaloneEvent.id);
    } catch (err: any) {
      if (err instanceof ProgramError && err.status === 400 && err.message.includes("Published events cannot be deleted")) {
        deletePublishedEventBlocked = true;
      }
    }
    assert(deletePublishedEventBlocked, "Deletion Restriction: Cannot delete published event directly");

    await updateEvent(standaloneEvent.id, { status: "ARCHIVED" });
    const deleteArchivedResult = await deleteEvent(standaloneEvent.id);
    assert(deleteArchivedResult.success === true, "Deletion: Deleting an archived event succeeds");

    const standaloneIdx = createdEventIds.indexOf(standaloneEvent.id);
    if (standaloneIdx !== -1) {
      createdEventIds.splice(standaloneIdx, 1);
    }

    const edtInstant = parseEventDateTime("2026-07-04T12:00:00", "America/New_York");
    assert(edtInstant.toISOString() === "2026-07-04T16:00:00.000Z", "Timezone UX: America/New_York Summer EDT UTC-4 converts accurately");

    const estInstant = parseEventDateTime("2026-12-04T12:00:00", "America/New_York");
    assert(estInstant.toISOString() === "2026-12-04T17:00:00.000Z", "Timezone UX: America/New_York Winter EST UTC-5 converts accurately");

    let dstGapErrorCaught = false;
    try {
      parseEventDateTime("2026-03-08T02:30:00", "America/New_York");
    } catch (err: any) {
      if (err.message.includes("does not exist in timezone")) {
        dstGapErrorCaught = true;
      }
    }
    assert(dstGapErrorCaught, "Timezone UX: Non-existent local time in DST spring-forward gap is rejected");

    let dstAmbiguityCaught = false;
    try {
      parseEventDateTime("2026-11-01T01:30:00", "America/New_York");
    } catch (err: any) {
      if (err.message.includes("occurs twice in timezone")) {
        dstAmbiguityCaught = true;
      }
    }
    assert(dstAmbiguityCaught, "Timezone UX: Ambiguous local time in DST fall-back without offset is rejected");

    const disambiguatedEdt = parseEventDateTime("2026-11-01T01:30:00-04:00", "America/New_York");
    assert(disambiguatedEdt.toISOString() === "2026-11-01T05:30:00.000Z", "Timezone UX: Explicit -04:00 offset resolves ambiguous time to EDT instant");

    const disambiguatedEst = parseEventDateTime("2026-11-01T01:30:00-05:00", "America/New_York");
    assert(disambiguatedEst.toISOString() === "2026-11-01T06:30:00.000Z", "Timezone UX: Explicit -05:00 offset resolves ambiguous time to EST instant");

    const invalidDeadlineSchema = eventCreateSchema.safeParse({
      title: "Invalid Deadline Event",
      summary: "Testing registration deadline after end date",
      timezone: "Asia/Karachi",
      startDateTime: "2026-08-20T10:00:00",
      endDateTime: "2026-08-20T12:00:00",
      registrationDeadline: "2026-08-20T14:00:00"
    });
    assert(
      !invalidDeadlineSchema.success && invalidDeadlineSchema.error.issues.some(i => i.path.includes("registrationDeadline")),
      "Validation: Registration deadline after event end date is rejected"
    );

    const safeUrlTest = eventCreateSchema.safeParse({
      title: "Safe URL Event",
      summary: "Testing safe URLs",
      timezone: "UTC",
      startDateTime: "2026-09-01T10:00:00Z",
      endDateTime: "2026-09-01T12:00:00Z",
      registrationUrl: "javascript:alert(1)"
    });
    assert(
      !safeUrlTest.success,
      "Validation: Unsafe javascript: URI in registrationUrl is rejected"
    );

    const countUsers = await client.adminUser.count();
    const countRateLimit = await client.rateLimitRecord.count();
    const countInquiries = await client.contactInquiry.count();
    const countInquiryNotes = await client.inquiryNote.count();
    const countInquiryActivities = await client.inquiryActivity.count();
    const countEmailOutbox = await client.emailOutbox.count();

    assert(countUsers === 4, "Data Preservation: AdminUser count preserved (4)");
    assert(countRateLimit === 20, "Data Preservation: RateLimitRecord count preserved (20)");
    assert(countInquiries === 160, "Data Preservation: ContactInquiry count preserved (160)");
    assert(countInquiryNotes === 5, "Data Preservation: InquiryNote count preserved (5)");
    assert(countInquiryActivities === 148, "Data Preservation: InquiryActivity count preserved (148)");
    assert(countEmailOutbox === 3, "Data Preservation: EmailOutbox count preserved (3)");

    console.log(`\nAll ${totalTests} Phase 8.3.2 tests passed successfully!`);
  } finally {
    if (createdEventIds.length > 0) {
      await client.programEvent.deleteMany({
        where: { id: { in: createdEventIds } }
      });
    }

    if (createdProgramIds.length > 0) {
      await client.program.deleteMany({
        where: { id: { in: createdProgramIds } }
      });
    }

    if (createdMediaAssetIds.length > 0) {
      await client.mediaAsset.deleteMany({
        where: { id: { in: createdMediaAssetIds } }
      });
    }

    await client.$disconnect();
  }
}

run().catch((error) => {
  console.error("Test suite execution failed:", error);
  process.exit(1);
});

