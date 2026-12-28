import { MAX_NOTE_LENGTH } from "~/lib/notes";

export type SavedNote = { body: string; updatedAt: string } | null;

export type NoteDraftStatus =
  | { kind: "error"; message: string }
  | { kind: "too-long"; over: number }
  | { kind: "unsaved" }
  | { kind: "saved"; updatedAt: string }
  | { kind: "empty" };

export type NoteDraft = {
  length: number;
  max: number;
  tooLong: boolean;
  canSave: boolean;
  status: NoteDraftStatus;
};

export function describeDraft(input: {
  draft: string;
  saved: SavedNote;
  error?: string;
}): NoteDraft {
  // saveNote trims before it stores and measures, so the editor counts the
  // same way or it would let through a note the server then refuses.
  const body = input.draft.trim();
  const length = body.length;
  const tooLong = length > MAX_NOTE_LENGTH;
  const dirty = body !== (input.saved?.body ?? "");
  const canSave = dirty && length > 0 && !tooLong;

  return {
    length,
    max: MAX_NOTE_LENGTH,
    tooLong,
    canSave,
    status: statusOf({ ...input, length, tooLong, dirty }),
  };
}

function statusOf({
  saved,
  error,
  length,
  tooLong,
  dirty,
}: {
  saved: SavedNote;
  error?: string;
  length: number;
  tooLong: boolean;
  dirty: boolean;
}): NoteDraftStatus {
  if (tooLong) return { kind: "too-long", over: length - MAX_NOTE_LENGTH };
  if (error && dirty) return { kind: "error", message: error };
  if (dirty && length > 0) return { kind: "unsaved" };
  if (saved && !dirty) return { kind: "saved", updatedAt: saved.updatedAt };
  return { kind: "empty" };
}
