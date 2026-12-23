import { describe, it, expect, vi } from "vitest";

const createHighlighter = vi.fn(async (_options: unknown) => ({
  codeToHtml: () => '<pre class="shiki github-dark"></pre>',
}));

vi.mock("shiki", () => ({
  createHighlighter: (options: unknown) => createHighlighter(options),
}));

import { renderComment } from "./comment-markdown.server";
import { markdown } from "./text";

describe("renderComment highlighter setup", () => {
  it("creates one github-dark highlighter with every allowed language", async () => {
    await renderComment(markdown("```typescript\nx\n```"));
    await renderComment(markdown("```sql\nx\n```"));

    expect(createHighlighter).toHaveBeenCalledTimes(1);
    expect(createHighlighter).toHaveBeenCalledWith({
      themes: ["github-dark"],
      langs: expect.arrayContaining([
        "typescript",
        "sql",
        "yaml",
        "markdown",
        "text",
        "plaintext",
      ]),
    });
  });
});
