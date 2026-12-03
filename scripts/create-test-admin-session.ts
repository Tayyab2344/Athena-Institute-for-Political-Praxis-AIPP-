import { establishRehearsalDatabaseEnv } from "./phase8-safety-guard";
import { AdminRole } from "@prisma/client";

async function main() {
  establishRehearsalDatabaseEnv();
  const { prisma } = await import("../src/lib/prisma");
  const { createAdminSession } = await import("../src/lib/auth/session");

  const superAdmin = await prisma.adminUser.findFirstOrThrow({
    where: { role: AdminRole.SUPER_ADMIN }
  });

  const session = await createAdminSession(superAdmin.id);

  console.log("SESSION_TOKEN:" + session.rawToken);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
