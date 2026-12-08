import { z } from "zod";

/** Identity's section of a starter kit: preset roles. */
export const kitRoleSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/),
  name: z.string().trim().min(1).max(60),
  description: z.string().max(500).default(""),
  /** EMPOWER permission keys. Keys of modules that don't exist yet are dropped on import. */
  permissions: z.array(z.string()).max(200).default([]),
  /** The source system's own keys, kept so later phases can map what this one couldn't. */
  legacyPermissions: z.array(z.string()).max(200).default([]),
});
export const identityKitSchema = z.object({ roles: z.array(kitRoleSchema).max(100).default([]) });
export type KitRole = z.output<typeof kitRoleSchema>;

/** Roles every organization gets on creation. A kit never changes them. */
export const SYSTEM_ROLE_KEYS = ["owner", "admin"] as const;

/**
 * Which kit roles to add: not a system role, not already there (by key), and
 * only permissions the catalogue knows. A role left with no permissions is
 * skipped, since it would grant nothing.
 */
export function rolesToImport(kitRoles: readonly KitRole[], existingKeys: ReadonlySet<string>, catalogue: ReadonlySet<string>) {
  const add: KitRole[] = [];
  const problems: string[] = [];
  let skipped = 0;
  for (const role of kitRoles) {
    if ((SYSTEM_ROLE_KEYS as readonly string[]).includes(role.key) || existingKeys.has(role.key)) {
      skipped++;
      continue;
    }
    const permissions = [...new Set(role.permissions.filter((p) => catalogue.has(p)))].sort();
    if (!permissions.length) {
      skipped++;
      problems.push(`${role.name}: none of its permissions exist yet, so it wasn't added.`);
      continue;
    }
    add.push({ ...role, permissions });
  }
  return { add, skipped, problems };
}
