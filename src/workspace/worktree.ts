import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

export type CommandRunner = (command: string, args: string[], cwd?: string) => void;

export const nativeRunner: CommandRunner = (command, args, cwd) => {
  execFileSync(command, args, { cwd, stdio: "pipe" });
};

export class WorktreeManager {
  constructor(private readonly runner: CommandRunner = nativeRunner) {}

  create(repository: string, path: string, branch: string): void {
    const repo = resolve(repository);
    const worktree = resolve(path);
    if (!existsSync(repo)) throw new Error(`repository does not exist: ${repo}`);
    this.runner("git", ["worktree", "add", "-b", branch, worktree], repo);
  }

  remove(repository: string, path: string): void {
    const repo = resolve(repository);
    const worktree = resolve(path);
    if (!existsSync(repo)) throw new Error(`repository does not exist: ${repo}`);
    this.runner("git", ["worktree", "remove", "--force", worktree], repo);
  }
}
