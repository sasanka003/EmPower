"use client";

import { useRef, useState } from "react";
import { toast } from "@emlynk/ui/forms";
import { Download, ImagePlus, Loader2, Paperclip, X } from "lucide-react";
import { acceptAttribute, formatBytes, IMAGE_KINDS } from "@emlynk/files/domain";
import { putFile } from "@emlynk/ui/lib/upload";
import { Button } from "@emlynk/ui/ui/button";
import { LIMITS, UPLOAD_KIND_IDS, type DraftImage, type Material, type UploadPurpose } from "../../domain";
import { completeUploadAction, materialLinkAction, startUploadAction } from "../actions";
import { useEditor } from "./context";

type Uploaded = { fileId: string; fileName: string; mime: string; sizeBytes: number; url: string | null };

/** start → send to storage → check. Errors become toasts; resolves to null on failure. */
function useUploader(purpose: UploadPurpose) {
  const { org, assessmentId } = useEditor();
  const [progress, setProgress] = useState<number | null>(null);

  async function upload(file: File): Promise<Uploaded | null> {
    setProgress(0);
    try {
      const start = await startUploadAction(org, { assessmentId, purpose, fileName: file.name, sizeBytes: file.size });
      if (!start.ok) throw new Error(start.error);
      await putFile(start.data.url, file, setProgress);
      const done = await completeUploadAction(org, { assessmentId, purpose, fileId: start.data.fileId });
      if (!done.ok) throw new Error(done.error);
      return done.data;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The upload failed.");
      return null;
    } finally {
      setProgress(null);
    }
  }
  return { upload, progress };
}

function FilePickerButton(props: { label: string; accept: string; busy: number | null; icon: typeof Paperclip; onFile: (file: File) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const Icon = props.icon;
  return (
    <>
      <Button type="button" variant="outline" size="sm" disabled={props.disabled || props.busy !== null} onClick={() => input.current?.click()}>
        {props.busy !== null ? <Loader2 className="animate-spin" /> : <Icon />}
        {props.busy !== null ? `Uploading… ${Math.round(props.busy * 100)}%` : props.label}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        accept={props.accept}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) props.onFile(file);
        }}
      />
    </>
  );
}

/** Uploads a picture into the draft's images and hands it to `onAdded` (to place it). */
export function ImageUploadButton({ label = "Add picture", onAdded, disabled }: { label?: string; onAdded: (image: DraftImage) => void; disabled?: boolean }) {
  const { addImage, readOnly } = useEditor();
  const { upload, progress } = useUploader("image");
  if (readOnly) return null;
  return (
    <FilePickerButton
      label={label}
      icon={ImagePlus}
      accept={acceptAttribute(IMAGE_KINDS)}
      busy={progress}
      disabled={disabled}
      onFile={async (file) => {
        const done = await upload(file);
        if (!done) return;
        const image = { fileId: done.fileId, fileName: done.fileName, mime: done.mime };
        addImage(image, done.url);
        onAdded(image);
      }}
    />
  );
}

/** Files candidates download for a task. */
export function MaterialsEditor({ materials, onChange }: { materials: Material[]; onChange: (next: Material[]) => void }) {
  const { org, assessmentId, readOnly } = useEditor();
  const { upload, progress } = useUploader("material");

  async function open(fileId: string) {
    const result = await materialLinkAction(org, { assessmentId, fileId });
    if (result.ok) window.location.assign(result.data.url);
    else toast.error(result.error);
  }

  return (
    <div className="grid gap-2">
      {materials.length > 0 && (
        <ul className="grid gap-1">
          {materials.map((m) => (
            <li key={m.fileId} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
              <Paperclip className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{m.fileName}</span>
              <span className="text-xs text-muted-foreground">{formatBytes(m.sizeBytes)}</span>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Download ${m.fileName}`} onClick={() => void open(m.fileId)}>
                <Download />
              </Button>
              {!readOnly && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${m.fileName}`}
                  onClick={() => onChange(materials.filter((x) => x.fileId !== m.fileId))}
                >
                  <X />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!readOnly && (
        <div>
          <FilePickerButton
            label="Attach a file"
            icon={Paperclip}
            accept={acceptAttribute(UPLOAD_KIND_IDS)}
            busy={progress}
            disabled={materials.length >= LIMITS.materials}
            onFile={async (file) => {
              const done = await upload(file);
              if (done) onChange([...materials, { fileId: done.fileId, fileName: done.fileName, mime: done.mime, sizeBytes: done.sizeBytes }]);
            }}
          />
        </div>
      )}
    </div>
  );
}
