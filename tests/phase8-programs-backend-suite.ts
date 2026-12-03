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
    ProgramError,
    ProgramNotFoundError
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

  console.log(`=== STARTING PHASE 8.3.1 PROGRAMS & EVENTS BACKEND SUITE ON ${connection.host} ===`);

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
      "RBAC: SUPER_ADMIN has manage_programs permission"
    );
    assert(
      hasPermission(AdminRole.SUPER_ADMIN, "manage_events") === true,
      "RBAC: SUPER_ADMIN has manage_events permission"
    );
    assert(
      hasPermission(AdminRole.EDITOR, "manage_programs") === true,
      "RBAC: EDITOR has manage_programs permission"
    );
    assert(
      hasPermission(AdminRole.EDITOR, "manage_events") === true,
      "RBAC: EDITOR has manage_events permission"
    );
    assert(
      hasPermission(AdminRole.INQUIRY_MANAGER, "manage_programs") === false,
      "RBAC: INQUIRY_MANAGER cannot manage_programs"
    );
    assert(
      hasPermission(AdminRole.INQUIRY_MANAGER, "manage_events") === false,
      "RBAC: INQUIRY_MANAGER cannot manage_events"
    );

    assert(isValidIanaTimeZone("Asia/Karachi") === true, "Timezone: Asia/Karachi is valid");
    assert(isValidIanaTimeZone("America/New_York") === true, "Timezone: America/New_York is valid");
    assert(isValidIanaTimeZone("Europe/London") === true, "Timezone: Europe/London is valid");
    assert(isValidIanaTimeZone("Invalid/Unknown_Zone") === false, "Timezone: Invalid/Unknown_Zone rejected");

    const utcFromPkt = parseEventDateTime("2026-06-15T15:00:00", "Asia/Karachi");
    assert(
      utcFromPkt.toISOString() === "2026-06-15T10:00:00.000Z",
      "Timezone: Asia/Karachi 15:00 converts accurately to UTC 10:00"
    );

    const utcFromEdt = parseEventDateTime("2026-06-15T10:00:00", "America/New_York");
    assert(
      utcFromEdt.toISOString() === "2026-06-15T14:00:00.000Z",
      "Timezone: America/New_York summer (EDT UTC-4) 10:00 converts to UTC 14:00"
    );

    const utcFromEst = parseEventDateTime("2026-01-15T10:00:00", "America/New_York");
    assert(
      utcFromEst.toISOString() === "2026-01-15T15:00:00.000Z",
      "Timezone: America/New_York winter (EST UTC-5) 10:00 converts to UTC 15:00"
    );

    let springForwardGapCaught = false;
    try {
      parseEventDateTime("2026-03-08T02:30:00", "America/New_York");
    } catch (e: any) {
      if (e.message.includes("does not exist in timezone")) {
        springForwardGapCaught = true;
      }
    }
    assert(springForwardGapCaught, "Timezone: Non-existent local time during DST spring-forward is rejected");

    let fallBackAmbiguityCaught = false;
    try {
      parseEventDateTime("2026-11-01T01:30:00", "America/New_York");
    } catch (e: any) {
      if (e.message.includes("occurs twice in timezone")) {
        fallBackAmbiguityCaught = true;
      }
    }
    assert(fallBackAmbiguityCaught, "Timezone: Ambiguous local time during DST fall-back without offset is rejected");

    const resolvedEdt = parseEventDateTime("2026-11-01T01:30:00-04:00", "America/New_York");
    assert(
      resolvedEdt.toISOString() === "2026-11-01T05:30:00.000Z",
      "Timezone: Explicit -04:00 offset resolves DST fall-back ambiguity to EDT instant"
    );

    const resolvedEst = parseEventDateTime("2026-11-01T01:30:00-05:00", "America/New_York");
    assert(
      resolvedEst.toISOString() === "2026-11-01T06:30:00.000Z",
      "Timezone: Explicit -05:00 offset resolves DST fall-back ambiguity to EST instant"
    );

    const testDate = new Date("2026-06-15T14:00:00.000Z");
    const testDateEnd = new Date("2026-06-15T16:00:00.000Z");
    const formattedDate = formatEventDate(testDate, "America/New_York");
    const formattedTime = formatEventTime(testDate, "America/New_York");
    const formattedRange = formatEventTimeRange(testDate, testDateEnd, "America/New_York");

    assert(formattedDate.includes("Jun 15, 2026"), "Timezone: Localized date formatting for America/New_York");
    assert(formattedTime.includes("10:00 AM"), "Timezone: Localized time formatting for America/New_York (10:00 AM EDT)");
    assert(formattedRange.includes("10:00 AM") && formattedRange.includes("12:00 PM"), "Timezone: Localized time range formatting");

    const invalidDateRangeParsed = eventCreateSchema.safeParse({
      title: "Test Event",
      summary: "Event with reversed dates",
      timezone: "UTC",
      startDateTime: "2026-06-15T14:00:00Z",
      endDateTime: "2026-06-15T12:00:00Z"
    });
    assert(
      !invalidDateRangeParsed.success && invalidDateRangeParsed.error.issues.some(e => e.path.includes("endDateTime")),
      "Validation: End date before start date is rejected"
    );

    const testCoverAsset = await client.mediaAsset.create({
      data: {
        publicId: `p831-test-prog-cover-${Date.now()}`,
        secureUrl: "https://res.cloudinary.com/aipp/image/upload/v1/aipp/programs/covers/test.jpg",
        originalFilename: "program-cover.jpg",
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 85000,
        folder: "aipp/programs/covers",
        mediaType: MediaAssetType.IMAGE,
        provider: MediaProvider.CLOUDINARY,
        status: MediaAssetStatus.UPLOADED
      }
    });
    createdMediaAssetIds.push(testCoverAsset.id);

    const program1 = await createProgram({
      title: "Executive Leadership Program 2026",
      slug: `exec-leadership-${Date.now()}`,
      subtitle: "Advancing strategic policy dialogue",
      description: "A flagship program designed for senior policy makers and researchers.",
      category: "Leadership & Strategy",
      featured: true,
      orderIndex: 1,
      coverImageAssetId: testCoverAsset.id
    });
    createdProgramIds.push(program1.id);

    assert(program1.status === ContentStatus.DRAFT, "Program CRUD: New program defaults to DRAFT status");
    assert(program1.featured === true, "Program CRUD: Featured flag stored accurately");
    assert(program1.category === "Leadership & Strategy", "Program CRUD: Category stored accurately");
    assert(program1.coverImageAsset?.id === testCoverAsset.id, "Program CRUD: Cover image associated");

    const assetAfterAttach = await client.mediaAsset.findUnique({
      where: { id: testCoverAsset.id }
    });
    assert(
      assetAfterAttach?.status === MediaAssetStatus.ATTACHED,
      "Media Lifecycle: MediaAsset status transitioned to ATTACHED when linked to Program"
    );

    const updatedProgram1 = await updateProgram(program1.id, {
      subtitle: "Updated strategic policy dialogue",
      status: "PUBLISHED"
    });
    assert(updatedProgram1.status === ContentStatus.PUBLISHED, "Program CRUD: Transitioned to PUBLISHED");
    assert(updatedProgram1.subtitle === "Updated strategic policy dialogue", "Program CRUD: Subtitle updated");

    const adminProgramsList = await listAdminPrograms({
      page: 1,
      limit: 10,
      search: "Leadership",
      sort: "newest"
    });
    assert(
      adminProgramsList.items.some(p => p.id === program1.id),
      "Admin Programs: Program found via search query"
    );

    const publicProgramsList = await listPublicPrograms({
      page: 1,
      limit: 10,
      category: "Leadership & Strategy"
    });
    assert(
      publicProgramsList.items.some(p => p.id === program1.id),
      "Public Programs: Published program returned in public listing"
    );

    const standaloneEvent = await createEvent({
      title: "Annual Geopolitics Symposium 2026",
      slug: `geopolitics-symposium-${Date.now()}`,
      summary: "High-level diplomatic roundtable on multilateral engagement.",
      format: "HYBRID",
      locationName: "Islamabad Marriott Hotel",
      locationAddress: "Aga Khan Road, Shalimar 5, Islamabad",
      virtualMeetingUrl: "https://zoom.us/j/9876543210",
      isVirtualUrlPrivate: true,
      internalNotes: "Confidential briefing room notes for moderators.",
      registrationUrl: "https://aipp.org.pk/register/symposium-2026",
      startDateTime: "2026-07-20T09:00:00",
      endDateTime: "2026-07-20T17:00:00",
      timezone: "Asia/Karachi",
      capacity: 150,
      eventStatus: "SCHEDULED",
      status: "PUBLISHED"
    });
    createdEventIds.push(standaloneEvent.id);

    assert(standaloneEvent.programId === null, "Event CRUD: Standalone event created without programId");
    assert(standaloneEvent.status === ContentStatus.PUBLISHED, "Event CRUD: Standalone event published independently");
    assert(standaloneEvent.eventStatus === EventStatus.SCHEDULED, "Event CRUD: Operational status is SCHEDULED");
    assert(standaloneEvent.startDateTime.toISOString() === "2026-07-20T04:00:00.000Z", "Event CRUD: Start UTC converted accurately (PKT 09:00 -> UTC 04:00)");

    const nestedEvent = await createEvent({
      programId: program1.id,
      title: "Leadership Policy Roundtable 1",
      slug: `leadership-roundtable-1-${Date.now()}`,
      summary: "First working session of the Executive Leadership Program.",
      format: "IN_PERSON",
      locationName: "AIPP Headquarters",
      startDateTime: "2026-08-10T10:00:00",
      endDateTime: "2026-08-10T13:00:00",
      timezone: "Asia/Karachi",
      status: "PUBLISHED"
    });
    createdEventIds.push(nestedEvent.id);

    assert(nestedEvent.programId === program1.id, "Event CRUD: Nested event linked to parent program");

    const programDetailWithEvents = await getPublicProgramBySlug(program1.slug);
    assert(
      programDetailWithEvents !== null && programDetailWithEvents.events.some(e => e.id === nestedEvent.id),
      "Public Programs: Public program detail includes nested published event"
    );

    const publicStandalone = await getPublicEventBySlug(standaloneEvent.slug);
    assert(publicStandalone !== null, "Public Events: Standalone published event is retrievable publicly");
    assert(publicStandalone?.virtualMeetingUrl === null, "Public DTO: Private virtual meeting URL is masked/excluded");
    assert(!("internalNotes" in (publicStandalone || {})), "Public DTO: Internal notes excluded from public response");
    assert(typeof publicStandalone?.formattedDateTime === "string", "Public DTO: Localized formattedDateTime included");

    const draftParentProgram = await createProgram({
      title: "Draft Future Initiatives Program",
      slug: `draft-initiatives-${Date.now()}`,
      description: "An unpublished program under internal review.",
      category: "Research",
      status: "DRAFT"
    });
    createdProgramIds.push(draftParentProgram.id);

    const nestedInDraftEvent = await createEvent({
      programId: draftParentProgram.id,
      title: "Nested In Draft Event",
      slug: `nested-in-draft-${Date.now()}`,
      summary: "An event whose parent program is unpublished draft.",
      startDateTime: "2026-09-01T10:00:00",
      endDateTime: "2026-09-01T12:00:00",
      timezone: "Asia/Karachi",
      status: "PUBLISHED"
    });
    createdEventIds.push(nestedInDraftEvent.id);

    const publicListingWithDraftParent = await listPublicEvents({
      page: 1,
      limit: 50
    });
    assert(
      !publicListingWithDraftParent.items.some(e => e.id === nestedInDraftEvent.id),
      "Visibility Inheritance: Event published in DRAFT parent program is HIDDEN from public event listing"
    );

    const publicDetailDraftParent = await getPublicEventBySlug(nestedInDraftEvent.slug);
    assert(
      publicDetailDraftParent === null,
      "Visibility Inheritance: Event published in DRAFT parent program is HIDDEN from public event detail"
    );

    await updateProgram(draftParentProgram.id, { status: "PUBLISHED" });
    const publicListingAfterParentPublish = await listPublicEvents({
      page: 1,
      limit: 50
    });
    assert(
      publicListingAfterParentPublish.items.some(e => e.id === nestedInDraftEvent.id),
      "Visibility Inheritance: Nested event BECOMES VISIBLE once parent program is PUBLISHED"
    );

    let deleteProgramWithEventsCaught = false;
    try {
      await deleteProgram(program1.id);
    } catch (e: any) {
      if (e instanceof ProgramError && e.status === 400) {
        deleteProgramWithEventsCaught = true;
      }
    }
    assert(
      deleteProgramWithEventsCaught,
      "Deletion Rules: Deleting a program with existing events is strictly rejected"
    );

    let deletePublishedEventCaught = false;
    try {
      await deleteEvent(standaloneEvent.id);
    } catch (e: any) {
      if (e instanceof ProgramError && e.status === 400) {
        deletePublishedEventCaught = true;
      }
    }
    assert(
      deletePublishedEventCaught,
      "Deletion Rules: Deleting a published event is strictly rejected"
    );

    await updateEvent(standaloneEvent.id, { status: "ARCHIVED" });
    const deletedStandalone = await deleteEvent(standaloneEvent.id);
    assert(deletedStandalone.success === true, "Deletion Rules: Deleting an un-published/archived event succeeds");

    const remainingEventIndex = createdEventIds.indexOf(standaloneEvent.id);
    if (remainingEventIndex !== -1) {
      createdEventIds.splice(remainingEventIndex, 1);
    }

    const programWithoutEvents = await createProgram({
      title: "Temporary Detach Program",
      slug: `temp-detach-${Date.now()}`,
      description: "Testing media asset detachment and status reverting.",
      category: "Test",
      coverImageAssetId: testCoverAsset.id
    });
    createdProgramIds.push(programWithoutEvents.id);

    await updateProgram(program1.id, { coverImageAssetId: null });

    const assetStillAttached = await client.mediaAsset.findUnique({
      where: { id: testCoverAsset.id }
    });
    assert(
      assetStillAttached?.status === MediaAssetStatus.ATTACHED,
      "Media Lifecycle: Shared media asset remains ATTACHED while still referenced by another program"
    );

    await updateProgram(programWithoutEvents.id, { coverImageAssetId: null });
    const assetRevertedToUploaded = await client.mediaAsset.findUnique({
      where: { id: testCoverAsset.id }
    });
    assert(
      assetRevertedToUploaded?.status === MediaAssetStatus.UPLOADED,
      "Media Lifecycle: Media asset status reverts to UPLOADED when references reach 0"
    );

    await deleteProgram(programWithoutEvents.id);
    const progIndex = createdProgramIds.indexOf(programWithoutEvents.id);
    if (progIndex !== -1) {
      createdProgramIds.splice(progIndex, 1);
    }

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

    console.log(`\nAll ${totalTests} tests passed successfully!`);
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
