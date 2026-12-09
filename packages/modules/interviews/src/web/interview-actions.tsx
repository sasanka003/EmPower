"use client";

import { MoreHorizontal } from "lucide-react";
import { useAction } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@emlynk/ui/ui/dropdown-menu";
import type { InterviewStatus } from "../domain";
import { cancelInterviewAction, cancelSlotAction, outcomeAction, postponeAction, resendLinkAction } from "./actions";

/** Row actions for one interview: outcome, postpone, cancel, a new link. */
export function InterviewActions({ org, interviewId, status, name }: { org: string; interviewId: string; status: InterviewStatus; name: string }) {
  const outcome = useAction(outcomeAction, org);
  const postpone = useAction(postponeAction, org);
  const cancel = useAction(cancelInterviewAction, org);
  const resend = useAction(resendLinkAction, org);
  const busy = outcome.pending || postpone.pending || cancel.pending || resend.pending;
  if (status !== "scheduled" && status !== "awaiting_selection") return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Actions for ${name}'s interview`} disabled={busy}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {status === "scheduled" && (
          <>
            <DropdownMenuItem onSelect={() => outcome.run({ interviewId, status: "completed", notes: "" }, { success: "Marked completed" })}>Mark completed</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => outcome.run({ interviewId, status: "no_show", notes: "" }, { success: "Marked no-show" })}>Mark no-show</DropdownMenuItem>
          </>
        )}
        {status === "awaiting_selection" && <DropdownMenuItem onSelect={() => resend.run({ interviewId }, { success: "New link sent" })}>Send a new link</DropdownMenuItem>}
        <DropdownMenuItem onSelect={() => postpone.run({ interviewId }, { success: "Postponed. They'll get a link to choose again." })}>
          {status === "scheduled" ? "Postpone" : "Restart with a new link"}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => {
            if (window.confirm(`Cancel ${name}'s interview? They're told by email.`)) cancel.run({ interviewId }, { success: "Interview cancelled" });
          }}
        >
          Cancel interview
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function RemoveSlotButton({ org, slotId }: { org: string; slotId: string }) {
  const remove = useAction(cancelSlotAction, org);
  return (
    <Button variant="ghost" size="sm" disabled={remove.pending} onClick={() => remove.run({ slotId }, { success: "Slot removed" })}>
      {remove.pending ? "Removing…" : "Remove"}
    </Button>
  );
}
