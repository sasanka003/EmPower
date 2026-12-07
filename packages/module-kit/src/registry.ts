import type { EventSubscription, JobDef, ModuleManifest, NavItemDef, PermissionDef, Surface } from "./manifest";

export type CatalogueEntry = PermissionDef & { module: string; position: number };

/** What nav filtering needs to know about the viewer. */
export type Viewer = {
  permissions: ReadonlySet<string>;
  modules: ReadonlySet<string>;
  relationships?: ReadonlySet<string>;
};

export type NavEntry = NavItemDef & { module: string };
export type NavSection = { label: string; items: NavEntry[] };

export type Registry = ReturnType<typeof createRegistry>;

/**
 * Builds the platform's view of all modules and checks the rules that span
 * modules: dependencies exist and don't form a cycle, permission keys are
 * unique, `implies` points at real permissions, and subscriptions name events
 * some module emits.
 */
export function createRegistry<const M extends readonly ModuleManifest[]>(modules: M) {
  const byKey = new Map<string, ModuleManifest>();
  const problems: string[] = [];

  for (const m of modules) {
    if (byKey.has(m.key)) problems.push(`module "${m.key}" is registered twice`);
    byKey.set(m.key, m);
  }

  for (const m of modules) {
    for (const dep of m.dependsOn) {
      const target = byKey.get(dep.key);
      if (!target) problems.push(`"${m.key}" depends on unknown module "${dep.key}"`);
      else if (m.tier === "kernel" && target.tier !== "kernel") problems.push(`kernel module "${m.key}" can't depend on optional "${dep.key}"`);
    }
  }

  const order = topologicalOrder(modules, problems);

  const catalogue: CatalogueEntry[] = [];
  const permissionModule = new Map<string, string>();
  for (const m of order) {
    for (const p of m.permissions) {
      if (permissionModule.has(p.key)) problems.push(`permission "${p.key}" is declared by two modules`);
      permissionModule.set(p.key, m.key);
      catalogue.push({ ...p, module: m.key, position: catalogue.length });
    }
  }
  for (const p of catalogue) {
    for (const implied of p.implies ?? []) {
      const owner = permissionModule.get(implied);
      if (!owner) problems.push(`"${p.key}" implies unknown permission "${implied}"`);
      else if (owner !== p.module && !isDependency(byKey, p.module, owner)) {
        problems.push(`"${p.key}" implies "${implied}" from "${owner}", which "${p.module}" doesn't depend on`);
      }
    }
  }

  const emitted = new Set(modules.flatMap((m) => m.emits ?? []));
  const subscribers = new Map<string, { module: string; subscription: EventSubscription }[]>();
  for (const m of modules) {
    for (const s of m.subscribes ?? []) {
      if (!emitted.has(s.event)) problems.push(`"${m.key}" subscribes to "${s.event}", which no module emits`);
      const list = subscribers.get(s.event) ?? [];
      list.push({ module: m.key, subscription: s });
      subscribers.set(s.event, list);
    }
  }

  const jobs = new Map<string, JobDef & { module: string }>();
  for (const m of modules) {
    for (const j of m.jobs ?? []) {
      if (jobs.has(j.queue)) problems.push(`queue "${j.queue}" is declared twice`);
      jobs.set(j.queue, { ...j, module: m.key });
    }
  }

  if (problems.length) throw new Error(`Module registry is invalid:\n  - ${problems.join("\n  - ")}`);

  const catalogueByKey = new Map(catalogue.map((p) => [p.key, p]));

  return {
    modules: order,
    get: (key: string) => byKey.get(key),
    catalogue,
    kernelKeys: order.filter((m) => m.tier === "kernel").map((m) => m.key),
    jobs: [...jobs.values()],
    subscribersOf: (event: string) => subscribers.get(event) ?? [],

    /** Adds every implied permission (transitively). Unknown keys are dropped. */
    withImplied(permissions: Iterable<string>): string[] {
      const out = new Set<string>();
      const visit = (key: string) => {
        const entry = catalogueByKey.get(key);
        if (!entry || out.has(key)) return;
        out.add(key);
        for (const next of entry.implies ?? []) visit(next);
      };
      for (const p of permissions) visit(p);
      return catalogue.filter((p) => out.has(p.key)).map((p) => p.key);
    },

    /**
     * Modules that must be on before `key` can be switched on, and those that
     * must be off before it can be switched off. Optional dependencies don't block.
     */
    requiredFor(key: string): string[] {
      return (byKey.get(key)?.dependsOn ?? []).filter((d) => !d.optional).map((d) => d.key);
    },
    dependentsOf(key: string): string[] {
      return order.filter((m) => m.dependsOn.some((d) => d.key === key && !d.optional)).map((m) => m.key);
    },

    /** The sidebar for one surface, filtered to what this viewer may open. */
    navFor(surface: Surface, viewer: Viewer): NavSection[] {
      const entries: NavEntry[] = order
        .filter((m) => viewer.modules.has(m.key))
        .flatMap((m) => (m.nav ?? []).map((n) => ({ ...n, module: m.key })))
        .filter((n) => n.surface === surface && allowed(n, viewer))
        .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
      const sections = new Map<string, NavEntry[]>();
      for (const e of entries) sections.set(e.section, [...(sections.get(e.section) ?? []), e]);
      return [...sections].map(([label, items]) => ({ label, items }));
    },
  };
}

function allowed(item: NavItemDef, viewer: Viewer): boolean {
  const req = item.requires;
  if (!req) return true;
  if (req.anyPermission && !req.anyPermission.some((p) => viewer.permissions.has(p))) return false;
  if (req.relationship && !viewer.relationships?.has(req.relationship)) return false;
  return true;
}

function isDependency(byKey: Map<string, ModuleManifest>, from: string, to: string, seen = new Set<string>()): boolean {
  if (seen.has(from)) return false;
  seen.add(from);
  return (byKey.get(from)?.dependsOn ?? []).some((d) => d.key === to || isDependency(byKey, d.key, to, seen));
}

/** Dependencies first. Reports cycles instead of looping. */
function topologicalOrder(modules: readonly ModuleManifest[], problems: string[]): ModuleManifest[] {
  const byKey = new Map(modules.map((m) => [m.key, m]));
  const state = new Map<string, "visiting" | "done">();
  const out: ModuleManifest[] = [];
  const visit = (m: ModuleManifest, path: string[]) => {
    const s = state.get(m.key);
    if (s === "done") return;
    if (s === "visiting") {
      problems.push(`dependency cycle: ${[...path, m.key].join(" → ")}`);
      return;
    }
    state.set(m.key, "visiting");
    for (const d of m.dependsOn) {
      const dep = byKey.get(d.key);
      if (dep) visit(dep, [...path, m.key]);
    }
    state.set(m.key, "done");
    out.push(m);
  };
  for (const m of modules) visit(m, []);
  return out;
}
