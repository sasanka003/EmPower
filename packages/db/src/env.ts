import { z } from "zod";

/**
 * Supabase connection settings. Read lazily so importing a package never
 * fails a build; a missing value fails the first request with a clear message.
 */
const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
});

const secretSchema = z.object({
  SUPABASE_SECRET_KEY: z.string().min(20),
});

function read<S extends z.ZodType>(schema: S, values: Record<string, string | undefined>, what: string): z.output<S> {
  const parsed = schema.safeParse(values);
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`${what} is not configured: check ${missing} in your environment (see .env.example).`);
  }
  return parsed.data;
}

export function supabasePublicEnv() {
  // Spelled out so Next.js inlines the NEXT_PUBLIC_ values into client bundles.
  return read(
    publicSchema,
    {
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    },
    "Supabase",
  );
}

export function supabaseSecretEnv() {
  return read(secretSchema, { SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY }, "Supabase service access");
}
