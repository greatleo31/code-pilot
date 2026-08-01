# CodePilot

CodePilot is a policy-first execution layer built on PI's `AgentHarness`. PI owns the model loop, tool validation, tool execution, and session context; CodePilot adds reviewed task plans, workspace policy, audit traces, and task-to-session recovery.

## Verified capabilities

- Reviewed task lifecycle: create, plan, approve, run, review, and complete
- Real PI `AgentHarness` tool loop with `read`, `edit`, `write`, and `bash`
- Pre-execution policy hook for workspace paths, write approval, destructive commands, and network commands
- PI JSONL sessions associated with durable CodePilot task snapshots
- Append-only JSONL audit events for PI lifecycle events and policy decisions
- Deterministic faux-provider demo and integration tests without model credentials

## Current limits

- The workspace policy is an in-process guard, not an operating-system sandbox.
- Lexical path checks do not yet close every symlink race or shell escape.
- Resume continues from persisted messages; it does not provide exactly-once recovery for an in-flight tool call.
- Docker, Git Worktree, and DAG modules are experiments and are not connected to the PI execution path.
- Real provider authentication is not wired into the CLI yet. `--demo` is deliberately required for execution.

## Development

```bash
npm ci --ignore-scripts
npm run check
npm test
npm run demo
npm run benchmark
```

The demo uses PI's scripted faux provider to execute a deterministic `read` tool call and stores state under `.forgepilot/`.

## Learning notes

- [PI source map](docs/pi-source-map.md)
- [AI application interview map](docs/ai-agent-interview-map.md)
- [GitHub contribution workflow](docs/github-workflow.md)

## CLI

```bash
node dist/src/cli.js create "inspect tests" C:\path\to\repo
node dist/src/cli.js plan <task-id> HEAD:abc123 "read tests, then patch"
node dist/src/cli.js approve <task-id> <operator> <plan-hash> HEAD:abc123
node dist/src/cli.js run <task-id> --demo
node dist/src/cli.js resume <task-id> --demo
node dist/src/cli.js trace <task-id>
```

CodePilot does not push branches, open pull requests, enable container networking, or expose host secrets by default.
