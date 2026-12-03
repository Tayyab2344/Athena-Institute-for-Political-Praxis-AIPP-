# AIPP Environment Configuration & Secrets Management Guide

**Applies To:** Athena Institute for Political Praxis (AIPP) Next.js Application (`release/v1.0.0`)  
**Security Boundary:** Strict separation of **Local Development**, **Isolated Rehearsal / Testing**, and **Vercel Production / Preview** environments.

---

## 1. Environment Architecture

AIPP enforces strict credential and database isolation across three distinct runtime contexts:

| Environment | Purpose | Where Config Lives | Database Target | Secrets & Keys |
| :--- | :--- | :--- | :--- | :--- |
| **Local Development** | Feature development (`npm run dev`), local UI & offline checks | `.env.local` (untracked, developer machine only) | Dedicated Neon `development` branch or local Postgres | Dedicated development keys (non-production) |
| **Rehearsal / Testing** | Migration verification, schema audit, DB-backed & AI integration test suites | `.env.rehearsal` (untracked) + explicit shell variables | Isolated Neon `rehearsal-*` branch cloned from `production` (`REHEARSAL_DATABASE_URL`) | Non-production test keys; non-DB service keys may optionally come from `.env.local` |
| **Vercel Preview** | Pre-merge PR/branch previews on Vercel | Vercel Project Settings -> **Preview** Environment Variables | Isolated Neon `preview`/`rehearsal` branch (never Production) | Staging/preview secrets; never reuse Production `CRON_SECRET` or `RATE_LIMIT_SALT` |
| **Vercel Production** | Live public portal & admin console (`https://aipp.org.pk`) | Vercel Project Settings -> **Production** Environment Variables | Neon `production` branch (`sslmode=require` required) | Unique high-entropy Production secrets stored only in Vercel Secrets |

### Core Security Rules

1. **Zero fallback from `DATABASE_URL` or `DIRECT_URL` to `REHEARSAL_DATABASE_URL`:** Rehearsal scripts and DB-backed test suites must use [`establishRehearsalDatabaseEnv()`](file:///e:/coding/aipp/scripts/phase8-safety-guard.ts) or [`getVerifiedRehearsalDatabaseUrl()`](file:///e:/coding/aipp/scripts/phase8-safety-guard.ts) and refuse to execute if `REHEARSAL_DATABASE_URL` is unset or matches any forbidden production/legacy host pattern.
2. **Never commit `.env*` files other than `.env.example`:** [`.gitignore`](file:///e:/coding/aipp/.gitignore) explicitly ignores `.env`, `.env*`, `.env.local`, `.env.development`, `.env.rehearsal`, `.env.test`, `.env.production`, `.env.*.local`, `*.key`, `*.p12`, and `*.pfx`, whitelisting only `!.env.example`.
3. **Never place secrets in `NEXT_PUBLIC_*` variables:** Only public non-secret origin metadata (`NEXT_PUBLIC_APP_URL`) may be exposed to browser bundles. Server modules like [`src/lib/config/env.ts`](file:///e:/coding/aipp/src/lib/config/env.ts) throw immediately if imported in a browser context (`typeof window !== "undefined"`).
4. **Centralized validation & secret redaction:** [`validateServerEnv()`](file:///e:/coding/aipp/src/lib/config/env.ts), [`validateDatabaseUrl()`](file:///e:/coding/aipp/src/lib/config/env.ts), [`verifyCronBearerSecret()`](file:///e:/coding/aipp/src/lib/config/env.ts), [`maskSecret()`](file:///e:/coding/aipp/src/lib/config/env.ts), and [`redactSecretsInText()`](file:///e:/coding/aipp/src/lib/config/env.ts) enforce non-placeholder high-entropy secrets at runtime while safely allowing `next build` (`NEXT_PHASE=phase-production-build`) to compile without bundling runtime secrets.

---

## 2. Environment Variable Inventory

Every variable consumed by runtime code, Prisma, scripts, and test suites is documented in [`.env.example`](file:///e:/coding/aipp/.env.example) using synthetic placeholder values only:

### 2.1 Database (PostgreSQL / Neon)

| Variable | Classification | Description | Format / Notes |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | **Required (Dev / Prod)** | Primary Prisma runtime PostgreSQL connection URI | `postgresql://...` (Production requires `sslmode=require`) |
| `DIRECT_URL` | **Optional (CLI / Migrations)** | Unpooled direct Neon URI when bypassing PgBouncer during `prisma migrate` | Set explicitly in CLI or deployment environment when needed |

### 2.2 Canonical Domain, CSRF, Proxy & Internal Auth

| Variable | Classification | Description | Format / Notes |
| :--- | :--- | :--- | :--- |
| `SITE_URL` | **Required (Prod); Recommended (Dev)** | Canonical site URL used for metadata, sitemap, robots, and links | HTTPS origin in prod (e.g., `https://aipp.org.pk`), no `.vercel.app` |
| `APP_URL` | **Required (Prod); Optional (Dev)** | Server origin for CSRF & email action URLs | HTTPS URL |
| `NEXT_PUBLIC_APP_URL` | **Optional (Public Origin Only)** | Client-safe origin fallback | Never put private tokens in `NEXT_PUBLIC_*` |
| `ALLOWED_ORIGINS` | **Required (Prod); Optional (Dev)** | Comma-separated origin allowlist for mutating API routes | e.g. `https://aipp.org.pk,https://www.aipp.org.pk` |
| `RATE_LIMIT_SALT` | **Required (Prod >=32 chars)** | HMAC salt for IP & identifier privacy in rate limits and audit logs | High-entropy random hex; ephemeral fallback only in non-production |
| `CRON_SECRET` | **Required (Prod >=32 chars)** | Bearer/`x-cron-secret` auth secret for `/api/cron/*` endpoints | Validated via timing-safe comparison & placeholder/length checks |
| `REDIRECT_RESOLVE_SECRET` | **Optional (>=32 chars)** | Internal shared secret for `/api/redirects/resolve` | Falls back cleanly to strong `CRON_SECRET` when unset |
| `MAX_PROXY_UPLOAD_BYTES` | **Optional** | Edge proxy upload body ceiling in bytes | Default `4194304` (4 MB) |
| `TRUSTED_PROXY_HEADER` | **Optional** | Trusted reverse-proxy client IP header name | Use `x-vercel-forwarded-for` on Vercel |
| `TRUSTED_PROXY_HOPS` | **Optional** | Trusted proxy hop count for `x-forwarded-for` extraction | Integer string (default `1`) |

### 2.3 Bootstrap Seeding (`prisma/seed.ts` Only)

| Variable | Classification | Description | Notes |
| :--- | :--- | :--- | :--- |
| `ADMIN_BOOTSTRAP_NAME` | **Bootstrap CLI Only** | Initial Super Admin display name | Leave blank in runtime app deployments |
| `ADMIN_BOOTSTRAP_EMAIL` | **Bootstrap CLI Only** | Initial Super Admin login email | Leave blank in runtime app deployments |
| `ADMIN_BOOTSTRAP_PASSWORD` | **Bootstrap CLI Only** | Initial Super Admin password (`8-72` UTF-8 bytes) | Never set in `.env.example`; inject interactively/temporarily only |

### 2.4 Media Storage (Cloudinary)

| Variable | Classification | Description |
| :--- | :--- | :--- |
| `CLOUDINARY_CLOUD_NAME` | **Required if media enabled** | Cloudinary cloud identifier |
| `CLOUDINARY_API_KEY` | **Required if media enabled** | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | **Required if media enabled** | Cloudinary API secret |
| `CLOUDINARY_URL` | **Optional alternative** | Combined `cloudinary://api_key:api_secret@cloud_name` URI |

### 2.5 Email & Inquiry Notifications (SMTP / Outbox)

| Variable | Classification | Description |
| :--- | :--- | :--- |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | **Required for Email** | Mail server host, port (`587`/`465`), TLS boolean |
| `SMTP_USER`, `SMTP_PASSWORD` / `SMTP_PASS` | **Required for Email** | SMTP authentication credentials |
| `SMTP_FROM`, `SMTP_FROM_NAME`, `SMTP_FROM_EMAIL` | **Required for Email** | Sender display name and address |
| `INQUIRY_NOTIFICATION_EMAIL` | **Recommended** | Staff inbox receiving public contact notifications |
| `EMAIL_SERVER_HOST`, `EMAIL_SERVER_PORT`, `EMAIL_SERVER_USER`, `EMAIL_SERVER_PASSWORD`, `EMAIL_FROM` | **Optional (Legacy aliases)** | Fallback aliases recognized by `smtp-config.ts` |
| `SMTP_CONNECTION_TIMEOUT_MS`, `SMTP_GREETING_TIMEOUT_MS`, `SMTP_SOCKET_TIMEOUT_MS`, `SMTP_SEND_TIMEOUT_MS` | **Optional** | Transport socket timeout tuning |
| `SMTP_RATE_LIMIT`, `SMTP_RATE_DELTA_MS`, `SMTP_MAX_CONNECTIONS`, `SMTP_MAX_MESSAGES` | **Optional** | Outbox throughput & connection pooling caps |
| `SMTP_ALLOW_INSECURE`, `SMTP_IGNORE_TLS_ERRORS` | **Optional (Dev Only)** | Must remain `false` in Production |
| `SMTP_TEST_RECIPIENT` | **Optional (Diagnostic)** | Explicit recipient for admin SMTP diagnostic check |
| `AIPP_INQUIRY_EMAILS_ENABLED`, `AIPP_INQUIRY_REPLIES_ENABLED`, `AIPP_EMAIL_ROLLOUT_TIMESTAMP` | **Optional** | Email worker enablement flags and outbox rollout cutoff |
| `AIPP_NEWSLETTER_RATE_LIMIT_POINTS`, `AIPP_NEWSLETTER_RATE_LIMIT_WINDOW_SECONDS` | **Optional** | Newsletter rate-limit tuning |

### 2.6 AI, RAG & Observability (Server-Side Only)

| Variable | Classification | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | **Required if AI active** | Google Gemini API key (server-side only; never `NEXT_PUBLIC_`) |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` | **Optional (Deferred)** | Reserved provider keys |
| `AI_DEFAULT_PROVIDER`, `AI_PUBLIC_PROVIDER`, `AI_EDITORIAL_PROVIDER`, `AI_EMBEDDING_PROVIDER` | **Optional** | Provider selection (`gemini`) |
| `AI_PUBLIC_MODEL`, `AI_EDITORIAL_MODEL`, `AI_EMBEDDING_MODEL` | **Optional** | Model identifiers (`gemini-3.5-flash-lite`, `gemini-embedding-001`) |
| `AI_EMBEDDING_VERSION`, `AI_EMBEDDING_DIMENSIONS`, `AI_CHUNKING_VERSION` | **Optional** | Vector schema versioning & dimensions (`768`) |
| `AI_TIMEOUT_MS`, `AI_MAX_RETRIES`, `AI_MAX_CONCURRENT_REQUESTS`, `AI_MONTHLY_BUDGET_USD` | **Optional** | Resilience & budget guardrails |
| `AI_RETRIEVAL_TOP_K`, `AI_RETRIEVAL_FINAL_K`, `AI_CHUNK_SIZE`, `AI_CHUNK_OVERLAP` | **Optional** | Vector search & markdown chunking tuning |
| `AI_INDEXING_ENABLED` | **Optional** | Enables async indexing worker (`/api/cron/ai-indexing`) |
| `AI_INDEXING_CRON_SECRET` | **Required if `AI_INDEXING_ENABLED=true` (>=32 chars)** | Timing-safe secret for indexing cron endpoint |
| `AI_INDEXING_BATCH_SIZE` | **Optional** | Batch limit for indexing worker |
| `LANGSMITH_TRACING`, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT` | **Optional** | Redacted observability tracing (keep `false` unless intentionally active) |

### 2.7 Isolated Rehearsal & Testing Only

| Variable | Classification | Description |
| :--- | :--- | :--- |
| `REHEARSAL_DATABASE_URL` | **Required for DB Tests & Rehearsal Scripts** | Neon URI targeting a dedicated `rehearsal-*` branch only |
| `REHEARSAL_BRANCH_NAME`, `REHEARSAL_PARENT_BRANCH_NAME`, `REHEARSAL_BRANCH_ID`, `REHEARSAL_PROJECT_ID` | **Optional** | Lineage assertions validated by [`scripts/phase8-safety-guard.ts`](file:///e:/coding/aipp/scripts/phase8-safety-guard.ts) |

---

## 3. Setup Instructions

### 3.1 Local Development (`.env.local`)

1. Copy `.env.example` to `.env.local` (never tracked by Git).
2. Point `DATABASE_URL` strictly to your local/development Neon branch (never the production branch).
3. Leave `NODE_ENV` unset so Next.js automatically sets `development` in `next dev` and `production` in `next build`/`next start`.
4. Generate local dev secrets with Node:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

### 3.2 Rehearsal & Integration Test Setup (`.env.rehearsal`)

1. Create `.env.rehearsal` (ignored by Git via `.gitignore`).
2. Set `REHEARSAL_DATABASE_URL` exclusively to your isolated Neon `rehearsal-*` branch URI.
3. Optional: copy non-database keys (such as a test `GEMINI_API_KEY` or Cloudinary sandbox credentials) into `.env.rehearsal` or leave them in `.env.local`; [`establishRehearsalDatabaseEnv()`](file:///e:/coding/aipp/scripts/phase8-safety-guard.ts) reads `.env.rehearsal` for DB identity, skips `DATABASE_URL`/`DIRECT_URL` from `.env.local`, validates `REHEARSAL_DATABASE_URL`, and only then binds `process.env.DATABASE_URL` to the verified rehearsal connection.

### 3.3 Vercel Preview & Production Deployment

1. In **Vercel Project Settings -> Environment Variables**:
   - Configure **Production** variables with Production Neon URI (`?sslmode=require`), `SITE_URL=https://aipp.org.pk`, `APP_URL=https://aipp.org.pk`, `ALLOWED_ORIGINS=https://aipp.org.pk,https://www.aipp.org.pk`, `TRUSTED_PROXY_HEADER=x-vercel-forwarded-for`, freshly generated 64-hex `RATE_LIMIT_SALT`, `CRON_SECRET`, `AI_INDEXING_CRON_SECRET` (if enabled), and Production SMTP/Cloudinary/Gemini credentials.
   - Configure **Preview** variables separately with a non-production Neon branch and non-production secrets so preview builds never mutate Production data.
2. Ensure Vercel does not expose any private credential with a `NEXT_PUBLIC_` prefix.

---

## 4. Credential Rotation & Leak Prevention

### Generating Cryptographic Secrets
Run locally (never commit output):
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Credential Rotation Procedure
1. **Neon Database Credentials:** Reset the role password in Neon Console for the affected branch, update the corresponding `DATABASE_URL` / `DIRECT_URL` in Vercel **Production** (or `.env.rehearsal` for test branches), and redeploy immediately.
2. **Application Secrets (`CRON_SECRET`, `RATE_LIMIT_SALT`, `AI_INDEXING_CRON_SECRET`, `REDIRECT_RESOLVE_SECRET`):** Generate fresh 64-character random hex values, update Vercel Environment Variables & cron caller headers simultaneously, and trigger a fresh Vercel deployment.
3. **API Keys (`GEMINI_API_KEY`, `CLOUDINARY_API_SECRET`, `SMTP_PASSWORD`):** Revoke the old key at the provider console immediately after deploying the replacement variable in Vercel.

### Troubleshooting

- **`SAFETY ERROR: REHEARSAL_DATABASE_URL environment variable is not set`**: Ensure `.env.rehearsal` exists with `REHEARSAL_DATABASE_URL` (or export it in the shell). Rehearsal tests intentionally refuse `.env.local` `DATABASE_URL` fallbacks.
- **`FATAL SAFETY VIOLATION: Target host ... matches forbidden pattern`**: The supplied `REHEARSAL_DATABASE_URL` points to a production or retired branch hostname. Switch to a newly provisioned Neon rehearsal branch.
- **`Server configuration error: CRON_SECRET missing or insecure`** (`503`): `CRON_SECRET` (or `AI_INDEXING_CRON_SECRET`) is missing, `<32` characters, or uses placeholder text. Provide a freshly generated 64-char hex secret.
- **`RATE_LIMIT_SALT must be at least 32 characters ... in production`**: Production runtime requires a strong `RATE_LIMIT_SALT` environment variable.

---

## 5. Developer Pre-Commit & Pre-Push Checklist

- [ ] Confirm `git ls-files ".env*"` outputs **only** `.env.example`.
- [ ] Confirm no `.env*` secret files or `.key`/`.p12`/`.pfx` files are staged (`git status --short`).
- [ ] Run `npx tsx tests/phase8-env-secrets-suite.ts` and `npx tsx tests/phase8-guard-launcher-suite.ts` after modifying env/guard code.
- [ ] Confirm any newly added server environment variable is documented in `.env.example` with a synthetic placeholder and validated in [`src/lib/config/env.ts`](file:///e:/coding/aipp/src/lib/config/env.ts).
- [ ] Confirm no server secret variable uses `NEXT_PUBLIC_*` or appears inside `"use client"` components or `console.log`/`console.error` calls.

