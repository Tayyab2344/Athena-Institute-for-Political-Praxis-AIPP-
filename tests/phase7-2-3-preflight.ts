import { PrismaClient } from "@prisma/client";
import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

const rehearsalConnection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = rehearsalConnection.url;

async function verifyDatabases() {
  if (rehearsalConnection.host.includes("ep-bitter-haze")) {
    throw new Error("SAFETY VIOLATION: Refusing to execute preflight against production host.");
  }

  const testClient = new PrismaClient({ datasources: { db: { url: rehearsalConnection.url } } });

  try {
    const testTables = await testClient.$queryRawUnsafe<Array<{ tablename: string }>>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename ASC;"
    );
    const testMediaCount = await testClient.mediaAsset.count();
    const testPubCount = await testClient.publication.count();

    console.log("REHEARSAL_DB_VERIFIED:", rehearsalConnection.host);
    console.log("REHEARSAL_DB_TABLES_COUNT:", testTables.length);
    console.log("REHEARSAL_DB_MEDIA_ASSETS:", testMediaCount);
    console.log("REHEARSAL_DB_PUBLICATIONS:", testPubCount);
  } finally {
    await testClient.$disconnect();
  }
}

verifyDatabases();

