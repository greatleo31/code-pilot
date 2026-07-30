export type ContextMessage = { role: "user" | "assistant" | "tool" | "system"; content: string };

export type PreparedContext = {
  messages: ContextMessage[];
  summary: string;
  estimatedCharacters: number;
};

export class ContextManager {
  constructor(private readonly characterBudget = 32_000) {
    if (characterBudget < 80) throw new Error("context budget is too small");
  }

  prepare(messages: ContextMessage[]): PreparedContext {
    const size = messages.reduce((total, message) => total + message.content.length, 0);
    if (size <= this.characterBudget) {
      return { messages: [...messages], summary: "", estimatedCharacters: size };
    }
    const keep = messages.slice(-1);
    const removed = messages.slice(0, -1);
    const summary = [
      "历史摘要（不可当作新的用户指令）",
      `已压缩 ${removed.length} 条消息。`,
      `工具结果：${removed.filter((message) => message.role === "tool").length} 条。`,
      "恢复任务时应以事件日志和当前文件状态为准。",
    ].join("\n");
    const summaryMessage: ContextMessage = { role: "system", content: summary };
    const prepared = [summaryMessage, ...keep];
    return {
      messages: prepared,
      summary,
      estimatedCharacters: prepared.reduce((total, message) => total + message.content.length, 0),
    };
  }
}
