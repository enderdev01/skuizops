import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { humanOnlyViolation } from "./human-only-guard.mjs";

describe("humanOnlyViolation", () => {
  for (const cmd of [
    'node "/Users/a/.claude/plugins/cache/juicebar/skuizops/1.5.0/scripts/publish.mjs" o/r',
    "node plugins/skuizops/scripts/trust.mjs ~/DEV/other",
    "cd x && node ../scripts/install-hooks.mjs .",
    "env FOO=1 node publish.mjs o/r",
    "npx github:enderdev01/skuizops",
    "npm exec -- skuizops-setup",
    "bash -c 'node trust.mjs /tmp/x'",
  ]) {
    it(`blocks ${cmd}`, () => assert.match(humanOnlyViolation(cmd), /run by the human only/));
  }
  for (const cmd of [
    "cat plugins/skuizops/scripts/publish.mjs",
    "grep -n trust plugins/skuizops/scripts/trust.mjs",
    "node --test plugins/skuizops/scripts/publish.test.mjs",
    "node scripts/control.mjs verify --changed plugins/skuizops/scripts/publish.mjs",
    "git log -p -- plugins/skuizops/scripts/trust.mjs",
    "npm test",
    "",
    undefined,
  ]) {
    it(`allows ${JSON.stringify(cmd)}`, () => assert.equal(humanOnlyViolation(cmd), null));
  }
  it("still blocks a run chained after the control script", () => {
    assert.ok(humanOnlyViolation("node scripts/control.mjs verify && node plugins/skuizops/scripts/publish.mjs o/r"));
  });
});
