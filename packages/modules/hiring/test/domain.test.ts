import { describe, expect, it } from "vitest";
import { averagePercent, canSetStatus, chunk, hiringKitSchema, maxMarks, moveInput, stepsSchema, totalEvaluation, workflowInput } from "../src/domain";

const c1 = { id: "11111111-1111-4111-8111-111111111111", description: "Explains clearly", marks: 10 };
const c2 = { id: "22222222-2222-4222-8222-222222222222", description: "Tests edge cases", marks: 5 };

describe("steps", () => {
  it("needs an assessment for an assessment step, and drops it from other kinds", () => {
    const bad = stepsSchema.safeParse([{ name: "Test", kind: "assessment" }]);
    expect(bad.success).toBe(false);
    const ok = stepsSchema.parse([{ name: "Screen", kind: "screening", assessmentId: "33333333-3333-4333-8333-333333333333" }]);
    expect(ok[0]!.assessmentId).toBeNull();
  });

  it("refuses two steps with the same name", () => {
    const r = stepsSchema.safeParse([{ name: "Screen" }, { name: "screen" }]);
    expect(r.success).toBe(false);
  });

  it("reads steps sent as JSON in a form field", () => {
    const r = workflowInput.parse({ name: "Engineering", steps: JSON.stringify([{ name: "Screen", criteria: [c1] }]) });
    expect(r.steps[0]!.criteria[0]!.marks).toBe(10);
    expect(maxMarks([c1, c2])).toBe(15);
  });
});

describe("evaluations", () => {
  it("adds up marks and ignores criteria the step no longer has", () => {
    const r = totalEvaluation([c1, c2], [
      { criterionId: c1.id, marks: 8, note: "" },
      { criterionId: "44444444-4444-4444-8444-444444444444", marks: 3, note: "" },
    ]);
    expect(r).toEqual({ scores: [{ criterionId: c1.id, marks: 8, note: "" }], total: 8, maxTotal: 15 });
  });

  it("refuses marks above a criterion's maximum", () => {
    expect(totalEvaluation([c2], [{ criterionId: c2.id, marks: 6, note: "" }])).toHaveProperty("error");
  });

  it("averages evaluators' percentages", () => {
    expect(averagePercent([])).toBeNull();
    expect(averagePercent([{ total: 8, maxTotal: 10 }, { total: 3, maxTotal: 5 }, { total: 0, maxTotal: 0 }])).toBe(70);
  });
});

describe("applications", () => {
  it("lets hired and withdrawn only go back to active", () => {
    expect(canSetStatus("hired", "rejected")).toBe(false);
    expect(canSetStatus("hired", "active")).toBe(true);
    expect(canSetStatus("active", "active")).toBe(false);
    expect(canSetStatus("on_hold", "rejected")).toBe(true);
  });

  it("reads selected ids from a comma list and chunks long ones", () => {
    const ids = [c1.id, c2.id];
    const m = moveInput.parse({ jobId: c1.id, stepId: c2.id, applicationIds: ids.join(","), sendEmail: "on" });
    expect(m.applicationIds).toEqual(ids);
    expect(m.sendEmail).toBe(true);
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});

describe("starter kit", () => {
  it("falls back to screening for a kind it doesn't know", () => {
    const kit = hiringKitSchema.parse({ workflows: [{ id: "w1", name: "W", steps: [{ name: "S", kind: "phone" }] }] });
    expect(kit.workflows[0]!.steps[0]!.kind).toBe("screening");
  });
});
