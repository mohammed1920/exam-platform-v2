#!/usr/bin/env node
/**
 * Read-only local verification for Mizan.
 * quick: static assets/JSON + JavaScript syntax.
 * full: quick + question structure/identity validation + isolated deployment build.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.argv[2] || "quick";
if (!["quick", "full"].includes(mode)) {
  console.error("Usage: node scripts/verify-project.mjs [quick|full]");
  process.exit(2);
}

function run(command, args, label) {
  console.log("\n▶ " + label);
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: "inherit",
    shell: false,
    env: process.env
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run("node", ["scripts/validate-static-project.mjs"], "Static integrity");
run("bash", ["-lc", "set -euo pipefail; find . -type f \\( -name '*.js' -o -name '*.mjs' \\) -not -path './.git/*' -not -path './node_modules/*' -not -path './.vercel/*' -not -path './.next/*' -not -path './dist/*' -print0 | xargs -0 -r -n1 node --check"], "JavaScript syntax");

if (mode === "full") {
  run("python3", ["validate_project.py"], "Question structure and ID/UID integrity");
  const tempRoot = process.env.RUNNER_TEMP || os.tmpdir();
  const output = mkdtempSync(path.join(tempRoot, "mizan-pages-bundle-"));
  try {
    // build-pages-bundle.sh replaces its output directory, so use a dedicated
    // temporary directory and never point this check at the working tree.
    rmSync(output, { recursive: true, force: true });
    run("bash", ["scripts/build-pages-bundle.sh", output], "Isolated deployment bundle");
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
}
console.log("\n✓ Mizan " + mode + " verification passed.");
