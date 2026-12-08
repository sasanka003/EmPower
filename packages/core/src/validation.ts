import { z } from "zod";
import { AppError } from "./errors";

/** Parses input or throws AppError("invalid") with per-field messages. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const flat = z.flattenError(result.error);
  throw AppError.invalid(flat.formErrors[0], flat.fieldErrors as Record<string, string[]>);
}

/** Converts FormData to a plain object; repeated keys become arrays. */
export function formDataToObject(formData: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of new Set(formData.keys())) {
    if (key.startsWith("$ACTION")) continue;
    const values = formData.getAll(key);
    out[key] = values.length > 1 ? values : values[0];
  }
  return out;
}

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens.");

export const uuidSchema = z.uuid();
/** Trimmed and lowercased before the format check (zod 4 runs checks in order). */
export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
