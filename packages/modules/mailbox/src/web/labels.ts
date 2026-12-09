import type { StatusRole } from "@emlynk/ui/shell/status-badge";
import type { MessageStatus } from "../domain";

const ROLES: Record<MessageStatus, StatusRole> = { new: "info", shortlisted: "success", rejected: "cancelled", replied: "committed", archived: "muted" };
export const messageStatusRole = (s: MessageStatus) => ROLES[s];

export function dateTime(org: { locale: string; timeZone: string }) {
  return new Intl.DateTimeFormat(org.locale, { dateStyle: "medium", timeStyle: "short", hourCycle: "h23", timeZone: org.timeZone });
}
