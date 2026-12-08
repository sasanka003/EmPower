import type { z } from "zod";

/**
 * The contract every module signs. A manifest is plain data plus lazy imports,
 * so apps, the console, the worker and tooling can all read every manifest
 * without loading any module's server code.
 *
 * See docs/adding-a-module.md.
 */

/** Where a nav entry shows. `self` is the "My workspace" area of the staff app. */
export type Surface = "staff" | "self" | "portal" | "mobile";

/**
 * Icon names the shells know how to draw (packages/ui maps them to Lucide
 * icons on the client). Add a name here and in packages/ui/src/nav-icons.tsx.
 */
export const NAV_ICONS = [
  "home",
  "users",
  "shield",
  "settings",
  "bell",
  "scroll",
  "briefcase",
  "clipboard",
  "calendar",
  "mail",
  "file",
  "id-card",
  "plane",
  "wallet",
  "building",
] as const;
export type NavIcon = (typeof NAV_ICONS)[number];

export type PermissionDef = {
  /** `<moduleKey>.<thing>.<verb>`, e.g. `identity.team.manage`. Never renamed once shipped. */
  key: string;
  label: string;
  description: string;
  /** Permissions this one needs to make sense (manage implies view). Same module or a dependency. */
  implies?: readonly string[];
};

/** Access that comes from a relationship, not a role (e.g. "manager of"). Shown on the roles page. */
export type RelationshipDef = { key: string; label: string; description: string };

export type NavRequirement = {
  /** Any one of these permissions. Omit for "any member". */
  anyPermission?: readonly string[];
  /** A relationship fact the module resolves itself (e.g. `people.employee`). */
  relationship?: string;
};

export type NavItemDef = {
  surface: Surface;
  label: string;
  /** Path below the org root, e.g. `team` → `/{org}/team`. Empty string is the org home. */
  href: string;
  icon: NavIcon;
  /** Sidebar group label. */
  section: string;
  order?: number;
  requires?: NavRequirement;
};

export type JobContext = {
  /** Message id, for logs and idempotency keys. */
  id: number;
  /** 1 on the first delivery. */
  attempt: number;
  /** Epoch ms by which the handler should be done: the job's `timeoutMs` or the end of the worker run, whichever is sooner. */
  deadline: number;
};

/** A queue the module owns. The worker claims messages and calls `handler`. */
export type JobDef = {
  /** Postgres queue name: `<moduleKey>_<name>`, lowercase and underscores. */
  queue: string;
  handler: () => Promise<{ default: (payload: unknown, job: JobContext) => Promise<void> }>;
  /** Deliveries before the message is moved to the dead-letter archive. Default 5. */
  maxAttempts?: number;
  /** Messages claimed per worker tick. Default 10. */
  batchSize?: number;
  /**
   * The longest one job may take, for slow work such as AI calls. The worker
   * only claims a message when the job can finish before the run ends, and
   * passes the deadline in `JobContext`. Default 10 s.
   */
  timeoutMs?: number;
};

/** A reaction to another module's event. Handlers must be idempotent: delivery is at-least-once. */
export type EventSubscription = {
  event: string;
  handler: () => Promise<{ default: (event: DomainEvent, job: JobContext) => Promise<void> }>;
};

export type DomainEvent<P = unknown> = {
  /** `<moduleKey>.<past_tense_fact>`, e.g. `hiring.candidate_hired`. */
  type: string;
  orgId: string;
  payload: P;
  occurredAt: string;
};

export type ModuleSettings<S extends z.ZodType = z.ZodType> = {
  schema: S;
  defaults: z.output<S>;
};

export type ModuleManifest = {
  /** Also the Postgres schema name. Lowercase, letters only. */
  key: string;
  name: string;
  description: string;
  /** Kernel modules are on for every organization and can't be switched off. */
  tier: "kernel" | "optional";
  dependsOn: readonly { key: string; optional?: boolean }[];
  permissions: readonly PermissionDef[];
  relationships?: readonly RelationshipDef[];
  nav?: readonly NavItemDef[];
  settings?: ModuleSettings;
  /** Event types this module publishes (each starts with `<key>.`). */
  emits?: readonly string[];
  subscribes?: readonly EventSubscription[];
  jobs?: readonly JobDef[];
};

const MODULE_KEY = /^[a-z]{2,20}$/;
const PERMISSION_KEY = /^[a-z]+(\.[a-z_]+){2}$/;
const QUEUE_NAME = /^[a-z]+_[a-z_]{2,40}$/;
const EVENT_TYPE = /^[a-z]+\.[a-z_]{2,60}$/;

/**
 * Declares a module. Checks the manifest's own rules at load time, so a typo
 * fails the first test run instead of reaching production. Cross-module rules
 * (dependencies exist, no cycles) are checked by createRegistry.
 */
export function defineModule<const M extends ModuleManifest>(manifest: M): M {
  const problems: string[] = [];
  const { key } = manifest;
  if (!MODULE_KEY.test(key)) problems.push(`key "${key}" must be 2-20 lowercase letters`);

  const seen = new Set<string>();
  for (const p of manifest.permissions) {
    if (!PERMISSION_KEY.test(p.key)) problems.push(`permission "${p.key}" must look like ${key}.thing.verb`);
    if (!p.key.startsWith(`${key}.`)) problems.push(`permission "${p.key}" must start with "${key}."`);
    if (seen.has(p.key)) problems.push(`permission "${p.key}" is declared twice`);
    seen.add(p.key);
  }
  for (const r of manifest.relationships ?? []) {
    if (!r.key.startsWith(`${key}.`)) problems.push(`relationship "${r.key}" must start with "${key}."`);
  }
  for (const e of manifest.emits ?? []) {
    if (!EVENT_TYPE.test(e) || !e.startsWith(`${key}.`)) problems.push(`event "${e}" must look like ${key}.something_happened`);
  }
  for (const j of manifest.jobs ?? []) {
    if (!QUEUE_NAME.test(j.queue) || !j.queue.startsWith(`${key}_`)) problems.push(`queue "${j.queue}" must look like ${key}_name`);
  }
  for (const n of manifest.nav ?? []) {
    if (n.href.startsWith("/")) problems.push(`nav "${n.label}" href must be relative to the org root (no leading slash)`);
  }
  if (manifest.settings && !manifest.settings.schema.safeParse(manifest.settings.defaults).success) {
    problems.push("settings.defaults don't match settings.schema");
  }

  if (problems.length) throw new Error(`Module "${key}" manifest is invalid:\n  - ${problems.join("\n  - ")}`);
  return manifest;
}
