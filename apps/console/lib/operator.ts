import "server-only";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import type { z } from "zod";
import { AppError, formDataToObject, logger, parseInput, toActionError, type ActionResult } from "@emlynk/core";
import { getDb, getSessionUser } from "@emlynk/auth/next";
import { getUserFromClaims, type SessionUser } from "@emlynk/auth/server";
import { isOperator } from "@emlynk/platform/system";

/**
 * For console pages: a signed-in platform operator, or back to /login.
 * The console holds the service-role client, so this check guards every page.
 */
export async function requireOperator(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  await connection();
  if (!(await isOperator(user.id))) redirect("/login?denied=1");
  return user;
}

/**
 * A console Server Action: re-checks the operator (fresh, never cached),
 * validates input, runs, refreshes the page. `scope` is the organization id
 * the action targets ("" when there isn't one), so the UI kit's form hooks
 * work unchanged.
 */
export function operatorAction<S extends z.ZodType, R>(
  schema: S,
  run: (operator: SessionUser, scope: string, input: z.output<S>) => Promise<R>,
): (scope: string, input: z.input<S> | FormData) => Promise<ActionResult<R>> {
  return async (scope, rawInput) => {
    try {
      const user = await getUserFromClaims(await getDb());
      if (!user) throw AppError.unauthenticated();
      if (!(await isOperator(user.id))) throw AppError.forbidden();
      const input = parseInput(schema, rawInput instanceof FormData ? formDataToObject(rawInput) : rawInput);
      const data = await run(user, scope, input);
      logger.info("console action", { operator: user.id, scope });
      refresh();
      return { ok: true, data };
    } catch (error) {
      if (!(error instanceof AppError) || error.code === "internal") logger.error("console action failed", { scope, error });
      return toActionError(error);
    }
  };
}
