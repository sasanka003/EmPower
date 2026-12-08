import { z } from "zod";

/** Pure rules and input shapes. No I/O, so the mobile app can share them. */

export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const LOCALES = ["en-GB", "en-US"] as const;

const hexColour = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #ef4444.");
const httpsUrl = z.url({ protocol: /^https$/, error: "Use an https:// address." }).max(500);

/** What an org may set about its own brand. Rendered in emails and the candidate portal. */
export const brandSchema = z.object({
  accent: hexColour.optional(),
  logoOnDarkUrl: httpsUrl.optional(),
  logoOnLightUrl: httpsUrl.optional(),
  emailFooter: z.string().trim().max(300).optional(),
});
export type Brand = z.infer<typeof brandSchema>;

const optional = <S extends z.ZodType>(schema: S) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());

export const orgSettingsInput = z.object({
  name: z.string().trim().min(1, "Enter the organization's name.").max(120),
  timeZone: z.string().refine(isTimeZone, "Choose a valid time zone."),
  locale: z.enum(LOCALES),
  accent: optional(hexColour),
  logoOnDarkUrl: optional(httpsUrl),
  emailFooter: optional(z.string().trim().max(300)),
});
export type OrgSettingsInput = z.input<typeof orgSettingsInput>;

export const createOrgInput = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens.")
    .min(2)
    .max(40),
  name: z.string().trim().min(1, "Enter the organization's name.").max(120),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Use a two-letter country code, e.g. LK."),
  timeZone: z.string().refine(isTimeZone, "Choose a valid time zone."),
});

export * from "./starter-kit";
