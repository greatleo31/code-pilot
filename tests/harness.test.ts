import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { TaskGraphScheduler, type TaskNode } from "../src/runtime/task-graph.js";
import { TaskService } from "../src/runtime/task-service.js";
import { ToolPolicy } from "../src/runtime/tool-policy.js";
import { DockerSandbox } from "../src/workspace/docker-sandbox.js";

test("task graph schedules independent tasks in parallel and waits for dependencies", async () => {
  const started: string[] = [];
  const completed: string[] = [];
  const nodes: TaskNode[] = [
    { id: "read", goal: "read", dependsOn: [] },
    { id: "tests", goal: "tests", dependsOn: [] },
    { id: "review", goal: "review", dependsOn: ["read", "tests"] },
  ];
  const scheduler = new TaskGraphScheduler(2, async (node) => {
    started.push(node.id);
    await new Promise((resolve) => setTimeout(resolve, 5));
    completed.push(node.id);
  });

  await scheduler.run(nodes);

  assert.deepEqual(new Set(started.slice(0, 2)), new Set(["read", "tests"]));
  assert.equal(completed.at(-1), "review");
});

test("docker sandbox defaults to no network and does not expose host secrets", async () => {
  const calls: string[][] = [];
  const sandbox = new DockerSandbox((args) => {
    calls.push(args);
    return Promise.resolve({ exitCode: 0, stdout: "ok", stderr: "" });
  });

  await sandbox.execute({ image: "node:22", worktree: "C:/repo/worktree", command: ["npm", "test"] });

  assert.ok(calls[0]?.includes("--network=none"));
  assert.ok(calls[0]?.includes("--read-only"));
  assert.ok(!calls[0]?.some((arg) => arg.toLowerCase().includes("api_key")));
});

test("policy enforces workspace, offline and MCP boundaries", () => {
  const root = mkdtempSync(join(tmpdir(), "forgepilot-policy-"));
  const policy = new ToolPolicy({ workspaceRoot: root, allowNetwork: false, mcpAllowlist: ["docs.search"] });
  assert.equal(
    policy.decide({ name: "read", arguments: { path: "src/index.ts" }, workspace: root, approved: false }).allowed,
    true,
  );
  assert.equal(
    policy.decide({ name: "read", arguments: { path: join(root, "..", "secret") }, workspace: root, approved: false }).allowed,
    false,
  );
  assert.equal(
    policy.decide({ name: "bash", arguments: { command: "curl https://example.com" }, approved: true }).allowed,
    false,
  );
  assert.equal(
    policy.decide({ name: "read", arguments: { mcpTool: "shell.exec" }, approved: false }).allowed,
    false,
  );
});

test("task service persists reviewed tasks and PI session references", () => {
  const storage = join(mkdtempSync(join(tmpdir(), "forgepilot-")), "tasks.json");
  const first = new TaskService(storage);
  const created = first.create("repair", "C:/repo");
  const planned = first.plan(created.id, "inspect then patch", "HEAD:abc");
  first.approve(created.id, "user", planned.planHash!, "HEAD:abc");
  first.attachSession(created.id, {
    id: created.id,
    createdAt: "2026-08-01T00:00:00.000Z",
    cwd: "C:/repo",
    path: "C:/state/session.jsonl",
  });

  const restored = new TaskService(storage);

  assert.equal(restored.resume(created.id).status, "RUNNING");
  assert.equal(restored.resume(created.id).session?.path, "C:/state/session.jsonl");
});
