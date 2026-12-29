import {
  describeDraft as describe,
  type NoteDraft,
  type SavedNote,
} from "./lib/draft";

export type { NoteDraft, NoteDraftStatus, SavedNote } from "./lib/draft";

/**
 * What the Note editor on a Lesson page shows for the Student's draft: the
 * character count, whether Save is allowed, and one status line.
 */
export function describeNoteDraft(input: {
  draft: string;
  saved: SavedNote;
  error?: string;
}): NoteDraft {
  return describe(input);
}
