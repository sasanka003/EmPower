"use client";

import { createContext, use } from "react";
import type { DraftImage } from "../../domain";

export type EditorContextValue = {
  org: string;
  assessmentId: string;
  /** Viewers see the editor without inputs that change anything. */
  readOnly: boolean;
  /** Links to show the draft's images, by file id. */
  imageUrls: Record<string, string>;
  /** Adds an uploaded image to the draft's images, so tasks can use it. */
  addImage: (image: DraftImage, url: string | null) => void;
};

export const EditorContext = createContext<EditorContextValue | null>(null);

export function useEditor(): EditorContextValue {
  const value = use(EditorContext);
  if (!value) throw new Error("useEditor must be used inside the assessment editor.");
  return value;
}
