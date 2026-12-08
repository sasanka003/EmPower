/**
 * Upload rules, shared by every module that accepts files. Pure: no I/O, so
 * the browser, the server and the mobile app all agree.
 *
 * File kinds are decided by extension (browsers report unreliable MIME types
 * for .md, code and Office files) and confirmed by magic bytes after upload.
 * HTML and SVG are deliberately not accepted: they can carry scripts.
 */
export type FileKind = {
  id: string;
  label: string;
  extensions: readonly string[];
  /** Canonical MIME stored with the file and used for Content-Type. */
  mime: Readonly<Record<string, string>>;
  signature: "pdf" | "zip" | "ole" | "png" | "jpeg" | "gif" | "webp" | "text";
};

export const FILE_KINDS: readonly FileKind[] = [
  { id: "pdf", label: "PDF", extensions: [".pdf"], mime: { ".pdf": "application/pdf" }, signature: "pdf" },
  {
    id: "word",
    label: "Word",
    extensions: [".docx"],
    mime: { ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
    signature: "zip",
  },
  {
    id: "excel",
    label: "Excel",
    extensions: [".xlsx"],
    mime: { ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
    signature: "zip",
  },
  {
    id: "powerpoint",
    label: "PowerPoint",
    extensions: [".pptx"],
    mime: { ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
    signature: "zip",
  },
  {
    id: "legacy-office",
    label: "Legacy Office (.doc, .xls, .ppt)",
    extensions: [".doc", ".xls", ".ppt"],
    mime: { ".doc": "application/msword", ".xls": "application/vnd.ms-excel", ".ppt": "application/vnd.ms-powerpoint" },
    signature: "ole",
  },
  { id: "zip", label: "ZIP archive", extensions: [".zip"], mime: { ".zip": "application/zip" }, signature: "zip" },
  { id: "png", label: "PNG image", extensions: [".png"], mime: { ".png": "image/png" }, signature: "png" },
  { id: "jpeg", label: "JPEG image", extensions: [".jpg", ".jpeg"], mime: { ".jpg": "image/jpeg", ".jpeg": "image/jpeg" }, signature: "jpeg" },
  { id: "gif", label: "GIF image", extensions: [".gif"], mime: { ".gif": "image/gif" }, signature: "gif" },
  { id: "webp", label: "WebP image", extensions: [".webp"], mime: { ".webp": "image/webp" }, signature: "webp" },
  {
    id: "text",
    label: "Text, Markdown, CSV and code",
    extensions: [
      ".txt", ".md", ".csv", ".json", ".yaml", ".yml", ".js", ".ts", ".tsx", ".jsx", ".py", ".java", ".sql",
      ".css", ".go", ".rb", ".php", ".cs", ".cpp", ".c", ".h", ".kt", ".swift", ".sh",
    ],
    mime: { ".csv": "text/csv", ".md": "text/markdown", ".json": "application/json" },
    signature: "text",
  },
];

/** Kind ids for pictures shown inline (question images, logos). */
export const IMAGE_KINDS: readonly string[] = ["png", "jpeg", "gif", "webp"];

/** The largest file any module may accept (the bucket's own limit). */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot === -1 ? "" : fileName.slice(dot).toLowerCase();
}

export function kindForFile(fileName: string): FileKind | undefined {
  const ext = extensionOf(fileName);
  return FILE_KINDS.find((k) => k.extensions.includes(ext));
}

export function canonicalMime(fileName: string): string {
  const ext = extensionOf(fileName);
  const kind = kindForFile(fileName);
  return kind?.mime[ext] ?? (kind?.signature === "text" ? "text/plain" : "application/octet-stream");
}

/** `allowed` holds kind ids (e.g. ["pdf", "word"]). Empty means every supported kind. */
export function isKindAllowed(kindId: string, allowed: readonly string[]): boolean {
  return allowed.length === 0 || allowed.includes(kindId);
}

/** The `accept` attribute for a file input. */
export function acceptAttribute(allowed: readonly string[]): string {
  return FILE_KINDS.filter((k) => isKindAllowed(k.id, allowed))
    .flatMap((k) => k.extensions)
    .join(",");
}

export function describeAllowed(allowed: readonly string[]): string {
  if (allowed.length === 0) return "PDF, Office documents, images, ZIP, text and code files";
  return FILE_KINDS.filter((k) => allowed.includes(k.id))
    .map((k) => k.label)
    .join(", ");
}

/** Keeps the original name readable but safe as a storage key. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  const cleaned = base
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // accents: "é" → "e"
    .replace(/[^\w.-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[._]+/, "");
  return (cleaned || "file").slice(-100);
}

const startsWith = (bytes: Uint8Array, sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b);

/** Checks the first bytes of an uploaded file against its declared kind. */
export function matchesSignature(kind: FileKind, head: Uint8Array): boolean {
  switch (kind.signature) {
    case "pdf":
      return startsWith(head, [0x25, 0x50, 0x44, 0x46]); // %PDF
    case "zip":
      return startsWith(head, [0x50, 0x4b, 0x03, 0x04]) || startsWith(head, [0x50, 0x4b, 0x05, 0x06]);
    case "ole":
      return startsWith(head, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    case "png":
      return startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "jpeg":
      return startsWith(head, [0xff, 0xd8, 0xff]);
    case "gif":
      return startsWith(head, [0x47, 0x49, 0x46, 0x38]);
    case "webp":
      return startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head, [0x57, 0x45, 0x42, 0x50], 8);
    case "text":
      // Text files must not contain NUL bytes (binary disguised as .txt).
      return !head.includes(0);
  }
}

/** Why a proposed upload is refused, or null when it may go ahead. */
export function uploadProblem(
  input: { fileName: string; sizeBytes: number },
  policy: { allowedKinds: readonly string[]; maxBytes: number },
): string | null {
  const kind = kindForFile(input.fileName);
  if (!kind || !isKindAllowed(kind.id, policy.allowedKinds)) {
    return `That file type isn't accepted. Allowed: ${describeAllowed(policy.allowedKinds)}.`;
  }
  const limit = Math.min(policy.maxBytes, MAX_FILE_BYTES);
  if (input.sizeBytes > limit) return `Files must be ${formatBytes(limit)} or smaller.`;
  if (input.sizeBytes < 0) return "That file looks empty or damaged.";
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Path segments under a module: lowercase ids only, so a path can't escape its scope. */
const SEGMENT = /^[a-z0-9][a-z0-9_-]{0,62}$/;

export function isSafeSegment(segment: string): boolean {
  return SEGMENT.test(segment);
}

/** `org/<orgId>/<module>/<scope…>/<uuid>-<name>`: the only layout the bucket holds. */
export function objectPath(input: { orgId: string; module: string; scope: readonly string[]; uniqueId: string; fileName: string }): string {
  const parts = [input.orgId, input.module, ...input.scope];
  const bad = parts.find((p) => !isSafeSegment(p));
  if (bad !== undefined) throw new Error(`Unsafe storage path segment: ${JSON.stringify(bad)}`);
  return `org/${parts.join("/")}/${input.uniqueId}-${safeFileName(input.fileName)}`;
}

/** Where a starter kit's file lives. Kits belong to no organization; their files are copied into one on import. */
export function kitFilePath(kitId: string, fileId: string): string {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(kitId) || !uuid.test(fileId)) throw new Error("Kit and file ids must be UUIDs.");
  return `starter-kits/${kitId}/${fileId}`;
}
