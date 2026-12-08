import { z } from "zod";

/**
 * Identity's pure rules. They mirror the database guards
 * (private.guard_membership_change, private.guard_role_change) so the UI can
 * explain a refusal before the database makes it; the database stays the authority.
 */

export const MEMBER_STATUSES = ["invited", "active", "disabled"] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export type RoleLike = { key: string; permissions: readonly string[] };
export type Actor = { isOwner: boolean; userId: string; permissions: ReadonlySet<string> };

/** Can `actor` give `role` to someone? Returns the reason when not. */
export function roleAssignability(actor: Actor, role: RoleLike): { ok: true } | { ok: false; reason: string } {
  if (role.key === "owner") return { ok: false, reason: "The Owner can only change through an ownership transfer." };
  if (role.key === "admin") {
    return actor.isOwner ? { ok: true } : { ok: false, reason: "Only the Owner adds, changes or removes Admins." };
  }
  const missing = role.permissions.filter((p) => p !== "*" && !actor.permissions.has(p));
  return missing.length ? { ok: false, reason: "You can only give a role whose permissions you have yourself." } : { ok: true };
}

/** Can `actor` change this member at all (role or status)? */
export function memberEditability(actor: Actor, member: { userId: string; role: RoleLike }): { ok: true } | { ok: false; reason: string } {
  if (member.userId === actor.userId) return { ok: false, reason: "You can't change your own access." };
  if (member.role.key === "owner") return { ok: false, reason: "The Owner can only change through an ownership transfer." };
  if (member.role.key === "admin" && !actor.isOwner) return { ok: false, reason: "Only the Owner adds, changes or removes Admins." };
  return { ok: true };
}

/** Adds every implied permission (transitively), keeping catalogue order. */
export function withImplied(catalogue: readonly { key: string; implies: readonly string[] }[], permissions: Iterable<string>): string[] {
  const byKey = new Map(catalogue.map((p) => [p.key, p]));
  const out = new Set<string>();
  const visit = (key: string) => {
    const entry = byKey.get(key);
    if (!entry || out.has(key)) return;
    out.add(key);
    for (const next of entry.implies) visit(next);
  };
  for (const p of permissions) visit(p);
  return catalogue.filter((p) => out.has(p.key)).map((p) => p.key);
}

/** "Hiring Manager" → "hiring_manager"; the stable key for a new custom role. */
export function roleKeyFromName(name: string): string {
  const key = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return /^[a-z]/.test(key) ? key : `role_${key}`.slice(0, 41);
}

// Inputs --------------------------------------------------------------------

const toArray = (v: unknown) => (v === undefined || v === null || v === "" ? [] : Array.isArray(v) ? v : [v]);

export const inviteInput = z.object({
  email: z.email("Enter a valid email address.").trim().toLowerCase().max(254),
  fullName: z.string().trim().min(1, "Enter their name.").max(120),
  roleId: z.uuid("Choose a role."),
});

export const changeRoleInput = z.object({ membershipId: z.uuid(), roleId: z.uuid() });

export const setStatusInput = z.object({ membershipId: z.uuid(), status: z.enum(["active", "disabled"]) });

export const roleInput = z.object({
  id: z.preprocess((v) => (v === "" ? undefined : v), z.uuid().optional()),
  name: z.string().trim().min(1, "Give the role a name.").max(60),
  description: z.string().trim().max(500).default(""),
  permissions: z.preprocess(toArray, z.array(z.string().max(80)).max(500)),
});

export const deleteRoleInput = z.object({ id: z.uuid() });

export const transferOwnershipInput = z.object({ membershipId: z.uuid() });
export * from "./starter-kit";
