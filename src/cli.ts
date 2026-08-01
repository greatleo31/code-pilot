#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AuditStore } from "./runtime/audit-store.js";
import { createDemoProvider } from "./runtime/demo-provider.js";
import { PiHarnessService } from "./runtime/pi-harness-service.js";
import { TaskService } from "./runtime/task-service.js";

const service = new TaskService();
const [command, ...args] = process.argv.slice(2);

function emit(value: object): void {
  process.stdout.write(`${JSON.stringify({ ok: true, data: value })}\n`);
}

async function main(): Promise<void> {
  if (command === "create") {
    const [goal, workspace] = args;
    if (!goal || !workspace) throw new Error("usage: forge create <goal> <workspace>");
    emit(service.create(goal, workspace));
  } else if (command === "plan") {
    const [taskId, version, ...planParts] = args;
    const plan = planParts.join(" ");
    if (!taskId || !version || !plan) throw new Error("usage: forge plan <task-id> <snapshot-version> <plan>");
    emit(service.plan(taskId, plan, version));
  } else if (command === "plan-file") {
    const [taskId, version, file] = args;
    if (!taskId || !version || !file) throw new Error("usage: forge plan-file <task-id> <snapshot-version> <plan-file>");
    emit(service.plan(taskId, readFileSync(file, "utf-8"), version));
  } else if (command === "approve") {
    const [taskId, operator, planHash, version] = args;
    if (!taskId || !operator || !planHash || !version) {
      throw new Error("usage: forge approve <task-id> <operator> <plan-hash> <snapshot-version>");
    }
    emit(service.approve(taskId, operator, planHash, version));
  } else if (command === "run" || command === "resume") {
    const [taskId, mode] = args;
    if (!taskId || mode !== "--demo") throw new Error(`usage: forge ${command} <task-id> --demo`);
    const harness = new PiHarnessService(service, createDemoProvider(command));
    emit(command === "run" ? await harness.run(taskId) : await harness.resume(taskId));
  } else if (command === "demo") {
    const workspace = resolve(args[0] ?? process.cwd());
    const created = service.create("Inspect README.md through the PI tool loop", workspace);
    const planned = service.plan(created.id, "Read README.md and report completion", "demo-fixture");
    service.approve(created.id, "demo-user", planned.planHash!, "demo-fixture");
    emit(await new PiHarnessService(service, createDemoProvider()).run(created.id));
  } else if (command === "inspect") {
    const [taskId] = args;
    if (!taskId) throw new Error("usage: forge inspect <task-id>");
    emit(service.inspect(taskId));
  } else if (command === "review") {
    const [taskId] = args;
    if (!taskId) throw new Error("usage: forge review <task-id>");
    emit(service.review(taskId));
  } else if (command === "complete") {
    const [taskId] = args;
    if (!taskId) throw new Error("usage: forge complete <task-id>");
    emit(service.complete(taskId));
  } else if (command === "cancel") {
    const [taskId, operator] = args;
    if (!taskId || !operator) throw new Error("usage: forge cancel <task-id> <operator>");
    emit(service.cancel(taskId, operator));
  } else if (command === "trace") {
    const [taskId] = args;
    if (!taskId) throw new Error("usage: forge trace <task-id>");
    const audit = new AuditStore(resolve(".forgepilot/audit.jsonl"));
    emit({ taskId, taskEvents: service.trace(taskId), harnessEvents: audit.events(taskId) });
  } else {
    throw new Error(
      "Commands: forge create | plan | plan-file | approve | run | resume | demo | inspect | review | complete | cancel | trace",
    );
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${JSON.stringify({ ok: false, error: message })}\n`);
  process.exitCode = 1;
});
