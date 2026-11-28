import { z } from "zod";

export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z
    .string()
    .trim()
    .min(1, "Message cannot be empty.")
    .max(1000, "Message exceeds the 1000 character limit.")
});

export const publicAssistantChatSchema = z
  .object({
    messages: z
      .array(chatMessageSchema)
      .min(1, "At least one message is required.")
      .max(6, "Conversation history cannot exceed 6 messages.")
  })
  .refine((data) => data.messages[data.messages.length - 1]?.role === "user", {
    message: "The final message must come from the user."
  });

export type PublicAssistantChatInput = z.infer<typeof publicAssistantChatSchema>;

