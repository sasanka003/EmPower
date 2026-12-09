"use server";

import { defineAction } from "@emlynk/auth/next";
import { interviewRef, outcomeInput, slotRef, slotsInput } from "../domain";
import { cancelInterview, postponeInterview, recordOutcome, resendLink } from "../server/interviews";
import { cancelSlot, createSlots } from "../server/slots";

export const createSlotsAction = defineAction(slotsInput, createSlots);
export const cancelSlotAction = defineAction(slotRef, cancelSlot);
export const outcomeAction = defineAction(outcomeInput, recordOutcome);
export const postponeAction = defineAction(interviewRef, postponeInterview);
export const cancelInterviewAction = defineAction(interviewRef, cancelInterview);
export const resendLinkAction = defineAction(interviewRef, resendLink);
