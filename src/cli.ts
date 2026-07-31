#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { TaskService } from "./runtime/task-service.js";

const service = new TaskService();
const [command, ...args] = process.argv.slice(2);

function emit(value: object): void {
  process.stdout.write(`${JSON.stringify({ ok: true, data: value })}\n`);
}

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
  if (!taskId || !operator || !planHash || !version) throw new Error("usage: forge approve <task-id> <operator> <plan-hash> <snapshot-version>");
  emit(service.approve(taskId, operator, planHash, version));
} else if (command === "run") {
  const [taskId] = args;
  if (!taskId) throw new Error("usage: forge run <task-id>");
  emit(service.run(taskId));
} else if (command === "resume") {
  const [taskId] = args;
  if (!taskId) throw new Error("usage: forge resume <task-id>");
  emit(service.resume(taskId));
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
  emit({ taskId, events: service.trace(taskId) });
} else {
  process.stderr.write("Commands: forge create | plan | plan-file | approve | run | resume | inspect | review | complete | cancel | trace\n");
  process.exitCode = 1;
}
