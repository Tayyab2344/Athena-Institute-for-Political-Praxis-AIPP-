import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { getVerifiedRehearsalDatabaseUrl } from "./phase8-safety-guard";

async function main() {
  const connection = getVerifiedRehearsalDatabaseUrl();
  const prisma = new PrismaClient({
    datasources: {
      db: { url: connection.url }
    }
  });

  try {
    const baselinePath = path.resolve("artifacts/phase8-rehearsal/latest-baseline.json");
    const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8"));

    const baselineSessionIds = new Set(Object.keys(baseline.tables.AdminSession?.recordHashes || {}));

    const currentSessions = await prisma.adminSession.findMany({ select: { id: true } });
    const orphanSessionIds = currentSessions.filter((s) => !baselineSessionIds.has(s.id)).map((s) => s.id);

    if (orphanSessionIds.length > 0) {
      console.log(`Deleting ${orphanSessionIds.length} orphan AdminSession records...`);
      await prisma.adminSession.deleteMany({
        where: { id: { in: orphanSessionIds } }
      });
    }

    const baselineTagIds = new Set(Object.keys(baseline.tables.Tag?.recordHashes || {}));
    const currentTags = await prisma.tag.findMany({ select: { id: true } });
    const orphanTagIds = currentTags.filter((t) => !baselineTagIds.has(t.id)).map((t) => t.id);

    await prisma.perspectiveTag.deleteMany();
    await prisma.perspective.deleteMany();
    await prisma.mediaAsset.deleteMany({
      where: {
        publicId: {
          contains: "multilateral-crisis-simulation-lead"
        }
      }
    });

    if (orphanTagIds.length > 0) {
      console.log(`Deleting ${orphanTagIds.length} orphan Tag records...`);
      await prisma.tag.deleteMany({
        where: { id: { in: orphanTagIds } }
      });
    }

    console.log("Cleanup complete.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(console.error);

