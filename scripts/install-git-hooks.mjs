#!/usr/bin/env node
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const hooksDir = path.join(root, ".githooks");
const hooks = ["pre-commit", "pre-push"];
mkdirSync(hooksDir, { recursive: true });
for (const hook of hooks) {
  const hookPath = path.join(hooksDir, hook);
  try {
    chmodSync(hookPath, 0o755);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    console.error("Missing Git hook: " + hookPath);
    process.exitCode = 1;
  }
}
if (process.exitCode) process.exit(process.exitCode);

const git = await import("node:child_process");
const result = git.spawnSync("git", ["config", "core.hooksPath", ".githooks"], {
  cwd: root,
  stdio: "inherit"
});
if (result.status !== 0) process.exit(result.status ?? 1);
console.log("Installed Mizan pre-commit and pre-push hooks.");
