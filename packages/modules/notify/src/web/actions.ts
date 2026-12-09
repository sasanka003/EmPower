"use server";

import { defineAction } from "@emlynk/auth/next";
import { markReadInput, templateInput, templateRef, templateUpdateInput } from "../domain";
import { markRead } from "../server/services";
import { createTemplate, deleteTemplate, updateTemplate } from "../server/templates";

export const markReadAction = defineAction(markReadInput, markRead);
export const createTemplateAction = defineAction(templateInput, createTemplate);
export const updateTemplateAction = defineAction(templateUpdateInput, updateTemplate);
export const deleteTemplateAction = defineAction(templateRef, deleteTemplate);
