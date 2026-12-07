import type { ReactNode } from "react";
import { Separator } from "../ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "../ui/sidebar";
import { Toaster } from "../ui/sonner";
import { TooltipProvider } from "../ui/tooltip";

/** Staff workspace frame: slate sidebar, sticky top bar, padded page stack. */
export function WorkspaceShell({ sidebar, product, children }: { sidebar: ReactNode; product: string; children: ReactNode }) {
  return (
    <TooltipProvider>
      <SidebarProvider>
        {sidebar}
        <SidebarInset className="min-w-0">
          <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-card/95 px-4 backdrop-blur">
            <SidebarTrigger className="-ml-1" />
            <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4 data-[orientation=vertical]:self-center" />
            <span className="text-sm text-muted-foreground">
              {product} <span className="text-muted-foreground/60">by EMLYNK</span>
            </span>
          </header>
          <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">{children}</div>
        </SidebarInset>
        <Toaster richColors position="top-right" />
      </SidebarProvider>
    </TooltipProvider>
  );
}
