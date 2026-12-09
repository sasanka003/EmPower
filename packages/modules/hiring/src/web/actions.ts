"use server";

import { defineAction } from "@emlynk/auth/next";
import { addApplicationInput, evaluationInput, jobInput, jobStepsInput, jobUpdateInput, moveInput, noteInput, statusInput, workflowInput, workflowUpdateInput } from "../domain";
import { saveEvaluation } from "../server/applications";
import { createJob, saveJobSteps, updateJob } from "../server/jobs";
import { addApplication, addApplicationNote, moveApplications, setApplicationStatus } from "../server/pipeline";
import { createWorkflow, updateWorkflow } from "../server/workflows";

export const createJobAction = defineAction(jobInput, createJob);
export const updateJobAction = defineAction(jobUpdateInput, updateJob);
export const saveJobStepsAction = defineAction(jobStepsInput, saveJobSteps);
export const createWorkflowAction = defineAction(workflowInput, createWorkflow);
export const updateWorkflowAction = defineAction(workflowUpdateInput, updateWorkflow);
export const addApplicationAction = defineAction(addApplicationInput, addApplication);
export const moveApplicationsAction = defineAction(moveInput, moveApplications);
export const setStatusAction = defineAction(statusInput, setApplicationStatus);
export const addNoteAction = defineAction(noteInput, addApplicationNote);
export const saveEvaluationAction = defineAction(evaluationInput, saveEvaluation);
