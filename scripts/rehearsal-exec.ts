import { spawnSync } from "child_process";
import { establishStrictRehearsalEnv, maskConnectionUrl } from "./phase8-safety-guard";
import { redactSecretsInText } from "../src/lib/config/env";
import { validateSiteUrlConfiguration } from "../src/lib/seo/siteUrl";

/**
 * Isolated Rehearsal Launcher
 *
 * Strictly loads `.env.rehearsal` only (never `.env` or `.env.local`), verifies the
 * Neon rehearsal database target + branch metadata, enforces rehearsal origin safety,
 * strips DIRECT_URL, binds DATABASE_URL = REHEARSAL_DATABASE_URL, and spawns the requested command.
 */
function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error("Usage: npm run rehearsal:exec -- <command> [args...]");
    process.exit(1);
  }

  try {
    const conn = establishStrictRehearsalEnv();
    const siteCheck = validateSiteUrlConfiguration(
      process.env.SITE_URL,
      process.env.NODE_ENV || "development",
      process.env
    );
    if (!siteCheck.valid && process.env.ALLOW_MINIMAL_REHEARSAL_URL !== "true") {
      throw new Error(siteCheck.error || "Invalid rehearsal SITE_URL configuration.");
    }

    console.log(
      `[rehearsal:exec] Verified rehearsal target: ${conn.host} / ${conn.database} (${maskConnectionUrl(conn.url)})`
    );
    console.log(
      `[rehearsal:exec] Branch identity: branch=${conn.branchIdentity.branchName}, parent=${conn.branchIdentity.parentBranchName}, id=${conn.branchIdentity.branchId}`
    );

    const [cmd, ...cmdArgs] = args;
    const result = spawnSync(cmd, cmdArgs, {
      env: process.env,
      stdio: "inherit",
      shell: true,
    });

    process.exit(result.status ?? (result.error ? 1 : 0));
  } catch (err: unknown) {
    const safeMsg = redactSecretsInText(err instanceof Error ? err.message : String(err));
    console.error(`[rehearsal:exec] BLOCKED: ${safeMsg}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

