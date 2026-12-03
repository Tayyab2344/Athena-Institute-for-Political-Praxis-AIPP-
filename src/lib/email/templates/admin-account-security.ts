import { escapeHtml } from "../inquiry-emails";

export interface RenderedAdminSecurityEmail {
  subject: string;
  textBody: string;
  htmlBody: string;
}

interface SecurityEmailLayoutParams {
  eyebrow: string;
  heading: string;
  subject: string;
  greeting: string;
  paragraphs: string[];
  calloutTitle?: string;
  calloutText?: string;
  actionLabel?: string;
  actionUrl?: string;
  footerNote: string;
  baseUrl: string;
}

function buildAdminSecurityEmailLayout(params: SecurityEmailLayoutParams): RenderedAdminSecurityEmail {
  const year = new Date().getFullYear();
  const safeSubject = escapeHtml(params.subject);
  const safeHeading = escapeHtml(params.heading);
  const safeEyebrow = escapeHtml(params.eyebrow);
  const safeGreeting = escapeHtml(params.greeting);
  const safeFooterNote = escapeHtml(params.footerNote);
  const safeBaseUrl = escapeHtml(params.baseUrl);
  const safeActionUrl = params.actionUrl ? escapeHtml(params.actionUrl) : undefined;
  const safeActionLabel = params.actionLabel ? escapeHtml(params.actionLabel) : undefined;

  const textLines: string[] = [
    "============================================================",
    "ATHENA INSTITUTE FOR POLITICAL PRAXIS",
    params.heading.toUpperCase(),
    "============================================================",
    "",
    params.greeting,
    "",
    ...params.paragraphs.flatMap((p) => [p, ""]),
  ];

  if (params.actionUrl) {
    textLines.push(`${params.actionLabel || "Security Action Link"}:`, params.actionUrl, "");
  }
  if (params.calloutTitle || params.calloutText) {
    textLines.push(`${params.calloutTitle ? `${params.calloutTitle}: ` : ""}${params.calloutText || ""}`, "");
  }

  textLines.push(
    params.footerNote,
    "",
    "------------------------------------------------------------",
    "Athena Institute for Political Praxis (AIPP)",
    `Official Portal: ${params.baseUrl}`,
    `© ${year} Athena Institute for Political Praxis. All rights reserved.`,
    "============================================================"
  );

  const htmlParagraphs = params.paragraphs
    .map((p) => `<p style="margin: 0 0 18px 0; font-size: 15px; color: #334155;">${escapeHtml(p)}</p>`)
    .join("\n              ");

  const actionBlock =
    safeActionUrl && safeActionLabel
      ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin: 8px 0 28px 0;">
                <tr>
                  <td align="center" style="background-color: #0a192f; border-radius: 6px;">
                    <a href="${safeActionUrl}" target="_blank" rel="noopener noreferrer" style="display: inline-block; padding: 14px 32px; font-size: 14px; font-weight: 600; color: #ffffff; text-decoration: none; border-radius: 6px; letter-spacing: 0.5px; border: 1px solid #d4af37;">
                      ${safeActionLabel}
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin: 0 0 8px 0; font-size: 13px; color: #64748b;">
                If the button above does not work, copy and paste this HTTPS link into your browser:
              </p>
              <p style="margin: 0 0 24px 0; font-size: 12px; color: #1e3a8a; word-break: break-all;">
                <a href="${safeActionUrl}" style="color: #1e3a8a; text-decoration: underline;">${safeActionUrl}</a>
              </p>`
      : "";

  const calloutBlock =
    params.calloutTitle || params.calloutText
      ? `<div style="background-color: #f8fafc; border-left: 3px solid #d4af37; padding: 14px 18px; margin-bottom: 24px;">
                <p style="margin: 0; font-size: 13px; color: #475569;">
                  ${params.calloutTitle ? `<strong>${escapeHtml(params.calloutTitle)}:</strong> ` : ""}${escapeHtml(params.calloutText || "")}
                </p>
              </div>`
      : "";

  const htmlBody = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeSubject}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b; line-height: 1.6;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
          <tr>
            <td style="background-color: #0a192f; padding: 34px 32px; text-align: left; border-bottom: 3px solid #d4af37;">
              <p style="margin: 0 0 6px 0; color: #d4af37; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 2px;">
                ${safeEyebrow}
              </p>
              <h1 style="margin: 0; color: #ffffff; font-size: 22px; font-weight: 600; letter-spacing: -0.5px;">
                ${safeHeading}
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 34px 32px;">
              <p style="margin: 0 0 16px 0; font-size: 15px; color: #334155;">
                ${safeGreeting}
              </p>
              ${htmlParagraphs}
              ${actionBlock}
              ${calloutBlock}
              <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
              <p style="margin: 0; font-size: 12px; color: #64748b; line-height: 1.5;">
                ${safeFooterNote}
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color: #f1f5f9; padding: 22px 32px; text-align: center; border-top: 1px solid #e2e8f0;">
              <p style="margin: 0 0 4px 0; font-size: 11px; color: #64748b; font-weight: 600;">
                Athena Institute for Political Praxis · Security Operations
              </p>
              <p style="margin: 0; font-size: 11px; color: #94a3b8;">
                ${safeBaseUrl} · © ${year} Athena Institute for Political Praxis
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: params.subject,
    textBody: textLines.join("\n"),
    htmlBody,
  };
}

/**
 * 1. Password Reset Request Email
 */
export function renderAdminPasswordResetEmail(params: {
  recipientName?: string | null;
  resetUrl: string;
  baseUrl: string;
  expiresInMinutes?: number;
}): RenderedAdminSecurityEmail {
  const ttl = params.expiresInMinutes ?? 30;
  return buildAdminSecurityEmailLayout({
    eyebrow: "AIPP Admin Security",
    heading: "Administrator Password Reset",
    subject: "Reset your AIPP administrator password",
    greeting: params.recipientName ? `Dear ${params.recipientName},` : "Dear Administrator,",
    paragraphs: [
      "A password reset was requested for your Athena Institute for Political Praxis Executive CMS administrator account.",
      "Use the single-use verification link below to choose a new password. Once completed, all active sessions will be signed out.",
    ],
    actionLabel: "Reset Administrator Password",
    actionUrl: params.resetUrl,
    calloutTitle: "Security Expiry",
    calloutText: `This reset link is single-use and expires in ${ttl} minutes.`,
    footerNote:
      "If you did not request a password reset, you can safely ignore this message. Your password and active sessions remain unchanged.",
    baseUrl: params.baseUrl,
  });
}

/**
 * 2. Password Changed / Reset Completed Security Notification Email
 */
export function renderAdminPasswordChangedEmail(params: {
  recipientName?: string | null;
  baseUrl: string;
  method: "RESET" | "CHANGE";
  occurredAt: Date;
}): RenderedAdminSecurityEmail {
  const actionSummary =
    params.method === "RESET"
      ? "Your AIPP administrator password was updated using a recovery link."
      : "Your AIPP administrator password was changed from your account security settings.";
  return buildAdminSecurityEmailLayout({
    eyebrow: "AIPP Admin Security Notification",
    heading: "Administrator Password Updated",
    subject: "Security alert: Your AIPP administrator password was changed",
    greeting: params.recipientName ? `Dear ${params.recipientName},` : "Dear Administrator,",
    paragraphs: [
      actionSummary,
      "For your protection, all active sessions associated with your administrator account have been terminated and will require fresh login.",
    ],
    calloutTitle: "Event Time (UTC)",
    calloutText: params.occurredAt.toISOString(),
    footerNote:
      "If you did not authorize this change, contact the Super Administrator immediately to lock and audit your account.",
    baseUrl: params.baseUrl,
  });
}

/**
 * 3. Email Change Verification Link (sent to the requested new email address)
 */
export function renderAdminEmailChangeVerificationEmail(params: {
  recipientName?: string | null;
  verificationUrl: string;
  baseUrl: string;
  expiresInMinutes?: number;
}): RenderedAdminSecurityEmail {
  const ttl = params.expiresInMinutes ?? 30;
  return buildAdminSecurityEmailLayout({
    eyebrow: "AIPP Admin Email Verification",
    heading: "Confirm Your New Admin Email Address",
    subject: "Verify your new AIPP administrator email address",
    greeting: params.recipientName ? `Dear ${params.recipientName},` : "Dear Administrator,",
    paragraphs: [
      "You requested to update the sign-in email address for your AIPP Executive CMS administrator account to this address.",
      "Open the verification link below while signed in to confirm this change. Your email address will not change until verification succeeds.",
    ],
    actionLabel: "Verify New Email Address",
    actionUrl: params.verificationUrl,
    calloutTitle: "Verification Window",
    calloutText: `This single-use verification link expires in ${ttl} minutes.`,
    footerNote:
      "If you did not request this email address change, disregard this message and no change will occur.",
    baseUrl: params.baseUrl,
  });
}

/**
 * 4. Email Change Requested Alert (sent to the existing/old email address)
 */
export function renderAdminEmailChangeRequestedAlertEmail(params: {
  recipientName?: string | null;
  maskedTargetEmail: string;
  baseUrl: string;
  occurredAt: Date;
  expiresInMinutes?: number;
}): RenderedAdminSecurityEmail {
  const ttl = params.expiresInMinutes ?? 30;
  return buildAdminSecurityEmailLayout({
    eyebrow: "AIPP Admin Security Alert",
    heading: "Email Address Change Requested",
    subject: "Security alert: Email change requested for your AIPP account",
    greeting: params.recipientName ? `Dear ${params.recipientName},` : "Dear Administrator,",
    paragraphs: [
      `A request was submitted to change your AIPP administrator account email address to ${params.maskedTargetEmail}.`,
      `Your current email address remains active unless the verification link is confirmed within ${ttl} minutes.`,
    ],
    calloutTitle: "Event Time (UTC)",
    calloutText: params.occurredAt.toISOString(),
    footerNote:
      "If you did not initiate this request, change your password immediately from Account Settings and notify the Super Administrator.",
    baseUrl: params.baseUrl,
  });
}

/**
 * 5. Email Successfully Changed Notification (sent to old & new addresses)
 */
export function renderAdminEmailChangedNotificationEmail(params: {
  recipientName?: string | null;
  audience: "OLD_ADDRESS" | "NEW_ADDRESS";
  newEmailMasked: string;
  baseUrl: string;
  occurredAt: Date;
}): RenderedAdminSecurityEmail {
  const detail =
    params.audience === "OLD_ADDRESS"
      ? `The sign-in email address for your AIPP administrator account has been changed to ${params.newEmailMasked}. Future administrative notifications and logins will use the new address.`
      : "This email address is now verified as the active sign-in email for your AIPP Executive CMS administrator account.";
  return buildAdminSecurityEmailLayout({
    eyebrow: "AIPP Admin Security Confirmation",
    heading: "Administrator Email Address Updated",
    subject: "Security notice: AIPP administrator email address changed",
    greeting: params.recipientName ? `Dear ${params.recipientName},` : "Dear Administrator,",
    paragraphs: [
      detail,
      "All active administrator sessions have been revoked for security. Please sign in again using the updated email address.",
    ],
    calloutTitle: "Event Time (UTC)",
    calloutText: params.occurredAt.toISOString(),
    footerNote:
      params.audience === "OLD_ADDRESS"
        ? "If you did not authorize this update, contact the Super Administrator immediately."
        : "You can now sign in at the AIPP Admin Portal using your new email address and current password.",
    baseUrl: params.baseUrl,
  });
}

