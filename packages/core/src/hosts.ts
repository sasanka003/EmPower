/**
 * Which surface a host serves, and the origins links should use. Pure: the
 * environment is passed in (defaulting to process.env), and there are no
 * database lookups, so proxy.ts can call it on every request.
 *
 *   APP_URL             the staff app, e.g. https://app.empower.example.com
 *   PORTAL_HOST_SUFFIX  candidate portals as <org>.<suffix>, e.g. careers.empower.example.com
 *   PORTAL_DOMAINS      custom portal domains: "candidate.emlynk.com=emlynk,jobs.acme.com=acme"
 *
 * Unknown hosts (preview deployments, localhost) are the staff app.
 */
export type Surface = { kind: "staff" } | { kind: "portal"; org: string };
type Env = Record<string, string | undefined>;

const ORG_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Host names are compared without a port, so "careers.localhost" and "careers.localhost:3000" both work. */
function hostname(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/:\d+$/, "");
}

function parseDomains(value: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const pair of (value ?? "").split(",")) {
    const [domain, org] = pair.split("=").map((s) => s.trim().toLowerCase());
    if (domain && org && ORG_SLUG.test(org)) map.set(hostname(domain), org);
  }
  return map;
}

/**
 * The host the visitor typed. Prefer x-forwarded-host: Vercel sets it, and
 * Next keeps it (but not Host) when it re-fetches a page after a Server
 * Action redirects. Used for routing only, never to authorize anything.
 */
export function requestHost(headers: { get(name: string): string | null }): string | null {
  const forwarded = headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  return forwarded || headers.get("host");
}

export function resolveSurface(host: string | null, env: Env = process.env): Surface {
  const h = hostname(host);
  const custom = parseDomains(env.PORTAL_DOMAINS).get(h);
  if (custom) return { kind: "portal", org: custom };

  const suffix = hostname(env.PORTAL_HOST_SUFFIX);
  if (suffix && h.endsWith(`.${suffix}`)) {
    const org = h.slice(0, -(suffix.length + 1));
    if (ORG_SLUG.test(org)) return { kind: "portal", org };
  }
  return { kind: "staff" };
}

/**
 * The origin of an organization's candidate portal, for links in emails.
 * A custom domain wins; otherwise <org>.<PORTAL_HOST_SUFFIX>, with the
 * protocol (and, locally, the port) of APP_URL.
 */
export function portalOrigin(org: string, env: Env = process.env): string {
  const app = new URL(env.APP_URL ?? "http://app.localhost:3000");
  for (const [domain, slug] of parseDomains(env.PORTAL_DOMAINS)) {
    if (slug === org) return `${app.protocol}//${domain}`;
  }
  const suffix = hostname(env.PORTAL_HOST_SUFFIX);
  if (!suffix || !ORG_SLUG.test(org)) throw new Error("PORTAL_HOST_SUFFIX is not configured (e.g. careers.localhost).");
  return `${app.protocol}//${org}.${suffix}${app.port ? `:${app.port}` : ""}`;
}

/** A `?next=` value that stays on this site. */
export function safeNext(value: string | null | undefined, fallback = "/"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}
