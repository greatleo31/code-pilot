import assert from "node:assert/strict";
import test from "node:test";
import { TaskRun, TaskStateError } from "../src/domain/task.js";

test("reviewed plan can be approved idempotently before execution", () => {
  const task = new TaskRun("repair test", "C:/workspace/repo", "task-1");
  const hash = task.preparePlan("inspect then patch", "HEAD:abc123");
  task.approve("user-7", hash, "HEAD:abc123");
  task.approve("user-7", hash, "HEAD:abc123");
  assert.equal(task.snapshot().status, "RUNNING");
});

test("stale or tampered approval is rejected", () => {
  const task = new TaskRun("repair test", "C:/workspace/repo", "task-1");
  const hash = task.preparePlan("inspect then patch", "HEAD:abc123");
  assert.throws(() => task.approve("user-7", "tampered", "HEAD:abc123"), TaskStateError);
  assert.throws(() => task.approve("user-7", hash, "HEAD:def456"), TaskStateError);
});
