"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import type { Draft } from "../../domain";
import { NumberField, TextAreaField } from "./fields";
import { MarkdownField } from "./markdown-field";

/** What candidates read before they start, and how long they have. */
export function DetailsCard({ draft, onChange }: { draft: Draft; onChange: (patch: Partial<Draft>) => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Before they start</CardTitle>
        <CardDescription>Candidates see this on the start page. The timer starts when they press Start.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <TextAreaField
          label="Summary"
          value={draft.description}
          maxLength={2000}
          rows={2}
          placeholder="One or two sentences on what this assessment covers."
          onChange={(description) => onChange({ description })}
        />
        <MarkdownField
          label="Guidelines"
          value={draft.guidelinesMd}
          rows={5}
          placeholder="Rules, tools they may use, how they'll be marked…"
          onChange={(guidelinesMd) => onChange({ guidelinesMd })}
        />
        <NumberField label="Time allowed (minutes)" value={draft.durationMinutes} min={1} max={1440} onChange={(durationMinutes) => onChange({ durationMinutes })} />
      </CardContent>
    </Card>
  );
}
