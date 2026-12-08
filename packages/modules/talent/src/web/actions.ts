"use server";

import { defineAction } from "@emlynk/auth/next";
import { candidateInput, candidateRef, updateCandidateInput } from "../domain";
import { createCandidate, inviteToPortal, updateCandidate } from "../server/services";

export const createCandidateAction = defineAction(candidateInput, createCandidate);
export const updateCandidateAction = defineAction(updateCandidateInput, updateCandidate);
export const inviteToPortalAction = defineAction(candidateRef, (ctx, input) => inviteToPortal(ctx, input));
