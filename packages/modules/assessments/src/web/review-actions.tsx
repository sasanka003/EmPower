"use client";

import { CheckCheck, Download, Paperclip, Sparkles } from "lucide-react";
import { formatBytes } from "@emlynk/files/domain";
import { useAction } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import type { ReviewStatus } from "../domain";
import { markReviewedAction, rerunAiAction, responseFileAction } from "./actions";

export function ReviewActions({ org, attemptId, reviewStatus }: { org: string; attemptId: string; reviewStatus: ReviewStatus }) {
  const reviewed = useAction(markReviewedAction, org);
  const rerun = useAction(rerunAiAction, org);
  return (
    <>
      <Button variant="outline" disabled={rerun.pending || reviewStatus === "pending_ai"} onClick={() => rerun.run({ attemptId }, { success: "AI scoring started. Scores update in a minute or two." })}>
        <Sparkles />
        {rerun.pending ? "Starting…" : "Score with AI again"}
      </Button>
      {reviewStatus !== "reviewed" && (
        <Button disabled={reviewed.pending} onClick={() => reviewed.run({ attemptId }, { success: "Marked reviewed" })}>
          <CheckCheck />
          {reviewed.pending ? "Saving…" : "Mark reviewed"}
        </Button>
      )}
    </>
  );
}

/** A candidate's uploads. Downloads only: never opened in the browser, since anyone could have made them. */
export function ResponseFiles({ org, attemptId, files }: { org: string; attemptId: string; files: { fileId: string; fileName: string; sizeBytes: number }[] }) {
  const link = useAction(responseFileAction, org);
  if (!files.length) return <p className="text-sm text-muted-foreground">No files uploaded.</p>;
  return (
    <ul className="grid gap-2">
      {files.map((f) => (
        <li key={f.fileId} className="flex items-center gap-3 rounded-lg bg-muted px-3 py-2 text-sm">
          <Paperclip className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{f.fileName}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(f.sizeBytes)}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Download ${f.fileName}`}
            disabled={link.pending}
            onClick={() =>
              link.run({ attemptId, fileId: f.fileId }, { onSuccess: (d) => window.location.assign(d.url) })
            }
          >
            <Download />
          </Button>
        </li>
      ))}
    </ul>
  );
}

