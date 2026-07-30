export type TaskNode = { id: string; goal: string; dependsOn: string[] };
export type TaskExecutor = (node: TaskNode) => Promise<void>;

export class TaskGraphError extends Error {}

export class TaskGraphScheduler {
  constructor(private readonly maxParallel: number, private readonly executor: TaskExecutor) {
    if (maxParallel < 1) throw new TaskGraphError("maxParallel must be positive");
  }

  async run(nodes: TaskNode[]): Promise<void> {
    const nodeMap = new Map(nodes.map((node) => [node.id, node]));
    if (nodeMap.size !== nodes.length) throw new TaskGraphError("duplicate task id");
    for (const node of nodes) {
      for (const dependency of node.dependsOn) {
        if (!nodeMap.has(dependency)) throw new TaskGraphError(`unknown dependency: ${dependency}`);
      }
    }
    const completed = new Set<string>();
    const pending = new Set(nodes.map((node) => node.id));
    const running = new Map<string, Promise<void>>();
    while (pending.size || running.size) {
      const ready = nodes.filter(
        (node) => pending.has(node.id) && node.dependsOn.every((dependency) => completed.has(dependency)),
      );
      while (ready.length && running.size < this.maxParallel) {
        const node = ready.shift()!;
        pending.delete(node.id);
        running.set(node.id, this.executor(node));
      }
      if (!running.size) throw new TaskGraphError("dependency cycle detected");
      const settled = await Promise.race(
        [...running.entries()].map(async ([id, promise]) => {
          await promise;
          return id;
        }),
      );
      running.delete(settled);
      completed.add(settled);
    }
  }
}
