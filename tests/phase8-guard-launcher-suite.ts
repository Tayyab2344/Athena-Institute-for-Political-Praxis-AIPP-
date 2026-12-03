import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  validateRehearsalUrlString,
  establishRehearsalDatabaseEnv,
  maskConnectionUrl,
  normalizeNumericString,
  normalizeTimestampString,
  normalizeValue,
  extractRowKey,
  computeRowHash
} from "../scripts/phase8-safety-guard";
import { runGuardedMigration } from "../scripts/phase8-guarded-migrate";

async function runSuite(): Promise<void> {
  console.log("Running Phase 8 Safety Guard & Guarded Launcher Suite...");
  let testsPassed = 0;
  let testsFailed = 0;

  function testCase(name: string, fn: () => void): void {
    try {
      fn();
      console.log(`PASS: ${name}`);
      testsPassed++;
    } catch (err: unknown) {
      console.error(`FAIL: ${name}`);
      console.error(err instanceof Error ? err.message : String(err));
      testsFailed++;
    }
  }

  testCase("Safety guard rejects undefined or empty REHEARSAL_DATABASE_URL", () => {
    let threw = false;
    try {
      validateRehearsalUrlString(undefined);
    } catch (err: unknown) {
      threw = true;
      if (!String(err).includes("REHEARSAL_DATABASE_URL environment variable is not set")) {
        throw new Error(`Unexpected error message: ${String(err)}`);
      }
    }
    if (!threw) throw new Error("Expected validation error on undefined URL.");

    threw = false;
    try {
      validateRehearsalUrlString("   ");
    } catch {
      threw = true;
    }
    if (!threw) throw new Error("Expected validation error on empty URL.");
  });

  testCase("Safety guard rejects malformed URL string", () => {
    let threw = false;
    try {
      validateRehearsalUrlString("not-a-valid-connection-string");
    } catch (err: unknown) {
      threw = true;
      if (!String(err).includes("not a valid URL")) {
        throw new Error(`Unexpected error message: ${String(err)}`);
      }
    }
    if (!threw) throw new Error("Expected validation error on malformed URL.");
  });

  testCase("Safety guard rejects production database host (ep-bitter-haze-beiikbcd)", () => {
    let threw = false;
    try {
      validateRehearsalUrlString("postgresql://neondb_owner:secret123@ep-bitter-haze-beiikbcd-pooler.c-9.us-east-2.aws.neon.tech/neondb?sslmode=require");
    } catch (err: unknown) {
      threw = true;
      const msg = String(err);
      if (!msg.includes("FATAL SAFETY VIOLATION") || !msg.includes("ep-bitter-haze-beiikbcd")) {
        throw new Error(`Expected production safety violation error, got: ${msg}`);
      }
    }
    if (!threw) throw new Error("Expected fatal safety violation on production host.");
  });

  testCase("Safety guard rejects old rehearsal database host (ep-round-truth-be0spwqo)", () => {
    let threw = false;
    try {
      validateRehearsalUrlString("postgresql://neondb_owner:secret123@ep-round-truth-be0spwqo-pooler.c-9.us-east-2.aws.neon.tech/neondb?sslmode=require");
    } catch (err: unknown) {
      threw = true;
      const msg = String(err);
      if (!msg.includes("FATAL SAFETY VIOLATION") || !msg.includes("ep-round-truth-be0spwqo")) {
        throw new Error(`Expected old rehearsal safety violation error, got: ${msg}`);
      }
    }
    if (!threw) throw new Error("Expected fatal safety violation on old rehearsal host.");
  });

  testCase("Safety guard rejects old test database host (ep-rapid-art-beqq9j9s)", () => {
    let threw = false;
    try {
      validateRehearsalUrlString("postgresql://neondb_owner:secret123@ep-rapid-art-beqq9j9s-pooler.c-9.us-east-2.aws.neon.tech/neondb?sslmode=require");
    } catch (err: unknown) {
      threw = true;
      const msg = String(err);
      if (!msg.includes("FATAL SAFETY VIOLATION") || !msg.includes("ep-rapid-art-beqq9j9s")) {
        throw new Error(`Expected old test safety violation error, got: ${msg}`);
      }
    }
    if (!threw) throw new Error("Expected fatal safety violation on old test host.");
  });

  testCase("Safety guard rejects non-Neon endpoints", () => {
    let threw = false;
    try {
      validateRehearsalUrlString("postgresql://postgres:secret123@localhost:5432/aipp");
    } catch (err: unknown) {
      threw = true;
      if (!String(err).includes("not a recognized Neon database endpoint")) {
        throw new Error(`Unexpected error message: ${String(err)}`);
      }
    }
    if (!threw) throw new Error("Expected safety error on non-Neon host.");
  });

  testCase("Safety guard accepts valid fresh Neon rehearsal endpoint", () => {
    const validUrl = "postgresql://neondb_owner:secret123@ep-fresh-rehearsal-810.c-9.us-east-2.aws.neon.tech/neondb?sslmode=require";
    const res = validateRehearsalUrlString(validUrl);
    if (res.host !== "ep-fresh-rehearsal-810.c-9.us-east-2.aws.neon.tech") {
      throw new Error(`Unexpected host: ${res.host}`);
    }
    if (res.database !== "neondb") {
      throw new Error(`Unexpected database: ${res.database}`);
    }
  });

  testCase("Credential masking hides passwords in logs", () => {
    const rawUrl = "postgresql://neondb_owner:SuperSecretPassword123@ep-fresh-810.neon.tech/neondb";
    const masked = maskConnectionUrl(rawUrl);
    if (masked.includes("SuperSecretPassword123")) {
      throw new Error("Masked URL leaked the password.");
    }
    if (!masked.includes("***@ep-fresh-810.neon.tech")) {
      throw new Error(`Masked URL malformed: ${masked}`);
    }
  });

  testCase("Guarded migration launcher blocks child process execution on invalid host", () => {
    const origRehearsal = process.env.REHEARSAL_DATABASE_URL;
    try {
      process.env.REHEARSAL_DATABASE_URL = "postgresql://neondb_owner:secret@ep-bitter-haze-beiikbcd.neon.tech/neondb";
      let threw = false;
      try {
        runGuardedMigration();
      } catch (err: unknown) {
        threw = true;
        if (!String(err).includes("FATAL SAFETY VIOLATION")) {
          throw new Error(`Expected FATAL SAFETY VIOLATION, got: ${String(err)}`);
        }
      }
      if (!threw) {
        throw new Error("Launcher should have thrown without executing child process.");
      }
    } finally {
      process.env.REHEARSAL_DATABASE_URL = origRehearsal;
    }
  });

  testCase("Neon branch identity verifies allowed parent branch assertion", () => {
    const validUrl = "postgresql://neondb_owner:secret123@ep-fresh-rehearsal-810.c-9.us-east-2.aws.neon.tech/neondb?sslmode=require";
    const validRes = validateRehearsalUrlString(validUrl, {
      branchName: "rehearsal-phase8-clone",
      parentBranchName: "production",
      branchId: "br-fresh-12345",
      projectId: "proj-aipp-prod"
    });
    if (validRes.branchIdentity.parentBranchName !== "production") {
      throw new Error("Expected parent branch assertion 'production'.");
    }

    let threw = false;
    try {
      validateRehearsalUrlString(validUrl, {
        branchName: "rehearsal-phase8-clone",
        parentBranchName: "feature-branch-xyz"
      });
    } catch (err: unknown) {
      threw = true;
      if (!String(err).includes("BRANCH LINEAGE ERROR")) {
        throw new Error(`Unexpected error message: ${String(err)}`);
      }
    }
    if (!threw) throw new Error("Expected branch lineage error for non-production parent.");
  });

  testCase("Lossless normalization 1: BIGINT greater than Number.MAX_SAFE_INTEGER", () => {
    const big = BigInt("9007199254740993");
    const norm = normalizeValue(big);
    if (norm !== "9007199254740993n") {
      throw new Error(`Unexpected BigInt normalization: ${String(norm)}`);
    }
    const hashA = computeRowHash({ val: big });
    const hashB = computeRowHash({ val: BigInt("9007199254740992") });
    if (hashA === hashB) {
      throw new Error("BigInt values beyond MAX_SAFE_INTEGER collapsed to identical hash.");
    }
  });

  testCase("Lossless normalization 2: Negative BIGINT values", () => {
    const negBig = BigInt("-9007199254740993");
    const norm = normalizeValue(negBig);
    if (norm !== "-9007199254740993n") {
      throw new Error(`Unexpected negative BigInt normalization: ${String(norm)}`);
    }
    const hashPos = computeRowHash({ val: BigInt("9007199254740993") });
    const hashNeg = computeRowHash({ val: negBig });
    if (hashPos === hashNeg) {
      throw new Error("Positive and negative BigInt collapsed to identical hash.");
    }
  });

  testCase("Lossless normalization 3: High-precision NUMERIC values without floating-point conversion", () => {
    const highPrec = "12345678901234567890.12345678901234567895";
    const highPrecWithZeros = "12345678901234567890.123456789012345678950000";
    const norm = normalizeNumericString(highPrec);
    const normZeros = normalizeNumericString(highPrecWithZeros);
    if (norm !== highPrec) {
      throw new Error(`High-precision numeric altered: ${norm}`);
    }
    if (normZeros !== highPrec) {
      throw new Error(`High-precision numeric with zeros not normalized: ${normZeros}`);
    }
    const hashA = computeRowHash({ price: norm });
    const hashAZeros = computeRowHash({ price: normZeros });
    if (hashA !== hashAZeros) {
      throw new Error("High-precision numbers with trailing zeros produced different hashes.");
    }
    const hashB = computeRowHash({ price: "12345678901234567890.12345678901234567896" });
    if (hashA === hashB) {
      throw new Error("Different high-precision decimals collapsed to identical hash.");
    }
  });

  testCase("Lossless normalization 4: NUMERIC values with trailing zeros and equivalent representations", () => {
    const a = normalizeNumericString("12.5000");
    const b = normalizeNumericString("12.5");
    const c = normalizeNumericString("12.50");
    if (a !== "12.5" || b !== "12.5" || c !== "12.5") {
      throw new Error(`Trailing zeros not normalized: a=${a}, b=${b}, c=${c}`);
    }
    const zeroA = normalizeNumericString("-0.00");
    const zeroB = normalizeNumericString("0.000");
    const zeroC = normalizeNumericString("0");
    if (zeroA !== "0" || zeroB !== "0" || zeroC !== "0") {
      throw new Error(`Zero representations not normalized: zeroA=${zeroA}, zeroB=${zeroB}`);
    }
    const hashA = computeRowHash({ amount: a });
    const hashB = computeRowHash({ amount: b });
    if (hashA !== hashB) {
      throw new Error("Equivalent numeric values with trailing zeros produced different hashes.");
    }
    const hashDiff = computeRowHash({ amount: normalizeNumericString("12.5001") });
    if (hashA === hashDiff) {
      throw new Error("Distinct numeric values collapsed to identical hash.");
    }
  });

  testCase("Lossless normalization 5: TIMESTAMPTZ values with microseconds", () => {
    const ts = "2026-11-21T10:00:00.123456Z";
    const norm = normalizeTimestampString(ts);
    if (norm !== ts) {
      throw new Error(`TIMESTAMPTZ altered: ${norm}`);
    }
    const hashA = computeRowHash({ time: norm });
    const hashB = computeRowHash({ time: "2026-11-21T10:00:00.123457Z" });
    if (hashA === hashB) {
      throw new Error("Timestamps differing by 1 microsecond collapsed to identical hash.");
    }
  });

  testCase("Lossless normalization 6: Equivalent TIMESTAMPTZ instants represented with different offsets", () => {
    const vienna = normalizeTimestampString("2026-11-21T12:00:00.123456+02:00");
    const utc = normalizeTimestampString("2026-11-21T10:00:00.123456Z");
    const newYork = normalizeTimestampString("2026-11-21T05:00:00.123456-05:00");

    if (vienna !== "2026-11-21T10:00:00.123456Z") {
      throw new Error(`Vienna offset conversion failed: ${vienna}`);
    }
    if (newYork !== "2026-11-21T10:00:00.123456Z") {
      throw new Error(`New York offset conversion failed: ${newYork}`);
    }
    const hashVienna = computeRowHash({ publishedAt: vienna });
    const hashUtc = computeRowHash({ publishedAt: utc });
    const hashNY = computeRowHash({ publishedAt: newYork });
    if (hashVienna !== hashUtc || hashUtc !== hashNY) {
      throw new Error("Equivalent instants with different offsets produced different hashes.");
    }
  });

  testCase("Lossless normalization 7: TIMESTAMP WITHOUT TIME ZONE preserves literal wall-clock time", () => {
    const wall = "2026-11-21T10:00:00.123456";
    const norm = normalizeTimestampString(wall);
    if (norm !== "2026-11-21T10:00:00.123456") {
      throw new Error(`Wall-clock timestamp incorrectly altered: ${norm}`);
    }
    if (norm.endsWith("Z")) {
      throw new Error("Wall-clock timestamp incorrectly assigned UTC 'Z' offset.");
    }
    const hashWall = computeRowHash({ eventDate: norm });
    const hashInstant = computeRowHash({ eventDate: "2026-11-21T10:00:00.123456Z" });
    if (hashWall === hashInstant) {
      throw new Error("Wall-clock timestamp and instant collapsed to identical hash.");
    }
  });

  testCase("Lossless normalization 8: Nested JSONB objects with different key ordering", () => {
    const objA = { b: 2, a: 1, nested: { y: "test", x: [3, 2, 1] } };
    const objB = { nested: { x: [3, 2, 1], y: "test" }, a: 1, b: 2 };
    const hashA = computeRowHash({ payload: objA });
    const hashB = computeRowHash({ payload: objB });
    if (hashA !== hashB) {
      throw new Error("Nested JSON with different key orders produced different hashes.");
    }
    const hashDiffArray = computeRowHash({ payload: { b: 2, a: 1, nested: { y: "test", x: [1, 2, 3] } } });
    if (hashA === hashDiffArray) {
      throw new Error("JSON with different array order collapsed to identical hash.");
    }
  });

  testCase("Lossless normalization 9: Binary values canonical hexadecimal encoding", () => {
    const bufA = Buffer.from([0x01, 0x02, 0xff]);
    const normA = normalizeValue(bufA);
    if (normA !== "0x0102ff") {
      throw new Error(`Buffer normalization failed: ${String(normA)}`);
    }
    const hexPostgres = normalizeValue("\\x0102ff");
    if (hexPostgres !== "0x0102ff") {
      throw new Error(`Postgres bytea format normalization failed: ${String(hexPostgres)}`);
    }
    const hashBuf = computeRowHash({ data: normA });
    const hashHex = computeRowHash({ data: hexPostgres });
    if (hashBuf !== hashHex) {
      throw new Error("Equivalent binary formats produced different hashes.");
    }
  });

  testCase("Lossless normalization 10: Composite primary keys with delimiter characters", () => {
    const rowA = {
      publicationId: '"pub_1:special_part"',
      authorId: "[author,part2]"
    };
    const rowB = {
      publicationId: '"pub_1',
      authorId: ':special_part"[author,part2]'
    };
    const keyA = extractRowKey(rowA, ["publicationId", "authorId"]);
    const keyB = extractRowKey(rowB, ["publicationId", "authorId"]);
    if (keyA !== '["\\"pub_1:special_part\\"","[author,part2]"]') {
      throw new Error(`Key A serialization unexpected: ${keyA}`);
    }
    if (keyA === keyB) {
      throw new Error("Distinct composite keys with delimiters collapsed to identical key.");
    }
  });

  testCase("Lossless normalization 11: Null and undefined normalization", () => {
    const normNull = normalizeValue(null);
    const normUndef = normalizeValue(undefined);
    if (normNull !== null || normUndef !== null) {
      throw new Error("Null or undefined normalization failed.");
    }
    const hashNull = computeRowHash({ a: null });
    const hashUndef = computeRowHash({ a: undefined });
    if (hashNull !== hashUndef) {
      throw new Error("Null and undefined produced different row hashes.");
    }
  });

  testCase("Lossless normalization 12: Repeatability of hashes across multiple executions", () => {
    const row = {
      id: "persp_123",
      publishedAt: "2026-11-21T10:00:00.123456Z",
      price: "49.99",
      payload: { flags: [true, false], code: 42 }
    };
    const hash1 = computeRowHash(row);
    const hash2 = computeRowHash(row);
    const hash3 = computeRowHash(row);
    if (hash1 !== hash2 || hash2 !== hash3) {
      throw new Error("Hashing repeatability failed.");
    }
  });

  testCase("Safety guard rejects non-postgres protocol scheme", () => {
    let threw = false;
    try {
      validateRehearsalUrlString("https://neondb_owner:secret@ep-fresh-810.neon.tech/neondb");
    } catch (err: unknown) {
      threw = true;
      if (!String(err).includes("must use postgresql:// or postgres:// scheme")) {
        throw new Error(`Unexpected error message: ${String(err)}`);
      }
    }
    if (!threw) {
      throw new Error("Expected protocol scheme validation error.");
    }
  });

  testCase("Safety guard rejects rotated production host prefix (ep-bitter-haze)", () => {
    let threw = false;
    try {
      validateRehearsalUrlString("postgresql://neondb_owner:secret@ep-bitter-haze-rotated99.c-9.us-east-2.aws.neon.tech/neondb");
    } catch (err: unknown) {
      threw = true;
      if (!String(err).includes("FATAL SAFETY VIOLATION")) {
        throw new Error(`Unexpected error message: ${String(err)}`);
      }
    }
    if (!threw) {
      throw new Error("Expected FATAL SAFETY VIOLATION for rotated ep-bitter-haze host.");
    }
  });

  testCase("establishRehearsalDatabaseEnv refuses .env.local DATABASE_URL fallback when REHEARSAL_DATABASE_URL is absent", () => {
    const tempDir = mkdtempSync(path.join(os.tmpdir(), "aipp-guard-test-"));
    const savedRehearsal = process.env.REHEARSAL_DATABASE_URL;
    const savedDb = process.env.DATABASE_URL;
    try {
      delete process.env.REHEARSAL_DATABASE_URL;
      delete process.env.DATABASE_URL;
      writeFileSync(
        path.join(tempDir, ".env.local"),
        "DATABASE_URL=postgresql://user:pass@ep-fresh-local.neon.tech/neondb\n",
        "utf8"
      );

      let threw = false;
      try {
        establishRehearsalDatabaseEnv(tempDir);
      } catch (err: unknown) {
        threw = true;
        if (!String(err).includes("REHEARSAL_DATABASE_URL environment variable is not set")) {
          throw new Error(`Unexpected error: ${String(err)}`);
        }
      }
      if (!threw) {
        throw new Error("establishRehearsalDatabaseEnv must not fall back to .env.local DATABASE_URL.");
      }
    } finally {
      if (savedRehearsal === undefined) delete process.env.REHEARSAL_DATABASE_URL;
      else process.env.REHEARSAL_DATABASE_URL = savedRehearsal;
      if (savedDb === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = savedDb;
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  testCase("establishRehearsalDatabaseEnv isolates .env.rehearsal DB URL from .env.local DB URL", () => {
    const tempDir = mkdtempSync(path.join(os.tmpdir(), "aipp-guard-iso-"));
    const savedRehearsal = process.env.REHEARSAL_DATABASE_URL;
    const savedDb = process.env.DATABASE_URL;
    const savedBranch = process.env.REHEARSAL_BRANCH_NAME;
    const savedGemini = process.env.GEMINI_API_KEY;
    try {
      delete process.env.REHEARSAL_DATABASE_URL;
      delete process.env.DATABASE_URL;
      delete process.env.REHEARSAL_BRANCH_NAME;
      delete process.env.GEMINI_API_KEY;

      writeFileSync(
        path.join(tempDir, ".env.rehearsal"),
        [
          "REHEARSAL_DATABASE_URL=postgresql://user:pass@ep-isolated-rehearsal.c-9.us-east-2.aws.neon.tech/neondb?sslmode=require",
          "REHEARSAL_BRANCH_NAME=rehearsal-phase-iso",
          "REHEARSAL_PARENT_BRANCH_NAME=production"
        ].join("\n"),
        "utf8"
      );
      writeFileSync(
        path.join(tempDir, ".env.local"),
        [
          "DATABASE_URL=postgresql://user:pass@ep-bitter-haze-beiikbcd.neon.tech/neondb",
          "GEMINI_API_KEY=AIzaSyntheticNonSecretKeyForUnitTest12345"
        ].join("\n"),
        "utf8"
      );

      const conn = establishRehearsalDatabaseEnv(tempDir);
      if (conn.host !== "ep-isolated-rehearsal.c-9.us-east-2.aws.neon.tech") {
        throw new Error(`Unexpected host: ${conn.host}`);
      }
      if (process.env.DATABASE_URL !== conn.url) {
        throw new Error("DATABASE_URL was not bound cleanly to verified REHEARSAL_DATABASE_URL.");
      }
      if (process.env.GEMINI_API_KEY !== "AIzaSyntheticNonSecretKeyForUnitTest12345") {
        throw new Error("Non-DB service key was not loaded cleanly from .env.local.");
      }
    } finally {
      if (savedRehearsal === undefined) delete process.env.REHEARSAL_DATABASE_URL;
      else process.env.REHEARSAL_DATABASE_URL = savedRehearsal;
      if (savedDb === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = savedDb;
      if (savedBranch === undefined) delete process.env.REHEARSAL_BRANCH_NAME;
      else process.env.REHEARSAL_BRANCH_NAME = savedBranch;
      if (savedGemini === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = savedGemini;
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  console.log("\n==========================================");
  console.log(`Safety Guard Suite Results: ${testsPassed} passed, ${testsFailed} failed`);
  console.log("==========================================");

  if (testsFailed > 0) {
    process.exit(1);
  }
}

runSuite().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
