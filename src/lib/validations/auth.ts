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

export const strongPasswordSchema = newPasswordSchema
  .refine((val) => /[A-Z]/.test(val), {
    message: "Password must include at least one uppercase letter.",
  })
  .refine((val) => /[a-z]/.test(val), {
    message: "Password must include at least one lowercase letter.",
  })
  .refine((val) => /[0-9]/.test(val), {
    message: "Password must include at least one number.",
  })
  .refine((val) => /[^A-Za-z0-9\s]/.test(val), {
    message: "Password must include at least one special character.",
  });

export const institutionalEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Please provide a valid institutional email address.")
  .max(150, "Email must not exceed 150 characters.");

export const securityTokenInputSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{64}$/, "Invalid or malformed security verification token.");

export const forgotPasswordSchema = z.object({
  email: institutionalEmailSchema,
});

export const resetPasswordSchema = z
  .object({
    token: securityTokenInputSchema,
    newPassword: strongPasswordSchema,
    confirmPassword: z.string().min(1, "Please confirm your new password."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Password confirmation does not match.",
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Current password is required.")
      .max(128, "Password input exceeds maximum length."),
    newPassword: strongPasswordSchema,
    confirmPassword: z.string().min(1, "Please confirm your new password."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "New password and confirmation do not match.",
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    path: ["newPassword"],
    message: "New password must be different from your current password.",
  });

export const changeEmailSchema = z.object({
  newEmail: institutionalEmailSchema,
  currentPassword: z
    .string()
    .min(1, "Current password is required to authorize an email change.")
    .max(128, "Password input exceeds maximum length."),
});

export const verifyEmailChangeSchema = z.object({
  token: securityTokenInputSchema,
});

export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type ChangeEmailInput = z.infer<typeof changeEmailSchema>;
export type VerifyEmailChangeInput = z.infer<typeof verifyEmailChangeSchema>;

