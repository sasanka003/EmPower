"use client";

import { CheckCheck } from "lucide-react";
import { useAction } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { markReadAction } from "./actions";

export function MarkAllRead({ org }: { org: string }) {
  const action = useAction(markReadAction, org);
  return (
    <Button variant="outline" disabled={action.pending} onClick={() => action.run({ ids: [], all: true })}>
      <CheckCheck />
      {action.pending ? "Marking…" : "Mark all read"}
    </Button>
  );
}
