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
    AdminRole
  } = await import("@prisma/client");
  const { prisma: client } = await import("@/lib/prisma");
  const {
    createProgram,
    deleteProgram,
    listPublicPrograms,
    getPublicProgramBySlug,
    createEvent,
    deleteEvent,
    listPublicEvents,
    getPublicEventBySlug
  } = await import("@/lib/programs/service");
  const {
    formatEventDate,
    formatEventTimeRange
  } = await import("@/lib/events/timezone");
  const { createAdminSession } = await import("@/lib/auth/session");
  const sitemap = (await import("@/app/sitemap")).default;

  for (let i = 0; i < 5; i++) {
    try {
      await client.$connect();
      break;
    } catch (e) {
      if (i === 4) throw e;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  let totalTests = 0;
  let passedTests = 0;

  function assert(condition: boolean, message: string) {
    totalTests++;
    if (!condition) {
      console.error(`FAILED: ${message}`);
      throw new Error(`Assertion failed: ${message}`);
    }
    passedTests++;
    console.log(`PASSED: ${message}`);
  }

  console.log("==================================================");
  console.log("  PHASE 8.3.3 PROGRAMS & EVENTS PUBLIC SUITE");
  console.log("==================================================");
  console.log(`Rehearsal Target: ${new URL(connection.url).hostname}`);

  const stamp = Date.now();
  const createdProgramIds: string[] = [];
  const createdEventIds: string[] = [];

  try {
    const pubProgram = await createProgram({
      title: `Public Program Test ${stamp}`,
      slug: `pub-prog-${stamp}`,
      subtitle: "Published Program Subtitle",
      description: "Comprehensive public program description for testing.",
      category: "Diplomacy & Security",
      featured: true,
      status: "PUBLISHED"
    });
    createdProgramIds.push(pubProgram.id);

    const draftProgram = await createProgram({
      title: `Draft Program Test ${stamp}`,
      slug: `draft-prog-${stamp}`,
      subtitle: "Draft Program Subtitle",
      description: "Draft program description hidden from public queries.",
      category: "Leadership & Strategy",
      featured: false,
      status: "DRAFT"
    });
    createdProgramIds.push(draftProgram.id);

    const pubList = await listPublicPrograms({ page: 1, limit: 50 });
    const foundPubInList = pubList.items.some((p) => p.id === pubProgram.id);
    const foundDraftInList = pubList.items.some((p) => p.id === draftProgram.id);

    assert(foundPubInList, "Published program appears in listPublicPrograms response");
    assert(!foundDraftInList, "Draft program is excluded from listPublicPrograms response");

    const pubBySlug = await getPublicProgramBySlug(pubProgram.slug);
    assert(pubBySlug !== null && pubBySlug.id === pubProgram.id, "getPublicProgramBySlug returns published program");

    const draftBySlug = await getPublicProgramBySlug(draftProgram.slug);
    assert(draftBySlug === null, "getPublicProgramBySlug returns null for draft program");

    const standaloneEvent = await createEvent({
      title: `Standalone Public Event ${stamp}`,
      slug: `standalone-ev-${stamp}`,
      summary: "Standalone institutional symposium without parent program.",
      format: "IN_PERSON",
      locationName: "Islamabad Marriott",
      locationAddress: "Aga Khan Road, Islamabad",
      registrationUrl: "https://aipp.org.pk/register/standalone",
      startDateTime: "2026-11-15T09:00:00",
      endDateTime: "2026-11-15T17:00:00",
      timezone: "Asia/Karachi",
      status: "PUBLISHED"
    });
    createdEventIds.push(standaloneEvent.id);

    const nestedInPubProgramEvent = await createEvent({
      programId: pubProgram.id,
      title: `Nested in Published Program Event ${stamp}`,
      slug: `nested-pub-ev-${stamp}`,
      summary: "Event linked to a published program.",
      format: "HYBRID",
      locationName: "Pak-China Friendship Centre",
      locationAddress: "Garden Avenue, Islamabad",
      registrationUrl: "https://aipp.org.pk/register/nested-pub",
      startDateTime: "2026-12-01T10:00:00",
      endDateTime: "2026-12-01T15:00:00",
      timezone: "Asia/Karachi",
      status: "PUBLISHED"
    });
    createdEventIds.push(nestedInPubProgramEvent.id);

    const nestedInDraftProgramEvent = await createEvent({
      programId: draftProgram.id,
      title: `Nested in Draft Program Event ${stamp}`,
      slug: `nested-draft-ev-${stamp}`,
      summary: "Event linked to a draft program.",
      format: "VIRTUAL",
      virtualMeetingUrl: "https://zoom.us/j/1234567890",
      isVirtualUrlPrivate: false,
      startDateTime: "2026-12-05T14:00:00",
      endDateTime: "2026-12-05T16:00:00",
      timezone: "Asia/Karachi",
      status: "PUBLISHED"
    });
    createdEventIds.push(nestedInDraftProgramEvent.id);

    const draftEvent = await createEvent({
      title: `Draft Event Test ${stamp}`,
      slug: `draft-ev-${stamp}`,
      summary: "Draft event hidden from public.",
      format: "IN_PERSON",
      startDateTime: "2026-12-10T10:00:00",
      endDateTime: "2026-12-10T12:00:00",
      timezone: "Asia/Karachi",
      status: "DRAFT"
    });
    createdEventIds.push(draftEvent.id);

    const cancelledEvent = await createEvent({
      title: `Cancelled Event Test ${stamp}`,
      slug: `cancelled-ev-${stamp}`,
      summary: "Cancelled symposium that remains published for notice.",
      format: "HYBRID",
      startDateTime: "2026-12-20T10:00:00",
      endDateTime: "2026-12-20T13:00:00",
      timezone: "Asia/Karachi",
      eventStatus: "CANCELLED",
      status: "PUBLISHED"
    });
    createdEventIds.push(cancelledEvent.id);

    const eventsList = await listPublicEvents({ page: 1, limit: 100 });
    const eventIdsInList = eventsList.items.map((e) => e.id);

    assert(eventIdsInList.includes(standaloneEvent.id), "Standalone published event appears in listPublicEvents");
    assert(eventIdsInList.includes(nestedInPubProgramEvent.id), "Nested event with published parent appears in listPublicEvents");
    assert(!eventIdsInList.includes(nestedInDraftProgramEvent.id), "Nested event with DRAFT parent is excluded from listPublicEvents");
    assert(!eventIdsInList.includes(draftEvent.id), "Draft event is excluded from listPublicEvents");
    assert(eventIdsInList.includes(cancelledEvent.id), "Cancelled published event remains visible in listPublicEvents");

    const cancelledInList = eventsList.items.find((e) => e.id === cancelledEvent.id);
    assert(cancelledInList?.isCancelled === true || cancelledInList?.eventStatus === "CANCELLED", "Cancelled event retains cancelled indicator in public listing");

    const standaloneBySlug = await getPublicEventBySlug(standaloneEvent.slug);
    assert(standaloneBySlug !== null && standaloneBySlug.id === standaloneEvent.id, "getPublicEventBySlug returns standalone published event");

    const nestedInPubBySlug = await getPublicEventBySlug(nestedInPubProgramEvent.slug);
    assert(nestedInPubBySlug !== null && nestedInPubBySlug.id === nestedInPubProgramEvent.id, "getPublicEventBySlug returns nested event under published program");

    const nestedInDraftBySlug = await getPublicEventBySlug(nestedInDraftProgramEvent.slug);
    assert(nestedInDraftBySlug === null, "getPublicEventBySlug returns null for nested event under DRAFT program");

    const draftEvBySlug = await getPublicEventBySlug(draftEvent.slug);
    assert(draftEvBySlug === null, "getPublicEventBySlug returns null for draft event");

    const privateUrlEvent = await createEvent({
      title: `Private URL Event ${stamp}`,
      slug: `private-url-ev-${stamp}`,
      summary: "Event with private virtual meeting URL.",
      format: "VIRTUAL",
      virtualMeetingUrl: "https://zoom.us/j/secretmeeting999",
      isVirtualUrlPrivate: true,
      startDateTime: "2026-11-28T14:00:00",
      endDateTime: "2026-11-28T16:00:00",
      timezone: "Asia/Karachi",
      status: "PUBLISHED"
    });
    createdEventIds.push(privateUrlEvent.id);

    const publicPrivateEvent = await getPublicEventBySlug(privateUrlEvent.slug);
    assert(publicPrivateEvent !== null, "Private URL event found");
    assert(publicPrivateEvent?.virtualMeetingUrl === null, "virtualMeetingUrl is strictly masked to null when isVirtualUrlPrivate is true");

    const publicUrlEvent = await createEvent({
      title: `Public URL Event ${stamp}`,
      slug: `public-url-ev-${stamp}`,
      summary: "Event with public virtual meeting URL.",
      format: "VIRTUAL",
      virtualMeetingUrl: "https://aipp.org.pk/live/stream",
      isVirtualUrlPrivate: false,
      startDateTime: "2026-11-29T14:00:00",
      endDateTime: "2026-11-29T16:00:00",
      timezone: "Asia/Karachi",
      status: "PUBLISHED"
    });
    createdEventIds.push(publicUrlEvent.id);

    const publicPublicEvent = await getPublicEventBySlug(publicUrlEvent.slug);
    assert(publicPublicEvent?.virtualMeetingUrl === "https://aipp.org.pk/live/stream", "virtualMeetingUrl is preserved when isVirtualUrlPrivate is false");

    const nyEvent = await createEvent({
      title: `New York Delegations Event ${stamp}`,
      slug: `ny-event-${stamp}`,
      summary: "UN General Assembly side session.",
      format: "IN_PERSON",
      startDateTime: "2026-09-22T09:30:00",
      endDateTime: "2026-09-22T17:00:00",
      timezone: "America/New_York",
      status: "PUBLISHED"
    });
    createdEventIds.push(nyEvent.id);

    const publicNyEvent = await getPublicEventBySlug(nyEvent.slug);
    assert(publicNyEvent?.timezone === "America/New_York", "Timezone identifier correctly preserved as America/New_York");
    assert(publicNyEvent?.formattedDate?.includes("Sep 22, 2026") === true, "Date correctly formatted in New York timezone");
    assert(publicNyEvent?.formattedTimeRange?.includes("EDT") === true || publicNyEvent?.formattedTimeRange?.includes("9:30") === true, "Time correctly formatted in New York timezone");

    const pubProgramWithEvents = await getPublicProgramBySlug(pubProgram.slug);
    const relatedEventFound = pubProgramWithEvents?.events.some((e) => e.id === nestedInPubProgramEvent.id);
    assert(relatedEventFound === true, "Public program detail contains its linked published event");

    const sitemapEntries = await sitemap();
    const sitemapUrls = sitemapEntries.map((e) => e.url);

    assert(sitemapUrls.some((u) => u.endsWith("/programs")), "Sitemap contains /programs route");
    assert(sitemapUrls.some((u) => u.endsWith("/events")), "Sitemap contains /events route");
    assert(sitemapUrls.some((u) => u.includes(`/programs/${pubProgram.slug}`)), "Sitemap includes published program URL");
    assert(!sitemapUrls.some((u) => u.includes(`/programs/${draftProgram.slug}`)), "Sitemap excludes DRAFT program URL");
    assert(sitemapUrls.some((u) => u.includes(`/events/${standaloneEvent.slug}`)), "Sitemap includes published standalone event URL");
    assert(sitemapUrls.some((u) => u.includes(`/events/${nestedInPubProgramEvent.slug}`)), "Sitemap includes nested event under published program");
    assert(!sitemapUrls.some((u) => u.includes(`/events/${nestedInDraftProgramEvent.slug}`)), "Sitemap excludes nested event under DRAFT program");
    assert(!sitemapUrls.some((u) => u.includes(`/events/${draftEvent.slug}`)), "Sitemap excludes DRAFT event URL");

    const superAdmin = await client.adminUser.findFirstOrThrow({
      where: { role: AdminRole.SUPER_ADMIN }
    });
    const session = await createAdminSession(superAdmin.id);
    assert(Boolean(session.rawToken), "Admin session token generated for preview test");

  } finally {
    if (createdEventIds.length > 0) {
      try {
        await client.programEvent.updateMany({
          where: { id: { in: createdEventIds } },
          data: { status: "DRAFT" }
        });
      } catch {}
    }
    for (const id of createdEventIds) {
      try {
        await deleteEvent(id);
      } catch {}
    }
    if (createdProgramIds.length > 0) {
      try {
        await client.program.updateMany({
          where: { id: { in: createdProgramIds } },
          data: { status: "DRAFT" }
        });
      } catch {}
    }
    for (const id of createdProgramIds) {
      try {
        await deleteProgram(id);
      } catch {}
    }
  }

  const [adminUsers, rateLimits, inquiries, notes, activities, emails] = await Promise.all([
    client.adminUser.count(),
    client.rateLimitRecord.count(),
    client.contactInquiry.count(),
    client.inquiryNote.count(),
    client.inquiryActivity.count(),
    client.emailOutbox.count()
  ]);

  assert(adminUsers === 4, `AdminUsers count preserved: ${adminUsers} === 4`);
  assert(rateLimits === 20, `RateLimitRecord count preserved: ${rateLimits} === 20`);
  assert(inquiries === 160, `ContactInquiry count preserved: ${inquiries} === 160`);
  assert(notes === 5, `InquiryNote count preserved: ${notes} === 5`);
  assert(activities === 148, `InquiryActivity count preserved: ${activities} === 148`);
  assert(emails === 3, `EmailOutbox count preserved: ${emails} === 3`);

  console.log("--------------------------------------------------");
  console.log(`TOTAL SUITE RESULTS: ${passedTests}/${totalTests} PASSED`);
  console.log("==================================================");

  await client.$disconnect();
}

run().catch((err) => {
  console.error("FATAL SUITE ERROR:", err);
  process.exit(1);
});

