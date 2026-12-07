"use server";

import { defineAction } from "@emlynk/auth/next";
import { orgSettingsInput } from "../domain";
import { updateOrgSettings } from "../server/services";

export const updateOrgSettingsAction = defineAction(orgSettingsInput, updateOrgSettings);
