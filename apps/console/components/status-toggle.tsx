"use client";

import { useAction } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { setStatusAction } from "@/app/actions";

/** Suspending blocks every member's access at once (auth_context only returns active orgs). */
export function StatusToggle({ orgId, status }: { orgId: string; status: "active" | "suspended" }) {
  const { run, pending } = useAction(setStatusAction, orgId);
  const next = status === "active" ? "suspended" : "active";
  return (
    <Button
      variant={status === "active" ? "outline" : "default"}
      disabled={pending}
      onClick={() => {
        if (next === "suspended" && !window.confirm("Suspend this organization? Its people lose access until you reactivate it.")) return;
        run({ status: next }, { success: next === "active" ? "Organization reactivated" : "Organization suspended" });
      }}
    >
      {pending ? "Saving…" : status === "active" ? "Suspend" : "Reactivate"}
    </Button>
  );
}
