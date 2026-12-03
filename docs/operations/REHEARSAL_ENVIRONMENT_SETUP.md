# AIPP Rehearsal Environment Setup & Isolation Guide

## 1. Environment Architecture
AIPP maintains strict separation across three operating environments:
1. **Local Development (`.env.local`):** Developer workstation config targeting non-production PostgreSQL, `http://localhost:3000`, and local tests.
2. **Controlled Rehearsal (`.env.rehearsal`):** Isolated end-to-end staging environment bound explicitly to a dedicated Neon rehearsal branch (`REHEARSAL_DATABASE_URL`), isolated SMTP sandbox, isolated Cloudinary folder (`CLOUDINARY_REHEARSAL_FOLDER`), rehearsal-only secrets, and `APP_ENV="rehearsal"` / `REHEARSAL_MODE="true"`.
3. **Production (Vercel Production Env Store):** Production Neon database (`ep-bitter-haze*`), canonical `https://aipp.org.pk` URLs, live SMTP relay, and production Cloudinary/Gemini secrets configured exclusively in Vercel Production settings—never stored in `.env` on developer workstations.

---

## 2. Actual Environment Loading Precedence Across Tooling
Understanding how each tool loads `.env*` files is essential to preventing accidental cross-environment fallbacks:
- **Next.js (`next dev` / `next build` / `next start`):** Automatically loads `.env.$(NODE_ENV).local` -> `.env.local` (except when `NODE_ENV=test`) -> `.env.$(NODE_ENV)` -> `.env`. **Important:** Next.js does **not** automatically load `.env.rehearsal`, and **will fall back to `.env`** for any variable omitted from `.env.local`. Keeping `.env` absent (or quarantined off disk) prevents silent production fallback.
- **Prisma CLI (`npx prisma ...`):** Automatically reads `.env` at repository root unless overridden by child `env` injected by `scripts/phase8-guarded-migrate.ts` or `npm run rehearsal:exec`.
- **Node.js / `tsx` Scripts:** Do **not** load `.env*` files automatically unless invoked with `--env-file=.env.rehearsal` or explicit loader helpers (`establishRehearsalDatabaseEnv()` / `establishStrictRehearsalEnv()`).
- **DB-Backed Test Suites (`tests/*.ts`):**
  - `28` suites call `establishRehearsalDatabaseEnv()` (loads `.env.rehearsal` first, blocks `.env`, and strips DB/URL/SMTP/Cloudinary/Cron/Bootstrap keys from `.env.local`).
  - `33` suites call `getVerifiedRehearsalDatabaseUrl()` (require `REHEARSAL_DATABASE_URL` in process env via `--env-file=.env.rehearsal` or `npm run rehearsal:exec`).

---

## 3. Production Fallback Removal Guarantees
The codebase enforces hard isolation when running in rehearsal (`APP_ENV=rehearsal` or `REHEARSAL_MODE=true`):
- **Database:** `scripts/phase8-safety-guard.ts` refuses `ep-bitter-haze*`, legacy test hosts (`ep-round-truth-be0spwqo`, `ep-rapid-art-beqq9j9s`), non-Neon endpoints, missing branch metadata in strict mode, and never falls back to `DATABASE_URL` or `DIRECT_URL`.
- **Origins (`SITE_URL` / `APP_URL`):** `validateSiteUrlConfiguration()`, `getSiteUrl()`, and `getCanonicalAppUrl()` explicitly reject `https://aipp.org.pk` and `https://www.aipp.org.pk` in rehearsal and never silently default to `https://aipp.org.pk`.
- **SMTP:** Rehearsal `validateServerEnv()` and `getInquiryNotificationEmail()` reject `@aipp.org.pk` / `@aipp-praxis.org` addresses unless `ALLOW_INSTITUTIONAL_REHEARSAL_EMAIL="true"` is explicitly supplied.
- **Cloudinary:** `resolveCloudinaryUploadFolder()` forces all rehearsal uploads beneath `CLOUDINARY_REHEARSAL_FOLDER` (e.g., `aipp/rehearsal/...`), and `deleteCloudinaryAsset()` / `listCloudinaryResources()` block deletion/listing outside `${CLOUDINARY_REHEARSAL_FOLDER}/` or `aipp/test/`.
- **Admin Bootstrap:** `prisma/seed.ts` fails closed if pointed at `ep-bitter-haze*` without `ALLOW_PRODUCTION_ADMIN_BOOTSTRAP="true"`, rejects institutional emails in rehearsal, and never prints credentials.

---

## 4. How to Create `.env.rehearsal` Manually
1. Remove or quarantine any `.env` file on disk containing production credentials.
2. Verify `.env.local` uses non-production `SITE_URL="http://localhost:3000"` and a non-production DB URL (or remove `.env.local` during rehearsal runs).
3. Copy the template:
   ```powershell
   Copy-Item .env.rehearsal.example .env.rehearsal
   ```
4. Populate **rehearsal-only** values across Sections 1–9 of `.env.rehearsal`:
   - **Database:** `REHEARSAL_DATABASE_URL` from your isolated Neon rehearsal branch (`sslmode=require`), plus `REHEARSAL_BRANCH_NAME`, `REHEARSAL_PARENT_BRANCH_NAME`, `REHEARSAL_BRANCH_ID`, `REHEARSAL_PROJECT_ID`.
   - **Origins:** `SITE_URL="http://localhost:3000"`, `APP_URL="http://localhost:3000"`, `NEXT_PUBLIC_APP_URL="http://localhost:3000"`, `ALLOWED_ORIGINS="http://localhost:3000"`.
   - **Security Secrets:** Generate distinct 64-char hex strings for `RATE_LIMIT_SALT`, `CRON_SECRET`, and `AI_INDEXING_CRON_SECRET`.
   - **SMTP Sandbox:** Configure Mailtrap/Mailpit/test relay in `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_PASS`, `SMTP_FROM*`, `SMTP_TEST_RECIPIENT`, and `INQUIRY_NOTIFICATION_EMAIL`.
   - **Cloudinary:** Configure test cloud credentials plus `CLOUDINARY_REHEARSAL_FOLDER="aipp/rehearsal"`.
   - **Gemini AI:** Set `GEMINI_API_KEY` (with confirmed rehearsal quota) and keep `AI_INDEXING_ENABLED="false"` until controlled limited indexing.
   - **Bootstrap Admin:** Populate test-only `ADMIN_BOOTSTRAP_NAME`, `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD`.
   - **Operator Confirmations:** Set all four `REHEARSAL_CONFIRMED_*` flags to `"true"` once verified externally.

---

## 5. Verification & Safe Rehearsal Command Execution
Run the offline readiness checker before **any** database or external operation:
```powershell
npm run rehearsal:check
```
Once `rehearsal:check` passes cleanly (`blockers=0`), execute future rehearsal commands exclusively via `rehearsal:exec` (or `--env-file=.env.rehearsal`):
```powershell
# Migrations
npm run rehearsal:exec -- npx tsx scripts/phase8-guarded-migrate.ts

# Bootstrap & Seed
npm run rehearsal:exec -- npx tsx prisma/seed.ts
npm run rehearsal:exec -- npx tsx scripts/seed-site-content.ts

# Any DB-backed suite (example)
npm run rehearsal:exec -- npx tsx tests/preflight-test-db.ts

# Controlled limited AI indexing dry-run / apply
npm run rehearsal:exec -- npx tsx scripts/phase8-ai-index-rehearsal.ts --dry-run
npm run rehearsal:exec -- npx tsx scripts/phase8-ai-index-rehearsal.ts --apply --limit=10

# Rehearsal production build & isolated server runtime
npm run rehearsal:exec -- npm run build
npm run rehearsal:exec -- npm run start
```

---

## 6. Cron Scheduler Configuration Reference (Operator Decision Needed)
AIPP exposes three authenticated cron endpoints supporting both `GET` (native Vercel Cron) and `POST` (external schedulers) using `Authorization: Bearer <secret>`:

| Route | Auth Secret Var | Recommended Cadence | Hobby Plan Compatible? | Bounded Work Per Run |
|---|---|---|---|---|
| `/api/cron/email-outbox` | `CRON_SECRET` | Every 1–5 minutes | No (Vercel Hobby allows max 1x/day; requires Pro or external scheduler) | Up to `batchSize` (default 10, max 50) & `maxSeconds` (max 55s) |
| `/api/cron/publish-scheduled` | `CRON_SECRET` | Every 5–15 minutes | No (max 1x/day on Hobby) | Up to `limit` (default 10, max 50) |
| `/api/cron/ai-indexing` | `AI_INDEXING_CRON_SECRET` | Every 15–60 minutes (when `AI_INDEXING_ENABLED=true`) | No if frequent (1x/day on Hobby) | `AI_INDEXING_BATCH_SIZE` (default 10) |

> Do not commit `vercel.json` until operator approves Vercel Pro Cron vs external GitHub Actions / scheduler strategy.

---

## 7. Common Configuration Errors & Rotation Checklist
- **`REHEARSAL ENVIRONMENT ERROR: Required '.env.rehearsal' does not exist`:** Copy `.env.rehearsal.example` to `.env.rehearsal`.
- **`ENV_PRECEDENCE_CONFLICT` on `.env` or `.env.local`:** Delete/quarantine `.env` on disk and update `.env.local`'s `SITE_URL` away from `https://aipp.org.pk`.
- **`REHEARSAL CONFIGURATION ERROR: Rehearsal SITE_URL cannot target production canonical domain`:** Set `SITE_URL="http://localhost:3000"` or your preview domain inside `.env.rehearsal`.
- **`REHEARSAL CONFIGURATION ERROR: CLOUDINARY_REHEARSAL_FOLDER`:** Add `CLOUDINARY_REHEARSAL_FOLDER="aipp/rehearsal"`.

### Credential Rotation Checklist
- [ ] Rotate Neon PostgreSQL credentials for `ep-bitter-haze*` in Neon Console & Vercel Production.
- [ ] Rotate SMTP password/API key in mail provider & Vercel Production.
- [ ] Rotate Cloudinary API key/secret & update Vercel Production.
- [ ] Rotate Gemini API key (`GEMINI_API_KEY`) & apply quota caps.
- [ ] Generate new `CRON_SECRET`, `AI_INDEXING_CRON_SECRET`, and `RATE_LIMIT_SALT` for Vercel Production.

