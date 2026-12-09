"use client";

import { RefreshCw } from "lucide-react";
import { useAction } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { syncNowAction } from "./actions";

export function SyncButton({ org, accountId, address }: { org: string; accountId: string; address: string }) {
  const sync = useAction(syncNowAction, org);
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={sync.pending}
      aria-label={`Check ${address} for new email now`}
      onClick={() => sync.run({ accountId }, { success: "Checking for new email. It takes about a minute." })}
    >
      <RefreshCw />
      {sync.pending ? "Asking…" : "Check now"}
    </Button>
  );
}
