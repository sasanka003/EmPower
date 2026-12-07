import type { ReactNode } from "react";
import { Logo } from "../brand/logo";

/** Sign-in frame: a light card on the slate page, logo above, product line below. */
export function AuthShell({ logo, footer, children }: { logo?: ReactNode; footer: string; children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-8 bg-brand-bg px-4 py-12">
      {logo ?? <Logo priority />}
      <div className="w-full max-w-sm">{children}</div>
      <p className="text-xs text-brand-muted">{footer}</p>
    </div>
  );
}
