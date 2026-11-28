import { z } from "zod";

export const MAX_BCRYPT_PASSWORD_BYTES = 72;

export function isWithinBcryptByteLimit(password: string): boolean {
  return Buffer.byteLength(password, "utf8") <= MAX_BCRYPT_PASSWORD_BYTES;
}

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Please provide a valid institutional email address.")
    .max(150, "Email must not exceed 150 characters."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must not exceed 128 characters."),
});

export const newPasswordSchema = z
  .string()
  .min(12, "Password must be at least 12 characters.")
  .max(MAX_BCRYPT_PASSWORD_BYTES, "Password must not exceed 72 characters.")
  .refine(isWithinBcryptByteLimit, {
    message: "Password must not exceed 72 UTF-8 bytes due to bcrypt truncation.",
  });

export type LoginInput = z.infer<typeof loginSchema>;

