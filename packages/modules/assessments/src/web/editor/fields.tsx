"use client";

import { useId, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { Button } from "@emlynk/ui/ui/button";
import { Input } from "@emlynk/ui/ui/input";
import { Label } from "@emlynk/ui/ui/label";
import { Switch } from "@emlynk/ui/ui/switch";
import { Textarea } from "@emlynk/ui/ui/textarea";
import { useEditor } from "./context";

/** A label tied to its control with a unique id: the editor repeats the same fields per task. */
export function Labeled({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function TextField(props: { label: string; value: string; onChange: (v: string) => void; maxLength: number; placeholder?: string; hint?: string }) {
  const { readOnly } = useEditor();
  return (
    <Labeled label={props.label} hint={props.hint}>
      {(id) => (
        <Input
          id={id}
          value={props.value}
          maxLength={props.maxLength}
          placeholder={props.placeholder}
          readOnly={readOnly}
          onChange={(e) => props.onChange(e.target.value)}
          autoComplete="off"
        />
      )}
    </Labeled>
  );
}

export function TextAreaField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  maxLength: number;
  rows?: number;
  placeholder?: string;
  hint?: string;
  actions?: ReactNode;
  textareaRef?: React.Ref<HTMLTextAreaElement>;
}) {
  const { readOnly } = useEditor();
  return (
    <Labeled label={props.label} hint={props.hint}>
      {(id) => (
        <>
          <Textarea
            id={id}
            ref={props.textareaRef}
            value={props.value}
            maxLength={props.maxLength}
            rows={props.rows ?? 4}
            placeholder={props.placeholder}
            readOnly={readOnly}
            onChange={(e) => props.onChange(e.target.value)}
          />
          {!readOnly && props.actions && <div className="flex flex-wrap gap-2">{props.actions}</div>}
        </>
      )}
    </Labeled>
  );
}

/**
 * A number box that lets people type freely ("1.", "") and only reports
 * numbers inside the range. Shows the last good value again on blur.
 */
export function NumberField(props: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; hint?: string; className?: string }) {
  const { readOnly } = useEditor();
  const [text, setText] = useState<string | null>(null);
  return (
    <Labeled label={props.label} hint={props.hint}>
      {(id) => (
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          className={props.className ?? "w-28"}
          min={props.min}
          max={props.max}
          step={props.step ?? 1}
          readOnly={readOnly}
          value={text ?? String(props.value)}
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value);
            if (e.target.value !== "" && Number.isFinite(n) && n >= props.min && n <= props.max) props.onChange(n);
          }}
          onBlur={() => setText(null)}
        />
      )}
    </Labeled>
  );
}

export function ToggleField({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  const { readOnly } = useEditor();
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <Switch id={id} checked={checked} disabled={readOnly} onCheckedChange={onChange} className="mt-0.5" />
      <div className="grid gap-0.5">
        <Label htmlFor={id}>{label}</Label>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
    </div>
  );
}

/** Up, down and remove for one item of a list. */
export function ItemControls({ what, index, count, onMove, onRemove }: { what: string; index: number; count: number; onMove: (delta: -1 | 1) => void; onRemove: () => void }) {
  const { readOnly } = useEditor();
  if (readOnly) return null;
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${what} up`} disabled={index === 0} onClick={() => onMove(-1)}>
        <ArrowUp />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${what} down`} disabled={index === count - 1} onClick={() => onMove(1)}>
        <ArrowDown />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${what}`} onClick={onRemove}>
        <Trash2 />
      </Button>
    </div>
  );
}

/** A copy of the list with one item moved by `delta`. */
export function moved<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const next = [...list];
  const target = index + delta;
  if (target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

export const replaced = <T,>(list: readonly T[], index: number, item: T): T[] => list.map((x, i) => (i === index ? item : x));
export const removed = <T,>(list: readonly T[], index: number): T[] => list.filter((_, i) => i !== index);
