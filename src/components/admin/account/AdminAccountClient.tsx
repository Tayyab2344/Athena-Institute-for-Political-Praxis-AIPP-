"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { AdminRole } from "@prisma/client";
import AdminPageHeader from "@/components/admin/AdminPageHeader";

export interface AdminAccountSummary {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  lastLoginAt: string | null;
  pendingEmailChange: {
    maskedEmail: string;
    expiresAt: string;
  } | null;
}

interface AdminAccountClientProps {
  account: AdminAccountSummary;
}

export default function AdminAccountClient({ account }: AdminAccountClientProps) {
  const router = useRouter();

  // Change Password State
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [pwdSubmitting, setPwdSubmitting] = useState(false);
  const [pwdError, setPwdError] = useState("");
  const [pwdSuccess, setPwdSuccess] = useState("");

  // Change Email State
  const [newEmail, setNewEmail] = useState("");
  const [emailAuthPassword, setEmailAuthPassword] = useState("");
  const [showEmailAuthPwd, setShowEmailAuthPwd] = useState(false);
  const [emailSubmitting, setEmailSubmitting] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [emailSuccess, setEmailSuccess] = useState("");

  const hasLength = newPassword.length >= 12;
  const hasUpper = /[A-Z]/.test(newPassword);
  const hasLower = /[a-z]/.test(newPassword);
  const hasDigit = /[0-9]/.test(newPassword);
  const hasSymbol = /[^A-Za-z0-9\s]/.test(newPassword);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError("");
    setPwdSuccess("");

    if (!currentPassword) {
      setPwdError("Please enter your current password.");
      return;
    }

    if (!hasLength || !hasUpper || !hasLower || !hasDigit || !hasSymbol) {
      setPwdError(
        "New password must be 12–72 characters and include uppercase, lowercase, numeric, and special characters."
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setPwdError("New password confirmation does not match.");
      return;
    }

    if (currentPassword === newPassword) {
      setPwdError("New password must be different from your current password.");
      return;
    }

    setPwdSubmitting(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setPwdError(data.error || "Unable to update password.");
        setPwdSubmitting(false);
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwdSuccess(
        data.message ||
          "Password updated. Redirecting to login for fresh authentication..."
      );

      setTimeout(() => {
        router.push("/admin/login?notice=password_changed");
        router.refresh();
      }, 900);
    } catch {
      setPwdError("Network error while updating password.");
      setPwdSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError("");
    setEmailSuccess("");

    const trimmedEmail = newEmail.trim().toLowerCase();
    if (!trimmedEmail) {
      setEmailError("Please enter a valid new institutional email address.");
      return;
    }

    if (!emailAuthPassword) {
      setEmailError("Please confirm your current password to request an email change.");
      return;
    }

    setEmailSubmitting(true);
    try {
      const res = await fetch("/api/auth/change-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newEmail: trimmedEmail,
          currentPassword: emailAuthPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setEmailError(
          data.error || "Unable to process this email change request. Please use another address."
        );
        setEmailSubmitting(false);
        return;
      }

      setNewEmail("");
      setEmailAuthPassword("");
      setEmailSuccess(
        data.message ||
          "Verification link queued for the new address, and a security alert sent to your current email."
      );
      router.refresh();
    } catch {
      setEmailError("Network error while requesting email update.");
    } finally {
      setEmailSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Account Security"
        description="Manage your executive administrator password, verified sign-in email address, and active session security."
        breadcrumbs={[{ label: "Account Security" }]}
        badge={
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#0D2C49]/10 text-[#0D2C49] border border-[#0D2C49]/20 text-[11px] font-sans font-semibold uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5 text-[#B09C4B]" />
            <span>{account.role.replace("_", " ")}</span>
          </span>
        }
      />

      {/* Profile Overview Banner */}
      <section className="bg-white rounded-xl border border-[#D9DEE2] p-5 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs font-sans">
          <div>
            <p className="text-[#64717C] uppercase tracking-wider text-[10px] font-semibold">
              Administrator
            </p>
            <p className="text-[#081D2E] font-medium text-sm mt-1">{account.name}</p>
          </div>
          <div>
            <p className="text-[#64717C] uppercase tracking-wider text-[10px] font-semibold">
              Current Sign-In Email
            </p>
            <p className="text-[#081D2E] font-medium text-sm mt-1 break-all">
              {account.email}
            </p>
          </div>
          <div>
            <p className="text-[#64717C] uppercase tracking-wider text-[10px] font-semibold">
              Last Authenticated Login
            </p>
            <p className="text-[#081D2E] font-medium text-sm mt-1">
              {account.lastLoginAt
                ? new Date(account.lastLoginAt).toUTCString()
                : "Current Session"}
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Card 1: Change Password */}
        <section className="bg-white rounded-xl border border-[#D9DEE2] p-6 shadow-2xs space-y-5">
          <div className="flex items-start gap-3 border-b border-[#D9DEE2]/70 pb-4">
            <div className="p-2.5 rounded-lg bg-[#0D2C49]/10 text-[#0D2C49] shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-medium text-[#081D2E]">
                Change Password
              </h2>
              <p className="text-xs text-[#64717C] mt-0.5 leading-relaxed">
                Updating your password immediately invalidates all active sessions and requires signing in again.
              </p>
            </div>
          </div>

          {pwdError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs leading-relaxed"
            >
              {pwdError}
            </div>
          )}

          {pwdSuccess && (
            <div
              role="status"
              className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2.5 leading-relaxed"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
              <span>{pwdSuccess}</span>
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="current-password"
                className="block text-xs font-medium text-[#243748]"
              >
                Current Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#64717C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="current-password"
                  type={showCurrentPwd ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  disabled={pwdSubmitting}
                  placeholder="Enter current password"
                  className="w-full pl-9 pr-10 py-2 rounded-lg border border-[#D9DEE2] text-sm text-[#081D2E] focus:outline-hidden focus:ring-2 focus:ring-[#B09C4B]/40 focus:border-[#B09C4B] bg-[#FDFCFB]"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPwd((p) => !p)}
                  tabIndex={-1}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64717C] hover:text-[#081D2E]"
                  aria-label={showCurrentPwd ? "Hide current password" : "Show current password"}
                >
                  {showCurrentPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="new-password"
                className="block text-xs font-medium text-[#243748]"
              >
                New Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#64717C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="new-password"
                  type={showNewPwd ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  disabled={pwdSubmitting}
                  placeholder="12+ strong characters"
                  className="w-full pl-9 pr-10 py-2 rounded-lg border border-[#D9DEE2] text-sm text-[#081D2E] focus:outline-hidden focus:ring-2 focus:ring-[#B09C4B]/40 focus:border-[#B09C4B] bg-[#FDFCFB]"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPwd((p) => !p)}
                  tabIndex={-1}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64717C] hover:text-[#081D2E]"
                  aria-label={showNewPwd ? "Hide new password" : "Show new password"}
                >
                  {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[#64717C] bg-[#F7F6F2] p-2.5 rounded-lg border border-[#D9DEE2]/80">
              <span className={hasLength ? "text-emerald-700 font-medium" : ""}>• 12+ characters</span>
              <span className={hasUpper ? "text-emerald-700 font-medium" : ""}>• Uppercase letter</span>
              <span className={hasLower ? "text-emerald-700 font-medium" : ""}>• Lowercase letter</span>
              <span className={hasDigit && hasSymbol ? "text-emerald-700 font-medium" : ""}>
                • Number &amp; symbol
              </span>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="confirm-password"
                className="block text-xs font-medium text-[#243748]"
              >
                Confirm New Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#64717C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="confirm-password"
                  type={showConfirmPwd ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={pwdSubmitting}
                  placeholder="Re-enter new password"
                  className="w-full pl-9 pr-10 py-2 rounded-lg border border-[#D9DEE2] text-sm text-[#081D2E] focus:outline-hidden focus:ring-2 focus:ring-[#B09C4B]/40 focus:border-[#B09C4B] bg-[#FDFCFB]"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPwd((p) => !p)}
                  tabIndex={-1}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64717C] hover:text-[#081D2E]"
                  aria-label={showConfirmPwd ? "Hide confirm password" : "Show confirm password"}
                >
                  {showConfirmPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={pwdSubmitting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#0D2C49] hover:bg-[#081D2E] text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-60"
            >
              {pwdSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#B09C4B]" />
                  <span>Updating Password...</span>
                </>
              ) : (
                <span>Update Password</span>
              )}
            </button>
          </form>
        </section>

        {/* Card 2: Change Email Address */}
        <section className="bg-white rounded-xl border border-[#D9DEE2] p-6 shadow-2xs space-y-5">
          <div className="flex items-start gap-3 border-b border-[#D9DEE2]/70 pb-4">
            <div className="p-2.5 rounded-lg bg-[#0D2C49]/10 text-[#0D2C49] shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-medium text-[#081D2E]">
                Change Email Address
              </h2>
              <p className="text-xs text-[#64717C] mt-0.5 leading-relaxed">
                Your current email remains active until you verify the link dispatched to the new address. Security alerts are sent to your current address.
              </p>
            </div>
          </div>

          {account.pendingEmailChange && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
              Pending email verification for{" "}
              <span className="font-semibold">{account.pendingEmailChange.maskedEmail}</span>{" "}
              (valid until {new Date(account.pendingEmailChange.expiresAt).toUTCString()}).
            </div>
          )}

          {emailError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs leading-relaxed"
            >
              {emailError}
            </div>
          )}

          {emailSuccess && (
            <div
              role="status"
              className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2.5 leading-relaxed"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
              <span>{emailSuccess}</span>
            </div>
          )}

          <form onSubmit={handleEmailSubmit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="new-email"
                className="block text-xs font-medium text-[#243748]"
              >
                New Institutional Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#64717C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="new-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  disabled={emailSubmitting}
                  placeholder="new-address@aipp.org.pk"
                  className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-[#D9DEE2] text-sm text-[#081D2E] focus:outline-hidden focus:ring-2 focus:ring-[#B09C4B]/40 focus:border-[#B09C4B] bg-[#FDFCFB]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="email-auth-password"
                className="block text-xs font-medium text-[#243748]"
              >
                Current Password (Reauthentication)
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#64717C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="email-auth-password"
                  type={showEmailAuthPwd ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={emailAuthPassword}
                  onChange={(e) => setEmailAuthPassword(e.target.value)}
                  disabled={emailSubmitting}
                  placeholder="Confirm current password"
                  className="w-full pl-9 pr-10 py-2 rounded-lg border border-[#D9DEE2] text-sm text-[#081D2E] focus:outline-hidden focus:ring-2 focus:ring-[#B09C4B]/40 focus:border-[#B09C4B] bg-[#FDFCFB]"
                />
                <button
                  type="button"
                  onClick={() => setShowEmailAuthPwd((p) => !p)}
                  tabIndex={-1}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64717C] hover:text-[#081D2E]"
                  aria-label={showEmailAuthPwd ? "Hide password" : "Show password"}
                >
                  {showEmailAuthPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={emailSubmitting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#0D2C49] hover:bg-[#081D2E] text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-60"
            >
              {emailSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#B09C4B]" />
                  <span>Sending Verification...</span>
                </>
              ) : (
                <span>Send Verification Link</span>
              )}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

