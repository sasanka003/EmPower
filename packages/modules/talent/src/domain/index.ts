import { z } from "zod";
import { emailSchema } from "@emlynk/core";

/**
 * Talent rules and input schemas. Pure: they run anywhere, including the
 * browser, the mobile app and unit tests.
 */

export const CANDIDATE_SOURCES = ["manual", "assessment", "application", "email", "import"] as const;
export type CandidateSource = (typeof CANDIDATE_SOURCES)[number];

/** Collapses inner whitespace and trims. */
export function tidyName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function fullName(c: { firstName: string; lastName: string }): string {
  return tidyName(`${c.firstName} ${c.lastName}`);
}

/**
 * A phone number as E.164 (+94771234567), or null if it can't be one.
 * Accepts spaces, dashes, brackets and a leading 00; a number without a
 * country code is assumed local to `defaultCountryCode` (e.g. "94" for Sri
 * Lanka, dropping the trunk 0: 0771234567 → +94771234567).
 */
export function toE164(raw: string, defaultCountryCode?: string): string | null {
  let digits = raw.trim().replace(/[\s().-]/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) digits = `+${digits.slice(2)}`;
  if (!digits.startsWith("+")) {
    if (!defaultCountryCode) return null;
    digits = `+${defaultCountryCode}${digits.replace(/^0/, "")}`;
  }
  return /^\+[1-9][0-9]{6,14}$/.test(digits) ? digits : null;
}

const name = (label: string, max: number) =>
  z.string().transform(tidyName).pipe(z.string().min(1, `Enter ${label}.`).max(max, `Keep it under ${max} characters.`));

const optionalPhone = z
  .string()
  .optional()
  .transform((v, ctx) => {
    if (!v?.trim()) return null;
    const phone = toE164(v);
    if (!phone) {
      ctx.addIssue({ code: "custom", message: "Use the international format, e.g. +94 77 123 4567." });
      return z.NEVER;
    }
    return phone;
  });

export const candidateInput = z.object({
  firstName: name("a first name", 100),
  lastName: z.string().transform(tidyName).pipe(z.string().max(100)).default(""),
  email: emailSchema,
  phone: optionalPhone,
});
export type CandidateInput = z.input<typeof candidateInput>;

export const updateCandidateInput = candidateInput.extend({ candidateId: z.uuid() });

export const candidateRef = z.object({ candidateId: z.uuid() });

/** What a candidate searches the list by: a name or an email fragment. */
export const candidateSearch = z
  .string()
  .optional()
  .transform((v) => (v ?? "").trim().slice(0, 100));

/** Portal passwords follow the same rule as staff ones. */
export const newPasswordInput = z
  .object({ password: z.string().min(10, "Use at least 10 characters."), confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "The passwords don't match.", path: ["confirm"] });

/** How long a portal activation link stays valid. */
export const ACTIVATION_DAYS = 14;
export const ACTIVATION_PURPOSE = "talent.activate";
