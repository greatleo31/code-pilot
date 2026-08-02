import { createHash, randomUUID } from "node:crypto";

export const taskStatuses = [
  "DRAFT",
  "PLANNED",
  "WAITING_APPROVAL",
  "RUNNING",
  "REVIEWING",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
] as const;

export type TaskStatus = (typeof taskStatuses)[number];

export type TaskEvent = {
  at: string;
  type: string;
  detail: string;
};

export type TaskSessionRef = {
  id: string;
  createdAt: string;
  cwd: string;
  path: string;
  parentSessionPath?: string;
  metadata?: Record<string, unknown>;
};

export type TaskSnapshot = {
  id: string;
  goal: string;
  workspace: string;
  status: TaskStatus;
  plan?: string;
  planHash?: string;
  snapshotVersion?: string;
  approvedBy?: string;
  session?: TaskSessionRef;
  events: TaskEvent[];
};

export class TaskStateError extends Error {}

export class TaskRun {
  readonly id: string;
  readonly goal: string;
  readonly workspace: string;
  private events: TaskEvent[] = [];
  private status: TaskStatus = "DRAFT";
  private plan?: string;
  private planHash?: string;
  private snapshotVersion?: string;
  private approvedBy?: string;
  private session?: TaskSessionRef;

  constructor(goal: string, workspace: string, id: string = randomUUID(), restored?: TaskSnapshot) {
    if (!goal.trim() || !workspace.trim()) throw new TaskStateError("goal and workspace are required");
    this.id = id;
    this.goal = goal;
    this.workspace = workspace;
    if (restored) {
      this.status = restored.status;
      this.plan = restored.plan;
      this.planHash = restored.planHash;
      this.snapshotVersion = restored.snapshotVersion;
      this.approvedBy = restored.approvedBy;
      this.session = restored.session ? structuredClone(restored.session) : undefined;
      this.events = restored.events.map((event) => ({ ...event }));
      return;
    }
    this.record("TASK_CREATED", goal);
  }

  static restore(snapshot: TaskSnapshot): TaskRun {
    return new TaskRun(snapshot.goal, snapshot.workspace, snapshot.id, snapshot);
  }

  preparePlan(plan: string, snapshotVersion: string): string {
    if (this.status !== "DRAFT" && this.status !== "PLANNED") {
      throw new TaskStateError(`cannot prepare plan from ${this.status}`);
    }
    if (!plan.trim() || !snapshotVersion.trim()) throw new TaskStateError("plan and snapshot version are required");
    this.plan = plan;
    this.snapshotVersion = snapshotVersion;
    this.planHash = createHash("sha256").update(`${plan}\n${snapshotVersion}`).digest("hex");
    this.status = "WAITING_APPROVAL";
    this.record("PLAN_READY", this.planHash);
    return this.planHash;
  }

  approve(operator: string, planHash: string, snapshotVersion: string): void {
    if (this.status === "RUNNING" && this.approvedBy === operator) return;
    if (this.status !== "WAITING_APPROVAL") throw new TaskStateError(`cannot approve from ${this.status}`);
    if (!operator.trim() || planHash !== this.planHash || snapshotVersion !== this.snapshotVersion) {
      throw new TaskStateError("approval does not match the reviewed plan snapshot");
    }
    this.approvedBy = operator;
    this.status = "RUNNING";
    this.record("PLAN_APPROVED", operator);
  }

  beginReview(): void {
    this.transition("RUNNING", "REVIEWING", "REVIEW_STARTED");
  }

  resumeExecution(): void {
    if (this.status === "RUNNING") return;
    if (this.status !== "REVIEWING" && this.status !== "FAILED") {
      throw new TaskStateError(`cannot resume execution from ${this.status}`);
    }
    this.status = "RUNNING";
    this.record("TASK_RESUMED", this.session?.id ?? "without-session");
  }

  attachSession(session: TaskSessionRef): void {
    if (this.status !== "RUNNING") throw new TaskStateError(`cannot attach session from ${this.status}`);
    if (this.session?.id === session.id && this.session.path === session.path) return;
    this.session = structuredClone(session);
    this.record("SESSION_ATTACHED", session.id);
  }

  complete(): void {
    this.transition("REVIEWING", "COMPLETED", "TASK_COMPLETED");
  }

  fail(reason: string): void {
    if (["COMPLETED", "CANCELLED"].includes(this.status)) throw new TaskStateError(`cannot fail from ${this.status}`);
    this.status = "FAILED";
    this.record("TASK_FAILED", reason);
  }

  cancel(operator: string): void {
    if (["COMPLETED", "FAILED", "CANCELLED"].includes(this.status)) {
      throw new TaskStateError(`cannot cancel from ${this.status}`);
    }
    this.status = "CANCELLED";
    this.record("TASK_CANCELLED", operator);
  }

  snapshot(): TaskSnapshot {
    return {
      id: this.id,
      goal: this.goal,
      workspace: this.workspace,
      status: this.status,
      plan: this.plan,
      planHash: this.planHash,
      snapshotVersion: this.snapshotVersion,
      approvedBy: this.approvedBy,
      session: this.session ? structuredClone(this.session) : undefined,
      events: [...this.events],
    };
  }

  private transition(expected: TaskStatus, next: TaskStatus, event: string): void {
    if (this.status !== expected) throw new TaskStateError(`expected ${expected}, got ${this.status}`);
    this.status = next;
    this.record(event, next);
  }

  private record(type: string, detail: string): void {
    this.events.push({ at: new Date().toISOString(), type, detail });
  }
}
