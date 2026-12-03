# AIPP Phase 8.9.12 — Rehearsal Operator Checklist

## 1. Completed Automatically by Coding Agent (Phase 8.9.12)
- [x] Audited all environment variable consumers across `src/`, `scripts/`, and `prisma/`.
- [x] Verified `.gitignore` blocks all secret-bearing `.env*` files while keeping `.env.example` and `.env.rehearsal.example` trackable.
- [x] Hardened `src/lib/seo/siteUrl.ts`, `src/lib/email/inquiry-emails.ts`, and `src/lib/config/env.ts` so rehearsal mode strictly blocks fallback to `https://aipp.org.pk` and institutional `@aipp.org.pk` recipients.
- [x] Hardened `src/lib/cloudinary.ts` and `src/app/api/upload/route.ts` to isolate rehearsal uploads and deletions to `CLOUDINARY_REHEARSAL_FOLDER`.
- [x] Remediated Phase 8.9.10 findings: added `force-dynamic` and `redactSecretsInText()` to `src/app/api/cron/publish-scheduled/route.ts` (`L1`), fixed hoisted Prisma imports in helper scripts and 2 tests, and protected `prisma/seed.ts` against production targets.
- [x] Created reusable strict launcher (`scripts/rehearsal-exec.ts` / `npm run rehearsal:exec`) and offline verification checker (`scripts/check-rehearsal-readiness.ts` / `npm run rehearsal:check`).
- [x] Created `.env.rehearsal.example` template and `docs/operations/REHEARSAL_ENVIRONMENT_SETUP.md`.
- [x] Inspected and classified all `61` database-backed test suites without running live DB tests.

---

## 2. Manual Operator Actions Required (Before Live Rehearsal Execution)
- [ ] **Quarantine or delete `.env`** from the local workspace root (currently holds production `ep-bitter-haze*` `DATABASE_URL` and secrets).
- [ ] **Update `.env.local`**: ensure `SITE_URL` and `APP_URL` use local dev values (`http://localhost:3000`), not `https://aipp.org.pk`.
- [ ] **Rotate historical production credentials** (Neon `ep-bitter-haze`, SMTP, Cloudinary, Gemini API key, `CRON_SECRET`, `AI_INDEXING_CRON_SECRET`, `RATE_LIMIT_SALT`) across Vercel Production and provider dashboards.
- [ ] **Create `.env.rehearsal`** from `.env.rehearsal.example` with isolated rehearsal-only values:
  - [ ] `REHEARSAL_DATABASE_URL`, `REHEARSAL_BRANCH_NAME`, `REHEARSAL_PARENT_BRANCH_NAME`, `REHEARSAL_BRANCH_ID`, `REHEARSAL_PROJECT_ID`
  - [ ] `APP_ENV="rehearsal"`, `REHEARSAL_MODE="true"`, `SITE_URL`, `APP_URL`, `NEXT_PUBLIC_APP_URL`, `ALLOWED_ORIGINS`
  - [ ] `CRON_SECRET`, `AI_INDEXING_CRON_SECRET`, `RATE_LIMIT_SALT` (>=32 chars, distinct from production)
  - [ ] Isolated sandbox `SMTP_*` + non-institutional `SMTP_TEST_RECIPIENT` + `INQUIRY_NOTIFICATION_EMAIL`
  - [ ] Isolated `CLOUDINARY_*` credentials + `CLOUDINARY_REHEARSAL_FOLDER="aipp/rehearsal"`
  - [ ] `GEMINI_API_KEY` with approved rehearsal quota
  - [ ] Test-only `ADMIN_BOOTSTRAP_NAME`, `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD`

---

## 3. External Provider Verification (Operator Only)
- [ ] Verify isolated Neon rehearsal branch exists and contains current production/pre-Phase-8 snapshot.
- [ ] Verify sandbox SMTP inbox receives test emails without relaying to real recipients.
- [ ] Verify Cloudinary test folder `aipp/rehearsal` is accessible and separate from production media folders.
- [ ] Confirm Gemini API quota limits allow controlled `--limit=10` indexing and 4 live AI test suites.
- [ ] Decide cron scheduler mechanism (Vercel Pro Cron vs external scheduler) for `/api/cron/*`.

---

## 4. Gate Check & Approval for Future Rehearsal Execution
1. Set the four confirmation flags in `.env.rehearsal` to `"true"` after completing Sections 2–3:
   - `REHEARSAL_CONFIRMED_CREDENTIAL_ROTATION="true"`
   - `REHEARSAL_CONFIRMED_SMTP_SANDBOX="true"`
   - `REHEARSAL_CONFIRMED_CLOUDINARY_ISOLATION="true"`
   - `REHEARSAL_CONFIRMED_GEMINI_QUOTA="true"`
2. Run offline verification:
   ```powershell
   npm run rehearsal:check
   ```
3. Only after `npm run rehearsal:check` exits `0` (`STRUCTURALLY_READY_FOR_CONTROLLED_REHEARSAL`), authorize the next execution phase.

