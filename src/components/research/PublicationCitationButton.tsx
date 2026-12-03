"use client";

import { useState } from "react";
import { Share2, CheckCircle2 } from "lucide-react";

interface PublicationCitationButtonProps {
  citationText: string;
}

export default function PublicationCitationButton({ citationText }: PublicationCitationButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(citationText);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="w-full sm:w-auto justify-center px-5 py-2.5 rounded-full border border-[#0A192F]/30 text-[#0A192F] text-xs font-sans font-semibold hover:bg-[#0A192F]/5 transition-colors flex items-center gap-2 cursor-pointer"
      aria-label="Copy Academic Citation"
    >
      {copied ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5" />}
      <span>{copied ? "Citation Copied" : "Copy Citation"}</span>
    </button>
  );
}

