import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@emlynk/auth/next";
import { logger, requestHost } from "@emlynk/core";

const TYPES = ["recovery", "email", "email_change", "magiclink"] as const;
type EmailOtpType = (typeof TYPES)[number];
const isOtpType = (v: string | null): v is EmailOtpType => TYPES.includes(v as EmailOtpType);

/**
 * The portal's landing point for Supabase auth email links (password reset),
 * sent with redirectTo = the portal origin. Redirects are host-relative, so
 * the candidate stays on their organization's portal.
 */
export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  // The request URL is the rewritten /c/<org>/… one: build redirects from the visible host.
  const host = requestHost(request.headers) ?? request.nextUrl.host;
  const to = (path: string) => NextResponse.redirect(new URL(path, `${request.nextUrl.protocol}//${host}`));

  if (!tokenHash || !isOtpType(type)) return to("/login?link=invalid");
  const db = await getDb();
  const { error } = await db.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) {
    logger.warn("portal email link rejected", { type, code: error.code });
    return to("/login?link=expired");
  }
  return to(type === "recovery" ? "/auth/set-password" : "/");
}
