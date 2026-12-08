import { z } from "zod";

/**
 * A starter kit (ADR 0006): reusable configuration for a new organization,
 * as one JSON document plus files. `sections` is keyed by module; each module
 * validates and imports its own section, so this shape knows nothing of them.
 */
export const KIT_FORMAT = 1;

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes.").max(60);

/** A file the kit carries (a task's material, a picture). Sections refer to it by `id`. */
export const kitFileSchema = z.object({
  id: z.uuid(),
  fileName: z.string().min(1).max(255),
  mime: z.string().min(1).max(255),
  sizeBytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});

export const starterKitSchema = z.object({
  format: z.literal(KIT_FORMAT),
  key: slug,
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).default(""),
  /** Where it came from, e.g. "emlynk-talent export". */
  source: z.string().max(200).default(""),
  exportedAt: z.iso.datetime({ offset: true }).nullable().default(null),
  files: z.array(kitFileSchema).max(5000).default([]),
  sections: z.record(z.string().regex(/^[a-z]{2,20}$/), z.unknown()).default({}),
});

export type KitFile = z.output<typeof kitFileSchema>;
export type StarterKit = z.output<typeof starterKitSchema>;

export type KitImportStatus = "pending" | "done" | "failed";

/** What a module reports after importing its section. */
export type KitImportSummary = { added: number; skipped: number; problems: string[] };

export const applyKitInput = z.object({ kitId: z.uuid() });
