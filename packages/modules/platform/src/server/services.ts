import "server-only";
import { mutation, orgTag, type Mutation } from "@emlynk/core";
import { requirePermission, type AuthContext } from "@emlynk/auth";
import { audit, unwrap } from "@emlynk/auth/server";
import { brandSchema, type orgSettingsInput } from "../domain";
import type { z } from "zod";

export async function updateOrgSettings(ctx: AuthContext, input: z.output<typeof orgSettingsInput>): Promise<Mutation<null>> {
  requirePermission(ctx, "platform.settings.manage");

  // Keep brand fields this form doesn't edit (e.g. the light logo).
  const brand = brandSchema.parse({
    ...brandSchema.partial().safeParse(ctx.org.brand).data,
    accent: input.accent,
    logoOnDarkUrl: input.logoOnDarkUrl,
    emailFooter: input.emailFooter,
  });

  unwrap(
    await ctx.db
      .schema("platform")
      .from("organizations")
      .update({ name: input.name, time_zone: input.timeZone, locale: input.locale, brand })
      .eq("id", ctx.org.id),
  );
  await audit(ctx, { action: "platform.settings_updated", entity: "organization", entityId: ctx.org.id, data: { name: input.name } });
  return mutation(null, [orgTag(ctx.org.id, "platform", "organization")]);
}
