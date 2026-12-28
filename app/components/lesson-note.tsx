import { useEffect, useState } from "react";
import { useFetcher } from "react-router";
import { Lock, NotebookPen } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Textarea } from "~/components/ui/textarea";
import { LessonSectionHeader } from "~/components/lesson-section-header";
import {
  describeNoteDraft,
  type NoteDraftStatus,
  type SavedNote,
} from "~/modules/lesson-notes";
import { cn, formatRelativeTime } from "~/lib/utils";

export function LessonNote({ note }: { note: SavedNote }) {
  const fetcher = useFetcher<{ ok: boolean; error?: string }>();
  const [draft, setDraft] = useState(note?.body ?? "");
  const isSaving = fetcher.state !== "idle";

  // The server cleans the body as it saves; take its copy so the editor does
  // not report the difference as unsaved changes.
  useEffect(() => {
    if (note) setDraft(note.body);
  }, [note?.updatedAt]);

  const { length, max, tooLong, canSave, status } = describeNoteDraft({
    draft,
    saved: note,
    error: fetcher.data?.error,
  });

  return (
    <Card className="mb-8 py-0">
      <CardContent className="p-6">
        <LessonSectionHeader
          icon={NotebookPen}
          title="Your notes"
          description="Jot things down while you watch. Your notes are saved to this lesson and appear on your Saved page."
        />

        <fetcher.Form method="post" className="space-y-2">
          <input type="hidden" name="intent" value="save-note" />
          <Textarea
            name="body"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="What stood out in this lesson?"
            aria-label="Your notes"
            className="min-h-32 resize-y"
          />

          <div className="flex items-center gap-3">
            <Button type="submit" size="sm" disabled={isSaving || !canSave}>
              {isSaving ? "Saving..." : "Save note"}
            </Button>
            <NoteStatus status={status} />
            <span
              className={cn(
                "ml-auto text-xs",
                tooLong ? "text-destructive" : "text-muted-foreground"
              )}
            >
              {length} / {max}
            </span>
          </div>

          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Lock className="size-3" />
            Private: only you can read your notes.
          </p>
        </fetcher.Form>
      </CardContent>
    </Card>
  );
}

function NoteStatus({ status }: { status: NoteDraftStatus }) {
  switch (status.kind) {
    case "error":
      return <span className="text-xs text-destructive">{status.message}</span>;
    case "too-long":
      return (
        <span className="text-xs text-destructive">
          {status.over.toLocaleString("en")} characters over the limit
        </span>
      );
    case "unsaved":
      return (
        <span className="text-xs text-muted-foreground">Unsaved changes</span>
      );
    case "saved":
      return (
        <span
          suppressHydrationWarning
          className="text-xs text-muted-foreground"
        >
          Saved {formatRelativeTime(status.updatedAt)}
        </span>
      );
    case "empty":
      return null;
  }
}
