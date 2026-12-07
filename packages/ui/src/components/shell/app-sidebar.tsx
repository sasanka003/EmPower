"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { EmMark } from "../brand/em-mark";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "../ui/sidebar";

export type NavItem = { title: string; href: string; icon: LucideIcon };
export type NavSection = { label: string; items: NavItem[] };

function isActive(pathname: string, href: string, homeHref: string) {
  return href === homeHref ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The slate workspace sidebar. It collapses to icons (Ctrl/Cmd+B) with the EM
 * mark, and becomes a sheet below 768px. `badges` holds counts keyed by href.
 */
export function AppSidebar({
  logo,
  sections,
  userMenu,
  badges = {},
  homeHref = "/",
}: {
  logo: ReactNode;
  /** Where the logo links, and the one item matched exactly (e.g. "/acme"). */
  homeHref?: string;
  sections: NavSection[];
  userMenu: ReactNode;
  badges?: Partial<Record<string, ReactNode>>;
}) {
  const pathname = usePathname();
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link href={homeHref} className="flex h-14 items-center px-1 group-data-[collapsible=icon]:hidden" aria-label="Home">
          {logo}
        </Link>
        <Link href={homeHref} className="hidden h-10 items-center justify-center group-data-[collapsible=icon]:flex" aria-label="Home">
          <EmMark />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {sections.map((section) => (
          <SidebarGroup key={section.label}>
            <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map((item) => (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton asChild isActive={isActive(pathname, item.href, homeHref)} tooltip={item.title}>
                      <Link href={item.href}>
                        <item.icon />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                    {badges[item.href] && <SidebarMenuBadge>{badges[item.href]}</SidebarMenuBadge>}
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>{userMenu}</SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
