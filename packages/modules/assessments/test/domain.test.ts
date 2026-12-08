import { describe, expect, it } from "vitest";
import {
  emptyDraft,
  markdownImageIds,
  newLink,
  newOption,
  newQuestion,
  newRubricPoint,
  newTask,
  parseDraft,
  publishProblems,
  settingsInput,
  slugify,
  taskMarks,
  toCandidateView,
  toSnapshot,
  totalMarks,
  type Draft,
} from "../src/domain";

const IMG = "11111111-1111-4111-8111-111111111111";

/** A draft that can be published: one long task, one question task with an MCQ. */
function readyDraft(): Draft {
  const long = { ...newTask("long"), title: "Build a page", rubric: [{ ...newRubricPoint(), description: "Works", marks: 6 }] };
  const a = { ...newOption(), label: "A" };
  const b = { ...newOption(), label: "B" };
  const mcq = { ...newQuestion("mcq"), prompt: "Pick one", options: [a, b], correctOptionId: a.id, marks: 2 };
  const short = { ...newQuestion("short"), prompt: "Why?", expectedAnswer: "Because", marks: 1.5 };
  const questions = { ...newTask("questions"), title: "Quiz", questions: [mcq, short] };
  return { ...emptyDraft(), tasks: [long, questions] };
}

describe("draft", () => {
  it("fills in what an empty or older draft lacks", () => {
    const draft = parseDraft({});
    expect(draft).toMatchObject({ durationMinutes: 60, tasks: [], images: [], guidelinesMd: "" });
    expect(parseDraft({ tasks: [{ id: IMG }] }).tasks[0]).toMatchObject({ type: "long", writtenEnabled: true, uploads: { enabled: false, kinds: ["pdf"] } });
  });

  it("refuses what can't be stored", () => {
    expect(() => parseDraft({ durationMinutes: 0 })).toThrow();
    expect(() => parseDraft({ tasks: [{ id: "not-a-uuid" }] })).toThrow();
    expect(() => parseDraft({ tasks: [{ id: IMG, uploads: { kinds: ["exe"] } }] })).toThrow();
  });

  it("works out marks from the rubric or the questions", () => {
    const draft = readyDraft();
    expect(taskMarks(draft.tasks[0]!)).toBe(6);
    expect(taskMarks(draft.tasks[1]!)).toBe(3.5);
    expect(totalMarks(draft)).toBe(9.5);
  });

  it("finds images written into markdown", () => {
    expect(markdownImageIds(`See ![chart](image:${IMG}) and ![x](https://example.com/a.png)`)).toEqual([IMG]);
  });
});

describe("publishProblems", () => {
  it("passes a complete draft", () => {
    expect(publishProblems(readyDraft())).toEqual([]);
  });

  it("needs a task", () => {
    expect(publishProblems(emptyDraft()).map((p) => p.message)).toEqual(["Add at least one task."]);
  });

  it("names the task and what's missing", () => {
    const draft = readyDraft();
    draft.tasks[0]!.rubric = [];
    draft.tasks[1]!.questions[0]!.correctOptionId = null;
    draft.tasks[1]!.links = [{ ...newLink(), label: "Spec", url: "javascript:alert(1)" }];
    expect(publishProblems(draft).map((p) => p.message)).toEqual([
      "Build a page: add at least one rubric point.",
      "Quiz: question 1 needs a correct option.",
      "Quiz: every link needs a label and a web address (https://…).",
    ]);
  });

  it("notices a picture that was removed but is still used", () => {
    const draft = readyDraft();
    draft.tasks[0]!.descriptionMd = `![diagram](image:${IMG})`;
    expect(publishProblems(draft).at(-1)?.message).toMatch(/picture was removed/);
    draft.images = [{ fileId: IMG, fileName: "d.png", mime: "image/png" }];
    expect(publishProblems(draft)).toEqual([]);
  });

  it("wants a way to answer a long task", () => {
    const draft = readyDraft();
    draft.tasks[0]!.writtenEnabled = false;
    expect(publishProblems(draft)[0]?.message).toMatch(/written answer, file uploads, or both/);
  });
});

describe("snapshot", () => {
  it("freezes title and marks, and keeps only images in use", () => {
    const draft = readyDraft();
    draft.images = [{ fileId: IMG, fileName: "unused.png", mime: "image/png" }];
    const snapshot = toSnapshot("Frontend", draft);
    expect(snapshot).toMatchObject({ schema: 1, title: "Frontend", totalMarks: 9.5, images: [] });
    expect(snapshot.tasks.map((t) => t.maxMarks)).toEqual([6, 3.5]);
  });

  it("hides answers and rubrics from candidates", () => {
    const view = JSON.stringify(toCandidateView(toSnapshot("Frontend", readyDraft())));
    expect(view).not.toMatch(/rubric|correctOptionId|expectedAnswer|Because|Works/);
    expect(view).toContain("Pick one");
  });
});

describe("inputs", () => {
  it("makes readable slugs", () => {
    expect(slugify("  Frontend Engineer – Take-home! ")).toBe("frontend-engineer-take-home");
    expect(slugify("Développeur")).toBe("developpeur");
    expect(slugify("!!!")).toBe("assessment");
  });

  it("checks the window and reads the AI switch", () => {
    const base = { assessmentId: IMG, title: "T", slug: "t" };
    expect(settingsInput.parse({ ...base, aiEnabled: "on", opensAt: "" })).toMatchObject({ aiEnabled: true, opensAt: null });
    expect(settingsInput.parse(base).aiEnabled).toBe(false);
    const bad = settingsInput.safeParse({ ...base, opensAt: "2027-01-02T00:00:00.000Z", closesAt: "2027-01-01T00:00:00.000Z" });
    expect(bad.error?.issues[0]?.path).toEqual(["closesAt"]);
  });
});
