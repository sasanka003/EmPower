import { registry } from "@emlynk/registry";
import type { PortalNavLink } from "@emlynk/talent/web";

/**
 * The candidate portal's menu: every enabled module's `surface: "portal"`
 * nav items. Portal links are host-relative (the host already names the org).
 */
export function portalNav(modules: readonly string[]): PortalNavLink[] {
  return registry
    .navFor("portal", { permissions: new Set(), modules: new Set(modules) })
    .flatMap((section) => section.items)
    .map((item) => ({ label: item.label, href: `/${item.href}` }));
}
