"use client";

import { useEffect, useState } from "react";

const INTRO_STORAGE_KEY = "aipp_intro_seen";
const STAGE_ACTIVE_MS = 80;
const STAGE_EXIT_MS = 1750;
const STAGE_DONE_MS = 2250;

const AMBIENT_MOTES = [
  { left: "18%", top: "28%", delay: "0s", size: "h-1 w-1" },
  { left: "80%", top: "32%", delay: "0.35s", size: "h-1 w-1" },
  { left: "26%", top: "68%", delay: "0.55s", size: "h-1.5 w-1.5" },
  { left: "74%", top: "66%", delay: "0.2s", size: "h-1 w-1" },
];

export default function InitialLoader() {
  const [shouldRender, setShouldRender] = useState(false);
  const [stage, setStage] = useState<"enter" | "active" | "exit" | "done">("enter");
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    const clearBootClass = () => {
      html.classList.remove("aipp-intro-boot");
    };

    if (window.location.pathname.startsWith("/admin")) {
      clearBootClass();
      return;
    }

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) {
      clearBootClass();
      return;
    }

    let alreadySeen = false;
    try {
      alreadySeen = sessionStorage.getItem(INTRO_STORAGE_KEY) === "1";
    } catch {
      alreadySeen = false;
    }

    const hasBootCurtain = html.classList.contains("aipp-intro-boot");
    if (alreadySeen && !hasBootCurtain) {
      clearBootClass();
      return;
    }

    try {
      sessionStorage.setItem(INTRO_STORAGE_KEY, "1");
    } catch {}

    const frameRender = window.requestAnimationFrame(() => {
      setShouldRender(true);
    });

    const timerActive = window.setTimeout(() => {
      setStage("active");
    }, STAGE_ACTIVE_MS);

    const timerExit = window.setTimeout(() => {
      setStage("exit");
      clearBootClass();
    }, STAGE_EXIT_MS);

    const timerDone = window.setTimeout(() => {
      setStage("done");
      clearBootClass();
    }, STAGE_DONE_MS);

    return () => {
      window.cancelAnimationFrame(frameRender);
      window.clearTimeout(timerActive);
      window.clearTimeout(timerExit);
      window.clearTimeout(timerDone);
      clearBootClass();
    };
  }, []);

  if (!shouldRender || stage === "done") {
    return null;
  }

  const isExiting = stage === "exit";
  const isActive = stage === "active" || stage === "exit";

  return (
    <aside
      data-aipp-intro="true"
      aria-label="AIPP Introduction"
      aria-hidden={isExiting ? "true" : "false"}
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center overflow-hidden text-white select-none pointer-events-none transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isExiting ? "opacity-0 scale-[1.015]" : "opacity-100 scale-100"
      }`}
      style={{
        background:
          "radial-gradient(circle at 50% 42%, #0D2C49 0%, #081D2E 72%, #05131F 100%)",
      }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-30"
        style={{
          backgroundImage:
            "radial-gradient(circle at 50% 48%, rgba(176,156,75,0.16) 0%, transparent 48%)",
        }}
      />

      {AMBIENT_MOTES.map((mote, idx) => (
        <span
          key={idx}
          aria-hidden="true"
          className={`aipp-intro-mote absolute rounded-full bg-[#B09C4B]/70 ${mote.size}`}
          style={{ left: mote.left, top: mote.top, animationDelay: mote.delay }}
        />
      ))}

      <div className="relative flex flex-col items-center justify-center px-6 text-center max-w-md w-full">
        <div
          className={`relative flex items-center justify-center h-28 w-28 sm:h-32 sm:w-32 transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isActive ? "opacity-100 scale-100" : "opacity-0 scale-95"
          }`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 120 120"
            className="aipp-intro-ring-spin absolute inset-0 h-full w-full"
          >
            <circle
              cx="60"
              cy="60"
              r="56"
              fill="none"
              stroke="rgba(176, 156, 75, 0.22)"
              strokeWidth="1"
            />
            <circle
              cx="60"
              cy="60"
              r="56"
              fill="none"
              stroke="#B09C4B"
              strokeWidth="1.5"
              strokeDasharray="96 260"
              strokeLinecap="round"
            />
          </svg>

          <div className="relative h-20 w-20 sm:h-24 sm:w-24 overflow-hidden rounded-full border border-[#B09C4B]/45 bg-white p-1.5 shadow-[0_18px_48px_rgba(4,14,23,0.65)]">
            {!logoError ? (
              <img
                src="/logo.png"
                alt="Athena Institute for Political Praxis"
                decoding="sync"
                fetchPriority="high"
                onError={() => setLogoError(true)}
                className="h-full w-full object-contain p-1"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center rounded-full bg-[#0D2C49] text-[#B09C4B] font-serif text-xl font-bold tracking-wider">
                AIPP
              </div>
            )}

            <div
              aria-hidden="true"
              className="aipp-intro-scan-beam pointer-events-none absolute inset-y-0 -left-1/2 w-1/2"
              style={{
                background:
                  "linear-gradient(90deg, transparent 0%, rgba(176,156,75,0.42) 50%, transparent 100%)",
              }}
            />
          </div>
        </div>

        <div
          className={`pt-6 space-y-1.5 transition-all duration-700 delay-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isActive ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
          }`}
        >
          <h2
            className="text-3xl sm:text-4xl font-bold tracking-[0.06em] text-white leading-none font-serif"
            style={{ fontFamily: "var(--font-serif)" }}
          >
            AIPP
          </h2>
          <p
            className="text-[0.6875rem] sm:text-xs font-semibold tracking-[0.22em] uppercase text-[#B09C4B] pt-1"
            style={{ fontFamily: "var(--font-sans)" }}
          >
            Athena Institute for Political Praxis
          </p>
        </div>

        <div
          className={`my-4 h-[1px] bg-gradient-to-r from-transparent via-[#B09C4B] to-transparent transition-all duration-700 delay-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isActive ? "w-44 opacity-100" : "w-0 opacity-0"
          }`}
        />

        <p
          className={`text-[0.6875rem] sm:text-xs font-medium tracking-[0.14em] text-white/75 uppercase transition-all duration-700 delay-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isActive ? "opacity-100 translate-y-0" : "opacity-0 translate-y-2"
          }`}
          style={{ fontFamily: "var(--font-sans)" }}
        >
          Global Governance &amp; Policy
        </p>

        <div
          aria-hidden="true"
          className={`mt-6 w-44 sm:w-52 space-y-2 transition-opacity duration-500 delay-150 ${
            isActive ? "opacity-100" : "opacity-0"
          }`}
        >
          <div className="h-[2px] w-full overflow-hidden rounded-full bg-white/10">
            <div className="aipp-intro-progress-fill h-full w-full rounded-full bg-gradient-to-r from-[#B09C4B]/70 via-[#B09C4B] to-[#E5D38A]" />
          </div>
          <p className="text-[10px] font-sans uppercase tracking-[0.24em] text-white/45">
            Initializing Portal
          </p>
        </div>
      </div>
    </aside>
  );
}
