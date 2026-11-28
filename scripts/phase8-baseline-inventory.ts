import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import {
  getVerifiedRehearsalDatabaseUrl,
  extractRowKey,
  computeRowHash,
  buildColumnExpression,
  ColumnMetadata
} from "./phase8-safety-guard";

interface TableSpec {
  tableName: string;
  primaryKeyColumns: string[];
  introducedInMigration: string;
  phase: "PHASE_6_BASELINE" | "PHASE_7_PENDING" | "PHASE_8_PENDING";
  isRequiredInProduction: boolean;
}

const TABLE_CATALOG: TableSpec[] = [
  { tableName: "Publication", primaryKeyColumns: ["id"], introducedInMigration: "20261111000000_init", phase: "PHASE_6_BASELINE", isRequiredInProduction: true },
  { tableName: "Author", primaryKeyColumns: ["id"], introducedInMigration: "20261111000000_init", phase: "PHASE_6_BASELINE", isRequiredInProduction: true },
  { tableName: "PublicationAuthor", primaryKeyColumns: ["publicationId", "authorId"], introducedInMigration: "20261111000000_init", phase: "PHASE_6_BASELINE", isRequiredInProduction: true },
  { tableName: "Category", primaryKeyColumns: ["id"], introducedInMigration: "20261111000000_init", phase: "PHASE_6_BASELINE", isRequiredInProduction: true },
  { tableName: "Tag", primaryKeyColumns: ["id"], introducedInMigration: "20261111000000_init", phase: "PHASE_6_BASELINE", isRequiredInProduction: true },
  { tableName: "PublicationTag", primaryKeyColumns: ["publicationId", "tagId"], introducedInMigration: "20261111000000_init", phase: "PHASE_6_BASELINE", isRequiredInProduction: true },
  { tableName: "Journal", primaryKeyColumns: ["id"], introducedInMigration: "20261111000000_init", phase: "PHASE_6_BASELINE", isRequiredInProduction: true },
  { tableName: "JournalIssue", primaryKeyColumns: ["id"], introducedInMigration: "20261111000000_init", phase: "PHASE_6_BASELINE", isRequiredInProduction: true },
  { tableName: "AdminUser", primaryKeyColumns: ["id"], introducedInMigration: "20261111001000_add_admin_auth", phase: "PHASE_6_BASELINE", isRequiredInProduction: true },
  { tableName: "AdminSession", primaryKeyColumns: ["id"], introducedInMigration: "20261111001000_add_admin_auth", phase: "PHASE_6_BASELINE", isRequiredInProduction: true },
  { tableName: "RateLimitRecord", primaryKeyColumns: ["id"], introducedInMigration: "20261111001000_add_admin_auth", phase: "PHASE_6_BASELINE", isRequiredInProduction: true },
  { tableName: "ContactInquiry", primaryKeyColumns: ["id"], introducedInMigration: "20261111002000_add_inquiry_management", phase: "PHASE_6_BASELINE", isRequiredInProduction: true },
  { tableName: "InquiryNote", primaryKeyColumns: ["id"], introducedInMigration: "20261111002000_add_inquiry_management", phase: "PHASE_6_BASELINE", isRequiredInProduction: true },
  { tableName: "InquiryActivity", primaryKeyColumns: ["id"], introducedInMigration: "20261111002000_add_inquiry_management", phase: "PHASE_6_BASELINE", isRequiredInProduction: true },
  { tableName: "EmailOutbox", primaryKeyColumns: ["id"], introducedInMigration: "20261111003000_add_email_outbox", phase: "PHASE_6_BASELINE", isRequiredInProduction: true },
  { tableName: "InquiryReply", primaryKeyColumns: ["id"], introducedInMigration: "20261114170000_add_inquiry_replies", phase: "PHASE_7_PENDING", isRequiredInProduction: false },
  { tableName: "NewsletterSubscriber", primaryKeyColumns: ["id"], introducedInMigration: "20261115220000_add_newsletter_subscriber_models", phase: "PHASE_7_PENDING", isRequiredInProduction: false },
  { tableName: "NewsletterSubscriptionToken", primaryKeyColumns: ["id"], introducedInMigration: "20261115220000_add_newsletter_subscriber_models", phase: "PHASE_7_PENDING", isRequiredInProduction: false },
  { tableName: "NewsletterConsent", primaryKeyColumns: ["id"], introducedInMigration: "20261115220000_add_newsletter_subscriber_models", phase: "PHASE_7_PENDING", isRequiredInProduction: false },
  { tableName: "SubscriberActivity", primaryKeyColumns: ["id"], introducedInMigration: "20261115220000_add_newsletter_subscriber_models", phase: "PHASE_7_PENDING", isRequiredInProduction: false },
  { tableName: "MediaAsset", primaryKeyColumns: ["id"], introducedInMigration: "20261116203000_add_media_asset_model", phase: "PHASE_7_PENDING", isRequiredInProduction: false },
  { tableName: "Perspective", primaryKeyColumns: ["id"], introducedInMigration: "20261121000000_phase8_cms_architecture", phase: "PHASE_8_PENDING", isRequiredInProduction: false },
  { tableName: "PerspectiveTag", primaryKeyColumns: ["perspectiveId", "tagId"], introducedInMigration: "20261121000000_phase8_cms_architecture", phase: "PHASE_8_PENDING", isRequiredInProduction: false },
  { tableName: "Program", primaryKeyColumns: ["id"], introducedInMigration: "20261121000000_phase8_cms_architecture", phase: "PHASE_8_PENDING", isRequiredInProduction: false },
  { tableName: "ProgramEvent", primaryKeyColumns: ["id"], introducedInMigration: "20261121000000_phase8_cms_architecture", phase: "PHASE_8_PENDING", isRequiredInProduction: false },
  { tableName: "SiteContent", primaryKeyColumns: ["id"], introducedInMigration: "20261121000000_phase8_cms_architecture", phase: "PHASE_8_PENDING", isRequiredInProduction: false },
  { tableName: "SiteContentHistory", primaryKeyColumns: ["id"], introducedInMigration: "20261121000000_phase8_cms_architecture", phase: "PHASE_8_PENDING", isRequiredInProduction: false },
  { tableName: "RedirectRule", primaryKeyColumns: ["id"], introducedInMigration: "20261121000000_phase8_cms_architecture", phase: "PHASE_8_PENDING", isRequiredInProduction: false }
];

export const requiredBaselineCount = TABLE_CATALOG.filter((t) => t.isRequiredInProduction).length;
export const phase7PendingCount = TABLE_CATALOG.filter((t) => t.phase === "PHASE_7_PENDING").length;
export const phase8PendingCount = TABLE_CATALOG.filter((t) => t.phase === "PHASE_8_PENDING").length;

function atomicWriteJsonSync(targetPath: string, data: unknown): void {
  const tempPath = `${targetPath}.tmp.${Date.now()}`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tempPath, targetPath);
}

async function getTableColumns(prisma: PrismaClient, tableName: string): Promise<ColumnMetadata[]> {
  return await prisma.$queryRaw<ColumnMetadata[]>`
    SELECT column_name, data_type, udt_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = ${tableName}
    ORDER BY ordinal_position ASC;
  `;
}

async function main() {
  const connection = getVerifiedRehearsalDatabaseUrl();
  console.log(`Verified rehearsal database target: ${connection.host} / ${connection.database}`);
  if (connection.branchIdentity.branchName) {
    console.log(`Neon branch identity assertion: ${connection.branchIdentity.branchName} (parent: ${connection.branchIdentity.parentBranchName || "unspecified"})`);
  }

  const prisma = new PrismaClient({
    datasources: {
      db: {
        url: connection.url
      }
    }
  });

  const artifactsDir = path.join(process.cwd(), "artifacts", "phase8-rehearsal");
  if (!fs.existsSync(artifactsDir)) {
    fs.mkdirSync(artifactsDir, { recursive: true });
  }

  const latestPointerPath = path.join(artifactsDir, "latest-baseline.json");
  const forceOverwrite = process.argv.includes("--overwrite");
  if (fs.existsSync(latestPointerPath) && !forceOverwrite) {
    const existing = JSON.parse(fs.readFileSync(latestPointerPath, "utf8"));
    const sameHost = existing.targetHost === connection.host;
    const sameBranch = existing.branchIdentity?.branchName && connection.branchIdentity.branchName
      ? existing.branchIdentity.branchName === connection.branchIdentity.branchName
      : true;
    if (sameHost && sameBranch) {
      console.warn(`NOTICE: An existing baseline already exists for host '${connection.host}' and branch '${existing.branchIdentity?.branchName || "default"}'.`);
      console.warn("Pass '--overwrite' to capture a new baseline snapshot. Exiting safely.");
      await prisma.$disconnect();
      return;
    }
  }

  try {
    const migrationsDir = path.join(process.cwd(), "prisma", "migrations");
    const repoMigrations = fs.existsSync(migrationsDir)
      ? fs.readdirSync(migrationsDir).filter((f) => fs.statSync(path.join(migrationsDir, f)).isDirectory()).sort()
      : [];

    const dbMigrationRows = await prisma.$queryRaw<Array<{ migration_name: string; finished_at: Date | null }>>`
      SELECT migration_name, finished_at FROM "_prisma_migrations" ORDER BY finished_at ASC;
    `;

    const appliedMigrations = dbMigrationRows.map((m) => m.migration_name);
    const appliedSet = new Set(appliedMigrations);
    const pendingMigrations = repoMigrations.filter((m) => !appliedSet.has(m));

    const existingTableRows = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public';
    `;
    const existingTableSet = new Set(existingTableRows.map((r) => r.table_name));

    console.log(`\nRehearsal Migration State Verification:`);
    console.log(`Repository migrations count: ${repoMigrations.length}`);
    console.log(`Applied migrations count: ${appliedMigrations.length}`);
    console.log(`Pending migrations count: ${pendingMigrations.length}`);
    console.log(`Catalog classification: ${requiredBaselineCount} required baseline, ${phase7PendingCount} Phase 7 pending, ${phase8PendingCount} Phase 8 pending.`);

    const tableInventory: Record<string, {
      exists: boolean;
      phase: string;
      introducedInMigration: string;
      isRequiredInProduction: boolean;
      primaryKeyColumns: string[];
      rowCount: number | null;
      recordHashes: Record<string, string>;
      status: "EXISTING_WITH_DATA" | "EXISTING_EMPTY" | "ABSENT_EXPECTED_PENDING" | "CRITICAL_MISSING_REQUIRED";
    }> = {};

    let criticalErrors = 0;

    for (const spec of TABLE_CATALOG) {
      const exists = existingTableSet.has(spec.tableName);

      if (exists) {
        const columns = await getTableColumns(prisma, spec.tableName);
        const colExpressions = columns.map(buildColumnExpression).join(", ");
        const orderExpressions = spec.primaryKeyColumns.map((c) => `"${c}" ASC`).join(", ");

        const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
          `SELECT ${colExpressions} FROM "${spec.tableName}" ORDER BY ${orderExpressions};`
        );
        const recordHashes: Record<string, string> = {};
        for (const row of rows) {
          const rowKey = extractRowKey(row, spec.primaryKeyColumns);
          recordHashes[rowKey] = computeRowHash(row);
        }

        tableInventory[spec.tableName] = {
          exists: true,
          phase: spec.phase,
          introducedInMigration: spec.introducedInMigration,
          isRequiredInProduction: spec.isRequiredInProduction,
          primaryKeyColumns: spec.primaryKeyColumns,
          rowCount: rows.length,
          recordHashes,
          status: rows.length > 0 ? "EXISTING_WITH_DATA" : "EXISTING_EMPTY"
        };
      } else {
        if (spec.isRequiredInProduction) {
          criticalErrors++;
          tableInventory[spec.tableName] = {
            exists: false,
            phase: spec.phase,
            introducedInMigration: spec.introducedInMigration,
            isRequiredInProduction: true,
            primaryKeyColumns: spec.primaryKeyColumns,
            rowCount: null,
            recordHashes: {},
            status: "CRITICAL_MISSING_REQUIRED"
          };
        } else {
          tableInventory[spec.tableName] = {
            exists: false,
            phase: spec.phase,
            introducedInMigration: spec.introducedInMigration,
            isRequiredInProduction: false,
            primaryKeyColumns: spec.primaryKeyColumns,
            rowCount: null,
            recordHashes: {},
            status: "ABSENT_EXPECTED_PENDING"
          };
        }
      }
    }

    const timestampStr = new Date().toISOString().replace(/[:.]/g, "-");
    const baselineSnapshot = {
      targetHost: connection.host,
      database: connection.database,
      branchIdentity: connection.branchIdentity,
      recordedAt: new Date().toISOString(),
      migrationState: {
        totalRepoMigrations: repoMigrations.length,
        appliedCount: appliedMigrations.length,
        applied: appliedMigrations,
        pendingCount: pendingMigrations.length,
        pending: pendingMigrations
      },
      catalogSummary: {
        totalCatalogued: TABLE_CATALOG.length,
        requiredBaselineCount,
        phase7PendingCount,
        phase8PendingCount,
        existingCount: Object.values(tableInventory).filter((t) => t.exists).length,
        absentPendingCount: Object.values(tableInventory).filter((t) => !t.exists && !t.isRequiredInProduction).length,
        criticalMissingCount: criticalErrors
      },
      tables: tableInventory
    };

    const hostClean = connection.host.replace(/[^a-zA-Z0-9_-]/g, "_");
    const timestampedPath = path.join(artifactsDir, `baseline-${hostClean}-${timestampStr}.json`);

    atomicWriteJsonSync(timestampedPath, baselineSnapshot);
    atomicWriteJsonSync(latestPointerPath, baselineSnapshot);

    console.log("\nPre-Migration Baseline Table Inventory Summary:");
    const summaryRows = Object.entries(tableInventory).map(([name, data]) => ({
      Table: name,
      Phase: data.phase,
      Exists: data.exists ? "YES" : "NO",
      Rows: data.rowCount !== null ? data.rowCount : "-",
      Status: data.status,
      HashedRecords: Object.keys(data.recordHashes).length
    }));
    console.table(summaryRows);

    if (criticalErrors > 0) {
      throw new Error(`BASELINE INTEGRITY ERROR: ${criticalErrors} required production baseline table(s) are missing from target database.`);
    }

    console.log(`\nBaseline snapshot securely saved to:`);
    console.log(`  Timestamped: ${timestampedPath}`);
    console.log(`  Latest Pointer: ${latestPointerPath}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Baseline inventory failed:", err.message);
  process.exit(1);
});
