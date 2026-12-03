import { getVerifiedRehearsalDatabaseUrl } from "./phase8-safety-guard";

const connection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = connection.url;

async function main() {
  const { createProgram, createEvent } = await import("../src/lib/programs/service");

  const p1 = await createProgram({
    title: "Executive Leadership in Global Governance",
    slug: `executive-leadership-${Date.now()}`,
    subtitle: "Flagship executive fellowship for strategic policy leaders",
    description: "A transformative multi-track policy fellowship designed for senior diplomats, civil servants, and institutional strategists.",
    category: "Leadership & Strategy",
    featured: true,
    orderIndex: 1,
    status: "PUBLISHED"
  });

  const p2 = await createProgram({
    title: "Regional Security & Multilateral Diplomacy",
    slug: `regional-security-${Date.now()}`,
    subtitle: "Strategic corridors, crisis management, and confidence-building measures",
    description: "An ongoing interdisciplinary initiative analyzing evolving security architectures and non-traditional security cooperation in the Global South.",
    category: "Diplomacy & Security",
    featured: false,
    orderIndex: 2,
    status: "PUBLISHED"
  });

  const ev1 = await createEvent({
    programId: p2.id,
    title: "Ambassadorial Roundtable on Regional Economic Corridors",
    slug: `ambassadorial-roundtable-${Date.now()}`,
    summary: "High-level diplomatic working session examining regional connectivity, trade facilitation, and energy transit frameworks.",
    descriptionHtml: "<p>Senior envoys and economists convene to discuss concrete mechanisms for cross-border infrastructure resilience.</p>",
    format: "HYBRID",
    locationName: "Islamabad Marriott Hotel",
    locationAddress: "Aga Khan Road, Sector G-5, Islamabad",
    virtualMeetingUrl: "https://zoom.us/j/8899001122",
    isVirtualUrlPrivate: true,
    registrationUrl: "https://aipp.org.pk/register/corridors-roundtable",
    startDateTime: "2026-09-18T10:00:00",
    endDateTime: "2026-09-18T16:30:00",
    timezone: "Asia/Karachi",
    capacity: 120,
    eventStatus: "SCHEDULED",
    status: "PUBLISHED"
  });

  const ev2 = await createEvent({
    title: "Global South Sovereign Compute & AI Governance Symposium",
    slug: `global-south-ai-${Date.now()}`,
    summary: "Inaugural institutional symposium exploring sovereign compute infrastructure, open foundational models, and national data sovereignty.",
    descriptionHtml: "<p>A two-day interdisciplinary conference bringing together computer scientists, legal scholars, and government advisors.</p>",
    format: "IN_PERSON",
    locationName: "Pak-China Friendship Centre",
    locationAddress: "Garden Avenue, Shakarparian, Islamabad",
    registrationUrl: "https://aipp.org.pk/register/ai-governance-2026",
    startDateTime: "2026-10-12T09:00:00",
    endDateTime: "2026-10-13T17:00:00",
    timezone: "Asia/Karachi",
    capacity: 250,
    eventStatus: "SCHEDULED",
    status: "PUBLISHED"
  });

  console.log("SUCCESSFULLY_SEEDED");
}

main().catch(console.error);

