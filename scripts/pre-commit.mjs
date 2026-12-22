#!/usr/bin/env node
// ESLint on staged app/ TypeScript files. Run by .husky/pre-commit after
// lint-staged, or by hand with `npm run precommit`.
//
// Formatting and the token budget are lint-staged's job (see the
// "lint-staged" key in package.json).

import { spawnSync } from "node:child_process";
import { join } from "node:path";

const ROOT = process.cwd();

const staged = spawnSync(
  "git",
  ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"],
  { encoding: "utf8" }
)
  .stdout.split("\0")
  .filter(Boolean);

const toLint = staged.filter((f) => /^app\/.*\.(ts|tsx)$/.test(f));
if (toLint.length === 0) process.exit(0);

const { status } = spawnSync(
  join(ROOT, "node_modules", ".bin", "eslint"),
  toLint,
  {
    stdio: "inherit",
    cwd: ROOT,
  }
);

if (status !== 0) {
  console.error(
    "\nESLint reported errors in staged files. Fix them, or see CODING_STANDARDS.md.\n"
  );
  process.exit(1);
}
