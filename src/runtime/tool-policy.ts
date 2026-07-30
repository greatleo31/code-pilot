import { resolve, sep } from "node:path";

export type ToolRequest = {
  name: "read" | "search" | "git_diff" | "edit" | "write" | "bash";
  arguments: Record<string, unknown>;
  approved: boolean;
  workspace?: string;
  idempotencyKey?: string;
};

export type PolicyDecision = { allowed: boolean; reason: string; requiresApproval: boolean };

const destructiveShell = [
  /\brm\s+(-[a-z]*f|--force)/i,
  /\bdel\s+(\/s|\/q)/i,
  /\bformat\b/i,
  /\bgit\s+reset\s+--hard\b/i,
  /\bshutdown\b/i,
];
const networkShell = [/\bcurl\b/i, /\bwget\b/i, /\bInvoke-WebRequest\b/i, /\bnpm\s+publish\b/i, /\bgit\s+push\b/i];

export class ToolPolicy {
  constructor(
    private readonly options: {
      workspaceRoot?: string;
      allowNetwork?: boolean;
      mcpAllowlist?: readonly string[];
    } = {},
  ) {}

  decide(request: ToolRequest): PolicyDecision {
    const workspace = String(request.workspace ?? request.arguments.workspace ?? "");
    const root = this.options.workspaceRoot;
    if (root && workspace && !isWithin(workspace, root)) {
      return { allowed: false, reason: "workspace is outside configured root", requiresApproval: false };
    }
    const mcpName = typeof request.arguments.mcpTool === "string" ? request.arguments.mcpTool : undefined;
    if (mcpName && this.options.mcpAllowlist && !this.options.mcpAllowlist.includes(mcpName)) {
      return { allowed: false, reason: "MCP tool is not allowlisted", requiresApproval: false };
    }
    if (["read", "search", "git_diff"].includes(request.name)) {
      return { allowed: true, reason: "read-only tool", requiresApproval: false };
    }
    if (request.name === "bash") {
      const command = String(request.arguments.command ?? "");
      if (destructiveShell.some((pattern) => pattern.test(command))) {
        return { allowed: false, reason: "destructive shell command denied", requiresApproval: true };
      }
      if (!this.options.allowNetwork && networkShell.some((pattern) => pattern.test(command))) {
        return { allowed: false, reason: "network command denied by offline policy", requiresApproval: true };
      }
    }
    if (!request.approved) {
      return { allowed: false, reason: "state-changing tool requires reviewed-plan approval", requiresApproval: true };
    }
    return { allowed: true, reason: "approved state-changing tool", requiresApproval: true };
  }
}

function isWithin(candidate: string, root: string): boolean {
  const resolvedCandidate = resolve(candidate);
  const resolvedRoot = resolve(root);
  return resolvedCandidate === resolvedRoot || resolvedCandidate.startsWith(`${resolvedRoot}${sep}`);
}
