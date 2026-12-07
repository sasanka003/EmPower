"use client";

import type { ReactNode } from "react";
import {
  Bell,
  Briefcase,
  Building2,
  Calendar,
  ClipboardList,
  FileText,
  House,
  IdCard,
  Mail,
  Plane,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { NavIcon } from "@emlynk/module-kit";
import { AppSidebar } from "./app-sidebar";

/** Manifests name icons as strings (props from the server can't carry components); this draws them. */
const ICONS: Record<NavIcon, LucideIcon> = {
  home: House,
  users: Users,
  shield: ShieldCheck,
  settings: Settings,
  bell: Bell,
  scroll: ScrollText,
  briefcase: Briefcase,
  clipboard: ClipboardList,
  calendar: Calendar,
  mail: Mail,
  file: FileText,
  "id-card": IdCard,
  plane: Plane,
  wallet: Wallet,
  building: Building2,
};

export type NavLink = { title: string; href: string; icon: NavIcon };
export type NavGroup = { label: string; items: NavLink[] };

/** The workspace sidebar, fed by manifest-driven nav (registry.navFor). */
export function NavSidebar({
  logo,
  homeHref,
  groups,
  userMenu,
  badges,
}: {
  logo: ReactNode;
  homeHref: string;
  groups: NavGroup[];
  userMenu: ReactNode;
  badges?: Partial<Record<string, ReactNode>>;
}) {
  return (
    <AppSidebar
      logo={logo}
      homeHref={homeHref}
      userMenu={userMenu}
      badges={badges}
      sections={groups.map((g) => ({ label: g.label, items: g.items.map((i) => ({ title: i.title, href: i.href, icon: ICONS[i.icon] })) }))}
    />
  );
}
