import assert from "node:assert/strict";
import test from "node:test";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WorktreeManager } from "../src/workspace/worktree.js";

test("worktree manager delegates create and remove with isolated paths", () => {
  const repository = mkdtempSync(join(tmpdir(), "forgepilot-repo-"));
  const target = join(repository, "..", "task-worktree");
  const calls: string[][] = [];
  const manager = new WorktreeManager((command, args, cwd) => calls.push([command, ...args, cwd ?? ""]));
  manager.create(repository, target, "agent/task-1");
  manager.remove(repository, target);
  assert.deepEqual(calls[0]?.slice(0, 4), ["git", "worktree", "add", "-b"]);
  assert.deepEqual(calls[1]?.slice(0, 4), ["git", "worktree", "remove", "--force"]);
});
