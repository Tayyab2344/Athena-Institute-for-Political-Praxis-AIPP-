# Athena Institute for Political Praxis (AIPP)
## SMTP Infrastructure & Reliable Email Outbox Architecture (Phase 4 & 4.1)

### 1. Architectural Overview & Delivery Semantics

The AIPP email system provides a secure, decoupled, and provider-agnostic infrastructure for reliable transactional email delivery. To guarantee delivery reliability across serverless deployments, avoid vendor lock-in, and eliminate race conditions, the system follows the **Transactional Outbox Pattern**:

```
[ Application Modules (Inquiries, Notifications, etc.) ]
                          │
                          ▼ (idempotent enqueue with business event key)
          [ PostgreSQL: EmailOutbox Table ]
          (PENDING / PROCESSING / ACCEPTED_BY_SMTP / FAILED / CANCELLED)
                          │
                          ▼ (atomic FOR UPDATE SKIP LOCKED batch claim)
             [ Background Worker (Cron) ]
                          │
                          ▼ (SMTPS / STARTTLS Connection Pool)
             [ Configured SMTP Relay Server ]
```

#### Core Delivery Semantics (Honest At-Least-Once Delivery):
1. **Zero Direct SMTP Calls during User Requests:** Calling modules (e.g. contact inquiry submission or administrative replies) never connect directly to SMTP relays during web requests. They insert an immutable email record into the PostgreSQL `EmailOutbox` table.
2. **Deterministic Business-Event Idempotency:** Every email requires an explicit, stable `idempotencyKey` derived from logical business events (e.g. `inquiry-confirmation:inquiry_123`). Duplicate submissions immediately return the existing outbox record without re-enqueueing.
3. **No `DELIVERED` Assumption:** In compliance with RFC 5321, SMTP server acceptance indicates only that the next-hop relay accepted the envelope (`ACCEPTED_BY_SMTP`). It does not prove delivery to the recipient's inbox.
4. **At-Least-Once Processing & Ambiguous Crashes:** In the event that an SMTP relay accepts a message but the worker process crashes before committing `ACCEPTED_BY_SMTP` to PostgreSQL, the record's 5-minute lease will expire and be recovered for retry. To minimize duplicate inbox delivery, every attempt uses a **stable `Message-ID`** (`<outbox_${id}@domain>`), which modern receiving MTAs (e.g. Postfix, Gmail, Exchange) use for duplicate suppression. However, because RFC 5321 does not mandate downstream inbox deduplication, the system is honestly characterized as **at-least-once delivery**.
5. **Per-Claim Fencing Token Guard:** When a worker claims an email, a unique fencing token (`claimToken`) is atomically assigned to the record. All mutations (success, retry, failure) strictly verify both `id`, `claimToken`, and `status: PROCESSING`. Even if the same worker instance later reclaims the record on a subsequent run, any delayed or stale operation from the previous claim cannot overwrite the newer state because the claim tokens differ.
6. **Execution Budget & Total Send Timeout:** To guarantee serverless operations terminate cleanly before the host execution deadline (e.g. 25s), the worker dynamically clamps `sendTimeoutMs` to at most `(maxExecutionSeconds * 1000 - 5000ms)`. This prevents starvation if an operator configures an overly generous timeout. Before every dispatch, remaining budget is verified against `sendTimeoutMs + 3000ms`. If insufficient time remains, unclaimed items are safely released back to `PENDING`.
7. **Active Socket Cancellation via AbortSignal:** The worker attaches an `AbortSignal` to every `sendMail` call. When `SMTP_SEND_TIMEOUT_MS` triggers, `controller.abort()` fires, causing Nodemailer's pool/transport to actively close and terminate the underlying TCP socket connection (`resource.close()`). In pooled transports, only the stalled connection is destroyed, allowing other concurrent pooled deliveries to proceed without disruption.

---

### 2. Environment Variables & Configuration

The email infrastructure requires the following server-side environment variables configured in `.env` or deployment secrets:

#### Core SMTP Coordinates
| Variable | Type | Required | Default / Description |
|---|---|---|---|
| `SMTP_HOST` | String | **Yes** | Hostname of SMTP server (e.g. `smtp.gmail.com`, `smtp.sendgrid.net`, `mail.institution.org`). |
| `SMTP_PORT` | Integer | No | Standard SMTP port: `465` (SSL/TLS) or `587` (STARTTLS). Defaults to `465` if secure, else `587`. |
| `SMTP_SECURE` | Boolean | No | `true` for Port 465 (SMTPS direct TLS). For Port 587, must be `false` with mandatory `requireTLS: true`. |
| `SMTP_USER` | String | **Yes** | Authenticated username or email address for the SMTP relay. |
| `SMTP_PASSWORD` | String | **Yes** | Authenticated application password or SMTP relay credential. |
| `SMTP_FROM_EMAIL`| String | **Yes** | Verified sender email address (e.g. `secretariat@aipp-praxis.org`). |
| `SMTP_FROM_NAME` | String | No | Display name (defaults to `"Athena Institute for Political Praxis"`). |
| `CRON_SECRET` | String | **Yes** | High-entropy server secret used to authenticate the worker cron endpoint. |

#### Configurable Throughput & Timeouts
| Variable | Type | Default | Clamped Range | Description |
|---|---|---|---|---|
| `SMTP_MAX_CONNECTIONS` | Integer | `3` | 1 – 10 | Max parallel pooled socket connections to SMTP relay. |
| `SMTP_MAX_MESSAGES` | Integer | `100` | 1 – 1000 | Max messages sent per pooled connection before recycling. |
| `SMTP_RATE_LIMIT` | Integer | `5` | 1 – 50 | Max messages per rate-limit window. |
| `SMTP_RATE_DELTA_MS` | Integer | `1000` | 250 – 60000 | Duration of rate-limit window in milliseconds (1s default). |
| `SMTP_CONNECTION_TIMEOUT_MS`| Integer | `10000` | 1000 – 60000 | TCP connection timeout (10s default). |
| `SMTP_GREETING_TIMEOUT_MS` | Integer | `10000` | 1000 – 60000 | SMTP greeting banner timeout (10s default). |
| `SMTP_SOCKET_TIMEOUT_MS` | Integer | `15000` | 2000 – 60000 | Socket inactivity timeout (15s default). |
| `SMTP_SEND_TIMEOUT_MS` | Integer | `15000` | 2000 – 60000 | Total operation timeout for single sendMail call (15s default). |

> **Security Note:** Never prefix SMTP environment variables with `NEXT_PUBLIC_`. These credentials must remain strictly server-side and are guarded against exposure in client bundles.

---

### 3. Transport Encryption & Security Rules

1. **Port 465 (Direct TLS):** Mandates `secure: true`. Rejecting any insecure port 465 configuration.
2. **Port 587 (Mandatory STARTTLS):** Requires `secure: false` and strictly enforces `requireTLS: true`. Nodemailer will abort the connection immediately if the server fails to upgrade to TLS.
3. **Custom Ports:** Custom ports mandate encryption (`secure: true` or `requireTLS: true`). Unencrypted plaintext SMTP is strictly forbidden in production.
4. **Certificate Verification:** Certificate validation (`rejectUnauthorized: true`, `minVersion: TLSv1.2`) is permanently enforced in production. Disabling certificate verification in production throws a configuration error.

---

### 4. Database Outbox Schema

The outbox is defined in `prisma/schema.prisma`:

```prisma
enum EmailStatus {
  PENDING
  PROCESSING
  ACCEPTED_BY_SMTP
  FAILED
  CANCELLED
}

model EmailOutbox {
  id              String       @id @default(cuid())
  idempotencyKey  String       @unique
  recipientEmail  String
  recipientName   String?
  subject         String
  textBody        String       @db.Text
  htmlBody        String?      @db.Text
  category        String       @default("GENERAL")
  status          EmailStatus  @default(PENDING)
  attemptCount    Int          @default(0)
  maxAttempts     Int          @default(5)
  scheduledAt     DateTime     @default(now())
  nextRetryAt     DateTime?
  lockedAt        DateTime?
  lockedBy        String?
  claimToken      String?
  acceptedAt      DateTime?
  failedAt        DateTime?
  lastError       String?      @db.Text
  createdAt       DateTime     @default(now())
  updatedAt       DateTime     @updatedAt

  @@index([status, scheduledAt, nextRetryAt])
  @@index([status, lockedAt])
  @@index([recipientEmail])
  @@index([category])
  @@index([createdAt])
}
```

---

### 5. How Application Modules Must Generate Idempotency Keys

Calling modules must generate **stable business-event idempotency keys** rather than timestamps or random tokens.

Use the provided builder:
```typescript
import { enqueueEmail, buildEventIdempotencyKey } from "@/lib/email/enqueue-service";

// Example 1: Inquiry receipt confirmation email
const idempotencyKey = buildEventIdempotencyKey("inquiry-confirmation", inquiry.id);
// Output: "inquiry-confirmation:cmwc123..."

// Example 2: Administrative notification
const adminKey = buildEventIdempotencyKey("admin-notification", inquiry.id, "superadmin");
// Output: "admin-notification:cmwc123...:superadmin"

// Example 3: Inquiry reply
const replyKey = buildEventIdempotencyKey("inquiry-reply", reply.id);
// Output: "inquiry-reply:cmwc456..."

const result = await enqueueEmail({
  recipientEmail: inquiry.email,
  recipientName: inquiry.fullName,
  subject: "AIPP Inquiry Registration Confirmation",
  textBody: `Your inquiry (${inquiry.referenceNumber}) has been received.`,
  category: "INQUIRY_CONFIRMATION",
  idempotencyKey,
});

if (result.isDuplicate) {
  // Safe retry: already registered in outbox
}
```

#### Key Rules for Idempotency Keys:
- Length: 8 to 128 characters.
- Format: `^[a-zA-Z0-9_.:-]+$` (letters, digits, colon, dot, hyphen, underscore).
- Never incorporate timestamps (`Date.now()`, `toISOString()`) or random values (`Math.random()`, `uuid()`).

---

### 6. Running the Background Email Worker

- **Endpoint:** `POST /api/cron/email-outbox`
- **Authentication:** Constant-time `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret: <CRON_SECRET>`
- **Optional Query Parameters:**
  - `batchSize`: Max emails to claim per execution (1–50, default `10`).
  - `maxSeconds`: Max runtime before graceful pause (5–55s, default `25`).

#### Example Invocations
```bash
# Direct HTTP curl trigger
curl -X POST "https://your-domain.org/api/cron/email-outbox?batchSize=15" \
  -H "Authorization: Bearer YOUR_CRON_SECRET"
```

---

### 7. Retry, Backoff & Error Sanitization

1. **Failure Classification:**
   - **Permanent (5xx):** Codes 550, 551, 552, 553, 554, or syntax/recipient rejection immediately mark `status: FAILED` with `failedAt: now`.
   - **Temporary (4xx / Network):** Codes 421, 450, 451, 452, socket timeouts, or connection drops schedule a retry with exponential backoff.
2. **Backoff Formula:**
   $$\text{delaySeconds} = \min\left(3600,\; 30 \times 2^{\text{attempt} - 1}\right) + \text{jitter}(0\dots 15)$$
3. **Password Scrubbing:** All recorded errors in `lastError` automatically redact passwords, auth tokens, and sensitive headers.

---

### 8. Testing Without Sending Real Emails

To test the email outbox and worker without sending real messages to external recipients:
- Use mocked transporters via `createSmtpTransport({ customTransport: mockTransport })`.
- Run the automated test suite:
  ```bash
  npx tsx scratch/test-phase4-email-infrastructure.js
  ```
- All test runs execute against an isolated test schema (`test_email_worker_suite`) and mock the network transport, ensuring zero external SMTP traffic is emitted.

---

### 9. Database Migration Recovery & Rollback Policy

In the event that migration `20261111003000_add_email_outbox` requires operational remediation, the engineering team must adhere to the following safety policy:

1. **Forward Corrective Migrations Preferred:**
   - Database schema evolution must always prefer new forward migrations rather than rolling back historical migrations.
   - If an index, column, or constraint requires adjustment, create a new forward Prisma migration (e.g. `20261111004000_update_email_outbox`).

2. **Preserve Prisma Migration History:**
   - **Never manually delete records from `_prisma_migrations`** as a routine rollback. Manual deletion corrupts Prisma checksum validation and causes future migration drift across environments.

3. **Never Use `CASCADE` as a Routine Rollback Mechanism:**
   - `CASCADE` clauses risk unintentional cascading drops across dependent entities and are strictly forbidden in routine operations.

4. **Exceptional Recovery Prerequisites:**
   - If exceptional rollback is ever contemplated in a disaster recovery scenario:
     a. **Verified Backup / Neon Restore Point:** An explicit, verified backup snapshot or verified Neon restore point must exist prior to executing any schema change.
     b. **Table Record Inspection:** Verify `SELECT count(*) FROM "EmailOutbox"`. If the table contains records, dropping the table permanently destroys outbound audit trails and undelivered queues (data-loss event).
     c. **Explicit Stakeholder Approval:** Destructive schema modifications require explicit management approval.

---

### 10. Production Migration & Deployment Status

Migration `20261111003000_add_email_outbox` was applied to the AIPP production PostgreSQL database on **November 11, 2026** via `npx prisma migrate deploy`.

| Dimension | Status | Verification Detail |
|---|---|---|
| **Production Migration** | **APPLIED & VERIFIED** | Migration `20261111003000_add_email_outbox` applied successfully. `_prisma_migrations` updated with exit code 0. |
| **Schema Parity** | **VERIFIED** | `public.EmailOutbox` (21 columns) and `public.EmailStatus` enum (5 states) created with 100% Prisma schema parity. |
| **Index Verification** | **VERIFIED** | 7 indexes (1 primary key, 1 unique, 5 compound/lookup indexes) confirmed in `pg_indexes`. |
| **Data Integrity** | **PRESERVED** | Baseline tables (`ContactInquiry: 160`, `AdminUser: 4`) completely preserved with zero data loss or alteration. |
| **Neon Backup Snapshot** | **CONFIRMED** | Pre-migration backup branch `pre-migration-phase4-backup` confirmed created in Neon Console prior to migration execution. |

#### Production Operational Rules:
1. `prisma db push` is strictly forbidden in production.
2. `prisma migrate reset` is strictly forbidden in production.
3. Zero destructive SQL, table truncation, or table drops will be executed.
4. Migration history in `_prisma_migrations` remains strictly immutable.
5. All future schema modifications must follow the forward additive migration protocol.
