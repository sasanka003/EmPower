import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { supabasePublicEnv } from "./env";

export type { Database, Json } from "./database.types";
export { supabasePublicEnv } from "./env";

/**
 * A Supabase client acting as a person. Every query goes through RLS. Pick a
 * module schema per query: `db.schema("identity").from("roles")`.
 */
export type Db = SupabaseClient<Database>;

/** Module schemas exposed through the API. */
export type SchemaName = Exclude<keyof Database, "__InternalSupabase">;

/**
 * For server code with a cookie session (Next.js). The cookie adapter comes
 * from the framework binding (`@emlynk/auth/next`), which keeps this package
 * framework-free.
 */
export function createCookieClient(cookies: CookieMethodsServer): Db {
  const env = supabasePublicEnv();
  return createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { cookies });
}

/**
 * For the HTTP API: the caller's own access token (mobile app, integrations).
 * RLS sees the same user as on the web.
 */
export function createBearerClient(accessToken: string): Db {
  const env = supabasePublicEnv();
  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
