import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ContextManager } from "../src/runtime/context.js";
import { AgentRuntime, type ModelAdapter } from "../src/runtime/agent-runtime.js";
import { EventStore } from "../src/runtime/event-store.js";
import { TaskGraphScheduler, type TaskNode } from "../src/runtime/task-graph.js";
import { TaskService } from "../src/runtime/task-service.js";
import { ToolBroker } from "../src/runtime/tool-broker.js";
import { ToolPolicy } from "../src/runtime/tool-policy.js";
import { DockerSandbox } from "../src/workspace/docker-sandbox.js";

test("event store replays durable state and deduplicates idempotent tool calls", () => {
  const store = new EventStore();
  store.append({ type: "run_started", runId: "run-1", payload: { goal: "repair" } });
  store.append({ type: "tool_succeeded", runId: "run-1", payload: { callId: "call-1", output: "ok" } });

  assert.equal(store.replay("run-1").status, "RUNNING");
  assert.equal(store.findToolResult("run-1", "call-1"), "ok");
  assert.equal(store.events("run-1").length, 2);
});

test("agent runtime executes a tool call, records events, and continues to completion", async () => {
  const model: ModelAdapter = {
    calls: 0,
    async next() {
      this.calls += 1;
      return this.calls === 1
        ? { kind: "tool_call", callId: "call-1", name: "read", arguments: { path: "README.md" } }
        : { kind: "text", text: "完成检查" };
    },
  };
  const broker = new ToolBroker(new ToolPolicy(), async () => ({ output: "README content" }));
  const runtime = new AgentRuntime(model, broker, new EventStore());

  const result = await runtime.run("run-1", "检查项目", "repo-1");

  assert.equal(result.status, "COMPLETED");
  assert.equal(result.text, "完成检查");
  assert.equal(result.events.filter((event) => event.type === "tool_succeeded").length, 1);
});

test("context manager keeps recent messages and emits a resumable summary", () => {
  const manager = new ContextManager(120);
  const result = manager.prepare([
    { role: "user", content: "A".repeat(90) },
    { role: "assistant", content: "B".repeat(90) },
    { role: "user", content: "继续读取测试结果" },
  ]);

  assert.ok(result.messages.length < 3);
  assert.ok(result.messages[0]?.content.includes("历史摘要"));
  assert.ok(result.summary.includes("工具结果"));
});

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
  const policy = new ToolPolicy({ workspaceRoot: "C:/repo", allowNetwork: false, mcpAllowlist: ["docs.search"] });
  assert.equal(
    policy.decide({ name: "read", arguments: { workspace: "C:/repo/src" }, approved: false }).allowed,
    true,
  );
  assert.equal(
    policy.decide({ name: "read", arguments: { workspace: "C:/other" }, approved: false }).allowed,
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

test("event store can export and restore an event log", () => {
  const source = new EventStore();
  source.append({ type: "run_started", runId: "run-restore", payload: { goal: "x" } });
  source.append({ type: "run_completed", runId: "run-restore", payload: {} });
  const restored = new EventStore();
  restored.import(source.export());
  assert.deepEqual(restored.replay("run-restore"), source.replay("run-restore"));
});

test("task service persists reviewed tasks across process-like instances", () => {
  const storage = join(mkdtempSync(join(tmpdir(), "forgepilot-")), "tasks.json");
  const first = new TaskService(storage);
  const created = first.create("repair", "C:/repo");
  const planned = first.plan(created.id, "inspect then patch", "HEAD:abc");
  first.approve(created.id, "user", planned.planHash!, "HEAD:abc");

  const restored = new TaskService(storage);
  assert.equal(restored.resume(created.id).status, "RUNNING");
  assert.equal(restored.trace(created.id).at(-1)?.type, "PLAN_APPROVED");
});
