"use client";

import { toast, useAction } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { applyKitAction } from "@/app/actions";

/** Applies a kit. Safe to press again: modules skip what they already imported. */
export function ApplyKitButton({ orgId, kitId, kitName, applied }: { orgId: string; kitId: string; kitName: string; applied: boolean }) {
  const { run, pending } = useAction(applyKitAction, orgId);
  return (
    <Button
      variant={applied ? "outline" : "default"}
      disabled={pending}
      onClick={() =>
        run(
          { kitId },
          {
            onSuccess: (modules) =>
              modules.length
                ? toast.success(`Importing into ${modules.join(", ")}. It runs in the background.`)
                : toast.info("Nothing to import. Switch on a module the kit has content for, then apply it again."),
          },
        )
      }
      aria-label={`${applied ? "Apply again" : "Apply"}: ${kitName}`}
    >
      {pending ? "Applying…" : applied ? "Apply again" : "Apply"}
    </Button>
  );
}
