import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";
import { PrismaClient, MediaAssetStatus } from "@prisma/client";

const rehearsalConnection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = rehearsalConnection.url;
const client = new PrismaClient({ datasources: { db: { url: rehearsalConnection.url } } });

async function audit() {
  console.log("=== PHASE 7.2.4 CROSS-MODEL DATABASE CONSISTENCY AUDIT ===");

  const assets = await client.mediaAsset.findMany({
    orderBy: { createdAt: "desc" }
  });

  console.log(`Auditing ${assets.length} MediaAsset records on ${rehearsalConnection.host}...`);

  let discrepancies = 0;

  for (const asset of assets) {
    const [
      pubCoverCount,
      pubPdfCount,
      journalCoverCount,
      issueCoverCount,
      issuePdfCount,
      authorPhotoCount
    ] = await Promise.all([
      client.publication.count({ where: { coverImageAssetId: asset.id } }),
      client.publication.count({ where: { pdfAssetId: asset.id } }),
      client.journal.count({ where: { coverImageAssetId: asset.id } }),
      client.journalIssue.count({ where: { coverImageAssetId: asset.id } }),
      client.journalIssue.count({ where: { pdfAssetId: asset.id } }),
      client.author.count({ where: { photoAssetId: asset.id } })
    ]);

    const totalRefs =
      pubCoverCount +
      pubPdfCount +
      journalCoverCount +
      issueCoverCount +
      issuePdfCount +
      authorPhotoCount;

    let expectedStatus: MediaAssetStatus = MediaAssetStatus.UPLOADED;
    if (totalRefs > 0) {
      expectedStatus = MediaAssetStatus.ATTACHED;
    }

    if (asset.status !== expectedStatus) {
      console.error(
        `[DISCREPANCY] Asset ${asset.id} (${asset.publicId}): status=${asset.status}, expected=${expectedStatus}, totalRefs=${totalRefs} (pubCovers: ${pubCoverCount}, pubPdfs: ${pubPdfCount}, journalCovers: ${journalCoverCount}, issueCovers: ${issueCoverCount}, issuePdfs: ${issuePdfCount}, authorPhotos: ${authorPhotoCount})`
      );
      discrepancies++;
    } else {
      console.log(
        `[OK] Asset ${asset.id} (${asset.publicId}): status=${asset.status}, totalRefs=${totalRefs} (pubCovers: ${pubCoverCount}, pubPdfs: ${pubPdfCount}, journalCovers: ${journalCoverCount}, issueCovers: ${issueCoverCount}, issuePdfs: ${issuePdfCount}, authorPhotos: ${authorPhotoCount})`
      );
    }
  }

  console.log(`\nAUDIT COMPLETE: ${assets.length} assets audited, ${discrepancies} discrepancies found.`);

  await client.$disconnect();

  if (discrepancies > 0) {
    process.exit(1);
  }
}

audit().catch(async (e) => {
  console.error("Audit script failed:", e);
  await client.$disconnect();
  process.exit(1);
});

