import type { ReactNode } from "react";
import { Logo } from "../brand/logo";

/**
 * Centered frame for public pages on the dark brand surface: guidelines,
 * forms and confirmations. `.dark` keeps shadcn components legible inside it.
 */
export function BrandShell({ footer, children }: { footer: string; children: ReactNode }) {
  return (
    <div className="dark flex min-h-svh flex-col bg-brand-bg text-brand-text">
      <header className="border-b border-brand-border">
        <div className="mx-auto flex h-16 max-w-3xl items-center px-4">
          <Logo className="w-[86px]" priority />
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">{children}</main>
      <footer className="border-t border-brand-border py-6 text-center text-xs text-brand-muted">{footer}</footer>
    </div>
  );
}
