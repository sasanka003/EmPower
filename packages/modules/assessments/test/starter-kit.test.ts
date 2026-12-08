import { describe, expect, it } from "vitest";
import { draftSchema, missingKitFiles, parseKitAssessments, remapDraftFiles } from "../src/domain";

const OLD = "66666666-6666-4666-8666-666666666666";
const NEW = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MATERIAL = "77777777-7777-4777-8777-777777777777";
const task = "11111111-1111-4111-8111-111111111111";
const q = "33333333-3333-4333-8333-333333333333";
const o = "44444444-4444-4444-8444-444444444444";

const draft = draftSchema.parse({
  guidelinesMd: `See image:${OLD.toUpperCase()}`,
  images: [{ fileId: OLD, fileName: "a.png", mime: "image/png" }],
  tasks: [
    {
      id: task,
      descriptionMd: `![x](image:${OLD})`,
      materials: [{ fileId: MATERIAL, fileName: "m.pdf", mime: "application/pdf", sizeBytes: 1 }],
      questions: [{ id: q, images: [{ id: OLD }], options: [{ id: o, imageId: OLD }] }],
    },
  ],
});

describe("remapDraftFiles", () => {
  it("swaps every reference, in markdown too, and leaves unknown ids alone", () => {
    const out = remapDraftFiles(draft, new Map([[OLD, NEW]]));
    expect(out.guidelinesMd).toBe(`See image:${NEW}`);
    expect(out.tasks[0]!.descriptionMd).toBe(`![x](image:${NEW})`);
    expect(out.images[0]!.fileId).toBe(NEW);
    expect(out.tasks[0]!.questions[0]!.images[0]!.id).toBe(NEW);
    expect(out.tasks[0]!.questions[0]!.options[0]!.imageId).toBe(NEW);
    expect(out.tasks[0]!.materials[0]!.fileId).toBe(MATERIAL);
  });
});

describe("parseKitAssessments", () => {
  it("keeps the valid ones and names the rest", () => {
    const { valid, problems } = parseKitAssessments({
      assessments: [{ slug: "take-home", title: "Take-home", draft }, { slug: "Bad Slug", title: "Broken" }],
    });
    expect(valid.map((a) => a.slug)).toEqual(["take-home"]);
    expect(problems).toEqual([expect.stringMatching(/^Broken: /)]);
  });

  it("finds kit files a draft needs but the kit lacks", () => {
    expect(missingKitFiles(draft, new Set([OLD]))).toEqual([MATERIAL]);
  });
});
