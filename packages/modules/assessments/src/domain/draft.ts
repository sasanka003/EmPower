import { z } from "zod";
import { FILE_KINDS } from "@emlynk/files/domain";

/**
 * The draft: everything about an assessment that is versioned, as one
 * document. Lenient about what is still missing (an empty title while you
 * type), strict about shape and limits, so any saved draft is safe to load.
 * What must be filled in before publishing is checked by publishProblems().
 */

export const LIMITS = {
  tasks: 50,
  questions: 100,
  options: 10,
  rubric: 30,
  links: 20,
  materials: 20,
  images: 200,
  questionImages: 4,
  markdown: 20_000,
  text: 4_000,
} as const;

/** Marks are stored with two decimals (numeric(6,2)), from 0.01 to 1000. */
const marks = z
  .number()
  .positive("Marks must be more than 0.")
  .max(1000, "Marks can't be more than 1000.")
  .transform((v) => Math.round(v * 100) / 100);

const id = z.uuid();
const text = (max: number) => z.string().max(max).default("");

export const UPLOAD_KIND_IDS = FILE_KINDS.map((k) => k.id);
const uploadKind = z.string().refine((k) => UPLOAD_KIND_IDS.includes(k), "Unknown file type.");

export const optionSchema = z.object({
  id,
  label: text(500),
  imageId: id.nullable().default(null),
});

export const questionImageSchema = z.object({ id, alt: text(300) });

export const questionSchema = z.object({
  id,
  kind: z.enum(["short", "mcq"]).default("short"),
  prompt: text(LIMITS.text),
  options: z.array(optionSchema).max(LIMITS.options).default([]),
  correctOptionId: id.nullable().default(null),
  /** For short answers: what a good answer says (graders and AI see it, candidates don't). */
  expectedAnswer: text(LIMITS.text),
  marks: marks.default(1),
  images: z.array(questionImageSchema).max(LIMITS.questionImages).default([]),
});

export const rubricPointSchema = z.object({
  id,
  description: text(1000),
  marks: marks.default(1),
  /** A must-have: highlighted for reviewers and the AI grader. It doesn't change the arithmetic. */
  required: z.boolean().default(false),
});

export const linkSchema = z.object({
  id,
  label: text(200),
  url: z.string().max(2000).default(""),
});

/** A file candidates download, uploaded through the files module. */
export const materialSchema = z.object({
  fileId: id,
  fileName: z.string().min(1).max(255),
  mime: z.string().max(255),
  sizeBytes: z.number().int().nonnegative(),
});

/** An image uploaded for this assessment, used by questions, options or `image:<id>` in markdown. */
export const imageSchema = z.object({
  fileId: id,
  fileName: z.string().min(1).max(255),
  mime: z.string().max(255),
});

export const uploadSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  required: z.boolean().default(false),
  kinds: z.array(uploadKind).max(UPLOAD_KIND_IDS.length).default(["pdf"]),
  maxFileMb: z.number().int().min(1).max(50).default(10),
  maxFiles: z.number().int().min(1).max(10).default(1),
});

export const taskSchema = z.object({
  id,
  title: text(200),
  descriptionMd: text(LIMITS.markdown),
  /** long: a written answer and/or files, marked against the rubric. questions: short answers and multiple choice. */
  type: z.enum(["long", "questions"]).default("long"),
  /** Long tasks: whether there's a text box (off for upload-only tasks). */
  writtenEnabled: z.boolean().default(true),
  questions: z.array(questionSchema).max(LIMITS.questions).default([]),
  rubric: z.array(rubricPointSchema).max(LIMITS.rubric).default([]),
  uploads: uploadSettingsSchema.default(() => uploadSettingsSchema.parse({})),
  links: z.array(linkSchema).max(LIMITS.links).default([]),
  materials: z.array(materialSchema).max(LIMITS.materials).default([]),
});

export const draftSchema = z.object({
  description: text(2000),
  guidelinesMd: text(LIMITS.markdown),
  durationMinutes: z.number().int().min(1).max(1440).default(60),
  tasks: z.array(taskSchema).max(LIMITS.tasks).default([]),
  images: z.array(imageSchema).max(LIMITS.images).default([]),
});

export type Draft = z.output<typeof draftSchema>;
export type DraftTask = z.output<typeof taskSchema>;
export type DraftQuestion = z.output<typeof questionSchema>;
export type DraftOption = z.output<typeof optionSchema>;
export type RubricPoint = z.output<typeof rubricPointSchema>;
export type TaskLink = z.output<typeof linkSchema>;
export type Material = z.output<typeof materialSchema>;
export type DraftImage = z.output<typeof imageSchema>;
export type UploadSettings = z.output<typeof uploadSettingsSchema>;

/** Reads a stored draft, filling in what older drafts lack. */
export function parseDraft(value: unknown): Draft {
  return draftSchema.parse(value ?? {});
}

export const emptyDraft = (): Draft => draftSchema.parse({});

export function newTask(type: DraftTask["type"] = "long"): DraftTask {
  return taskSchema.parse({ id: crypto.randomUUID(), type });
}

export function newQuestion(kind: DraftQuestion["kind"] = "short"): DraftQuestion {
  const options = kind === "mcq" ? [newOption(), newOption()] : [];
  return questionSchema.parse({ id: crypto.randomUUID(), kind, options });
}

export const newOption = (): DraftOption => optionSchema.parse({ id: crypto.randomUUID() });
export const newRubricPoint = (): RubricPoint => rubricPointSchema.parse({ id: crypto.randomUUID() });
export const newLink = (): TaskLink => linkSchema.parse({ id: crypto.randomUUID() });

/** A task is worth its rubric (long) or its questions (questions). */
export function taskMarks(task: Pick<DraftTask, "type" | "rubric" | "questions">): number {
  const parts = task.type === "questions" ? task.questions : task.rubric;
  return Math.round(parts.reduce((sum, p) => sum + p.marks, 0) * 100) / 100;
}

export function totalMarks(draft: Pick<Draft, "tasks">): number {
  return Math.round(draft.tasks.reduce((sum, t) => sum + taskMarks(t), 0) * 100) / 100;
}

const IMAGE_REF = /image:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;

/** Image ids written into markdown as `![alt](image:<id>)`. */
export function markdownImageIds(markdown: string): string[] {
  return [...markdown.matchAll(IMAGE_REF)].map((m) => m[1]!.toLowerCase());
}

/** Every image the draft points at, from questions, options and markdown. */
export function referencedImageIds(draft: Draft): Set<string> {
  const ids = new Set<string>(markdownImageIds(draft.guidelinesMd));
  for (const task of draft.tasks) {
    for (const i of markdownImageIds(task.descriptionMd)) ids.add(i);
    for (const q of task.questions) {
      for (const i of q.images) ids.add(i.id);
      for (const o of q.options) if (o.imageId) ids.add(o.imageId);
    }
  }
  return ids;
}

/** Files the draft keeps (materials and images), e.g. to copy them with a duplicate. */
export function draftFileIds(draft: Draft): string[] {
  return [...draft.images.map((i) => i.fileId), ...draft.tasks.flatMap((t) => t.materials.map((m) => m.fileId))];
}

/** Swaps file ids (`map`: old → new), including `image:<id>` references in markdown. Ids not in the map stay. */
export function remapDraftFiles(draft: Draft, map: ReadonlyMap<string, string>): Draft {
  const swap = (id: string) => map.get(id) ?? map.get(id.toLowerCase()) ?? id;
  const markdown = (md: string) => md.replace(/image:([0-9a-f-]{36})/gi, (_, id: string) => `image:${swap(id.toLowerCase())}`);
  return {
    ...draft,
    guidelinesMd: markdown(draft.guidelinesMd),
    images: draft.images.map((i) => ({ ...i, fileId: swap(i.fileId) })),
    tasks: draft.tasks.map((t) => ({
      ...t,
      descriptionMd: markdown(t.descriptionMd),
      materials: t.materials.map((m) => ({ ...m, fileId: swap(m.fileId) })),
      questions: t.questions.map((q) => ({
        ...q,
        images: q.images.map((i) => ({ ...i, id: swap(i.id) })),
        options: q.options.map((o) => ({ ...o, imageId: o.imageId ? swap(o.imageId) : null })),
      })),
    })),
  };
}
