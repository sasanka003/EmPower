"use client";

import { useRef } from "react";
import { LIMITS } from "../../domain";
import { TextAreaField } from "./fields";
import { ImageUploadButton } from "./uploads";

/**
 * Markdown with pictures: "Add picture" uploads one and writes
 * `![name](image:<id>)` where the cursor is.
 */
export function MarkdownField(props: { label: string; value: string; onChange: (v: string) => void; rows?: number; placeholder?: string }) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  return (
    <TextAreaField
      label={props.label}
      value={props.value}
      onChange={props.onChange}
      maxLength={LIMITS.markdown}
      rows={props.rows ?? 6}
      placeholder={props.placeholder}
      textareaRef={textarea}
      hint="Markdown: **bold**, _italic_, lists, `code` and [links](https://…)."
      actions={
        <ImageUploadButton
          onAdded={(image) => {
            const alt = image.fileName.replace(/\.[^.]+$/, "").replace(/[[\]]/g, "");
            const tag = `![${alt}](image:${image.fileId})`;
            const el = textarea.current;
            const at = el?.selectionStart ?? props.value.length;
            const before = props.value.slice(0, at);
            const after = props.value.slice(el?.selectionEnd ?? at);
            const gap = before && !before.endsWith("\n") ? "\n" : "";
            props.onChange(`${before}${gap}${tag}\n${after}`);
          }}
        />
      }
    />
  );
}
