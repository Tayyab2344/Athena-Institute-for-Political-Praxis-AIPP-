import { getVerifiedRehearsalDatabaseUrl } from "./phase8-safety-guard";
import type { Prisma } from "@prisma/client";

const connection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = connection.url;

async function run() {
  const { PrismaClient, Prisma } = await import("@prisma/client");
  const prisma = new PrismaClient();

  const SEED_SECTIONS = [
    {
      key: "about.hero",
      group: "about",
      description: "About Page Hero section headline, body copy, and photography",
      json: {
        eyebrow: "About the Institute",
        headline: "Women shaping diplomacy, policy, and public action.",
        body: "The Athena Institute for Political Praxis connects rigorous policy research, strategic negotiation training, and public advocacy to ensure women hold decisive mandates in global governance.",
        ctaText: "Discover AIPP",
        ctaUrl: "#who-we-are",
        secondaryCtaText: "What We Offer",
        secondaryCtaUrl: "/what-we-offer",
        imageUrl: "/ideas-strategy.jpg",
        imageAlt: "Senior women diplomatic leaders in strategic multilateral consultation",
        imageCaption: "Research becomes public action when women hold decisive seats at the table."
      }
    },
    {
      key: "about.who_we_are",
      group: "about",
      description: "Who We Are introductory narrative and Founder profile card",
      json: {
        eyebrow: "Who We Are",
        title: "A non-partisan institute for serious ideas and decisive representation.",
        narrative1: "Founded by Tayyaba Atiq, the Athena Institute for Political Praxis (AIPP) operates at the intersection of international policy research, diplomatic simulation, and strategic advocacy.",
        narrative2: "We believe global governance becomes more stable, accountable, and durable when women participate directly in the design and execution of foreign policy. By connecting research, simulation training, and public advocacy, AIPP equips women leaders with the tools, evidence, and authority to lead enduring multilateral agreements.",
        founderName: "Tayyaba Atiq",
        founderTitle: "Founder, Athena Institute for Political Praxis",
        founderBio: "Leading AIPP's institutional mission to elevate women across diplomatic affairs, statecraft, empirical policy research, and multilateral decision-making worldwide.",
        imageUrl: "/offer-women-summit.jpg",
        imageAlt: "Women leaders in diplomatic dialogue at international peace summit",
        imageCaption: "Bilateral Working Session · Geneva Policy Forum"
      }
    },
    {
      key: "about.mission_vision",
      group: "about",
      description: "Institutional Mission and Vision architectural split",
      json: {
        eyebrow: "Purpose & Horizon",
        title: "The mandate driving our institutional praxis.",
        missionNumber: "01 / Our Mission",
        missionTitle: "To equip and elevate women leaders with the empirical evidence, crisis simulation tools, and public platforms needed to resolve complex international security challenges.",
        missionBody: "We advance systemic inclusion across bilateral delegations, treaty negotiations, and diplomatic ministries worldwide—moving women's leadership from token representation to decisive mandate.",
        visionNumber: "02 / Our Vision",
        visionTitle: "A global governance architecture where women hold equal, decisive authority in international diplomacy, peacebuilding, and multilateral statecraft.",
        visionBody: "Grounded in the proven empirical principle that multilateral agreements are 35% more durable and conflict resolution is significantly more lasting when women lead negotiation delegations."
      }
    },
    {
      key: "about.approach",
      group: "about",
      description: "Three-pillar methodology ledger and practice descriptions",
      json: {
        eyebrow: "Methodology & Practice",
        title: "How we translate evidence into diplomatic impact.",
        subtitle: "AIPP operates across three interconnected disciplines, ensuring that research informs crisis preparation, and crisis preparation translates into institutional policy.",
        pillars: [
          {
            number: "01",
            phase: "Inquiry",
            title: "Empirical Policy Research",
            description: "We investigate the treaties, negotiations, and institutions that shape world affairs, producing research that is rigorous enough for scholars and actionable enough for frontline practitioners.",
            linkText: "Explore Research",
            href: "/research"
          },
          {
            number: "02",
            phase: "Simulation",
            title: "Strategic Action & Crisis Labs",
            description: "We translate insight into immersive diplomatic crisis labs, bilateral bargaining war-rooms, and executive fellowships that prepare women leaders for high-stakes geopolitical tension.",
            linkText: "Explore Simulations",
            href: "/what-we-offer/strategic-action-simulation"
          },
          {
            number: "03",
            phase: "Advocacy",
            title: "Public Voice & Representation",
            description: "We amplify women's authority across global summits, ambassadorial dialogues, and international media discourse, shifting female leadership from ceremonial presence to decisive influence.",
            linkText: "Explore Advocacy",
            href: "/what-we-offer/communications-public-advocacy"
          }
        ]
      }
    }
  ];

  try {
    const superAdmin = await prisma.adminUser.findFirst({
      where: { role: "SUPER_ADMIN" }
    });

    if (!superAdmin) {
      throw new Error("No SUPER_ADMIN found in database");
    }

    const now = new Date();

    for (const item of SEED_SECTIONS) {
      const existing = await prisma.siteContent.findUnique({
        where: { key: item.key }
      });

      if (existing) {
        process.stdout.write(`Section ${item.key} already exists (skipping)\n`);
        continue;
      }

      const created = await prisma.siteContent.create({
        data: {
          key: item.key,
          group: item.group,
          description: item.description,
          publishedVersion: 1,
          publishedJson: item.json as Prisma.InputJsonValue,
          publishedAt: now,
          publishedById: superAdmin.id,
          draftVersion: 1,
          draftJson: item.json as Prisma.InputJsonValue,
          draftUpdatedAt: now,
          draftUpdatedById: superAdmin.id,
          lockVersion: 1
        }
      });

      await prisma.siteContentHistory.create({
        data: {
          siteContentId: created.id,
          publishedVersion: 1,
          contentJson: item.json as Prisma.InputJsonValue,
          changeSummary: "Initial institutional seed",
          publishedById: superAdmin.id,
          publishedAt: now
        }
      });

      process.stdout.write(`Seeded and published ${item.key}\n`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  process.stderr.write(String(err) + "\n");
  process.exit(1);
});
