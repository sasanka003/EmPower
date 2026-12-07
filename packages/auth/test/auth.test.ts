import { describe, expect, it } from "vitest";
import { AppError } from "@emlynk/core";
import { can, canAny, requireModule, requireOwner, requirePermission, toAuthContext, type AuthData } from "../src";
import { toAppError, unwrap } from "../src/db-errors";

const data: AuthData = {
  user: { id: "u1", email: "a@b.c" },
  org: { id: "o1", slug: "acme", name: "Acme", plan: "standard", country: "LK", timeZone: "Asia/Colombo", locale: "en-GB", brand: {} },
  membership: { id: "m1", roleId: "r1", roleKey: "custom", roleName: "Recruiter", fullName: "A", email: "a@b.c" },
  permissions: ["identity.team.manage"],
  modules: ["identity", "platform", "notify"],
};
const ctx = toAuthContext(data, {} as never);

describe("permission checks", () => {
  it("checks held permissions", () => {
    expect(can(ctx, "identity.team.manage")).toBe(true);
    expect(can(ctx, "identity.roles.manage")).toBe(false);
    expect(canAny(ctx, ["identity.roles.manage", "identity.team.manage"])).toBe(true);
  });

  it("guards throw typed errors", () => {
    expect(() => requirePermission(ctx, "identity.audit.view")).toThrow(AppError);
    expect(() => requirePermission(ctx, ["identity.audit.view", "identity.team.manage"])).not.toThrow();
    expect(() => requireModule(ctx, "notify")).not.toThrow();
    expect(() => requireOwner(ctx)).toThrow(/Only the Owner/);
  });
});

describe("database errors", () => {
  it("passes our guard messages through and hides engine messages", () => {
    expect(toAppError({ code: "42501", message: "You can't change your own access." }).message).toBe("You can't change your own access.");
    const rls = toAppError({ code: "42501", message: 'new row violates row-level security policy for table "roles"' });
    expect(rls.code).toBe("forbidden");
    expect(rls.message).not.toMatch(/row-level/);
    expect(toAppError({ code: "PGRST116", message: "x" }).code).toBe("not_found");
    expect(toAppError({ code: "XX000", message: "boom" }).code).toBe("internal");
  });

  it("unwrap returns data or throws", () => {
    expect(unwrap({ data: 1, error: null })).toBe(1);
    expect(() => unwrap({ data: null, error: { code: "23505", message: 'duplicate key value violates unique constraint "x"' } })).toThrow("That already exists.");
  });
});
