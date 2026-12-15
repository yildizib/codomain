import { z } from "zod";

export const accountRoutes = {
  policies: "account/policies",
  register: "account/register",
  resend: "account/verification/resend",
  verify: "account/verification/consume",
  resetRequest: "account/password-reset/request",
  reset: "account/password-reset/consume",
  login: "account/login",
  logout: "account/logout",
  session: "account/session",
} as const;

export const policyVersionsSchema = z.strictObject({
  terms: z.string().min(1),
  privacy: z.string().min(1),
});
export const registrationSchema = z.strictObject({
  email: z.string(),
  password: z.string(),
  language: z.enum(["en", "tr"]),
  policies: policyVersionsSchema,
});
export const addressSchema = z.strictObject({ email: z.string() });
export const consumeLinkSchema = z.strictObject({ token: z.string() });
export const resetSchema = z.strictObject({
  token: z.string(),
  password: z.string(),
});
export const loginSchema = z.strictObject({
  email: z.string(),
  password: z.string(),
});
export const acceptedSchema = z.strictObject({ accepted: z.literal(true) });
export const panelAccountSessionSchema = z.strictObject({
  verified: z.boolean(),
  csrfToken: z.string(),
});
