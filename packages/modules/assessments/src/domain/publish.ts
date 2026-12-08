import { z } from "zod";
import { draftSchema, referencedImageIds, taskMarks, taskSchema, totalMarks, type Draft } from "./draft";

/**
 * Publishing: what must be true of a draft before candidates can take it,
 * and the frozen snapshot a version stores.
 */

export type PublishProblem = { taskId?: string; message: string };

const isWebUrl = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
};

/** Everything that blocks publishing, in reading order. Empty when the draft is ready. */
export function publishProblems(draft: Draft): PublishProblem[] {
  const problems: PublishProblem[] = [];
  if (draft.tasks.length === 0) problems.push({ message: "Add at least one task." });

  draft.tasks.forEach((task, i) => {
    const name = task.title.trim() || `Task ${i + 1}`;
    const add = (message: string) => problems.push({ taskId: task.id, message: `${name}: ${message}` });

    if (!task.title.trim()) add("give it a title.");
    if (task.type === "long") {
      if (task.rubric.length === 0) add("add at least one rubric point.");
      if (task.rubric.some((r) => !r.description.trim())) add("every rubric point needs a description.");
      if (!task.writtenEnabled && !task.uploads.enabled) add("turn on the written answer, file uploads, or both.");
    } else {
      if (task.questions.length === 0) add("add at least one question.");
      task.questions.forEach((q, n) => {
        const label = `question ${n + 1}`;
        if (!q.prompt.trim() && q.images.length === 0) add(`${label} needs a prompt.`);
        if (q.kind === "mcq") {
          if (q.options.length < 2) add(`${label} needs at least two options.`);
          if (q.options.some((o) => !o.label.trim() && !o.imageId)) add(`every option in ${label} needs text or a picture.`);
          if (!q.correctOptionId || !q.options.some((o) => o.id === q.correctOptionId)) add(`${label} needs a correct option.`);
        }
      });
    }
    if (task.uploads.enabled && task.uploads.kinds.length === 0) add("choose which file types candidates may upload.");
    if (task.links.some((l) => !l.label.trim() || !isWebUrl(l.url))) add("every link needs a label and a web address (https://…).");
  });

  const images = new Set(draft.images.map((i) => i.fileId));
  if ([...referencedImageIds(draft)].some((id) => !images.has(id))) {
    problems.push({ message: "A picture was removed but is still used. Remove it from the task or upload it again." });
  }
  return problems;
}

const snapshotTaskSchema = taskSchema.extend({ maxMarks: z.number() });

/** What a version stores: the draft as published, with the title and marks worked out. */
export const snapshotSchema = draftSchema.extend({
  schema: z.literal(1),
  title: z.string(),
  tasks: z.array(snapshotTaskSchema),
  totalMarks: z.number(),
});
export type Snapshot = z.output<typeof snapshotSchema>;
export type SnapshotTask = z.output<typeof snapshotTaskSchema>;

export function toSnapshot(title: string, draft: Draft): Snapshot {
  // Only images still in use travel with the version.
  const used = referencedImageIds(draft);
  return {
    schema: 1,
    title,
    description: draft.description,
    guidelinesMd: draft.guidelinesMd,
    durationMinutes: draft.durationMinutes,
    tasks: draft.tasks.map((t) => ({ ...t, maxMarks: taskMarks(t) })),
    images: draft.images.filter((i) => used.has(i.fileId)),
    totalMarks: totalMarks(draft),
  };
}

export function parseSnapshot(value: unknown): Snapshot {
  return snapshotSchema.parse(value);
}

/**
 * What a candidate's browser receives. No rubric, correct options or expected
 * answers; files travel as ids and are fetched through the portal.
 */
export function toCandidateView(snapshot: Snapshot) {
  return {
    title: snapshot.title,
    description: snapshot.description,
    guidelinesMd: snapshot.guidelinesMd,
    durationMinutes: snapshot.durationMinutes,
    totalMarks: snapshot.totalMarks,
    tasks: snapshot.tasks.map((t) => ({
      id: t.id,
      title: t.title,
      descriptionMd: t.descriptionMd,
      type: t.type,
      writtenEnabled: t.writtenEnabled,
      maxMarks: t.maxMarks,
      uploads: t.uploads,
      links: t.links,
      materials: t.materials.map(({ fileId, fileName, mime, sizeBytes }) => ({ fileId, fileName, mime, sizeBytes })),
      questions: t.questions.map((q) => ({
        id: q.id,
        kind: q.kind,
        prompt: q.prompt,
        marks: q.marks,
        images: q.images,
        options: q.options.map((o) => ({ id: o.id, label: o.label, imageId: o.imageId })),
      })),
    })),
  };
}
export type CandidateView = ReturnType<typeof toCandidateView>;
