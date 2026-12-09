"use server";

import { defineAction } from "@emlynk/auth/next";
import { accountInput, accountRef, accountToggle, archiveInput, rejectInput, replyInput, shortlistInput } from "../domain";
import { addAccount, setAccountEnabled, syncNow } from "../server/accounts";
import { archive, reject, reply, shortlist } from "../server/messages";

export const shortlistAction = defineAction(shortlistInput, shortlist);
export const rejectAction = defineAction(rejectInput, reject);
export const archiveAction = defineAction(archiveInput, archive);
export const replyAction = defineAction(replyInput, reply);
export const addAccountAction = defineAction(accountInput, addAccount);
export const toggleAccountAction = defineAction(accountToggle, setAccountEnabled);
export const syncNowAction = defineAction(accountRef, syncNow);
