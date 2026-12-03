import crypto from "crypto";
import { PrismaClient } from "@prisma/client";
import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

async function runSuite() {
  const connection = getVerifiedRehearsalDatabaseUrl();
  console.log(`Running Phase 8 Database Constraints & Concurrency Suite on: ${connection.host}`);

  const prismaWorker1 = new PrismaClient({
    datasources: {
      db: {
        url: connection.url
      }
    }
  });

  const prismaWorker2 = new PrismaClient({
    datasources: {
      db: {
        url: connection.url
      }
    }
  });

  let testsPassed = 0;
  let testsFailed = 0;

  async function testCase(name: string, fn: () => Promise<void>) {
    try {
      await fn();
      console.log(`PASS: ${name}`);
      testsPassed++;
    } catch (err: unknown) {
      console.error(`FAIL: ${name}`);
      console.error(err instanceof Error ? err.message : String(err));
      testsFailed++;
    }
  }

  try {
    await testCase("ProgramEvent constraint: rejects endDateTime <= startDateTime", async () => {
      let threw = false;
      try {
        await prismaWorker1.$executeRaw`
          INSERT INTO "ProgramEvent" (
            "id", "title", "slug", "summary", "format", "startDateTime", "endDateTime", "timezone", "isCancelled", "eventStatus", "status", "createdAt", "updatedAt"
          ) VALUES (
            'test-evt-01', 'Invalid Time Event', 'invalid-time-event', 'Summary', 'HYBRID',
            NOW(), NOW() - INTERVAL '1 hour', 'UTC', false, 'SCHEDULED', 'DRAFT', NOW(), NOW()
          );
        `;
      } catch (err: unknown) {
        threw = true;
        const msg = String(err);
        if (!msg.includes("ProgramEvent_endDateTime_gt_startDateTime")) {
          throw new Error(`Expected constraint ProgramEvent_endDateTime_gt_startDateTime, got: ${msg}`);
        }
      }
      if (!threw) {
        throw new Error("Expected database CHECK constraint violation, but insert succeeded.");
      }
    });

    await testCase("ProgramEvent constraint: rejects negative capacity", async () => {
      let threw = false;
      try {
        await prismaWorker1.$executeRaw`
          INSERT INTO "ProgramEvent" (
            "id", "title", "slug", "summary", "format", "startDateTime", "endDateTime", "timezone", "capacity", "isCancelled", "eventStatus", "status", "createdAt", "updatedAt"
          ) VALUES (
            'test-evt-02', 'Negative Capacity', 'negative-capacity', 'Summary', 'HYBRID',
            NOW(), NOW() + INTERVAL '1 hour', 'UTC', -10, false, 'SCHEDULED', 'DRAFT', NOW(), NOW()
          );
        `;
      } catch (err: unknown) {
        threw = true;
        const msg = String(err);
        if (!msg.includes("ProgramEvent_capacity_positive")) {
          throw new Error(`Expected constraint ProgramEvent_capacity_positive, got: ${msg}`);
        }
      }
      if (!threw) {
        throw new Error("Expected capacity CHECK constraint violation, but insert succeeded.");
      }
    });

    await testCase("ProgramEvent constraint: rejects registrationDeadline after startDateTime", async () => {
      let threw = false;
      try {
        await prismaWorker1.$executeRaw`
          INSERT INTO "ProgramEvent" (
            "id", "title", "slug", "summary", "format", "startDateTime", "endDateTime", "registrationDeadline", "timezone", "isCancelled", "eventStatus", "status", "createdAt", "updatedAt"
          ) VALUES (
            'test-evt-03', 'Late Deadline', 'late-deadline', 'Summary', 'HYBRID',
            NOW(), NOW() + INTERVAL '2 hours', NOW() + INTERVAL '1 hour', 'UTC', false, 'SCHEDULED', 'DRAFT', NOW(), NOW()
          );
        `;
      } catch (err: unknown) {
        threw = true;
        const msg = String(err);
        if (!msg.includes("ProgramEvent_registrationDeadline_valid")) {
          throw new Error(`Expected constraint ProgramEvent_registrationDeadline_valid, got: ${msg}`);
        }
      }
      if (!threw) {
        throw new Error("Expected deadline CHECK constraint violation, but insert succeeded.");
      }
    });

    await testCase("Perspective constraint: rejects readingTimeMinutes <= 0", async () => {
      let threw = false;
      try {
        await prismaWorker1.$executeRaw`
          INSERT INTO "Perspective" (
            "id", "title", "slug", "type", "excerpt", "contentJson", "readingTimeMinutes", "featured", "status", "createdAt", "updatedAt"
          ) VALUES (
            'test-psp-01', 'Zero Reading Time', 'zero-reading-time', 'COMMENTARY', 'Excerpt', '{"type":"doc"}',
            0, false, 'DRAFT', NOW(), NOW()
          );
        `;
      } catch (err: unknown) {
        threw = true;
        const msg = String(err);
        if (!msg.includes("Perspective_readingTimeMinutes_positive")) {
          throw new Error(`Expected constraint Perspective_readingTimeMinutes_positive, got: ${msg}`);
        }
      }
      if (!threw) {
        throw new Error("Expected readingTimeMinutes CHECK constraint violation, but insert succeeded.");
      }
    });

    await testCase("Perspective constraint: rejects status = PUBLISHED with null publishedAt", async () => {
      let threw = false;
      try {
        await prismaWorker1.$executeRaw`
          INSERT INTO "Perspective" (
            "id", "title", "slug", "type", "excerpt", "contentJson", "readingTimeMinutes", "featured", "status", "publishedAt", "createdAt", "updatedAt"
          ) VALUES (
            'test-psp-02', 'Published Without Date', 'pub-without-date', 'COMMENTARY', 'Excerpt', '{"type":"doc"}',
            5, false, 'PUBLISHED', NULL, NOW(), NOW()
          );
        `;
      } catch (err: unknown) {
        threw = true;
        const msg = String(err);
        if (!msg.includes("Perspective_published_lifecycle_check")) {
          throw new Error(`Expected constraint Perspective_published_lifecycle_check, got: ${msg}`);
        }
      }
      if (!threw) {
        throw new Error("Expected published_lifecycle CHECK constraint violation, but insert succeeded.");
      }
    });

    await testCase("RedirectRule constraint: rejects invalid HTTP status code", async () => {
      let threw = false;
      try {
        await prismaWorker1.$executeRaw`
          INSERT INTO "RedirectRule" (
            "id", "sourcePath", "destination", "statusCode", "isActive", "hitCount", "createdAt", "updatedAt"
          ) VALUES (
            'test-rdr-01', '/old-path', '/new-path', 404, true, 0, NOW(), NOW()
          );
        `;
      } catch (err: unknown) {
        threw = true;
        const msg = String(err);
        if (!msg.includes("RedirectRule_statusCode_valid")) {
          throw new Error(`Expected constraint RedirectRule_statusCode_valid, got: ${msg}`);
        }
      }
      if (!threw) {
        throw new Error("Expected statusCode CHECK constraint violation, but insert succeeded.");
      }
    });

    await testCase("RedirectRule constraint: rejects self-redirect (sourcePath == destination)", async () => {
      let threw = false;
      try {
        await prismaWorker1.$executeRaw`
          INSERT INTO "RedirectRule" (
            "id", "sourcePath", "destination", "statusCode", "isActive", "hitCount", "createdAt", "updatedAt"
          ) VALUES (
            'test-rdr-02', '/same-path', '/same-path', 301, true, 0, NOW(), NOW()
          );
        `;
      } catch (err: unknown) {
        threw = true;
        const msg = String(err);
        if (!msg.includes("RedirectRule_no_self_redirect")) {
          throw new Error(`Expected constraint RedirectRule_no_self_redirect, got: ${msg}`);
        }
      }
      if (!threw) {
        throw new Error("Expected self-redirect CHECK constraint violation, but insert succeeded.");
      }
    });

    const isolatedSuffix = `${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const tempScTriggerId = `test-sc-tr-${isolatedSuffix}`;
    const tempSchTriggerId = `test-sch-tr-${isolatedSuffix}`;
    const tempScOccId = `test-sc-occ-${isolatedSuffix}`;

    await testCase("SiteContentHistory trigger: blocks UPDATE on historical snapshots", async () => {
      const rollbackSentinel = Symbol("ROLLBACK_TRIGGER_UPDATE_TEST");
      try {
        await prismaWorker1.$transaction(async (tx) => {
          await tx.$executeRaw`
            INSERT INTO "SiteContent" (
              "id", "key", "group", "publishedVersion", "publishedJson", "publishedAt", "draftVersion", "draftJson", "lockVersion", "createdAt", "updatedAt"
            ) VALUES (
              ${tempScTriggerId}, ${`test_key_upd_${isolatedSuffix}`}, 'TEST', 1, '{"title":"v1"}', NOW(), 1, '{"title":"v1"}', 1, NOW(), NOW()
            );
          `;
          await tx.$executeRaw`
            INSERT INTO "SiteContentHistory" (
              "id", "siteContentId", "publishedVersion", "contentJson", "publishedAt"
            ) VALUES (
              ${tempSchTriggerId}, ${tempScTriggerId}, 1, '{"title":"v1"}', NOW()
            );
          `;

          await tx.$executeRawUnsafe("SAVEPOINT sp_block_update;");
          let threw = false;
          try {
            await tx.$executeRaw`
              UPDATE "SiteContentHistory" SET "contentJson" = '{"tampered":true}' WHERE "id" = ${tempSchTriggerId};
            `;
          } catch (err: unknown) {
            threw = true;
            await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT sp_block_update;");
            const msg = String(err);
            if (!msg.includes("SiteContentHistory records are strictly immutable")) {
              throw new Error(`Expected trigger immutability exception, got: ${msg}`);
            }
          }
          if (!threw) {
            throw new Error("Expected immutability trigger to block UPDATE, but update succeeded.");
          }
          throw rollbackSentinel;
        }, { maxWait: 20000, timeout: 30000 });
      } catch (err: unknown) {
        if (err !== rollbackSentinel) {
          throw err;
        }
      }
    });

    await testCase("SiteContentHistory trigger: blocks DELETE on historical snapshots", async () => {
      const rollbackSentinel = Symbol("ROLLBACK_TRIGGER_DELETE_TEST");
      try {
        await prismaWorker1.$transaction(async (tx) => {
          await tx.$executeRaw`
            INSERT INTO "SiteContent" (
              "id", "key", "group", "publishedVersion", "publishedJson", "publishedAt", "draftVersion", "draftJson", "lockVersion", "createdAt", "updatedAt"
            ) VALUES (
              ${`${tempScTriggerId}_del`}, ${`test_key_del_${isolatedSuffix}`}, 'TEST', 1, '{"title":"v1"}', NOW(), 1, '{"title":"v1"}', 1, NOW(), NOW()
            );
          `;
          await tx.$executeRaw`
            INSERT INTO "SiteContentHistory" (
              "id", "siteContentId", "publishedVersion", "contentJson", "publishedAt"
            ) VALUES (
              ${`${tempSchTriggerId}_del`}, ${`${tempScTriggerId}_del`}, 1, '{"title":"v1"}', NOW()
            );
          `;

          await tx.$executeRawUnsafe("SAVEPOINT sp_block_delete;");
          let threw = false;
          try {
            await tx.$executeRaw`
              DELETE FROM "SiteContentHistory" WHERE "id" = ${`${tempSchTriggerId}_del`};
            `;
          } catch (err: unknown) {
            threw = true;
            await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT sp_block_delete;");
            const msg = String(err);
            if (!msg.includes("SiteContentHistory records are strictly immutable")) {
              throw new Error(`Expected trigger immutability exception, got: ${msg}`);
            }
          }
          if (!threw) {
            throw new Error("Expected immutability trigger to block DELETE, but delete succeeded.");
          }
          throw rollbackSentinel;
        }, { maxWait: 20000, timeout: 30000 });
      } catch (err: unknown) {
        if (err !== rollbackSentinel) {
          throw err;
        }
      }
    });

    await testCase("SiteContent optimistic concurrency: rejects stale lockVersion (409 Conflict simulation)", async () => {
      try {
        await prismaWorker1.$executeRaw`
          INSERT INTO "SiteContent" (
            "id", "key", "group", "publishedVersion", "publishedJson", "publishedAt", "draftVersion", "draftJson", "lockVersion", "createdAt", "updatedAt"
          ) VALUES (
            ${tempScOccId}, ${`test_key_occ_${isolatedSuffix}`}, 'TEST', 1, '{"title":"v1"}', NOW(), 1, '{"title":"v1"}', 1, NOW(), NOW()
          );
        `;
        const initial = await prismaWorker1.$queryRaw<Array<{ lockVersion: number }>>`
          SELECT "lockVersion" FROM "SiteContent" WHERE "id" = ${tempScOccId};
        `;
        const currentLock = initial[0].lockVersion;

        const updatedCount = await prismaWorker1.$executeRaw`
          UPDATE "SiteContent"
          SET "draftJson" = '{"title":"editor-1"}', "draftVersion" = "draftVersion" + 1, "lockVersion" = "lockVersion" + 1
          WHERE "id" = ${tempScOccId} AND "lockVersion" = ${currentLock};
        `;
        if (updatedCount !== 1) {
          throw new Error("First update should have updated 1 row.");
        }

        const staleUpdateCount = await prismaWorker2.$executeRaw`
          UPDATE "SiteContent"
          SET "draftJson" = '{"title":"editor-2"}', "draftVersion" = "draftVersion" + 1, "lockVersion" = "lockVersion" + 1
          WHERE "id" = ${tempScOccId} AND "lockVersion" = ${currentLock};
        `;
        if (staleUpdateCount !== 0) {
          throw new Error("Stale update should have updated 0 rows (triggering 409 Conflict).");
        }
      } finally {
        await prismaWorker1.$executeRaw`DELETE FROM "SiteContent" WHERE "id" = ${tempScOccId};`.catch(() => { });
      }
    });

    await testCase("Scheduled publishing two-stage worker: independent connections, token ownership & duplicate prevention", async () => {
      await prismaWorker1.$executeRaw`
        INSERT INTO "Perspective" (
          "id", "title", "slug", "type", "excerpt", "contentJson", "readingTimeMinutes", "featured", "status", "scheduledAt", "publishAttempts", "createdAt", "updatedAt"
        ) VALUES
        ('test-psp-w1', 'Worker Item 1', 'worker-item-1', 'COMMENTARY', 'Excerpt', '{"type":"doc"}', 5, false, 'DRAFT', NOW() - INTERVAL '3 min', 0, NOW(), NOW()),
        ('test-psp-w2', 'Worker Item 2', 'worker-item-2', 'COMMENTARY', 'Excerpt', '{"type":"doc"}', 5, false, 'DRAFT', NOW() - INTERVAL '2 min', 0, NOW(), NOW());
      `;

      const token1 = crypto.randomUUID();
      const token2 = crypto.randomUUID();

      const stage1Claim1 = await prismaWorker1.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "Perspective"
          WHERE "status" = 'DRAFT'
            AND "scheduledAt" IS NOT NULL
            AND "scheduledAt" <= NOW()
            AND ("publishingClaimedAt" IS NULL OR "publishingClaimedAt" < NOW() - INTERVAL '5 min')
            AND "publishAttempts" < 5
          ORDER BY "scheduledAt" ASC
          LIMIT 1
          FOR UPDATE SKIP LOCKED;
        `;
        if (rows.length === 0) return null;
        await tx.$executeRaw`
          UPDATE "Perspective"
          SET "publishingClaimedAt" = NOW(),
              "publishingWorkerId" = ${token1},
              "publishAttempts" = "publishAttempts" + 1
          WHERE "id" = ${rows[0].id};
        `;
        return rows[0].id;
      });

      const stage1Claim2 = await prismaWorker2.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "Perspective"
          WHERE "status" = 'DRAFT'
            AND "scheduledAt" IS NOT NULL
            AND "scheduledAt" <= NOW()
            AND ("publishingClaimedAt" IS NULL OR "publishingClaimedAt" < NOW() - INTERVAL '5 min')
            AND "publishAttempts" < 5
          ORDER BY "scheduledAt" ASC
          LIMIT 1
          FOR UPDATE SKIP LOCKED;
        `;
        if (rows.length === 0) return null;
        await tx.$executeRaw`
          UPDATE "Perspective"
          SET "publishingClaimedAt" = NOW(),
              "publishingWorkerId" = ${token2},
              "publishAttempts" = "publishAttempts" + 1
          WHERE "id" = ${rows[0].id};
        `;
        return rows[0].id;
      });

      if (!stage1Claim1 || !stage1Claim2) {
        throw new Error("Expected both independent workers to claim distinct items.");
      }
      if (stage1Claim1 === stage1Claim2) {
        throw new Error(`Collision detected: both workers claimed the same item '${stage1Claim1}'.`);
      }

      const duplicatePublishAttempt = await prismaWorker2.$executeRaw`
        UPDATE "Perspective"
        SET "status" = 'PUBLISHED', "publishedAt" = NOW(), "scheduledAt" = NULL
        WHERE "id" = ${stage1Claim1} AND "publishingWorkerId" = ${token2};
      `;
      if (duplicatePublishAttempt !== 0) {
        throw new Error("Worker 2 should not be able to publish an item owned by Worker 1 token.");
      }

      const authorizedPublish = await prismaWorker1.$executeRaw`
        UPDATE "Perspective"
        SET "status" = 'PUBLISHED', "publishedAt" = NOW(), "scheduledAt" = NULL, "publishingClaimedAt" = NULL, "publishingWorkerId" = NULL
        WHERE "id" = ${stage1Claim1} AND "status" = 'DRAFT' AND "publishingWorkerId" = ${token1};
      `;
      if (authorizedPublish !== 1) {
        throw new Error("Worker 1 should have published its claimed item.");
      }

      const idempotentRePublish = await prismaWorker1.$executeRaw`
        UPDATE "Perspective"
        SET "status" = 'PUBLISHED', "publishedAt" = NOW(), "scheduledAt" = NULL
        WHERE "id" = ${stage1Claim1} AND "status" = 'DRAFT';
      `;
      if (idempotentRePublish !== 0) {
        throw new Error("Re-publishing already published item should update 0 rows (idempotent).");
      }
    });

    await testCase("Scheduled publishing worker: recovers expired lease and skips terminal attempts", async () => {
      await prismaWorker1.$executeRaw`
        INSERT INTO "Perspective" (
          "id", "title", "slug", "type", "excerpt", "contentJson", "readingTimeMinutes", "featured", "status", "scheduledAt", "publishingClaimedAt", "publishingWorkerId", "publishAttempts", "createdAt", "updatedAt"
        ) VALUES
        ('test-psp-rec', 'Recoverable Crash', 'recoverable-crash', 'COMMENTARY', 'Excerpt', '{"type":"doc"}', 5, false, 'DRAFT', NOW() - INTERVAL '10 min', NOW() - INTERVAL '6 min', 'crashed-worker-token', 1, NOW(), NOW()),
        ('test-psp-term', 'Terminal Failure', 'terminal-failure', 'COMMENTARY', 'Excerpt', '{"type":"doc"}', 5, false, 'DRAFT', NOW() - INTERVAL '10 min', NULL, NULL, 5, NOW(), NOW());
      `;

      const reclaimToken = crypto.randomUUID();
      const claimedId = await prismaWorker1.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "Perspective"
          WHERE "status" = 'DRAFT'
            AND "scheduledAt" IS NOT NULL
            AND "scheduledAt" <= NOW()
            AND ("publishingClaimedAt" IS NULL OR "publishingClaimedAt" < NOW() - INTERVAL '5 min')
            AND "publishAttempts" < 5
            AND "id" IN ('test-psp-rec', 'test-psp-term')
          ORDER BY "scheduledAt" ASC
          LIMIT 1
          FOR UPDATE SKIP LOCKED;
        `;
        if (rows.length === 0) return null;
        await tx.$executeRaw`
          UPDATE "Perspective"
          SET "publishingClaimedAt" = NOW(),
              "publishingWorkerId" = ${reclaimToken},
              "publishAttempts" = "publishAttempts" + 1
          WHERE "id" = ${rows[0].id};
        `;
        return rows[0].id;
      });

      if (claimedId !== "test-psp-rec") {
        throw new Error(`Expected to reclaim 'test-psp-rec', but got: '${claimedId}'`);
      }

      const terminalCheck = await prismaWorker1.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Perspective"
        WHERE "id" = 'test-psp-term'
          AND "status" = 'DRAFT'
          AND "publishAttempts" < 5;
      `;
      if (terminalCheck.length !== 0) {
        throw new Error("Terminal failure item (attempts >= 5) should be skipped by worker query.");
      }
    });
  } finally {
    try {
      await prismaWorker1.$executeRaw`DELETE FROM "Perspective" WHERE "id" IN ('test-psp-01', 'test-psp-02', 'test-psp-w1', 'test-psp-w2', 'test-psp-rec', 'test-psp-term');`.catch(() => { });
      await prismaWorker1.$executeRaw`DELETE FROM "ProgramEvent" WHERE "id" IN ('test-evt-01', 'test-evt-02', 'test-evt-03');`.catch(() => { });
      await prismaWorker1.$executeRaw`DELETE FROM "RedirectRule" WHERE "id" IN ('test-rdr-01', 'test-rdr-02');`.catch(() => { });
    } catch {
      console.warn("Notice: Test cleanup encountered expected constraints or completed.");
    }
    await prismaWorker1.$disconnect();
    await prismaWorker2.$disconnect();
  }

  console.log("\n==========================================");
  console.log(`Phase 8 Database Suite Results: ${testsPassed} passed, ${testsFailed} failed`);
  console.log("==========================================");

  if (testsFailed > 0) {
    process.exit(1);
  }
}

runSuite().catch((err) => {
  console.error("Test suite execution failed:", err);
  process.exit(1);
});
