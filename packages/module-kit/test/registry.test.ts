import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createRegistry, defineModule, type ModuleManifest } from "../src";

const kernel = defineModule({
  key: "identity",
  name: "Identity",
  description: "",
  tier: "kernel",
  dependsOn: [],
  permissions: [
    { key: "identity.team.view", label: "See team", description: "" },
    { key: "identity.team.manage", label: "Manage team", description: "", implies: ["identity.team.view"] },
  ],
  nav: [{ surface: "staff", label: "Team", href: "team", icon: "users", section: "Admin", order: 2, requires: { anyPermission: ["identity.team.view"] } }],
});

const people = defineModule({
  key: "people",
  name: "People",
  description: "",
  tier: "optional",
  dependsOn: [{ key: "identity" }],
  permissions: [{ key: "people.employees.manage", label: "Manage employees", description: "", implies: ["identity.team.view"] }],
  emits: ["people.employee_created"],
  nav: [
    { surface: "staff", label: "Employees", href: "employees", icon: "id-card", section: "People", order: 1 },
    { surface: "self", label: "My profile", href: "me", icon: "id-card", section: "Me", requires: { relationship: "people.employee" } },
  ],
});

const leave = defineModule({
  key: "leave",
  name: "Leave",
  description: "",
  tier: "optional",
  dependsOn: [{ key: "people" }],
  permissions: [{ key: "leave.requests.view", label: "See leave", description: "" }],
  subscribes: [{ event: "people.employee_created", handler: async () => ({ default: async () => {} }) }],
  settings: { schema: z.object({ weekStartsOn: z.number().int() }), defaults: { weekStartsOn: 1 } },
});

describe("defineModule", () => {
  it("rejects permissions outside the module's namespace", () => {
    expect(() =>
      defineModule({ key: "leave", name: "", description: "", tier: "optional", dependsOn: [], permissions: [{ key: "hiring.jobs.view", label: "", description: "" }] }),
    ).toThrow(/must start with "leave."/);
  });

  it("rejects settings defaults that don't match the schema", () => {
    expect(() =>
      defineModule({
        key: "leave",
        name: "",
        description: "",
        tier: "optional",
        dependsOn: [],
        permissions: [],
        settings: { schema: z.object({ n: z.number() }), defaults: { n: "x" } as never },
      }),
    ).toThrow(/settings.defaults/);
  });

  it("rejects absolute nav hrefs and badly named queues", () => {
    const define = () =>
      defineModule({
        key: "leave",
        name: "",
        description: "",
        tier: "optional",
        dependsOn: [],
        permissions: [],
        nav: [{ surface: "staff", label: "x", href: "/leave", icon: "plane", section: "x" }],
        jobs: [{ queue: "mail", handler: async () => ({ default: async () => {} }) }],
      });
    expect(define).toThrow(/relative to the org root/);
    expect(define).toThrow(/queue "mail"/);
  });
});

describe("createRegistry", () => {
  const registry = createRegistry([leave, people, kernel]);

  it("orders modules dependencies-first", () => {
    expect(registry.modules.map((m) => m.key)).toEqual(["identity", "people", "leave"]);
    expect(registry.kernelKeys).toEqual(["identity"]);
  });

  it("expands implied permissions across dependencies, in catalogue order", () => {
    expect(registry.withImplied(["people.employees.manage", "nope"])).toEqual(["identity.team.view", "people.employees.manage"]);
    expect(registry.withImplied(["identity.team.manage"])).toEqual(["identity.team.view", "identity.team.manage"]);
  });

  it("composes nav for a viewer: only enabled modules, only allowed items", () => {
    const viewer = { permissions: new Set<string>(), modules: new Set(["identity", "people"]) };
    expect(registry.navFor("staff", viewer)).toEqual([{ label: "People", items: [expect.objectContaining({ href: "employees", module: "people" })] }]);
    const admin = { permissions: new Set(["identity.team.view"]), modules: new Set(["identity"]), relationships: new Set(["people.employee"]) };
    expect(registry.navFor("staff", admin).map((s) => s.label)).toEqual(["Admin"]);
    expect(registry.navFor("self", { ...admin, modules: new Set(["identity", "people"]) })[0]?.items[0]?.href).toBe("me");
  });

  it("knows what blocks switching a module on or off", () => {
    expect(registry.requiredFor("leave")).toEqual(["people"]);
    expect(registry.dependentsOf("people")).toEqual(["leave"]);
  });

  it("finds subscribers for an event", () => {
    expect(registry.subscribersOf("people.employee_created").map((s) => s.module)).toEqual(["leave"]);
  });

  it("reports unknown dependencies, cycles and cross-module implies", () => {
    const a: ModuleManifest = { key: "aa", name: "", description: "", tier: "optional", dependsOn: [{ key: "bb" }], permissions: [] };
    const b: ModuleManifest = { key: "bb", name: "", description: "", tier: "optional", dependsOn: [{ key: "aa" }], permissions: [] };
    expect(() => createRegistry([a, b])).toThrow(/dependency cycle/);
    expect(() => createRegistry([a])).toThrow(/unknown module "bb"/);

    const sneaky = defineModule({
      key: "sneaky",
      name: "",
      description: "",
      tier: "optional",
      dependsOn: [],
      permissions: [{ key: "sneaky.x.view", label: "", description: "", implies: ["identity.team.view"] }],
    });
    expect(() => createRegistry([kernel, sneaky])).toThrow(/doesn't depend on/);
  });

  it("rejects subscriptions to events nobody emits", () => {
    const orphan = defineModule({
      key: "orphan",
      name: "",
      description: "",
      tier: "optional",
      dependsOn: [],
      permissions: [],
      subscribes: [{ event: "ghost.happened", handler: async () => ({ default: async () => {} }) }],
    });
    expect(() => createRegistry([orphan])).toThrow(/no module emits/);
  });
});
