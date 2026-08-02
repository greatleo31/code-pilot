import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

export type AuditEvent = {
  sequence: number;
  at: string;
  taskId: string;
  type: string;
  payload: Record<string, unknown>;
};

export class AuditStore {
  private readonly log: AuditEvent[];
  private sequence: number;

  constructor(private readonly storagePath: string) {
    this.log = this.load();
    this.sequence = this.log.reduce((maximum, event) => Math.max(maximum, event.sequence), 0);
  }

  append(taskId: string, type: string, payload: Record<string, unknown> = {}): AuditEvent {
    const event: AuditEvent = {
      sequence: ++this.sequence,
      at: new Date().toISOString(),
      taskId,
      type,
      payload: structuredClone(payload),
    };
    mkdirSync(dirname(this.storagePath), { recursive: true });
    appendFileSync(this.storagePath, `${JSON.stringify(event)}\n`, "utf8");
    this.log.push(event);
    return structuredClone(event);
  }

  events(taskId: string): AuditEvent[] {
    return this.log.filter((event) => event.taskId === taskId).map((event) => structuredClone(event));
  }

  private load(): AuditEvent[] {
    if (!existsSync(this.storagePath)) return [];
    return readFileSync(this.storagePath, "utf8")
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line) as AuditEvent);
  }
}
