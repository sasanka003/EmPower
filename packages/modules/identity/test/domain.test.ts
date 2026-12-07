import { describe, expect, it } from "vitest";
import { memberEditability, roleAssignability, roleInput, roleKeyFromName, withImplied } from "../src/domain";

const recruiter = { isOwner: false, userId: "u1", permissions: new Set(["identity.team.manage", "hiring.jobs.view"]) };
const owner = { isOwner: true, userId: "u0", permissions: new Set(["identity.team.manage"]) };

describe("roleAssignability (mirrors private.guard_membership_change)", () => {
  it("never hands out Owner", () => {
    expect(roleAssignability(owner, { key: "owner", permissions: ["*"] }).ok).toBe(false);
  });
  it("lets only the Owner make Admins", () => {
    expect(roleAssignability(recruiter, { key: "admin", permissions: ["*"] })).toEqual({ ok: false, reason: "Only the Owner adds, changes or removes Admins." });
    expect(roleAssignability(owner, { key: "admin", permissions: ["*"] }).ok).toBe(true);
  });
  it("refuses roles with permissions the actor lacks", () => {
    expect(roleAssignability(recruiter, { key: "viewer", permissions: ["hiring.jobs.view"] }).ok).toBe(true);
    expect(roleAssignability(recruiter, { key: "payroll", permissions: ["payroll.runs.manage"] }).ok).toBe(false);
  });
});

describe("memberEditability", () => {
  it("blocks self-edits and the Owner", () => {
    expect(memberEditability(recruiter, { userId: "u1", role: { key: "viewer", permissions: [] } }).ok).toBe(false);
    expect(memberEditability(recruiter, { userId: "u9", role: { key: "owner", permissions: ["*"] } }).ok).toBe(false);
    expect(memberEditability(recruiter, { userId: "u9", role: { key: "viewer", permissions: [] } }).ok).toBe(true);
  });
});

describe("withImplied", () => {
  const catalogue = [
    { key: "hiring.jobs.view", implies: [] },
    { key: "hiring.jobs.manage", implies: ["hiring.jobs.view"] },
    { key: "payroll.runs.manage", implies: ["payroll.runs.view"] },
    { key: "payroll.runs.view", implies: ["hiring.jobs.view"] },
  ];
  it("closes over implications in catalogue order and drops unknown keys", () => {
    expect(withImplied(catalogue, ["payroll.runs.manage", "bogus"])).toEqual(["hiring.jobs.view", "payroll.runs.manage", "payroll.runs.view"]);
  });
});

describe("inputs", () => {
  it("makes stable role keys", () => {
    expect(roleKeyFromName("Hiring Manager")).toBe("hiring_manager");
    expect(roleKeyFromName("2nd-line Support!")).toBe("role_2nd_line_support");
  });
  it("reads one or many permissions from FormData-shaped input", () => {
    expect(roleInput.parse({ name: "R", permissions: "a.b.c" }).permissions).toEqual(["a.b.c"]);
    expect(roleInput.parse({ name: "R", id: "", permissions: ["a.b.c", "d.e.f"] })).toMatchObject({ id: undefined, permissions: ["a.b.c", "d.e.f"] });
    expect(roleInput.parse({ name: "R" }).permissions).toEqual([]);
  });
});
