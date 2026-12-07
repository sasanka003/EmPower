"use server";

import { defineAction } from "@emlynk/auth/next";
import { markReadInput } from "../domain";
import { markRead } from "../server/services";

export const markReadAction = defineAction(markReadInput, markRead);
