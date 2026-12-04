import {
  escapeHtml,
  getCanonicalAppUrl,
  getInquiryNotificationEmail,
  isInquiryEmailEnabled,
} from "@/lib/email/inquiry-emails";
import { buildEventIdempotencyKey, enqueueEmail } from "@/lib/email/enqueue-service";
import type { Prisma } from "@prisma/client";

if (typeof window !== "undefined") {
  throw new Error("Form email service must never be imported in browser environments.");
}

export interface FormSubmissionEmailContext {
  submissionId: string;
  referenceNumber: string;
  formId: string;
  formTitle: string;
  formSlug: string;
  purpose: string;
  submitterName: string | null;
  submitterEmail: string | null;
  eventTitle?: string | null;
  sendConfirmationEmail: boolean;
  sendAdminNotification: boolean;
  submittedAt: Date;
}

export async function enqueueFormSubmissionEmails(
  ctx: FormSubmissionEmailContext,
  tx?: Prisma.TransactionClient
) {
  if (!isInquiryEmailEnabled()) {
    return;
  }

  const baseUrl = getCanonicalAppUrl();

  if (ctx.sendConfirmationEmail && ctx.submitterEmail) {
    const safeName = escapeHtml(ctx.submitterName || "Participant");
    const safeTitle = escapeHtml(ctx.formTitle);
    const safeRef = escapeHtml(ctx.referenceNumber);
    const safeEvent = ctx.eventTitle ? escapeHtml(ctx.eventTitle) : null;
    const subject = `AIPP Confirmation: ${ctx.formTitle} | ${ctx.referenceNumber}`;
    const formUrl = `${baseUrl}/forms/${ctx.formSlug}`;

    const textBody = [
      "ATHENA INSTITUTE FOR POLITICAL PRAXIS",
      "FORM SUBMISSION CONFIRMATION",
      "",
      `Dear ${ctx.submitterName || "Participant"},`,
      "",
      `Thank you for completing "${ctx.formTitle}"${ctx.eventTitle ? ` for ${ctx.eventTitle}` : ""}.`,
      `Your submission has been formally recorded.`,
      "",
      `Reference Number: ${ctx.referenceNumber}`,
      `Submitted At: ${ctx.submittedAt.toUTCString()}`,
      "",
      `Portal: ${formUrl}`,
      "Athena Institute for Political Praxis (AIPP)",
    ].join("\n");

    const htmlBody = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#334155;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
        <tr><td style="background:#081D2E;padding:28px 32px;border-bottom:3px solid #B09C4B;">
          <p style="margin:0 0 6px 0;color:#B09C4B;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;">Athena Institute for Political Praxis</p>
          <h1 style="margin:0;color:#FFFFFF;font-size:20px;font-weight:700;">Submission Confirmation</h1>
        </td></tr>
        <tr><td style="padding:28px 32px;">
          <p style="margin:0 0 14px 0;font-size:15px;font-weight:600;color:#081D2E;">Dear ${safeName},</p>
          <p style="margin:0 0 18px 0;font-size:14px;line-height:1.65;color:#334155;">
            Thank you for submitting <strong>${safeTitle}</strong>${safeEvent ? ` for <strong>${safeEvent}</strong>` : ""}. Your response has been recorded in our registry.
          </p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F8FAFC;border:1px solid #E2E8F0;border-left:4px solid #B09C4B;border-radius:4px;margin:20px 0;">
            <tr><td style="padding:14px 18px;">
              <p style="margin:0 0 4px 0;font-size:11px;font-weight:700;color:#64748B;text-transform:uppercase;letter-spacing:0.08em;">Reference Number</p>
              <p style="margin:0;font-family:ui-monospace,monospace;font-size:16px;font-weight:700;color:#081D2E;">${safeRef}</p>
            </td></tr>
          </table>
          <p style="margin:0;font-size:12px;color:#64748B;">Please retain this reference number for any follow-up with the AIPP Secretariat.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

    await enqueueEmail(
      {
        recipientEmail: ctx.submitterEmail,
        recipientName: ctx.submitterName || undefined,
        subject,
        textBody,
        htmlBody,
        category: "FORM_CONFIRMATION",
        idempotencyKey: buildEventIdempotencyKey("form-confirmation", ctx.submissionId),
        maxAttempts: 3,
      },
      tx
    );
  }

  const adminEmail = getInquiryNotificationEmail();
  if (ctx.sendAdminNotification && adminEmail) {
    const adminUrl = `${baseUrl}/admin/forms/${ctx.formId}`;
    const safeTitle = escapeHtml(ctx.formTitle);
    const safeRef = escapeHtml(ctx.referenceNumber);
    const safeName = escapeHtml(ctx.submitterName || "Anonymous / Not collected");
    const safeEmail = escapeHtml(ctx.submitterEmail || "Not collected");
    const safeEvent = ctx.eventTitle ? escapeHtml(ctx.eventTitle) : "Standalone Form";
    const subject = `[AIPP Form] New submission: ${ctx.formTitle} | ${ctx.referenceNumber}`;

    const textBody = [
      "AIPP ADMINISTRATIVE ALERT - NEW FORM SUBMISSION",
      "",
      `Form:       ${ctx.formTitle} (${ctx.purpose})`,
      `Reference:  ${ctx.referenceNumber}`,
      `Event:      ${ctx.eventTitle || "Standalone"}`,
      `Submitter:  ${ctx.submitterName || "Not collected"}`,
      `Email:      ${ctx.submitterEmail || "Not collected"}`,
      `Submitted:  ${ctx.submittedAt.toUTCString()}`,
      "",
      `View Responses in Admin: ${adminUrl}`,
    ].join("\n");

    const htmlBody = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#334155;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
        <tr><td style="background:#081D2E;padding:24px 32px;border-bottom:3px solid #B09C4B;">
          <p style="margin:0 0 4px 0;color:#B09C4B;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;">Administrative Notification</p>
          <h1 style="margin:0;color:#FFFFFF;font-size:19px;font-weight:700;">New Form Response Received</h1>
        </td></tr>
        <tr><td style="padding:28px 32px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;margin:0 0 22px 0;font-size:13px;">
            <tr><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#64748B;font-weight:600;width:130px;">Form</td><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#081D2E;font-weight:600;">${safeTitle}</td></tr>
            <tr><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#64748B;font-weight:600;">Reference</td><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#081D2E;font-family:ui-monospace,monospace;">${safeRef}</td></tr>
            <tr><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#64748B;font-weight:600;">Context</td><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#334155;">${safeEvent}</td></tr>
            <tr><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#64748B;font-weight:600;">Submitter</td><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#081D2E;">${safeName}</td></tr>
            <tr><td style="padding:10px 14px;color:#64748B;font-weight:600;">Email</td><td style="padding:10px 14px;color:#081D2E;">${safeEmail}</td></tr>
          </table>
          <a href="${adminUrl}" style="display:inline-block;padding:11px 22px;background:#0D2C49;color:#FFFFFF;font-size:13px;font-weight:600;text-decoration:none;border-radius:4px;">View Submissions in Admin &rarr;</a>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

    await enqueueEmail(
      {
        recipientEmail: adminEmail,
        recipientName: "AIPP Administration",
        subject,
        textBody,
        htmlBody,
        category: "FORM_ADMIN_NOTIFICATION",
        idempotencyKey: buildEventIdempotencyKey("form-admin-notification", ctx.submissionId),
        maxAttempts: 3,
      },
      tx
    );
  }
}

