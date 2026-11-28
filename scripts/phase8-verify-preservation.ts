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
  console.log(`Verifying record preservation on: ${connection.host} / ${connection.database}`);

  const artifactsDir = path.join(process.cwd(), "artifacts", "phase8-rehearsal");
  const latestPointerPath = path.join(artifactsDir, "latest-baseline.json");

  if (!fs.existsSync(latestPointerPath)) {
    throw new Error(`Baseline inventory file not found at: ${latestPointerPath}. Run baseline inventory script first.`);
  }

  const baseline = JSON.parse(fs.readFileSync(latestPointerPath, "utf8"));

  if (baseline.targetHost !== connection.host) {
    throw new Error(
      `TARGET MISMATCH: Baseline snapshot was recorded for '${baseline.targetHost}', but current target is '${connection.host}'.`
    );
  }

  if (baseline.branchIdentity?.branchName && connection.branchIdentity.branchName) {
    if (baseline.branchIdentity.branchName !== connection.branchIdentity.branchName) {
      throw new Error(
        `BRANCH MISMATCH: Baseline recorded for branch '${baseline.branchIdentity.branchName}', but target is '${connection.branchIdentity.branchName}'.`
      );
    }
  }

  const prisma = new PrismaClient({
    datasources: {
      db: {
        url: connection.url
      }
    }
  });

  try {
    const existingTableRows = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public';
    `;
    const existingTableSet = new Set(existingTableRows.map((r) => r.table_name));

    let preservationErrors = 0;
    const comparisonTable: Array<{
      Table: string;
      Phase: string;
      BaselineRows: number | string;
      CurrentRows: number | string;
      Deleted: number;
      Modified: number;
      Unexpected: number;
      Status: string;
    }> = [];

    for (const [tableName, meta] of Object.entries(baseline.tables as Record<string, {
      exists: boolean;
      phase: string;
      primaryKeyColumns: string[];
      rowCount: number | null;
      recordHashes: Record<string, string>;
      status: string;
    }>)) {
      const nowExists = existingTableSet.has(tableName);

      if (meta.exists) {
        if (!nowExists) {
          preservationErrors++;
          comparisonTable.push({
            Table: tableName,
            Phase: meta.phase,
            BaselineRows: meta.rowCount ?? 0,
            CurrentRows: 0,
            Deleted: meta.rowCount ?? 0,
            Modified: 0,
            Unexpected: 0,
            Status: "CRITICAL: TABLE DROPPED"
          });
        } else {
          const columns = await getTableColumns(prisma, tableName);
          const colExpressions = columns.map(buildColumnExpression).join(", ");
          const orderExpressions = meta.primaryKeyColumns.map((c) => `"${c}" ASC`).join(", ");

          const currentRows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
            `SELECT ${colExpressions} FROM "${tableName}" ORDER BY ${orderExpressions};`
          );

          const currentHashes: Record<string, string> = {};
          for (const row of currentRows) {
            const key = extractRowKey(row, meta.primaryKeyColumns);
            currentHashes[key] = computeRowHash(row);
          }

          let deletedCount = 0;
          let modifiedCount = 0;
          let unexpectedCount = 0;

          for (const [pk, baselineHash] of Object.entries(meta.recordHashes)) {
            if (!(pk in currentHashes)) {
              deletedCount++;
            } else if (currentHashes[pk] !== baselineHash) {
              modifiedCount++;
            }
          }

          for (const pk of Object.keys(currentHashes)) {
            if (!(pk in meta.recordHashes)) {
              unexpectedCount++;
            }
          }

          const isClean = deletedCount === 0 && modifiedCount === 0 && unexpectedCount === 0 && currentRows.length === meta.rowCount;
          if (!isClean) {
            preservationErrors++;
          }

          comparisonTable.push({
            Table: tableName,
            Phase: meta.phase,
            BaselineRows: meta.rowCount ?? 0,
            CurrentRows: currentRows.length,
            Deleted: deletedCount,
            Modified: modifiedCount,
            Unexpected: unexpectedCount,
            Status: isClean ? "100% PRESERVED" : "INTEGRITY MISMATCH"
          });
        }
      } else {
        comparisonTable.push({
          Table: tableName,
          Phase: meta.phase,
          BaselineRows: "ABSENT",
          CurrentRows: nowExists ? "CREATED" : "MISSING",
          Deleted: 0,
          Modified: 0,
          Unexpected: 0,
          Status: nowExists ? "MIGRATED OK" : "PENDING"
        });
      }
    }

    console.table(comparisonTable);

    if (preservationErrors > 0) {
      throw new Error(`PRESERVATION FAILURE: ${preservationErrors} baseline table(s) suffered deletion, modification, or unexpected mutation.`);
    }

    console.log("\nALL PRE-EXISTING BASELINE DATA CRYPTOGRAPHICALLY VERIFIED 100% PRESERVED.");
    console.log("0 records deleted, 0 records modified, 0 unexpected mutations across baseline tables.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Preservation verification failed:", err.message);
  process.exit(1);
});
