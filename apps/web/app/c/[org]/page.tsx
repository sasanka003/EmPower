import { BrandShell } from "@emlynk/ui/shell/brand-shell";

/**
 * Candidate portal root, reached as <org>.<PORTAL_HOST_SUFFIX>/ (proxy.ts
 * rewrites to /c/{org}). The talent module mounts its pages here in Phase 1.
 */
export default function PortalHome() {
  return (
    <BrandShell footer="Powered by EMPOWER">
      <div className="mx-auto grid max-w-lg gap-2 py-24 text-center">
        <h1 className="font-heading text-2xl font-semibold">Candidate portal</h1>
        <p className="text-muted-foreground">Nothing to see here yet. If you were sent a link, open it from your email.</p>
      </div>
    </BrandShell>
  );
}
