import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { TaskRun, type TaskSessionRef, type TaskSnapshot } from "../domain/task.js";

export class TaskService {
  private readonly tasks = new Map<string, TaskRun>();

  constructor(private readonly storagePath = resolve(process.cwd(), ".forgepilot", "tasks.json")) {
    this.load();
  }

  create(goal: string, workspace: string): TaskSnapshot {
    const task = new TaskRun(goal, workspace);
    this.tasks.set(task.id, task);
    return this.persist(task);
  }

  plan(id: string, plan: string, snapshotVersion: string): TaskSnapshot {
    const task = this.requireTask(id);
    task.preparePlan(plan, snapshotVersion);
    return this.persist(task);
  }

  approve(id: string, operator: string, planHash: string, snapshotVersion: string): TaskSnapshot {
    const task = this.requireTask(id);
    task.approve(operator, planHash, snapshotVersion);
    return this.persist(task);
  }

  cancel(id: string, operator: string): TaskSnapshot {
    const task = this.requireTask(id);
    task.cancel(operator);
    return this.persist(task);
  }

  review(id: string): TaskSnapshot {
    const task = this.requireTask(id);
    task.beginReview();
    return this.persist(task);
  }

  complete(id: string): TaskSnapshot {
    const task = this.requireTask(id);
    task.complete();
    return this.persist(task);
  }

  fail(id: string, reason: string): TaskSnapshot {
    const task = this.requireTask(id);
    task.fail(reason);
    return this.persist(task);
  }

  attachSession(id: string, session: TaskSessionRef): TaskSnapshot {
    const task = this.requireTask(id);
    task.attachSession(session);
    return this.persist(task);
  }

  resumeExecution(id: string): TaskSnapshot {
    const task = this.requireTask(id);
    task.resumeExecution();
    return this.persist(task);
  }

  inspect(id: string): TaskSnapshot {
    return this.get(id);
  }

  run(id: string): TaskSnapshot {
    const snapshot = this.get(id);
    if (snapshot.status !== "RUNNING") throw new Error(`task is not approved for execution: ${snapshot.status}`);
    return snapshot;
  }

  resume(id: string): TaskSnapshot {
    return this.get(id);
  }

  trace(id: string): TaskSnapshot["events"] {
    return this.get(id).events;
  }

  get(id: string): TaskSnapshot {
    return this.requireTask(id).snapshot();
  }

  private requireTask(id: string): TaskRun {
    const task = this.tasks.get(id);
    if (!task) throw new Error(`task not found: ${id}`);
    return task;
  }

  private persist(task: TaskRun): TaskSnapshot {
    const snapshot = task.snapshot();
    mkdirSync(dirname(this.storagePath), { recursive: true });
    writeFileSync(
      this.storagePath,
      JSON.stringify([...this.tasks.values()].map((item) => item.snapshot()), null, 2),
      "utf-8",
    );
    return snapshot;
  }

  private load(): void {
    if (!existsSync(this.storagePath)) return;
    const snapshots = JSON.parse(readFileSync(this.storagePath, "utf-8")) as TaskSnapshot[];
    for (const snapshot of snapshots) this.tasks.set(snapshot.id, TaskRun.restore(snapshot));
  }
}
