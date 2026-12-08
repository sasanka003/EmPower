"use server";

import { z } from "zod";
import { defineAction } from "@emlynk/auth/next";
import {
  assessmentRef,
  attemptRef,
  confirmUploadInput,
  inviteInput,
  manualScoreInput,
  createAssessmentInput,
  prepareUploadInput,
  publishInput,
  saveDraftInput,
  setStatusInput,
  settingsInput,
} from "../domain";
import {
  completeUpload,
  createAssessment,
  deleteAssessment,
  duplicateAssessment,
  materialLink,
  publishAssessment,
  saveDraft,
  setStatus,
  startUpload,
  updateSettings,
} from "../server/services";
import { inviteCandidate, withdrawInvite } from "../server/invites";
import { markReviewed, rerunAi, responseFileLink, scoreTask } from "../server/review";

export const createAssessmentAction = defineAction(createAssessmentInput, createAssessment);
export const updateSettingsAction = defineAction(settingsInput, updateSettings);
export const saveDraftAction = defineAction(saveDraftInput, saveDraft);
export const publishAction = defineAction(publishInput, publishAssessment);
export const setStatusAction = defineAction(setStatusInput, setStatus);
export const duplicateAction = defineAction(assessmentRef, duplicateAssessment);
export const deleteAction = defineAction(assessmentRef, deleteAssessment);
export const startUploadAction = defineAction(prepareUploadInput, startUpload);
export const completeUploadAction = defineAction(confirmUploadInput, completeUpload);
export const materialLinkAction = defineAction(z.object({ assessmentId: z.uuid(), fileId: z.uuid() }), materialLink);
export const inviteAction = defineAction(inviteInput, inviteCandidate);
export const withdrawInviteAction = defineAction(z.object({ assessmentId: z.uuid(), candidateId: z.uuid() }), withdrawInvite);
export const scoreTaskAction = defineAction(manualScoreInput, scoreTask);
export const markReviewedAction = defineAction(attemptRef, markReviewed);
export const rerunAiAction = defineAction(attemptRef, rerunAi);
export const responseFileAction = defineAction(z.object({ attemptId: z.uuid(), fileId: z.uuid() }), responseFileLink);
