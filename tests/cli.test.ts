import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

test("demo command runs an approved PI tool loop without model credentials", () => {
  const root = mkdtempSync(join(tmpdir(), "code-pilot-cli-"));
  const workspace = join(root, "workspace");
  mkdirSync(workspace, { recursive: true });
  writeFileSync(join(workspace, "README.md"), "demo workspace", "utf8");
  const cli = resolve(process.cwd(), "dist/src/cli.js");

  const result = spawnSync(process.execPath, [cli, "demo", workspace], {
    cwd: root,
    encoding: "utf8",
  });

  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout) as {
    ok: boolean;
    data: { status: string; finalText: string; session: { path: string } };
  };
  assert.equal(output.ok, true);
  assert.equal(output.data.status, "REVIEWING");
  assert.equal(output.data.finalText, "Demo completed after reading README.md.");
  assert.ok(output.data.session.path.endsWith(".jsonl"));
});
