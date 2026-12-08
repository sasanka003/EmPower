"use client";

import { Plus } from "lucide-react";
import { Button } from "@emlynk/ui/ui/button";
import { Checkbox } from "@emlynk/ui/ui/checkbox";
import { Label } from "@emlynk/ui/ui/label";
import { LIMITS, newLink, newRubricPoint, type RubricPoint, type TaskLink } from "../../domain";
import { useEditor } from "./context";
import { ItemControls, moved, NumberField, removed, replaced, TextAreaField, TextField } from "./fields";

/** What a long task is marked against. The task is worth the sum of the points. */
export function RubricEditor({ rubric, onChange }: { rubric: RubricPoint[]; onChange: (next: RubricPoint[]) => void }) {
  const { readOnly } = useEditor();
  return (
    <div className="grid gap-3">
      {rubric.map((point, i) => (
        <div key={point.id} className="grid gap-3 rounded-lg border p-3">
          <div className="flex items-start gap-2">
            <div className="flex-1">
              <TextAreaField
                label={`Point ${i + 1}`}
                value={point.description}
                maxLength={1000}
                rows={2}
                placeholder="What a good answer does, e.g. “Handles empty input without crashing.”"
                onChange={(description) => onChange(replaced(rubric, i, { ...point, description }))}
              />
            </div>
            <ItemControls what={`point ${i + 1}`} index={i} count={rubric.length} onMove={(d) => onChange(moved(rubric, i, d))} onRemove={() => onChange(removed(rubric, i))} />
          </div>
          <div className="flex flex-wrap items-end gap-6">
            <NumberField label="Marks" value={point.marks} min={0.01} max={1000} step={0.5} onChange={(marks) => onChange(replaced(rubric, i, { ...point, marks }))} />
            <div className="flex items-center gap-2 pb-2">
              <Checkbox
                id={`${point.id}-required`}
                checked={point.required}
                disabled={readOnly}
                onCheckedChange={(v) => onChange(replaced(rubric, i, { ...point, required: v === true }))}
              />
              <Label htmlFor={`${point.id}-required`}>Must-have</Label>
            </div>
          </div>
        </div>
      ))}
      {!readOnly && (
        <div>
          <Button type="button" variant="outline" size="sm" disabled={rubric.length >= LIMITS.rubric} onClick={() => onChange([...rubric, newRubricPoint()])}>
            <Plus />
            Add rubric point
          </Button>
        </div>
      )}
    </div>
  );
}

/** Web pages candidates may need (a spec, a design file, a dataset). */
export function LinksEditor({ links, onChange }: { links: TaskLink[]; onChange: (next: TaskLink[]) => void }) {
  const { readOnly } = useEditor();
  return (
    <div className="grid gap-3">
      {links.map((link, i) => (
        <div key={link.id} className="flex items-end gap-2">
          <div className="grid flex-1 gap-2 sm:grid-cols-[1fr_2fr]">
            <TextField label="Label" value={link.label} maxLength={200} placeholder="Design file" onChange={(label) => onChange(replaced(links, i, { ...link, label }))} />
            <TextField label="Address" value={link.url} maxLength={2000} placeholder="https://…" onChange={(url) => onChange(replaced(links, i, { ...link, url: url.trim() }))} />
          </div>
          <ItemControls what={`link ${i + 1}`} index={i} count={links.length} onMove={(d) => onChange(moved(links, i, d))} onRemove={() => onChange(removed(links, i))} />
        </div>
      ))}
      {!readOnly && (
        <div>
          <Button type="button" variant="outline" size="sm" disabled={links.length >= LIMITS.links} onClick={() => onChange([...links, newLink()])}>
            <Plus />
            Add link
          </Button>
        </div>
      )}
    </div>
  );
}
