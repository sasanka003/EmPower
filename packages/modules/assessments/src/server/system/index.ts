import "server-only";
import { AppError } from "@emlynk/core";
import { confirmUpload, copyFile, createUpload, getFiles, removeFiles, signedUrl, signedUrls, storeKitFile, type StoredFile } from "@emlynk/files/system";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import { UPLOAD_POLICIES, type UploadPurpose } from "../../domain";

/**
 * Assessments' files (service role, through the files module). Callers have
 * authorized the request: services check assessments.assessments.manage, and
 * the assessment belongs to the caller's organization.
 */

const MODULE = "assessments";
const scope = (assessmentId: string, purpose: UploadPurpose) => [assessmentId, `${purpose}s`];

export async function prepareUpload(input: {
  orgId: string;
  assessmentId: string;
  purpose: UploadPurpose;
  fileName: string;
  sizeBytes: number;
  createdBy: string;
}): Promise<{ fileId: string; url: string }> {
  const upload = await createUpload({
    orgId: input.orgId,
    module: MODULE,
    scope: scope(input.assessmentId, input.purpose),
    fileName: input.fileName,
    sizeBytes: input.sizeBytes,
    createdBy: input.createdBy,
    policy: UPLOAD_POLICIES[input.purpose],
  });
  return { fileId: upload.fileId, url: upload.url };
}

/** Copies a starter kit's files into the organization for a new assessment. Returns kit file id → new file id. */
export async function copyKitFiles(input: {
  orgId: string;
  kitId: string;
  files: readonly { id: string; fileName: string; mime: string }[];
  toAssessmentId: string;
  imageIds: ReadonlySet<string>;
}): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const file of input.files) {
    const purpose: UploadPurpose = input.imageIds.has(file.id) ? "image" : "material";
    const copy = await storeKitFile({ kitId: input.kitId, file, orgId: input.orgId, module: MODULE, scope: scope(input.toAssessmentId, purpose) });
    map.set(file.id, copy.id);
  }
  return map;
}

export type UploadedFile = { fileId: string; fileName: string; mime: string; sizeBytes: number };

/** Checks the uploaded bytes; the file must have been prepared for this assessment and purpose. */
export async function finishUpload(input: { orgId: string; assessmentId: string; purpose: UploadPurpose; fileId: string }): Promise<UploadedFile> {
  const file = await confirmUpload({ orgId: input.orgId, module: MODULE, fileId: input.fileId, policy: UPLOAD_POLICIES[input.purpose] });
  if (!file.path.includes(`/${MODULE}/${scope(input.assessmentId, input.purpose).join("/")}/`)) throw AppError.notFound("Upload not found.");
  return toUploaded(file);
}

/**
 * True when every id is a ready file uploaded for this assessment. A draft
 * names files by id, so without this a draft could point at another module's
 * private file and hand it to candidates.
 */
export async function ownsFiles(orgId: string, assessmentId: string, fileIds: readonly string[]): Promise<boolean> {
  const wanted = new Set(fileIds);
  if (!wanted.size) return true;
  const files = await getFiles(orgId, [...wanted]);
  const prefix = `/${MODULE}/${assessmentId}/`;
  return files.length === wanted.size && files.every((f) => f.module === MODULE && f.path.includes(prefix));
}

/** Deletes an unpublished assessment's files. */
export async function removeAssessmentFiles(orgId: string, fileIds: readonly string[]): Promise<void> {
  await removeFiles(orgId, fileIds);
}

/** Copies an assessment's files for its duplicate. Returns old id → new file. */
export async function copyFiles(input: { orgId: string; fromIds: readonly string[]; toAssessmentId: string; purposeOf: (id: string) => UploadPurpose }) {
  const copies = new Map<string, UploadedFile>();
  for (const id of new Set(input.fromIds)) {
    const copy = await copyFile({ orgId: input.orgId, fileId: id, module: MODULE, scope: scope(input.toAssessmentId, input.purposeOf(id)) });
    copies.set(id, toUploaded(copy));
  }
  return copies;
}

/** Hour-long links to show the draft's images in the editor. */
export async function imageUrls(orgId: string, fileIds: readonly string[]): Promise<Record<string, string>> {
  return signedUrls(orgId, fileIds, { expiresIn: 60 * 60 });
}

/** A one-minute link that downloads a material (never shown inline). */
export async function downloadUrl(orgId: string, fileId: string): Promise<string> {
  return signedUrl(orgId, fileId, { download: true });
}

/** Names and sizes of files, by id (for listing a submission's uploads). */
export async function fileNames(orgId: string, fileIds: readonly string[]): Promise<Record<string, { fileName: string; sizeBytes: number }>> {
  const files = await getFiles(orgId, fileIds);
  return Object.fromEntries(files.map((f) => [f.id, { fileName: f.fileName, sizeBytes: f.sizeBytes }]));
}

export { versionSnapshot } from "./attempts";

const toUploaded = (f: StoredFile): UploadedFile => ({ fileId: f.id, fileName: f.fileName, mime: f.mime, sizeBytes: f.sizeBytes });

/** Assessments by slug (for starter-kit imports that refer to them), as slug → id. */
export async function assessmentIdsBySlug(orgId: string, slugs: readonly string[]): Promise<Map<string, string>> {
  if (!slugs.length) return new Map();
  const rows = unwrap(await createServiceClient().schema("assessments").from("assessments").select("id, slug").eq("organization_id", orgId).in("slug", [...new Set(slugs)]));
  return new Map(rows.map((r) => [r.slug, r.id]));
}
