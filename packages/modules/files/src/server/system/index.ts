import "server-only";
import { randomUUID } from "node:crypto";
import { AppError } from "@emlynk/core";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import { enqueue } from "@emlynk/jobs";
import { canonicalMime, kindForFile, kitFilePath, matchesSignature, objectPath, uploadProblem } from "../../domain";

/**
 * Files system code (service role). Other modules' system code calls these
 * AFTER authorizing the request: nothing here checks who is asking, only that
 * a file belongs to the organization and module named.
 *
 * Uploads are two steps, so the browser sends bytes straight to storage:
 *   1. createUpload   → a pending row and a one-time signed upload URL
 *   2. confirmUpload  → checks the real size and magic bytes, marks it ready
 * Pending uploads nobody confirms are removed after a day (files_cleanup).
 */

export const BUCKET = "org-files";
const PENDING_TTL_SECONDS = 24 * 60 * 60;

export type StoredFile = {
  id: string;
  orgId: string;
  module: string;
  path: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
  ready: boolean;
  createdAt: string;
};

export type UploadPolicy = { allowedKinds: readonly string[]; maxBytes: number };

const COLUMNS = "id, organization_id, module_key, path, file_name, mime, size_bytes, status, created_at";

type Row = {
  id: string;
  organization_id: string;
  module_key: string;
  path: string;
  file_name: string;
  mime: string;
  size_bytes: number;
  status: string;
  created_at: string;
};

const toFile = (r: Row): StoredFile => ({
  id: r.id,
  orgId: r.organization_id,
  module: r.module_key,
  path: r.path,
  fileName: r.file_name,
  mime: r.mime,
  sizeBytes: Number(r.size_bytes),
  ready: r.status === "ready",
  createdAt: r.created_at,
});

const objects = () => createServiceClient().schema("files").from("objects");
const bucket = () => createServiceClient().storage.from(BUCKET);

/** Step 1: a pending file and a signed URL the browser uploads to (supabase-js `uploadToSignedUrl`). */
export async function createUpload(input: {
  orgId: string;
  module: string;
  scope: readonly string[];
  fileName: string;
  sizeBytes: number;
  createdBy?: string | null;
  policy: UploadPolicy;
}): Promise<{ fileId: string; path: string; token: string; url: string }> {
  const problem = uploadProblem(input, input.policy);
  if (problem) throw AppError.invalid(problem);

  const path = objectPath({ orgId: input.orgId, module: input.module, scope: input.scope, uniqueId: randomUUID(), fileName: input.fileName });
  const { data: signed, error } = await bucket().createSignedUploadUrl(path);
  if (error || !signed) throw AppError.internal("Couldn't prepare the upload.", error);

  const row = unwrap(
    await objects()
      .insert({
        organization_id: input.orgId,
        module_key: input.module,
        path,
        file_name: input.fileName.slice(0, 255),
        mime: canonicalMime(input.fileName),
        size_bytes: input.sizeBytes,
        created_by: input.createdBy ?? null,
      })
      .select("id")
      .single(),
  );
  await enqueue(createServiceClient(), "files_cleanup", { fileId: row.id }, PENDING_TTL_SECONDS);
  // `url` is the whole signed upload URL: the browser PUTs the file to it.
  return { fileId: row.id, path: signed.path, token: signed.token, url: signed.signedUrl };
}

/**
 * Step 2: the object exists, its real size is within the policy and its first
 * bytes match its extension. A rejected upload is deleted, so only checked
 * files ever count. Calling it again on a ready file just returns the file.
 */
export async function confirmUpload(input: { orgId: string; module: string; fileId: string; policy: UploadPolicy }): Promise<StoredFile> {
  const file = await getFile(input.orgId, input.fileId, { module: input.module, includePending: true });
  if (!file) throw AppError.notFound("Upload not found.");
  if (file.ready) return file;

  const reject = async (message: string): Promise<never> => {
    await removeFiles(input.orgId, [file.id]);
    throw AppError.invalid(message);
  };

  const { data: info, error } = await bucket().info(file.path);
  if (error || !info) return reject("The upload didn't complete. Please try again.");
  const size = Number(info.size ?? 0);
  const problem = uploadProblem({ fileName: file.fileName, sizeBytes: size }, input.policy);
  if (problem) return reject(problem);

  const kind = kindForFile(file.fileName);
  if (!kind) return reject("That file type isn't accepted.");
  if (size > 0) {
    const head = await readHead(file.path);
    if (!head.length) return reject("We couldn't read that file. Please try again.");
    if (!matchesSignature(kind, head)) return reject("The file's contents don't match its extension. Please upload the original file.");
  }

  const row = unwrap(
    await objects()
      .update({ status: "ready", size_bytes: size, verified_at: new Date().toISOString() })
      .eq("id", file.id)
      .eq("organization_id", input.orgId)
      .select(COLUMNS)
      .single(),
  );
  return toFile(row);
}

/** Uploads bytes from the server (imports, generated PDFs). The file is ready at once. */
export async function storeFile(input: {
  orgId: string;
  module: string;
  scope: readonly string[];
  fileName: string;
  bytes: Uint8Array;
  mime?: string;
  createdBy?: string | null;
}): Promise<StoredFile> {
  const path = objectPath({ orgId: input.orgId, module: input.module, scope: input.scope, uniqueId: randomUUID(), fileName: input.fileName });
  const mime = input.mime ?? canonicalMime(input.fileName);
  const { error } = await bucket().upload(path, input.bytes, { contentType: mime, upsert: false });
  if (error) throw AppError.internal("Couldn't store the file.", error);
  const row = unwrap(
    await objects()
      .insert({
        organization_id: input.orgId,
        module_key: input.module,
        path,
        file_name: input.fileName.slice(0, 255),
        mime,
        size_bytes: input.bytes.byteLength,
        status: "ready",
        verified_at: new Date().toISOString(),
        created_by: input.createdBy ?? null,
      })
      .select(COLUMNS)
      .single(),
  );
  return toFile(row);
}

/** Copies one of a starter kit's files into an organization (see kitFilePath). */
export async function storeKitFile(input: {
  kitId: string;
  file: { id: string; fileName: string; mime: string };
  orgId: string;
  module: string;
  scope: readonly string[];
}): Promise<StoredFile> {
  const { data, error } = await bucket().download(kitFilePath(input.kitId, input.file.id));
  if (error || !data) throw AppError.internal(`The starter kit file "${input.file.fileName}" is missing from storage.`, error);
  return storeFile({ orgId: input.orgId, module: input.module, scope: input.scope, fileName: input.file.fileName, mime: input.file.mime, bytes: new Uint8Array(await data.arrayBuffer()) });
}

/** Copies a ready file to a new scope (duplicating an assessment, applying a starter kit). */
export async function copyFile(input: { orgId: string; fileId: string; toOrgId?: string; module: string; scope: readonly string[] }): Promise<StoredFile> {
  const source = await getFile(input.orgId, input.fileId);
  if (!source) throw AppError.notFound("File not found.");
  const target = input.toOrgId ?? input.orgId;
  const path = objectPath({ orgId: target, module: input.module, scope: input.scope, uniqueId: randomUUID(), fileName: source.fileName });
  const { error } = await bucket().copy(source.path, path);
  if (error) throw AppError.internal("Couldn't copy the file.", error);
  const row = unwrap(
    await objects()
      .insert({
        organization_id: target,
        module_key: input.module,
        path,
        file_name: source.fileName,
        mime: source.mime,
        size_bytes: source.sizeBytes,
        status: "ready",
        verified_at: new Date().toISOString(),
      })
      .select(COLUMNS)
      .single(),
  );
  return toFile(row);
}

/** One file of the organization; pending uploads only when asked for. */
export async function getFile(
  orgId: string,
  fileId: string,
  options: { module?: string; includePending?: boolean } = {},
): Promise<StoredFile | null> {
  let query = objects().select(COLUMNS).eq("id", fileId).eq("organization_id", orgId);
  if (options.module) query = query.eq("module_key", options.module);
  if (!options.includePending) query = query.eq("status", "ready");
  const row = unwrap(await query.maybeSingle());
  return row ? toFile(row) : null;
}

/** Ready files of the organization, in the order asked for (missing ids are skipped). */
export async function getFiles(orgId: string, fileIds: readonly string[]): Promise<StoredFile[]> {
  if (!fileIds.length) return [];
  const rows = unwrap(await objects().select(COLUMNS).eq("organization_id", orgId).eq("status", "ready").in("id", [...new Set(fileIds)]));
  const byId = new Map(rows.map((r) => [r.id, toFile(r)]));
  return fileIds.flatMap((id) => byId.get(id) ?? []);
}

/**
 * A short-lived download link. `download` makes the browser save the file
 * (under that name) instead of showing it: use it for anything a person
 * uploaded, so a crafted file can't run in our origin.
 */
export async function signedUrl(orgId: string, fileId: string, options: { expiresIn?: number; download?: string | boolean } = {}): Promise<string> {
  const file = await getFile(orgId, fileId);
  if (!file) throw AppError.notFound("File not found.");
  const download = options.download === true ? file.fileName : options.download || undefined;
  const { data, error } = await bucket().createSignedUrl(file.path, options.expiresIn ?? 60, download ? { download } : undefined);
  if (error || !data) throw AppError.internal("Couldn't create a download link.", error);
  return data.signedUrl;
}

/**
 * Links for many files in one storage call, keyed by file id (missing or
 * pending files are left out). For showing images an organization's staff
 * uploaded themselves; use signedUrl with `download` for anyone else's files.
 */
export async function signedUrls(orgId: string, fileIds: readonly string[], options: { expiresIn?: number } = {}): Promise<Record<string, string>> {
  const files = await getFiles(orgId, fileIds);
  if (!files.length) return {};
  const { data, error } = await bucket().createSignedUrls(
    files.map((f) => f.path),
    options.expiresIn ?? 60 * 60,
  );
  if (error || !data) throw AppError.internal("Couldn't create links to the files.", error);
  const byPath = new Map(data.flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl] as const] : [])));
  return Object.fromEntries(files.flatMap((f) => (byPath.has(f.path) ? [[f.id, byPath.get(f.path)!]] : [])));
}

/** The whole file, for server-side work (AI grading, exports). */
export async function readFile(orgId: string, fileId: string): Promise<{ file: StoredFile; bytes: Uint8Array }> {
  const file = await getFile(orgId, fileId);
  if (!file) throw AppError.notFound("File not found.");
  const { data, error } = await bucket().download(file.path);
  if (error || !data) throw AppError.internal("Couldn't read the file.", error);
  return { file, bytes: new Uint8Array(await data.arrayBuffer()) };
}

/** Deletes files (storage object first, then the row). Unknown ids are ignored. */
export async function removeFiles(orgId: string, fileIds: readonly string[]): Promise<void> {
  if (!fileIds.length) return;
  const rows = unwrap(await objects().select("id, path").eq("organization_id", orgId).in("id", [...new Set(fileIds)]));
  if (!rows.length) return;
  const { error } = await bucket().remove(rows.map((r) => r.path));
  if (error) throw AppError.internal("Couldn't delete the file.", error);
  unwrap(
    await objects()
      .delete()
      .eq("organization_id", orgId)
      .in(
        "id",
        rows.map((r) => r.id),
      ),
  );
}

async function readHead(path: string): Promise<Uint8Array> {
  const { data } = await bucket().createSignedUrl(path, 60);
  if (!data) return new Uint8Array();
  const response = await fetch(data.signedUrl, { headers: { Range: "bytes=0-4095" } });
  if (!response.ok) return new Uint8Array();
  return new Uint8Array(await response.arrayBuffer()).subarray(0, 4096);
}
