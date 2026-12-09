import { z } from "zod";
import { MAX_HTML_LENGTH, unknownPlaceholders } from "@emlynk/email/template";

const name = z.string().trim().min(1, "Give the template a name.").max(120);
const subject = z.string().trim().min(1, "Add a subject.").max(300);
const format = z.enum(["text", "html"]).default("text");

/** A template as staff write it. Unknown {{placeholders}} are refused: they'd be sent as they are. */
const content = z
  .object({ name, subject, format, body: z.string().trim().min(1, "Write the email.").max(MAX_HTML_LENGTH) })
  .superRefine((t, ctx) => {
    const unknown = unknownPlaceholders(`${t.subject}\n${t.body}`);
    if (unknown.length) ctx.addIssue({ code: "custom", path: ["body"], message: `Unknown placeholder: ${unknown.map((k) => `{{${k}}}`).join(", ")}.` });
  });

export const templateInput = content;
export const templateUpdateInput = z.intersection(content, z.object({ templateId: z.uuid(), revision: z.coerce.number().int().positive() }));
export const templateRef = z.object({ templateId: z.uuid() });

/** notify's section of a starter kit. `id` is the template's id in the source system (kept as kit_ref). */
export const notifyKitSchema = z.object({
  emailTemplates: z
    .array(z.object({ id: z.string().max(100), name: z.string().trim().min(1).max(120), subject: z.string().min(1).max(300), body: z.string().min(1).max(MAX_HTML_LENGTH), format: z.enum(["text", "html"]).default("text") }))
    .max(500)
    .default([]),
});
