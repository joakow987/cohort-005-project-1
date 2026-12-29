import { describe, it, expect } from "vitest";
import { describeNoteDraft } from "../index";
import { MAX_NOTE_LENGTH } from "~/lib/notes";

const saved = {
  body: "Generics keep the type.",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

describe("describeNoteDraft", () => {
  it("is empty and unsaveable before the Student writes anything", () => {
    const d = describeNoteDraft({ draft: "", saved: null });
    expect(d.status).toEqual({ kind: "empty" });
    expect(d.canSave).toBe(false);
    expect(d.length).toBe(0);
    expect(d.max).toBe(MAX_NOTE_LENGTH);
  });

  it("treats whitespace alone as empty", () => {
    const d = describeNoteDraft({ draft: "   \n ", saved: null });
    expect(d.status).toEqual({ kind: "empty" });
    expect(d.canSave).toBe(false);
  });

  it("reports unsaved changes on a new draft", () => {
    const d = describeNoteDraft({ draft: "First thought", saved: null });
    expect(d.status).toEqual({ kind: "unsaved" });
    expect(d.canSave).toBe(true);
    expect(d.length).toBe("First thought".length);
  });

  it("shows when the note was saved while the draft matches it", () => {
    const d = describeNoteDraft({ draft: saved.body, saved });
    expect(d.status).toEqual({ kind: "saved", updatedAt: saved.updatedAt });
    expect(d.canSave).toBe(false);
  });

  it("ignores surrounding whitespace the server would trim", () => {
    const d = describeNoteDraft({ draft: `  ${saved.body}\n`, saved });
    expect(d.status.kind).toBe("saved");
    expect(d.length).toBe(saved.body.length);
  });

  it("reports unsaved changes once the draft moves away from the saved note", () => {
    const d = describeNoteDraft({ draft: `${saved.body} And more.`, saved });
    expect(d.status).toEqual({ kind: "unsaved" });
    expect(d.canSave).toBe(true);
  });

  it("allows a note of exactly the limit", () => {
    const d = describeNoteDraft({
      draft: "a".repeat(MAX_NOTE_LENGTH),
      saved: null,
    });
    expect(d.tooLong).toBe(false);
    expect(d.canSave).toBe(true);
  });

  it("refuses a note over the limit and says by how much", () => {
    const d = describeNoteDraft({
      draft: "a".repeat(MAX_NOTE_LENGTH + 3),
      saved: null,
    });
    expect(d.tooLong).toBe(true);
    expect(d.canSave).toBe(false);
    expect(d.status).toEqual({ kind: "too-long", over: 3 });
  });

  it("shows the server's error while the draft is still unsaved", () => {
    const d = describeNoteDraft({ draft: "Draft", saved: null, error: "Nope" });
    expect(d.status).toEqual({ kind: "error", message: "Nope" });
  });

  it("drops a stale error once the draft matches what is saved", () => {
    const d = describeNoteDraft({ draft: saved.body, saved, error: "Nope" });
    expect(d.status.kind).toBe("saved");
  });
});
