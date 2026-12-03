"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  RotateCcw,
  Send,
  Square,
  X
} from "lucide-react";
import {
  AssistantCitation,
  AssistantMessage,
  AssistantRequestError,
  MAX_MESSAGE_CHARACTERS,
  SUGGESTED_QUESTIONS,
  formatCitationPath,
  isSafeCitationUrl,
  splitResponseSegments,
  streamAssistantChat
} from "@/lib/ai/client/assistantClient";

interface PublicAssistantPanelProps {
  isOpen: boolean;
  messages: AssistantMessage[];
  onMessagesChange: React.Dispatch<React.SetStateAction<AssistantMessage[]>>;
  onClose: () => void;
}

function nextMessageId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function CitationChip({
  index,
  citation
}: {
  index: number;
  citation?: AssistantCitation;
}) {
  if (!citation || !isSafeCitationUrl(citation.canonicalUrl)) {
    return (
      <span className="mx-0.5 inline-flex items-center rounded-xs border border-[#B09C4B]/40 bg-white px-1 py-0 text-[0.7rem] font-semibold text-[#0D2C49]">
        {index}
      </span>
    );
  }

  return (
    <a
      href={citation.canonicalUrl}
      target="_blank"
      rel="noopener noreferrer"
      title={citation.title}
      aria-label={`Source ${index}: ${citation.title}`}
      className="mx-0.5 inline-flex items-center rounded-xs border border-[#B09C4B]/60 bg-white px-1.5 py-0 text-[0.7rem] font-semibold text-[#0D2C49] transition-colors hover:border-[#0D2C49] hover:bg-[#0D2C49] hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B]"
    >
      {index}
    </a>
  );
}

function FormattedAssistantText({
  text,
  citations
}: {
  text: string;
  citations?: AssistantCitation[];
}) {
  const lines = text.split("\n");

  return (
    <div className="space-y-2 text-[0.9375rem] leading-relaxed text-[#081D2E]">
      {lines.map((line, lineIdx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={`sp-${lineIdx}`} className="h-1" />;
        }

        const isBullet = /^[-*]\s+/.test(trimmed);
        const contentLine = isBullet ? trimmed.replace(/^[-*]\s+/, "") : line;
        const segments = splitResponseSegments(contentLine);

        const rendered = segments.map((seg, segIdx) => {
          if (seg.type === "citation" && typeof seg.citationIndex === "number") {
            const matched = citations?.[seg.citationIndex - 1];
            return (
              <CitationChip
                key={`cit-${lineIdx}-${segIdx}`}
                index={seg.citationIndex}
                citation={matched}
              />
            );
          }
          if (seg.type === "bold") {
            return (
              <strong key={`bld-${lineIdx}-${segIdx}`} className="font-semibold text-[#081D2E]">
                {seg.value}
              </strong>
            );
          }
          return <span key={`txt-${lineIdx}-${segIdx}`}>{seg.value}</span>;
        });

        if (isBullet) {
          return (
            <div key={`li-${lineIdx}`} className="flex items-start gap-2 pl-1">
              <span
                aria-hidden="true"
                className="mt-2 h-1.5 w-1.5 shrink-0 bg-[#B09C4B]"
              />
              <span className="min-w-0 flex-1">{rendered}</span>
            </div>
          );
        }

        return (
          <p key={`p-${lineIdx}`} className="m-0 break-words">
            {rendered}
          </p>
        );
      })}
    </div>
  );
}

function SourceListDrawer({ citations }: { citations: AssistantCitation[] }) {
  const [expanded, setExpanded] = useState(citations.length <= 2);
  const validCitations = citations.filter((c) => isSafeCitationUrl(c.canonicalUrl));

  if (validCitations.length === 0) return null;

  return (
    <div className="mt-3 border-t border-[#D9DEE2] pt-2.5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between text-left text-xs font-semibold text-[#0D2C49] transition-colors hover:text-[#081D2E] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B] rounded-xs py-0.5"
      >
        <span>Published sources ({validCitations.length})</span>
        {expanded ? (
          <ChevronUp className="h-3.5 w-3.5 text-[#64717C]" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-[#64717C]" aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <ul className="mt-2 space-y-1.5" aria-label="Published reference sources">
          {validCitations.map((src, idx) => (
            <li key={`${src.canonicalUrl}-${idx}`}>
              <a
                href={src.canonicalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-start justify-between gap-2 border border-[#D9DEE2] bg-white px-2.5 py-2 text-xs transition-colors hover:border-[#0D2C49] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="shrink-0 font-semibold text-[#B09C4B]">
                      [{idx + 1}]
                    </span>
                    <span className="font-medium text-[#081D2E] group-hover:text-[#0D2C49] break-words">
                      {src.title}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate pl-5 text-[0.6875rem] text-[#64717C]">
                    {formatCitationPath(src.canonicalUrl)}
                  </div>
                </div>
                <ArrowUpRight
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B09C4B] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none"
                  aria-hidden="true"
                />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function PublicAssistantPanel({
  isOpen,
  messages,
  onMessagesChange,
  onClose
}: PublicAssistantPanelProps) {
  const titleId = useId();
  const [input, setInput] = useState("");
  const [isExpanded, setIsExpanded] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamStage, setStreamStage] = useState<"idle" | "retrieving" | "writing">("idle");
  const [errorState, setErrorState] = useState<AssistantRequestError | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const abortControllerRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
    return () => clearTimeout(focusTimer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        abortControllerRef.current?.abort();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (transcriptContainerRef.current) {
      transcriptContainerRef.current.scrollTop = transcriptContainerRef.current.scrollHeight;
    }
  }, [messages, isStreaming, errorState]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const stopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
    setStreamStage("idle");
    setAnnouncement("Response generation stopped.");
    onMessagesChange((prev) =>
      prev.map((m, idx) =>
        idx === prev.length - 1 && m.role === "assistant"
          ? {
              ...m,
              stopped: true,
              content: m.content.trim()
                ? m.content
                : "Generation stopped before a response completed."
            }
          : m
      )
    );
  };

  const submitQuestion = async (rawQuestion: string, isRetry = false) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed) {
      setErrorState({
        kind: "VALIDATION",
        retryable: false,
        message: "Please enter a question to ask AIPP."
      });
      return;
    }
    if (trimmed.length > MAX_MESSAGE_CHARACTERS) {
      setErrorState({
        kind: "VALIDATION",
        retryable: false,
        message: `Questions must stay within ${MAX_MESSAGE_CHARACTERS} characters.`
      });
      return;
    }
    if (isStreaming) return;

    setErrorState(null);
    setLastFailedPrompt(null);

    const userMsgId = nextMessageId("usr");
    const assistantMsgId = nextMessageId("ast");

    let conversationHistoryForApi: Array<{ role: "user" | "assistant"; content: string }> = [];

    if (isRetry) {
      const cleaned = messages.filter(
        (m) => m.role === "user" || (m.role === "assistant" && m.content.trim().length > 0 && !m.stopped)
      );
      const alreadyEndsWithSameUser =
        cleaned.length > 0 &&
        cleaned[cleaned.length - 1]?.role === "user" &&
        cleaned[cleaned.length - 1]?.content.trim() === trimmed;

      const baseHistory = alreadyEndsWithSameUser
        ? cleaned
        : [...cleaned, { id: userMsgId, role: "user" as const, content: trimmed }];

      conversationHistoryForApi = baseHistory.map((m) => ({
        role: m.role,
        content: m.content
      }));

      onMessagesChange([
        ...baseHistory,
        { id: assistantMsgId, role: "assistant", content: "", citations: [] }
      ]);
    } else {
      const priorValid = messages.filter(
        (m) => m.role === "user" || (m.role === "assistant" && m.content.trim().length > 0)
      );
      const nextWithUser: AssistantMessage[] = [
        ...priorValid,
        { id: userMsgId, role: "user", content: trimmed }
      ];
      conversationHistoryForApi = nextWithUser.map((m) => ({
        role: m.role,
        content: m.content
      }));
      onMessagesChange([
        ...nextWithUser,
        { id: assistantMsgId, role: "assistant", content: "", citations: [] }
      ]);
      setInput("");
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsStreaming(true);
    setStreamStage("retrieving");
    setAnnouncement("Retrieving published AIPP records.");

    try {
      const result = await streamAssistantChat(
        conversationHistoryForApi,
        {
          onToken: (accumulatedText) => {
            setStreamStage("writing");
            onMessagesChange((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, content: accumulatedText } : m
              )
            );
          },
          onCitations: (citations) => {
            onMessagesChange((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, citations } : m
              )
            );
          },
          onDone: (finalText, citations, requestId) => {
            onMessagesChange((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      content: finalText,
                      citations,
                      requestId
                    }
                  : m
              )
            );
            setAnnouncement("Response completed.");
          }
        },
        { signal: controller.signal }
      );

      if (result.aborted) {
        return;
      }
    } catch (err: unknown) {
      const typedErr: AssistantRequestError =
        err && typeof err === "object" && "kind" in err
          ? (err as AssistantRequestError)
          : {
              kind: "SERVER_ERROR",
              retryable: true,
              message: "Unable to complete the request. Please try again."
            };

      setErrorState(typedErr);
      setLastFailedPrompt(trimmed);
      setAnnouncement(typedErr.message);

      onMessagesChange((prev) =>
        prev.filter((m) => !(m.id === assistantMsgId && m.content.trim().length === 0))
      );
    } finally {
      abortControllerRef.current = null;
      setIsStreaming(false);
      setStreamStage("idle");
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitQuestion(input, false);
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming) {
        void submitQuestion(input, false);
      }
    }
  };

  const handleResetConversation = () => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
    setStreamStage("idle");
    setErrorState(null);
    setLastFailedPrompt(null);
    onMessagesChange([]);
    setAnnouncement("Conversation cleared.");
    inputRef.current?.focus();
  };

  if (!isOpen) return null;

  const remainingChars = MAX_MESSAGE_CHARACTERS - input.length;

  return (
    <div
      id="aipp-assistant-panel"
      role="dialog"
      aria-labelledby={titleId}
      aria-modal="false"
      className={`fixed inset-0 z-[70] flex h-dvh w-full flex-col bg-white text-[#081D2E] shadow-2xl sm:inset-auto sm:bottom-6 sm:right-6 sm:border sm:border-[#D9DEE2] sm:rounded-md overflow-hidden transition-[width,height] duration-200 motion-reduce:transition-none ${
        isExpanded
          ? "sm:h-[min(780px,calc(100dvh-3rem))] sm:w-[min(640px,calc(100vw-3rem))]"
          : "sm:h-[min(620px,calc(100dvh-3rem))] sm:w-[min(420px,calc(100vw-2rem))]"
      }`}
    >
      <div className="h-[3px] w-full shrink-0 bg-[#B09C4B]" aria-hidden="true" />

      <header className="flex shrink-0 items-center justify-between border-b border-[#D9DEE2] bg-[#0D2C49] px-4 py-3.5 text-white">
        <div className="flex min-w-0 items-center gap-3">
          <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full border border-[#B09C4B]/60 bg-white">
            <Image
              src="/logo.png"
              alt="AIPP Logo"
              fill
              sizes="32px"
              className="object-contain"
            />
          </div>
          <div className="min-w-0">
            <h2
              id={titleId}
              className="truncate font-serif text-lg font-semibold leading-tight text-white"
            >
              AIPP Information Assistant
            </h2>
            <p className="truncate text-xs text-white/75">
              Published institutional records
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleResetConversation}
              aria-label="Clear conversation history"
              title="Clear conversation"
              className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-white/80 transition-colors hover:bg-[#081D2E] hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            aria-label={isExpanded ? "Compact panel size" : "Expand panel size"}
            title={isExpanded ? "Compact view" : "Expand view"}
            className="hidden h-8 w-8 items-center justify-center rounded-sm text-white/80 transition-colors hover:bg-[#081D2E] hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B] sm:inline-flex"
          >
            {isExpanded ? (
              <Minimize2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              abortControllerRef.current?.abort();
              onClose();
            }}
            aria-label="Close AIPP assistant"
            title="Close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-white/80 transition-colors hover:bg-[#081D2E] hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <div
        ref={transcriptContainerRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-white px-4 py-4 space-y-4"
        tabIndex={0}
        aria-label="Assistant conversation history"
      >
        <section
          aria-label="Assistant introduction"
          className="border border-[#D9DEE2] border-l-2 border-l-[#B09C4B] bg-[#F7F7F7] p-3.5"
        >
          <p className="font-serif text-base font-semibold text-[#081D2E]">
            Athena Institute for Political Praxis
          </p>
          <p className="mt-1 text-sm leading-relaxed text-[#243748]">
            Ask questions about AIPP&apos;s published institutional mandate,
            programs, events, and policy perspectives. Responses cite verified
            public records on{" "}
            <Link
              href="/about"
              className="underline decoration-[#B09C4B] underline-offset-2 hover:text-[#0D2C49]"
            >
              aipp.org.pk
            </Link>
            .
          </p>
        </section>

        {messages.length === 0 && (
          <section aria-label="Suggested questions" className="space-y-2">
            <p className="text-xs font-semibold text-[#243748]">
              Suggested questions
            </p>
            <div className="grid grid-cols-1 gap-2">
              {SUGGESTED_QUESTIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={isStreaming}
                  onClick={() => void submitQuestion(item.question, false)}
                  className="group flex w-full items-start justify-between gap-2 border border-[#D9DEE2] bg-white px-3 py-2.5 text-left text-sm text-[#081D2E] transition-colors hover:border-[#0D2C49] hover:bg-[#F7F7F7] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B] disabled:opacity-50"
                >
                  <span className="leading-snug">{item.question}</span>
                  <ArrowUpRight
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#B09C4B] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </section>
        )}

        {messages.map((msg) => {
          if (msg.role === "user") {
            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] border border-[#081D2E] bg-[#0D2C49] px-3.5 py-2.5 text-sm leading-relaxed text-white">
                  <span className="sr-only">You asked: </span>
                  <p className="m-0 whitespace-pre-wrap break-words">{msg.content}</p>
                </div>
              </div>
            );
          }

          const hasContent = msg.content.trim().length > 0;

          return (
            <article
              key={msg.id}
              aria-label="Assistant response"
              className="border border-[#D9DEE2] border-l-2 border-l-[#0D2C49] bg-[#F7F7F7] px-3.5 py-3"
            >
              {hasContent ? (
                <FormattedAssistantText
                  text={msg.content}
                  citations={msg.citations}
                />
              ) : (
                <div className="flex items-center gap-2 text-sm text-[#243748]">
                  <span
                    className="inline-block h-2 w-2 bg-[#B09C4B] animate-pulse motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  <span>
                    {streamStage === "writing"
                      ? "Drafting grounded response..."
                      : "Retrieving published records..."}
                  </span>
                </div>
              )}

              {msg.stopped && (
                <p className="mt-2 text-xs text-[#64717C]">
                  Generation paused by visitor.
                </p>
              )}

              {msg.citations && msg.citations.length > 0 && (
                <SourceListDrawer citations={msg.citations} />
              )}
            </article>
          );
        })}

        {errorState && (
          <div
            role="alert"
            className="border border-[#081D2E]/25 border-l-2 border-l-[#B09C4B] bg-[#F7F7F7] p-3 text-sm text-[#081D2E]"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#0D2C49]"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <p className="m-0 font-medium text-[#081D2E]">
                  {errorState.message}
                </p>
                {errorState.retryable && lastFailedPrompt && (
                  <button
                    type="button"
                    onClick={() => void submitQuestion(lastFailedPrompt, true)}
                    className="inline-flex items-center gap-1.5 border border-[#0D2C49] bg-white px-2.5 py-1 text-xs font-semibold text-[#0D2C49] transition-colors hover:bg-[#0D2C49] hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B]"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Retry question</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <footer className="shrink-0 border-t border-[#D9DEE2] bg-[#F7F7F7] p-3">
        {isStreaming && (
          <div className="mb-2 flex items-center justify-between border border-[#D9DEE2] bg-white px-2.5 py-1.5 text-xs text-[#243748]">
            <span>
              {streamStage === "writing"
                ? "Streaming grounded response..."
                : "Searching published AIPP archive..."}
            </span>
            <button
              type="button"
              onClick={stopGeneration}
              aria-label="Stop generating response"
              className="inline-flex items-center gap-1 font-semibold text-[#0D2C49] hover:text-[#081D2E] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B] rounded-xs px-1"
            >
              <Square className="h-3 w-3 fill-current" aria-hidden="true" />
              <span>Stop</span>
            </button>
          </div>
        )}

        <form onSubmit={handleFormSubmit} className="space-y-1.5">
          <label htmlFor="aipp-assistant-input" className="sr-only">
            Ask a question about AIPP published programs, events, or perspectives
          </label>
          <div className="flex items-end gap-2 border border-[#D9DEE2] bg-white p-1.5 focus-within:border-[#0D2C49] focus-within:ring-1 focus-within:ring-[#0D2C49]">
            <textarea
              ref={inputRef}
              id="aipp-assistant-input"
              rows={2}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (errorState?.kind === "VALIDATION") {
                  setErrorState(null);
                }
              }}
              onKeyDown={handleTextareaKeyDown}
              placeholder="Ask about published AIPP programs, events, or perspectives..."
              maxLength={MAX_MESSAGE_CHARACTERS + 200}
              disabled={isStreaming}
              className="max-h-28 min-h-[44px] flex-1 resize-none bg-transparent px-2 py-1 text-sm text-[#081D2E] placeholder:text-[#64717C] focus:outline-hidden disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isStreaming || input.trim().length === 0 || remainingChars < 0}
              aria-label="Send question"
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 bg-[#0D2C49] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#081D2E] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>Send</span>
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center justify-between text-[0.6875rem] text-[#64717C]">
            <span>Answers cite published AIPP records only. Session memory is temporary.</span>
            {input.length > 750 && (
              <span className={remainingChars < 0 ? "font-semibold text-[#081D2E]" : ""}>
                {remainingChars} left
              </span>
            )}
          </div>
        </form>
      </footer>
    </div>
  );
}
