import { PrismaClient } from "@prisma/client";
import { getVerifiedRehearsalDatabaseUrl } from "./phase8-safety-guard";

async function main() {
  const connection = getVerifiedRehearsalDatabaseUrl();
  console.log(`Verifying migration on: ${connection.host} / ${connection.database}`);

  const prisma = new PrismaClient({
    datasources: {
      db: {
        url: connection.url
      }
    }
  });

  try {
    const migrationName = "20261121000000_phase8_cms_architecture";
    const migrationRows = await prisma.$queryRaw<Array<{ migration_name: string; finished_at: Date | null }>>`
      SELECT migration_name, finished_at FROM "_prisma_migrations" WHERE migration_name = ${migrationName};
    `;

    if (migrationRows.length === 0 || !migrationRows[0].finished_at) {
      throw new Error(`Migration '${migrationName}' is missing or did not complete successfully.`);
    }
    console.log(`PASS: Migration record verified: ${migrationName}`);

    const expectedTables = [
      "Perspective",
      "PerspectiveTag",
      "Program",
      "ProgramEvent",
      "SiteContent",
      "SiteContentHistory",
      "RedirectRule"
    ];

    const tableRows = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name IN (${expectedTables[0]}, ${expectedTables[1]}, ${expectedTables[2]}, ${expectedTables[3]}, ${expectedTables[4]}, ${expectedTables[5]}, ${expectedTables[6]});
    `;

    const foundTables = new Set(tableRows.map((r) => r.table_name));
    for (const table of expectedTables) {
      if (!foundTables.has(table)) {
        throw new Error(`MISSING TABLE: Expected table '${table}' was not found in database.`);
      }
    }
    console.log(`PASS: All ${expectedTables.length} Phase 8 tables verified.`);

    const expectedEnums = [
      "ContentStatus",
      "PerspectiveType",
      "EventFormat",
      "EventStatus"
    ];

    const enumRows = await prisma.$queryRaw<Array<{ typname: string }>>`
      SELECT typname FROM pg_type WHERE typname IN (${expectedEnums[0]}, ${expectedEnums[1]}, ${expectedEnums[2]}, ${expectedEnums[3]});
    `;
    const foundEnums = new Set(enumRows.map((r) => r.typname));
    for (const enumName of expectedEnums) {
      if (!foundEnums.has(enumName)) {
        throw new Error(`MISSING ENUM: Expected enum '${enumName}' was not found in database.`);
      }
    }
    console.log(`PASS: All ${expectedEnums.length} Phase 8 enums verified.`);

    const timestampColumns = [
      { table: "ProgramEvent", column: "startDateTime" },
      { table: "ProgramEvent", column: "endDateTime" },
      { table: "ProgramEvent", column: "registrationDeadline" },
      { table: "Perspective", column: "publishedAt" },
      { table: "Perspective", column: "scheduledAt" }
    ];

    for (const item of timestampColumns) {
      const colRows = await prisma.$queryRaw<Array<{ data_type: string }>>`
        SELECT data_type FROM information_schema.columns
        WHERE table_name = ${item.table} AND column_name = ${item.column};
      `;
      if (colRows.length === 0 || !colRows[0].data_type.includes("time zone")) {
        throw new Error(`TIMESTAMP TYPE ERROR: Column '${item.table}.${item.column}' is '${colRows[0]?.data_type}', expected 'timestamp with time zone'.`);
      }
    }
    console.log(`PASS: All absolute event and publishing timestamps verified as TIMESTAMPTZ.`);

    const bylineCol = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'Perspective' AND column_name = 'institutionalByline';
    `;
    if (bylineCol.length === 0) {
      throw new Error("PARITY ERROR: Column 'Perspective.institutionalByline' is missing.");
    }
    console.log("PASS: Verified 'Perspective.institutionalByline' column.");

    const expectedChecks = [
      "ProgramEvent_endDateTime_gt_startDateTime",
      "ProgramEvent_capacity_positive",
      "ProgramEvent_registrationDeadline_valid",
      "Perspective_readingTimeMinutes_positive",
      "Perspective_published_lifecycle_check",
      "RedirectRule_statusCode_valid",
      "RedirectRule_sourcePath_nonempty",
      "RedirectRule_destination_nonempty",
      "RedirectRule_no_self_redirect",
      "SiteContent_versions_positive",
      "SiteContent_published_state_check"
    ];

    const checkRows = await prisma.$queryRaw<Array<{ conname: string }>>`
      SELECT conname FROM pg_constraint WHERE contype = 'c';
    `;
    const foundChecks = new Set(checkRows.map((r) => r.conname));
    for (const check of expectedChecks) {
      if (!foundChecks.has(check)) {
        throw new Error(`MISSING CHECK CONSTRAINT: Constraint '${check}' not found in database.`);
      }
    }
    console.log(`PASS: All ${expectedChecks.length} integrity CHECK constraints verified.`);

    const triggerRows = await prisma.$queryRaw<Array<{ trigger_name: string }>>`
      SELECT trigger_name FROM information_schema.triggers
      WHERE event_object_table = 'SiteContentHistory' AND trigger_name = 'check_site_content_history_immutable';
    `;
    if (triggerRows.length === 0) {
      throw new Error("MISSING TRIGGER: 'check_site_content_history_immutable' on SiteContentHistory was not found.");
    }
    console.log("PASS: SiteContentHistory immutability trigger verified.");

    const indexRows = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname FROM pg_indexes
      WHERE tablename = 'Perspective' AND indexname = 'Perspective_fts_idx';
    `;
    if (indexRows.length === 0) {
      throw new Error("MISSING INDEX: 'Perspective_fts_idx' GIN index was not found.");
    }
    console.log("PASS: Full-text search GIN index verified.");

    console.log("\nALL PHASE 8 MIGRATION VERIFICATION CHECKS PASSED SUCCESSFULLY.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Migration verification failed:", err.message);
  process.exit(1);
});

