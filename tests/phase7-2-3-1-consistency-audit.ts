import { PrismaClient, MediaAssetStatus } from "@prisma/client";
import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

const rehearsalConnection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = rehearsalConnection.url;
const client = new PrismaClient({ datasources: { db: { url: rehearsalConnection.url } } });

async function runAudit() {
  console.log("=== MEDIA ASSET REFERENCE CONSISTENCY AUDIT ===");
  const assets = await client.mediaAsset.findMany({
    include: {
      publicationCovers: { select: { id: true, title: true } },
      publicationPdfs: { select: { id: true, title: true } }
    }
  });

  console.log(`Auditing ${assets.length} MediaAsset records on ${rehearsalConnection.host}...`);
  let discrepancies = 0;

  for (const asset of assets) {
    const coverCount = asset.publicationCovers.length;
    const pdfCount = asset.publicationPdfs.length;
    const totalRefs = coverCount + pdfCount;

    let expectedStatus: MediaAssetStatus = MediaAssetStatus.UPLOADED;
    if (totalRefs > 0) {
      expectedStatus = MediaAssetStatus.ATTACHED;
    }

    const matches = asset.status === expectedStatus;
    if (!matches) {
      discrepancies++;
      console.error(
        `[DISCREPANCY] Asset ${asset.id} (${asset.publicId}): stored status=${asset.status}, actual references=${totalRefs} (covers: ${coverCount}, pdfs: ${pdfCount}), expected status=${expectedStatus}`
      );
    } else {
      console.log(
        `[OK] Asset ${asset.id} (${asset.publicId}): status=${asset.status}, references=${totalRefs} (covers: ${coverCount}, pdfs: ${pdfCount})`
      );
    }
  }

  console.log(`\nAUDIT COMPLETE: ${assets.length} assets audited, ${discrepancies} discrepancies found.`);
  await client.$disconnect();
}

runAudit().catch(async (e) => {
  console.error("Audit failed:", e);
  await client.$disconnect();
  process.exit(1);
});
