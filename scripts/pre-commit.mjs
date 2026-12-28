#!/usr/bin/env node
// Pre-commit checks, run in parallel. Run by .husky/pre-commit, or by hand
// with `npm run precommit`. Budget: three seconds.
//
// Tests are not here: they stay in `npm run check` until the suite fits the
// budget.
//
// lint-staged runs with --no-stash: its checks never write, and stashing would
// change the working tree under the checks running beside it.

import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";

const ROOT = process.cwd();
const bin = (name) => join(ROOT, "node_modules", ".bin", name);

const staged = spawnSync(
  "git",
  ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"],
  { encoding: "utf8" }
)
  .stdout.split("\0")
  .filter(Boolean);

if (staged.length === 0) process.exit(0);

const appTs = staged.filter((f) => /^app\/.*\.(ts|tsx)$/.test(f));

const tasks = [
  {
    name: "lint-staged",
    cmd: bin("lint-staged"),
    args: ["--no-stash", "--no-hide-partially-staged"],
  },
  { name: "typecheck", cmd: "npm", args: ["run", "--silent", "typecheck"] },
  {
    name: "boundaries",
    cmd: "npm",
    args: ["run", "--silent", "lint:boundaries"],
  },
];

if (appTs.length > 0) {
  tasks.push({ name: "eslint", cmd: bin("eslint"), args: appTs });
}

function runTask({ name, cmd, args }) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: ROOT });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.on("close", (code) => resolve({ name, code, output }));
  });
}

const results = await Promise.all(tasks.map(runTask));
const failed = results.filter((r) => r.code !== 0);

for (const { name, output } of failed) {
  console.error(`✖ ${name} failed:\n${output.trimEnd()}\n`);
}

if (failed.length > 0) {
  console.error(
    `Commit blocked by ${failed.map((r) => r.name).join(", ")}. Fix the errors above and commit again.`
  );
  process.exit(1);
}
