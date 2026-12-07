import { Suspense } from "react";
import { WorkspaceShell } from "@emlynk/ui/shell/workspace-shell";
import { SidebarSkeleton, StaffSidebar } from "@/components/staff-sidebar";

/**
 * The workspace frame is static; the sidebar streams in. Not a security
 * boundary: each page resolves access itself.
 */
export default function OrgLayout({ children, params }: LayoutProps<"/[org]">) {
  return (
    <WorkspaceShell
      product="EMPOWER"
      sidebar={
        <Suspense fallback={<SidebarSkeleton />}>
          <StaffSidebar params={params} />
        </Suspense>
      }
    >
      {children}
    </WorkspaceShell>
  );
}
