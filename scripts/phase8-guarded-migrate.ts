import { spawnSync } from "child_process";
import {
  getVerifiedRehearsalDatabaseUrl,
  loadStrictRehearsalEnvOnly,
  maskConnectionUrl,
} from "./phase8-safety-guard";

export function runGuardedMigration(): { success: boolean; status: number } {
  const connection = getVerifiedRehearsalDatabaseUrl();
  console.log("GUARDED MIGRATE: Target validated successfully.");
  console.log(`Target Host: ${connection.host}`);
  console.log(`Target Database: ${connection.database}`);
  console.log(`Masked Target: ${maskConnectionUrl(connection.url)}`);

  const childEnv = { ...process.env };
  delete childEnv.DATABASE_URL;
  delete childEnv.DIRECT_URL;
  childEnv.DATABASE_URL = connection.url;

  console.log("Executing 'prisma migrate deploy --schema=./prisma/schema.prisma' against verified rehearsal target...");

  const result = spawnSync("npx", ["prisma", "migrate", "deploy", "--schema=./prisma/schema.prisma"], {
    env: childEnv,
    stdio: "inherit",
    shell: true
  });

  const exitCode = result.status ?? (result.error ? 1 : 0);

  if (exitCode !== 0) {
    console.error(`Migration deployment failed with exit code ${exitCode}`);
    return { success: false, status: exitCode };
  }

  console.log("GUARDED MIGRATE: Migration deployment completed successfully.");
  return { success: true, status: 0 };
}

if (process.env.NODE_ENV !== "test" && require.main === module) {
  loadStrictRehearsalEnvOnly();
  const res = runGuardedMigration();
  if (!res.success) {
    process.exit(res.status);
  }
}
