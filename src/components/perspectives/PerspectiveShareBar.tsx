"use client";

import { useState } from "react";
import { Share2, Check, Copy, Mail } from "lucide-react";

interface PerspectiveShareBarProps {
  title: string;
  url: string;
}

function XIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function LinkedInIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76a1.64 1.64 0 1 0 0-3.28 1.64 1.64 0 0 0 0 3.28M7.85 18.5V10.13H5.06V18.5h2.79z" />
    </svg>
  );
}

export default function PerspectiveShareBar({ title, url }: PerspectiveShareBarProps) {
  const [copied, setCopied] = useState(false);

  const encodedUrl = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(`${title} | AIPP Perspectives`);

  const twitterUrl = `https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`;
  const linkedinUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`;
  const mailtoUrl = `mailto:?subject=${encodedTitle}&body=${encodedUrl}`;

  const handleCopy = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch {
    }
  };

  return (
    <div className="flex items-center gap-2 text-xs font-sans">
      <span className="flex items-center gap-1.5 text-[#64717C] mr-2">
        <Share2 className="w-3.5 h-3.5 text-[#B09C4B]" /> Share
      </span>

      <a
        href={twitterUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="p-2 rounded-full border border-[#D9DEE2] text-[#081D2E] hover:border-[#0D2C49] hover:bg-[#F7F7F7] transition-colors"
        title="Share on X / Twitter"
        aria-label="Share on X / Twitter"
      >
        <XIcon className="w-3.5 h-3.5" />
      </a>

      <a
        href={linkedinUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="p-2 rounded-full border border-[#D9DEE2] text-[#081D2E] hover:border-[#0D2C49] hover:bg-[#F7F7F7] transition-colors"
        title="Share on LinkedIn"
        aria-label="Share on LinkedIn"
      >
        <LinkedInIcon className="w-3.5 h-3.5" />
      </a>

      <a
        href={mailtoUrl}
        className="p-2 rounded-full border border-[#D9DEE2] text-[#081D2E] hover:border-[#0D2C49] hover:bg-[#F7F7F7] transition-colors"
        title="Share via Email"
        aria-label="Share via Email"
      >
        <Mail className="w-3.5 h-3.5" />
      </a>

      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#D9DEE2] text-[#081D2E] hover:border-[#0D2C49] hover:bg-[#F7F7F7] transition-colors cursor-pointer"
        title="Copy Link to Clipboard"
        aria-label="Copy Link to Clipboard"
      >
        {copied ? (
          <>
            <Check className="w-3.5 h-3.5 text-emerald-600" />
            <span className="text-[11px] text-emerald-700 font-medium">Copied!</span>
          </>
        ) : (
          <>
            <Copy className="w-3.5 h-3.5" />
            <span className="text-[11px]">Copy Link</span>
          </>
        )}
      </button>
    </div>
  );
}
