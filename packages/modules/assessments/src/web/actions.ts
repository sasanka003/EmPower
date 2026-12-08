"use server";

import { z } from "zod";
import { defineAction } from "@emlynk/auth/next";
import {
  assessmentRef,
  confirmUploadInput,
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
