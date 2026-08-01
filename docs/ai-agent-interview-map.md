# AI应用开发概念与项目映射

| 概念 | PI/CodePilot中的位置 | 可验证实验 | 常见追问 |
| --- | --- | --- | --- |
| Agent与Workflow | PI `agent-loop` | faux响应先调用工具再返回文本 | Agent何时停止，如何避免死循环？ |
| Function Calling | `fauxToolCall`、PI Tool Schema | 构造合法和非法参数 | 模型调用工具是否等于执行工具？ |
| 流式响应 | PI `Models.streamSimple` | 观察`message_update`事件 | 流中断后如何处理部分消息？ |
| Context Engineering | PI Harness Context Hook | 检查第二轮输入包含ToolResult | 什么信息该进入上下文？ |
| Session/Memory | PI JSONL Session | 重建服务实例后`resume` | Session与长期Memory有什么区别？ |
| Human-in-the-loop | `TaskRun.approve` | 篡改Plan Hash后审批失败 | 按计划审批和逐工具审批如何取舍？ |
| 工具安全 | `ToolPolicy` Hook | 越界路径、`rm -rf`、网络命令 | 正则策略为什么不是Sandbox？ |
| 错误反馈 | PI ToolResult `isError` | 工具被阻止后模型继续下一轮 | 错误应该抛出还是反馈给模型？ |
| Abort与超时 | PI AbortSignal、Bash timeout | 定向测试超时事件 | 如何终止子进程树？ |
| 可观测性 | `AuditStore` | 查询完整工具事件顺序 | Trace需要记录哪些字段，如何脱敏？ |
| 恢复与幂等 | Task Session引用 | 跨实例重开JSONL Session | 为什么恢复不等于Exactly-once？ |
| RAG | PI Core未内置 | 单独说明检索可作为工具接入 | RAG与Agent Memory有什么区别？ |
| MCP | PI明确不内置 | 作为扩展而非核心依赖讨论 | MCP解决协议问题还是安全问题？ |
| 评测 | `npm run benchmark` | 20次faux确定性运行 | 离线评测与真实模型评测差异？ |

## 三分钟项目介绍结构

1. PI已经提供成熟Loop，因此项目不重复造轮子，而是在其Hook和Session API上构建策略执行层。
2. CodePilot要求任务先生成计划并绑定哈希，审批后才允许写工具；越界路径、网络和明显破坏性命令仍会阻止。
3. PI负责工具Schema、Loop和JSONL上下文，CodePilot记录任务状态与Audit Trace，并能跨进程重开Session。
4. faux provider使工具循环、阻断和恢复测试完全确定；真实模型与OS级隔离仍是后续验证项。
