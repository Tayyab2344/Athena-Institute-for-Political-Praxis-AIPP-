import bcrypt from "bcryptjs";
import { validateRehearsalUrlString } from "../scripts/phase8-safety-guard";
import { isRehearsalEnvironment } from "../src/lib/seo/siteUrl";

const PRODUCTION_HOST_PATTERNS = ["ep-bitter-haze-beiikbcd", "ep-bitter-haze"];

async function main() {
  const isRehearsal =
    isRehearsalEnvironment(process.env) ||
    process.argv.includes("--rehearsal") ||
    Boolean(process.env.REHEARSAL_DATABASE_URL?.trim());

  if (isRehearsal) {
    const conn = validateRehearsalUrlString(process.env.REHEARSAL_DATABASE_URL, undefined);
    process.env.DATABASE_URL = conn.url;
    console.log(`[Bootstrap Guard]: Rehearsal database target verified (${conn.host} / ${conn.database}).`);
  } else {
    const rawDb = (process.env.DATABASE_URL || "").toLowerCase();
    const isProdTarget = PRODUCTION_HOST_PATTERNS.some((p) => rawDb.includes(p));
    if (isProdTarget && process.env.ALLOW_PRODUCTION_ADMIN_BOOTSTRAP !== "true") {
      throw new Error(
        "[Bootstrap Safety Error]: Refusing to run prisma/seed.ts against production host without ALLOW_PRODUCTION_ADMIN_BOOTSTRAP=true."
      );
    }
  }

  const name = process.env.ADMIN_BOOTSTRAP_NAME;
  const email = process.env.ADMIN_BOOTSTRAP_EMAIL;
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD;

  if (!email || !password || !name) {
    console.error(
      "\n[Bootstrap Error]: Missing required bootstrap environment variables.\n" +
      "Please set the following before running the seed script:\n" +
      "  - ADMIN_BOOTSTRAP_NAME (e.g. 'AIPP Test Super Administrator')\n" +
      "  - ADMIN_BOOTSTRAP_EMAIL (e.g. 'rehearsal-admin@example.test')\n" +
      "  - ADMIN_BOOTSTRAP_PASSWORD (minimum 12 characters recommended)\n"
    );
    process.exit(1);
  }

  const normalizedEmail = email.trim().toLowerCase();
  const trimmedName = name.trim();

  if (
    isRehearsal &&
    process.env.ALLOW_INSTITUTIONAL_REHEARSAL_EMAIL !== "true" &&
    (normalizedEmail.endsWith("@aipp.org.pk") || normalizedEmail.endsWith("@aipp-praxis.org"))
  ) {
    console.error(
      "[Bootstrap Safety Error]: ADMIN_BOOTSTRAP_EMAIL cannot use real institutional @aipp.org.pk / @aipp-praxis.org domains during rehearsal."
    );
    process.exit(1);
  }

  if (password.length < 8) {
    console.error("[Bootstrap Error]: ADMIN_BOOTSTRAP_PASSWORD must be at least 8 characters long.");
    process.exit(1);
  }

  if (Buffer.byteLength(password, "utf8") > 72) {
    console.error("[Bootstrap Error]: ADMIN_BOOTSTRAP_PASSWORD must not exceed 72 UTF-8 bytes (bcrypt limit).");
    process.exit(1);
  }

  const { PrismaClient, AdminRole, AdminStatus } = await import("@prisma/client");
  const prisma = new PrismaClient();

  try {
    // Check if administrator already exists
    const existing = await prisma.adminUser.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      console.log(
        `[Bootstrap Notice]: Administrator already exists (${existing.id}). ` +
        `Existing credentials preserved (safe to rerun).`
      );
      return;
    }

    console.log("[Bootstrap]: Hashing password and provisioning administrator account...");
    const passwordHash = await bcrypt.hash(password, 12);

    const admin = await prisma.adminUser.create({
      data: {
        name: trimmedName,
        email: normalizedEmail,
        passwordHash,
        role: AdminRole.SUPER_ADMIN,
        status: AdminStatus.ACTIVE,
      },
    });

    console.log(
      `[Bootstrap Success]: Provisioned initial Super Admin [${admin.id}] (email redacted).`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("[Bootstrap Fatal Error]:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
