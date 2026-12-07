"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./database.types";
import type { Db } from "./index";
import { supabasePublicEnv } from "./env";

let client: Db | undefined;

/**
 * The browser client, for direct-to-storage uploads with signed upload URLs.
 * Reads and writes go through Server Components and Server Actions instead.
 */
export function getBrowserClient(): Db {
  if (!client) {
    const env = supabasePublicEnv();
    client = createBrowserClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  }
  return client;
}
