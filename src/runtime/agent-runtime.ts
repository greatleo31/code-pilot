import { ContextManager, type ContextMessage } from "./context.js";
import { EventStore, type HarnessEvent } from "./event-store.js";
import { ToolBlockedError, ToolBroker } from "./tool-broker.js";
import type { ToolRequest } from "./tool-policy.js";

export type ToolCallOutput = {
  kind: "tool_call";
  callId: string;
  name: ToolRequest["name"];
  arguments: Record<string, unknown>;
};
export type TextOutput = { kind: "text"; text: string };
export type ModelOutput = ToolCallOutput | TextOutput;

export type ModelRequest = { runId: string; messages: ContextMessage[] };
export type ModelAdapter = { calls: number; next(request: ModelRequest): Promise<ModelOutput> };

export type AgentRunResult = {
  status: "COMPLETED" | "FAILED";
  text: string;
  events: HarnessEvent[];
};

export class AgentRuntime {
  constructor(
    private readonly model: ModelAdapter,
    private readonly broker: ToolBroker,
    private readonly store: EventStore,
    private readonly context = new ContextManager(),
    private readonly maxTurns = 16,
  ) {}

  async run(runId: string, goal: string, workspace: string): Promise<AgentRunResult> {
    this.store.append({ type: "run_started", runId, payload: { goal, workspace } });
    const messages: ContextMessage[] = [{ role: "user", content: goal }];
    let lastText = "";
    for (let turn = 0; turn < this.maxTurns; turn += 1) {
      const prepared = this.context.prepare(messages);
      const output = await this.model.next({ runId, messages: prepared.messages });
      if (output.kind === "text") {
        lastText = output.text;
        this.store.append({ type: "assistant_text", runId, payload: { text: output.text } });
        this.store.append({ type: "run_completed", runId, payload: { turns: turn + 1 } });
        return { status: "COMPLETED", text: lastText, events: this.store.events(runId) };
      }
      const request: ToolRequest = {
        name: output.name,
        arguments: { ...output.arguments, workspace },
        approved: false,
        idempotencyKey: `${runId}:${output.callId}`,
      };
      this.store.append({ type: "tool_started", runId, payload: { callId: output.callId, name: output.name } });
      try {
        const result = await this.broker.execute(request);
        this.store.append({ type: "tool_succeeded", runId, payload: { callId: output.callId, output: result.output } });
        messages.push({ role: "assistant", content: `[tool_call ${output.name}]` });
        messages.push({ role: "tool", content: result.output });
      } catch (error) {
        const reason = error instanceof ToolBlockedError ? error.message : String(error);
        this.store.append({
          type: error instanceof ToolBlockedError ? "tool_blocked" : "tool_failed",
          runId,
          payload: { callId: output.callId, reason },
        });
        messages.push({ role: "tool", content: `工具未执行：${reason}` });
      }
    }
    this.store.append({ type: "run_failed", runId, payload: { reason: "maximum turns exceeded" } });
    return { status: "FAILED", text: lastText, events: this.store.events(runId) };
  }
}
