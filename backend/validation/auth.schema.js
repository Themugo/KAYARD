import { z } from "zod";
import { normalizeRegistrationPhone } from "../utils/phoneNormalization.js";

// Password must have: 8+ chars, 1 uppercase, 1 lowercase, 1 number, 1 special char
const strongPassword = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128)
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[a-z]/, "Password must contain at least one lowercase letter")
  .regex(/[0-9]/, "Password must contain at least one number")
  .regex(/[^A-Za-z0-9]/, "Password must contain at least one special character");

const registrationPhone = z
  .string()
  .trim()
  .max(40)
  .optional()
  .transform((value, ctx) => {
    const result = normalizeRegistrationPhone(value);
    if (!result.ok) {
      ctx.addIssue({ code: "custom", message: "Enter a valid phone number (Kenyan 07xx/01xx or international +<country code>)" });
      return z.NEVER;
    }
    return result.value;
  });

export const registerSchema = z
  .object({
    // Trim BEFORE length checks so whitespace-only and padded names are judged on their real content.
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(100, "Name must be at most 100 characters"),
    email: z.string().email("Invalid email address"),
    password: strongPassword,
    phone: registrationPhone,
    role: z.enum(["dealer", "individual_seller", "user"]).optional(),
    referralCode: z.string().trim().max(64).optional(),
    businessName: z.string().trim().max(200).optional(),
    location: z.string().trim().max(200).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.role === "dealer" && !value.phone) {
      ctx.addIssue({ code: "custom", path: ["phone"], message: "A phone number is required for dealer registration" });
    }
  });

export const loginSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
  // Phase 16: optional owner second-factor code (authenticator code or recovery code). Ignored unless the account is an owner with an active factor.
  mfaCode: z.string().trim().max(32).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: strongPassword,
});

export const emailSchema = z.object({
  email: z.string().email("Invalid email address"),
});

export const forgotPasswordSchema = emailSchema;

export const resetPasswordSchema = z.object({
  token: z.string().min(1, "Token is required"),
  password: strongPassword,
});

export const updateProfileSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  phone: z.string().optional(),
  location: z.string().optional(),
  businessName: z.string().optional(),
  bio: z.string().optional(),
  visibility: z.string().optional(),
  mpesaBusiness: z.string().optional(),
  mpesaBusinessName: z.string().optional(),
  bankName: z.string().optional(),
  bankAccount: z.string().optional(),
  bankBranch: z.string().optional(),
  notifications: z.object({ sms: z.boolean() }).optional(),
});
