"use server";

import { pickInput } from "../domain";
import { bookWithLink } from "../server/system";

/**
 * The candidate picks a time with their personal link. No sign-in: the link
 * is the authority, checked (and used up) by bookWithLink for this portal.
 */
export async function pickSlotAction(slug: string, input: { token: string; slotId: string }): Promise<{ ok: true; when: string } | { ok: false; error: string }> {
  const parsed = pickInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Choose a time." };
  return bookWithLink(slug, parsed.data.token, parsed.data.slotId);
}
