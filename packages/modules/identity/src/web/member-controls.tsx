"use client";

import { MoreHorizontal } from "lucide-react";
import { useAction } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@emlynk/ui/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@emlynk/ui/ui/tooltip";
import type { MemberStatus } from "../domain";
import { changeMemberRoleAction, setMemberStatusAction } from "./actions";

export function MemberControls({
  org,
  member,
  roles,
  disabledReason,
}: {
  org: string;
  member: { id: string; name: string; status: MemberStatus; roleId: string };
  roles: { id: string; name: string }[];
  disabledReason: string | null;
}) {
  const changeRole = useAction(changeMemberRoleAction, org);
  const setStatus = useAction(setMemberStatusAction, org);
  const pending = changeRole.pending || setStatus.pending;

  if (disabledReason) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className="inline-flex">
            <Button variant="ghost" size="icon-sm" disabled aria-label={`Actions for ${member.name}`}>
              <MoreHorizontal />
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>{disabledReason}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" disabled={pending} aria-label={`Actions for ${member.name}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Role</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={member.roleId}
          onValueChange={(roleId) => changeRole.run({ membershipId: member.id, roleId }, { success: `${member.name}'s role changed` })}
        >
          {roles.map((r) => (
            <DropdownMenuRadioItem key={r.id} value={r.id}>
              {r.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        {member.status === "disabled" ? (
          <DropdownMenuItem onSelect={() => setStatus.run({ membershipId: member.id, status: "active" }, { success: `${member.name} can sign in again` })}>
            Reactivate
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setStatus.run({ membershipId: member.id, status: "disabled" }, { success: `${member.name} can no longer sign in here` })}
          >
            {member.status === "invited" ? "Cancel invitation" : "Deactivate"}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
