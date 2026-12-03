# AIPP Phase 8.9.10 — Final Controlled Rehearsal Preparation & Readiness Gate Report

**Date:** 2026-11-30  
**Repository:** Athena Institute for Political Praxis (`aipp`)  
**Branch:** `release/v1.0.0`  
**HEAD:** `c9bdebef307fda3f98f03a1c71a0df03f882e90c`  
**Audit Mode:** Strictly read-only preparation & offline verification (zero DB connections, zero migrations/seeders executed, zero code/config edits, zero secret values printed)

---

## 1. Executive Summary & Final Rehearsal Readiness Verdict

### Verdict: **`READY WITH OPERATOR ACTIONS REQUIRED`**

The AIPP codebase, pending database migrations, Phase 8.9.7 admin account security & recovery system, Phase 8.9.7.x secrets hardening, Phase 8.9.9 MEDIUM remediation fixes (`M1`–`M4`), database safety guards, and test suites are **technically verified and ready** for an isolated controlled rehearsal. All offline checks pass with zero errors (`prisma validate`, `prisma generate`, `git diff --check`, `tsc --noEmit`, `npm run lint`, `npx eslint tests`, and **67/67** assertions across all **6** offline test suites).

However, live controlled rehearsal **cannot be executed immediately without operator action** because:
1. **`.env.rehearsal` does not exist on disk** and `REHEARSAL_DATABASE_URL` is absent across all local env files (`.env`, `.env.local`).
2. **`.env` still exists locally with a `DATABASE_URL` matching the production host prefix (`ep-bitter-haze`)**, requiring operator cleanup/isolation and confirmation of historical credential rotations before any rehearsal or production cutover.

No source code, migration SQL, test script, or configuration blockers exist in the repository itself.

---

## 2. Initial & Final Git State Verification

Verified via `git rev-parse` and `git status --short --untracked-files=all`:

| Metric | Initial (Preflight) | Final (After Report Write) |
|---|---|---|
| Current Branch | `release/v1.0.0` | `release/v1.0.0` |
| HEAD Commit | `c9bdebef307fda3f98f03a1c71a0df03f882e90c` | `c9bdebef307fda3f98f03a1c71a0df03f882e90c` |
| Modified Tracked Files (`M`) | `17` | `17` |
| Untracked Entries (`??`) | `109` | `110` *(only this new report added)* |
| Total Working Tree Entries | `126` | `127` |
| Staged Changes | `0` | `0` |
| Source / Test / Config Edits in Phase 8.9.10 | `0` | `0` |

### 17 Modified Tracked Files (Preserved Intact)
1. `.env.example`
2. `.gitignore`
3. `next.config.ts`
4. `prisma/schema.prisma`
5. `scripts/phase8-ai-index-rehearsal.ts`
6. `scripts/phase8-safety-guard.ts`
7. `src/app/admin/login/page.tsx`
8. `src/app/api/cron/ai-indexing/route.ts`
9. `src/app/api/cron/email-outbox/route.ts`
10. `src/app/api/cron/publish-scheduled/route.ts`
11. `src/app/api/redirects/resolve/route.ts`
12. `src/components/admin/AdminSidebar.tsx`
13. `src/components/admin/AdminTopNav.tsx`
14. `src/lib/ai/config/env.ts`
15. `src/lib/auth/adminLayoutGuard.ts`
16. `src/lib/auth/rate-limiter.ts`
17. `src/lib/validations/auth.ts`

### 109 Pre-Existing Untracked Entries Breakdown
- `.agents/`: `2`
- `docs/`: `17` *(including prior Phase 8.9.5 – 8.9.9 reports; `18` after adding this report)*
- `prisma/`: `1` (`prisma/migrations/20261130000000_phase897_admin_account_security/`)
- `scripts/`: `6`
- `src/`: `16`
- `tests/`: `67`

All `67` test files and all `18` excluded/audit files remain untouched. Only `.env.example` is tracked among `.env*` files.

---

## 3. Phase 8.9.9 Remediation Verification

Direct source inspection confirmed all four Phase 8.9.8 MEDIUM findings are genuinely implemented cleanly:

| ID | Remediation | Verified Files | Status |
|---|---|---|---|
| **M1** | Startup invocation of `validateServerEnv()` | `src/instrumentation.ts`, `src/lib/config/env.ts` | **VERIFIED** — Runs dynamically under `NEXT_RUNTIME === "nodejs"`, skips Edge, skips strict checks when `NEXT_PHASE === "phase-production-build"`, redacts warnings/errors via `redactSecretsInText()`, and throws fail-closed on invalid production config. |
| **M2** | Preserve verified `#token=` fragment during login redirect | `src/lib/auth/loginRedirect.ts`, `src/app/admin/login/page.tsx`, `src/app/admin/verify-email-change/page.tsx` | **VERIFIED** — Client login resolves destination via `resolvePostLoginDestination(from, window.location.hash)`, allowing `#token=<64-hex>` preservation **only** when `safeFrom === "/admin/verify-email-change"`, scrubbing hash via `history.replaceState`, and blocking open redirects (`//`, `\`, `://`, `/admin/login`). |
| **M3** | Security headers on admin recovery routes & cron error redaction | `next.config.ts`, `src/app/api/cron/email-outbox/route.ts`, `src/app/api/cron/ai-indexing/route.ts` | **VERIFIED** — `SENSITIVE_NO_CACHE_HEADERS` (`Cache-Control: no-store...`, `Pragma: no-cache`, `Expires: 0`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow, noarchive`) applied to `/admin/forgot-password`, `/admin/reset-password`, `/admin/verify-email-change`, and `/admin/account`. Both `email-outbox` and `ai-indexing` scrub thrown errors via `redactSecretsInText()`. |
| **M4** | Cron scheduler compatibility (`GET` + `POST` parity) | `src/app/api/cron/email-outbox/route.ts`, `src/app/api/cron/ai-indexing/route.ts`, `src/app/api/cron/publish-scheduled/route.ts` | **VERIFIED** — All three endpoints delegate `GET` (Vercel Cron) and `POST` (manual/external scheduler) to shared handlers enforcing identical timing-safe `verifyCronBearerSecret()` checks. |

---

## 4. Environment, Secret & Credential Readiness

### 4.1 Local `.env*` File Matrix (Zero Secret Values Disclosed)

| File | Exists | Keys Count | `DATABASE_URL` | `REHEARSAL_DATABASE_URL` | Matches Prod Host (`ep-bitter-haze`) | Notes |
|---|---|---|---|---|---|---|
| `.env` | Yes | `61` | Present (`183` chars) | Missing | **YES (`True`)** | Contains historical production host `DATABASE_URL`, SMTP, Cloudinary, Gemini, `CRON_SECRET`, `RATE_LIMIT_SALT`. Must be quarantined/cleaned up on developer workstation. |
| `.env.local` | Yes | `34` | Present (`148` chars) | Missing | No (`False`) | Contains non-prod `DATABASE_URL`, `SITE_URL`, `APP_URL`, `RATE_LIMIT_SALT` (47 chars), Gemini/AI keys, inquiry flags. Missing `CRON_SECRET`, `SMTP_*`, `CLOUDINARY_*`, `DIRECT_URL`. |
| `.env.rehearsal` | **No** | `0` | Missing | Missing | No (`False`) | **Must be created by operator before live rehearsal.** |
| `.env.development` | No | `0` | Missing | Missing | No (`False`) | Absent (optional; `.env.local` covers local dev). |
| `.env.production` | No | `0` | Missing | Missing | No (`False`) | Expected absent locally; production secrets belong in Vercel Production env store only. |
| `.env.example` | Yes (Tracked) | `82` | Template placeholder | Template placeholder | No (`False`) | Clean template reference. |

### 4.2 Code & History Secret Hygiene Audit
- **Code/Docs Scan (`src/`, `scripts/`, `tests/`, `.env.example`, `docs/`):** Zero real secrets detected. All pattern matches were confirmed to be:
  - Forbidden-host blocklists (`scripts/phase8-safety-guard.ts`),
  - Guard assertions (`!rehearsalConnection.host.includes("ep-bitter-haze")` across test suites),
  - Synthetic masking fixtures (`npg_SecretPass99`, `AIzaSyFakeGeminiKey1234567890`, `AIzaSyD-sample_test_key_123456789` in unit tests), or
  - Historical incident documentation (`docs/reports/PHASE_8_9_5*` – `PHASE_8_9_8*`).
- **Git History Audit (`git log --all -S "npg_"`):** **`0` hits** across all commits.
- **Git History Host Reference (`git log --all -S "ep-bitter-haze"`):** Only commit `c9bdebe`, which introduced `FORBIDDEN_HOST_PATTERNS` in `scripts/phase8-safety-guard.ts`.
- **Session Auth Mechanism Observation:** `src/lib/auth/session.ts` uses CSPRNG opaque session tokens (`crypto.randomBytes(32)`) stored as SHA-256 hashes in PostgreSQL `AdminSession.tokenHash`, so no separate `ADMIN_AUTH_SECRET` variable is required or missing.

---

## 5. Migration Inventory & Controlled Execution Order

### 5.1 Full `prisma/migrations/` Inventory (16 Directories)

**Previously Applied Baseline (12 Migrations):**
1. `20261111000000_init`
2. `20261111001000_add_admin_auth`
3. `20261111002000_add_inquiry_management`
4. `20261111003000_add_email_outbox`
5. `20261114170000_add_inquiry_replies`
6. `20261114180000_harden_inquiry_replies`
7. `20261114193000_restrict_inquiry_reply_deletion`
8. `20261115220000_add_newsletter_subscriber_models`
9. `20261115223000_harden_newsletter_audit_and_retention`
10. `20261116203000_add_media_asset_model`
11. `20261117200000_add_journal_and_author_media_assets`
12. `20261118170000_add_journal_status`

**4 Pending Phase 8 / 8.9.7 Forward-Only Migrations (Exact Chronological Execution Order):**
13. `20261121000000_phase8_cms_architecture` — Creates enums (`ContentStatus`, `PerspectiveType`, `EventFormat`, `EventStatus`), CMS tables (`Perspective`, `PerspectiveTag`, `Program`, `ProgramEvent`, `SiteContent`, `SiteContentHistory`, `RedirectRule`), foreign keys, CHECK constraints, `check_site_content_history_immutable` trigger, and GIN FTS index `Perspective_fts_idx`.
14. `20261124230000_phase8_ai_foundation` — Enables `pgvector` extension (`CREATE EXTENSION IF NOT EXISTS vector`), creates AI enums (`AiEntityType`, `AiChunkStatus`, `AiTaskAction`, `AiTaskStatus`), tables (`AiContentChunk` with `vector(1536)`, `AiIndexingTask`, `AiInteractionLog`), and HNSW vector index.
15. `20261126000000_phase8_ai_gemini_alignment` — Clears legacy 1536-dim embeddings (marks existing rows `STALE` with `embedding = NULL`), alters `AiContentChunk.embedding` to `vector(768)` (`gemini-embedding-001`), sets `AiInteractionLog.provider` default to `'gemini'`, and recreates `ai_content_chunk_embedding_hnsw_idx`.
16. `20261130000000_phase897_admin_account_security` — Creates `AdminSecurityTokenType` (`PASSWORD_RESET`, `EMAIL_CHANGE`), `AdminSecurityToken` (`CASCADE` FK to `AdminUser`, unique `tokenHash`), and `AdminAuditLog` (`SET NULL` FK to `AdminUser`).

### 5.2 Migration Guard & Invocation Requirement
- `scripts/phase8-guarded-migrate.ts` calls `getVerifiedRehearsalDatabaseUrl()` (strictly requires `REHEARSAL_DATABASE_URL`, rejects `ep-bitter-haze*`, `ep-round-truth-be0spwqo`, `ep-rapid-art-beqq9j9s`, malformed URLs, or non-Neon hosts, with **zero fallback** to `DATABASE_URL` or `DIRECT_URL`), strips `DATABASE_URL`, injects the verified rehearsal URL, and spawns `npx prisma migrate deploy --schema=./prisma/schema.prisma`.
- **Important Invocation Note:** `scripts/phase8-guarded-migrate.ts` calls `getVerifiedRehearsalDatabaseUrl()` rather than `establishRehearsalDatabaseEnv()`, so it does **not** auto-load `.env.rehearsal`. It must be invoked via `npx tsx --env-file=.env.rehearsal scripts/phase8-guarded-migrate.ts` (Node v24 native `--env-file` or `tsx --env-file`) or with `REHEARSAL_DATABASE_URL` already exported in the shell.
- **No build/runtime migration coupling:** Confirmed `package.json` `"build"` runs only `prisma generate && next build`.
- **Seeders Available:**
  - `prisma/seed.ts` (`npm run db:seed`) provisions an initial `SUPER_ADMIN` using `ADMIN_BOOTSTRAP_NAME`, `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD` (safe idempotent lookup by normalized email).
  - `scripts/seed-site-content.ts` seeds `SiteContent` CMS sections safely using `getVerifiedRehearsalDatabaseUrl()` (also requires `--env-file=.env.rehearsal` or exported `REHEARSAL_DATABASE_URL`).

---

## 6. Complete Database & Test-Suite Inventory (67 Files)

All `67` `.ts` files under `tests/` were inventoried and classified cleanly:
- **6** Offline Unit / Source-Audit Suites (`0` DB connections needed)
- **61** Rehearsal-Guarded DB Suites (**28** via `establishRehearsalDatabaseEnv()` which auto-loads `.env.rehearsal` + non-DB keys from `.env.local`; **33** via `getVerifiedRehearsalDatabaseUrl()` which require `--env-file=.env.rehearsal` or exported `REHEARSAL_DATABASE_URL`)
- **0** Unguarded DB Suites

### 6.1 Offline Suites (6 Suites — Safe Anytime)
| Suite | Target / Scope | Assertions |
|---|---|---|
| `tests/phase8-guard-launcher-suite.ts` | Safety guards, URL masking, lossless normalization, `.env.rehearsal` isolation | `26` |
| `tests/phase8-env-secrets-suite.ts` | Secret/entropy checks, DB URL validation, `validateServerEnv`, redaction, cron auth | `9` |
| `tests/phase8-ai-assistant-ui-suite.ts` | SSE client, payload builder, URL sanitization, abort/429/503 handling | `5` |
| `tests/phase8-ai-provider-suite.ts` | Provider adapter contracts, error mapping, L2 norm, no paid fallback, masking | `12` |
| `tests/phase8-9-7-admin-account-security-suite.ts` | Account security/recovery services, CSRF/401/405 HTTP checks, rollback on outbox error | `11` |
| `tests/phase8-9-9-medium-remediation-suite.ts` | M1 instrumentation, M2 fragment redirect, M3 headers & redaction, M4 cron GET/POST parity | `4` |

### 6.2 Auto-Loaded DB Rehearsal Suites — `establishRehearsalDatabaseEnv()` (28 Suites)

| Suite | Live External API? | Admin / Seed Dependency | Special Cleanup Behavior |
|---|---|---|---|
| `phase6-1-1-hardening-suite.ts` | No | Self-contained | Deletes all `RateLimitRecord` rows (`keyHash != ""`) on target DB |
| `phase6-1-subscriber-suite.ts` | No | Self-contained | Deletes all `RateLimitRecord` rows (`keyHash != ""`) on target DB |
| `phase6-2-1-hardening-suite.ts` | No | Self-contained | Deletes all `RateLimitRecord` rows (`keyHash != ""`) on target DB |
| `phase6-2-verification-suite.ts` | No (uses mocked/outbox checks) | Self-contained | Deletes all `RateLimitRecord` rows (`keyHash != ""`) on target DB |
| `phase6-3-4-subscribers-suite.ts` | No | Queries `adminUser` | Deletes all `RateLimitRecord` rows (`keyHash != ""`) on target DB |
| `phase6-4-1-audit-suite.ts` | No | Self-contained | Deletes all `RateLimitRecord` rows (`keyHash != ""`) on target DB |
| `phase7-2-2-1-edge-case-suite.ts` | Cloudinary *(when verifying asset flows)* | Queries/uses `adminUser` | Scoped synthetic record cleanup |
| `phase7-2-5-reconciliation-suite.ts` | Cloudinary *(when verifying reconciliation)* | Queries/uses `adminUser` | Scoped synthetic record cleanup |
| `phase7-2-upload-registration-suite.ts` | Cloudinary | Queries/uses `adminUser` | Scoped synthetic record cleanup |
| `phase7-3-1-media-catalog-suite.ts` | Cloudinary config refs | Queries/uses `adminUser` | Scoped synthetic record cleanup |
| `phase7-3-3-media-selector-suite.ts` | Cloudinary config refs | Queries/uses `adminUser` | Scoped synthetic record cleanup |
| `phase7-3-4-reconciliation-dashboard-suite.ts` | Cloudinary *(if configured)* | Queries/uses `adminUser` | Time-bounded `RateLimitRecord` cleanup |
| `phase7-3-5-1-api-hardening-suite.ts` | No (config refs) | Queries/uses `adminUser` | Scoped synthetic record cleanup |
| `phase7-3-5-2-journal-status-suite.ts` | No (config refs) | Queries/uses `adminUser` | Scoped synthetic record cleanup |
| `phase7-3-5-3-1-authors-cms-suite.ts` | No (config refs) | Queries/uses `adminUser` | Scoped synthetic record cleanup |
| `phase7-3-5-4-journal-admin-cms-suite.ts` | No (config refs) | Queries/uses `adminUser` | Scoped synthetic record cleanup |
| `phase8-ai-editorial-live-model-suite.ts` | **Gemini Live API** | Creates/cleans fixtures | Run strictly against isolated rehearsal DB with approved quota |
| `phase8-ai-editorial-suite.ts` | Mock/adapter + DB | Queries/uses `adminUser` | Time-bounded `RateLimitRecord` cleanup |
| `phase8-ai-editorial-ui-suite.ts` | Adapter/contract checks | Queries/uses `adminUser` | Scoped synthetic record cleanup |
| `phase8-ai-live-gemini-suite.ts` | **Gemini Live API** | Queries/uses `adminUser` | Run strictly with approved Gemini rehearsal quota |
| `phase8-ai-live-rag-suite.ts` | **Gemini Live API** | Queries/uses `adminUser` | Run strictly with approved Gemini rehearsal quota |
| `phase8-ai-model-benchmark-suite.ts` | **Gemini Live API** | Queries fixtures | Run strictly with approved Gemini rehearsal quota |
| `phase8-ai-p881-remediation-suite.ts` | Mock/config + DB | Queries/uses `adminUser` | Clears `RateLimitRecord` rows |
| `phase8-ai-public-assistant-suite.ts` | Mock/adapter + DB | Queries/uses `adminUser` | Time-bounded `RateLimitRecord` cleanup |
| `phase8-ai-retrieval-suite.ts` | No (deterministic vectors) | Queries/uses `adminUser` | Scoped synthetic vector cleanup |
| `phase8-ai-security-audit-suite.ts` | No | Queries/uses `adminUser` | Time-bounded `RateLimitRecord` cleanup |
| `phase8-ai-security-eval-suite.ts` | Deterministic/AI eval refs | Scoped | Time-bounded `RateLimitRecord` cleanup |
| `phase8-ai-stabilization-qa-suite.ts` | Comprehensive AI QA | Scoped | Clears `RateLimitRecord` rows |

### 6.3 Explicit-Env DB Rehearsal Suites — `getVerifiedRehearsalDatabaseUrl()` (33 Suites)

All 33 require `--env-file=.env.rehearsal` or exported `REHEARSAL_DATABASE_URL`:
- **Utility / Preflight (2):** `check-test-pubs.ts`, `preflight-test-db.ts`
- **Phase 5 Outbox & Inquiry Suites (12):** `phase5-2-3-1-suite.ts`, `phase5-2-3-2-suite.ts`, `phase5-2-3-3-suite.ts`, `phase5-2-3-api-security.ts`, `phase5-2-3-reliability.ts`, `phase5-3-1-1-suite.ts`, `phase5-3-1-2-suite.ts`, `phase5-3-1-3-suite.ts`, `phase5-3-1-4-suite.ts`, `phase5-3-1-5-suite.ts`, `phase5-3-1-concurrency-suite.ts`, `phase5-3-suite.ts` *(Mostly require seeded/existing `AdminUser`; `phase5-2-3-3-suite.ts` includes SMTP config checks)*
- **Phase 7 Media & Cloudinary Suites (9):** `phase7-1-cloudinary-suite.ts` *(Live Cloudinary)*, `phase7-1-live-verification.ts` *(Live Cloudinary)*, `phase7-2-3-1-concurrency-deletion-suite.ts` *(Cloudinary)*, `phase7-2-3-1-consistency-audit.ts`, `phase7-2-3-association-suite.ts` *(Cloudinary)*, `phase7-2-3-preflight.ts`, `phase7-2-4-associations-suite.ts` *(Cloudinary)*, `phase7-2-4-consistency-audit.ts`, `phase7-2-live-verification.ts`
- **Phase 8 Core & SEO Suites (10):** `phase8-database-constraints-suite.ts` *(tests immutability triggers using synthetic `DELETE FROM` on test IDs)*, `phase8-perspectives-backend-suite.ts`, `phase8-perspectives-dashboard-suite.ts`, `phase8-perspectives-public-suite.ts`, `phase8-programs-admin-suite.ts`, `phase8-programs-backend-suite.ts`, `phase8-programs-public-suite.ts`, `phase8-seo-integrity-suite.ts`, `phase8-seo-suite.ts`, `phase8-site-content-suite.ts` *(tests `SiteContentHistory` immutability)*

---

## 7. SMTP & Admin Account Security Rehearsal Plan

All Phase 8.9.7 account recovery paths can be rehearsed end-to-end against the isolated rehearsal DB **without exposing real admin accounts**, provided an isolated test SMTP inbox (e.g., `SMTP_TEST_RECIPIENT` or Mailtrap/test sandbox) is used:

1. **Bootstrap Isolated Rehearsal Test Admin:** Create or verify a dedicated rehearsal test `AdminUser` (e.g., `rehearsal-admin@aipp-test.org`) and an uninvolved `AdminUser` (or suspended test account) — never trigger recovery against real institutional personnel emails unless explicitly intended.
2. **Forgot Password (`POST /api/auth/forgot-password` + `AdminSecurityToken`):**
   - Submit valid rehearsal admin email -> verify HTTP `200` generic response, `AdminSecurityToken` (`type='PASSWORD_RESET'`, SHA-256 `tokenHash`, `expiresAt`), `EmailOutbox` row queued with `CANONICAL SITE_URL` reset link (`/admin/reset-password#token=...`), and `AdminAuditLog` entry.
   - Trigger `/api/cron/email-outbox` (via `POST` or `GET` with `Authorization: Bearer <CRON_SECRET>`) -> verify test inbox receives email with no leakage in HTTP response or logs.
   - Repeat with unknown email and suspended admin -> verify identical generic HTTP `200`, zero new tokens/emails.
3. **Reset Password (`POST /api/auth/reset-password`):**
   - Complete password reset via `/admin/reset-password#token=<hex>` -> confirm `AdminUser.passwordHash` updated, `AdminSecurityToken.usedAt` populated, all existing `AdminSession` rows revoked, and confirmation alert queued cleanly. Replay same token -> confirm `400/410` failure.
4. **Change Password (`POST /api/auth/change-password` on `/admin/account`):**
   - Authenticate, verify current password enforcement, update hash, confirm active sessions revoked cleanly and redirect to `/admin/login?notice=password_changed`.
5. **Email Change & Re-Authentication Verification Flow (`/admin/account` -> `/admin/login?from=/admin/verify-email-change#token=...` -> `/admin/verify-email-change`):**
   - Initiate email change from `/admin/account` -> verify pending email is isolated in `AdminSecurityToken.pendingEmail` (`AdminUser.email` remains unchanged until verified!).
   - Sign out or open `/admin/verify-email-change#token=<hex>` while unauthenticated -> verify `adminLayoutGuard` redirects to `/admin/login?from=%2Fadmin%2Fverify-email-change#token=<hex>`.
   - Sign in on `/admin/login` -> verify **M2 fix** redirects cleanly back to `/admin/verify-email-change#token=<hex>` (fragment preserved only for `/admin/verify-email-change`) and strips the hash via `history.replaceState` after extraction.
   - Confirm verification -> verify `AdminUser.email` updates, active sessions revoke, duplicate email attempts fail generically without notifying target, and headers on `/admin/forgot-password`, `/admin/reset-password`, `/admin/verify-email-change`, and `/admin/account` return `no-store`, `no-referrer`, and `noindex`.

---

## 8. Cron & Scheduler Readiness

Direct inspection of `e:\coding\aipp\` established:
- **`vercel.json` does NOT currently exist** in the repository root. Native Vercel Cron schedules are not yet committed or provisioned in code.
- **Supported HTTP Methods & Auth Parity (`M4` verified):**
  - `GET` & `POST` `/api/cron/email-outbox` — Protected by `verifyCronBearerSecret(request, "CRON_SECRET")` (`>= 32`-char strong secret). Supports `batchSize` (1–50) and `maxSeconds` (5–55). Redacts worker errors via `redactSecretsInText()`. Returns `Cache-Control: private, no-store, no-cache, must-revalidate`.
  - `GET` & `POST` `/api/cron/ai-indexing` — Checks `AI_INDEXING_ENABLED`, then enforces `verifyCronBearerSecret(request, "AI_INDEXING_CRON_SECRET")`. Redacts errors via `redactSecretsInText()`.
  - `GET` & `POST` `/api/cron/publish-scheduled` — Enforces `verifyCronBearerSecret(request, "CRON_SECRET")`. Supports `limit` (1–50).
- **Important Deployment Consideration:** Vercel Hobby accounts allow only **once-daily** cron jobs; more frequent delivery of queued admin security emails (`/api/cron/email-outbox`) or scheduled perspectives (`/api/cron/publish-scheduled`) requires either Vercel Pro or an external authenticated HTTPS scheduler (e.g., GitHub Actions cron or external uptime/worker scheduler sending `POST` with `Authorization: Bearer <secret>`).

---

## 9. Live Browser QA Checklist for Controlled Rehearsal

During live rehearsal (`next build && next start` or isolated Preview deployment backed by rehearsal DB), verify cleanly at desktop (`1440px`) and mobile (`390px`):
1. **Public Pages:** `/`, `/about`, `/what-we-offer`, `/research`, `/perspectives`, `/programs`, `/events`, `/contact`, `/robots.txt`, `/sitemap.xml` — zero console errors, HTTP 500s, broken images, or horizontal overflow.
2. **Public AI Assistant Widget:** Open assistant, send a domain query, confirm SSE token streaming works, citations link strictly to safe local/approved URLs, and 429/abort UI states handle gracefully.
3. **Admin Auth & Account Security Recovery Flow:** `/admin/login`, `/admin/forgot-password`, `/admin/reset-password`, `/admin/account`, `/admin/verify-email-change` — verify response headers (`Cache-Control: no-store...`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow, noarchive`), verify M2 `#token=` preservation after `/admin/login` redirect, and confirm zero secret tokens appear in server logs or page source.
4. **Admin Editorial & CMS Workspaces:** `/admin` dashboard, `/admin/perspectives`, `/admin/programs`, `/admin/events`, `/admin/site-content`, `/admin/media`, `/admin/email` (and AI Editorial Copilot drawer/endpoints).
5. **Security Header Audit:** Confirm CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `HSTS` present across pages, with tightened `no-store` / `no-referrer` / `noindex` overrides on `/newsletter/*`, `/api/newsletter/*`, and the four admin account security/recovery routes.

---

## 10. Offline Technical Verification Results (Observed After All Prior Phases)

Every offline check was executed cleanly in Phase 8.9.10 with zero file edits:

| Verification Check | Command | Exit Code | Result Summary |
|---|---|---|---|
| Prisma Schema Validation | `npx prisma validate` | `0` | Schema at `prisma\schema.prisma` valid |
| Prisma Client Generation | `npx prisma generate` | `0` | Prisma Client v6.4.0 generated cleanly |
| Git Whitespace / Patch Check | `git diff --check` | `0` | Clean (0 whitespace errors) |
| TypeScript Typecheck | `npx tsc --noEmit` | `0` | Clean (0 TS errors) |
| App & Scripts ESLint | `npm run lint` | `0` | `0` errors, `219` non-blocking warnings |
| Tests ESLint | `npx eslint tests` | `0` | `0` errors, `87` non-blocking warnings |
| Suite 1 (Safety Guard & Env Isolation) | `npx tsx tests/phase8-guard-launcher-suite.ts` | `0` | `26 passed, 0 failed` |
| Suite 2 (Secrets & Env Validation) | `npx tsx tests/phase8-env-secrets-suite.ts` | `0` | `9/9 PASSED` |
| Suite 3 (Public AI Assistant UI & SSE) | `npx tsx tests/phase8-ai-assistant-ui-suite.ts` | `0` | `5/5 PASSED` |
| Suite 4 (AI Provider Foundation) | `npx tsx tests/phase8-ai-provider-suite.ts` | `0` | `12/12 PASSED` |
| Suite 5 (Admin Account Security) | `npx tsx tests/phase8-9-7-admin-account-security-suite.ts` | `0` | `11/11 PASSED` |
| Suite 6 (M1–M4 Regression Suite) | `npx tsx tests/phase8-9-9-medium-remediation-suite.ts` | `0` | `4/4 PASSED` |
| **Total Offline Test Assertions** | **6 offline suites** | **`0`** | **`67 / 67 PASSED (0 failed)`** |

---

## 11. Classified Findings

### BLOCKER (For Live Rehearsal Execution Today)
- **B1 — Missing `.env.rehearsal` / `REHEARSAL_DATABASE_URL`:** `.env.rehearsal` does not exist on disk and `REHEARSAL_DATABASE_URL` is absent in `.env` and `.env.local`. All 61 DB-backed suites and `scripts/phase8-guarded-migrate.ts` are intentionally blocked from connecting until an isolated Neon rehearsal branch is provisioned.
- **B2 — Production Host (`ep-bitter-haze`) Still Present in Local `.env`:** Local `.env` still contains a `DATABASE_URL` targeting `ep-bitter-haze` alongside production-era SMTP/Cloudinary/Gemini credentials. Remove or quarantine local production credentials before any rehearsal test run or local runtime session.

### HIGH
- **None in source code, migrations, or test guards.**

### MEDIUM
- **None remaining** (`M1`–`M4` from Phase 8.9.8 verified resolved cleanly).

### LOW
- **L1 — `publish-scheduled` cron error logging & route dynamic export:** `src/app/api/cron/publish-scheduled/route.ts` logs caught errors via `console.error(..., error)` without `redactSecretsInText()` and lacks explicit `export const dynamic = "force-dynamic"` (unlike `email-outbox` and `ai-indexing`, though reading `request.headers` forces dynamic evaluation in Next.js App Router). Safe for rehearsal; worth aligning before release commit.
- **L2 — Guarded scripts requiring explicit CLI env loading:** `scripts/phase8-guarded-migrate.ts`, `scripts/seed-site-content.ts`, and `33` DB-backed `tests/` files call `getVerifiedRehearsalDatabaseUrl()` without calling `establishRehearsalDatabaseEnv()`, so running them without `--env-file=.env.rehearsal` or an exported `REHEARSAL_DATABASE_URL` will exit cleanly with a guard error.
- **L3 — ESLint unused-import/hook warnings:** `219` app warnings and `87` test warnings remain non-blocking cleanup candidates.

### INFORMATIONAL
- **I1 — Destructive cleanup scope inside isolated suites:** Eight `phase6-*` / `phase8-ai-*` suites execute `rateLimitRecord.deleteMany` across the target DB, and constraint suites test triggers using `DELETE FROM` on synthetic test IDs. Safe exclusively against an isolated Neon rehearsal branch.
- **I2 — No `vercel.json` cron schedule in repo:** Scheduling must be added via `vercel.json` or an external authenticated scheduler prior to production cutover.

### OPERATOR CONFIRMATION REQUIRED
1. Confirm historical production credentials previously exposed locally or in earlier test files (`DATABASE_URL` on `ep-bitter-haze`, SMTP password, Cloudinary secret, Gemini API key, `CRON_SECRET`, `RATE_LIMIT_SALT`) have been rotated cleanly in Neon / Brevo / Cloudinary / Google AI Studio / Vercel.
2. Confirm isolated rehearsal targets for external APIs: dedicated Neon rehearsal branch + isolated `SMTP_TEST_RECIPIENT` / sandbox inbox + rehearsal Cloudinary folder/credentials + approved Gemini quota.
3. Confirm Vercel Preview vs Production environment variable separation (and choice of Vercel Pro Cron vs external scheduler cadence for `/api/cron/email-outbox`, `/api/cron/publish-scheduled`, `/api/cron/ai-indexing`).

---

## 12. Manual Operator Actions Required Before Next Phase

1. **Create an isolated Neon rehearsal branch** (branched from current production schema/snapshot) and verify its `branchName`, `parentBranchName`, `branchId`, and `projectId` are distinct from `ep-bitter-haze*`, `ep-round-truth-be0spwqo`, and `ep-rapid-art-beqq9j9s`.
2. **Quarantine / clear production credentials in local `.env`**, replacing `.env` or removing production `DATABASE_URL` from developer disk.
3. **Create `.env.rehearsal` (untracked / gitignored)** containing:
   - `REHEARSAL_DATABASE_URL="postgresql://...sslmode=require"` (isolated rehearsal branch only),
   - Optional branch verification metadata (`REHEARSAL_BRANCH_NAME`, `REHEARSAL_PARENT_BRANCH_NAME`, `REHEARSAL_BRANCH_ID`, `REHEARSAL_PROJECT_ID`),
   - Strong `>= 32`-char rehearsal-only `CRON_SECRET`, `AI_INDEXING_CRON_SECRET`, and `RATE_LIMIT_SALT`,
   - Rehearsal `SITE_URL` / `APP_URL`, sandbox SMTP credentials + `SMTP_TEST_RECIPIENT`, rehearsal Cloudinary credentials, and `GEMINI_API_KEY`.

---

## 13. Approved Rehearsal Execution Runbook (Execute After Operator Actions Only)

> **Safety Gate:** Execute these steps strictly after `.env.rehearsal` points exclusively to the verified isolated Neon rehearsal branch and local `.env` no longer points at production.

### Step A — Confirm Pending Migration Status on Rehearsal Only
```powershell
# Inspect migration status using REHEARSAL_DATABASE_URL explicitly (verify host is NOT ep-bitter-haze)
npx tsx --env-file=.env.rehearsal -e "import { getVerifiedRehearsalDatabaseUrl, maskConnectionUrl } from './scripts/phase8-safety-guard'; const c = getVerifiedRehearsalDatabaseUrl(); console.log('REHEARSAL_TARGET:', c.host, maskConnectionUrl(c.url));"
```

### Step B — Apply the 4 Pending Migrations via Guarded Launcher
```powershell
npx tsx --env-file=.env.rehearsal scripts/phase8-guarded-migrate.ts
```

### Step C — Verify Bootstrap Admin & Site Content Seeding (Rehearsal Only)
```powershell
# Only if the rehearsal branch lacks an initial test admin user:
# Set ADMIN_BOOTSTRAP_NAME, ADMIN_BOOTSTRAP_EMAIL, ADMIN_BOOTSTRAP_PASSWORD in .env.rehearsal (test values only)
npx tsx --env-file=.env.rehearsal prisma/seed.ts
npx tsx --env-file=.env.rehearsal scripts/seed-site-content.ts
```

### Step D — Execute Database-Backed Test Suites in Staged Order
```powershell
# Stage 1: Preflight & Schema/Trigger Constraints
npx tsx --env-file=.env.rehearsal tests/preflight-test-db.ts
npx tsx --env-file=.env.rehearsal tests/phase8-database-constraints-suite.ts

# Stage 2: Phase 5 Email Outbox & Phase 6 Newsletter/Audit Suites
npx tsx --env-file=.env.rehearsal tests/phase5-2-3-1-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase5-2-3-2-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase5-2-3-3-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase5-2-3-api-security.ts
npx tsx --env-file=.env.rehearsal tests/phase5-2-3-reliability.ts
npx tsx --env-file=.env.rehearsal tests/phase5-3-1-1-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase5-3-1-2-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase5-3-1-3-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase5-3-1-4-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase5-3-1-5-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase5-3-1-concurrency-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase5-3-suite.ts
npx tsx tests/phase6-1-1-hardening-suite.ts
npx tsx tests/phase6-1-subscriber-suite.ts
npx tsx tests/phase6-2-1-hardening-suite.ts
npx tsx tests/phase6-2-verification-suite.ts
npx tsx tests/phase6-3-4-subscribers-suite.ts
npx tsx tests/phase6-4-1-audit-suite.ts

# Stage 3: Phase 7 Media & Journal CMS Suites
npx tsx --env-file=.env.rehearsal tests/phase7-2-3-preflight.ts
npx tsx --env-file=.env.rehearsal tests/phase7-1-cloudinary-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase7-2-3-1-consistency-audit.ts
npx tsx --env-file=.env.rehearsal tests/phase7-2-4-consistency-audit.ts
npx tsx tests/phase7-3-5-1-api-hardening-suite.ts
npx tsx tests/phase7-3-5-2-journal-status-suite.ts
npx tsx tests/phase7-3-5-3-1-authors-cms-suite.ts
npx tsx tests/phase7-3-5-4-journal-admin-cms-suite.ts

# Stage 4: Phase 8 Core CMS, SEO, AI Deterministic Suites
npx tsx --env-file=.env.rehearsal tests/phase8-perspectives-backend-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase8-perspectives-dashboard-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase8-perspectives-public-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase8-programs-admin-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase8-programs-backend-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase8-programs-public-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase8-site-content-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase8-seo-suite.ts
npx tsx --env-file=.env.rehearsal tests/phase8-seo-integrity-suite.ts
npx tsx tests/phase8-ai-retrieval-suite.ts
npx tsx tests/phase8-ai-security-audit-suite.ts
npx tsx tests/phase8-ai-editorial-suite.ts
npx tsx tests/phase8-ai-editorial-ui-suite.ts
npx tsx tests/phase8-ai-public-assistant-suite.ts
npx tsx tests/phase8-ai-p881-remediation-suite.ts
npx tsx tests/phase8-ai-security-eval-suite.ts
npx tsx tests/phase8-ai-stabilization-qa-suite.ts

# Stage 5: Live Gemini AI & Vector Indexing Rehearsal (Quota-Approved Rehearsal Only)
npx tsx --env-file=.env.rehearsal scripts/phase8-ai-index-rehearsal.ts --dry-run
npx tsx --env-file=.env.rehearsal scripts/phase8-ai-index-rehearsal.ts --apply --limit=10
npx tsx tests/phase8-ai-live-gemini-suite.ts
npx tsx tests/phase8-ai-live-rag-suite.ts
npx tsx tests/phase8-ai-editorial-live-model-suite.ts
```

### Step E — Production Build, Instrumentation Startup & Live Browser + Cron Verification
```powershell
npm run build
# Start rehearsal server pointing DATABASE_URL explicitly to verified REHEARSAL_DATABASE_URL and verify:
# 1) src/instrumentation.ts validateServerEnv() passes startup with zero fatal errors
# 2) Public + Admin Browser QA checklist (Section 9)
# 3) Authenticated POST & GET checks against /api/cron/email-outbox, /api/cron/publish-scheduled, /api/cron/ai-indexing
# 4) Account recovery workflow verification (Section 7) against isolated test recipient
```

---

## 14. Final Readiness Decision

- **Repository & Codebase Readiness:** **PASS** (`tsc`, `lint`, `eslint tests`, `prisma validate`, `prisma generate`, `git diff --check`, and `67/67` offline tests passing; Phase 8.9.9 `M1`–`M4` verified).
- **Controlled Rehearsal Readiness Gate:** **`READY WITH OPERATOR ACTIONS REQUIRED`** — Complete Operator Actions #1–#3 (isolated Neon `.env.rehearsal` branch + local `.env` prod-host cleanup + credential rotation confirmation) and proceed into the Section 13 rehearsal runbook.

