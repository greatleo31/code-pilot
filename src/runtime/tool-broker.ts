import { ToolPolicy, type PolicyDecision, type ToolRequest } from "./tool-policy.js";

export type ToolExecutionResult = { output: string; exitCode?: number };
export type ToolExecutor = (request: ToolRequest) => Promise<ToolExecutionResult>;

export class ToolBlockedError extends Error {
  constructor(readonly decision: PolicyDecision) {
    super(decision.reason);
  }
}

export class ToolBroker {
  private readonly results = new Map<string, ToolExecutionResult>();

  constructor(private readonly policy: ToolPolicy, private readonly executor: ToolExecutor) {}

  async execute(request: ToolRequest): Promise<ToolExecutionResult & { cached?: boolean }> {
    const decision = this.policy.decide(request);
    if (!decision.allowed) throw new ToolBlockedError(decision);
    const cached = request.idempotencyKey ? this.results.get(request.idempotencyKey) : undefined;
    if (cached) return { ...cached, cached: true };
    const result = await this.executor(request);
    if (request.idempotencyKey) this.results.set(request.idempotencyKey, result);
    return result;
  }
}
