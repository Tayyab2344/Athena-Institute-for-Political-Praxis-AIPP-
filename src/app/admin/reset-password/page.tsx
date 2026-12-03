"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, Lock, ShieldCheck } from "lucide-react";

function extractTokenFromLocation(): string {
  if (typeof window === "undefined") return "";
  const hash = window.location.hash || "";
  const match = hash.match(/token=([0-9a-fA-F]{64})/);
  if (match && match[1]) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    return match[1];
  }
  return "";
}

export default function AdminResetPasswordPage() {
  const [token, setToken] = useState("");
  const [tokenChecked, setTokenChecked] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const extracted = extractTokenFromLocation();
      setToken(extracted);
      setTokenChecked(true);
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  const hasLength = newPassword.length >= 12;
  const hasUpper = /[A-Z]/.test(newPassword);
  const hasLower = /[a-z]/.test(newPassword);
  const hasDigit = /[0-9]/.test(newPassword);
  const hasSymbol = /[^A-Za-z0-9\s]/.test(newPassword);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");

    if (!token) {
      setErrorMessage("Recovery token is missing or invalid. Please request a fresh reset link.");
      return;
    }

    if (!hasLength || !hasUpper || !hasLower || !hasDigit || !hasSymbol) {
      setErrorMessage(
        "New password must be 12–72 characters and include uppercase, lowercase, numeric, and special characters."
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage("Password confirmation does not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          newPassword,
          confirmPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || "Unable to complete password reset. Please request a new link.");
        setIsSubmitting(false);
        return;
      }

      setNewPassword("");
      setConfirmPassword("");
      setToken("");
      setSuccessMessage(
        data.message ||
          "Your administrator password has been changed and all existing sessions have been invalidated."
      );
    } catch {
      setErrorMessage("Network error. Unable to reach password reset service.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F6F2] flex flex-col justify-between font-sans selection:bg-[#B09C4B]/20 selection:text-[#081D2E]">
      <header className="p-4 sm:p-6 max-w-7xl w-full mx-auto flex items-center justify-between">
        <Link
          href="/admin/login"
          className="inline-flex items-center gap-2 text-xs font-sans text-[#64717C] hover:text-[#0D2C49] transition-colors group"
        >
          <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
          <span>Return to Admin Login</span>
        </Link>

        <div className="flex items-center gap-2 text-[11px] font-sans text-[#64717C]">
          <ShieldCheck className="w-4 h-4 text-[#B09C4B]" />
          <span>Credential Recovery Verification</span>
        </div>
      </header>

      <main className="flex-grow flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-md">
          <div className="text-center mb-8 space-y-3">
            <div className="inline-flex items-center justify-center p-3 rounded-2xl bg-white border border-[#0D2C49]/10 shadow-sm mb-1">
              <Image
                src="/logo.png"
                alt="AIPP Logo"
                width={48}
                height={48}
                className="h-10 w-auto object-contain"
                priority
              />
            </div>
            <div>
              <span className="text-[10px] font-sans uppercase tracking-[0.2em] font-semibold text-[#B09C4B]">
                ATHENA INSTITUTE FOR POLITICAL PRAXIS
              </span>
              <h1 className="font-serif text-2xl sm:text-3xl text-[#0D2C49] mt-1 font-normal tracking-tight">
                Set New Password
              </h1>
              <p className="text-xs font-sans text-[#64717C] mt-1 font-light">
                Choose a strong password to complete administrator account recovery.
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#0D2C49]/10 p-6 sm:p-8 shadow-sm">
            {successMessage ? (
              <div className="space-y-6">
                <div
                  role="status"
                  className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-sans flex items-start gap-3"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                  <div className="space-y-1 leading-relaxed">
                    <p className="font-semibold">Password Reset Complete</p>
                    <p>{successMessage}</p>
                  </div>
                </div>

                <Link
                  href="/admin/login?notice=password_reset"
                  className="w-full py-3 px-4 rounded-full bg-[#0D2C49] hover:bg-[#081D2E] text-white text-xs font-sans font-semibold uppercase tracking-[0.12em] transition-all flex items-center justify-center gap-2"
                >
                  <span>Proceed to Admin Login</span>
                </Link>
              </div>
            ) : tokenChecked && !token ? (
              <div className="space-y-5">
                <div
                  role="alert"
                  className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-sans leading-relaxed"
                >
                  This password reset link is missing a valid single-use recovery token. Request a new password reset email to continue.
                </div>
                <Link
                  href="/admin/forgot-password"
                  className="w-full py-3 px-4 rounded-full bg-[#0D2C49] hover:bg-[#081D2E] text-white text-xs font-sans font-semibold uppercase tracking-[0.12em] transition-all flex items-center justify-center gap-2"
                >
                  <span>Request New Reset Link</span>
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                {errorMessage && (
                  <div
                    role="alert"
                    className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-sans flex items-start gap-2.5"
                  >
                    <div className="w-1.5 h-1.5 rounded-full bg-red-600 mt-1.5 shrink-0" />
                    <span className="leading-relaxed">{errorMessage}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-new-password"
                    className="block text-xs font-sans font-medium text-[#243748]"
                  >
                    New Password
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#64717C]">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      id="reset-new-password"
                      type={showNew ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 12 strong characters"
                      disabled={isSubmitting}
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-[#0D2C49]/15 text-sm font-sans text-[#0D2C49] placeholder:text-[#64717C]/50 focus:outline-none focus:ring-2 focus:ring-[#B09C4B]/40 focus:border-[#B09C4B] transition-all bg-[#FDFCFB]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNew((prev) => !prev)}
                      tabIndex={-1}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#64717C] hover:text-[#0D2C49]"
                      aria-label={showNew ? "Hide password" : "Show password"}
                    >
                      {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px] font-sans text-[#64717C] bg-[#F7F6F2] p-3 rounded-xl border border-[#0D2C49]/10">
                  <span className={hasLength ? "text-emerald-700 font-medium" : ""}>• 12+ characters</span>
                  <span className={hasUpper ? "text-emerald-700 font-medium" : ""}>• Uppercase letter</span>
                  <span className={hasLower ? "text-emerald-700 font-medium" : ""}>• Lowercase letter</span>
                  <span className={hasDigit && hasSymbol ? "text-emerald-700 font-medium" : ""}>
                    • Number &amp; symbol
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-confirm-password"
                    className="block text-xs font-sans font-medium text-[#243748]"
                  >
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#64717C]">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      id="reset-confirm-password"
                      type={showConfirm ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      disabled={isSubmitting}
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-[#0D2C49]/15 text-sm font-sans text-[#0D2C49] placeholder:text-[#64717C]/50 focus:outline-none focus:ring-2 focus:ring-[#B09C4B]/40 focus:border-[#B09C4B] transition-all bg-[#FDFCFB]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((prev) => !prev)}
                      tabIndex={-1}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#64717C] hover:text-[#0D2C49]"
                      aria-label={showConfirm ? "Hide confirmation password" : "Show confirmation password"}
                    >
                      {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || !tokenChecked}
                  className="w-full py-3 px-4 rounded-full bg-[#0D2C49] hover:bg-[#081D2E] text-white text-xs font-sans font-semibold uppercase tracking-[0.12em] transition-all duration-200 shadow-sm hover:shadow flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#B09C4B]" />
                      <span>Updating Password...</span>
                    </>
                  ) : (
                    <span>Reset Password</span>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>

      <footer className="p-4 sm:p-6 text-center text-[11px] font-sans text-[#64717C]">
        Athena Institute for Political Praxis · Security Verification
      </footer>
    </div>
  );
}

