import { describe, expect, it } from "vitest";
import { kitRoleSchema, rolesToImport } from "../src/domain";

const role = (key: string, permissions: string[]) => kitRoleSchema.parse({ key, name: key, permissions });

describe("rolesToImport", () => {
  const catalogue = new Set(["talent.candidates.view", "assessments.submissions.review"]);

  it("adds new roles with only the permissions that exist", () => {
    const plan = rolesToImport([role("reviewer", ["assessments.submissions.review", "hiring.jobs.view"])], new Set(), catalogue);
    expect(plan.add).toEqual([expect.objectContaining({ key: "reviewer", permissions: ["assessments.submissions.review"] })]);
    expect(plan.skipped).toBe(0);
  });

  it("skips system roles and roles the organization already has", () => {
    const plan = rolesToImport([role("owner", []), role("admin", []), role("recruiter", ["talent.candidates.view"])], new Set(["recruiter"]), catalogue);
    expect(plan.add).toHaveLength(0);
    expect(plan.skipped).toBe(3);
  });

  it("explains a role left with nothing to grant", () => {
    const plan = rolesToImport([role("payroll_officer", ["payroll.manage"])], new Set(), catalogue);
    expect(plan.add).toHaveLength(0);
    expect(plan.problems[0]).toMatch(/payroll_officer: none of its permissions exist yet/);
  });
});
