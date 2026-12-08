"use client";

import { Send } from "lucide-react";
import { useAction } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { inviteToPortalAction } from "./actions";

export function PortalInviteButton({ org, candidateId, state }: { org: string; candidateId: string; state: "none" | "invited" | "active" }) {
  const invite = useAction(inviteToPortalAction, org);
  const label = state === "none" ? "Invite to portal" : state === "invited" ? "Resend invitation" : "Email a sign-in link";
  return (
    <Button
      variant={state === "none" ? "default" : "outline"}
      disabled={invite.pending}
      aria-busy={invite.pending}
      onClick={() => invite.run({ candidateId }, { success: "Email sent" })}
    >
      <Send />
      {invite.pending ? "Sending…" : label}
    </Button>
  );
}
