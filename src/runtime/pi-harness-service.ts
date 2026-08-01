import { resolve } from "node:path";
import {
  AgentHarness,
  JsonlSessionRepo,
  NodeExecutionEnv,
  createBashTool,
  createEditTool,
  createReadTool,
  createWriteTool,
  type AgentHarnessEvent,
  type ExecutionToolContext,
  type JsonlSessionMetadata,
} from "@earendil-works/pi-agent-core/node";
import type { Model, Models } from "@earendil-works/pi-ai";
import type { TaskSessionRef, TaskSnapshot } from "../domain/task.js";
import { AuditStore, type AuditEvent } from "./audit-store.js";
import { TaskService } from "./task-service.js";
import { ToolPolicy } from "./tool-policy.js";

export type HarnessProvider = {
  models: Models;
  model: Model<string>;
};

export type PiHarnessServiceOptions = {
  sessionsRoot?: string;
  auditPath?: string;
};

export type HarnessRunResult = {
  taskId: string;
  status: TaskSnapshot["status"];
  finalText: string;
  session: TaskSessionRef;
  events: AuditEvent[];
};

export class PiHarnessService {
  private readonly sessionsRoot: string;
  private readonly audit: AuditStore;

  constructor(
    private readonly tasks: TaskService,
    private readonly provider: HarnessProvider,
    options: PiHarnessServiceOptions = {},
  ) {
    this.sessionsRoot = resolve(options.sessionsRoot ?? ".forgepilot/sessions");
    this.audit = new AuditStore(resolve(options.auditPath ?? ".forgepilot/audit.jsonl"));
  }

  async run(taskId: string): Promise<HarnessRunResult> {
    return this.execute(this.tasks.run(taskId), false);
  }

  async resume(taskId: string): Promise<HarnessRunResult> {
    const current = this.tasks.get(taskId);
    if (!current.session) throw new Error(`task has no persisted PI session: ${taskId}`);
    const task = this.tasks.resumeExecution(taskId);
    this.audit.append(taskId, "run.resumed", { sessionId: current.session.id });
    return this.execute(task, true);
  }

  trace(taskId: string): AuditEvent[] {
    return this.audit.events(taskId);
  }

  private async execute(initialTask: TaskSnapshot, resuming: boolean): Promise<HarnessRunResult> {
    const taskId = initialTask.id;
    const executionEnv = new NodeExecutionEnv({ cwd: initialTask.workspace });
    const storageEnv = new NodeExecutionEnv({ cwd: process.cwd() });
    const sessions = new JsonlSessionRepo({ fs: storageEnv, sessionsRoot: this.sessionsRoot });
    let task = initialTask;

    try {
      const session = task.session
        ? await sessions.open(task.session as JsonlSessionMetadata)
        : await sessions.create({ cwd: task.workspace, id: task.id, metadata: { taskId } });
      const sessionMetadata = await session.getMetadata();
      if (!task.session) task = this.tasks.attachSession(taskId, sessionMetadata);
      const policy = new ToolPolicy({ workspaceRoot: task.workspace, allowNetwork: false });
      const tools = [createReadTool(), createEditTool(), createWriteTool(), createBashTool()];
      const harness = new AgentHarness<ExecutionToolContext>({
        session,
        models: this.provider.models,
        model: this.provider.model,
        tools,
        toolContext: { env: executionEnv },
        systemPrompt: buildSystemPrompt(task),
      });

      harness.subscribe((event) => {
        this.audit.append(taskId, `pi.${event.type}`, summarizeEvent(event));
      });
      harness.on("tool_call", (event) => {
        const decision = policy.decide({
          name: event.toolName,
          arguments: event.input,
          workspace: task.workspace,
          approved: task.status === "RUNNING",
          idempotencyKey: `${taskId}:${event.toolCallId}`,
        });
        this.audit.append(taskId, "policy.decision", {
          toolCallId: event.toolCallId,
          toolName: event.toolName,
          allowed: decision.allowed,
          reason: decision.reason,
          requiresApproval: decision.requiresApproval,
        });
        return decision.allowed ? undefined : { block: true, reason: decision.reason };
      });

      this.audit.append(taskId, resuming ? "run.continuing" : "run.started", {
        sessionId: sessionMetadata.id,
      });
      const finalMessage = await harness.prompt(
        resuming
          ? "Continue the approved task from the persisted session. Re-check the current workspace before acting."
          : task.goal,
      );
      const finalText = finalMessage.content
        .flatMap((part) => (part.type === "text" ? [part.text] : []))
        .join("");
      if (finalMessage.stopReason === "error" || finalMessage.stopReason === "aborted") {
        task = this.tasks.fail(taskId, finalMessage.errorMessage ?? finalMessage.stopReason);
        this.audit.append(taskId, "run.failed", {
          stopReason: finalMessage.stopReason,
          error: finalMessage.errorMessage ?? "",
        });
      } else {
        task = this.tasks.review(taskId);
        this.audit.append(taskId, "run.completed", { stopReason: finalMessage.stopReason });
      }
      return {
        taskId,
        status: task.status,
        finalText,
        session: task.session!,
        events: this.audit.events(taskId),
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      task = this.tasks.fail(taskId, reason);
      this.audit.append(taskId, "run.failed", { error: reason });
      throw error;
    } finally {
      await Promise.all([executionEnv.cleanup(), storageEnv.cleanup()]);
    }
  }
}

function buildSystemPrompt(task: TaskSnapshot): string {
  return [
    "You are executing an approved coding task.",
    `Workspace: ${task.workspace}`,
    `Goal: ${task.goal}`,
    `Approved plan: ${task.plan ?? "No plan text available."}`,
    "Use only the registered tools. Treat blocked tool results as policy decisions and choose a safer action.",
  ].join("\n");
}

function summarizeEvent(event: AgentHarnessEvent): Record<string, unknown> {
  if (event.type === "tool_execution_start" || event.type === "tool_execution_end") {
    return {
      toolCallId: event.toolCallId,
      toolName: event.toolName,
      ...(event.type === "tool_execution_end" ? { isError: event.isError } : {}),
    };
  }
  if (event.type === "tool_call" || event.type === "tool_result") {
    return { toolCallId: event.toolCallId, toolName: event.toolName };
  }
  if (event.type === "message_end") return { role: event.message.role };
  if (event.type === "turn_end") return { toolResultCount: event.toolResults.length };
  return {};
}
