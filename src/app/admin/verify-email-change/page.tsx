"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, MailCheck, ShieldAlert, ArrowLeft } from "lucide-react";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import { extractVerifiedEmailChangeFragment } from "@/lib/auth/loginRedirect";

function extractTokenFromHash(): string {
  if (typeof window === "undefined") return "";
  const validFragment = extractVerifiedEmailChangeFragment(window.location.hash || "");
  if (validFragment) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    return validFragment.slice("#token=".length);
  }
  return "";
}

export default function VerifyEmailChangePage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [initialized, setInitialized] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      setToken(extractTokenFromHash());
      setInitialized(true);
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  const handleConfirm = async () => {
    if (!token) {
      setErrorMsg("Verification token is missing or invalid.");
      return;
    }

    setSubmitting(true);
    setErrorMsg("");

    try {
      const res = await fetch("/api/auth/verify-email-change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Unable to verify email change request.");
        setSubmitting(false);
        return;
      }

      setToken("");
      setSuccessMsg(
        data.message ||
          "Your institutional email address has been updated and active sessions have been signed out."
      );
      setSubmitting(false);
    } catch {
      setErrorMsg("Network error while verifying email change.");
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Verify Email Address Change"
        description="Confirm the pending institutional sign-in email update for your authenticated administrator account."
        breadcrumbs={[
          { label: "Account Security", href: "/admin/account" },
          { label: "Verify Email Change" },
        ]}
        actions={
          <Link
            href="/admin/account"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D9DEE2] bg-white text-xs font-medium text-[#243748] hover:border-[#0D2C49]/40 hover:text-[#0D2C49] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Account Security</span>
          </Link>
        }
      />

      <div className="max-w-xl bg-white rounded-xl border border-[#D9DEE2] p-6 shadow-2xs space-y-5">
        {successMsg ? (
          <div className="space-y-5">
            <div
              role="status"
              className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm flex items-start gap-3"
            >
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="space-y-1 leading-relaxed">
                <p className="font-semibold">Email Change Verified</p>
                <p>{successMsg}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                router.push("/admin/login?notice=email_changed");
                router.refresh();
              }}
              className="px-5 py-2.5 rounded-lg bg-[#0D2C49] hover:bg-[#081D2E] text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer"
            >
              Sign In With New Email
            </button>
          </div>
        ) : initialized && !token ? (
          <div
            role="alert"
            className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm flex items-start gap-3"
          >
            <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1.5 leading-relaxed">
              <p className="font-semibold">Missing Verification Token</p>
              <p>
                No valid email-change verification token was detected in this page request. Open the verification link directly from your inbox or request a new email change from Account Security.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-[#0D2C49]/10 text-[#0D2C49]">
                <MailCheck className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="font-serif text-lg font-medium text-[#081D2E]">
                  Confirm Email Update
                </h2>
                <p className="text-xs sm:text-sm text-[#64717C] leading-relaxed">
                  Completing verification will replace your active admin sign-in email, notify both your previous and new email addresses, and sign out all active admin sessions.
                </p>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs leading-relaxed"
              >
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              disabled={submitting || !initialized}
              onClick={handleConfirm}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0D2C49] hover:bg-[#081D2E] text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#B09C4B]" />
                  <span>Verifying Email Change...</span>
                </>
              ) : (
                <span>Confirm &amp; Update Email</span>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

