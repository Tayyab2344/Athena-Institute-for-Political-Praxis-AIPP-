import { establishRehearsalDatabaseEnv } from "./phase8-safety-guard";

async function main() {
  establishRehearsalDatabaseEnv();
  const { prisma } = await import("../src/lib/prisma");

  await prisma.redirectRule.upsert({
    where: { sourcePath: "/legacy-publications" },
    update: {},
    create: {
      sourcePath: "/legacy-publications",
      destination: "/research",
      statusCode: 301,
      isActive: true,
      hitCount: 142,
      lastHitAt: new Date()
    }
  });

  await prisma.redirectRule.upsert({
    where: { sourcePath: "/annual-symposium-2025" },
    update: {},
    create: {
      sourcePath: "/annual-symposium-2025",
      destination: "/events",
      statusCode: 308,
      isActive: true,
      hitCount: 89,
      lastHitAt: new Date()
    }
  });

  console.log("SEEDED_REDIRECTS_OK");
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

