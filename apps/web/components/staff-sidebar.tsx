import { Suspense } from "react";
import { getAuth, getAuthContext } from "@emlynk/auth/next";
import { unreadCount } from "@emlynk/notify";
import { registry } from "@emlynk/registry";
import { Logo } from "@emlynk/ui/brand/logo";
import { NavSidebar, type NavGroup } from "@emlynk/ui/nav";
import { UserMenu } from "@emlynk/ui/shell/user-menu";
import { Sidebar, SidebarContent, SidebarHeader, SidebarMenu, SidebarMenuItem, SidebarMenuSkeleton } from "@emlynk/ui/ui/sidebar";
import { signOut } from "@/app/(auth)/actions";

/**
 * The staff sidebar, composed from module manifests and filtered by what this
 * person may use in this org. Display only: every page and action checks again.
 */
export async function StaffSidebar({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  // Access facts only (privately cached, so the sidebar is part of prefetches); no data reads here.
  const auth = await getAuth(org);
  if (auth.status !== "ok") return <SidebarSkeleton />;
  const { data } = auth;

  const root = `/${data.org.slug}`;
  const viewer = { permissions: new Set<string>(data.permissions), modules: new Set<string>(data.modules) };
  const groups: NavGroup[] = registry.navFor("staff", viewer).map((section) => ({
    label: section.label,
    items: section.items.map((item) => ({ title: item.label, href: item.href ? `${root}/${item.href}` : root, icon: item.icon })),
  }));

  return (
    <NavSidebar
      logo={<Logo priority />}
      homeHref={root}
      groups={groups}
      badges={{
        [`${root}/notifications`]: (
          <Suspense fallback={null}>
            <UnreadBadge org={org} />
          </Suspense>
        ),
      }}
      userMenu={<UserMenu name={data.membership.fullName} email={data.user.email} role={data.membership.roleName} signOut={signOut} />}
    />
  );
}

/** Streams in at request time; renders nothing when everything is read. */
async function UnreadBadge({ org }: { org: string }) {
  const ctx = await getAuthContext(org);
  const unread = ctx ? await unreadCount(ctx).catch(() => 0) : 0;
  return unread > 0 ? (unread > 99 ? "99+" : unread) : null;
}

export function SidebarSkeleton() {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14" />
      <SidebarContent className="px-2">
        <SidebarMenu>
          {Array.from({ length: 6 }, (_, i) => (
            <SidebarMenuItem key={i}>
              <SidebarMenuSkeleton showIcon />
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarContent>
    </Sidebar>
  );
}
