import { draftSchema, UPLOAD_KIND_IDS, type Draft } from "@emlynk/assessments/domain";
import { kitAssessmentSchema } from "@emlynk/assessments/domain";
import { kitRoleSchema, type KitRole } from "@emlynk/identity/domain";

/**
 * Old rows → starter kit sections. Pure, so it's tested without the old
 * database. Shapes follow emlynk-talent's tables and its published snapshot
 * (lib/assessments/snapshot.ts there).
 */

// --- Roles ------------------------------------------------------------------

/** Old permission → EMPOWER permissions. Old keys with no module yet (jobs, interviews…) map to nothing for now. */
export const PERMISSION_MAP: Record<string, readonly string[]> = {
  "candidates.manage": ["talent.candidates.view", "talent.candidates.manage"],
  "candidates.evaluate": ["talent.candidates.view"],
  "assessments.view": ["assessments.assessments.view"],
  "assessments.manage": ["assessments.assessments.view", "assessments.assessments.manage", "assessments.invites.manage"],
  "submissions.view": ["assessments.submissions.view"],
  "submissions.score": ["assessments.submissions.view", "assessments.submissions.review"],
  "submissions.manage": ["assessments.submissions.view", "assessments.submissions.review"],
  "team.manage": ["identity.team.manage"],
  "audit.view": ["identity.audit.view"],
  "settings.manage": ["platform.settings.manage"],
};

export type OldRole = { key: string | null; name: string; description: string; permissions: string[]; is_system: boolean };

export function toKitRoles(rows: readonly OldRole[]): KitRole[] {
  return rows
    .filter((r) => !r.is_system && r.key)
    .map((r) =>
      kitRoleSchema.parse({
        key: r.key,
        name: r.name,
        description: r.description.slice(0, 500),
        permissions: [...new Set(r.permissions.flatMap((p) => PERMISSION_MAP[p] ?? []))].sort(),
        legacyPermissions: [...r.permissions].sort(),
      }),
    );
}

// --- Assessments ----------------------------------------------------------------

type OldOption = { id: string; label?: string; image_id?: string | null };
type OldQuestion = {
  id: string;
  kind: "short" | "mcq";
  prompt: string;
  options: OldOption[];
  correct_option_id: string | null;
  expected_answer: string;
  marks: number | string;
  images?: { id: string; alt?: string }[];
};
type OldTask = {
  id: string;
  title: string;
  description_md: string;
  task_type?: "long" | "questions";
  written_enabled?: boolean;
  questions?: OldQuestion[];
  upload_enabled: boolean;
  upload_required: boolean;
  allowed_mime: string[];
  max_file_mb: number;
  max_files: number;
  links: { id: string; label: string; url: string }[];
  materials: { id: string; file_name: string; mime: string; size_bytes: number | string; storage_path: string }[];
  rubric: { id: string; description: string; marks: number | string; is_required: boolean }[];
};
export type OldSnapshot = {
  title: string;
  description: string;
  guidelines_md: string;
  duration_minutes: number;
  tasks: OldTask[];
  images?: { id: string; storage_path: string; mime: string }[];
};
export type OldImage = { id: string; file_name: string; size_bytes: number | string };

/** A file the kit needs from old storage. `id` is the old row id, which the draft already uses. */
export type NeededFile = { id: string; fileName: string; mime: string; storagePath: string };

/** Old kind ids (empty meant every kind) → the kinds EMPOWER knows. */
export function toUploadKinds(allowed: readonly string[]): string[] {
  const known = allowed.filter((k) => UPLOAD_KIND_IDS.includes(k));
  return known.length ? known : allowed.length ? ["pdf"] : [...UPLOAD_KIND_IDS];
}

const num = (v: number | string) => Number(v);

/** A published snapshot → an EMPOWER draft, plus the files it needs. File ids are kept, so references need no rewriting. */
export function toKitAssessment(slug: string, snapshot: OldSnapshot, images: ReadonlyMap<string, OldImage>) {
  const files: NeededFile[] = [];
  const draftImages = (snapshot.images ?? []).map((i) => {
    const meta = images.get(i.id);
    const fileName = meta?.file_name || i.storage_path.split("/").pop() || "image";
    files.push({ id: i.id, fileName, mime: i.mime, storagePath: i.storage_path });
    return { fileId: i.id, fileName, mime: i.mime };
  });
  const draft: Draft = draftSchema.parse({
    description: snapshot.description,
    guidelinesMd: snapshot.guidelines_md,
    durationMinutes: snapshot.duration_minutes,
    images: draftImages,
    tasks: snapshot.tasks.map((t) => ({
      id: t.id,
      title: t.title,
      descriptionMd: t.description_md,
      type: t.task_type ?? "long",
      writtenEnabled: t.written_enabled ?? true,
      questions: (t.questions ?? []).map((q) => ({
        id: q.id,
        kind: q.kind,
        prompt: q.prompt,
        options: q.options.map((o) => ({ id: o.id, label: o.label ?? "", imageId: o.image_id ?? null })),
        correctOptionId: q.correct_option_id,
        expectedAnswer: q.expected_answer,
        marks: num(q.marks),
        images: (q.images ?? []).map((i) => ({ id: i.id, alt: i.alt ?? "" })),
      })),
      rubric: t.rubric.map((r) => ({ id: r.id, description: r.description, marks: num(r.marks), required: r.is_required })),
      uploads: { enabled: t.upload_enabled, required: t.upload_required, kinds: toUploadKinds(t.allowed_mime), maxFileMb: t.max_file_mb, maxFiles: t.max_files },
      links: t.links.map((l) => ({ id: l.id, label: l.label, url: l.url })),
      materials: t.materials.map((m) => {
        files.push({ id: m.id, fileName: m.file_name, mime: m.mime, storagePath: m.storage_path });
        return { fileId: m.id, fileName: m.file_name, mime: m.mime, sizeBytes: num(m.size_bytes) };
      }),
    })),
  });
  const assessment = kitAssessmentSchema.parse({ slug: slug.slice(0, 80).replace(/-+$/, ""), title: snapshot.title.slice(0, 200), draft });
  return { assessment, files };
}

export type OldWorkflow = { id: string; name: string; description: string | null; archived: boolean };
export type OldStep = { id: string; template_id: string; position: number; name: string; kind: string; email_template_id: string | null; assessment_id: string | null; guide_md?: string | null };
export type OldCriterion = { step_id: string; position: number; description: string; marks: number | string };

/**
 * Workflow templates for hiring's kit section: steps in order, the email
 * template by its old id (notify keeps it as kit_ref) and the assessment by
 * slug. Archived templates are left out.
 */
export function toKitWorkflows(
  workflows: readonly OldWorkflow[],
  steps: readonly OldStep[],
  criteria: readonly OldCriterion[],
  assessmentSlugs: ReadonlyMap<string, string>,
) {
  return workflows
    .filter((w) => !w.archived)
    .map((w) => ({
      id: w.id,
      name: w.name,
      description: w.description ?? "",
      steps: steps
        .filter((s) => s.template_id === w.id)
        .sort((a, b) => a.position - b.position)
        .map((s) => ({
          name: s.name,
          kind: s.kind,
          emailTemplateRef: s.email_template_id,
          assessmentSlug: s.assessment_id ? (assessmentSlugs.get(s.assessment_id) ?? null) : null,
          guideMd: s.guide_md ?? "",
          criteria: criteria
            .filter((c) => c.step_id === s.id)
            .sort((a, b) => a.position - b.position)
            .map((c) => ({ description: c.description, marks: Number(c.marks) })),
        })),
    }))
    .filter((w) => w.steps.length > 0);
}
