// @ts-check
import path from "node:path";

/**
 * Shared Next.js settings for every app in the monorepo: Cache Components,
 * Tailwind through Turbopack, workspace-aware root, and security headers.
 * No third-party scripts: the browser talks only to the app and Supabase.
 * 'unsafe-inline' scripts are needed for Next's inline bootstrap without
 * per-request nonces, which would rule out static shells.
 *
 * @param {{ appDir: string }} options  the app's directory (import.meta.dirname)
 * @returns {import("next").NextConfig}
 */
export function baseNextConfig({ appDir }) {
  const isDev = process.env.NODE_ENV !== "production";
  const supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "https://*.supabase.co";

  const contentSecurityPolicy = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' ${supabaseOrigin}${isDev ? " ws:" : ""}`,
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join("; ");

  const securityHeaders = [
    { key: "Content-Security-Policy", value: contentSecurityPolicy },
    { key: "X-Robots-Tag", value: "noindex, nofollow" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ];

  return {
    cacheComponents: true,
    partialPrefetching: true,
    poweredByHeader: false,
    devIndicators: { position: "bottom-right" },
    async headers() {
      return [{ source: "/:path*", headers: securityHeaders }];
    },
    turbopack: {
      // The monorepo root, so workspace packages resolve and compile from source.
      root: path.join(appDir, "../.."),
      rules: { "*.css": { loaders: ["@tailwindcss/turbopack"] } },
    },
  };
}
