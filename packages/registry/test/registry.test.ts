import { describe, expect, it } from "vitest";
import { MODULE_KEYS, PERMISSION_KEYS } from "@emlynk/auth";
import { registry } from "../src";

describe("the installed registry", () => {
  it("loads without rule violations", () => {
    expect(registry.modules.length).toBeGreaterThan(0);
  });

  it("matches the generated auth keys (run `pnpm catalogue:sync` if this fails)", () => {
    expect(registry.modules.map((m) => m.key)).toEqual([...MODULE_KEYS]);
    expect(registry.catalogue.map((p) => p.key)).toEqual([...PERMISSION_KEYS]);
  });

  it("only uses permissions that exist in nav requirements", () => {
    const known = new Set(registry.catalogue.map((p) => p.key));
    for (const m of registry.modules) {
      for (const n of m.nav ?? []) {
        for (const p of n.requires?.anyPermission ?? []) expect(known, `${m.key} nav "${n.label}"`).toContain(p);
      }
    }
  });
});
