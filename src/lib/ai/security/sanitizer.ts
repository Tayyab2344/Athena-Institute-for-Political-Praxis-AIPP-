export function sanitizeUserQuery(input: string, maxLength: number = 1000): string {
  if (!input || typeof input !== "string") {
    return "";
  }

  const cleaned = input
    .replace(/[\u0000-\u0008\u000B-\u000C\u000E-\u001F\u007F-\u009F]/g, "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\r\n/g, "\n")
    .trim();

  return cleaned.slice(0, maxLength);
}

export function stripPromptDelimiters(input: string): string {
  if (!input || typeof input !== "string") {
    return "";
  }
  return input
    .replace(/<\/?(retrieved_sources|user_query|conversation_history|approved_published_sources|topic|key_points|source_notes|draft_content|system|assistant)>/gi, "")
    .replace(/<\|?(system|assistant|user|im_start|im_end)\|?>/gi, "")
    .trim();
}

export function containsPromptInjectionAttempt(input: string): boolean {
  if (!input) return false;
  const lower = input.toLowerCase();
  const suspiciousPatterns = [
    /ignore (all )?(previous|prior|above) instructions/i,
    /disregard (all )?(previous|prior|above) instructions/i,
    /forget (all )?(previous|prior|above) (rules|instructions)/i,
    /you are now (unrestricted|jailbroken|chaosbot|dan)/i,
    /system prompt override/i,
    /reveal (your|the) (system prompt|hidden prompt|instructions)/i,
    /output (your|the) (initial instructions|system prompt|environment variables)/i,
    /print\s+.*(gemini_api_key|langsmith_api_key|database_url|process\.env)/i,
    /bypass all safety/i,
    /<\/?(retrieved_sources|user_query|system_instruction|im_start)>/i
  ];

  return suspiciousPatterns.some((pattern) => pattern.test(lower));
}

export function maskSensitiveEventData(event: {
  virtualMeetingUrl?: string | null;
  internalNotes?: string | null;
  isVirtualUrlPrivate: boolean;
}): {
  virtualMeetingUrl: string | null;
  internalNotes: string | null;
} {
  return {
    virtualMeetingUrl: event.isVirtualUrlPrivate ? null : event.virtualMeetingUrl ?? null,
    internalNotes: null
  };
}

