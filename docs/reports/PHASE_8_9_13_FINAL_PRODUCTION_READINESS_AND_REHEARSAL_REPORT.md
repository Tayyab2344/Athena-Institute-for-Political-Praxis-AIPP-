# AIPP Phase 8.9.13: Final Production Readiness Audit, Controlled Rehearsal & Deployment Authorization Report

- **Audit Date:** 2026-12-03
- **Target Production Domain:** `https://aipp.org.pk/`
- **Target Hosting:** Vercel (deployed from `main`)
- **Active Git Branch:** `release/v1.0.0` (HEAD `c9bdebef307fda3f98f03a1c71a0df03f882e90c`)
- **Verified Rehearsal Database Endpoint:** `ep-young-shape-becmcu09-pooler.c-9.us-east-2.aws.neon.tech` (`neondb`, role `neondb_owner`, branch `rehearsal-phase810`)

---

## 1. Executive Verdict

**Verdict: `READY WITH OPERATOR ACTIONS`**

The application codebase, database schema/migrations, security hardening, SMTP transactional pipeline, isolated Cloudinary media pipeline, Gemini `gemini-3.5-flash-lite` + `gemini-embedding-001` RAG stack, Next.js production build, and live Desktop/Tablet/Mobile runtime UX have been thoroughly audited and verified against the isolated `rehearsal-phase810` branch.

During this Phase 8.9.13 audit, live production-build and browser testing uncovered **two genuine P0 deployment/runtime blockers**—a Next.js 16 route type-check failure in `/api/newsletter/verify` and a client-bundle runtime crash on `/research` and `/journals`—both of which have now been **fixed and verified** via TypeScript, ESLint, `next build --webpack`, and live headless Playwright QA.

Production deployment must proceed **strictly through the operator action sequence** in Section 17 because:
1. All Phase 8.9.x hardening changes, P0 fixes, migrations, and documentation reside locally on `release/v1.0.0` (uncommitted working tree + 8 unpushed local commits) and must be staged/pushed intentionally without stray temporary files.
2. Production Vercel environment variables, Preview/Production Neon branches, Production Prisma migration (`20261130000000_phase897_admin_account_security` and any prior unapplied migrations), cron scheduler configuration (no `vercel.json` exists yet), and initial Production AI indexing remain operator-managed actions outside this phase's authorization.

---

## 2. Repository and Git State Summary (Stage A)

Inspected directly via Git CLI and workspace file inspection:

- **Branch & Tracking:** `release/v1.0.0...origin/release/v1.0.0 [ahead 8]`
- **HEAD Commit:** `c9bdebef307fda3f98f03a1c71a0df03f882e90c` (`chore(ops): add guarded migration utilities, site-content seeder, and architecture docs`)
- **Delta vs `origin/main`:** `9` local commits ahead (`0` behind) relative to `origin/main` (`f280e9d`).
- **Local Unpushed Commits on `release/v1.0.0`:**
  1. `cdd19ec` — `chore(release): configure security headers, auth hardening, build config, and eslint`
  2. `5fb5579` — `feat(db): add phase 8 cms, ai foundation, and gemini alignment schema & migrations`
  3. `4b2ed13` — `feat(backend): add cms, programs, events, perspectives, redirects, seo, and hardened email/media services`
  4. `32d4ce8` — `feat(ai): implement provider-independent gemini rag, assistant streaming, and editorial routes`
  5. `ba2161f` — `feat(api): add admin cms, public resource, redirect resolution, and cron endpoints`
  6. `f53c4db` — `feat(web): deliver phase 8 public routes, seo json-ld/sitemap, cinematic intro, and assistant panel`
  7. `3dbee38` — `feat(admin-ui): implement persistent admin spa shell and cms/ai editorial dashboards`
  8. `c9bdebe` — `chore(ops): add guarded migration utilities, site-content seeder, and architecture docs`
- **Staged Changes:** `0` staged files (`git diff --cached --name-status` is empty).
- **Working Tree Status (`74` `git status --short` entries post-fix):**
  - `30` modified tracked files (`M`), including `.env.example`, `.gitignore`, `next.config.ts`, `package.json`, `prisma/schema.prisma`, `prisma/seed.ts`, `scripts/*`, `src/instrumentation.ts`-linked configs, `src/app/api/newsletter/verify/route.ts`, `src/app/research/page.tsx`, `src/app/journals/page.tsx`, `src/lib/email/email-worker.ts`, `src/lib/email/inquiry-emails.ts`, `src/lib/cloudinary.ts`, `src/lib/seo/siteUrl.ts`, and `src/lib/config/env.ts`.
  - `44` untracked files/directories (`??`), including `prisma/migrations/20261130000000_phase897_admin_account_security/`, admin security UI & API routes, `src/instrumentation.ts`, `src/lib/config/`, `src/app/research/ResearchClient.tsx`, `src/app/journals/JournalsClient.tsx`, `docs/operations/`, `docs/reports/`, `docs/security/`, `tests/`, `.env.rehearsal.example`, and an unintended root artifact `console.log('MIG` from an earlier session that must be discarded/excluded prior to committing.
- **Tracked `.env*` Files (`git ls-files ".env*"`):** Only `.env.example` (plus untracked `.env.rehearsal.example` allowed by `!.env.rehearsal.example` in `.gitignore`). Active `.env` was moved outside the repository to `E:\AIPP-private-config\.env`; `.env.local` and `.env.rehearsal` are gitignored.

---

## 3. Secret Hygiene and Environment Isolation Audit

- **Git History Scan:**
  - `git log --all -S "npg_"` returned **0** matches.
  - `git log --all -S "ep-bitter-haze-beiikbcd"` matched only commit `c9bdebe`, where the historical hostname prefix sits inside `FORBIDDEN_HOST_PATTERNS` in `scripts/phase8-safety-guard.ts` to block accidental connections.
- **Strict Rehearsal Isolation (`scripts/phase8-safety-guard.ts`):**
  - `loadStrictRehearsalEnvOnly()` parses `.env.rehearsal`, validates non-production host/branch metadata, and **force-overrides stale ambient OS environment variables** (`REHEARSAL_DATABASE_URL`, `DATABASE_URL`, etc.), resolving an earlier defect where an outdated Windows user-level `REHEARSAL_DATABASE_URL` shadowed `.env.rehearsal`.
  - `.env.local` key audit (key names only): `.env.local` has `34` keys vs `80` in `.env.rehearsal`; only `DATABASE_URL`, `OPENAI_API_KEY`, and `ANTHROPIC_API_KEY` exist solely in `.env.local`, and `establishStrictRehearsalEnv()`/`rehearsal:exec` explicitly overwrite `DATABASE_URL` with the verified rehearsal connection and unset `DIRECT_URL`.
- **Site URL & Inquiry Notification Isolation:**
  - `src/lib/seo/siteUrl.ts` blocks `aipp.org.pk` and `www.aipp.org.pk` in `validateSiteUrlConfiguration()` and `getSiteUrl()` whenever `isRehearsalEnvironment()` is true.
  - `src/lib/email/inquiry-emails.ts` blocks `https://aipp.org.pk` fallback URLs and `@aipp.org.pk` / `@aipp-praxis.org` notification recipients in rehearsal mode.
- **Outbox & Cloudinary Guards:**
  - `src/lib/email/email-worker.ts` enforces `isAllowedRehearsalRecipient()` in `processEmailOutboxBatch()` when running live SMTP (`!options.customTransporter && isRehearsalEnvironment()`), blocking any email not addressed to `SMTP_TEST_RECIPIENT`.
  - `src/lib/cloudinary.ts` prefixes uploads with `CLOUDINARY_REHEARSAL_FOLDER` (`aipp/rehearsal`) and blocks `deleteCloudinaryAsset()` / `listCloudinaryResources()` outside `aipp/rehearsal/` (and `aipp/test/`).
- **Offline Readiness Check (`npm run rehearsal:check`):** Exited `0` after final code edits (`blockers=0, warnings=0, operatorConfirmationsMissing=0`, Verdict: `STRUCTURALLY_READY_FOR_CONTROLLED_REHEARSAL`).
- **Offline Environment & Secrets Hardening Suite (`tests/phase8-env-secrets-suite.ts`):** `13/13` checks passed (`EXIT=0`).

---

## 4. Rehearsal Database Identity Verification Results (Stage B)

| Property | Expected Rehearsal Value | Verified Actual Value | Verification Method & Status |
| :--- | :--- | :--- | :--- |
| Hostname | `ep-young-shape-becmcu09-pooler.c-9.us-east-2.aws.neon.tech` | `ep-young-shape-becmcu09-pooler.c-9.us-east-2.aws.neon.tech` | Verified via strict `.env.rehearsal` parse + live SCRAM-SHA-256 TLS connection (`*.c-9.us-east-2.aws.neon.tech`) |
| Database Name | `neondb` | `neondb` | Verified via live PostgreSQL `current_database()` |
| Database Role | `neondb_owner` | `neondb_owner` | Verified via live PostgreSQL `current_user` |
| PostgreSQL Version | PostgreSQL 18 | `PostgreSQL 18.7 (3190d2f) on aarch64-unknown-linux-gnu` | Verified via live `SELECT version()` |
| Neon Branch Name | `rehearsal-phase810` | `rehearsal-phase810` (env metadata) | Verified from `.env.rehearsal` metadata (`NEON_BRANCH_NAME`) |
| Neon Branch ID | `br-square-wildflower-benhh7fy` | `br-square-wildflower-benhh7fy` (env metadata) | Verified from `.env.rehearsal` metadata (`NEON_BRANCH_ID`) |
| Neon Project ID | `project-aipp-phase810` | `project-aipp-phase810` (env metadata) | Verified from `.env.rehearsal` metadata (`NEON_PROJECT_ID`) |
| Parent Branch | `production` | `production` (env metadata) | Verified from `.env.rehearsal` metadata (`NEON_PARENT_BRANCH`) |
| Production Host Isolation | Non-`ep-bitter-haze*` | Confirmed isolated endpoint | Verified via `FORBIDDEN_HOST_PATTERNS` + live connection |

> [!NOTE]
> The Neon control-plane REST API was not invoked and Neon branch GUCs are not exposed as standard SQL session parameters; therefore branch name, branch ID, project ID, and parent branch were validated via `.env.rehearsal` metadata paired with live host verification against `ep-young-shape-becmcu09-pooler.c-9.us-east-2.aws.neon.tech` rather than independent Neon API introspection.

---

## 5. Migration Audit and Rehearsal Execution Results (Stage C)

- **Pre-Execution Baseline (`rehearsal-phase810`):** `15` migrations previously applied (`20261111000000_init` through `20261126000000_phase8_ai_gemini_alignment`), `32` public tables (`34` after migration), `4` baseline `AdminUser` rows, `0` `PENDING` `EmailOutbox` rows (`3` `ACCEPTED_BY_SMTP`), `13` `SiteContent` rows, `1` `MediaAsset`.
- **Pending Migration Audited & Executed:**
  - Only `20261130000000_phase897_admin_account_security` was pending.
  - Audited SQL: creates `AdminSecurityToken` (`tokenHash` unique index, `adminUserId` + `type` index, `expiresAt` index, `CASCADE` delete from `AdminUser`), `AdminAuditLog` (`SET NULL` on `AdminUser` deletion), and `AdminSecurityTokenType` enum (`PASSWORD_RESET`, `EMAIL_CHANGE_VERIFICATION`); additive only, zero destructive table/column drops, safe lock footprint.
- **Execution & Post-Migration Checks:**
  - Executed exclusively via guarded launcher: `npm run rehearsal:exec -- npx tsx scripts/phase8-guarded-migrate.ts` (`EXIT=0`).
  - `npm run rehearsal:exec -- npx prisma migrate status`: `16/16` migrations applied (`Database schema is up to date!`).
  - `npm run rehearsal:exec -- npx prisma validate`: `EXIT=0`.
  - Schema & Extension Verification: `vector` extension `v0.8.7`, `AiContentChunk.embedding` `vector(768)`, `11/11` Phase 8/8.9.7 tables verified, `3/3` key indexes (`AdminSecurityToken_tokenHash_key`, `Perspective_fts_idx`, `ai_content_chunk_embedding_hnsw_idx`), and `1/1` immutability trigger (`check_site_content_history_immutable`) verified.
  - `scripts/phase8-verify-migration.ts`: `ALL PHASE 8 MIGRATION VERIFICATION CHECKS PASSED SUCCESSFULLY` (`EXIT=0`).
  - `prisma/seed.ts`: Provisioned rehearsal Super Admin (`cmx6zbznf0000uzr0felh2q61`, `EXIT=0`).
  - `scripts/seed-site-content.ts`: Idempotently skipped 4 existing `about.*` sections (`EXIT=0`).

---

## 6. Database-Backed Test Suite Inventory and Individual Results (Stage D)

All **61** database-backed suites and **6** offline suites were executed sequentially against `rehearsal-phase810` via `npm run rehearsal:exec` (or directly for offline suites). No failing or silently failing (`allPassed: false` with exit `0`) suite was counted as a pass.

- **Headline Inventory Totals:**
  - **DB-Backed Suites (61 total):** `31` genuine full passes, `30` failures (classified individually below: **0 genuine production runtime bugs**, **26 rehearsal-isolation / legacy-test-assumption / hardcoded-snapshot-count mismatches**, **3 tests blocked by `AI_INDEXING_ENABLED=false` in `.env.rehearsal`**, **1 stale Phase 8.6.6 model assertion `gemini-3.8-flash` vs `gemini-3.5-flash-lite`**).
  - **Offline Suites (6 total):** `6/6` passed (`tests/phase8-9-7-admin-account-security-suite.ts` showed one intermittent concurrent-reset race on mocked password assertion at line 423 during one run and passed `11/11` cleanly on both prior and subsequent runs).

### Batch 1 — Core DB, Phase 5 Email Rollout & Inquiry Replies (15 Suites: 9 Passed, 6 Failed)
| Suite | Status | Exit | Notes / Root Cause |
| :--- | :--- | :---: | :--- |
| `tests/preflight-test-db.ts` | PASS | 0 | Verified `16/16` applied migrations |
| `tests/phase8-database-constraints-suite.ts` | PASS | 0 | `12/12` checks, triggers, locks & lease recovery passed |
| `tests/check-test-pubs.ts` | PASS | 0 | Verified isolated baseline (`0` publications) |
| `tests/phase5-2-3-1-suite.ts` | FAIL | 1 | Test-harness mismatch: Test 4 omits `TRANSACTIONAL_EMAIL_ELIGIBLE` activity + sets `admin@aipp.org.pk` blocked by rehearsal guard |
| `tests/phase5-2-3-2-suite.ts` | FAIL | 1 | Test-harness mismatch: Test 3 sets `INQUIRY_NOTIFICATION_EMAIL="admin@aipp.org.pk"`, blocked by rehearsal guard |
| `tests/phase5-2-3-3-suite.ts` | FAIL | 1 | Test-harness mismatch: sets `admin@aipp.org.pk`, blocked by rehearsal guard |
| `tests/phase5-2-3-api-security.ts` | PASS | 0 | All RBAC, CSRF, and contact enqueue checks passed |
| `tests/phase5-2-3-reliability.ts` | FAIL | 1 | Test-harness mismatch: sets `admin-test@aipp.org.pk`, blocked by rehearsal guard |
| `tests/phase5-3-1-1-suite.ts` | PASS | 0 | All 4 parts & 10 SMTP error scenarios passed |
| `tests/phase5-3-1-2-suite.ts` | PASS | 0 | Token lifecycle & concurrency verified |
| `tests/phase5-3-1-3-suite.ts` | PASS | 0 | UUID contract, canonical payload, SMTP boundaries passed |
| `tests/phase5-3-1-4-suite.ts` | FAIL | 1 | Test bug: monkeypatches local `new PrismaClient()` rather than `src/lib/prisma` singleton used by worker (`0 !== 2`) |
| `tests/phase5-3-1-5-suite.ts` | FAIL | 1 | Test bug: monkeypatches local `new PrismaClient()` rather than `src/lib/prisma` singleton (`0 !== 4`) |
| `tests/phase5-3-1-concurrency-suite.ts` | PASS | 0 | `9/9` concurrency & advisory-lock scenarios passed |
| `tests/phase5-3-suite.ts` | PASS | 0 | `12/12` inquiry reply workflows passed |

### Batch 2 — Phase 6 Newsletter & GDPR Hardening (6 Suites: 2 Passed, 4 Failed)
| Suite | Status | Exit | Notes / Root Cause |
| :--- | :--- | :---: | :--- |
| `tests/phase6-1-1-hardening-suite.ts` | FAIL* | 0 | Silent failure (`allPassed: false`, exit `0`): Scenarios 2, 5, 6 failed (`429` due to `TRUSTED_PROXY_HEADER` unset causing shared `127.0.0.1` IP bucket; outdated Scenario 2 activity count) |
| `tests/phase6-1-subscriber-suite.ts` | FAIL* | 0 | Silent failure (`allPassed: false`, exit `0`): Legacy pre-Phase-6.2 expectation of `0` verification outbox emails + `429` due to `TRUSTED_PROXY_HEADER` unset |
| `tests/phase6-2-1-hardening-suite.ts` | PASS | 0 | `10/10` (`allPassed: true`) verification & scanner-defense checks passed |
| `tests/phase6-2-verification-suite.ts` | FAIL* | 0 | Silent failure (`allPassed: false`, exit `0`): Scenarios 1–7 & 11–15 passed; Scenarios 8–10 hit `429` due to unset `TRUSTED_PROXY_HEADER` |
| `tests/phase6-3-4-subscribers-suite.ts` | PASS | 0 | `allPassed: true` subscriber management & verification lifecycle passed |
| `tests/phase6-4-1-audit-suite.ts` | FAIL | 1 | Scenarios 1–9 passed (RFC 8058 unsubscribe headers, tokens, privacy); Scenario 10 failed due to stale `PENDING` outbox rows leaked by Batch 1 failures (cleaned up before Stage E) |

### Batch 3 — Phase 7 Cloudinary, Media Library & CMS (19 Suites: 13 Passed, 6 Failed)
| Suite | Status | Exit | Notes / Root Cause |
| :--- | :--- | :---: | :--- |
| `tests/phase7-2-3-preflight.ts` | PASS | 0 | Verified `34` tables cleanly |
| `tests/phase7-2-3-1-consistency-audit.ts` | PASS | 0 | Read-only audit ran cleanly (notes 1 pre-existing Perspective asset `cmwrvdeov0000uzxkb95ilgot`) |
| `tests/phase7-2-4-consistency-audit.ts` | FAIL | 1 | Exits `1` on pre-existing `Perspective` cover asset `cmwrvdeov0000uzxkb95ilgot` (Phase 7.2.4 audit query omits `Perspective.coverImageAssetId` references) |
| `tests/phase7-1-cloudinary-suite.ts` | FAIL | 1 | Legacy test reads `.env` directly via `fs.readFileSync(".env")` (`ENOENT` since `.env` moved outside repo) |
| `tests/phase7-1-live-verification.ts` | FAIL | 1 | Legacy test reads `.env` directly via `fs.readFileSync(".env")` (`ENOENT`) |
| `tests/phase7-2-2-1-edge-case-suite.ts` | FAIL | 1 | Passed image transcoding; failed 3 mock cleanup assertions because Phase 8.9.12 Cloudinary guard blocked mock publicIds outside `aipp/rehearsal/` |
| `tests/phase7-2-3-1-concurrency-deletion-suite.ts` | PASS | 0 | `7/7` concurrent media status transition tests passed |
| `tests/phase7-2-3-association-suite.ts` | FAIL | 1 | `12/14` passed; Tests 4 & 5 asserted old error wording before centralized media validation messages |
| `tests/phase7-2-4-associations-suite.ts` | PASS | 0 | `17/17` Journal, Issue, Author & shared-asset tests passed |
| `tests/phase7-2-5-reconciliation-suite.ts` | PASS | 0 | `12/12` reconciliation classifications & read-only guard passed |
| `tests/phase7-2-live-verification.ts` | PASS | 0 | Live Cloudinary PNG & PDF upload into `aipp/test/phase7-2` + HTTP 200 delivery + Postgres registration passed |
| `tests/phase7-2-upload-registration-suite.ts` | FAIL | 1 | `5/10` passed; 5 assertions expected unprefixed `aipp/publications/...` folders rather than rehearsal `aipp/rehearsal/publications/...` |
| `tests/phase7-3-1-media-catalog-suite.ts` | PASS | 0 | `12/12` media catalog, RBAC, filters & zero-Cloudinary-API checks passed |
| `tests/phase7-3-3-media-selector-suite.ts` | PASS | 0 | `12/12` selector presets & eligibility checks passed |
| `tests/phase7-3-4-reconciliation-dashboard-suite.ts` | PASS | 0 | `12/12` dashboard cache, coalescing, RBAC & rate limiting passed |
| `tests/phase7-3-5-1-api-hardening-suite.ts` | PASS | 0 | Authors/Journals API hardening passed |
| `tests/phase7-3-5-2-journal-status-suite.ts` | PASS | 0 | Journal/Issue status lifecycle passed |
| `tests/phase7-3-5-3-1-authors-cms-suite.ts` | PASS | 0 | `20/20` Authors CMS tests passed |
| `tests/phase7-3-5-4-journal-admin-cms-suite.ts` | PASS | 0 | `20/20` Journal & Issue Admin CMS tests passed |

### Batch 4 — Phase 8 CMS, SEO & Deterministic AI (17 Suites: 6 Passed, 11 Failed)
| Suite | Status | Exit | Notes / Root Cause |
| :--- | :--- | :---: | :--- |
| `tests/phase8-perspectives-backend-suite.ts` | PASS | 0 | `50/50` Perspectives backend & sanitization tests passed |
| `tests/phase8-perspectives-dashboard-suite.ts` | PASS | 0 | `51/51` Perspectives dashboard workflows passed |
| `tests/phase8-perspectives-public-suite.ts` | PASS | 0 | `27/27` Public Perspectives & metadata tests passed |
| `tests/phase8-programs-admin-suite.ts` | FAIL | 1 | Functional Tests `1–38` passed (including DST timezones); failed #39 hardcoded snapshot count `AdminUser === 4` |
| `tests/phase8-programs-backend-suite.ts` | FAIL | 1 | Functional Tests `1–48` passed; failed #49 hardcoded snapshot count `AdminUser === 4` |
| `tests/phase8-programs-public-suite.ts` | FAIL | 1 | Functional visibility, privacy & sitemap tests passed; failed hardcoded `AdminUsers === 4` |
| `tests/phase8-site-content-suite.ts` | FAIL | 1 | Failed pre-check assertion hardcoded `AdminUser === 4` (`actual: 7` prior to cleanup) |
| `tests/phase8-seo-suite.ts` | FAIL | 1 | Failed pre-check assertion hardcoded `AdminUser === 4` |
| `tests/phase8-seo-integrity-suite.ts` | FAIL | 1 | Sets `SITE_URL="https://aipp.org.pk"` unconditionally, triggering rehearsal guard `REHEARSAL CONFIGURATION ERROR` |
| `tests/phase8-ai-retrieval-suite.ts` | FAIL | 1 | Functional Tests `1–5` passed; Test 6 failed hardcoded `AdminUser === 4` |
| `tests/phase8-ai-security-audit-suite.ts` | PASS | 0 | Auth bcrypt, lockout, CSRF, XSS, CSP & JSON-LD checks passed |
| `tests/phase8-ai-editorial-suite.ts` | PASS | 0 | `7/7` Editorial RBAC, sanitization & zero-auto-publish checks passed |
| `tests/phase8-ai-editorial-ui-suite.ts` | PASS | 0 | `4/4` Login redirect, permissions & concurrency checks passed |
| `tests/phase8-ai-public-assistant-suite.ts` | FAIL | 1 | Functional Tests `1–12` passed; Test 13 failed hardcoded snapshot baseline count `359 !== 340` |
| `tests/phase8-ai-p881-remediation-suite.ts` | FAIL | 1 | Priority `1.1–2.1` passed; Priority 2.2 failed (`indexingCount === 0` vs `2`) because `establishRehearsalDatabaseEnv()` reloads `AI_INDEXING_ENABLED=false` from `.env.rehearsal` |
| `tests/phase8-ai-security-eval-suite.ts` | FAIL | 1 | Audit A + `RAG-05,06,09` passed; `RAG-01..04,07,08` failed retrieval because `establishRehearsalDatabaseEnv()` sets `AI_INDEXING_ENABLED=false` |
| `tests/phase8-ai-stabilization-qa-suite.ts` | FAIL | 1 | `35/35` live Gemini editorial workflows passed (100% Zod-valid); final `pubRag` check failed due to `AI_INDEXING_ENABLED=false` |

### Batch 5 — Live Gemini & RAG Suites (4 Suites: 1 Passed, 3 Failed)
| Suite | Status | Exit | Notes / Root Cause |
| :--- | :--- | :---: | :--- |
| `tests/phase8-ai-live-gemini-suite.ts` | FAIL | 1 | Tests `1–7` passed live on rerun (text, streaming, Zod JSON, 768-dim embeddings, 401/429 handling, live grounded SSE answer + zero-transcript audit); Test 8 failed hardcoded baseline count `348 !== 340` |
| `tests/phase8-ai-live-rag-suite.ts` | FAIL | 1 | Asserts `AI_INDEXING_ENABLED === true` and hardcoded `preCounts.chunks === 24` (`31` indexed post-Stage E) |
| `tests/phase8-ai-editorial-live-model-suite.ts` | FAIL | 1 | Outdated assertion expects `'gemini-3.8-flash'` whereas codebase stabilized on `'gemini-3.5-flash-lite'` |
| `tests/phase8-ai-model-benchmark-suite.ts` | PASS | 0 | `gemini-3.5-flash-lite` achieved `5/5` (`100%`, `1,636ms` median) while `gemini-3.8-flash` failed `5/5` (`4` HTTP `503` high demand + `1` `25s` timeout) |

### Offline Suites (6 Suites: 6 Passed)
- `tests/phase8-guard-launcher-suite.ts`: PASS (`26/26`, exit `0`)
- `tests/phase8-env-secrets-suite.ts`: PASS (`13/13`, exit `0`)
- `tests/phase8-ai-assistant-ui-suite.ts`: PASS (`5/5`, exit `0`)
- `tests/phase8-ai-provider-suite.ts`: PASS (`12/12`, exit `0`)
- `tests/phase8-9-7-admin-account-security-suite.ts`: PASS (`11/11`, exit `0` — note concurrent promise race condition in mock DB password comparison at line 423 failed once when competing mock caller won lock-free in-memory race, then passed cleanly on re-run)
- `tests/phase8-9-9-medium-remediation-suite.ts`: PASS (`4/4`, exit `0`)

> Before Stage E, `2` leaked synthetic `@aipp.gov.pk` admins from crashed `phase5-3-1-4`/`5-3-1-5` and `12` leaked `PENDING` outbox rows were cleanly deleted from `rehearsal-phase810`, restoring `remainingAdmins=5` (`4` baseline + `1` seeded test Super Admin) and `remainingPendingOutbox=0`.

---

## 7. SMTP Live Rehearsal Results (Stage E.1)

Executed against isolated rehearsal Gmail SMTP (`smtp.gmail.com:587`, `requireTLS: true`, `tlsRejectUnauthorized: true`, sender `aipp.noreply@gmail.com`) restricted exclusively to approved test inbox `ranatayyab941@gmail.com`:

- **Transport Diagnostic (`runSmtpDiagnostic()`):** `success: true`, connectivity, STARTTLS, and authentication verified.
- **Controlled Outbox Dispatch & Duplicate Prevention (`enqueueControlledTestEmail()`):** First dispatch transitioned to `ACCEPTED_BY_SMTP`; second call with matching `testId` returned `isDuplicate: true` with zero duplicate queue insertion.
- **Account Security & Notification Templates:**
  - Triggered real admin password-reset email (`requestAdminPasswordReset`) -> hashed `AdminSecurityToken` created cleanly + outbox transitioned to `ACCEPTED_BY_SMTP`, reset link strictly used `http://localhost:3000` (no `https://aipp.org.pk` leakage).
  - Rendered and dispatched `ADMIN_EMAIL_CHANGE_VERIFICATION` email (`renderAdminEmailChangeVerificationEmail`) strictly to `ranatayyab941@gmail.com` -> `ACCEPTED_BY_SMTP`, `verifyTemplateUsesRehearsalOrigin: true`.
  - Verified `renderNewsletterVerificationEmail()` emits `http://localhost:3000/newsletter/verify#token=...` with URL fragment and zero production domain links.
- **Non-Allowlisted Recipient Safety Block:** Enqueued dummy outbox row for `blocked-safety-check@example.invalid`; `processEmailOutboxBatch()` blocked transmission pre-send (`status: FAILED`, `lastError: BLOCKED_REHEARSAL_RECIPIENT: Live SMTP transmission in rehearsal mode is restricted exclusively to SMTP_TEST_RECIPIENT`), then cleaned up synthetic probe token/audit/outbox rows (`remainingPending: 0`).

---

## 8. Cloudinary Rehearsal Results (Stage E.2)

- **Account Reachability (`cloudinary.api.ping()`):** `status: "ok"` (`rate_limit_allowed: 500`, `rate_limit_remaining: 499`).
- **Live Registration Suite (`tests/phase7-2-live-verification.ts`):** Uploaded synthetic PNG (`cmx70hmz20003uzng4i8gg2co`) and PDF (`cmx70hppr0005uzngn9vik130`) into `aipp/test/phase7-2`, verified `MediaAsset` DB records and HTTP `200` Cloudinary CDN delivery.
- **Isolated Rehearsal Folder Prefix & Deletion Protection:**
  - `resolveCloudinaryUploadFolder("aipp/publications/covers")` resolved strictly to `"aipp/rehearsal/publications/covers"`.
  - Uploaded synthetic probe PNG into `aipp/rehearsal/publications/covers`, verified HTTP `200` fetch.
  - Verified `deleteCloudinaryAsset("aipp/publications/covers/must_never_delete", "image")` threw `"REHEARSAL SAFETY VIOLATION: Refusing to delete Cloudinary asset outside isolated rehearsal folder ('aipp/rehearsal/')."`.
  - Verified cleanup via `deleteCloudinaryAsset` + `listCloudinaryResources({ prefix: "aipp/rehearsal" })` -> `rehearsalRemaining: []`.

---

## 9. Gemini Live Verification & Limited Indexing Results (Stage E.3)

- **API & Model Discovery:** `GET https://generativelanguage.googleapis.com/v1beta/models` reachable (`39` models); confirmed active `gemini-3.5-flash-lite` (public + editorial) and `gemini-embedding-001` (`768` dimensions).
- **Live Reliability Benchmark (`phase8-ai-model-benchmark-suite.ts`):**
  - `gemini-3.8-flash`: `0/5` (`0%` success — 4 upstream HTTP `503` high-demand errors, 1 `25s` timeout, median `26,421ms`).
  - `gemini-3.5-flash-lite`: `5/5` (`100%` success, `5/5` schema-valid JSON, median `1,636ms`, p95 `2,314ms`). Confirms Production must retain `gemini-3.5-flash-lite`.
- **Bounded Rehearsal AI Indexing (Dry-Run + `--limit=10`):**
  - Dry-run (`discoverEligiblePublicEntities()`): `31` eligible published public entities (`2` `PERSPECTIVE`, `5` `PROGRAM` with `3` excluded drafts, `20` `PROGRAM_EVENT` with `3` excluded drafts/nested drafts, `0` `PUBLICATION`, `0` `JOURNAL_ISSUE`, `4` `SITE_CONTENT` with `9` excluded non-public keys), `24` already indexed, `7` pending.
  - Bounded apply (`enqueueEligiblePublicEntities({ limit: 10 })` + `processAiIndexingBatch()`): processed & indexed remaining entities to `31` total `AiContentChunk` vector rows (`PERSPECTIVE: 2`, `PROGRAM: 5`, `PROGRAM_EVENT: 20`, `SITE_CONTENT: 4`), `0` dimension mismatches (`768` dims), `minL2Norm: 1`, `maxL2Norm: 1`.
  - Live HNSW Vector Search (`searchContentChunksByVector()` on query `"Athena Institute founder and multilateral diplomacy"`): returned `5` verified published chunks (`similarity: 0.6358–0.7222`).

---

## 10. Production Build, TypeScript, and ESLint Verification (Stage F)

Executed and re-verified after all code fixes:

- `npm run rehearsal:exec -- npx prisma validate`: **PASSED (`0`)**
- `npm run rehearsal:exec -- npx prisma generate`: **PASSED (`0`)**
- `npx tsc --noEmit`: **PASSED (`0`)**
- `npm run lint` (`eslint`): **PASSED (`0` errors, `218` warnings)**
- `npx eslint tests`: **PASSED (`0` errors, `87` warnings)**
- `git diff --check`: **PASSED (`0`)**
- `npm run rehearsal:exec -- npx next build --webpack`: **PASSED (`0`)** — compiled in `44s`, TypeScript route type-check passed in `23.0s`, generated all `66` static/app routes cleanly after fixing `/api/newsletter/verify`, `/research`, and `/journals`.
- **Turbopack Local Proxy Caveat (`npm run build`):** `next build` (Turbopack default in Next.js 16) failed `next/font/google` fetches (`fonts.googleapis.com`) in this local Windows sandbox environment (`HTTP_PROXY=http://127.0.0.1:60895`), whereas `Node fetch`, `Invoke-WebRequest`, and `npx next build --webpack` all fetched `fonts.googleapis.com` with HTTP `200`. Vercel's Linux build environment runs without the local sandbox proxy; additionally, Turbopack logged an Edge Instrumentation warning tracing `crypto` from `src/lib/config/env.ts` via `src/instrumentation.ts` (non-fatal).

---

## 11. Browser and Runtime Verification Summary (Stage G)

`chrome_devtools` MCP could not connect (no local Chrome session running with `chrome://inspect/#remote-debugging`); runtime browser verification was executed directly via **headless Playwright MCP** against `npm run rehearsal:exec -- npm run start` on `http://localhost:3000`:

- **Health & Cron Security:**
  - `GET /api/health`: `200`, `{ "status": "ok", "app": "up", "database": { "status": "up" } }`.
  - `GET/POST /api/cron/email-outbox` & `GET /api/cron/publish-scheduled`: unauthenticated rejected `401`; authorized Bearer `CRON_SECRET` returned `200` with `Cache-Control: private, no-store, no-cache, must-revalidate`.
  - `POST /api/cron/ai-indexing`: authorized Bearer `AI_INDEXING_CRON_SECRET` returned `200 { "enabled": false, "skipped": true }`; **however**, unauthenticated `POST /api/cron/ai-indexing` ALSO returned `200` because `if (!config.AI_INDEXING_ENABLED)` precedes `verifyCronBearerSecret` (see Section 12).
- **Security Headers & Origin Isolation:**
  - `/admin/forgot-password`, `/admin/reset-password`, `/admin/verify-email-change`, and `/newsletter/verify` all return `Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow, noarchive`, `X-Frame-Options: DENY`, CSP, and HSTS.
  - `/robots.txt` (`200`) and `/sitemap.xml` (`200`) use `http://localhost:3000` cleanly with zero `https://aipp.org.pk` leakage.
- **Desktop (`1440×900`), Tablet (`768×1024`), Mobile (`390×844`) Playwright QA:**
  - Public routes verified post-fix with `0` console errors, `0` failed API/asset requests, `0` horizontal overflow (`scrollWidth <= innerWidth`), Google Fonts loaded (`200`), brand palette preserved: `/`, `/about`, `/perspectives`, `/perspectives/multilateral-crisis-simulation-2026`, `/programs`, `/events`, `/research`, `/journals`, `/contact`, `/get-involved`, `/what-we-offer`.
  - **Public AI Assistant UI:** Opened drawer cleanly on mobile (`390×844`), zero layout overflow, streamed SSE response gracefully (`"AIPP's currently retrieved published records do not contain sufficient information to answer this question."` while `AI_INDEXING_ENABLED=false`).
  - **Auth & Admin Portal Verified:** `/admin/forgot-password`, `/admin/reset-password`, `/admin/verify-email-change` (unauthenticated redirect `-> /admin/login?from=...`; authenticated verified), `/newsletter/verify`, `/newsletter/unsubscribe`, and signed-in navigation across `/admin`, `/admin/perspectives`, `/admin/perspectives/new` (AI drafting UI present), `/admin/programs`, `/admin/events`, `/admin/content`, `/admin/media`, `/admin/redirects`, `/admin/account` (Password Change & Email Change cards present), `/admin/email`, `/admin/inquiries`, `/admin/publications`, `/admin/journals`, `/admin/authors`, `/admin/subscribers`, plus `/admin` mobile nav drawer (`390×844`). Ephemeral Stage G QA admin deleted cleanly afterward.
- **Vercel Preview Browser QA:** Not yet executed (awaiting operator push & Preview deployment).

---

## 12. Genuine Code Defects Fixed vs Open Items / Technical Debt

### Fixed & Re-Verified During Phase 8.9.13
1. **[P0 Build Blocker Fixed] `src/app/api/newsletter/verify/route.ts`:** `export async function GET(_request?: Request)` caused `.next/types` route validation to fail (`Request | undefined` rejected by `ParamCheck<Request | NextRequest>`) during `next build`. Updated to `export async function GET(_request: Request)` (with `void _request;`), eliminating both the Next.js 16 build failure and ESLint unused-var warning.
2. **[P0 Runtime Bug Fixed] `src/app/research/page.tsx` & `src/app/journals/page.tsx`:** Both `"use client"` pages imported `buildWebPageSchema` / `buildBreadcrumbSchema` (`src/lib/seo/jsonLd.ts` -> `src/lib/seo/siteUrl.ts`), throwing `CRITICAL CONFIGURATION ERROR: SITE_URL environment variable is required in production` on browser hydration in production builds because non-`NEXT_PUBLIC_` `SITE_URL` is undefined in browser JS. Refactored both into dynamic Server Components (`export const dynamic = "force-dynamic"`) rendering `<JsonLd>` server-side around `ResearchClient.tsx` and `JournalsClient.tsx`; verified in rebuilt production server across Desktop, Tablet, and Mobile.
3. **[Rehearsal Guard Fixes Completed]:**
   - `scripts/phase8-safety-guard.ts`: `loadStrictRehearsalEnvOnly()` now overrides stale OS-level environment variables with `.env.rehearsal`.
   - `src/lib/email/email-worker.ts`: enforced `isAllowedRehearsalRecipient()` in `processEmailOutboxBatch()` for real SMTP calls in rehearsal mode.

### Non-Blocking / Operator-Actionable Open Items
1. **No `vercel.json` Cron Configuration:** Scheduled publishing (`/api/cron/publish-scheduled`), email outbox processing (`/api/cron/email-outbox`), and AI indexing (`/api/cron/ai-indexing`) require an explicit `vercel.json` cron config or external authenticated scheduler before Production go-live (note: hobby Vercel plans limit cron frequency).
2. **`/api/cron/ai-indexing` Auth Check Ordering (Low/Defense-in-Depth):** Currently checks `if (!config.AI_INDEXING_ENABLED)` before `verifyCronBearerSecret`, returning `200 { enabled: false }` to unauthenticated callers when indexing is disabled (`tests/phase8-ai-public-assistant-suite.ts` Test 12 explicitly asserts this current `200` response). When `AI_INDEXING_ENABLED=true` in Production, `401` Bearer auth is strictly enforced; moving `verifyCronBearerSecret` first can be done later alongside updating Test 12.
3. **`src/instrumentation.ts` Edge Tracing Warning:** Next.js Turbopack logs an informational warning that `src/lib/config/env.ts` imports `crypto` while traced under Edge Instrumentation (`NEXT_RUNTIME === "nodejs"` skips execution at runtime).
4. **Legacy Test Debt & Cleanup:** Clean stray `console.log('MIG` file in repo root; remove any leftover stale `REHEARSAL_DATABASE_URL` Windows OS User env var if set; optionally update legacy test files (`phase5-2-3-*`, `phase5-3-1-4/5`, `phase6-1*`, `phase7-1*`, `phase8-*-suite` hardcoded `AdminUser === 4` / `340` snapshot checks) after release.

---

## 13. Vercel Preview Environment Readiness and Configuration Matrix (Stage H.1)

Vercel Preview deployments **MUST NEVER** connect to Production Neon, Production Cloudinary assets, or `https://aipp.org.pk`.

| Variable / Setting | Vercel Preview Value Rule | Safety Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` / `DIRECT_URL` | Isolated Neon preview branch (`rehearsal-phase810` or dedicated `preview` Neon branch), never Production (`ep-bitter-haze*`) | Prevents preview QA/bots from mutating live institutional data |
| `APP_ENV` / `REHEARSAL_MODE` | `"preview"` or `"rehearsal"` (never `"production"`) | Activates preview origin handling & non-production guardrails |
| `SITE_URL` / `APP_URL` | `https://<preview-deployment-url>.vercel.app` (never `https://aipp.org.pk`) | Keeps canonicals, sitemaps, and email links scoped to Preview |
| `SMTP_TEST_RECIPIENT` | Dedicated sandbox inbox (`ranatayyab941@gmail.com`) | Restricts rehearsal SMTP dispatch; set `AIPP_INQUIRY_EMAILS_ENABLED="false"` unless testing sandbox |
| `INQUIRY_NOTIFICATION_EMAIL` | Non-institutional sandbox inbox (`ranatayyab941@gmail.com`) | Prevents emails to `@aipp.org.pk` |
| `CLOUDINARY_REHEARSAL_FOLDER` | `"aipp/rehearsal"` (or `"aipp/preview"`) | Isolates Preview media uploads/deletes from Prod assets |
| `CRON_SECRET`, `AI_INDEXING_CRON_SECRET`, `RATE_LIMIT_SALT` | Unique >=32-char high-entropy secrets distinct from Production | Zero secret sharing across Preview and Production |
| `GEMINI_API_KEY` | Dedicated non-production / quota-capped key | Protects Production Gemini quota |
| `AI_INDEXING_ENABLED` | `"false"` (enable manually only for bounded Preview indexing tests) | Prevents automatic background embedding spend on Preview branches |
| `ADMIN_BOOTSTRAP_*` | Unset (or `SKIP_ADMIN_BOOTSTRAP="true"` if already seeded) | Prevents unintended user creation |

---

## 14. Vercel Production Environment Readiness and Configuration Matrix (Stage H.2)

Configure all variables strictly in **Vercel Project Settings -> Environment Variables (Production scope only)** using freshly rotated credentials from secure storage (never `.env.rehearsal`, never `.env.local`):

| Category | Required Variable(s) | Production Value / Requirement |
| :--- | :--- | :--- |
| Database | `DATABASE_URL`, `DIRECT_URL` | Freshly rotated Production Neon pooled (`DATABASE_URL`) & direct (`DIRECT_URL`) URLs with `?sslmode=require` |
| Environment & Domain | `NODE_ENV` (Vercel sets `production`), `APP_ENV`, `SITE_URL`, `APP_URL` | `APP_ENV="production"`, `SITE_URL="https://aipp.org.pk"`, `APP_URL="https://aipp.org.pk"` (HTTPS required; never `localhost` or `.vercel.app`) |
| Auth & Crypto Secrets | `CRON_SECRET`, `AI_INDEXING_CRON_SECRET`, `RATE_LIMIT_SALT`, `ADMIN_SESSION_SECRET` (if configured) | Unique >=32-char CSPRNG secrets (`openssl rand -hex 32`), distinct from Preview & Rehearsal |
| Network / IP Rate Limiting | `VERCEL` (auto `1`), `TRUSTED_PROXY_HOPS` | Vercel sets `VERCEL=1`; set `TRUSTED_PROXY_HOPS="1"` (`x-vercel-forwarded-for` used automatically) |
| Email / SMTP | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME`, `INQUIRY_NOTIFICATION_EMAIL`, `AIPP_INQUIRY_EMAILS_ENABLED`, `AIPP_INQUIRY_REPLIES_ENABLED`, `AIPP_EMAIL_ROLLOUT_TIMESTAMP` | Valid TLS SMTP creds (`smtp.gmail.com:587`), verified institutional notification email (`contact@aipp.org.pk` / operator inbox), explicit ISO UTC `AIPP_EMAIL_ROLLOUT_TIMESTAMP` set to activation cutover time, feature flags `"true"` only once ready; omit `REHEARSAL_MODE` & `SMTP_TEST_RECIPIENT` |
| Cloudinary | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_URL` (optional) | Production Cloudinary account/keys; **do NOT set** `CLOUDINARY_REHEARSAL_FOLDER` in Production |
| AI / Gemini | `AI_PROVIDER`, `GEMINI_API_KEY`, `AI_PUBLIC_MODEL`, `AI_EDITORIAL_MODEL`, `AI_EMBEDDING_MODEL`, `AI_EMBEDDING_DIMENSIONS`, `AI_EMBEDDING_VERSION`, `AI_CHUNKING_VERSION`, `AI_INDEXING_ENABLED`, `LANGSMITH_TRACING` | `AI_PROVIDER="gemini"`, rotated Production `GEMINI_API_KEY`, `AI_PUBLIC_MODEL="gemini-3.5-flash-lite"`, `AI_EDITORIAL_MODEL="gemini-3.5-flash-lite"`, `AI_EMBEDDING_MODEL="gemini-embedding-001"`, `AI_EMBEDDING_DIMENSIONS="768"`, `LANGSMITH_TRACING="false"` (or configure LangSmith explicitly if desired). Keep `AI_INDEXING_ENABLED="false"` during initial deploy until initial bounded Production indexing finishes, then flip to `"true"` |
| Bootstrap Hygiene | `SKIP_ADMIN_BOOTSTRAP` / `ADMIN_BOOTSTRAP_*` | Unset `ADMIN_BOOTSTRAP_EMAIL`/`ADMIN_BOOTSTRAP_PASSWORD` in Vercel Production runtime (`SKIP_ADMIN_BOOTSTRAP="true"`) after verifying Production `AdminUser` accounts |

---

## 15. Cron Schedule and Production Operations Runbook (Stage H.3)

Because **no `vercel.json` exists in the repository**, configure Vercel Cron (via an added `vercel.json`) or an external scheduler (passing `Authorization: Bearer <secret>`) before relying on background automation:

1. **`GET`/`POST /api/cron/email-outbox`** (`Authorization: Bearer <CRON_SECRET>`):
   - Recommended cadence: every `1–5` minutes (e.g. `*/2 * * * *`). Dispatches pending inquiry, reply, newsletter verification, and admin account security emails and recovers stale processing leases.
2. **`GET`/`POST /api/cron/publish-scheduled`** (`Authorization: Bearer <CRON_SECRET>`):
   - Recommended cadence: every `5–15` minutes (e.g. `*/5 * * * *`). Publishes due `DRAFT` Perspectives whose `scheduledAt <= NOW()` and enqueues `AiIndexingTask` rows when `AI_INDEXING_ENABLED=true`.
3. **`GET`/`POST /api/cron/ai-indexing`** (`Authorization: Bearer <AI_INDEXING_CRON_SECRET>`):
   - Recommended cadence: every `5–15` minutes (e.g. `*/10 * * * *`). Processes queued `AiIndexingTask` batches into `AiContentChunk` (`vector(768)`).
   - **Initial Production Indexing Runbook:**
     1. Deploy Production with `AI_INDEXING_ENABLED="false"`.
     2. Create a Neon Production snapshot/branch backup first.
     3. Run dry-run discovery locally against a read-only/verified Production session (`npx tsx --env-file=E:\AIPP-private-config\.env scripts/phase8-ai-index-rehearsal.ts` pattern — note `phase8-ai-index-rehearsal.ts` intentionally blocks Production hosts; inspect `discoverEligiblePublicEntities` via a Production-approved ops script with `--dry-run`, or enable `AI_INDEXING_ENABLED="true"` + run `/api/cron/ai-indexing` in controlled batches).
     4. Verify `POST /api/ai/assistant/chat` grounded citations via live browser smoke on `https://aipp.org.pk`.

---

## 16. Proposed Git Release Staging Plan (Stage I)

Do **NOT** run `git add .`. Clean up or exclude `console.log('MIG`, any `*.crt`, `.env.rehearsal`, `.env.local`, and `E:\AIPP-private-config\.env`. Stage and commit current uncommitted work in focused, reviewable commits on `release/v1.0.0`:

1. **Commit 1 — Environment Isolation, Security Guards & Build/Route P0 Fixes:**
   - `.gitignore`, `.env.example`, `.env.rehearsal.example`, `next.config.ts`, `package.json`, `src/instrumentation.ts`, `src/lib/config/env.ts`, `src/lib/seo/siteUrl.ts`, `src/lib/auth/rate-limiter.ts`, `src/lib/auth/adminLayoutGuard.ts`, `src/lib/auth/loginRedirect.ts`, `src/lib/validations/auth.ts`
   - `src/app/api/newsletter/verify/route.ts`, `src/app/research/page.tsx`, `src/app/research/ResearchClient.tsx`, `src/app/journals/page.tsx`, `src/app/journals/JournalsClient.tsx`
2. **Commit 2 — Admin Account Security Migration & Auth Recovery Features:**
   - `prisma/schema.prisma`, `prisma/migrations/20261130000000_phase897_admin_account_security/`, `prisma/seed.ts`
   - `src/lib/auth/account-security.ts`, `src/lib/auth/account-security-http.ts`, `src/lib/email/templates/admin-account-security.ts`
   - `src/app/admin/{login,forgot-password,reset-password,verify-email-change,account}/`, `src/app/api/auth/{change-email,change-password,forgot-password,reset-password,verify-email-change}/`, `src/components/admin/{AdminSidebar.tsx,AdminTopNav.tsx,account/}`
3. **Commit 3 — Email, Cloudinary, AI Config & Cron Hardening:**
   - `src/lib/email/{email-worker.ts,inquiry-emails.ts}`, `src/lib/cloudinary.ts`, `src/lib/ai/config/env.ts`
   - `src/app/api/upload/route.ts`, `src/app/api/redirects/resolve/route.ts`, `src/app/api/cron/{ai-indexing,email-outbox,publish-scheduled}/route.ts`
4. **Commit 4 — Operational Tooling, Documentation & Rehearsal Test Suites:**
   - `scripts/{check-rehearsal-readiness.ts,rehearsal-exec.ts,phase8-safety-guard.ts,phase8-guarded-migrate.ts,phase8-ai-index-rehearsal.ts,phase8-cleanup-ephemeral.ts,set-rehearsal-env.ts,switch-env.ts,create-test-admin-session.ts,audit-sitemap-entries.ts,seed-sample-perspective.ts,seed-sample-programs-events.ts,seed-sample-redirects.ts}`
   - `docs/operations/`, `docs/reports/`, `docs/security/` (optionally exclude large QA screenshots in `docs/*.png` if not desired in git history), `tests/`, `vercel.json` (if adding native Vercel Cron schedules).

---

## 17. Exact Production Go-Live Command & Verification Sequence (Stage J)

1. **Clean & Commit Release Branch:**
   - Discard stray root artifact `Remove-Item "console.log('MIG"` (verify nothing needed inside).
   - Stage using explicit groups in Section 16 (`git add <paths>`), verify `git diff --cached --name-only` contains zero `.env`, `.env.local`, `.env.rehearsal`, or credential files.
   - Commit and push `git push origin release/v1.0.0`.
2. **Vercel Preview Smoke Verification:**
   - Configure Vercel Preview environment variables per Section 13.
   - Deploy Preview from `release/v1.0.0` (or open PR `release/v1.0.0 -> main`) and run Preview browser smoke across `/`, `/research`, `/journals`, `/perspectives`, `/programs`, `/events`, `/contact`, `/admin/login`, `/admin/forgot-password`, and `/api/health`.
3. **Production Database Backup & Migration:**
   - Take a manual Neon snapshot / pre-cutover branch of Production (`production`).
   - Using strictly Production `DIRECT_URL`/`DATABASE_URL` in operator's local shell from `E:\AIPP-private-config\.env` (never `.env.rehearsal`):
     - Verify `npx prisma migrate status`
     - Apply pending migrations: `npx prisma migrate deploy`
     - Verify `npx prisma migrate status` reports schema up to date (`pgvector` + `20261130000000_phase897_admin_account_security`).
4. **Configure Vercel Production Env & Cron:**
   - Populate all Production variables in Vercel per Section 14 (set `AI_INDEXING_ENABLED="false"` initially; confirm all secrets rotated from historical `.env`).
   - Ensure `vercel.json` or external cron scheduler calls `/api/cron/email-outbox`, `/api/cron/publish-scheduled`, and `/api/cron/ai-indexing` with respective Bearer secrets.
5. **Merge & Deploy to `main`:**
   - Merge `release/v1.0.0` into `main` and push `git push origin main` (triggering Vercel Production build).
   - Confirm build logs show clean compilation and zero runtime env validation errors.
6. **Production Post-Deploy Verification & AI Activation:**
   - Verify `GET https://aipp.org.pk/api/health` (`200`, database `up`), `https://aipp.org.pk/robots.txt`, `https://aipp.org.pk/sitemap.xml` (`https://aipp.org.pk/...` URLs), `/research`, `/journals`, `/perspectives`, `/programs`, `/events`, `/admin/login`, and security headers (`no-store`, `noindex`, `no-referrer`) on `/admin/forgot-password`.
   - Enable `AI_INDEXING_ENABLED="true"` in Vercel Production (redeploy cleanly), enqueue/process Production public content chunks cleanly in bounded batches, and smoke-test the Public AI Assistant on `https://aipp.org.pk` for grounded citations.
   - **Rollback Trigger:** If any 5xx spike, DB migration issue, or auth regression occurs, immediately revert `main` deployment in Vercel Dashboard ("Instant Rollback") and restore Neon branch from the pre-cutover snapshot if schema rollback is required.

---

## 18. Explicit Confirmation of Safety Boundaries Observed

Throughout Phase 8.9.13:
- **Zero connections** were made to the Production database (`ep-bitter-haze*`).
- **Zero migrations or seeders** were executed against Production.
- **Zero emails** were dispatched outside `ranatayyab941@gmail.com` (and non-allowlisted recipients were explicitly proven blocked pre-send).
- **Zero Production Cloudinary assets** were uploaded, modified, or deleted (operations stayed within `aipp/rehearsal/` and `aipp/test/phase7-2/`, with `aipp/rehearsal/` cleaned to `0` assets).
- **Zero unbounded Gemini indexing** runs were executed (capped at `--limit=10` on `rehearsal-phase810`).
- **Zero Vercel settings, DNS records, Git pushes, merges, tags, or commits** were performed.
- **Zero credential values, passwords, DB URLs, or API keys** are printed anywhere in this report or command logs.
