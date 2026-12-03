import { PrismaClient } from "@prisma/client";
import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

const rehearsalConnection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = rehearsalConnection.url;
const client = new PrismaClient({ datasources: { db: { url: rehearsalConnection.url } } });

async function check() {
  const pubs = await client.publication.findMany({
    include: {
      coverImageAsset: true,
      pdfAsset: true,
      authors: { include: { author: true } }
    }
  });
  console.log("PUBLICATIONS_ON_TEST_DB:", pubs.length);
  for (const p of pubs) {
    console.log(`- ID: ${p.id}, Title: "${p.title}", Slug: "${p.slug}", CoverAsset: ${p.coverImageAssetId}, PDFAsset: ${p.pdfAssetId}`);
  }
  await client.$disconnect();
}

check();

