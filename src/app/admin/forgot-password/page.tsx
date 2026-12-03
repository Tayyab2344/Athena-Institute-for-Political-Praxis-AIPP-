"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Loader2, Mail, ShieldCheck } from "lucide-react";

export default function AdminForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [submittedMessage, setSubmittedMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setSubmittedMessage("");

    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      setErrorMessage("Please enter your institutional administrator email address.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || "Unable to process recovery request right now.");
        setIsSubmitting(false);
        return;
      }

      setSubmittedMessage(
        data.message ||
          "If an eligible administrator account matches that email address, password reset instructions have been sent."
      );
      setEmail("");
    } catch {
      setErrorMessage("Network error. Unable to reach authentication recovery service.");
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
          <span>Back to Admin Login</span>
        </Link>

        <div className="flex items-center gap-2 text-[11px] font-sans text-[#64717C]">
          <ShieldCheck className="w-4 h-4 text-[#B09C4B]" />
          <span>Administrator Account Recovery</span>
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
                Forgot Administrator Password
              </h1>
              <p className="text-xs font-sans text-[#64717C] mt-1 font-light leading-relaxed">
                Enter your registered institutional email address to request a single-use password reset link.
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#0D2C49]/10 p-6 sm:p-8 shadow-sm">
            {errorMessage && (
              <div
                role="alert"
                className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-sans flex items-start gap-2.5"
              >
                <div className="w-1.5 h-1.5 rounded-full bg-red-600 mt-1.5 shrink-0" />
                <span className="leading-relaxed">{errorMessage}</span>
              </div>
            )}

            {submittedMessage ? (
              <div className="space-y-6">
                <div
                  role="status"
                  className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-sans flex items-start gap-3"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                  <div className="space-y-1.5 leading-relaxed">
                    <p className="font-semibold">Recovery Request Submitted</p>
                    <p>{submittedMessage}</p>
                    <p className="text-[11px] text-emerald-800/90">
                      Reset links remain valid for 30 minutes and can only be used once.
                    </p>
                  </div>
                </div>

                <Link
                  href="/admin/login"
                  className="w-full py-3 px-4 rounded-full bg-[#0D2C49] hover:bg-[#081D2E] text-white text-xs font-sans font-semibold uppercase tracking-[0.12em] transition-all flex items-center justify-center gap-2"
                >
                  <span>Return to Admin Login</span>
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                <div className="space-y-1.5">
                  <label
                    htmlFor="recovery-email"
                    className="block text-xs font-sans font-medium text-[#243748]"
                  >
                    Institutional Email Address
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#64717C]">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      id="recovery-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@aipp.org.pk"
                      disabled={isSubmitting}
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#0D2C49]/15 text-sm font-sans text-[#0D2C49] placeholder:text-[#64717C]/50 focus:outline-none focus:ring-2 focus:ring-[#B09C4B]/40 focus:border-[#B09C4B] transition-all bg-[#FDFCFB]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 px-4 rounded-full bg-[#0D2C49] hover:bg-[#081D2E] text-white text-xs font-sans font-semibold uppercase tracking-[0.12em] transition-all duration-200 shadow-sm hover:shadow flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#B09C4B]" />
                      <span>Submitting Request...</span>
                    </>
                  ) : (
                    <span>Send Reset Link</span>
                  )}
                </button>
              </form>
            )}

            <div className="mt-6 pt-5 border-t border-[#0D2C49]/10 text-center">
              <p className="text-[11px] font-sans text-[#64717C] leading-relaxed">
                Recovery requests are rate-limited and strictly audited without exposing account ownership.
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="p-4 sm:p-6 text-center text-[11px] font-sans text-[#64717C]">
        Athena Institute for Political Praxis · Security Recovery
      </footer>
    </div>
  );
}

