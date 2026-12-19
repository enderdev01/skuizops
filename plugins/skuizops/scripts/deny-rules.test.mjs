import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addedTo, DENY, denyFor, forgetAdded, missingDeny, recordAdded, withDeny, withoutDeny } from "./deny-rules.mjs";

describe("DENY", () => {
  it("has no duplicates and only Read, Edit and Bash rules", () => {
    assert.equal(new Set(DENY).size, DENY.length);
    for (const rule of DENY) assert.match(rule, /^(Read|Edit|Bash)\(.+\)$/);
  });
  it("keeps .env.example readable", () => assert.ok(!DENY.some((r) => r === "Read(.env.*)" || r === "Read(.env*)")));
  // lemon merges a PR when the human asks, and the ruleset's required check keeps a red PR out.
  it("does not deny gh pr merge", () => assert.ok(!DENY.some((r) => r.includes("gh pr merge"))));
  it("never matches the scripts the human-only slash commands run", () => {
    const commands = new URL("../commands/", import.meta.url);
    for (const name of ["trust.md", "install-hooks.md", "publish.md"]) {
      const script = readFileSync(new URL(name, commands), "utf8").match(/scripts\/([\w-]+\.mjs)/)[1];
      assert.ok(!DENY.some((r) => r.startsWith("Bash(") && r.includes(script)), `${script} is denied: /skuizops:${name.replace(".md", "")} would be blocked`);
    }
  });
});

describe("withDeny", () => {
  it("adds every rule to empty settings and keeps other keys", () => {
    const { settings, added } = withDeny({ agent: "skuizops:lemon" });
    assert.equal(added.length, DENY.length);
    assert.deepEqual(settings.permissions.deny, DENY);
    assert.equal(settings.agent, "skuizops:lemon");
  });
  it("keeps the user's rules first and adds only the missing ones", () => {
    const { settings, added } = withDeny({ permissions: { allow: ["Bash(npm test)"], deny: ["Read(secrets/**)", DENY[0]] } });
    assert.deepEqual(settings.permissions.deny.slice(0, 2), ["Read(secrets/**)", DENY[0]]);
    assert.equal(added.length, DENY.length - 1);
    assert.deepEqual(settings.permissions.allow, ["Bash(npm test)"]);
  });
  it("changes nothing when every rule is there", () => {
    const full = { permissions: { deny: [...DENY] } };
    assert.deepEqual(withDeny(full), { settings: full, added: [] });
    assert.deepEqual(missingDeny(full), []);
  });
});

describe("withoutDeny", () => {
  it("removes only the rules it is given", () => {
    const { settings, removed } = withoutDeny({ permissions: { deny: ["Read(secrets/**)", ...DENY], ask: ["Bash(git push *)"] } }, DENY.slice(1));
    assert.equal(removed, DENY.length - 1);
    assert.deepEqual(settings.permissions, { deny: ["Read(secrets/**)", DENY[0]], ask: ["Bash(git push *)"] });
  });
  it("drops empty containers", () => {
    assert.deepEqual(withoutDeny({ agent: "x", permissions: { deny: [...DENY] } }, DENY).settings, { agent: "x" });
  });
  it("is a no-op without those rules", () => {
    const s = { permissions: { deny: ["Read(secrets/**)"] } };
    assert.deepEqual(withoutDeny(s, DENY), { settings: s, removed: 0 });
  });
});

describe("the record of added rules", () => {
  it("accumulates per settings file and forgets one file", () => {
    const env = { HOME: mkdtempSync(join(tmpdir(), "deny-record-")) };
    recordAdded("/a/.claude/settings.json", ["Read(.env)"], env);
    recordAdded("/a/.claude/settings.json", ["Read(.env)", "Bash(pkill *)"], env);
    recordAdded("/b/.claude/settings.json", ["Read(*.pem)"], env);
    assert.deepEqual(addedTo("/a/.claude/settings.json", env), ["Read(.env)", "Bash(pkill *)"]);
    forgetAdded("/a/.claude/settings.json", env);
    assert.deepEqual(addedTo("/a/.claude/settings.json", env), []);
    assert.deepEqual(addedTo("/b/.claude/settings.json", env), ["Read(*.pem)"]);
  });
});

describe("denyFor", () => {
  it("is DENY at the root, plus root-anchored absolute Edit rules in a subfolder", () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "deny-for-")));
    mkdirSync(join(root, "sub"));
    assert.deepEqual(denyFor(root), DENY);
    const extra = denyFor(join(root, "sub"), root).slice(DENY.length);
    assert.ok(extra.includes(`Edit(/${root}/.githooks/**)`), extra.join("\n"));
    assert.ok(extra.every((r) => r.startsWith(`Edit(/${root}/`)));
    assert.ok(!extra.some((r) => r.includes("~")));
  });
});

describe("the rules close the bypasses the review found", () => {
  for (const rule of ["Bash(git commit -n*)", "Bash(git *hookspath*)", "Edit(/.git/**)", "Bash(git checkout .*)", "Bash(git switch *--discard-changes*)", "Bash(git stash *)", "Edit(~/.claude/settings.json)", "Edit(~/.config/gh/**)"]) {
    it(rule, () => assert.ok(DENY.includes(rule)));
  }
});
