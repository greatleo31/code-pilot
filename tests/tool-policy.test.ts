import assert from "node:assert/strict";
import test from "node:test";
import { ToolPolicy } from "../src/runtime/tool-policy.js";

test("read-only tools are allowed without approval", () => {
  const decision = new ToolPolicy().decide({ name: "read", arguments: { path: "README.md" }, approved: false });
  assert.equal(decision.allowed, true);
});

test("state-changing and destructive tools are controlled", () => {
  const policy = new ToolPolicy();
  assert.equal(policy.decide({ name: "edit", arguments: {}, approved: false }).allowed, false);
  assert.equal(policy.decide({ name: "edit", arguments: {}, approved: true }).allowed, true);
  assert.equal(policy.decide({ name: "bash", arguments: { command: "rm -rf /" }, approved: true }).allowed, false);
  assert.equal(policy.decide({ name: "bash", arguments: { command: "git clean -fd" }, approved: true }).allowed, false);
});
