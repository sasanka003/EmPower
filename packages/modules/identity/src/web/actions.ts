"use server";

import { defineAction } from "@emlynk/auth/next";
import { changeRoleInput, deleteRoleInput, inviteInput, roleInput, setStatusInput, transferOwnershipInput } from "../domain";
import { changeMemberRole, deleteRole, inviteMember, saveRole, setMemberStatus, transferOwnership } from "../server/services";

export const inviteMemberAction = defineAction(inviteInput, inviteMember);
export const changeMemberRoleAction = defineAction(changeRoleInput, changeMemberRole);
export const setMemberStatusAction = defineAction(setStatusInput, setMemberStatus);
export const saveRoleAction = defineAction(roleInput, saveRole);
export const deleteRoleAction = defineAction(deleteRoleInput, deleteRole);
export const transferOwnershipAction = defineAction(transferOwnershipInput, transferOwnership);
