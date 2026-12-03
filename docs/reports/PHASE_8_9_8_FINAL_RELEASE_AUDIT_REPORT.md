# AIPP Phase 8.9.8: Final Release Audit & Production Readiness Assessment

**Audit Verdict:** **`READY FOR CONTROLLED REHEARSAL`**  
**Production Cutover Status:** **NOT YET CLEARED — PENDING CREDENTIAL ROTATION, ENVIRONMENT CONFIRMATIONS, MIGRATION EXECUTION, & MEDIUM-FINDING MITIGATIONS**  
**Audit Date:** 2026-11-30  
**Auditor Mode:** Strictly Read-Only Independent Verification (Zero DB Connections, Zero Git Mutations, Zero Code Edits)

---

## 1. Executive Summary

An independent, end-to-end static, architectural, and offline test audit was performed across the AIPP Next.js (`release/v1.0.0`) codebase following Phase 8.9.7.x (Environment & Secrets Hardening) and Phase 8.9.7 (Admin Account Security & Recovery).

- **Critical / High Defects:** **`0` Critical**, **`0` High** security vulnerabilities were identified in source code, Prisma schema/migrations, RBAC enforcement, CSRF origin validation, token handling, or public AI retrieval boundaries.
- **Medium (`4`), Low (`3`), and Informational (`3`) Findings:** Identified real operational and edge-case gaps by inspecting actual source code rather than relying on prior phase reports—most notably: `validateServerEnv()` has no startup call site (M1), `/admin/login` drops URL `#token=` fragments after expired-session redirect from `/admin/verify-email-change` (M2), admin recovery HTML routes lack edge `no-referrer`/`no-store` headers in `next.config.ts` and `email-outbox/route.ts` lacks `redactSecretsInText` wrapping (M3), and no `vercel.json` or `GET` handler exists on two cron routes if Vercel Cron is used (M4).
- **Offline Verification:** `npx prisma validate`, `npx prisma generate`, `npx tsc --noEmit`, `npm run lint` (`0` errors, `219` warnings), `npx eslint tests` (`0` errors, `87` warnings), `git diff --check`, Git history secret scan (`0` `npg_` commits), and all `5` offline security test suites (`63` assertions total across guard, env/secrets, assistant UI, AI provider, and admin account security) passed cleanly.
- **Readiness Determination:** The repository is **`READY FOR CONTROLLED REHEARSAL`** (authorized schema migration, DB-backed suite verification, SMTP delivery test, and browser UI QA on an isolated Neon rehearsal branch) prior to production cutover.

---

## 2. Initial Branch, HEAD & Preflight Verification

- **Current Branch:** `release/v1.0.0`
- **Current HEAD Commit:** `c9bdebef307fda3f98f03a1c71a0df03f882e90c` (verified identical to expected original HEAD)
- **Phase 8.9.4 Commits Intact (`10` most recent verified):** Includes `c9bdebe`, `3dbee38`, `f53c4db`, `ba2161f`, `32d4ce8`, `4b2ed13`, `5fb5579`, `cdd19ec`, `729de6e`, and `f280e9d`.
- **Reports Confirmed Present:**
  - [`docs/reports/PHASE_8_9_6_FINAL_TEST_INTEGRITY_REPORT.md`](file:///e:/coding/aipp/docs/reports/PHASE_8_9_6_FINAL_TEST_INTEGRITY_REPORT.md)
  - [`docs/reports/PHASE_8_9_7_X_ENVIRONMENT_SECRETS_HARDENING_REPORT.md`](file:///e:/coding/aipp/docs/reports/PHASE_8_9_7_X_ENVIRONMENT_SECRETS_HARDENING_REPORT.md)
  - [`docs/reports/PHASE_8_9_7_ADMIN_ACCOUNT_SECURITY_REPORT.md`](file:///e:/coding/aipp/docs/reports/PHASE_8_9_7_ADMIN_ACCOUNT_SECURITY_REPORT.md)
  - [`docs/security/ENVIRONMENT_AND_SECRETS_MANAGEMENT.md`](file:///e:/coding/aipp/docs/security/ENVIRONMENT_AND_SECRETS_MANAGEMENT.md)
- **Working Tree Inventory (`git status --short --untracked-files=all`):**
  - `16` modified tracked files (`.env.example`, `.gitignore`, `prisma/schema.prisma`, `scripts/phase8-ai-index-rehearsal.ts`, `scripts/phase8-safety-guard.ts`, `src/app/admin/login/page.tsx`, `src/app/api/cron/{ai-indexing,email-outbox,publish-scheduled}/route.ts`, `src/app/api/redirects/resolve/route.ts`, `src/components/admin/{AdminSidebar,AdminTopNav}.tsx`, `src/lib/ai/config/env.ts`, `src/lib/auth/{adminLayoutGuard,rate-limiter}.ts`, `src/lib/validations/auth.ts`).
  - `66` files in `tests/` (all `64` original suites + `phase8-env-secrets-suite.ts` + `phase8-9-7-admin-account-security-suite.ts`).
  - `18` previously preserved excluded entries (`.agents/skills/frontend-design/*` [`2`], `docs/admin-*.png` [`10`], `scripts/create-test-admin-session.ts`, `scripts/phase8-cleanup-ephemeral.ts`, `scripts/seed-sample-*.ts` [`3`], `scripts/set-rehearsal-env.ts`).
  - Phase 8.9.7 / 8.9.7.x untracked runtime/migration/report additions cleanly present on disk and uncommitted.

---

## 3. Scope of Inspection

Independently reviewed live source files across:
- Environment & security guardrails (`.gitignore`, `.env.example`, `src/lib/config/env.ts`, `src/lib/ai/config/env.ts`, `scripts/phase8-safety-guard.ts`, `scripts/phase8-guarded-migrate.ts`, `scripts/set-rehearsal-env.ts`, `scripts/switch-env.ts`, `next.config.ts`)
- Admin auth, sessions, CSRF, RBAC, rate-limiting & account recovery (`src/lib/auth/*`, `src/lib/validations/auth.ts`, `src/app/api/auth/*`, `src/lib/email/templates/admin-account-security.ts`)
- Database schema & all `16` migration directories (`prisma/schema.prisma`, `prisma/migrations/*`)
- All `28` admin API route handlers and all non-admin API routes (`src/app/api/**/*`)
- SMTP outbox, config & cron workers (`src/lib/email/*`, `src/app/api/cron/*`)
- AI RAG retrieval, chunk verification, provider registry, LangSmith redaction, & editorial service (`src/lib/ai/**/*`)
- Public SEO & layout (`src/app/layout.tsx`, `src/app/sitemap.ts`, `src/app/robots.ts`, `src/lib/seo/siteUrl.ts`, `src/proxy.ts`)
- Admin UI & new recovery/account pages (`src/app/admin/**/*`, `src/components/admin/**/*`)
- All `66` files in `tests/`

---

## 4. Phase 8.9.7.x Environment Security Audit

| Control Area | Verification Outcome | Evidence & Notes |
| :--- | :---: | :--- |
| `.gitignore` protection | **PASS** | Explicitly ignores `.env`, `.env*`, `.env.local`, `.env.development`, `.env.rehearsal`, `.env.rehearsal.local`, `.env.test`, `.env.production`, `.env.*.local`, `*.key`, `*.p12`, `*.pfx`; whitelists `!.env.example`. `git ls-files ".env*"` returns `.env.example` only. |
| `.env.example` completeness | **PASS** | Contains placeholders only (`157` lines), covers all `61` `process.env.*` variables, removes default `NODE_ENV="production"`. |
| Client-bundle credential exposure | **PASS** | Only `NEXT_PUBLIC_APP_URL` appears in `NEXT_PUBLIC_*`. `src/lib/config/env.ts:1-3` throws if imported when `typeof window !== "undefined"`. Static scan confirmed `0` non-public `process.env` reads in `"use client"` components. |
| Server secret & URL validation helpers | **PASS** | `src/lib/config/env.ts` validates placeholder entropy, production `sslmode=require`, `CRON_SECRET` / `AI_INDEXING_CRON_SECRET` (`verifyCronBearerSecret` timing-safe), `RATE_LIMIT_SALT`, and skips strict runtime throws during `NEXT_PHASE=phase-production-build`. |
| Rehearsal isolation & zero prod fallback | **PASS (With Finding L1)** | `scripts/phase8-safety-guard.ts` denylists `ep-bitter-haze-beiikbcd`, `ep-bitter-haze`, `ep-round-truth-be0spwqo`, `ep-rapid-art-beqq9j9s`, enforces `postgresql://`/`postgres://`, and `establishRehearsalDatabaseEnv()` loads `.env.rehearsal` cleanly without reading `.env.local` DB keys. Zero `applyEnvLocalOverrides` / `loadEnvLocalSafely` fallbacks remain. **Finding L1:** Legacy ops scripts & older test suites still call `getVerifiedRehearsalDatabaseUrl()` (fails closed unless `REHEARSAL_DATABASE_URL` is exported into shell env). |
| Startup invocation of `validateServerEnv()` | **GAP (Finding M1)** | `validateServerEnv()` (`src/lib/config/env.ts:123`) has no startup caller (`src/instrumentation.ts` not configured); validation relies on lazy route-level calls (`verifyCronBearerSecret`, `getRateLimitSalt`, `getSiteUrl`). |

---

## 5. Phase 8.9.7 Admin Account Security Audit

- **Token Cryptographic & Lifecycle Security — PASS:**
  - `generateSecurityToken()` (`src/lib/auth/account-security.ts:43`) uses `crypto.randomBytes(32).toString("hex")` (256-bit entropy).
  - Only `SHA-256` digests (`hashSecurityToken`) are persisted in `AdminSecurityToken.tokenHash @unique`; zero raw tokens stored or logged.
  - 30-minute expiry (`SECURITY_TOKEN_TTL_MINUTES = 30`) enforced server-side.
  - Prior unconsumed tokens of the same type are revoked (`revokedAt = now`) on issuance.
  - Single-use consumption is enforced atomically via `updateMany({ where: { id, type, usedAt: null, revokedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } })`, preventing token replay and concurrent race double-spending.
- **Password & Session Security — PASS:**
  - Bcrypt cost `12` (`ADMIN_BCRYPT_COST = 12`) matches seeded/existing accounts (`$2[aby]$(10|11|12|13|14)$`).
  - `strongPasswordSchema` enforces `>=12` chars, `<=72` UTF-8 bytes, upper/lower/digit/symbol complexity, and confirmation matching.
  - Both password reset and password change revoke **all** active `AdminSession` rows inside the transaction, clear session cookies (`clearSessionCookie`), never auto-authenticate after reset, and enqueue security notices transactionally.
- **Email Change Security & Usability — PASS (With Finding M2):**
  - Active `AdminUser.email` remains untouched prior to verification (`pendingEmail` isolated on `AdminSecurityToken`).
  - Duplicate email requests are safely rejected (`400`, generic message) without revealing ownership or notifying the target account; uniqueness is also re-checked transactionally and catches `P2002`.
  - Verification requires authentication and strictly enforces `token.adminUserId === params.authenticatedAdminUserId` (`403 ACCOUNT_MISMATCH` without consuming token).
  - **Usability Gap (Finding M2):** When a session expires before clicking the verification link, `AdminLayout` redirects to `/admin/login?from=%2Fadmin%2Fverify-email-change`, and `login/page.tsx:54` (`router.push(from)`) drops the URL fragment `#token=...`. Ownership verification remains airtight and account recovery is still possible via re-clicking the email link while logged in or starting again from `/admin/account`.
- **RBAC Self-Scope & Browser Security — PASS (With Finding M3):**
  - All three roles (`SUPER_ADMIN`, `EDITOR`, `INQUIRY_MANAGER`) modify only `auth.user.id` derived strictly from DB-backed session cookie; no IDOR parameters exist.
  - Tokens travel in `#token=` URL fragments, are read once on mount and immediately cleared via `window.history.replaceState(...)`, never stored in localStorage/analytics, and all auth API responses set `Cache-Control: private, no-store...` and `Referrer-Policy: no-referrer`. (HTML page routes rely on `next.config.ts` — noted in **M3**.)

---

## 6. Database Schema & Migration Audit

Reviewed `prisma/schema.prisma` alongside all `16` migrations (`20261111000000_init` through `20261130000000_phase897_admin_account_security`):
- **Schema/SQL Alignment (`20261130000000_phase897_admin_account_security/migration.sql`):** Exact 1:1 parity with `schema.prisma` for `AdminSecurityTokenType`, `AdminSecurityToken`, `AdminAuditLog`, unique/composite indexes, `TIMESTAMPTZ(3)` columns, `ON DELETE CASCADE` on `AdminSecurityToken -> AdminUser`, and `ON DELETE SET NULL` on `AdminAuditLog -> AdminUser`. Zero modifications to historical migrations or destructive drops on existing production models.
- **Pending Phase 8 Migrations Inspected:**
  - `20261121000000_phase8_cms_architecture`
  - `20261124230000_phase8_ai_foundation`
  - `20261126000000_phase8_ai_gemini_alignment` (converts `AiContentChunk.embedding` from `vector(1536)` to `vector(768)` and recreates HNSW index)
  - `20261130000000_phase897_admin_account_security`
- **Rehearsal Verification Requirement:** Execution against Neon cannot be performed in this read-only audit; applying and verifying all pending migrations via `scripts/phase8-guarded-migrate.ts` & `phase8-verify-migration.ts` remains **MANDATORY** during controlled rehearsal.

---

## 7. Authentication, Authorization & API Security

- Audited all `28` routes under `src/app/api/admin/**` (`requireAdminAuth` or `handleEditorialRequest` -> `requireAdminAuth(..., "use_editorial_ai")`) and all public/auth/cron/resource mutation endpoints (`POST/PUT/PATCH/DELETE` check `validateRequestOrigin`, `requireAdminAuth`, `verifyCronBearerSecret`, Zod validation, and DB-backed `checkRateLimit`).
- Confirmed constant-time dummy hash check + 5-failure/15-min account lockout + IP lockout on `POST /api/auth/login`, timing-safe cron secret checks (`crypto.timingSafeEqual` with placeholder rejection >=32 chars) across all cron routes, explicit `405 Method Not Allowed` (`GET` rejection) on all 5 account security routes, and safe destination validation (`validateDestination`) in `src/proxy.ts` redirect handling.
- **Finding M4:** `vercel.json` is absent and `/api/cron/email-outbox` & `/api/cron/ai-indexing` export `POST` only (only `publish-scheduled` exports `GET`), requiring an external `POST` cron caller or `GET` handler if native Vercel Cron is used.

---

## 8. SMTP Outbox & AI Privacy Findings

- **SMTP Outbox (`src/lib/email/enqueue-service.ts`, `email-worker.ts`, `smtp-config.ts`, `templates/admin-account-security.ts`):**
  - Account-security emails enqueue strictly inside `db.$transaction` (`enqueueEmail(..., tx)`) with deterministic business idempotency keys (`admin-pwd-reset-req`, `admin-pwd-reset-done`, `admin-pwd-changed`, `admin-email-chg-verify`, `admin-email-chg-alert`, `admin-email-chg-done-old`, `admin-email-chg-done-new`).
  - Worker enforces `attemptCount`/`maxAttempts` backoff, stale-lock recovery, SMTP error redaction (`sanitizeErrorMessage`), canonical HTTPS links from `SITE_URL`, and zero plaintext password/token content.
  - Only gap: `/api/cron/email-outbox` HTTP 500 catch string omits `redactSecretsInText()` (**M3**).
- **AI Privacy & Provider Strategy (`src/lib/ai/**/*`, `/api/ai/assistant/chat`, `/api/admin/ai/editorial/*`):**
  - Vector retrieval (`searchContentChunksByVector`) queries `AiContentChunk` (`status = 'INDEXED'`) followed by secondary live PostgreSQL verification (`verifyContentChunks`) excluding unpublished/future-scheduled entities; `ContactInquiry`, `NewsletterSubscriber`, `AdminUser`, `AdminSession`, `AdminSecurityToken`, and `AdminAuditLog` are excluded from discovery (`indexing/sync.ts`).
  - Editorial AI endpoints (`httpHandler.ts`, `editorial/service.ts`) require `"use_editorial_ai"` permission, return draft JSON suggestions (`EDITORIAL_ADVISORY_NOTE`), and cannot auto-publish.
  - `providers/registry.ts` enforces configured free-first provider (`gemini`) with zero automatic fallback to paid OpenAI/Anthropic contracts.
  - `langsmith.ts` (`redactTraceString`) emits redacted metadata only when tracing is enabled and never stores prompts/transcripts or API keys.

---

## 9. UI, SEO & Infrastructure Observations

- Verified root metadata (`src/app/layout.tsx`), `sitemap.ts` (filters `PUBLISHED` statuses cleanly + falls back only for non-duplicate published static records), `robots.ts` (disallows `/admin`, `/api/admin`, `/newsletter/verify`, `/newsletter/unsubscribe`), `proxy.ts` (`x-admin-path` forwarding & 301/302 redirect handling), and persistent SPA `AdminShell`/`AdminSidebar`/`AdminTopNav` linking cleanly to `/admin/account` via Next.js `<Link>`.
- Verified `/admin/forgot-password`, `/admin/reset-password`, `/admin/account`, and `/admin/verify-email-change` implement client-side validation, password complexity feedback, loading spinners, generic success/error states, and zero token rendering in JSX.
- **Browser QA Status:** **PENDING CONTROLLED REHEARSAL** — live browser click-through QA was skipped strictly to comply with the no-database / read-only audit boundary.

---

## 10. Test Integrity & Verification Results

All `66` files in `tests/` were verified present and scanned (`0` real secret leaks; `3` synthetic mock-key matches strictly inside test fixtures). Safe offline verification ran after all prior phases cleanly:

| Check / Suite | Command | Result | Details |
| :--- | :--- | :---: | :--- |
| Prisma Schema Validation | `npx prisma validate` | **PASS** | Valid schema (`EXIT 0`) |
| Prisma Client Generation | `npx prisma generate` | **PASS** | Prisma Client v6.4.0 generated (`EXIT 0`) |
| TypeScript Check | `npx tsc --noEmit` | **PASS** | `0` diagnostics (`TSC_EXIT=0`) |
| App ESLint | `npm run lint` | **PASS** | `0` errors (`219` pre-existing warnings; `APP_LINT=0`) |
| Tests ESLint | `npx eslint tests` | **PASS** | `0` errors (`87` pre-existing warnings; `TESTS_LINT=0`) |
| Git Diff Whitespace Check | `git diff --check` | **PASS** | Clean (`DIFF_CHECK=0`) |
| Phase 8 Safety Guard Suite | `npx tsx tests/phase8-guard-launcher-suite.ts` | **PASS** | `26/26` passed (`0` DB connections) |
| Phase 8 Env & Secrets Suite | `npx tsx tests/phase8-env-secrets-suite.ts` | **PASS** | `9/9` passed (`0` client leaks, redaction, env rules) |
| Phase 8 Assistant UI Suite | `npx tsx tests/phase8-ai-assistant-ui-suite.ts` | **PASS** | `5/5` passed |
| Phase 8 AI Provider Suite | `npx tsx tests/phase8-ai-provider-suite.ts` | **PASS** | `12/12` passed |
| Phase 8.9.7 Account Security Suite | `npx tsx tests/phase8-9-7-admin-account-security-suite.ts` | **PASS** | `11/11` passed (mocked TX concurrency, wrong account `403`, replay, `GET -> 405`, CSRF `403`, unauth `401`, rate-limit `429`) |
| Live DB-Backed Test Suites (`61` suites) | Deferred to Controlled Rehearsal | **SKIPPED (Intentional)** | Explicitly skipped under read-only / no-DB audit boundary |

---

## 11. Git & Secret-Scan Results

- **Tracked `.env*` Files (`git ls-files ".env*"`):** Only `.env.example` tracked.
- **Git History Credential Scan (`git log --all -S "npg_"`):** `0` commits matched across entire repository history.
- **Git History Production Host Reference (`git log --all -S "ep-bitter-haze-beiikbcd"`):** Only commit `c9bdebe` (`scripts/phase8-safety-guard.ts` denylist `FORBIDDEN_HOST_PATTERNS`).
- **Workspace Test Suite Secret Scan (`66` files):** `0` real `npg_` or live provider keys; only `3` synthetic mock-string fixtures inside unit tests (`phase8-ai-provider-suite.ts`, `phase8-env-secrets-suite.ts`, `phase8-guard-launcher-suite.ts`).
- **Uncommitted Changes:** Phase 8.9.7.x and Phase 8.9.7 deliverables + `64` preserved tests + `18` preserved excluded files remain intact and uncommitted on `release/v1.0.0`.

---

## 12. Consolidated Audit Findings

### CRITICAL & HIGH
- **CRITICAL:** None identified (`0`).
- **HIGH:** None identified (`0`). *(External unconfirmed credential rotations & unexecuted migrations are tracked below as cutover blockers rather than code flaws.)*

### MEDIUM
1. **[M1] `validateServerEnv()` Has No Runtime Startup Invocation**
   - **Location:** [`src/lib/config/env.ts:123`](file:///e:/coding/aipp/src/lib/config/env.ts#L123) (absence of `src/instrumentation.ts`).
   - **Evidence:** Only called inside `tests/phase8-env-secrets-suite.ts`.
   - **Impact:** Misconfigured startup variables (e.g., malformed `ALLOWED_ORIGINS` or partial SMTP/Cloudinary settings) surface lazily per route instead of failing fast on server startup.
   - **Remediation (Requires User Approval):** Add `src/instrumentation.ts` `register()` invoking `validateServerEnv()` when `process.env.NEXT_RUNTIME === "nodejs"`.
2. **[M2] Expired Session During Email-Change Verification Drops `#token=` Fragment on Login Redirect**
   - **Location:** [`src/lib/auth/adminLayoutGuard.ts:21-22`](file:///e:/coding/aipp/src/lib/auth/adminLayoutGuard.ts#L21-L22), [`src/app/admin/login/page.tsx:54`](file:///e:/coding/aipp/src/app/admin/login/page.tsx#L54).
   - **Evidence:** `evaluateAdminLayoutGuard` sets `from=/admin/verify-email-change` and `login/page.tsx:54` executes `router.push(from)`, omitting `window.location.hash` even if the browser preserved `#token=...` through the initial SSR redirect.
   - **Impact:** Admins whose session expired before opening the verification email must re-open the email link after signing in (recoverable, non-security-weakening UX friction).
   - **Safest Remediation (Requires User Approval):** Preserve ownership requirement intact; in `login/page.tsx`, if `from === "/admin/verify-email-change"` and `window.location.hash` matches `#token=`, preserve the hash onto `router.push(`${from}${window.location.hash}`)` (without ever sending tokens to server logs or weakening `token.adminUserId` checks).
3. **[M3] Edge Headers Missing for Admin Recovery HTML Pages & Unredacted Exception String in Email Cron Catch**
   - **Location:** [`next.config.ts:24,36-65`](file:///e:/coding/aipp/next.config.ts#L24), [`src/app/api/cron/email-outbox/route.ts:64`](file:///e:/coding/aipp/src/app/api/cron/email-outbox/route.ts#L64).
   - **Evidence:** `next.config.ts` specifies `no-store`/`no-referrer`/`noindex` headers for `/newsletter/verify` and `/newsletter/unsubscribe`, not `/admin/reset-password`, `/admin/verify-email-change`, `/admin/forgot-password`, or `/admin/account`. `email-outbox/route.ts:64` returns `workerErr.message` directly without `redactSecretsInText()`.
   - **Remediation (Requires User Approval):** Add matching header entries in `next.config.ts` and wrap `errorMsg` in `redactSecretsInText()` inside `email-outbox/route.ts`.
4. **[M4] Absent `vercel.json` & `POST`-Only Handlers on `email-outbox` / `ai-indexing` Cron Routes**
   - **Location:** Repository root (`vercel.json` absent), [`src/app/api/cron/email-outbox/route.ts:16`](file:///e:/coding/aipp/src/app/api/cron/email-outbox/route.ts#L16), [`src/app/api/cron/ai-indexing/route.ts:13`](file:///e:/coding/aipp/src/app/api/cron/ai-indexing/route.ts#L13).
   - **Evidence:** Vercel native Cron invokes paths via `GET`, whereas only `publish-scheduled/route.ts:45-47` exports `GET`.
   - **Remediation (Requires User Approval):** Either add `vercel.json` + safe bearer-authenticated `GET` delegates on both routes OR document external GitHub Actions/EventBridge `POST` scheduler setup as mandatory.

### LOW & INFORMATIONAL
- **[L1]** Legacy scripts (`phase8-guarded-migrate.ts:5`, `phase8-verify-migration.ts:5`, `phase8-baseline-inventory.ts:71`, `phase8-verify-preservation.ts:22`, `phase8-cleanup-ephemeral.ts:7`) and `~33` older DB test suites call `getVerifiedRehearsalDatabaseUrl()` rather than `establishRehearsalDatabaseEnv()`, requiring shell `REHEARSAL_DATABASE_URL` export or `--env-file=.env.rehearsal` (fails closed cleanly; never falls back to production). Also `phase8-guarded-migrate.ts:11-13` does not explicitly delete inherited `DIRECT_URL`.
- **[L2]** Legacy helper scripts [`scripts/switch-env.ts`](file:///e:/coding/aipp/scripts/switch-env.ts) and [`scripts/set-rehearsal-env.ts`](file:///e:/coding/aipp/scripts/set-rehearsal-env.ts) overwrite `.env`/`.env.local` directly if manually invoked.
- **[L3]** [`src/app/layout.tsx:38`](file:///e:/coding/aipp/src/app/layout.tsx#L38) evaluates `getSiteUrl()` at module scope; production builds/runtimes must ensure `SITE_URL` is always defined (`validateSiteUrlConfiguration` throws if unset under `NODE_ENV=production`).
- **[I1]** [`src/lib/auth/rate-limiter.ts:152-157`](file:///e:/coding/aipp/src/lib/auth/rate-limiter.ts#L152-L157) intentionally fails open on DB query exceptions to preserve availability.
- **[I2]** `npm run lint` (`219` warnings) and `npx eslint tests` (`87` warnings) report pre-existing unused-var warnings and 2 hook-dependency warnings (`admin/publications/page.tsx:62`, `research/page.tsx:98`) with `0` errors.
- **[I3]** Live DB integration suites (`61` suites) and Playwright/Chrome UI smoke verification of the 4 Phase 8.9.7 recovery/account pages remain deferred until authorized rehearsal execution.

---

## 13. Manual Operator Readiness Checklist

*(Perform outside automation; never paste or share secrets in chat or Git.)*

### Credentials
- [ ] Confirm Neon Production database password has been rotated in Neon Console.
- [ ] Confirm isolated Neon Rehearsal database branch & distinct non-production credentials exist.
- [ ] Confirm Cloudinary API secret rotated (if previously present in local configs).
- [ ] Confirm SMTP credentials rotated (if previously exposed) and dedicated per environment.
- [ ] Confirm `GEMINI_API_KEY` rotated (if previously exposed) and server-side only.
- [ ] Generate & verify distinct >=64-char high-entropy `CRON_SECRET`, `RATE_LIMIT_SALT`, `REDIRECT_RESOLVE_SECRET`, and `AI_INDEXING_CRON_SECRET` per environment.

### Vercel
- [ ] Configure **Vercel Production** env vars (`DATABASE_URL` with `sslmode=require`, `SITE_URL=https://aipp.org.pk`, `APP_URL=https://aipp.org.pk`, `ALLOWED_ORIGINS=https://aipp.org.pk,https://www.aipp.org.pk`, `CRON_SECRET`, `RATE_LIMIT_SALT`, `AI_INDEXING_CRON_SECRET`, SMTP config, `GEMINI_API_KEY`, `TRUSTED_PROXY_HEADER=x-vercel-forwarded-for`).
- [ ] Configure **Vercel Preview** env vars separately using a non-production Neon branch, separate `CRON_SECRET`, separate `RATE_LIMIT_SALT`, and separate `AI_INDEXING_CRON_SECRET`.
- [ ] Verify cron scheduler triggers `/api/cron/email-outbox`, `/api/cron/publish-scheduled`, and `/api/cron/ai-indexing` via `POST` with Bearer secret (or align `GET`/M4 prior to cutover).

### Controlled Rehearsal Verification
- [ ] Provision/confirm authorized `.env.rehearsal` pointing exclusively to a clean Neon rehearsal branch.
- [ ] Execute approved rehearsal migrations (`npx tsx --env-file=.env.rehearsal scripts/phase8-guarded-migrate.ts`) covering Phase 8 & `20261130000000_phase897_admin_account_security`.
- [ ] Execute live DB-backed integration test suites against rehearsal branch.
- [ ] Perform end-to-end admin recovery & email-change verification test through SMTP outbox worker (`/api/cron/email-outbox`).
- [ ] Complete Chrome/mobile responsive smoke verification on `/admin/login`, `/admin/forgot-password`, `/admin/reset-password`, `/admin/account`, `/admin/verify-email-change`, and public routes.

---

## 14. Remaining Blockers Before Production Cutover

1. **Unapplied Schema Migrations:** `4` Phase 8 / Phase 8.9.7 migrations (including `20261130000000_phase897_admin_account_security`) must be rehearsed and deployed via controlled cutover.
2. **External Secret Rotations & Vercel Env Confirmation:** Unverified offline by design (must be confirmed by operator prior to live deployment and Git push).
3. **Live Rehearsal Suite + E2E Email + Browser Smoke Verification:** Required after migration deployment.
4. **Medium Code Improvements (Recommended Pre-Cutover Commit):** Address M1–M4 (`instrumentation.ts` env startup check, `#token=` hash preservation on `login/page.tsx`, `next.config.ts` header coverage + `email-outbox` error redaction, and cron `GET`/scheduler alignment).
5. **Uncommitted Working Tree Staging:** Local changes on `release/v1.0.0` (Phase 8.9.7.x, Phase 8.9.7, and audit reports) await explicit commit/release approval after fixes/rehearsal.

---

## 15. Final Production Readiness Decision

**Decision:** **`READY FOR CONTROLLED REHEARSAL`**

AIPP demonstrates strong architectural security boundaries (`0` Critical / `0` High code defects, atomic token/session invalidation, fail-closed rehearsal DB isolation, clean static/offline test verification, and `0` tracked secrets). Proceed to **Controlled Rehearsal Verification** (isolated Neon branch migration + DB integration suites + browser/SMTP E2E + resolving M1–M4) before approving live Production Cutover.
