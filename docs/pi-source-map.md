# PI 0.83 源码地图

核对日期：2026-08-01。CodePilot 当前锁定 `@earendil-works/pi-agent-core@0.83.0` 与 `pi-ai@0.83.0`。上游 `main` 可能继续变化，分析源码时应以安装版本的声明文件和对应 Tag 为准。

## 模块边界

| 模块 | 关键入口 | 职责 |
| --- | --- | --- |
| `packages/ai` | `models.ts`、`providers/faux.ts` | Provider、Model、流式响应、工具调用内容块 |
| `packages/agent` | `agent-loop.ts` | Turn循环、模型调用、工具执行、停止条件 |
| `packages/agent` | `harness/agent-harness.ts` | Session、Hook、Context、工具和事件编排 |
| `packages/agent` | `harness/session/*` | JSONL会话、树形历史、恢复与分支 |
| `packages/agent` | `harness/tools/*` | Read/Edit/Write/Bash及TypeBox参数Schema |
| `packages/coding-agent` | `src/core/*` | CLI、交互模式、扩展、资源和模型配置 |

## CodePilot调用链

```mermaid
sequenceDiagram
    participant CLI
    participant Task as TaskService
    participant CP as PiHarnessService
    participant PI as PI AgentHarness
    participant Model
    participant Policy as ToolPolicy
    participant Tool
    participant Session as JSONL Session

    CLI->>Task: run(taskId)
    Task-->>CP: approved TaskSnapshot
    CP->>Session: create/open(taskId)
    CP->>PI: prompt(goal)
    PI->>Model: stream(messages, tools)
    Model-->>PI: toolCall(read)
    PI->>Policy: tool_call hook
    Policy-->>PI: allow/block
    PI->>Tool: execute(validated args)
    Tool-->>PI: toolResult
    PI->>Session: append messages/save point
    PI->>Model: next turn
    Model-->>PI: final text
    PI-->>CP: AssistantMessage
    CP->>Task: beginReview()
```

## 关键认识

- Agent不是一次模型调用，而是“模型响应、工具结果、下一轮模型调用”的循环。
- Function Calling只生成结构化调用意图；参数Schema校验和工具执行由Harness负责。
- `tool_call` Hook位于参数校验后、执行前，适合做策略阻断，但不等价于系统级Sandbox。
- PI Session持久化消息和树状态；CodePilot另外记录策略决策与运行事件。
- PI的恢复是上下文恢复。执行中的外部副作用仍需要幂等键、事务或补偿机制。

## 一手资料

- [PI仓库](https://github.com/earendil-works/pi)
- [PI Agent Core](https://github.com/earendil-works/pi/tree/main/packages/agent)
- [贡献规则](https://github.com/earendil-works/pi/blob/main/CONTRIBUTING.md)
- [安全边界](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/security.md)
- [容器化方案](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/containerization.md)
