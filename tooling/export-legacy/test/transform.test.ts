import { describe, expect, it } from "vitest";
import { UPLOAD_KIND_IDS, referencedImageIds } from "@emlynk/assessments/domain";
import { toKitAssessment, toKitRoles, toUploadKinds, type OldSnapshot } from "../src/transform";

const ids = {
  task: "11111111-1111-4111-8111-111111111111",
  quiz: "22222222-2222-4222-8222-222222222222",
  question: "33333333-3333-4333-8333-333333333333",
  a: "44444444-4444-4444-8444-444444444444",
  b: "55555555-5555-4555-8555-555555555555",
  image: "66666666-6666-4666-8666-666666666666",
  material: "77777777-7777-4777-8777-777777777777",
  point: "88888888-8888-4888-8888-888888888888",
  link: "99999999-9999-4999-8999-999999999999",
};

const snapshot: OldSnapshot = {
  title: "Frontend take-home",
  description: "Build a form.",
  guidelines_md: `Work alone. ![diagram](image:${ids.image})`,
  duration_minutes: 90,
  images: [{ id: ids.image, storage_path: `images/${ids.image}.png`, mime: "image/png" }],
  tasks: [
    {
      id: ids.task,
      title: "Build it",
      description_md: "Any framework.",
      upload_enabled: true,
      upload_required: false,
      allowed_mime: [],
      max_file_mb: 10,
      max_files: 2,
      links: [{ id: ids.link, label: "Figma", url: "https://example.com" }],
      materials: [{ id: ids.material, file_name: "starter.zip", mime: "application/zip", size_bytes: "2048", storage_path: "materials/starter.zip" }],
      rubric: [{ id: ids.point, description: "Validates email", marks: "5.00", is_required: true }],
    },
    {
      id: ids.quiz,
      title: "Quiz",
      description_md: "",
      task_type: "questions",
      written_enabled: false,
      questions: [
        {
          id: ids.question,
          kind: "mcq",
          prompt: "Which tag makes a link?",
          options: [{ id: ids.a, label: "<a>" }, { id: ids.b, label: "", image_id: ids.image }],
          correct_option_id: ids.a,
          expected_answer: "",
          marks: "2",
        },
      ],
      upload_enabled: false,
      upload_required: false,
      allowed_mime: ["pdf"],
      max_file_mb: 10,
      max_files: 1,
      links: [],
      materials: [],
      rubric: [],
    },
  ],
};

describe("toKitAssessment", () => {
  const { assessment, files } = toKitAssessment("frontend-take-home", snapshot, new Map([[ids.image, { id: ids.image, file_name: "diagram.png", size_bytes: 10 }]]));

  it("keeps the old ids, so file references need no rewriting", () => {
    expect(files.map((f) => f.id).sort()).toEqual([ids.image, ids.material].sort());
    expect(referencedImageIds(assessment.draft)).toEqual(new Set([ids.image]));
    expect(assessment.draft.images).toEqual([{ fileId: ids.image, fileName: "diagram.png", mime: "image/png" }]);
  });

  it("converts tasks, questions, rubric and numbers stored as text", () => {
    const [task, quiz] = assessment.draft.tasks;
    expect(task!.rubric[0]).toEqual({ id: ids.point, description: "Validates email", marks: 5, required: true });
    expect(task!.materials[0]).toMatchObject({ fileId: ids.material, sizeBytes: 2048 });
    expect(task!.uploads).toMatchObject({ enabled: true, maxFiles: 2, kinds: UPLOAD_KIND_IDS });
    expect(quiz!.type).toBe("questions");
    expect(quiz!.questions[0]).toMatchObject({ kind: "mcq", correctOptionId: ids.a, marks: 2 });
    expect(quiz!.questions[0]!.options[1]!.imageId).toBe(ids.image);
    expect(assessment).toMatchObject({ slug: "frontend-take-home", title: "Frontend take-home" });
  });

  it("names an image without a row after its storage path", () => {
    expect(toKitAssessment("x", snapshot, new Map()).assessment.draft.images[0]!.fileName).toBe(`${ids.image}.png`);
  });
});

describe("toUploadKinds", () => {
  it("treats empty as every kind and drops unknown ones", () => {
    expect(toUploadKinds([])).toEqual(UPLOAD_KIND_IDS);
    expect(toUploadKinds(["pdf", "psd"])).toEqual(["pdf"]);
    expect(toUploadKinds(["psd"])).toEqual(["pdf"]);
  });
});

describe("toKitRoles", () => {
  it("maps permissions it knows, keeps the old ones, and leaves system roles out", () => {
    const roles = toKitRoles([
      { key: "owner", name: "Owner", description: "", permissions: [], is_system: true },
      { key: "reviewer", name: "Reviewer", description: "Scores.", permissions: ["jobs.view", "submissions.score", "assessments.view"], is_system: false },
    ]);
    expect(roles).toHaveLength(1);
    expect(roles[0]).toMatchObject({
      key: "reviewer",
      permissions: ["assessments.assessments.view", "assessments.submissions.review", "assessments.submissions.view"],
      legacyPermissions: ["assessments.view", "jobs.view", "submissions.score"],
    });
  });
});
