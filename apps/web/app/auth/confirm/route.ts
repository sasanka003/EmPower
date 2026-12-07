import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@emlynk/auth/next";
import { logger } from "@emlynk/core";

const TYPES = ["invite", "recovery", "email", "email_change", "magiclink", "signup"] as const;
type EmailOtpType = (typeof TYPES)[number];
const isOtpType = (v: string | null): v is EmailOtpType => TYPES.includes(v as EmailOtpType);

/**
 * Landing point for links in Supabase auth emails (token_hash flow, so it
 * works in any browser, not just the one that asked). Invites and resets
 * continue to /auth/set-password; anything else goes home.
 */
export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url));

  if (!tokenHash || !isOtpType(type)) return to("/login?link=invalid");

  const db = await getDb();
  const { error } = await db.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) {
    logger.warn("email link rejected", { type, code: error.code });
    return to("/login?link=expired");
  }
  return to(type === "invite" || type === "recovery" ? "/auth/set-password" : "/");
}
