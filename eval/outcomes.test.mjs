import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { classify, isHighRisk } from "./outcomes.mjs";

describe("outcome check of the risk rule", () => {
  it("calls the project's checks, guards and hooks high risk, under both plugin names", () => {
    for (const p of ["scripts/control.mjs", "scripts/guard/scope.mjs", ".githooks/pre-commit", "plugins/skuizops/hooks/hooks.json", "plugins/skuizops/scripts/branch-guard.mjs", "plugins/dev-factory/scripts/path-guard.mjs", "plugins/skuizops/templates/control.mjs"]) assert.equal(isHighRisk(p), true, p);
    for (const p of ["bin/setup.mjs", "plugins/skuizops/scripts/check.mjs", "plugins/skuizops/scripts/update-check.mjs", "package.json"]) assert.equal(isHighRisk(p), false, p);
  });

  it("counts a fix as low risk only when none of its code files is high risk, and skips commits with no code", () => {
    const r = classify([
      { sha: "a", subject: "fix(setup)", files: ["bin/setup.mjs", "bin/setup.test.mjs", "README.md"] },
      { sha: "b", subject: "fix(guard)", files: ["bin/setup.mjs", "plugins/skuizops/scripts/branch-guard.mjs"] },
      { sha: "c", subject: "fix(docs)", files: ["README.md", ""] },
    ]);
    assert.equal(r.fixes, 2);
    assert.equal(r.high, 1);
    assert.deepEqual(r.low.map((c) => c.sha), ["a"]);
  });
});
