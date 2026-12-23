import { describe, it, expect, vi } from "vitest";
import { renderComment } from "./comment-markdown.server";
import { markdown } from "./text";

// Makes shiki fail on every block, so renderComment takes its fallback path.
vi.mock("shiki", () => ({
  createHighlighter: async () => ({
    codeToHtml: () => {
      throw new Error("highlighter unavailable");
    },
  }),
}));

describe("renderComment when highlighting fails", () => {
  it("falls back to an escaped plain block", async () => {
    const html = await renderComment(markdown("```typescript\n<b>&</b>\n```"));

    expect(html).toContain("<pre><code>&lt;b&gt;&amp;&lt;/b&gt;</code></pre>");
  });
});
