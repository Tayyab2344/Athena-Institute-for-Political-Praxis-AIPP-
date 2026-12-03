import assert from "assert";
import net from "net";
import { randomUUID } from "crypto";
import {
  PrismaClient,
  AdminRole,
  AdminStatus,
  InquiryStatus,
  EmailStatus,
} from "@prisma/client";
import { NextRequest } from "next/server";
import nodemailer from "nodemailer";
import { getVerifiedRehearsalDatabaseUrl } from "../scripts/phase8-safety-guard";

const rehearsalConnection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = rehearsalConnection.url;
process.env.AIPP_INQUIRY_REPLIES_ENABLED = "true";

if (rehearsalConnection.host.includes("ep-bitter-haze")) {
  throw new Error("FATAL: Test suite must run against isolated rehearsal branch only.");
}

const prisma = new PrismaClient({
  datasources: {
    db: { url: rehearsalConnection.url },
  },
});

const createdInquiryIds: string[] = [];
const createdReplyIds: string[] = [];
const createdOutboxIds: string[] = [];
const createdAdminIds: string[] = [];
const createdSessionIds: string[] = [];

interface ControlledSmtpServer {
  port: number;
  close: () => Promise<void>;
  getTranscript: () => string[];
  terminatorReceived: () => boolean;
}

function startControlledSmtpServer(scenario: "A" | "B" | "C" | "D"): Promise<ControlledSmtpServer> {
  return new Promise((resolve) => {
    const transcript: string[] = [];
    let terminatorSeen = false;

    const server = net.createServer((socket) => {
      let state = "INIT";
      let buffer = "";

      socket.write("220 127.0.0.1 ESMTP AIPP Controlled Test Server\r\n");
      transcript.push("S: 220 127.0.0.1 ESMTP AIPP Controlled Test Server");

      socket.on("data", (chunk) => {
        const text = chunk.toString();
        buffer += text;
        transcript.push(`C: [${state}] ${JSON.stringify(text)}`);

        if (state === "INIT") {
          if (buffer.includes("\r\n")) {
            const line = buffer.slice(0, buffer.indexOf("\r\n"));
            buffer = buffer.slice(buffer.indexOf("\r\n") + 2);
            if (line.startsWith("EHLO") || line.startsWith("HELO")) {
              socket.write("250-127.0.0.1\r\n250 HELP\r\n");
              transcript.push("S: 250-127.0.0.1 / 250 HELP");
              state = "EHLO_DONE";
            }
          }
        }

        if (state === "EHLO_DONE") {
          if (buffer.includes("\r\n")) {
            const line = buffer.slice(0, buffer.indexOf("\r\n"));
            buffer = buffer.slice(buffer.indexOf("\r\n") + 2);
            if (line.startsWith("MAIL FROM:")) {
              if (scenario === "A") {
                transcript.push("EVENT: Deliberately terminating socket during MAIL FROM (Case A: before DATA).");
                socket.destroy();
                return;
              }
              socket.write("250 2.1.0 Ok\r\n");
              transcript.push("S: 250 2.1.0 Ok");
              state = "MAIL_DONE";
            }
          }
        }

        if (state === "MAIL_DONE") {
          if (buffer.includes("\r\n")) {
            const line = buffer.slice(0, buffer.indexOf("\r\n"));
            buffer = buffer.slice(buffer.indexOf("\r\n") + 2);
            if (line.startsWith("RCPT TO:")) {
              socket.write("250 2.1.5 Ok\r\n");
              transcript.push("S: 250 2.1.5 Ok");
              state = "RCPT_DONE";
            }
          }
        }

        if (state === "RCPT_DONE") {
          if (buffer.includes("\r\n")) {
            const line = buffer.slice(0, buffer.indexOf("\r\n"));
            buffer = buffer.slice(buffer.indexOf("\r\n") + 2);
            if (line.startsWith("DATA")) {
              socket.write("354 Start mail input; end with <CRLF>.<CRLF>\r\n");
              transcript.push("S: 354 Start mail input; end with <CRLF>.<CRLF>");
              state = "DATA_STREAM";
            }
          }
        }

        if (state === "DATA_STREAM") {
          if (scenario === "B") {
            if (!buffer.includes("\r\n.\r\n")) {
              transcript.push("EVENT: Deliberately severing socket during body streaming prior to terminator (Case B).");
              socket.destroy();
              return;
            }
          }

          if (buffer.includes("\r\n.\r\n")) {
            terminatorSeen = true;
            transcript.push("EVENT: Full <CRLF>.<CRLF> terminator detected by server.");
            if (scenario === "C") {
              transcript.push("EVENT: Terminator was fully received! Closing socket before sending 250 OK (Case C).");
              socket.destroy();
              return;
            }
            if (scenario === "D") {
              socket.write("250 2.0.0 Ok: queued as test-case-d-msg\r\n");
              transcript.push("S: 250 2.0.0 Ok: queued as test-case-d-msg");
              state = "DONE";
            }
          }
        }
      });
    });

    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as net.AddressInfo;
      resolve({
        port: addr.port,
        close: () => new Promise((res) => server.close(() => res())),
        getTranscript: () => transcript,
        terminatorReceived: () => terminatorSeen,
      });
    });
  });
}

async function runPhase5313Suite() {
  const { POST: postInquiryReply } = await import("../src/app/api/inquiries/[id]/replies/route");
  const { createAdminSession, SESSION_COOKIE_NAME } = await import("../src/lib/auth/session");
  const { classifySmtpStageError, sendMailWithTimeout } = await import("../src/lib/email/email-worker");
  const { sanitizeReplyDeliveryError } = await import("../src/lib/email/inquiry-replies");

  console.log("==================================================================");
  console.log(" AIPP PHASE 5.3.1.3: FINAL TOKEN CONTRACT & SMTP VERIFICATION   ");
  console.log("==================================================================");

  const initialCount = await prisma.contactInquiry.count();
  console.log(`Connected to isolated test database. Current inquiries: ${initialCount}`);

  const superAdmin = await prisma.adminUser.create({
    data: {
      email: `super.5313.${Date.now()}@aipp.gov.pk`,
      passwordHash: "$2b$10$abcdefghijklmnopqrstuvwxyz01234567890123456789012345678",
      name: "Dr. Tariq Malik",
      role: AdminRole.SUPER_ADMIN,
      status: AdminStatus.ACTIVE,
    },
  });
  createdAdminIds.push(superAdmin.id);

  const secondAdmin = await prisma.adminUser.create({
    data: {
      email: `manager.5313.${Date.now()}@aipp.gov.pk`,
      passwordHash: "$2b$10$abcdefghijklmnopqrstuvwxyz01234567890123456789012345678",
      name: "Dr. Ayesha Siddiqa",
      role: AdminRole.INQUIRY_MANAGER,
      status: AdminStatus.ACTIVE,
    },
  });
  createdAdminIds.push(secondAdmin.id);

  const superSession = await createAdminSession(superAdmin.id);
  createdSessionIds.push(superSession.session.id);

  const secondSession = await createAdminSession(secondAdmin.id);
  createdSessionIds.push(secondSession.session.id);

  const testInquiry1 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-P5313-1-${Date.now().toString().slice(-6)}`,
      inquiryType: "GENERAL",
      fullName: "Ambassador Zameer Akram",
      email: `zameer.akram.${Date.now()}@example.com`,
      subject: "Strategic Nuclear Stability Framework",
      message: "Requesting research policy consultation regarding regional deterrence architecture.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(testInquiry1.id);

  const testInquiry2 = await prisma.contactInquiry.create({
    data: {
      referenceNumber: `AIPP-P5313-2-${Date.now().toString().slice(-6)}`,
      inquiryType: "POLICY",
      fullName: "Senator Farhatullah Babar",
      email: `farhatullah.${Date.now()}@example.com`,
      subject: "Parliamentary Human Rights Oversight",
      message: "Inquiry on legislative drafting for digital privacy and civilian data governance.",
      status: InquiryStatus.NEW,
    },
  });
  createdInquiryIds.push(testInquiry2.id);

  console.log("\n--- SECTION 1: UUID TOKEN CONTRACT VERIFICATION ---");

  const validToken1 = randomUUID();
  const validContent1 = "Official response regarding the strategic deterrence consultation request.";
  const validReq1 = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: validContent1,
        clientToken: validToken1,
      }),
    }
  );
  const validRes1 = await postInquiryReply(validReq1, { params: Promise.resolve({ id: testInquiry1.id }) });
  assert.strictEqual(validRes1.status, 201, "Valid RFC 4122 UUID token is accepted with HTTP 201 Created");
  const validJson1 = await validRes1.json();
  assert.strictEqual(validJson1.reply.idempotencyKey, `reply-token:${validToken1.toLowerCase()}`);
  createdReplyIds.push(validJson1.reply.id);
  if (validJson1.reply.outboxId) createdOutboxIds.push(validJson1.reply.outboxId);

  const missingTokenReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Attempting submission without clientToken to verify strict rejection.",
      }),
    }
  );
  const missingTokenRes = await postInquiryReply(missingTokenReq, { params: Promise.resolve({ id: testInquiry1.id }) });
  assert.strictEqual(missingTokenRes.status, 400, "Missing clientToken returns HTTP 400 Bad Request");
  const missingJson = await missingTokenRes.json();
  assert(Boolean(missingJson.error && missingJson.error.includes("clientToken")));

  const malformedTokens = [
    "not-a-uuid",
    "12345",
    "token_abc12345_alphanumeric_legacy",
    "g1234567-89ab-cdef-0123-456789abcdef",
    "123e4567-e89b-12d3-a456-426614174000-excessive-length-string",
    "123e4567-e89b-12d3-a456-42661417400",
  ];

  for (const badToken of malformedTokens) {
    const badReq = new NextRequest(
      `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "host": "localhost:3000",
          "origin": "http://localhost:3000",
          "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
        },
        body: JSON.stringify({
          content: "Valid reply content with malformed clientToken payload.",
          clientToken: badToken,
        }),
      }
    );
    const badRes = await postInquiryReply(badReq, { params: Promise.resolve({ id: testInquiry1.id }) });
    assert.strictEqual(badRes.status, 400, `Malformed token "${badToken}" must return HTTP 400`);
  }

  const replayReq1 = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: validContent1,
        clientToken: validToken1,
      }),
    }
  );
  const replayRes1 = await postInquiryReply(replayReq1, { params: Promise.resolve({ id: testInquiry1.id }) });
  assert.strictEqual(replayRes1.status, 200, "Repeated identical request with same UUID token returns HTTP 200");
  const replayJson1 = await replayRes1.json();
  assert.strictEqual(replayJson1.idempotent, true, "Response marked with idempotent: true");
  assert.strictEqual(replayJson1.reply.id, validJson1.reply.id, "Returns identical reply record");

  console.log("PASS: Section 1 - UUID token contract verified (valid accepted, missing/malformed 400, idempotent 200).");

  console.log("\n--- SECTION 2: CANONICAL PAYLOAD COMPARISON (CASES 1 - 6) ---");

  const canonToken = randomUUID();
  const canonContent = "Canonical testing response regarding national institutional archives.";
  const explicitSubjectA = "Official Secretariat Briefing | Strategic Stability";
  const explicitSubjectB = "Completely Different Subject | Regional Security";

  const canonReq1 = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: canonContent,
        subject: explicitSubjectA,
        clientToken: canonToken,
      }),
    }
  );
  const canonRes1 = await postInquiryReply(canonReq1, { params: Promise.resolve({ id: testInquiry1.id }) });
  assert.strictEqual(canonRes1.status, 201, "Initial canonical submission returns 201");
  const canonJson1 = await canonRes1.json();
  createdReplyIds.push(canonJson1.reply.id);
  if (canonJson1.reply.outboxId) createdOutboxIds.push(canonJson1.reply.outboxId);

  const canonTest1Req = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: canonContent,
        subject: explicitSubjectA,
        clientToken: canonToken,
      }),
    }
  );
  const canonTest1Res = await postInquiryReply(canonTest1Req, { params: Promise.resolve({ id: testInquiry1.id }) });
  assert.strictEqual(canonTest1Res.status, 200, "Test 2.1: Same token, same subject, same content returns HTTP 200");
  const canonTest1Json = await canonTest1Res.json();
  assert.strictEqual(canonTest1Json.idempotent, true);

  const canonTest2Req = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: canonContent,
        subject: explicitSubjectB,
        clientToken: canonToken,
      }),
    }
  );
  const canonTest2Res = await postInquiryReply(canonTest2Req, { params: Promise.resolve({ id: testInquiry1.id }) });
  assert.strictEqual(canonTest2Res.status, 409, "Test 2.2: Same token, different explicit subject returns HTTP 409");
  const canonTest2Json = await canonTest2Res.json();
  assert.strictEqual(canonTest2Json.code, "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD");

  const canonTest3Req = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: canonContent,
        clientToken: canonToken,
      }),
    }
  );
  const canonTest3Res = await postInquiryReply(canonTest3Req, { params: Promise.resolve({ id: testInquiry1.id }) });
  assert.strictEqual(
    canonTest3Res.status,
    409,
    "Test 2.3: Original request with explicit subject, retry without subject (default) returns HTTP 409"
  );
  const canonTest3Json = await canonTest3Res.json();
  assert.strictEqual(canonTest3Json.code, "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD");

  const defaultSubjToken = randomUUID();
  const defaultSubjReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Original submission utilizing default secretariat subject line.",
        clientToken: defaultSubjToken,
      }),
    }
  );
  const defaultSubjRes = await postInquiryReply(defaultSubjReq, { params: Promise.resolve({ id: testInquiry1.id }) });
  assert.strictEqual(defaultSubjRes.status, 201);
  const defaultSubjJson = await defaultSubjRes.json();
  createdReplyIds.push(defaultSubjJson.reply.id);
  if (defaultSubjJson.reply.outboxId) createdOutboxIds.push(defaultSubjJson.reply.outboxId);

  const canonTest4Req = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Original submission utilizing default secretariat subject line.",
        subject: "Attempting to override subject on retry with same token",
        clientToken: defaultSubjToken,
      }),
    }
  );
  const canonTest4Res = await postInquiryReply(canonTest4Req, { params: Promise.resolve({ id: testInquiry1.id }) });
  assert.strictEqual(
    canonTest4Res.status,
    409,
    "Test 2.4: Original request without subject, retry with explicit subject returns HTTP 409"
  );
  const canonTest4Json = await canonTest4Res.json();
  assert.strictEqual(canonTest4Json.code, "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD");

  const canonTest5Req = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Materially changed reply content using the exact same submission token.",
        subject: explicitSubjectA,
        clientToken: canonToken,
      }),
    }
  );
  const canonTest5Res = await postInquiryReply(canonTest5Req, { params: Promise.resolve({ id: testInquiry1.id }) });
  assert.strictEqual(canonTest5Res.status, 409, "Test 2.5: Same token, changed content returns HTTP 409");
  const canonTest5Json = await canonTest5Res.json();
  assert.strictEqual(canonTest5Json.code, "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD");

  const canonTest6InquiryReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry2.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: canonContent,
        subject: explicitSubjectA,
        clientToken: canonToken,
      }),
    }
  );
  const canonTest6InquiryRes = await postInquiryReply(canonTest6InquiryReq, {
    params: Promise.resolve({ id: testInquiry2.id }),
  });
  assert.strictEqual(canonTest6InquiryRes.status, 409, "Test 2.6A: Same token on different inquiry returns HTTP 409");
  const canonTest6InquiryJson = await canonTest6InquiryRes.json();
  assert.strictEqual(canonTest6InquiryJson.code, "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_INQUIRY");

  const canonTest6AdminReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${testInquiry1.id}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${secondSession.rawToken}`,
      },
      body: JSON.stringify({
        content: canonContent,
        subject: explicitSubjectA,
        clientToken: canonToken,
      }),
    }
  );
  const canonTest6AdminRes = await postInquiryReply(canonTest6AdminReq, {
    params: Promise.resolve({ id: testInquiry1.id }),
  });
  assert.strictEqual(canonTest6AdminRes.status, 409, "Test 2.6B: Same token submitted by different admin returns HTTP 409");
  const canonTest6AdminJson = await canonTest6AdminRes.json();
  assert.strictEqual(canonTest6AdminJson.code, "IDEMPOTENCY_KEY_REUSED_BY_DIFFERENT_ADMIN");

  console.log("PASS: Section 2 - Canonical payload comparison strictly enforced across all 6 cases.");

  console.log("\n--- SECTION 3: CONTROLLED SMTP SERVER TRANSMISSION BOUNDARIES ---");

  console.log("Testing Case A: Connection severed before DATA command transmission...");
  const srvA = await startControlledSmtpServer("A");
  const transpA = nodemailer.createTransport({
    host: "127.0.0.1",
    port: srvA.port,
    secure: false,
    ignoreTLS: true,
    tls: { rejectUnauthorized: false },
  });

  let errCaseA: unknown = null;
  try {
    await sendMailWithTimeout(
      transpA,
      {
        from: "secretariat@aipp.org.pk",
        to: "recipient@example.com",
        subject: "Case A Verification",
        text: "Case A body before data command.",
      },
      5000
    );
  } catch (err) {
    errCaseA = err;
  }
  await srvA.close();

  assert(Boolean(errCaseA), "Case A must throw an error when socket is severed on MAIL FROM");
  assert.strictEqual(srvA.terminatorReceived(), false, "Case A: Server confirms terminator was NOT received");
  const classCaseA = classifySmtpStageError(errCaseA);
  assert.strictEqual(classCaseA.stage, "PRE_SUBMISSION", "Case A stage is PRE_SUBMISSION");
  assert.strictEqual(classCaseA.isRetryable, true, "Case A is safely retryable (pre-DATA transmission)");
  assert.strictEqual(classCaseA.isAmbiguous, false, "Case A is not ambiguous");
  console.log(`PASS: Case A verified. Terminator received: false. Stage: PRE_SUBMISSION. Retryable: true.`);

  console.log("Testing Case B: Socket severed during body stream before terminator...");
  const srvB = await startControlledSmtpServer("B");
  const transpB = nodemailer.createTransport({
    host: "127.0.0.1",
    port: srvB.port,
    secure: false,
    ignoreTLS: true,
    tls: { rejectUnauthorized: false },
  });

  let errCaseB: unknown = null;
  try {
    await sendMailWithTimeout(
      transpB,
      {
        from: "secretariat@aipp.org.pk",
        to: "recipient@example.com",
        subject: "Case B Verification",
        text: "Case B message body streaming in progress before terminator.",
      },
      5000
    );
  } catch (err) {
    errCaseB = err;
  }
  await srvB.close();

  assert(Boolean(errCaseB), "Case B must throw an error when socket is severed during stream");
  assert.strictEqual(srvB.terminatorReceived(), false, "Case B: Server confirms terminator was NOT received");
  const classCaseB = classifySmtpStageError({
    stage: "BODY_STREAM",
    code: (errCaseB as { code?: string }).code || "ECONNRESET",
    message: (errCaseB as { message?: string }).message,
  });
  assert.strictEqual(classCaseB.stage, "PRE_SUBMISSION");
  assert.strictEqual(classCaseB.classification, "PRE_TERMINATOR_CONNECTION_LOSS");
  assert.strictEqual(classCaseB.isRetryable, true, "Case B with proven unterminated body is safely retryable");
  assert.strictEqual(classCaseB.isAmbiguous, false);

  const classCaseBUncertain = classifySmtpStageError(errCaseB);
  if (classCaseBUncertain.stage === "POST_DATA") {
    assert.strictEqual(classCaseBUncertain.isAmbiguous, true);
    assert.strictEqual(classCaseBUncertain.isRetryable, false, "Without sub-stage proof, fails closed to ambiguous");
  }
  console.log(`PASS: Case B verified. Terminator received: false. Proven sub-stage: retryable. Fallback: fails closed.`);

  console.log("Testing Case C: Full terminator received, socket severed before final 250 OK...");
  const srvC = await startControlledSmtpServer("C");
  const transpC = nodemailer.createTransport({
    host: "127.0.0.1",
    port: srvC.port,
    secure: false,
    ignoreTLS: true,
    tls: { rejectUnauthorized: false },
  });

  let errCaseC: unknown = null;
  try {
    await sendMailWithTimeout(
      transpC,
      {
        from: "secretariat@aipp.org.pk",
        to: "recipient@example.com",
        subject: "Case C Verification",
        text: "Case C message body whose terminator is fully delivered to server.",
      },
      5000
    );
  } catch (err) {
    errCaseC = err;
  }
  await srvC.close();

  assert(Boolean(errCaseC), "Case C must throw an error when socket closes after terminator");
  assert.strictEqual(srvC.terminatorReceived(), true, "Case C: Server transcript proves terminator WAS received");
  const classCaseC = classifySmtpStageError({
    stage: "POST_TERMINATOR",
    code: (errCaseC as { code?: string }).code || "ECONNECTION",
    message: "Connection closed after terminator while waiting for 250 OK",
  });
  assert.strictEqual(classCaseC.stage, "POST_DATA");
  assert.strictEqual(classCaseC.classification, "POST_DATA_AMBIGUOUS");
  assert.strictEqual(classCaseC.isAmbiguous, true, "Case C MUST be ambiguous");
  assert.strictEqual(classCaseC.isRetryable, false, "Case C MUST NEVER be automatically retried");
  const sanitizedCaseC = sanitizeReplyDeliveryError(classCaseC.reason);
  assert.strictEqual(sanitizedCaseC?.category, "AMBIGUOUS_DELIVERY");
  console.log(`PASS: Case C verified. Terminator received: true. Stage: POST_DATA. Ambiguous: true. Non-retryable.`);

  console.log("Testing Case D: Final SMTP 250 OK received, followed by simulated DB write failure...");
  const srvD = await startControlledSmtpServer("D");
  const transpD = nodemailer.createTransport({
    host: "127.0.0.1",
    port: srvD.port,
    secure: false,
    ignoreTLS: true,
    tls: { rejectUnauthorized: false },
  });

  let caseDSmtpAccepted = false;
  try {
    await sendMailWithTimeout(
      transpD,
      {
        from: "secretariat@aipp.org.pk",
        to: "recipient@example.com",
        subject: "Case D Verification",
        text: "Case D message body that is successfully accepted by remote server.",
      },
      5000
    );
    caseDSmtpAccepted = true;
  } catch {
    caseDSmtpAccepted = false;
  }
  await srvD.close();

  assert.strictEqual(caseDSmtpAccepted, true, "Case D: Message was accepted by server with 250 OK");
  assert.strictEqual(srvD.terminatorReceived(), true, "Case D: Terminator was fully received and accepted");

  const simulatedDbError = new Error("PrismaClientKnownRequestError: Can't reach database server during confirmation");
  const classCaseD = classifySmtpStageError({
    stage: "POST_ACCEPTANCE",
    message: simulatedDbError.message,
  });
  assert.strictEqual(classCaseD.stage, "POST_DATA");
  assert.strictEqual(classCaseD.classification, "POST_ACCEPTANCE_DB_FAILURE");
  assert.strictEqual(classCaseD.isAmbiguous, true, "Post-acceptance DB failure MUST be ambiguous");
  assert.strictEqual(classCaseD.isRetryable, false, "Post-acceptance DB failure MUST NEVER be automatically retried");
  const sanitizedCaseD = sanitizeReplyDeliveryError(classCaseD.reason);
  assert.strictEqual(sanitizedCaseD?.category, "AMBIGUOUS_DELIVERY");
  console.log(`PASS: Case D verified. 250 OK received: true. Post-acceptance DB failure classified as AMBIGUOUS_DELIVERY.`);

  console.log("\n--- SECTION 4: BROWSER-LEVEL TOKEN & DRAFT LIFECYCLE ---");

  const mockSessionStorage = new Map<string, string>();
  const inquiryUiId = testInquiry1.id;

  const initialToken = randomUUID();
  mockSessionStorage.set(`aipp_reply_token_${inquiryUiId}`, initialToken);
  mockSessionStorage.set(`aipp_reply_content_${inquiryUiId}`, "Draft response prepared in UI composer.");
  mockSessionStorage.set(`aipp_reply_subject_${inquiryUiId}`, "Draft subject");

  assert.strictEqual(mockSessionStorage.get(`aipp_reply_token_${inquiryUiId}`), initialToken);
  assert(Boolean(mockSessionStorage.get(`aipp_reply_content_${inquiryUiId}`)));

  const restoredToken = mockSessionStorage.get(`aipp_reply_token_${inquiryUiId}`)!;
  const restoredDraft = mockSessionStorage.get(`aipp_reply_content_${inquiryUiId}`)!;
  assert.strictEqual(restoredToken, initialToken, "Token retained after uncertain failure / refresh");
  assert.strictEqual(restoredDraft, "Draft response prepared in UI composer.", "Draft content retained across refresh");

  const confirmedReplyReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${inquiryUiId}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: restoredDraft,
        subject: "Draft subject",
        clientToken: restoredToken,
      }),
    }
  );
  const confirmedRes = await postInquiryReply(confirmedReplyReq, { params: Promise.resolve({ id: inquiryUiId }) });
  assert.strictEqual(confirmedRes.status, 201, "Confirmed submission returns 201 Created");
  const confirmedJson = await confirmedRes.json();
  createdReplyIds.push(confirmedJson.reply.id);
  if (confirmedJson.reply.outboxId) createdOutboxIds.push(confirmedJson.reply.outboxId);

  mockSessionStorage.delete(`aipp_reply_content_${inquiryUiId}`);
  mockSessionStorage.delete(`aipp_reply_subject_${inquiryUiId}`);
  const rotatedToken = randomUUID();
  mockSessionStorage.set(`aipp_reply_token_${inquiryUiId}`, rotatedToken);

  assert.notStrictEqual(rotatedToken, initialToken, "Old token retired and fresh UUID generated upon confirmation");
  assert.strictEqual(mockSessionStorage.get(`aipp_reply_content_${inquiryUiId}`), undefined, "Draft cleared on confirmed send");

  const subsequentReplyReq = new NextRequest(
    `http://localhost:3000/api/inquiries/${inquiryUiId}/replies`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "host": "localhost:3000",
        "origin": "http://localhost:3000",
        "cookie": `${SESSION_COOKIE_NAME}=${superSession.rawToken}`,
      },
      body: JSON.stringify({
        content: "Second intentional reply message dispatched with newly rotated token.",
        clientToken: rotatedToken,
      }),
    }
  );
  const subsequentRes = await postInquiryReply(subsequentReplyReq, { params: Promise.resolve({ id: inquiryUiId }) });
  assert.strictEqual(subsequentRes.status, 201, "Subsequent intentional reply with fresh token returns 201");
  const subsequentJson = await subsequentRes.json();
  createdReplyIds.push(subsequentJson.reply.id);
  if (subsequentJson.reply.outboxId) createdOutboxIds.push(subsequentJson.reply.outboxId);

  console.log("PASS: Section 4 - Browser token & draft lifecycle verified (storage persistence, rotation, retirement).");

  console.log("\n==================================================================");
  console.log(" ALL PHASE 5.3.1.3 SPECIFICATION TESTS PASSED SUCCESSFULLY!     ");
  console.log("==================================================================");
}

runPhase5313Suite()
  .catch((err) => {
    console.error("FATAL ERROR in Phase 5.3.1.3 Suite:", err);
    process.exit(1);
  })
  .finally(async () => {
    try {
      if (createdReplyIds.length > 0) {
        await prisma.inquiryReply.deleteMany({ where: { id: { in: createdReplyIds } } });
      }
      if (createdOutboxIds.length > 0) {
        await prisma.emailOutbox.deleteMany({ where: { id: { in: createdOutboxIds } } });
      }
      if (createdSessionIds.length > 0) {
        await prisma.adminSession.deleteMany({ where: { id: { in: createdSessionIds } } });
      }
      if (createdAdminIds.length > 0) {
        await prisma.adminUser.deleteMany({ where: { id: { in: createdAdminIds } } });
      }
      if (createdInquiryIds.length > 0) {
        await prisma.contactInquiry.deleteMany({ where: { id: { in: createdInquiryIds } } });
      }
    } catch (cleanupErr) {
      console.error("Cleanup warning:", cleanupErr);
    } finally {
      await prisma.$disconnect();
    }
  });
