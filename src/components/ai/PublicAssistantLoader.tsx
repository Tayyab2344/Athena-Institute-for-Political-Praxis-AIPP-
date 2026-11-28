"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { AssistantMessage } from "@/lib/ai/client/assistantClient";

const PublicAssistantPanel = dynamic(() => import("./PublicAssistantPanel"), {
  ssr: false
});

export default function PublicAssistantLoader() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);

  const isAdminRoute = pathname?.startsWith("/admin") ?? false;

  const handleOpen = useCallback(() => {
    setHasLoaded(true);
    setIsOpen(true);
  }, []);

  const handleClose = useCallback(() => {
    setIsOpen(false);
  }, []);

  useEffect(() => {
    if (wasOpenRef.current && !isOpen) {
      launcherRef.current?.focus();
    }
    wasOpenRef.current = isOpen;
  }, [isOpen]);

  if (isAdminRoute) {
    return null;
  }

  return (
    <>
      {!isOpen && (
        <div className="fixed bottom-5 right-5 z-40 sm:bottom-6 sm:right-6">
          <button
            ref={launcherRef}
            type="button"
            onClick={handleOpen}
            aria-expanded={isOpen}
            aria-controls="aipp-assistant-panel"
            aria-label="Open AIPP institutional information assistant"
            className="group flex items-center gap-2.5 border border-[#B09C4B]/70 bg-[#0D2C49] px-4 py-2.5 text-sm font-medium text-white shadow-lg transition-colors duration-200 hover:border-[#B09C4B] hover:bg-[#081D2E] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B] focus-visible:ring-offset-2 motion-reduce:transition-none"
          >
            <span className="relative h-6 w-6 shrink-0 overflow-hidden rounded-full border border-[#B09C4B]/60 bg-white">
              <Image
                src="/logo.png"
                alt=""
                fill
                sizes="24px"
                className="object-contain"
              />
            </span>
            <span className="whitespace-nowrap font-sans tracking-wide">
              Ask AIPP
            </span>
          </button>
        </div>
      )}

      {hasLoaded && (
        <PublicAssistantPanel
          isOpen={isOpen}
          messages={messages}
          onMessagesChange={setMessages}
          onClose={handleClose}
        />
      )}
    </>
  );
}

