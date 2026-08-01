import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createModels, fauxAssistantMessage, fauxProvider, fauxToolCall } from "@earendil-works/pi-ai";
import { TaskService } from "../src/runtime/task-service.js";
import {
  PiHarnessService,
  type HarnessProvider,
} from "../src/runtime/pi-harness-service.js";

function createFixture() {
  const root = mkdtempSync(join(tmpdir(), "code-pilot-"));
  const workspace = join(root, "workspace");
  const tasksPath = join(root, "state", "tasks.json");
  const sessionsRoot = join(root, "state", "sessions");
  const auditPath = join(root, "state", "audit.jsonl");
  mkdirSync(workspace, { recursive: true });
  const taskService = new TaskService(tasksPath);
  const created = taskService.create("inspect and update the workspace", workspace);
  const planned = taskService.plan(created.id, "read README, then apply the approved change", "HEAD:test");
  taskService.approve(created.id, "tester", planned.planHash!, "HEAD:test");
  return { root, workspace, tasksPath, sessionsRoot, auditPath, taskService, taskId: created.id };
}

function scriptedProvider(responses: Parameters<ReturnType<typeof fauxProvider>["setResponses"]>[0]): HarnessProvider {
  const faux = fauxProvider();
  faux.setResponses(responses);
  const models = createModels();
  models.setProvider(faux.provider);
  return { models, model: faux.getModel() };
}

test("PI harness executes a tool loop and persists its session and audit trace", async () => {
  const fixture = createFixture();
  writeFileSync(join(fixture.workspace, "README.md"), "workspace content", "utf8");
  const provider = scriptedProvider([
    fauxAssistantMessage(fauxToolCall("read", { path: "README.md" }, { id: "read-1" }), {
      stopReason: "toolUse",
    }),
    fauxAssistantMessage("inspection complete"),
  ]);
  const harness = new PiHarnessService(fixture.taskService, provider, {
    sessionsRoot: fixture.sessionsRoot,
    auditPath: fixture.auditPath,
  });

  const result = await harness.run(fixture.taskId);

  assert.equal(result.status, "REVIEWING");
  assert.equal(result.finalText, "inspection complete");
  assert.ok(result.session.path && existsSync(result.session.path));
  assert.ok(result.events.some((event) => event.type === "pi.tool_execution_end"));
  assert.ok(result.events.some((event) => event.type === "policy.decision" && event.payload.allowed === true));
});

test("approved tasks may write inside the workspace", async () => {
  const fixture = createFixture();
  const provider = scriptedProvider([
    fauxAssistantMessage(fauxToolCall("write", { path: "result.txt", content: "approved\n" }), {
      stopReason: "toolUse",
    }),
    fauxAssistantMessage("write complete"),
  ]);
  const harness = new PiHarnessService(fixture.taskService, provider, {
    sessionsRoot: fixture.sessionsRoot,
    auditPath: fixture.auditPath,
  });

  await harness.run(fixture.taskId);

  assert.equal(readFileSync(join(fixture.workspace, "result.txt"), "utf8"), "approved\n");
});

test("workspace escapes and destructive shell commands are blocked before execution", async () => {
  const fixture = createFixture();
  const outside = join(fixture.root, "outside.txt");
  const marker = join(fixture.workspace, "should-not-exist.txt");
  writeFileSync(outside, "secret", "utf8");
  const provider = scriptedProvider([
    fauxAssistantMessage(fauxToolCall("read", { path: outside }), { stopReason: "toolUse" }),
    fauxAssistantMessage(
      fauxToolCall("bash", { command: `rm -rf \"${marker}\"` }),
      { stopReason: "toolUse" },
    ),
    fauxAssistantMessage("blocked calls handled"),
  ]);
  const harness = new PiHarnessService(fixture.taskService, provider, {
    sessionsRoot: fixture.sessionsRoot,
    auditPath: fixture.auditPath,
  });

  const result = await harness.run(fixture.taskId);

  const blocked = result.events.filter(
    (event) => event.type === "policy.decision" && event.payload.allowed === false,
  );
  assert.equal(blocked.length, 2);
  assert.equal(existsSync(marker), false);
});

test("a persisted PI session can be reopened and continued by a new service instance", async () => {
  const fixture = createFixture();
  const first = new PiHarnessService(
    fixture.taskService,
    scriptedProvider([fauxAssistantMessage("first pass complete")]),
    { sessionsRoot: fixture.sessionsRoot, auditPath: fixture.auditPath },
  );
  const initial = await first.run(fixture.taskId);
  const restoredTasks = new TaskService(fixture.tasksPath);
  const second = new PiHarnessService(
    restoredTasks,
    scriptedProvider([fauxAssistantMessage("continued from persisted context")]),
    { sessionsRoot: fixture.sessionsRoot, auditPath: fixture.auditPath },
  );

  const resumed = await second.resume(fixture.taskId);

  assert.equal(resumed.session.path, initial.session.path);
  assert.equal(resumed.finalText, "continued from persisted context");
  assert.equal(resumed.status, "REVIEWING");
  assert.ok(resumed.events.some((event) => event.type === "run.resumed"));
});
