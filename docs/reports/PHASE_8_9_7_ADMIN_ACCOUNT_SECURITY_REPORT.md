# AIPP Phase 8.9.7: Admin Account Security & Recovery Report

**Verdict:** **`READY FOR PHASE 8.9.8 FINAL RELEASE AUDIT`**  
**Date:** 2026-11-30  
**Branch:** `release/v1.0.0`  
**HEAD Commit:** `c9bdebef307fda3f98f03a1c71a0df03f882e90c`

---

## 1. Preflight State

Verified strictly prior to implementing Phase 8.9.7:
- **Branch:** `release/v1.0.0`
- **HEAD SHA:** `c9bdebef307fda3f98f03a1c71a0df03f882e90c` (unchanged throughout this phase)
- **Prerequisite Report Verified:** [`docs/reports/PHASE_8_9_6_FINAL_TEST_INTEGRITY_REPORT.md`](file:///e:/coding/aipp/docs/reports/PHASE_8_9_6_FINAL_TEST_INTEGRITY_REPORT.md) confirmed verdict **`READY FOR PHASE 8.9.7 IMPLEMENTATION`** (`0` test-integrity blockers).
- **Database Policy:** Zero production or rehearsal DB connections made; schema validation and client generation ran locally only (`npx prisma validate`, `npx prisma generate`).

---

## 2. Existing Architecture Inspected

Inspected existing repository modules before designing extensions:
- **Database Models & Migrations:** [`prisma/schema.prisma`](file:///e:/coding/aipp/prisma/schema.prisma) (`AdminUser`, `AdminSession`, `RateLimitRecord`, `EmailOutbox`) and the `15` existing migration folders in [`prisma/migrations/`](file:///e:/coding/aipp/prisma/migrations) (preserved untouched).
- **Authentication & Sessions:** [`src/lib/auth/session.ts`](file:///e:/coding/aipp/src/lib/auth/session.ts), [`src/lib/auth/permissions.ts`](file:///e:/coding/aipp/src/lib/auth/permissions.ts), [`src/lib/auth/adminLayoutGuard.ts`](file:///e:/coding/aipp/src/lib/auth/adminLayoutGuard.ts), [`src/app/api/auth/login/route.ts`](file:///e:/coding/aipp/src/app/api/auth/login/route.ts), [`src/app/api/auth/logout/route.ts`](file:///e:/coding/aipp/src/app/api/auth/logout/route.ts), [`src/app/api/auth/me/route.ts`](file:///e:/coding/aipp/src/app/api/auth/me/route.ts).
- **CSRF, Rate Limiting, Validation & Canonical URL:** [`src/lib/auth/csrf.ts`](file:///e:/coding/aipp/src/lib/auth/csrf.ts), [`src/lib/auth/rate-limiter.ts`](file:///e:/coding/aipp/src/lib/auth/rate-limiter.ts), [`src/lib/validations/auth.ts`](file:///e:/coding/aipp/src/lib/validations/auth.ts), [`src/lib/seo/siteUrl.ts`](file:///e:/coding/aipp/src/lib/seo/siteUrl.ts), [`src/proxy.ts`](file:///e:/coding/aipp/src/proxy.ts).
- **Email Outbox & Templates:** [`src/lib/email/enqueue-service.ts`](file:///e:/coding/aipp/src/lib/email/enqueue-service.ts), [`src/lib/email/inquiry-emails.ts`](file:///e:/coding/aipp/src/lib/email/inquiry-emails.ts), [`src/lib/email/templates/newsletter-verification.ts`](file:///e:/coding/aipp/src/lib/email/templates/newsletter-verification.ts), [`src/lib/newsletter/verification-service.ts`](file:///e:/coding/aipp/src/lib/newsletter/verification-service.ts) (reference for single-use atomic token claim pattern).
- **Admin UI & Navigation:** [`src/app/admin/layout.tsx`](file:///e:/coding/aipp/src/app/admin/layout.tsx), [`src/app/admin/login/page.tsx`](file:///e:/coding/aipp/src/app/admin/login/page.tsx), [`src/components/admin/AdminSidebar.tsx`](file:///e:/coding/aipp/src/components/admin/AdminSidebar.tsx), [`src/components/admin/AdminTopNav.tsx`](file:///e:/coding/aipp/src/components/admin/AdminTopNav.tsx), [`src/components/admin/AdminPageHeader.tsx`](file:///e:/coding/aipp/src/components/admin/AdminPageHeader.tsx).

---

## 3. Schema Changes

Extended [`prisma/schema.prisma`](file:///e:/coding/aipp/prisma/schema.prisma) cleanly without altering existing `AdminUser` columns or rewriting historical migrations, and created forward-only migration [`prisma/migrations/20261130000000_phase897_admin_account_security/migration.sql`](file:///e:/coding/aipp/prisma/migrations/20261130000000_phase897_admin_account_security/migration.sql):

- **`enum AdminSecurityTokenType`**: `PASSWORD_RESET`, `EMAIL_CHANGE`.
- **`model AdminSecurityToken`**:
  - Stores `adminUserId` (FK to `AdminUser.id` with `ON DELETE CASCADE`), `type`, unique `tokenHash` (SHA-256 hex digest only), `pendingEmail` (isolated from `AdminUser.email`), `expiresAt` (`TIMESTAMPTZ(3)` — 30-minute expiry), `usedAt` (`TIMESTAMPTZ(3)` — atomic single-use consumption marker), `revokedAt`, `requestedByIpHash`, and `createdAt`.
  - Indexed on `(adminUserId, type)`, `(expiresAt)`, and `(pendingEmail)`.
- **`model AdminAuditLog`**:
  - Stores `adminUserId` (nullable FK with `ON DELETE SET NULL`), `action`, `ipHash`, `userAgent`, sanitized `metadata` (`Json`), and `createdAt` (`TIMESTAMPTZ(3)`). Never stores raw tokens or plaintext passwords.
  - Indexed on `(adminUserId, createdAt)` and `(action, createdAt)`.

*(Migration generated locally; NOT executed against production or rehearsal databases per Phase 8.9.7 rules.)*

---

## 4. API Endpoints

Added five POST-only App Router API endpoints backed by [`src/lib/auth/account-security.ts`](file:///e:/coding/aipp/src/lib/auth/account-security.ts) and [`src/lib/auth/account-security-http.ts`](file:///e:/coding/aipp/src/lib/auth/account-security-http.ts):

| Endpoint | Auth Requirement | Controls Applied | Behavior |
| :--- | :--- | :--- | :--- |
| `POST /api/auth/forgot-password` ([route](file:///e:/coding/aipp/src/app/api/auth/forgot-password/route.ts)) | Public (unauthenticated) | Origin CSRF, IP rate limit (`5/15m`), email-hash rate limit (`3/15m`), `GET -> 405`, `no-store` | Always returns generic `200` message regardless of whether email exists or account is suspended |
| `POST /api/auth/reset-password` ([route](file:///e:/coding/aipp/src/app/api/auth/reset-password/route.ts)) | Token-based recovery | Origin CSRF, IP limit (`10/15m`), token-hash limit (`5/15m`), `strongPasswordSchema`, `GET -> 405` | Atomic CAS claim (`usedAt: null`), updates bcrypt cost-12 hash, clears lockout/attempts, revokes all sessions, clears session cookie, queues security alert; never auto-authenticates |
| `POST /api/auth/change-password` ([route](file:///e:/coding/aipp/src/app/api/auth/change-password/route.ts)) | Authenticated active admin (`requireAdminAuth`) | Origin CSRF, IP (`10/15m`) + user (`5/15m`) rate limits, current-password reauth, `GET -> 405` | Verifies current password, updates bcrypt hash, revokes all active sessions (`clearSessionCookie`), queues notification, records non-credential audit event |
| `POST /api/auth/change-email` ([route](file:///e:/coding/aipp/src/app/api/auth/change-email/route.ts)) | Authenticated active admin | Origin CSRF, IP (`10/15m`) + user (`5/15m`) rate limits, current-password reauth, `GET -> 405` | Rejects unavailable/duplicate emails generically without exposing owner identity; keeps current email unchanged; stores `pendingEmail` + hashed token (`30m`); queues verify link (new) + alert (old) |
| `POST /api/auth/verify-email-change` ([route](file:///e:/coding/aipp/src/app/api/auth/verify-email-change/route.ts)) | Authenticated owning admin | Origin CSRF, IP (`10/15m`) + user (`10/15m`) limits, wrong-account `403` protection, `GET -> 405` | Enforces `token.adminUserId === authenticatedUserId`, atomic single-use CAS claim, DB uniqueness guard (`P2002`), updates `AdminUser.email`, revokes all sessions, notifies old & new addresses |

---

## 5. UI Changes

- [`src/lib/auth/adminLayoutGuard.ts`](file:///e:/coding/aipp/src/lib/auth/adminLayoutGuard.ts): Allows unauthenticated `BYPASS_LOGIN` for `/admin/forgot-password` and `/admin/reset-password` alongside `/admin/login`, while keeping `/admin/account` and `/admin/verify-email-change` protected inside `AdminShell`.
- [`src/app/admin/login/page.tsx`](file:///e:/coding/aipp/src/app/admin/login/page.tsx): Added `"Forgot password?"` Next.js `<Link>` to `/admin/forgot-password` and status notice banners (`password_reset`, `password_changed`, `email_changed`).
- [`src/app/admin/forgot-password/page.tsx`](file:///e:/coding/aipp/src/app/admin/forgot-password/page.tsx): Public admin recovery request UI matching the login gateway design, returning non-enumerating generic confirmation.
- [`src/app/admin/reset-password/page.tsx`](file:///e:/coding/aipp/src/app/admin/reset-password/page.tsx): Extracts token from `#token=` URL fragment on client mount and immediately strips the fragment via `window.history.replaceState(...)`, displays password strength criteria + confirmation validation, and directs user back to login after reset.
- [`src/app/admin/account/page.tsx`](file:///e:/coding/aipp/src/app/admin/account/page.tsx) & [`src/components/admin/account/AdminAccountClient.tsx`](file:///e:/coding/aipp/src/components/admin/account/AdminAccountClient.tsx): Responsive admin Account Security page displaying profile summary, pending email status (masked email + UTC expiry only), **Change Password** form, and **Change Email Address** form with reauthentication.
- [`src/app/admin/verify-email-change/page.tsx`](file:///e:/coding/aipp/src/app/admin/verify-email-change/page.tsx): Authenticated verification confirmation view inside `AdminShell` consuming `#token=` via `POST /api/auth/verify-email-change`.
- [`src/components/admin/AdminSidebar.tsx`](file:///e:/coding/aipp/src/components/admin/AdminSidebar.tsx) & [`src/components/admin/AdminTopNav.tsx`](file:///e:/coding/aipp/src/components/admin/AdminTopNav.tsx): Added `"Account Security"` SPA navigation `<Link>` entries for all admin roles (`SUPER_ADMIN`, `EDITOR`, `INQUIRY_MANAGER`) and breadcrumb support.

---

## 6. Email Templates & Delivery Behavior

All five security templates were implemented in [`src/lib/email/templates/admin-account-security.ts`](file:///e:/coding/aipp/src/lib/email/templates/admin-account-security.ts) and dispatch strictly through AIPP's existing PostgreSQL SMTP outbox (`enqueueEmail` in [`src/lib/email/enqueue-service.ts`](file:///e:/coding/aipp/src/lib/email/enqueue-service.ts)):

1. `renderAdminPasswordResetEmail`: Sent on eligible admin recovery request (`#token=` fragment link via canonical HTTPS `SITE_URL`, 30-min expiry).
2. `renderAdminPasswordChangedEmail`: Security alert on successful password reset or password change.
3. `renderAdminEmailChangeVerificationEmail`: Verification link sent strictly to the requested new email address (`#token=` fragment link, 30-min expiry).
4. `renderAdminEmailChangeRequestedAlertEmail`: Security warning sent immediately to the current/old email address with obfuscated target preview.
5. `renderAdminEmailChangedNotificationEmail`: Confirmation notice queued for **both** old (`OLD_ADDRESS`) and new (`NEW_ADDRESS`) addresses upon successful email verification.

Every `enqueueEmail(..., tx)` call runs inside the same `prisma.$transaction` as the security mutation using deterministic `buildEventIdempotencyKey` values, guaranteeing zero inconsistent account state if enqueue fails and preventing duplicate notifications on worker retry.

---

## 7. Security Controls & Token/Rate-Limit Architecture

- **Token Lifecycle:** 256-bit random tokens (`crypto.randomBytes(32).toString("hex")`) are transmitted solely via URL fragments (`#token=...`) in transactional emails, stripped immediately in browser JS via `history.replaceState`, and stored in PostgreSQL solely as SHA-256 hex hashes (`tokenHash @unique`). Expiration is enforced at **30 minutes**, prior unconsumed tokens of the same type are revoked (`revokedAt`) on new issuance, and concurrent consumption is serialized atomically via conditional `updateMany({ where: { id, usedAt: null, revokedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } })`.
- **Rate Limits:** Reuses `checkRateLimit` / `RateLimitRecord` with salted SHA-256 buckets (`5/15m` IP & `3/15m` email-hash on forgot-password; `10/15m` IP & `5/15m` token-hash on reset-password; `10/15m` IP & `5/15m` user-ID on change-password / change-email; `10/15m` IP & `10/15m` user-ID on verify-email-change).
- **Session Invalidation:** All active `AdminSession` rows for the user are stamped `revokedAt = now` inside the transaction upon password reset, password change, or email verification completion, and HTTP responses explicitly clear the session cookie (`clearSessionCookie`).
- **Operational Requirements:** Production runtime requires valid `SITE_URL` (`https://aipp.org.pk`), strong `RATE_LIMIT_SALT` (>=32 chars), working SMTP configuration (`SMTP_*`), active `/api/cron/email-outbox` worker processing, and executing the Phase 8.9.7 Prisma migration during approved cutover.
- **Manual Verification Checklist (Post-Migration on Staging/Rehearsal):**
  1. Trigger Forgot Password on `/admin/forgot-password` for an existing admin and unknown address; confirm identical UI response and verify outbox contains reset link only for the active admin.
  2. Open reset link at `/admin/reset-password`, confirm password update succeeds, verify active admin sessions return `401`, and verify login works with new password.
  3. On `/admin/account`, update password, confirm immediate redirect to `/admin/login?notice=password_changed` and old-session revocation.
  4. On `/admin/account`, test duplicate email rejection (generic error), valid new email request (check outbox alerts for both old and new addresses), open verification link under wrong vs owning account (`403` vs `200`), and verify email update + completion notices.

---

## 8. Test Coverage & Results

Created offline security test suite [`tests/phase8-9-7-admin-account-security-suite.ts`](file:///e:/coding/aipp/tests/phase8-9-7-admin-account-security-suite.ts) (transactional in-memory DB + outbox mocks + direct HTTP route handler assertions) and re-verified core repository checks after final edits:

| Check | Result | Scope & Outcome |
| :--- | :--- | :--- |
| `npx prisma validate` | **PASSED** | Validated updated `schema.prisma` cleanly |
| `npx prisma generate` | **PASSED** | Generated Prisma Client v6.4.0 with `AdminSecurityToken` & `AdminAuditLog` |
| `npx tsc --noEmit` | **PASSED (`TSC_EXIT=0`)** | 0 TypeScript errors across `src/`, `scripts/`, `tests/` |
| `npm run lint` | **PASSED (`APP_LINT_EXIT=0`)** | 0 ESLint errors (219 pre-existing warnings) |
| `npx eslint tests` | **PASSED (`TESTS_LINT_EXIT=0`)** | 0 ESLint errors (87 pre-existing unused-var warnings) |
| `npx tsx tests/phase8-9-7-admin-account-security-suite.ts` | **PASSED (`11/11`)** | Verified all Forgot Password, Reset Password, Change Password, Change Email, Verify Email, concurrency CAS race, rollback, CSRF (`403`), unauthenticated (`401`), `GET` (`405`), rate-limit (`429`), canonical `SITE_URL`, and `AdminLayoutGuard` scenarios |
| `npx tsx tests/phase8-guard-launcher-suite.ts` | **PASSED (`26/26`)** | Rehearsal host/protocol/isolation checks |
| `npx tsx tests/phase8-env-secrets-suite.ts` | **PASSED (`9/9`)** | Env validation, redaction, and client-isolation checks |
| `npx tsx tests/phase8-ai-assistant-ui-suite.ts` | **PASSED (`5/5`)** | Offline assistant UI & credential hygiene |
| `npx tsx tests/phase8-ai-provider-suite.ts` | **PASSED (`12/12`)** | Offline AI foundation & credential masking |
| Live DB-backed integration tests (`61` suites) | **SKIPPED (Intentional)** | Skipped per strict offline / no-DB-connection Phase 8.9.7 rule |

---

## 9. Remaining Issues

1. **Pending Cutover Migration Execution:** `prisma/migrations/20261130000000_phase897_admin_account_security/migration.sql` must be applied during authorized rehearsal verification and production cutover.
2. **UI Browser Smoke Check Deferred:** Visual interaction checks in Chrome for `/admin/forgot-password`, `/admin/reset-password`, `/admin/account`, and `/admin/verify-email-change` should be included in the post-migration Phase 8.9.8 / staging verification pass.

---

## 10. Git Status & HEAD

- **Branch:** `release/v1.0.0`
- **HEAD:** `c9bdebef307fda3f98f03a1c71a0df03f882e90c` (unmodified)
- **Modified Tracked Files in Phase 8.9.7:** `prisma/schema.prisma`, `src/lib/validations/auth.ts`, `src/lib/auth/adminLayoutGuard.ts`, `src/components/admin/AdminSidebar.tsx`, `src/components/admin/AdminTopNav.tsx`, `src/app/admin/login/page.tsx` *(alongside earlier uncommitted workspace hardening files from Phase 8.9.7.x and untracked Phase 5–8 test/script/report entries preserved intact)*.
- **New Files in Phase 8.9.7:** `prisma/migrations/20261130000000_phase897_admin_account_security/migration.sql`, `src/lib/email/templates/admin-account-security.ts`, `src/lib/auth/account-security.ts`, `src/lib/auth/account-security-http.ts`, `src/app/api/auth/{forgot-password,reset-password,change-password,change-email,verify-email-change}/route.ts`, `src/app/admin/{forgot-password,reset-password,account,verify-email-change}/page.tsx`, `src/components/admin/account/AdminAccountClient.tsx`, `tests/phase8-9-7-admin-account-security-suite.ts`, `docs/reports/PHASE_8_9_7_ADMIN_ACCOUNT_SECURITY_REPORT.md`.

---

## 11. Explicit Boundary Confirmation

Confirmed strictly observed throughout Phase 8.9.7:
- **Zero** `git commit`, `git push`, merge, rebase, or release tag operations performed.
- **Zero** connections to Neon production or rehearsal databases; **zero** SQL or Prisma migrations executed remotely.
- **Zero** changes to Vercel configuration, DNS, environment secrets, or credentials.
- **Zero** raw tokens, passwords, or secrets printed, stored unhashed, or exposed in logs or UI.
- **Zero** public registration flows or unrelated feature modifications introduced; all existing work preserved cleanly.

**Verdict:** **`READY FOR PHASE 8.9.8 FINAL RELEASE AUDIT`**
