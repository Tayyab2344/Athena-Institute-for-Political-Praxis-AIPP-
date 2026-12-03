import { PrismaClient } from "@prisma/client";
import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

const rehearsalConnection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = rehearsalConnection.url;

async function checkMigrations() {
  const client = new PrismaClient({ datasources: { db: { url: rehearsalConnection.url } } });
  try {
    const res = await client.$queryRawUnsafe<
      Array<{ migration_name: string; finished_at: Date; rolled_back_at: Date | null }>
    >(
      "SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY finished_at ASC;"
    );
    console.log("APPLIED_MIGRATIONS_COUNT:", res.length);
    for (const m of res) {
      console.log(`- ${m.migration_name} (finished: ${m.finished_at ? "YES" : "NO"})`);
    }
  } catch (err: unknown) {
    const error = err as Error;
    console.log("MIGRATIONS_CHECK_FAILED:", error?.message);
  } finally {
    await client.$disconnect();
  }
}

checkMigrations();
