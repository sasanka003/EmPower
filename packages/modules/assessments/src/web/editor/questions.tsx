"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@emlynk/ui/ui/button";
import { Input } from "@emlynk/ui/ui/input";
import { NativeSelect } from "@emlynk/ui/ui/native-select";
import { LIMITS, newOption, newQuestion, type DraftOption, type DraftQuestion } from "../../domain";
import { useEditor } from "./context";
import { ItemControls, Labeled, moved, NumberField, removed, replaced, TextAreaField } from "./fields";
import { ImageUploadButton } from "./uploads";

export function QuestionsEditor({ questions, onChange }: { questions: DraftQuestion[]; onChange: (next: DraftQuestion[]) => void }) {
  const { readOnly } = useEditor();
  return (
    <div className="grid gap-4">
      {questions.map((q, i) => (
        <QuestionCard
          key={q.id}
          question={q}
          index={i}
          count={questions.length}
          onChange={(next) => onChange(replaced(questions, i, next))}
          onMove={(d) => onChange(moved(questions, i, d))}
          onRemove={() => onChange(removed(questions, i))}
        />
      ))}
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={questions.length >= LIMITS.questions} onClick={() => onChange([...questions, newQuestion("mcq")])}>
            <Plus />
            Multiple choice
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={questions.length >= LIMITS.questions} onClick={() => onChange([...questions, newQuestion("short")])}>
            <Plus />
            Short answer
          </Button>
        </div>
      )}
    </div>
  );
}

function QuestionCard(props: {
  question: DraftQuestion;
  index: number;
  count: number;
  onChange: (q: DraftQuestion) => void;
  onMove: (d: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { question: q, onChange } = props;
  const { readOnly, imageUrls } = useEditor();
  const set = (patch: Partial<DraftQuestion>) => onChange({ ...q, ...patch });

  return (
    <fieldset className="grid gap-4 rounded-lg border p-4">
      {/* A legend only names its fieldset as a direct child; the visible heading sits beside the controls. */}
      <legend className="sr-only">Question {props.index + 1}</legend>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold" aria-hidden>
          Question {props.index + 1}
        </p>
        <ItemControls what={`question ${props.index + 1}`} index={props.index} count={props.count} onMove={props.onMove} onRemove={props.onRemove} />
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <Labeled label="Kind">
          {(id) => (
            <NativeSelect
              id={id}
              className="w-48"
              value={q.kind}
              disabled={readOnly}
              onChange={(e) => {
                const kind = e.target.value as DraftQuestion["kind"];
                set({ kind, options: kind === "mcq" && q.options.length === 0 ? [newOption(), newOption()] : q.options });
              }}
            >
              <option value="mcq">Multiple choice</option>
              <option value="short">Short answer</option>
            </NativeSelect>
          )}
        </Labeled>
        <NumberField label="Marks" value={q.marks} min={0.01} max={1000} step={0.5} onChange={(marks) => set({ marks })} />
      </div>
      <TextAreaField label="Prompt" value={q.prompt} maxLength={LIMITS.text} rows={3} onChange={(prompt) => set({ prompt })} />

      {(q.images.length > 0 || !readOnly) && (
        <div className="grid gap-2">
          {q.images.map((img, i) => (
            <div key={img.id} className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URL */}
              {imageUrls[img.id] && <img src={imageUrls[img.id]} alt="" className="size-16 rounded border object-cover" />}
              <Input
                aria-label="Describe the picture (for screen readers and the AI grader)"
                placeholder="Describe the picture"
                value={img.alt}
                maxLength={300}
                readOnly={readOnly}
                onChange={(e) => set({ images: replaced(q.images, i, { ...img, alt: e.target.value }) })}
              />
              {!readOnly && (
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove picture" onClick={() => set({ images: removed(q.images, i) })}>
                  <X />
                </Button>
              )}
            </div>
          ))}
          <div>
            <ImageUploadButton
              disabled={q.images.length >= LIMITS.questionImages}
              onAdded={(image) => set({ images: [...q.images, { id: image.fileId, alt: "" }] })}
            />
          </div>
        </div>
      )}

      {q.kind === "mcq" ? (
        <OptionsEditor question={q} onChange={onChange} />
      ) : (
        <TextAreaField
          label="Expected answer"
          hint="Only reviewers and the AI grader see this."
          value={q.expectedAnswer}
          maxLength={LIMITS.text}
          rows={2}
          onChange={(expectedAnswer) => set({ expectedAnswer })}
        />
      )}
    </fieldset>
  );
}

function OptionsEditor({ question: q, onChange }: { question: DraftQuestion; onChange: (q: DraftQuestion) => void }) {
  const { readOnly, imageUrls } = useEditor();
  const setOptions = (options: DraftOption[]) =>
    onChange({ ...q, options, correctOptionId: options.some((o) => o.id === q.correctOptionId) ? q.correctOptionId : null });

  return (
    <div className="grid gap-2" role="radiogroup" aria-label="Options (select the correct one)">
      <p className="text-sm font-medium">Options</p>
      {q.options.map((o, i) => (
        <div key={o.id} className="flex items-center gap-2">
          <input
            type="radio"
            name={`${q.id}-correct`}
            className="size-4 accent-primary"
            aria-label={`Option ${i + 1} is correct`}
            checked={q.correctOptionId === o.id}
            disabled={readOnly}
            onChange={() => onChange({ ...q, correctOptionId: o.id })}
          />
          {o.imageId && imageUrls[o.imageId] && (
            // eslint-disable-next-line @next/next/no-img-element -- signed storage URL
            <img src={imageUrls[o.imageId]} alt="" className="size-10 rounded border object-cover" />
          )}
          <Input
            aria-label={`Option ${i + 1}`}
            placeholder={`Option ${i + 1}`}
            value={o.label}
            maxLength={500}
            readOnly={readOnly}
            onChange={(e) => setOptions(replaced(q.options, i, { ...o, label: e.target.value }))}
          />
          {!readOnly &&
            (o.imageId ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setOptions(replaced(q.options, i, { ...o, imageId: null }))}>
                Remove picture
              </Button>
            ) : (
              <ImageUploadButton label="Picture" onAdded={(image) => setOptions(replaced(q.options, i, { ...o, imageId: image.fileId }))} />
            ))}
          <ItemControls what={`option ${i + 1}`} index={i} count={q.options.length} onMove={(d) => setOptions(moved(q.options, i, d))} onRemove={() => setOptions(removed(q.options, i))} />
        </div>
      ))}
      {!readOnly && (
        <div>
          <Button type="button" variant="outline" size="sm" disabled={q.options.length >= LIMITS.options} onClick={() => setOptions([...q.options, newOption()])}>
            <Plus />
            Add option
          </Button>
        </div>
      )}
      {!q.correctOptionId && q.options.length > 0 && <p className="text-xs text-amber-700">Select the correct option.</p>}
    </div>
  );
}
