import { resolve } from "node:path";

export type SandboxRequest = {
  image: string;
  worktree: string;
  command: string[];
  allowNetwork?: boolean;
  cpus?: number;
  memory?: string;
  timeoutMs?: number;
};

export type SandboxResult = { exitCode: number; stdout: string; stderr: string };
export type DockerRunner = (args: string[]) => Promise<SandboxResult>;

export class DockerSandbox {
  constructor(private readonly runner: DockerRunner) {}

  execute(request: SandboxRequest): Promise<SandboxResult> {
    if (!request.image.trim() || !request.command.length) throw new Error("image and command are required");
    const args = [
      "run",
      "--rm",
      request.allowNetwork ? "--network=bridge" : "--network=none",
      "--read-only",
      "--cpus",
      String(request.cpus ?? 2),
      "--memory",
      request.memory ?? "2g",
      "--mount",
      `type=bind,src=${resolve(request.worktree)},dst=/workspace,rw`,
      "--workdir",
      "/workspace",
      request.image,
      ...request.command,
    ];
    return this.runner(args);
  }
}
