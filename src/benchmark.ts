import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { createDemoProvider } from "./runtime/demo-provider.js";
import { PiHarnessService } from "./runtime/pi-harness-service.js";
import { TaskService } from "./runtime/task-service.js";

const runCount = 20;
const root = mkdtempSync(join(tmpdir(), "code-pilot-benchmark-"));
const workspace = join(root, "workspace");
const tasks = new TaskService(join(root, "state", "tasks.json"));
const sessionsRoot = join(root, "state", "sessions");
const auditPath = join(root, "state", "audit.jsonl");
mkdirSync(workspace, { recursive: true });
writeFileSync(join(workspace, "README.md"), "benchmark fixture", "utf8");

let successfulRuns = 0;
let policyDecisions = 0;
let completedToolCalls = 0;
const durations: number[] = [];

for (let index = 0; index < runCount; index += 1) {
  const created = tasks.create(`benchmark run ${index + 1}`, workspace);
  const planned = tasks.plan(created.id, "Read README.md and complete", `fixture:${index + 1}`);
  tasks.approve(created.id, "benchmark", planned.planHash!, `fixture:${index + 1}`);
  const harness = new PiHarnessService(tasks, createDemoProvider(), { sessionsRoot, auditPath });
  const startedAt = performance.now();
  const result = await harness.run(created.id);
  durations.push(performance.now() - startedAt);
  if (result.status === "REVIEWING" && result.finalText.includes("Demo completed")) successfulRuns += 1;
  policyDecisions += result.events.filter((event) => event.type === "policy.decision").length;
  completedToolCalls += result.events.filter((event) => event.type === "pi.tool_execution_end").length;
}

const totalDurationMs = durations.reduce((total, duration) => total + duration, 0);
const report = {
  provider: "PI faux provider",
  runs: runCount,
  successfulRuns,
  successRate: successfulRuns / runCount,
  policyDecisions,
  completedToolCalls,
  averageDurationMs: Math.round((totalDurationMs / runCount) * 100) / 100,
  maximumDurationMs: Math.round(Math.max(...durations) * 100) / 100,
};

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (successfulRuns !== runCount) process.exitCode = 1;
