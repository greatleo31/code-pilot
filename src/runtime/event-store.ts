export type HarnessEventType =
  | "run_started"
  | "assistant_text"
  | "tool_started"
  | "tool_blocked"
  | "tool_succeeded"
  | "tool_failed"
  | "run_completed"
  | "run_failed"
  | "run_cancelled";

export type HarnessEvent = {
  sequence: number;
  at: string;
  type: HarnessEventType;
  runId: string;
  payload: Record<string, unknown>;
};

export type ReplayedRun = {
  runId: string;
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";
  lastText: string;
  pendingToolCalls: string[];
};

export class EventStore {
  private readonly log: HarnessEvent[] = [];
  private sequence = 0;

  append(event: Omit<HarnessEvent, "sequence" | "at">): HarnessEvent {
    const persisted: HarnessEvent = { ...event, sequence: ++this.sequence, at: new Date().toISOString() };
    this.log.push(persisted);
    return persisted;
  }

  appendMany(events: Array<Omit<HarnessEvent, "sequence" | "at">>): void {
    for (const event of events) this.append(event);
  }

  snapshot(runId: string): ReplayedRun {
    return this.replay(runId);
  }

  export(): HarnessEvent[] {
    return this.log.map((event) => ({ ...event, payload: { ...event.payload } }));
  }

  import(events: HarnessEvent[]): void {
    this.log.length = 0;
    this.log.push(...events.map((event) => ({ ...event, payload: { ...event.payload } })));
    this.sequence = this.log.reduce((max, event) => Math.max(max, event.sequence), 0);
  }

  events(runId: string): HarnessEvent[] {
    return this.log.filter((event) => event.runId === runId).map((event) => ({ ...event, payload: { ...event.payload } }));
  }

  findToolResult(runId: string, callId: string): string | undefined {
    const event = this.events(runId).find(
      (item) => item.type === "tool_succeeded" && item.payload.callId === callId,
    );
    return typeof event?.payload.output === "string" ? event.payload.output : undefined;
  }

  replay(runId: string): ReplayedRun {
    const state: ReplayedRun = { runId, status: "PENDING", lastText: "", pendingToolCalls: [] };
    for (const event of this.events(runId)) {
      if (event.type === "run_started") state.status = "RUNNING";
      if (event.type === "assistant_text") state.lastText = String(event.payload.text ?? "");
      if (event.type === "tool_started") state.pendingToolCalls.push(String(event.payload.callId));
      if (["tool_succeeded", "tool_failed", "tool_blocked"].includes(event.type)) {
        state.pendingToolCalls = state.pendingToolCalls.filter((callId) => callId !== String(event.payload.callId));
      }
      if (event.type === "run_completed") state.status = "COMPLETED";
      if (event.type === "run_failed") state.status = "FAILED";
      if (event.type === "run_cancelled") state.status = "CANCELLED";
    }
    return state;
  }
}
