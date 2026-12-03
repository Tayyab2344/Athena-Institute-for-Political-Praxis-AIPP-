# AIPP Phase 8.9.12 — Comprehensive Rehearsal Environment Isolation, Configuration Hardening & Operational Readiness Remediation Report

**Date:** 2026-12-01  
**Repository:** Athena Institute for Political Praxis (`aipp`)  
**Branch:** `release/v1.0.0`  
**HEAD:** `c9bdebef307fda3f98f03a1c71a0df03f882e90c`  
**Scope:** Strictly local code/configuration hardening and offline verification (zero DB connections, zero migrations, zero seeders, zero external API calls, zero secret values disclosed)

---

## A. Executive Summary

### Final Verdict: `TECHNICAL HARDENING COMPLETE — OPERATOR CONFIGURATION REQUIRED`

Phase 8.9.12 audited all environment consumers, scripts, external service wrappers (`Prisma`, `SMTP`, `Cloudinary`, `Gemini/AI`, `SITE_URL`/`APP_URL`, `Cron`), `.gitignore` rules, and all `67` test suites across `tests/` (`61` DB-backed + `6` offline). Targeted local technical hardening fixes were applied and verified offline with zero TypeScript errors, zero ESLint errors, zero new ESLint warnings, and **71/71** assertions passing across all **6** offline suites.

**What changed technically:**
- Added explicit `isRehearsalEnvironment()` awareness (`APP_ENV=rehearsal` / `REHEARSAL_MODE=true`) and blocked silent production fallbacks to `https://aipp.org.pk` and institutional `@aipp.org.pk` / `@aipp-praxis.org` addresses across `SITE_URL`, `APP_URL`, SMTP inquiry notifications, server env validation, and `prisma/seed.ts`.
- Isolated Cloudinary uploads and destructive deletions/listings under `CLOUDINARY_REHEARSAL_FOLDER` during rehearsal mode.
- Expanded `.env.local` isolation in `scripts/phase8-safety-guard.ts` (`REHEARSAL_ISOLATED_ENV_KEYS`), added `establishStrictRehearsalEnv()` requiring `.env.rehearsal` and Neon branch metadata, stripped `DIRECT_URL`, added reusable launcher `scripts/rehearsal-exec.ts` (`npm run rehearsal:exec`), and fixed hoisted Prisma imports in helper scripts and 2 tests.
- Remediated Phase 8.9.10 findings (`L1` secret redaction & `force-dynamic` on `/api/cron/publish-scheduled`, `L2` explicit launcher & guarded seed/script docs, disabled unsafe legacy `switch-env.ts` & non-destructive deprecation notice in `set-rehearsal-env.ts`).
- Built offline readiness verification command `npm run rehearsal:check` (`scripts/check-rehearsal-readiness.ts`), `.env.rehearsal.example`, `docs/operations/REHEARSAL_ENVIRONMENT_SETUP.md`, and `docs/operations/REHEARSAL_OPERATOR_CHECKLIST.md`.

**What remains blocked (operator-owned):** Creating `.env.rehearsal` with real isolated sandbox credentials, removing/quarantining production `.env` (`ep-bitter-haze-beiikbcd`), changing `.env.local` `SITE_URL` away from `https://aipp.org.pk`, confirming historical credential rotations, and externally confirming SMTP sandbox, Cloudinary folder, Gemini quota, and Cron scheduling strategy.

---

## B. Initial Repository State

- **Branch:** `release/v1.0.0`
- **HEAD:** `c9bdebef307fda3f98f03a1c71a0df03f882e90c`
- **Pre-Phase-8.9.12 Working Tree:** `128` entries (`17` modified tracked files, `111` untracked entries including Phase 8.9.5–8.9.11 reports, `67` test suites, and `18` excluded/audit files)
- **Tracked `.env*` Files:** `.env.example` only
- All pre-existing uncommitted work, `67` test files, `18` excluded files, and prior reports were preserved intact.

---

## C. Environment Architecture & Actual Loading Precedence

| Runtime / Tool | Files Auto-Loaded & Precedence | Does It Auto-Load `.env.rehearsal`? | Production Fallback Hazard Without Guard | Phase 8.9.12 Mitigation |
|---|---|---|---|---|
| **Next.js 16 (`dev` / `build` / `start`)** | `.env.$(NODE_ENV).local` -> `.env.local` (except `NODE_ENV=test`) -> `.env.$(NODE_ENV)` -> `.env` | **No** | Falls back to `.env` for any variable absent from `.env.local` | Launch via `npm run rehearsal:exec -- npm run build/start` (injects `.env.rehearsal` into child process env with `APP_ENV=rehearsal`); `rehearsal:check` flags `.env` prod host & `.env.local` `SITE_URL` conflicts |
| **Prisma CLI (`migrate`, `validate`, `generate`)** | Reads `.env` automatically at repo root unless `DATABASE_URL` is pre-set or passed by wrapper env | **No** | Reads `.env` `DATABASE_URL` directly | Always invoke via `scripts/phase8-guarded-migrate.ts` or `npm run rehearsal:exec`; wrapper deletes `DIRECT_URL` and binds `DATABASE_URL = REHEARSAL_DATABASE_URL` |
| **Node.js / `tsx` Scripts** | Loads nothing automatically unless `--env-file=<file>` or explicit script loader runs | **No** | Uses ambient OS `DATABASE_URL` if unguarded | Strict helpers call `establishStrictRehearsalEnv()` / `establishRehearsalDatabaseEnv()` before dynamic Prisma import |
| **DB Suites (`establishRehearsalDatabaseEnv`)** | Loads `.env.rehearsal` first, then safe non-isolated keys from `.env.local` (`REHEARSAL_ISOLATED_ENV_KEYS` excluded) | **Yes** | Previously could inherit `.env.local` `SITE_URL`, `SMTP_*`, `CRON_SECRET`, etc. | Expanded `REHEARSAL_ISOLATED_ENV_KEYS` in `phase8-safety-guard.ts` to block URL, SMTP, Cloudinary, Cron, Salt, and Bootstrap keys from `.env.local` |
| **DB Suites (`getVerifiedRehearsalDatabaseUrl`)** | Reads `process.env.REHEARSAL_DATABASE_URL` strictly without loading `.env` or `.env.local` | Requires `--env-file=.env.rehearsal` or `npm run rehearsal:exec` | Refuses `DATABASE_URL` / `DIRECT_URL` fallback (fail-closed) | Invoke cleanly via `npm run rehearsal:exec -- npx tsx <suite>` or `npx tsx --env-file=.env.rehearsal <suite>` |

---

## D. Complete Environment Variable Inventory (No Secret Values Included)

| Variable | Consumers | Scope | Secret? | Fallback Behavior | Validated? | Classification | Integration |
|---|---|---|---|---|---|---|---|
| `APP_ENV` / `AIPP_ENV` | `src/lib/seo/siteUrl.ts`, `scripts/rehearsal-exec.ts` | Server | No | None (`rehearsal` triggers isolation) | Yes | Rehearsal-only | Core / URL |
| `REHEARSAL_MODE` | `src/lib/seo/siteUrl.ts`, `scripts/rehearsal-exec.ts` | Server | No | None (`true` triggers isolation) | Yes | Rehearsal-only | Core / URL |
| `REHEARSAL_DATABASE_URL` | `scripts/phase8-safety-guard.ts`, `prisma/seed.ts`, tests | Server | **Yes** | **None (fail-closed)** | Yes | Rehearsal-only | Prisma / Neon |
| `REHEARSAL_BRANCH_NAME`, `REHEARSAL_PARENT_BRANCH_NAME`, `REHEARSAL_BRANCH_ID`, `REHEARSAL_PROJECT_ID` | `scripts/phase8-safety-guard.ts`, `scripts/check-rehearsal-readiness.ts` | Server | No | Parent asserts `production`/`main`; strict mode requires all | Yes | Rehearsal-only | Neon |
| `DATABASE_URL` | `prisma/schema.prisma`, `src/lib/config/env.ts`, `prisma/seed.ts`, `scripts/phase8-safety-guard.ts` | Server | **Yes** | Overridden by rehearsal URL in rehearsal | Yes | Required (Env-specific) | Prisma |
| `DIRECT_URL` | `src/lib/config/env.ts`, stripped in rehearsal scripts | Server | **Yes** | Stripped cleanly in rehearsal | Yes | Optional | Prisma CLI |
| `SITE_URL` | `src/lib/seo/siteUrl.ts`, `src/lib/config/env.ts`, `src/lib/auth/account-security.ts`, `src/lib/email/inquiry-emails.ts`, `scripts/audit-sitemap-entries.ts` | Server | No | Dev `localhost:3000`; Prod required HTTPS non-local; Rehearsal required non-`aipp.org.pk` | Yes | Required (Env-specific) | Next.js / Auth / SMTP |
| `APP_URL` | `src/lib/auth/csrf.ts`, `src/lib/config/env.ts`, `src/lib/email/inquiry-emails.ts` | Server | No | Falls back to `SITE_URL` where allowed; Rehearsal blocks `aipp.org.pk` | Yes | Required in Prod/Reh | CSRF / SMTP |
| `NEXT_PUBLIC_APP_URL` | `src/lib/auth/csrf.ts`, `src/lib/email/inquiry-emails.ts` | Client+Server | No | Non-secret origin fallback only | Yes | Optional | CSRF / Links |
| `ALLOWED_ORIGINS` | `src/lib/auth/csrf.ts`, `src/lib/config/env.ts` | Server | No | Derived trusted origin matching; Rehearsal rejects `aipp.org.pk` | Yes | Optional (Strict Prod/Reh) | CSRF |
| `RATE_LIMIT_SALT` | `src/lib/auth/rate-limiter.ts`, `src/lib/config/env.ts` | Server | **Yes** | Ephemeral dev CSPRNG in dev; `>=32` strong secret required in Prod & Rehearsal | Yes | Required in Prod/Reh | Auth / Rate Limit |
| `CRON_SECRET` | `src/lib/config/env.ts`, cron routes, `src/app/api/redirects/resolve/route.ts` | Server | **Yes** | **None (fail-closed)** | Yes (`>=32`) | Required in Prod/Reh | Cron / Redirects |
| `AI_INDEXING_CRON_SECRET` | `src/lib/config/env.ts`, `src/app/api/cron/ai-indexing/route.ts` | Server | **Yes** | **None (fail-closed when enabled)** | Yes (`>=32`) | Required if Indexing On | Cron / AI |
| `REDIRECT_RESOLVE_SECRET` | `src/app/api/redirects/resolve/route.ts`, `src/lib/config/env.ts` | Server | **Yes** | Falls back to `CRON_SECRET` | Yes (`>=32`) | Optional | Redirects |
| `ADMIN_BOOTSTRAP_NAME`, `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD` | `prisma/seed.ts` | Bootstrap | Pass=**Yes** | **None (fail-closed; no defaults)** | Yes | Bootstrap-only | Prisma Seed |
| `ALLOW_PRODUCTION_ADMIN_BOOTSTRAP` | `prisma/seed.ts` | Bootstrap | No | Default false (blocks prod seed) | Yes | Safety Override | Prisma Seed |
| `SMTP_HOST` / `EMAIL_SERVER_HOST`, `SMTP_PORT` / `EMAIL_SERVER_PORT`, `SMTP_SECURE` | `src/lib/email/smtp-config.ts`, `src/lib/config/env.ts` | Server | No | Port 587 STARTTLS / 465 TLS; no prod host default | Yes | Required for SMTP | SMTP |
| `SMTP_USER` / `EMAIL_SERVER_USER`, `SMTP_PASSWORD` / `SMTP_PASS` / `EMAIL_SERVER_PASSWORD` | `src/lib/email/smtp-config.ts`, `src/lib/config/env.ts` | Server | **Yes** | **None (fail-closed)** | Yes | Required for SMTP | SMTP |
| `SMTP_FROM`, `SMTP_FROM_NAME`, `SMTP_FROM_EMAIL` / `EMAIL_FROM` | `src/lib/email/smtp-config.ts` | Server | No | Name defaults; `fromEmail` required | Yes | Required for SMTP | SMTP |
| `SMTP_TEST_RECIPIENT` | `src/app/admin/email/page.tsx`, `src/lib/email/smtp-diagnostic.ts`, `src/lib/config/env.ts` | Server | **PII** | Required in Rehearsal; rejects `@aipp.org.pk` / `@aipp-praxis.org` | Yes | Required in Rehearsal | SMTP Diagnostic |
| `INQUIRY_NOTIFICATION_EMAIL` | `src/lib/email/inquiry-emails.ts`, `src/lib/config/env.ts` | Server | **PII** | Null if missing/invalid or institutional in rehearsal | Yes | Env-specific | SMTP Inquiries |
| `ALLOW_INSTITUTIONAL_REHEARSAL_EMAIL` | `src/lib/email/inquiry-emails.ts`, `src/lib/config/env.ts`, `prisma/seed.ts` | Server | No | Default false | Yes | Rehearsal Safety Flag | SMTP / Seed |
| `SMTP_*` tuning (`TIMEOUT_MS`, `RATE_LIMIT`, `RATE_DELTA_MS`, `MAX_CONNECTIONS`, `MAX_MESSAGES`, `ALLOW_INSECURE`, `IGNORE_TLS_ERRORS`) | `src/lib/email/smtp-config.ts` | Server | No | Clamped numeric defaults; insecure/ignoreTLS blocked in Prod | Yes | Optional | SMTP |
| `AIPP_INQUIRY_EMAILS_ENABLED`, `AIPP_INQUIRY_REPLIES_ENABLED`, `AIPP_EMAIL_ROLLOUT_TIMESTAMP` | `inquiry-emails.ts`, `inquiry-replies.ts`, `reconciliation-service.ts` | Server | No | Defaults false / null | Yes | Optional / Feature Flag | Email Outbox |
| `AIPP_NEWSLETTER_RATE_LIMIT_POINTS`, `AIPP_NEWSLETTER_RATE_LIMIT_WINDOW_SECONDS` | `src/app/api/newsletter/subscribe/route.ts` | Server | No | Defaults `5` pts / `600` sec | Clamped | Optional | Newsletter |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_URL` | `src/lib/cloudinary.ts`, `src/lib/config/env.ts` | Server | Key/Sec=**Yes** | **None (fail-closed)** | Yes | Required for Media | Cloudinary |
| `CLOUDINARY_REHEARSAL_FOLDER` / `CLOUDINARY_UPLOAD_FOLDER` | `src/lib/cloudinary.ts`, `src/lib/config/env.ts` | Server | No | **None in rehearsal (fail-closed; rejects bare/prod folders)** | Yes | Rehearsal-only | Cloudinary |
| `MAX_PROXY_UPLOAD_BYTES` | `src/app/api/upload/route.ts` | Server | No | 4 MiB default (clamped 1–25 MiB) | Yes | Optional | Upload API |
| `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` | `src/lib/ai/config/env.ts`, `src/lib/config/env.ts` | Server | **Yes** | No paid fallback; mock only when explicit `AI_DEFAULT_PROVIDER=mock` | Yes | Env-specific | AI Providers |
| `AI_DEFAULT_PROVIDER`, `AI_PUBLIC_PROVIDER`, `AI_EDITORIAL_PROVIDER`, `AI_PUBLIC_MODEL`, `AI_EDITORIAL_MODEL`, `AI_EMBEDDING_*`, `AI_TIMEOUT_MS`, `AI_MAX_RETRIES`, `AI_MAX_CONCURRENT_REQUESTS`, `AI_MONTHLY_BUDGET_USD`, `AI_RETRIEVAL_*`, `AI_CHUNK_*`, `AI_INDEXING_ENABLED`, `AI_INDEXING_BATCH_SIZE` | `src/lib/ai/config/env.ts`, `providers/registry.ts` | Server | No | Validated Zod defaults (`768` dims, `indexing=false`) | Yes (Zod) | Optional / Tunable | AI / RAG |
| `LANGSMITH_TRACING`, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT` | `src/lib/ai/config/env.ts`, `src/lib/ai/observability/langsmith.ts` | Server | Key=**Yes** | Tracing defaults false; metadata-only redacted traces | Yes | Optional | AI Observability |
| `TRUSTED_PROXY_HEADER`, `TRUSTED_PROXY_HOPS`, `VERCEL` | `src/lib/auth/rate-limiter.ts` | Server | No | Safe rightmost-IP proxy parsing | Yes | Optional | Proxy / Vercel |
| `NODE_ENV`, `NEXT_RUNTIME`, `NEXT_PHASE` | Framework / runtime | Server | No | Managed by Next.js / Node | Framework | Runtime Managed | Core |
| `REHEARSAL_CONFIRMED_*` (`CREDENTIAL_ROTATION`, `SMTP_SANDBOX`, `CLOUDINARY_ISOLATION`, `GEMINI_QUOTA`) | `scripts/check-rehearsal-readiness.ts` | Check CLI | No | Default unset (fail-closed readiness gate) | Yes | Rehearsal Approval Flags | Preflight Check |

---

## E. Environment Isolation Verification

Verified via source inspection and unit tests in `tests/phase8-env-secrets-suite.ts`:
- `REHEARSAL_DATABASE_URL` never falls back to `DATABASE_URL` or `DIRECT_URL`; `establishRehearsalDatabaseEnv()` and `establishStrictRehearsalEnv()` explicitly delete `DIRECT_URL` and bind `DATABASE_URL` strictly to the verified rehearsal connection string.
- `loadRehearsalEnvFiles()` now excludes `REHEARSAL_ISOLATED_ENV_KEYS` (`DATABASE_URL`, `DIRECT_URL`, `SITE_URL`, `APP_URL`, `ALLOWED_ORIGINS`, `CRON_SECRET`, `AI_INDEXING_CRON_SECRET`, `RATE_LIMIT_SALT`, `SMTP_*`, `EMAIL_*`, `INQUIRY_NOTIFICATION_EMAIL`, `CLOUDINARY_*`, `ADMIN_BOOTSTRAP_*`) from leaking out of `.env.local`.
- `loadStrictRehearsalEnvOnly()` and `npm run rehearsal:exec` read **exclusively** `.env.rehearsal`.
- Client components remain 100% isolated (`tests/phase8-env-secrets-suite.ts` verified 0 client imports of `@/lib/config/env` and 0 non-`NEXT_PUBLIC_` `process.env.*` client references).

---

## F. Database Safety Guards & Access Entry Points

All scripts under `scripts/` and `prisma/seed.ts` were inspected:

| Entry Point | Guard Invocation | Prisma Initialization Timing | Behavior on Production Host |
|---|---|---|---|
| `scripts/phase8-safety-guard.ts` | Core authority (`validateRehearsalUrlString`, `establishRehearsalDatabaseEnv`, `establishStrictRehearsalEnv`) | No Prisma client | Throws `FATAL SAFETY VIOLATION` on `ep-bitter-haze*`, `ep-round-truth-be0spwqo`, `ep-rapid-art-beqq9j9s`, or non-Neon hosts |
| `scripts/phase8-guarded-migrate.ts` | Calls `loadStrictRehearsalEnvOnly()` + `getVerifiedRehearsalDatabaseUrl()` | Spawns `prisma migrate deploy` with stripped `DATABASE_URL`/`DIRECT_URL` | Aborts before spawning Prisma CLI |
| `scripts/rehearsal-exec.ts` | Calls `establishStrictRehearsalEnv()` + `validateSiteUrlConfiguration()` | Spawns child with verified rehearsal env | Aborts before running child command |
| `scripts/check-rehearsal-readiness.ts` | Calls `validateRehearsalUrlString(..., { requireBranchMetadata: true })` | Zero DB calls | Flags missing `.env.rehearsal`, `.env` prod hosts, `.env.local` conflicts |
| `prisma/seed.ts` | Calls `validateRehearsalUrlString()` in rehearsal + explicit prod-host block unless `ALLOW_PRODUCTION_ADMIN_BOOTSTRAP=true` | Dynamic `await import("@prisma/client")` **after** guard | Refuses `ep-bitter-haze*` & institutional emails in rehearsal |
| `scripts/seed-site-content.ts` | `getVerifiedRehearsalDatabaseUrl()` before dynamic `@prisma/client` import | Dynamic import after guard | Aborts cleanly |
| `scripts/seed-sample-perspective.ts` | `getVerifiedRehearsalDatabaseUrl()` before dynamic `../src/lib/prisma` | Dynamic import after guard | Aborts cleanly |
| `scripts/seed-sample-programs-events.ts` | `getVerifiedRehearsalDatabaseUrl()` before dynamic `../src/lib/programs/service` | Dynamic import after guard | Aborts cleanly |
| `scripts/seed-sample-redirects.ts` *(Fixed)* | Fixed to `establishRehearsalDatabaseEnv()` before dynamic `await import("../src/lib/prisma")` | Dynamic import after guard | Aborts cleanly |
| `scripts/create-test-admin-session.ts` *(Fixed)* | Fixed to `establishRehearsalDatabaseEnv()` before dynamic `await import("../src/lib/prisma")` | Dynamic import after guard | Aborts cleanly |
| `scripts/audit-sitemap-entries.ts` *(Fixed)* | Fixed to `establishRehearsalDatabaseEnv()`, removed hardcoded `https://aipp.org.pk` | Dynamic import after guard | Aborts cleanly |
| `scripts/phase8-ai-index-rehearsal.ts` | `establishRehearsalDatabaseEnv()` before dynamic imports | Dynamic import after guard | Aborts cleanly |
| `scripts/phase8-baseline-inventory.ts` | `getVerifiedRehearsalDatabaseUrl()` before `new PrismaClient({ datasources: { db: { url } } })` | Explicit rehearsal URL | Aborts cleanly |
| `scripts/phase8-cleanup-ephemeral.ts` | `getVerifiedRehearsalDatabaseUrl()` before `new PrismaClient({ datasources: { db: { url } } })` | Explicit rehearsal URL | Aborts cleanly |
| `scripts/phase8-verify-migration.ts` | `getVerifiedRehearsalDatabaseUrl()` before `new PrismaClient({ datasources: { db: { url } } })` | Explicit rehearsal URL | Aborts cleanly |
| `scripts/phase8-verify-preservation.ts` | `getVerifiedRehearsalDatabaseUrl()` before `new PrismaClient({ datasources: { db: { url } } })` | Explicit rehearsal URL | Aborts cleanly |
| `scripts/set-rehearsal-env.ts` *(Deprecated/Hardened)* | Removed `.env.local` overwrite; runs `loadStrictRehearsalEnvOnly()` + `getVerifiedRehearsalDatabaseUrl()` | No Prisma client | Aborts cleanly |
| `scripts/switch-env.ts` *(Disabled)* | Disabled unconditionally (`process.exit(1)`) | No Prisma client | Refuses to mutate `.env` |

---

## G. Individual Audit of All 61 Database-Backed Test Suites

All `67` files under `tests/` were inspected individually (`6` offline suites + `61` DB-backed suites). **Zero** DB-backed suites statically import `src/lib/prisma` before invoking their rehearsal guard (2 remaining static module-load chains via `permissions.ts` and `outbox.ts` in `phase8-ai-editorial-ui-suite.ts` and `phase8-ai-retrieval-suite.ts` were fixed cleanly to dynamic imports after `establishRehearsalDatabaseEnv()`).

### Summary Classification Counts
- **Offline Suites (6):** `phase8-guard-launcher-suite.ts`, `phase8-env-secrets-suite.ts`, `phase8-ai-assistant-ui-suite.ts`, `phase8-ai-provider-suite.ts`, `phase8-9-7-admin-account-security-suite.ts`, `phase8-9-9-medium-remediation-suite.ts` (`0` live DB risk).
- **`establishRehearsalDatabaseEnv()` DB Suites (28):** Auto-load `.env.rehearsal` (excluding `.env` and excluding `REHEARSAL_ISOLATED_ENV_KEYS` from `.env.local`).
- **`getVerifiedRehearsalDatabaseUrl()` DB Suites (33):** Require `--env-file=.env.rehearsal` or `npm run rehearsal:exec`.

### Complete 61-Suite Individual Classification Table

| # | Test Suite | Loading / Guard Mechanism | Prisma Timing | External Deps | Cleanup / Mutation Scope | Safe for Rehearsal? |
|---|---|---|---|---|---|---|
| 1 | `check-test-pubs.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Read-only check | Yes (via `rehearsal:exec`) |
| 2 | `preflight-test-db.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Read-only check | Yes (via `rehearsal:exec`) |
| 3 | `phase5-2-3-1-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Scoped `emailOutbox`, `contactInquiry`, `adminSession` | Yes (needs `AdminUser` fixture) |
| 4 | `phase5-2-3-2-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Scoped outbox/inquiry/session/test admin cleanup | Yes |
| 5 | `phase5-2-3-3-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | Mock SMTP checks | Scoped inquiry/outbox test records | Yes |
| 6 | `phase5-2-3-api-security.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Read/API auth checks (`adminUser` query) | Yes |
| 7 | `phase5-2-3-reliability.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Scoped `emailOutbox` test records | Yes |
| 8 | `phase5-3-1-1-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Scoped reply/inquiry/outbox/session/admin test fixtures | Yes |
| 9 | `phase5-3-1-2-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Scoped reply/inquiry/outbox/session/admin test fixtures | Yes |
| 10 | `phase5-3-1-3-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Scoped reply/outbox/session/admin test fixtures | Yes |
| 11 | `phase5-3-1-4-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Scoped reply/outbox/session/admin test fixtures | Yes |
| 12 | `phase5-3-1-5-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Scoped reply/outbox/admin/inquiry test fixtures | Yes |
| 13 | `phase5-3-1-concurrency-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Scoped reply/inquiry/outbox/session test fixtures | Yes |
| 14 | `phase5-3-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Scoped reply/inquiry/outbox/session test fixtures | Yes |
| 15 | `phase6-1-1-hardening-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic `@/lib/prisma` after guard | None | `@aipp-test.org` subscribers + clears all `RateLimitRecord` rows | Rehearsal-branch ONLY |
| 16 | `phase6-1-subscriber-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic `@/lib/prisma` after guard | None | `@aipp-test.org` subscribers + clears all `RateLimitRecord` rows | Rehearsal-branch ONLY |
| 17 | `phase6-2-1-hardening-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic `@/lib/prisma` after guard | None | `@aipp-test.org` + clears all `RateLimitRecord` rows | Rehearsal-branch ONLY |
| 18 | `phase6-2-verification-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic `@/lib/prisma` after guard | Mock outbox assertions | `@aipp-test.org` + clears all `RateLimitRecord` rows | Rehearsal-branch ONLY |
| 19 | `phase6-3-4-subscribers-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic `@/lib/prisma` after guard | None | `@aipp-test.org` + `adminUser` fixture + clears `RateLimitRecord` | Rehearsal-branch ONLY |
| 20 | `phase6-4-1-audit-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic `@/lib/prisma` after guard | None | `@aipp-test.org` + clears all `RateLimitRecord` rows | Rehearsal-branch ONLY |
| 21 | `phase7-1-cloudinary-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | Dynamic after guard | **Live Cloudinary** | Upload & destroy synthetic Cloudinary test assets (`aipp/test/phase7-1`) | Rehearsal + Cloudinary |
| 22 | `phase7-1-live-verification.ts` | `getVerifiedRehearsalDatabaseUrl` | Dynamic after guard | **Live Cloudinary** | Upload & destroy synthetic test assets | Rehearsal + Cloudinary |
| 23 | `phase7-2-2-1-edge-case-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic `@/lib/prisma` after guard | **Cloudinary** | Synthetic `mediaAsset` + test cleanup | Rehearsal + Cloudinary |
| 24 | `phase7-2-3-1-concurrency-deletion-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | Dynamic after guard | Cloudinary mocks/refs | Synthetic `publication`, `publicationAuthor`, `mediaAsset` | Yes (via `rehearsal:exec`) |
| 25 | `phase7-2-3-1-consistency-audit.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Read-only consistency check | Yes (via `rehearsal:exec`) |
| 26 | `phase7-2-3-association-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | Dynamic after guard | Cloudinary refs | Synthetic `publicationAuthor`, `mediaAsset` | Yes (via `rehearsal:exec`) |
| 27 | `phase7-2-3-preflight.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Read-only preflight check | Yes (via `rehearsal:exec`) |
| 28 | `phase7-2-4-associations-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | Dynamic after guard | Cloudinary refs | Synthetic `journalIssue`, `journal`, `author`, `publication`, `mediaAsset` | Yes (via `rehearsal:exec`) |
| 29 | `phase7-2-4-consistency-audit.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Read-only consistency check | Yes (via `rehearsal:exec`) |
| 30 | `phase7-2-5-reconciliation-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | **Cloudinary** | Synthetic catalog/media/session fixtures | Rehearsal + Cloudinary |
| 31 | `phase7-2-live-verification.ts` | `getVerifiedRehearsalDatabaseUrl` | Dynamic after guard | Cloudinary refs | Scoped media/catalog checks | Yes (via `rehearsal:exec`) |
| 32 | `phase7-2-upload-registration-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | Cloudinary refs | Scoped media registration test fixtures | Yes |
| 33 | `phase7-3-1-media-catalog-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | None | Scoped test publications/journals/authors/media/sessions | Yes |
| 34 | `phase7-3-3-media-selector-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | None | Scoped selector/category/media/session fixtures | Yes |
| 35 | `phase7-3-4-reconciliation-dashboard-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | Mock Cloudinary | Scoped `mediaAsset`/`publication`/`adminSession` + time-bounded `RateLimitRecord` | Yes |
| 36 | `phase7-3-5-1-api-hardening-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | None | Scoped CMS API auth & validation fixtures | Yes |
| 37 | `phase7-3-5-2-journal-status-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | None | Scoped `journal`/`mediaAsset`/`adminSession` fixtures | Yes |
| 38 | `phase7-3-5-3-1-authors-cms-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | None | Scoped `author`/`publication`/`mediaAsset`/`adminSession` fixtures | Yes |
| 39 | `phase7-3-5-4-journal-admin-cms-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | None | Scoped `journal`/`journalIssue`/`mediaAsset`/`adminSession` fixtures | Yes |
| 40 | `phase8-database-constraints-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | `new PrismaClient(conn.url)` after guard | None | Raw `DELETE FROM` strictly on synthetic test IDs (`SiteContentHistory` trigger test) | Yes (via `rehearsal:exec`) |
| 41 | `phase8-perspectives-backend-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | Dynamic after guard | None | Scoped `perspective`/`mediaAsset`/`author`/`tag`/`adminSession` | Yes (via `rehearsal:exec`) |
| 42 | `phase8-perspectives-dashboard-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | Dynamic after guard | None | Scoped `perspective`/`mediaAsset`/`author`/`tag`/`adminSession` | Yes (via `rehearsal:exec`) |
| 43 | `phase8-perspectives-public-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | Dynamic after guard | None | Scoped public perspectives fixtures | Yes (via `rehearsal:exec`) |
| 44 | `phase8-programs-admin-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | Dynamic after guard | None | Scoped `program`/`programEvent`/`mediaAsset` | Yes (via `rehearsal:exec`) |
| 45 | `phase8-programs-backend-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | Dynamic after guard | None | Scoped `program`/`programEvent`/`mediaAsset` | Yes (via `rehearsal:exec`) |
| 46 | `phase8-programs-public-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | Dynamic after guard | None | Scoped public programs fixtures | Yes (via `rehearsal:exec`) |
| 47 | `phase8-seo-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | Dynamic after guard | None | Scoped `redirectRule`/`adminSession` | Yes (via `rehearsal:exec`) |
| 48 | `phase8-seo-integrity-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | Dynamic after guard | None | Scoped SEO & canonical checks | Yes (via `rehearsal:exec`) |
| 49 | `phase8-site-content-suite.ts` | `getVerifiedRehearsalDatabaseUrl` | Dynamic after guard | None | Raw `DELETE FROM` strictly on synthetic `SiteContentHistory` test rows | Yes (via `rehearsal:exec`) |
| 50 | `phase8-ai-retrieval-suite.ts` *(Fixed)* | `establishRehearsalDatabaseEnv` | Dynamic `PrismaClient` & `outbox` after guard | Mock/deterministic | Scoped `aiIndexingTask`, synthetic `perspective` chunks | Yes |
| 51 | `phase8-ai-security-audit-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | None | Scoped `emailOutbox`, `adminSession`, `adminUser` + time-bounded `RateLimitRecord` | Yes |
| 52 | `phase8-ai-editorial-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | Mock adapter | Scoped AI editorial fixtures + time-bounded `RateLimitRecord` | Yes |
| 53 | `phase8-ai-editorial-ui-suite.ts` *(Fixed)* | `establishRehearsalDatabaseEnv` | Dynamic `permissions`, `session`, `prisma` after guard | None | Scoped `adminSession`/`adminUser` | Yes |
| 54 | `phase8-ai-public-assistant-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | Mock adapter | Scoped `aiInteractionLog`, `aiIndexingTask`, `perspective` + time-bounded `RateLimitRecord` | Yes |
| 55 | `phase8-ai-p881-remediation-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | Mock/config checks | Scoped AI vectors + clears `RateLimitRecord` rows | Rehearsal-branch ONLY |
| 56 | `phase8-ai-security-eval-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | Mock/eval harness | Scoped AI/CMS fixtures + time-bounded `RateLimitRecord` | Yes |
| 57 | `phase8-ai-stabilization-qa-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | Mock/QA harness | Scoped CMS/AI fixtures + `RateLimitRecord` cleanup | Rehearsal-branch ONLY |
| 58 | `phase8-ai-live-gemini-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | **Gemini Live API** | Scoped `aiInteractionLog` | Rehearsal + Gemini Quota |
| 59 | `phase8-ai-live-rag-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | **Gemini Live API** | Scoped `aiContentChunk`, `aiIndexingTask`, `perspective`/`program`/`event`, `aiInteractionLog` | Rehearsal + Gemini Quota |
| 60 | `phase8-ai-editorial-live-model-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | **Gemini Live API** | Scoped `aiInteractionLog` | Rehearsal + Gemini Quota |
| 61 | `phase8-ai-model-benchmark-suite.ts` | `establishRehearsalDatabaseEnv` | Dynamic after guard | **Gemini Live API** | Scoped `aiInteractionLog` | Rehearsal + Gemini Quota |

---

## H. SMTP Isolation

- `src/lib/email/smtp-config.ts`, `smtp-diagnostic.ts`, `inquiry-emails.ts`, and `email-worker.ts` all throw on browser imports (`typeof window !== "undefined"`).
- Missing SMTP variables fail closed (`validateSmtpConfig()` returns `valid: false`; zero silent fallback to production SMTP).
- **Added Hardening:** In rehearsal mode (`APP_ENV=rehearsal`), `validateServerEnv()` requires `SMTP_TEST_RECIPIENT` whenever SMTP is configured and rejects `@aipp.org.pk` / `@aipp-praxis.org` institutional addresses in `SMTP_TEST_RECIPIENT` and `INQUIRY_NOTIFICATION_EMAIL` (and `getInquiryNotificationEmail()` returns `null` for institutional domains in rehearsal unless `ALLOW_INSTITUTIONAL_REHEARSAL_EMAIL=true`).
- Error messages are scrubbed (`sanitizeErrorMessage()`, `redactSecretsInText()`), outbox retries remain leased & idempotent, and account recovery transactional guarantees (`AdminSecurityToken` + `EmailOutbox`) are preserved untouched.

### Operator-Supplied SMTP Variables for `.env.rehearsal`
`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_FROM_NAME`, `SMTP_FROM_EMAIL`, `SMTP_TEST_RECIPIENT`, `INQUIRY_NOTIFICATION_EMAIL`.

---

## I. Cloudinary Isolation

- `src/lib/cloudinary.ts` throws on browser imports, rejects placeholder credentials (`isPlaceholderSecret`), and exposes upload/delete helpers server-side only.
- **Added Hardening:** When `isRehearsalEnvironment()` is true:
  - `CLOUDINARY_REHEARSAL_FOLDER` (or `CLOUDINARY_UPLOAD_FOLDER`, e.g., `aipp/rehearsal`) is **mandatory** and cannot be bare `aipp` or production roots (`aipp/publications*`, `aipp/journals*`, `aipp/authors*`).
  - `resolveCloudinaryUploadFolder()` automatically prefixes operational folders (`aipp/publications/covers` -> `aipp/rehearsal/publications/covers`).
  - `deleteCloudinaryAsset()` and `listCloudinaryResources()` strictly refuse operating outside `${CLOUDINARY_REHEARSAL_FOLDER}/` (or `aipp/test/`), guaranteeing rehearsal deletions can never touch production assets.

### Operator-Supplied Cloudinary Variables for `.env.rehearsal`
`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_REHEARSAL_FOLDER` (set to `"aipp/rehearsal"`), optional `CLOUDINARY_URL`.

---

## J. Gemini & AI Isolation

- `src/lib/ai/config/env.ts` validates configuration offline via Zod (`AI_INDEXING_ENABLED` defaults to `false`; `AI_EMBEDDING_DIMENSIONS` defaults to `768`).
- Environment validation never invokes Gemini APIs. `GeminiAdapter` / `registry.ts` enforce single configured provider with zero automatic paid fallback.
- Privacy boundaries confirmed intact: `sync.ts`, `worker.ts`, and `approvedSources.ts` index and cite strictly published public entities (`PUBLISHED` & `publishedAt <= now`) — never `ContactInquiry`, `InquiryNote`, `InquiryReply`, `NewsletterSubscriber`, `AdminUser`, `AdminSession`, or `AdminSecurityToken`.
- `langsmith.ts` remains optional (`LANGSMITH_TRACING` defaults `false`) and metadata-only with regex secret scrubbing (`redactTraceString()`).
- Live AI indexing requires explicit rehearsal bootstrap (`scripts/phase8-ai-index-rehearsal.ts`) supporting `--dry-run` and bounded `--apply --limit=10`.

---

## K. Administrator Bootstrap Safety

- `prisma/seed.ts` was hardened cleanly:
  - In rehearsal mode (`APP_ENV=rehearsal`, `REHEARSAL_MODE=true`, `--rehearsal`, or `REHEARSAL_DATABASE_URL` present), verifies DB target via `validateRehearsalUrlString()` before dynamically importing `@prisma/client`.
  - Refuses execution against `ep-bitter-haze*` unless `ALLOW_PRODUCTION_ADMIN_BOOTSTRAP="true"` is explicitly supplied.
  - Rejects `@aipp.org.pk` / `@aipp-praxis.org` bootstrap email addresses in rehearsal mode (`ALLOW_INSTITUTIONAL_REHEARSAL_EMAIL` override only).
  - Contains zero default credentials (`ADMIN_BOOTSTRAP_NAME`, `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD` required), remains idempotent, and redacts email/credentials from console output.

---

## L. `SITE_URL`, `APP_URL` & Email Link Safety

- `src/lib/seo/siteUrl.ts`: `validateSiteUrlConfiguration()` and `getSiteUrl()` reject `https://aipp.org.pk` and `https://www.aipp.org.pk` when `isRehearsalEnvironment()` is true, permit `http://localhost:3000` / isolated preview origins cleanly even under `NODE_ENV=production` (`next start`), and **preserve 100% existing strict HTTPS canonical behavior (`https://aipp.org.pk`) when in production**.
- `src/lib/email/inquiry-emails.ts`: `getCanonicalAppUrl()` refuses silent fallback to `https://aipp.org.pk` in rehearsal and rejects any `APP_URL`/`SITE_URL` pointing at `aipp.org.pk`.
- Password reset links, email-change verification links (`/admin/verify-email-change#token=...`), newsletter verification/unsubscribe headers, and login redirects consume these hardened helpers directly.

---

## M. Cron Readiness & Scheduler Requirements

- `GET` and `POST` handlers across `/api/cron/email-outbox`, `/api/cron/ai-indexing`, and `/api/cron/publish-scheduled` all use timing-safe `verifyCronBearerSecret()` (`>=32`-char secret required), bounded per-run batch limits, `no-store` cache headers, and sanitized error responses.
- **No `vercel.json` is committed** (per directive not to configure Vercel scheduling without operator approval).
- **Operator Scheduler Decision Required:** Because Vercel Hobby allows at most 1x/day cron triggers while `email-outbox` (recommended 1–5 min) and `publish-scheduled` (recommended 5–15 min) need higher cadence, the operator must choose Vercel Pro Cron or an external authenticated HTTPS scheduler (`POST` with `Authorization: Bearer <CRON_SECRET>` / `<AI_INDEXING_CRON_SECRET>`).

---

## N. Resolution Status of Phase 8.9.10 Findings

| ID | Original Finding | Resolution Status |
|---|---|---|
| **L1** | `publish-scheduled` logged raw errors and lacked explicit `dynamic = "force-dynamic"` | **RESOLVED** — Updated `src/app/api/cron/publish-scheduled/route.ts` with `export const dynamic = "force-dynamic"`, `NO_CACHE_HEADERS`, and `redactSecretsInText()` error sanitization. |
| **L2** | Scripts calling `getVerifiedRehearsalDatabaseUrl()` needed explicit `--env-file` loading | **RESOLVED** — Added `scripts/rehearsal-exec.ts` (`npm run rehearsal:exec`), added `.env.rehearsal` loader to `phase8-guarded-migrate.ts` CLI entrypoint, fixed hoisted Prisma imports in 3 scripts + 2 tests, and documented usage cleanly. |
| **L3** | Non-blocking ESLint warnings (`219` app, `87` tests) | **PRESERVED / NO REGRESSIONS** — Exact counts remain `219` app and `87` test warnings (`0` new warnings introduced). |
| **I1** | Broad `rateLimitRecord.deleteMany` & trigger tests in isolated suites | **VERIFIED SAFE FOR REHEARSAL** — All 61 DB suites verified scoped to isolated rehearsal DB only. |
| **I2** | Absent `vercel.json` cron schedules | **DOCUMENTED** — Setup guide documents method, headers, cadence, and Vercel plan limits without mutating Vercel config. |

---

## O. Offline Verification Results

| Check | Command | Exit Code | Outcome |
|---|---|---|---|
| Offline Readiness Checker | `npm run rehearsal:check` | `1` *(Expected gate fail-closed)* | `blockers=7`, `warnings=0`, `operatorConfirmationsMissing=4`, `gitProtected=true` — correctly reports missing `.env.rehearsal`, `.env` prod DB host, `.env.local` prod `SITE_URL`, and missing operator confirmations |
| Git Ignore Rule Check | `git check-ignore -v .env .env.local .env.development .env.production .env.rehearsal .env.example .env.rehearsal.example` | `0` | All secret `.env*` ignored; `!.env.example` & `!.env.rehearsal.example` preserved |
| Tracked `.env*` Check | `git ls-files .env*` | `0` | Only `.env.example` tracked |
| Prisma Schema Validation | `npx prisma validate` | `0` | Valid schema (`0` errors) |
| Prisma Client Generation | `npx prisma generate` | `0` | Generated Prisma Client `v6.4.0` cleanly |
| Git Diff Whitespace Check | `git diff --check` | `0` | Clean (`0` formatting issues) |
| TypeScript Check | `npx tsc --noEmit` | `0` | `0` errors |
| App & Scripts ESLint | `npm run lint` | `0` | `0` errors, `219` warnings (`0` new) |
| Tests ESLint | `npx eslint tests` | `0` | `0` errors, `87` warnings (`0` new) |
| Safety Guard & Launcher Suite | `npx tsx tests/phase8-guard-launcher-suite.ts` | `0` | `26 passed, 0 failed` |
| Env & Secrets Hardening Suite | `npx tsx tests/phase8-env-secrets-suite.ts` | `0` | `13/13 PASSED` *(includes 4 new Phase 8.9.12 isolation tests)* |
| Public AI Assistant UI Suite | `npx tsx tests/phase8-ai-assistant-ui-suite.ts` | `0` | `5/5 PASSED` |
| AI Provider Foundation Suite | `npx tsx tests/phase8-ai-provider-suite.ts` | `0` | `12/12 PASSED` |
| Admin Account Security Suite | `npx tsx tests/phase8-9-7-admin-account-security-suite.ts` | `0` | `11/11 PASSED` |
| M1–M4 Regression Suite | `npx tsx tests/phase8-9-9-medium-remediation-suite.ts` | `0` | `4/4 PASSED` |
| **All 61 DB-Backed Suites** | *(Not run — DB prohibited in 8.9.12)* | `SKIPPED` | `0` executed; **never claimed passed** |

---

## P. Git State Before & After

| Metric | Before Phase 8.9.12 | After Phase 8.9.12 |
|---|---|---|
| Branch | `release/v1.0.0` | `release/v1.0.0` |
| HEAD | `c9bdebef307fda3f98f03a1c71a0df03f882e90c` | `c9bdebef307fda3f98f03a1c71a0df03f882e90c` |
| Staged Files | `0` | `0` |
| Modified Tracked (`M`) | `17` | `26` *(+9 newly modified tracked files: `package.json`, `prisma/seed.ts`, `scripts/audit-sitemap-entries.ts`, `scripts/phase8-guarded-migrate.ts`, `scripts/switch-env.ts`, `src/app/api/upload/route.ts`, `src/lib/cloudinary.ts`, `src/lib/email/inquiry-emails.ts`, `src/lib/seo/siteUrl.ts`; plus updated pre-existing modified files `.gitignore`, `scripts/phase8-safety-guard.ts`, `src/app/api/cron/publish-scheduled/route.ts`)* |
| Untracked (`??`) | `111` | `117` *(+6 new files: `.env.rehearsal.example`, `scripts/check-rehearsal-readiness.ts`, `scripts/rehearsal-exec.ts`, `docs/operations/REHEARSAL_ENVIRONMENT_SETUP.md`, `docs/operations/REHEARSAL_OPERATOR_CHECKLIST.md`, and this report; plus preserved `scripts/set-rehearsal-env.ts` updated)* |
| Total Working Tree Entries | `128` | `143` |
| Preserved Test Files (`tests/*.ts`) | `67` | `67` *(all preserved)* |

---

## Q. Operator Actions Required (Variable Names & External Tasks Only)

1. Remove or quarantine local `.env` containing production `DATABASE_URL` (`ep-bitter-haze*`) and production secrets.
2. Update `.env.local` so `SITE_URL` and `APP_URL` use local dev origin (`http://localhost:3000`) instead of `https://aipp.org.pk`.
3. Create untracked `.env.rehearsal` from `.env.rehearsal.example` with isolated values for:
   - `APP_ENV`, `REHEARSAL_MODE`
   - `REHEARSAL_DATABASE_URL`, `REHEARSAL_BRANCH_NAME`, `REHEARSAL_PARENT_BRANCH_NAME`, `REHEARSAL_BRANCH_ID`, `REHEARSAL_PROJECT_ID`
   - `SITE_URL`, `APP_URL`, `NEXT_PUBLIC_APP_URL`, `ALLOWED_ORIGINS`
   - `RATE_LIMIT_SALT`, `CRON_SECRET`, `AI_INDEXING_CRON_SECRET`
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_FROM_NAME`, `SMTP_FROM_EMAIL`, `SMTP_TEST_RECIPIENT`, `INQUIRY_NOTIFICATION_EMAIL`
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_REHEARSAL_FOLDER`
   - `GEMINI_API_KEY`, `AI_INDEXING_ENABLED`
   - `ADMIN_BOOTSTRAP_NAME`, `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD`
   - `REHEARSAL_CONFIRMED_CREDENTIAL_ROTATION`, `REHEARSAL_CONFIRMED_SMTP_SANDBOX`, `REHEARSAL_CONFIRMED_CLOUDINARY_ISOLATION`, `REHEARSAL_CONFIRMED_GEMINI_QUOTA`
4. Externally rotate historical production credentials and verify Vercel Preview vs Production env stores + cron scheduler plan.

---

## R. Remaining Risks

- **BLOCKER (Environment Readiness):** `.env.rehearsal` does not exist on disk yet, local `.env` still holds `ep-bitter-haze*`, `.env.local` still sets `SITE_URL=https://aipp.org.pk`, and the four external operator confirmations remain unset (`npm run rehearsal:check` blocks with exit code `1`).
- **HIGH:** None in application code, migration SQL, or test guards after Phase 8.9.12 hardening.
- **MEDIUM:** External scheduler / `vercel.json` decision remains unconfigured until operator selects Vercel Pro vs external scheduler.
- **LOW:** Existing non-blocking ESLint warnings (`219` app, `87` tests); legacy deprecation helpers (`switch-env.ts` disabled, `set-rehearsal-env.ts` non-destructive).
- **INFORMATIONAL:** Presence of `.env.rehearsal.example` and passing `npm run rehearsal:check` in the future do not externally verify live Neon branch snapshots, SMTP inbox routing, Cloudinary folder quotas, or Gemini quota limits until executed in an approved rehearsal phase.

---

## S. Final Verdict

**`TECHNICAL HARDENING COMPLETE — OPERATOR CONFIGURATION REQUIRED`**

The codebase, guards, scripts, URL/SMTP/Cloudinary/AI/bootstrap isolation boundaries, offline readiness checker (`npm run rehearsal:check`), and rehearsal execution wrapper (`npm run rehearsal:exec`) are technically complete and verified offline (`71/71` offline test assertions passed, `0` TypeScript/ESLint errors). Stop here and await operator environment configuration and review before initiating any live rehearsal phase.
