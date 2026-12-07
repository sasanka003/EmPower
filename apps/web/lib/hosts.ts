/**
 * Which surface a request is for, from its host. No database lookups: this
 * runs in proxy.ts on every request.
 *
 *   APP_HOST            the staff app, e.g. app.empower.emlynk.com (or app.localhost:3000)
 *   PORTAL_HOST_SUFFIX  candidate portals as <org>.<suffix>, e.g. careers.empower.emlynk.com
 *   PORTAL_DOMAINS      custom portal domains: "candidate.emlynk.com=emlynk,jobs.acme.com=acme"
 *
 * Unknown hosts (preview deployments) are treated as the staff app.
 */
export type Surface = { kind: "staff" } | { kind: "portal"; org: string };

const ORG_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function parseDomains(value: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const pair of (value ?? "").split(",")) {
    const [domain, org] = pair.split("=").map((s) => s.trim().toLowerCase());
    if (domain && org && ORG_SLUG.test(org)) map.set(domain, org);
  }
  return map;
}

export function resolveSurface(
  host: string | null,
  env: Record<string, string | undefined> = process.env,
): Surface {
  const h = (host ?? "").toLowerCase();
  const custom = parseDomains(env.PORTAL_DOMAINS).get(h);
  if (custom) return { kind: "portal", org: custom };

  const suffix = env.PORTAL_HOST_SUFFIX?.toLowerCase();
  if (suffix && h.endsWith(`.${suffix}`)) {
    const org = h.slice(0, -(suffix.length + 1));
    if (ORG_SLUG.test(org)) return { kind: "portal", org };
  }
  return { kind: "staff" };
}

/** A `?next=` value that stays on this site. */
export function safeNext(value: string | null | undefined, fallback = "/"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}
