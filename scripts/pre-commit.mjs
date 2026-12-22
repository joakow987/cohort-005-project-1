#!/usr/bin/env node
// Pre-commit checks for staged files. Run by .githooks/pre-commit, or by hand
// with `npm run precommit`.
//
// 1. Prettier formats staged files, then they are re-staged.
// 2. ESLint checks staged app/ TypeScript files. Errors block the commit.
// 3. Token budget: a staged file over TOKEN_LIMIT blocks the commit, with
//    guidance on how to split it.
//
// Tokens are estimated as characters / 4. This is a rough guide, not a
// tokenizer count, so the limit is a soft target, not an exact boundary.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { extname, join } from "node:path";

const TOKEN_LIMIT = 5500;
const ROOT = process.cwd();
const BIN = (name) => join(ROOT, "node_modules", ".bin", name);

const PRETTIER_EXTS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".md",
  ".css",
  ".yml",
  ".yaml",
]);

// Generated, binary or lock files are not hand-written prose or code.
const SKIP_TOKEN_CHECK = [
  /(^|\/)package-lock\.json$/,
  /\.db$/,
  /_snapshot\.json$/,
  /\.(png|jpe?g|gif|svg|ico|woff2?|pdf)$/,
];

function git(args) {
  const r = spawnSync("git", args, { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr.trim());
  return r.stdout;
}

function run(bin, args) {
  return spawnSync(bin, args, { stdio: "inherit", cwd: ROOT }).status;
}

function stagedFiles() {
  return git(["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"])
    .split("\0")
    .filter(Boolean);
}

const failures = [];

const staged = stagedFiles();
if (staged.length === 0) process.exit(0);

// --- 0. Refuse partial staging: formatting a file with unstaged edits would
// stage hunks the author did not choose.
const unstaged = new Set(
  git(["diff", "--name-only", "-z"]).split("\0").filter(Boolean)
);
const partial = staged.filter((f) => unstaged.has(f));
if (partial.length > 0) {
  console.error(
    "Commit blocked: these files are partly staged. Stage the whole file, or stash the rest:\n" +
      partial.map((f) => `  ${f}`).join("\n")
  );
  process.exit(1);
}

// --- 1. Prettier -----------------------------------------------------------
const toFormat = staged.filter((f) => PRETTIER_EXTS.has(extname(f)));
if (toFormat.length > 0) {
  const status = run(BIN("prettier"), [
    "--write",
    "--ignore-unknown",
    ...toFormat,
  ]);
  if (status !== 0)
    failures.push("Prettier failed. Fix the syntax error above.");
  else git(["add", "--", ...toFormat]);
}

// --- 2. ESLint on staged app/ TypeScript ------------------------------------
const toLint = staged.filter((f) => /^app\/.*\.(ts|tsx)$/.test(f));
if (toLint.length > 0) {
  const status = run(BIN("eslint"), toLint);
  if (status !== 0) {
    failures.push(
      "ESLint reported errors in staged files. Fix them, or see CODING_STANDARDS.md."
    );
  }
}

// --- 3. Token budget --------------------------------------------------------
const overBudget = [];
for (const f of staged) {
  if (SKIP_TOKEN_CHECK.some((re) => re.test(f))) continue;
  let text;
  try {
    text = readFileSync(join(ROOT, f), "utf8");
  } catch {
    continue; // unreadable (e.g. binary edge cases): skip rather than block
  }
  const tokens = Math.ceil(text.length / 4);
  if (tokens > TOKEN_LIMIT) overBudget.push({ f, tokens });
}

if (overBudget.length > 0) {
  const lines = [
    `Commit blocked: ${overBudget.length} staged file(s) are over the ${TOKEN_LIMIT}-token limit (estimated as characters / 4).`,
    "",
    ...overBudget.map(({ f, tokens }) => `  ${f}  (~${tokens} tokens)`),
    "",
    "How to split a file that is over the limit:",
    "",
    "  Route or component (.tsx):",
    "    - Keep the route file to its loader, action, and default export.",
    "    - Move each helper that does not touch the request or route params into",
    "      app/lib/<topic>.ts (or <topic>.server.ts if it reads the database).",
    "    - Move each sub-component that is rendered in one place into",
    "      app/components/<route-name>/<Component>.tsx and import it.",
    "    - If the file belongs to a feature with its own data, move the queries",
    "      into that feature's module (app/modules/<name>/), and import its entry point.",
    "",
    "  Library or server code (.ts):",
    "    - Split by responsibility: parsing, persistence, and formatting go in",
    "      separate files, each with one job.",
    "    - Keep the original file as a barrel only if other files import from it.",
    "",
    "  Markdown (.md):",
    "    - Split by top-level heading into docs/<topic>.md, and link to each from",
    "      the original file. Keep the original as an index.",
    "",
    "  Tests (.test.ts):",
    "    - Split by the function or behaviour under test, one file per unit.",
    "    - Move shared fixtures into a tests/fixtures.ts file.",
    "",
    "After splitting, stage the new and changed files together and commit again.",
  ];
  failures.push(lines.join("\n"));
}

if (failures.length > 0) {
  console.error("\n" + failures.join("\n\n") + "\n");
  process.exit(1);
}
