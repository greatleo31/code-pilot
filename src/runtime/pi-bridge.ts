import type { Api, Context, Model } from "@earendil-works/pi-ai";
import { completeSimple } from "@earendil-works/pi-ai/compat";
import type { ContextMessage } from "./context.js";
import type { ModelAdapter, ModelOutput, ModelRequest } from "./agent-runtime.js";

export type PiAgentOptions = {
  systemPrompt: string;
  model: Model<Api>;
};

/**
 * Keeps Pi as the agent-loop implementation while ForgePilot owns policy,
 * approval, worktree isolation and task lifecycle.
 */
function toPiContext(options: PiAgentOptions, messages: ContextMessage[]): Context {
  return {
    systemPrompt: options.systemPrompt,
    messages: messages.map((message) => ({
      role: "user",
      content: message.content,
      timestamp: Date.now(),
    })),
  };
}

export function createPiModelAdapter(options: PiAgentOptions): ModelAdapter {
  return {
    calls: 0,
    async next(request: ModelRequest): Promise<ModelOutput> {
      const response = await completeSimple(options.model, toPiContext(options, request.messages));
      const text = response.content
        .filter((item): item is { type: "text"; text: string } => item.type === "text")
        .map((item) => item.text)
        .join("");
      return { kind: "text", text };
    },
  };
}
