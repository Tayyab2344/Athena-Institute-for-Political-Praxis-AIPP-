import { getVerifiedRehearsalDatabaseUrl } from "./phase8-safety-guard";

const connection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = connection.url;

import { ContentStatus, MediaAssetStatus, MediaAssetType, MediaProvider, PerspectiveType } from "@prisma/client";
import { renderProseMirrorToHtml, sanitizeHtmlContent } from "../src/lib/perspectives/content";

async function main() {
  const { prisma } = await import("../src/lib/prisma");

  const existing = await prisma.perspective.findUnique({
    where: { slug: "multilateral-crisis-simulation-2026" }
  });

  if (existing) {
    console.log("Sample perspective already exists:", existing.slug);
    return;
  }

  const coverAsset = await prisma.mediaAsset.create({
    data: {
      publicId: "aipp/perspectives/covers/multilateral-crisis-simulation-lead",
      mediaType: MediaAssetType.IMAGE,
      provider: MediaProvider.CLOUDINARY,
      secureUrl: "https://images.unsplash.com/photo-1541872703-74c5e44368f9?auto=format&fit=crop&q=80&w=1200",
      originalFilename: "aipp-diplomatic-summit-women.jpg",
      format: "jpg",
      mimeType: "image/jpeg",
      bytes: 245000,
      width: 1200,
      height: 630,
      folder: "aipp/perspectives/covers",
      status: MediaAssetStatus.ATTACHED
    }
  });

  const tag1 = await prisma.tag.upsert({
    where: { slug: "multilateralism" },
    create: { name: "Multilateralism", slug: "multilateralism" },
    update: {}
  });

  const tag2 = await prisma.tag.upsert({
    where: { slug: "crisis-simulation" },
    create: { name: "Crisis Simulation", slug: "crisis-simulation" },
    update: {}
  });

  const tag3 = await prisma.tag.upsert({
    where: { slug: "global-governance" },
    create: { name: "Global Governance", slug: "global-governance" },
    update: {}
  });

  const contentJson1 = {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: "The Imperative of Empirical Simulation in Multilateral Diplomacy" }]
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "Contemporary geopolitical friction increasingly outpaces traditional bilateral protocols. To preserve international stability, diplomatic missions require forward-looking crisis simulation methodologies that stress-test multilateral coalitions before acute disruption occurs."
          }
        ]
      },
      {
        type: "blockquote",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "Peace is not merely the absence of hostilities; it is the presence of resilient institutional frameworks capable of absorbing catastrophic systemic shocks."
              }
            ]
          }
        ]
      },
      {
        type: "heading",
        attrs: { level: 3 },
        content: [{ type: "text", text: "Key Strategic Findings" }]
      },
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "Simulation-trained delegations demonstrate a 40% reduction in escalatory negotiation errors during simulated treaty deadlocks." }
                ]
              }
            ]
          },
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "Cross-sectoral backchannel communications mitigate miscalculation risks across regional alliances." }
                ]
              }
            ]
          },
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "Structured gender parity in diplomatic negotiation delegations correlates directly with durable peace accord compliance." }
                ]
              }
            ]
          }
        ]
      },
      {
        type: "heading",
        attrs: { level: 3 },
        content: [{ type: "text", text: "Policy Recommendations for Multilateral Bodies" }]
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "The Athena Institute urges international assemblies to institutionalize semi-annual strategic war-gaming and crisis simulation protocols, placing women at the forefront of mediation and tactical decision-making."
          }
        ]
      }
    ]
  };

  const html1 = sanitizeHtmlContent(renderProseMirrorToHtml(contentJson1));

  const p1 = await prisma.perspective.create({
    data: {
      title: "Multilateral Crisis Simulation and Diplomatic Statecraft in 2026",
      slug: "multilateral-crisis-simulation-2026",
      type: PerspectiveType.POLICY_BRIEF,
      excerpt: "Strategic evaluation of simulation protocols in preventing escalation across contested diplomatic theaters and elevating women in international crisis management.",
      contentJson: contentJson1,
      contentHtml: html1,
      readingTimeMinutes: 6,
      featured: true,
      status: ContentStatus.PUBLISHED,
      publishedAt: new Date(Date.now() - 7200000),
      institutionalByline: "Athena Institute for Political Praxis",
      coverImageAssetId: coverAsset.id,
      seoTitle: "Multilateral Crisis Simulation 2026 | AIPP Policy Brief",
      seoDescription: "Strategic evaluation of crisis simulation in modern multilateral diplomacy.",
      tags: {
        create: [{ tagId: tag1.id }, { tagId: tag2.id }]
      }
    }
  });

  const contentJson2 = {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: "Centering Women in 21st Century Multilateral Statecraft" }]
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "When women lead international negotiating tables, peace agreements are 35% more likely to last at least 15 years. Yet multilateral institutions have historically marginalized female strategic leaders from security track negotiations."
          }
        ]
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "AIPP's empirical initiatives bridge this gap through high-level tactical training, policy formulation, and scholarly dissemination."
          }
        ]
      }
    ]
  };

  const html2 = sanitizeHtmlContent(renderProseMirrorToHtml(contentJson2));

  const p2 = await prisma.perspective.create({
    data: {
      title: "Women in Multilateral Statecraft: The Future of Global Governance",
      slug: "women-multilateral-statecraft",
      type: PerspectiveType.COMMENTARY,
      excerpt: "Empirical insights on female leadership in international crisis response, multilateral treaties, and diplomatic governance.",
      contentJson: contentJson2,
      contentHtml: html2,
      readingTimeMinutes: 4,
      featured: false,
      status: ContentStatus.PUBLISHED,
      publishedAt: new Date(Date.now() - 86400000),
      institutionalByline: "AIPP Strategic Initiative",
      seoTitle: "Women in Multilateral Statecraft | AIPP Commentary",
      seoDescription: "Empirical insights on female leadership in international crisis response.",
      tags: {
        create: [{ tagId: tag1.id }, { tagId: tag3.id }]
      }
    }
  });

  console.log("Successfully seeded sample perspectives:", p1.slug, p2.slug);
}

main().catch(console.error);
