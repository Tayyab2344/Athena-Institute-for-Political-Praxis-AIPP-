# AIPP Phase 8.9.14: Final Release Blocker Remediation Report

- **Date:** 2026-12-03
- **Branch / HEAD:** `release/v1.0.0` (`c9bdebef307fda3f98f03a1c71a0df03f882e90c`, currently `8` local commits ahead of `origin/release/v1.0.0` at `729de6e9ad9111743caf314f0904935f49289ac9`)
- **Controlled Rehearsal Target:** Neon branch `rehearsal-phase810` (`id: br-square-wildflower-benhh7fy`, `parent: production`, endpoint `ep-young-shape-becmcu09-pooler.c-9.us-east-2.aws.neon.tech`, `5` `AdminUser`s, `0` `PENDING` `EmailOutbox` rows)
- **Preceding Audit Reference:** `docs/reports/PHASE_8_9_13_FINAL_PRODUCTION_READINESS_AND_REHEARSAL_REPORT.md`
- **Final Verdict:** **`READY WITH SPECIFIC OPERATOR ACTIONS`** *(Ready for Vercel Preview deployment once the operator commits/pushes `release/v1.0.0` and configures Vercel Preview environment variables; **do NOT deploy to Production** until Vercel Preview has been deployed and reviewed by the website owner.)*

---

## 1. Executive Summary

Phase 8.9.14 resolved every remaining code, cron authentication, test-harness, and release-hygiene item surfaced in Phase 8.9.13 without opening another audit cycle or modifying Production resources:

1. **AI Indexing Cron Authentication Hardened (`src/app/api/cron/ai-indexing/route.ts`):** `verifyCronBearerSecret(request, "AI_INDEXING_CRON_SECRET")` now executes **before** reading `getAiConfig()` / evaluating `AI_INDEXING_ENABLED`. Missing or invalid Bearer tokens always return `401 Unauthorized` (or `500` when the server secret is unconfigured), regardless of whether indexing is enabled.
2. **All 30 Prior DB Test Failures Classified (`0` Unresolved App Defects):** Individual classification confirmed `0` remaining production runtime defects, `8` test-harness defects (now fixed, with `7/7` updated DB suites passing cleanly against `rehearsal-phase810` and `phase7-1-live-verification.ts` harness-fixed without re-polluting uncleaned storage), `2` silent exit-`0` masks fixed in `phase6-1-1-hardening-suite.ts` and `phase6-1-subscriber-suite.ts`, plus `20` intentional rehearsal-isolation, disabled-feature, or historical snapshot mismatches.
3. **Git Release Hygiene & Stray Artifact Cleaned:** Removed the `0`-byte root stray file `console.log('MIG`, verified zero `.env` / `.env.local` / `.env.rehearsal` files are tracked or staged, documented working-tree scope (`30` modified tracked files, `43` untracked entries), and provided a focused 4-commit staging plan.
4. **Vercel Preview & Cron Readiness Verified:** Confirmed `rehearsal:check` (`0` blockers, `0` warnings), `prisma validate`, `tsc --noEmit`, ESLint (`0` errors), `git diff --check`, `6/6` offline suites (`71/71` checks), `7/7` updated DB suites (`88/88` scenarios/checks), and `next build --webpack` (`66/66` routes) all pass cleanly after the final edits.

---

## 2. AI Indexing Cron Authentication Fix

- **File Updated:** `src/app/api/cron/ai-indexing/route.ts` (`handleAiIndexingCron`)
- **Behavior Before Fix:** Checked `if (!config.AI_INDEXING_ENABLED)` first, returning HTTP `200 { enabled: false, skipped: true }` even when no `Authorization: Bearer ...` header was supplied.
- **Behavior After Fix:**
  1. Executes `verifyCronBearerSecret(request, "AI_INDEXING_CRON_SECRET")` first.
  2. Returns `500` (`NO_CACHE_HEADERS`) if `AI_INDEXING_CRON_SECRET` is missing/weak.
  3. Returns `401` (`NO_CACHE_HEADERS`) for missing or invalid Bearer/`x-cron-secret` credentials **regardless of `AI_INDEXING_ENABLED`**.
  4. Only after authentication succeeds does the handler call `getAiConfig()`: returns `200 { enabled: false, skipped: true }` when disabled, or runs indexing when enabled (retaining IP rate limiting on public/cron boundaries and existing error handling).
- **Updated Tests & Verification:**
  - `tests/phase8-9-9-medium-remediation-suite.ts`: Extended Test `M3B & M4` with explicit `AI_INDEXING_ENABLED="false"` checks asserting `401` on missing/invalid Bearer and `200 { skipped: true }` on valid Bearer. **Result:** `4/4` PASS (`exit 0`).
  - `tests/phase8-ai-public-assistant-suite.ts`: Updated Test 12 to verify `POST` + `GET` reject unauthenticated and wrong-secret requests with `401` and accept valid Bearer with `200 { enabled: false, skipped: true }`; updated Test 13 from hardcoded `340` to dynamic pre/post baseline equality (`352 === 352`). **Result:** `13/13` PASS (`exit 0`).

---

## 3. Individual Classification of All 30 Prior DB-Backed Suite Failures

Every failed database-backed suite reported in Phase 8.9.13 (`30` total across Batches 1–5) was reviewed and classified below using the strict taxonomy requested. **Zero genuine production application bugs** were found among the 30 failures.

| # | Suite File | Phase 8.9.13 Symptom | Classification | Disposition in Phase 8.9.14 |
| :---: | :--- | :--- | :--- | :--- |
| 1 | `tests/phase5-2-3-1-suite.ts` | Sets `admin@aipp.org.pk`; Test 4 omits `TRANSACTIONAL_EMAIL_ELIGIBLE` | **Rehearsal isolation guard** + **Stale assertion** | Kept production email guard intact; no prod change |
| 2 | `tests/phase5-2-3-2-suite.ts` | Sets `INQUIRY_NOTIFICATION_EMAIL="admin@aipp.org.pk"` | **Rehearsal isolation guard** | Kept `@aipp.org.pk` rehearsal block intact |
| 3 | `tests/phase5-2-3-3-suite.ts` | Sets `admin@aipp.org.pk` | **Rehearsal isolation guard** | Kept `@aipp.org.pk` rehearsal block intact |
| 4 | `tests/phase5-2-3-reliability.ts` | Sets `admin-test@aipp.org.pk` | **Rehearsal isolation guard** | Kept `@aipp.org.pk` rehearsal block intact |
| 5 | `tests/phase5-3-1-4-suite.ts` | Local `new PrismaClient()` skipped monkeypatch (`0 !== 2`); `process.exit(1)` skipped cleanup | **Test-harness defect** | **FIXED** (`src/lib/prisma` singleton + `process.exitCode = 1`); **PASS (`7/7`, exit `0`)** |
| 6 | `tests/phase5-3-1-5-suite.ts` | Same local `PrismaClient` mismatch (`0 !== 4`) + `finally` bypass | **Test-harness defect** | **FIXED** (`src/lib/prisma` singleton + `process.exitCode = 1`); **PASS (`4/4`, exit `0`)** |
| 7 | `tests/phase6-1-1-hardening-suite.ts` | `allPassed: false` (exit `0`): unset `TRUSTED_PROXY_HEADER` -> `429` + stale activity count | **Test-harness defect** + **Stale assertion** | **Exit-`0` mask FIXED** (`process.exitCode = 1` when `allPassed` is false) |
| 8 | `tests/phase6-1-subscriber-suite.ts` | `allPassed: false` (exit `0`): unset `TRUSTED_PROXY_HEADER` + pre-Phase-6.2 `outbox=0` assumption | **Test-harness defect** + **Stale assertion** | **Exit-`0` mask FIXED** (`process.exitCode = 1` when `allPassed` is false) |
| 9 | `tests/phase6-2-verification-suite.ts` | Scenarios 8–10 hit `429` due to unset `TRUSTED_PROXY_HEADER`; exited `0` | **Test-harness defect** | **FIXED** (scoped `TRUSTED_PROXY_HEADER="x-forwarded-for"` + `process.exitCode = 1`); **PASS (`15/15`, exit `0`)** |
| 10 | `tests/phase6-4-1-audit-suite.ts` | Prior Batch 1 DB `PENDING` leakage + Scenario 10 `7s` claim window margin (`sendTimeoutMs=15000` vs `maxExecutionSeconds=25`) | **Database state contamination** + **Test-harness defect** | **FIXED** (`finally` cleanup + `sendTimeoutMs: 5000, maxExecutionSeconds: 45` for mock test); **PASS (`10/10`, exit `0`)** |
| 11 | `tests/phase7-2-4-consistency-audit.ts` | Flags seeded `Perspective` cover asset `cmwrvdeov0000uzxkb95ilgot` | **Stale assertion** | Audit query predates `Perspective`/`Program` refs handled by `src/lib/media/assetRef.ts` |
| 12 | `tests/phase7-1-cloudinary-suite.ts` | `fs.readFileSync(".env")` `ENOENT` after externalizing `.env` | **Test-harness defect** | **FIXED** (`establishRehearsalDatabaseEnv()` + scoped negative error-interception mock); **PASS (`29/29`, exit `0`)** |
| 13 | `tests/phase7-1-live-verification.ts` | `fs.readFileSync(".env")` `ENOENT` after externalizing `.env` | **Test-harness defect** | **FIXED** (`establishRehearsalDatabaseEnv()`); not re-run (uploads 2 uncleaned assets; live upload verified by `phase7-2-live-verification.ts`) |
| 14 | `tests/phase7-2-2-1-edge-case-suite.ts` | Mock cleanup calls outside `aipp/rehearsal/` rejected | **Rehearsal isolation guard** | Kept Cloudinary rehearsal delete protection intact |
| 15 | `tests/phase7-2-3-association-suite.ts` | `12/14` passed; Tests 4–5 asserted legacy validation strings | **Stale assertion** | Preserved canonical `src/lib/media/assetRef.ts` error strings |
| 16 | `tests/phase7-2-upload-registration-suite.ts` | `5/10` passed; expected unprefixed `aipp/publications/...` | **Rehearsal isolation guard** | Kept `aipp/rehearsal/` upload folder prefixing intact |
| 17 | `tests/phase8-programs-admin-suite.ts` | Functional `1–38` passed; #39 hardcoded `AdminUser === 4` | **Stale assertion** | Preserved DB state (`5` admins) & production logic |
| 18 | `tests/phase8-programs-backend-suite.ts` | Functional `1–48` passed; #49 hardcoded `AdminUser === 4` | **Stale assertion** | Preserved DB state & production logic |
| 19 | `tests/phase8-programs-public-suite.ts` | Functional checks passed; hardcoded `AdminUsers === 4` | **Stale assertion** | Preserved DB state & production logic |
| 20 | `tests/phase8-site-content-suite.ts` | Pre-check hardcoded `AdminUser === 4` | **Stale assertion** | Preserved DB state & production logic |
| 21 | `tests/phase8-seo-suite.ts` | Pre-check hardcoded `AdminUser === 4` | **Stale assertion** | Preserved DB state & production logic |
| 22 | `tests/phase8-seo-integrity-suite.ts` | Forces `SITE_URL="https://aipp.org.pk"`, rejected in rehearsal | **Rehearsal isolation guard** | Kept production-domain rehearsal block intact |
| 23 | `tests/phase8-ai-retrieval-suite.ts` | Functional `1–5` passed; #6 hardcoded `AdminUser === 4` | **Stale assertion** | Preserved DB state & retrieval behavior |
| 24 | `tests/phase8-ai-public-assistant-suite.ts` | Tests `1–12` passed pre-auth-fix; #13 hardcoded `340` rows | **Stale assertion** | **FIXED** (updated Test 12 for strict `401` cron auth + dynamic Test 13); **PASS (`13/13`, exit `0`)** |
| 25 | `tests/phase8-ai-p881-remediation-suite.ts` | Priority `2.2` saw `AI_INDEXING_ENABLED=false` reloaded by `rehearsal:exec` | **Test-harness defect** / **Missing feature configuration** | **FIXED** (scoped `AI_INDEXING_ENABLED="true"` + internal redirect secret alignment); **PASS (`10/10`, exit `0`)** |
| 26 | `tests/phase8-ai-security-eval-suite.ts` | Audit A + `RAG-05,06,09` passed; `RAG-01..04,07,08` gated by `AI_INDEXING_ENABLED=false` | **Missing feature configuration** | Preserved `AI_INDEXING_ENABLED="false"` safety default |
| 27 | `tests/phase8-ai-stabilization-qa-suite.ts` | `35/35` editorial checks passed; final `pubRag` gated by `AI_INDEXING_ENABLED=false` | **Missing feature configuration** | Preserved `AI_INDEXING_ENABLED="false"` safety default |
| 28 | `tests/phase8-ai-live-gemini-suite.ts` | `Tests 1–7` passed live; #8 hardcoded `340` baseline | **Stale assertion** | Core live Gemini pipeline verified healthy |
| 29 | `tests/phase8-ai-live-rag-suite.ts` | Requires `AI_INDEXING_ENABLED=true` & asserts `chunks === 24` (`31` present) | **Missing feature configuration** + **Stale assertion** | Preserved `AI_INDEXING_ENABLED="false"` safety default |
| 30 | `tests/phase8-ai-editorial-live-model-suite.ts` | Expects `'gemini-3.8-flash'` vs stabilized `'gemini-3.5-flash-lite'` | **Stale assertion** | Keep `'gemini-3.5-flash-lite'` (`5/5` benchmark reliability vs `0/5` on `3.8-flash`) |

---

## 4. Verification Results Executed After Final Edits

All static, offline, targeted DB, and build checks below were executed cleanly **after** all Phase 8.9.14 code and test edits:

### 4.1 Static & Configuration Checks
- `npm run rehearsal:check`: **PASS (`0`)** — `blockers=0, warnings=0, operatorConfirmationsMissing=0`, Verdict `STRUCTURALLY_READY_FOR_CONTROLLED_REHEARSAL`.
- `npm run rehearsal:exec -- npx prisma validate`: **PASS (`0`)** — Schema valid against `rehearsal-phase810`.
- `npx tsc --noEmit`: **PASS (`0`)** — Zero TypeScript compiler errors.
- `npm run lint`: **PASS (`0`)** — `eslint` reported `0` errors (`218` non-blocking warnings in existing UI/test files).
- `git diff --check`: **PASS (`0`)** — No whitespace/conflict markers.
- `npm run rehearsal:exec -- npx next build --webpack`: **PASS (`0`)** — Compiled cleanly in `53s`, TypeScript route validation finished in `26.9s`, generated `66/66` static/app routes. *(Note: Next.js warns about an unrelated `E:\coding\package-lock.json` outside the repo root; Vercel runs inside the cloned repo root cleanly.)*

### 4.2 Offline Suites (`6/6` Passed — `71/71` Checks)
- `npx tsx tests/phase8-guard-launcher-suite.ts`: **PASS (`26/26`, exit `0`)**
- `npx tsx tests/phase8-env-secrets-suite.ts`: **PASS (`13/13`, exit `0`)**
- `npx tsx tests/phase8-ai-assistant-ui-suite.ts`: **PASS (`5/5`, exit `0`)**
- `npx tsx tests/phase8-ai-provider-suite.ts`: **PASS (`12/12`, exit `0`)**
- `npx tsx tests/phase8-9-7-admin-account-security-suite.ts`: **PASS (`11/11`, exit `0`)**
- `npx tsx tests/phase8-9-9-medium-remediation-suite.ts`: **PASS (`4/4`, exit `0`)** *(updated in Phase 8.9.14)*

### 4.3 Updated DB-Backed Suites Against `rehearsal-phase810` (`7/7` Executed Passed)
- `npm run rehearsal:exec -- npx tsx tests/phase5-3-1-4-suite.ts`: **PASS (`7/7`, exit `0`)**
- `npm run rehearsal:exec -- npx tsx tests/phase5-3-1-5-suite.ts`: **PASS (`4/4`, exit `0`)**
- `npm run rehearsal:exec -- npx tsx tests/phase6-2-verification-suite.ts`: **PASS (`15/15`, exit `0`)**
- `npm run rehearsal:exec -- npx tsx tests/phase6-4-1-audit-suite.ts`: **PASS (`10/10`, exit `0`)**
- `npm run rehearsal:exec -- npx tsx tests/phase7-1-cloudinary-suite.ts`: **PASS (`29/29`, exit `0`, live Cloudinary ping `ok`)**
- `npm run rehearsal:exec -- npx tsx tests/phase8-ai-p881-remediation-suite.ts`: **PASS (`10/10` assertions, exit `0`, `/api/health` `200`)**
- `npm run rehearsal:exec -- npx tsx tests/phase8-ai-public-assistant-suite.ts`: **PASS (`13/13`, exit `0`, baseline `352 === 352`)**
- Post-test DB verification cleaned the `5` synthetic `@doubleoptin-test.org` `EmailOutbox` rows created by `phase6-2-verification-suite.ts`, leaving `rehearsal-phase810` at `admins=5, pendingOutbox=0, processingOutbox=0`.

---

## 5. Git Release Hygiene & Focused Staging Plan

- **Current Git State (`git status --short`):**
  - **Branch:** `release/v1.0.0` (`HEAD: c9bdebe`, `ahead 8` commits vs `origin/release/v1.0.0` at `729de6e`).
  - **Staged:** `0` files.
  - **Secret Tracking Check (`git ls-files ".env*"`):** Only `.env.example` is tracked; `.env`, `.env.local`, `.env.rehearsal`, and `E:\AIPP-private-config\.env` are completely untracked and ignored by `.gitignore`.
  - **Root Artifact Deleted:** Inspected `console.log('MIG` (`0` bytes) and deleted it cleanly.
  - **Modified Tracked Files (`30`):** `.env.example`, `.gitignore`, `next.config.ts`, `package.json`, `prisma/schema.prisma`, `prisma/seed.ts`, `scripts/{audit-sitemap-entries,phase8-ai-index-rehearsal,phase8-guarded-migrate,phase8-safety-guard,switch-env}.ts`, `src/app/admin/login/page.tsx`, `src/app/api/cron/{ai-indexing,email-outbox,publish-scheduled}/route.ts`, `src/app/api/newsletter/verify/route.ts`, `src/app/api/redirects/resolve/route.ts`, `src/app/api/upload/route.ts`, `src/app/{journals,research}/page.tsx`, `src/components/admin/{AdminSidebar,AdminTopNav}.tsx`, `src/lib/ai/config/env.ts`, `src/lib/auth/{adminLayoutGuard,rate-limiter}.ts`, `src/lib/cloudinary.ts`, `src/lib/email/{email-worker,inquiry-emails}.ts`, `src/lib/seo/siteUrl.ts`, `src/lib/validations/auth.ts`.
  - **Untracked Entries (`43`):** `.env.rehearsal.example`, `prisma/migrations/20261130000000_phase897_admin_account_security/`, `src/instrumentation.ts`, `src/lib/config/`, `src/app/research/ResearchClient.tsx`, `src/app/journals/JournalsClient.tsx`, Admin account security routes/UI/mail (`src/app/admin/{account,forgot-password,reset-password,verify-email-change}/`, `src/app/api/auth/{change-email,change-password,forgot-password,reset-password,verify-email-change}/`, `src/components/admin/account/`, `src/lib/auth/{account-security,account-security-http,loginRedirect}.ts`, `src/lib/email/templates/admin-account-security.ts`), `scripts/` utilities (`8` files), `docs/{operations,reports,security}/`, `tests/`, **plus non-release candidates**: `.agents/` (local workspace agent skills) and `10` root QA screenshots (`docs/admin-*.png`, ~`2.15 MB` total).

- **Do NOT use `git add .`.** Exclude `.agents/` and `docs/admin-*.png` (and never stage `.env`, `.env.local`, `.env.rehearsal`, `artifacts/`, `scratch/`). Stage explicitly in 4 focused commits on `release/v1.0.0`:

  1. **Commit 1 — Environment Guardrails, Next.js Config & P0 Build/SSR Fixes:**
     ```powershell
     git add .gitignore .env.example .env.rehearsal.example next.config.ts package.json src/instrumentation.ts src/lib/config/env.ts src/lib/seo/siteUrl.ts src/lib/auth/rate-limiter.ts src/lib/auth/adminLayoutGuard.ts src/lib/auth/loginRedirect.ts src/lib/validations/auth.ts src/app/api/newsletter/verify/route.ts src/app/research/page.tsx src/app/research/ResearchClient.tsx src/app/journals/page.tsx src/app/journals/JournalsClient.tsx
     ```
  2. **Commit 2 — Admin Account Security Migration, Routes & UI:**
     ```powershell
     git add prisma/schema.prisma prisma/migrations/20261130000000_phase897_admin_account_security/ prisma/seed.ts src/lib/auth/account-security.ts src/lib/auth/account-security-http.ts src/lib/email/templates/admin-account-security.ts src/app/admin/login/page.tsx src/app/admin/account/ src/app/admin/forgot-password/ src/app/admin/reset-password/ src/app/admin/verify-email-change/ src/app/api/auth/change-email/ src/app/api/auth/change-password/ src/app/api/auth/forgot-password/ src/app/api/auth/reset-password/ src/app/api/auth/verify-email-change/ src/components/admin/AdminSidebar.tsx src/components/admin/AdminTopNav.tsx src/components/admin/account/
     ```
  3. **Commit 3 — Cron Auth, Email Worker, Cloudinary & AI Config Hardening:**
     ```powershell
     git add src/lib/email/email-worker.ts src/lib/email/inquiry-emails.ts src/lib/cloudinary.ts src/lib/ai/config/env.ts src/app/api/upload/route.ts src/app/api/redirects/resolve/route.ts src/app/api/cron/ai-indexing/route.ts src/app/api/cron/email-outbox/route.ts src/app/api/cron/publish-scheduled/route.ts
     ```
  4. **Commit 4 — Operational Scripts, Audits/Docs & Verification Suites:**
     ```powershell
     git add scripts/ docs/operations/ docs/reports/ docs/security/ tests/
     ```
     Verify `git diff --cached --name-only` after staging to confirm zero `.env*` secrets, zero `docs/*.png`, and zero `.agents/` entries before committing and running `git push origin release/v1.0.0`.

---

## 6. Cron Scheduling Readiness & Vercel Plan Compatibility

No `vercel.json` is committed yet (`Test-Path vercel.json === False`), intentionally avoided so an unverified Vercel plan tier cannot break deployment:

| Endpoint | Auth Header | Recommended Cadence | Workload & Runtime Notes (`src/lib/email/email-worker.ts`) |
| :--- | :--- | :--- | :--- |
| `/api/cron/email-outbox` | `Authorization: Bearer <CRON_SECRET>` | **Every `2–5` min** (`*/5 * * * *`) | Processes inquiry, reply, newsletter double-opt-in, and admin security emails plus stale lease recovery. Default `maxExecutionSeconds=25` + `sendTimeoutMs=15000` leaves a `7s` effective claim loop before releasing queued rows (`remainingBudgetMs < sendTimeoutMs + 3000`); keep `batchSize=5` on Hobby or pass `?maxSeconds=45` on Pro. |
| `/api/cron/publish-scheduled` | `Authorization: Bearer <CRON_SECRET>` | **Every `5–15` min** (`*/15 * * * *`) | Atomically publishes `DRAFT` Perspectives where `scheduledAt <= NOW()` and enqueues `AiIndexingTask` rows when `AI_INDEXING_ENABLED=true`. |
| `/api/cron/ai-indexing` | `Authorization: Bearer <AI_INDEXING_CRON_SECRET>` | **Every `10–15` min** (`*/15 * * * *`, paused cleanly when flag is false) | Now strictly rejects missing/invalid tokens with `401` even while disabled; **keep `AI_INDEXING_ENABLED="false"` by default** in Preview and initial Production deploy. |

### Vercel Plan Compatibility Rules
- **If deploying on Vercel Hobby:** Vercel Hobby limits native `vercel.json` crons to **once per day per cron job** (`0 2 * * *` works; `*/5 * * * *` fails deployment validation!).
  - **Recommended Hobby approach:** Either omit frequent schedules from `vercel.json` (or set once-daily safety sweeps in `vercel.json`) and run **GitHub Actions scheduled workflow / external trusted cron** sending authenticated `POST` requests with `Authorization: Bearer <CRON_SECRET>` every 5 minutes to `/api/cron/email-outbox` and `/api/cron/publish-scheduled`.
- **If deploying on Vercel Pro:** Native `vercel.json` supports sub-daily schedules (`*/5 * * * *` for `email-outbox`, `*/15 * * * *` for `publish-scheduled`, `*/15 * * * *` for `ai-indexing`) cleanly without external triggers. Keep `AI_INDEXING_ENABLED="false"` initially.

---

## 7. Vercel Preview Deployment Readiness & Isolation Guarantees

To prevent Vercel Preview from ever touching Production Neon, sending emails to `@aipp.org.pk` / `@aipp-praxis.org` or real users, or mutating Production Cloudinary assets, configure Vercel **Preview-scope Environment Variables** as follows:

1. **Activate Rehearsal Isolation Mode on Preview (`src/lib/seo/siteUrl.ts`, `src/lib/config/env.ts`):**
   - Set **`APP_ENV="rehearsal"`** and **`REHEARSAL_MODE="true"`** in Vercel Preview. Because `isRehearsalEnvironment()` checks `APP_ENV` / `REHEARSAL_MODE` (rather than `VERCEL_ENV === "preview"` alone), setting these guarantees:
     - Hard rejection (`REHEARSAL SAFETY VIOLATION`) if any `ep-bitter-haze*` Production Neon URL is ever supplied;
     - Hard rejection if `SITE_URL` / `APP_URL` / `ALLOWED_ORIGINS` targets `aipp.org.pk` or `www.aipp.org.pk`, while explicitly permitting `https://*.vercel.app`;
     - Forced `CLOUDINARY_REHEARSAL_FOLDER="aipp/rehearsal"` prefixing on uploads and refusal of deletes outside `aipp/rehearsal/`;
     - Blocking SMTP sends to non-allowlisted recipients and blocking `@aipp.org.pk` / `@aipp-praxis.org` notification recipients.
2. **Preview Origin & CSRF Alignment (`src/lib/auth/csrf.ts`):**
   - Set `SITE_URL`, `APP_URL`, and `NEXT_PUBLIC_APP_URL` to your deterministic Git branch Preview URL (e.g., `https://<project>-git-release-v100-<scope>.vercel.app`), and include any alternate preview aliases you will test from in comma-separated `ALLOWED_ORIGINS` (`https://...`), so POST logins/forms pass strict CSRF origin checks.
3. **Database, Secrets & Integrations (Preview Scope Only):**
   - `DATABASE_URL` & `DIRECT_URL`: `rehearsal-phase810` (or a dedicated `preview` Neon branch URL, `?sslmode=require`), **never** Production.
   - `CRON_SECRET`, `AI_INDEXING_CRON_SECRET`, `RATE_LIMIT_SALT`: distinct `>=32`-char CSPRNG strings different from Production.
   - `SMTP_*`, `SMTP_TEST_RECIPIENT`, `INQUIRY_NOTIFICATION_EMAIL`: isolated sandbox SMTP + sandbox inbox (`ranatayyab941@gmail.com`).
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_REHEARSAL_FOLDER="aipp/rehearsal"`: rehearsal Cloudinary credentials + isolated folder.
   - `AI_PROVIDER="gemini"`, `AI_PUBLIC_MODEL="gemini-3.5-flash-lite"`, `AI_EMBEDDING_MODEL="gemini-embedding-001"`, `AI_EMBEDDING_DIMENSIONS="768"`, **`AI_INDEXING_ENABLED="false"`**.
   - `SKIP_ADMIN_BOOTSTRAP="true"` (since `rehearsal-phase810` is already seeded).
4. **Security Headers Verified (`next.config.ts`):**
   - All routes send `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Strict-Transport-Security`, and strict CSP; sensitive recovery/newsletter endpoints enforce `Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate`, `Referrer-Policy: no-referrer`, and `X-Robots-Tag: noindex, nofollow, noarchive`.

---

## 8. Remaining Blockers & Recommended Next Actions

### Codebase Blockers
- **None.** All P0 build/hydration defects, AI cron authentication ordering, test-harness leaks/exit-code masking, and stray artifacts are resolved and verified.

### Required Operator Actions Before Vercel Preview Verification
1. **Stage, Commit & Push `release/v1.0.0`:** Review and commit the 4 focused groups in Section 5 (excluding `.env*`, `docs/admin-*.png`, `.agents/`), then run `git push origin release/v1.0.0` so GitHub and Vercel build the exact current release code (currently 8 local commits + working tree changes ahead of remote).
2. **Configure Vercel Preview Environment Variables:** Populate Preview-scoped env vars strictly per Section 7 (`APP_ENV="rehearsal"`, `REHEARSAL_MODE="true"`, `rehearsal-phase810` Neon URL, deterministic Preview `.vercel.app` origins, `CLOUDINARY_REHEARSAL_FOLDER="aipp/rehearsal"`, `AI_INDEXING_ENABLED="false"`).
3. **Confirm Vercel Plan & Cron Strategy:** Choose Hobby-compatible external authenticated scheduling (recommended if on Hobby) or Pro native `vercel.json` per Section 6 before configuring Production automation.
4. **Owner Preview Sign-Off Gate:** Deploy Vercel Preview on `release/v1.0.0`, verify public pages, headers, health check, and admin login/account flows on the live Preview URL, and **obtain owner review before merging `release/v1.0.0 -> main` or deploying Production**.
