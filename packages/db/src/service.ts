import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import type { Db } from "./index";
import { supabasePublicEnv, supabaseSecretEnv } from "./env";

/**
 * The service-role client. It BYPASSES row-level security.
 *
 * Lint only allows importing this from `server/system/**` folders, the jobs
 * worker and the console. Code that uses it must have checked the caller's
 * access itself (an AuthContext guard, a verified token, or an operator check)
 * and must always filter by organization_id.
 */
export function createServiceClient(): Db {
  const { NEXT_PUBLIC_SUPABASE_URL } = supabasePublicEnv();
  const { SUPABASE_SECRET_KEY } = supabaseSecretEnv();
  return createClient<Database>(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
