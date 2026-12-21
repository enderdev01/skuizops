import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { installHooks } from "../plugins/skuizops/scripts/install-hooks.mjs";
import { trustFile } from "../plugins/skuizops/scripts/scope.mjs";
import { DENY } from "../plugins/skuizops/scripts/deny-rules.mjs";
import { pluginElsewhere, removeDenyRules, removeLemonAgent, removeMarketplace, removeMarketplaceEntry, removeOutputStyle, uninstall, uninstallHooks, uninstallPlugin, untrust } from "./uninstall.mjs";
import { setDenyRules, setOutputStyle } from "./setup.mjs";
import { setLang } from "./lang.mjs";
import * as terminal from "./ui.mjs";

const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), "skuizops-un-")));
const repo = () => {
  const dir = tmp();
  execFileSync("git", ["init", "-q", dir]);
  return dir;
};
const hooksPath = (root) => {
  try {
    return execFileSync("git", ["-C", root, "config", "--local", "core.hooksPath"], { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
};
const settingsOf = (root, text) => {
  mkdirSync(join(root, ".claude"), { recursive: true });
  writeFileSync(join(root, ".claude", "settings.json"), text);
};
const read = (root) => JSON.parse(readFileSync(join(root, ".claude", "settings.json"), "utf8"));

describe("uninstallHooks", () => {
  it("removes unedited files, keeps an edited one, and keeps hooksPath while .githooks remains", () => {
    const root = repo();
    installHooks(root);
    writeFileSync(join(root, ".githooks", "pre-commit"), "my edit\n");
    const r = uninstallHooks(root);
    assert.equal(r.status, "ok");
    assert.ok(r.details.some((d) => d.includes("kept .githooks/pre-commit")));
    assert.equal(readFileSync(join(root, ".githooks", "pre-commit"), "utf8"), "my edit\n");
    assert.ok(!existsSync(join(root, ".githooks", ".skuizops.json")));
    assert.ok(!existsSync(join(root, "scripts", "guard")));
    assert.equal(hooksPath(root), ".githooks");
  });
  it("removes everything and unsets hooksPath when nothing was edited", () => {
    const root = repo();
    installHooks(root);
    uninstallHooks(root);
    assert.ok(!existsSync(join(root, ".githooks")));
    assert.equal(hooksPath(root), "");
  });
  it("leaves other hooksPath values alone", () => {
    const root = repo();
    installHooks(root);
    uninstallHooks(root);
    execFileSync("git", ["-C", root, "config", "core.hooksPath", ".husky"]);
    uninstallHooks(root);
    assert.equal(hooksPath(root), ".husky");
  });
  it("touches nothing without a manifest", () => {
    const root = repo();
    installHooks(root);
    writeFileSync(join(root, ".githooks", ".skuizops.json"), "{");
    assert.match(uninstallHooks(root).text, /unreadable/);
    rmManifest(root);
    const r = uninstallHooks(root);
    assert.equal(r.text, "no manifest, hooks left alone");
    assert.ok(existsSync(join(root, ".githooks", "pre-commit")));
    assert.equal(hooksPath(root), ".githooks");
  });
});
const rmManifest = (root) => execFileSync("rm", [join(root, ".githooks", ".skuizops.json")]);

describe("untrust", () => {
  it("removes this project and keeps every other line byte-identical", () => {
    const home = tmp();
    const project = tmp();
    const file = join(home, ".config", "skuizops", "trusted-projects");
    mkdirSync(join(home, ".config", "skuizops"), { recursive: true });
    writeFileSync(file, `# mine\n/other/a\n${project}\n\n/other/b\n`);
    const r = untrust(project, { HOME: home });
    assert.equal(r.status, "ok");
    assert.deepEqual(r.others, ["/other/a", "/other/b"]);
    assert.equal(readFileSync(file, "utf8"), "# mine\n/other/a\n\n/other/b\n");
  });
  it("skips when the project is not listed or there is no file", () => {
    const home = tmp();
    assert.equal(untrust("/x", { HOME: home }).status, "skip");
    mkdirSync(join(home, ".config", "skuizops"), { recursive: true });
    writeFileSync(join(home, ".config", "skuizops", "trusted-projects"), "/other\n");
    assert.equal(untrust("/x", { HOME: home }).status, "skip");
  });
});

describe("removeLemonAgent", () => {
  it("removes lemon and keeps other keys", () => {
    const root = tmp();
    settingsOf(root, JSON.stringify({ agent: "skuizops:lemon", model: "x" }));
    assert.equal(removeLemonAgent(root).status, "ok");
    assert.deepEqual(read(root), { model: "x" });
  });
  it("keeps another agent", () => {
    const root = tmp();
    settingsOf(root, JSON.stringify({ agent: "mine" }));
    assert.equal(removeLemonAgent(root).status, "skip");
    assert.deepEqual(read(root), { agent: "mine" });
  });
  it("leaves {} when it was the only key", () => {
    const root = tmp();
    settingsOf(root, JSON.stringify({ agent: "skuizops:lemon" }));
    removeLemonAgent(root);
    assert.equal(readFileSync(join(root, ".claude", "settings.json"), "utf8"), "{}\n");
  });
  it("fails on invalid JSON without writing", () => {
    const root = tmp();
    settingsOf(root, "{nope");
    assert.equal(removeLemonAgent(root).status, "fail");
    assert.equal(readFileSync(join(root, ".claude", "settings.json"), "utf8"), "{nope");
  });
});

describe("removeDenyRules", () => {
  const env = () => ({ HOME: tmp() });
  it("removes what setup added and keeps the user's rules, including one setup would have added", () => {
    const root = tmp();
    const e = env();
    const mine = ["Read(secrets/**)", DENY[0]];
    settingsOf(root, JSON.stringify({ model: "x", permissions: { deny: mine } }));
    assert.equal(setDenyRules(root, { env: e }).status, "ok");
    assert.deepEqual(removeDenyRules(root, e), { status: "ok", message: `removed ${DENY.length - 1} rules` });
    assert.deepEqual(read(root), { model: "x", permissions: { deny: mine } });
    assert.equal(removeDenyRules(root, e).status, "skip");
  });
  it("keeps rules it has no record of adding (another machine, or added by hand)", () => {
    const root = tmp();
    settingsOf(root, JSON.stringify({ permissions: { deny: DENY } }));
    assert.equal(removeDenyRules(root, env()).status, "skip");
    assert.deepEqual(read(root).permissions.deny, DENY);
  });
  it("skips without settings and fails on invalid JSON without writing", () => {
    assert.equal(removeDenyRules(tmp(), env()).status, "skip");
    const root = tmp();
    settingsOf(root, "{nope");
    assert.equal(removeDenyRules(root, env()).status, "fail");
    assert.equal(readFileSync(join(root, ".claude", "settings.json"), "utf8"), "{nope");
  });
});

describe("removeOutputStyle", () => {
  it("removes brief, its unedited file and the empty folder", () => {
    const root = tmp();
    const home = tmp();
    setOutputStyle(root, home);
    const r = removeOutputStyle(root);
    assert.equal(r.status, "ok");
    assert.ok(!("outputStyle" in read(root)));
    assert.ok(!existsSync(join(root, ".claude", "output-styles")));
  });
  it("keeps a different style, and keeps an edited brief.md", () => {
    const root = tmp();
    setOutputStyle(root, tmp());
    writeFileSync(join(root, ".claude", "output-styles", "brief.md"), "mine\n");
    settingsOf(root, JSON.stringify({ outputStyle: "other" }));
    const r = removeOutputStyle(root);
    assert.equal(r.status, "skip");
    assert.equal(read(root).outputStyle, "other");
    assert.equal(readFileSync(join(root, ".claude", "output-styles", "brief.md"), "utf8"), "mine\n");
  });
  it("fails on invalid JSON without writing", () => {
    const root = tmp();
    settingsOf(root, "[");
    assert.equal(removeOutputStyle(root).status, "fail");
    assert.equal(readFileSync(join(root, ".claude", "settings.json"), "utf8"), "[");
  });
});

describe("removeMarketplaceEntry", () => {
  it("removes juicebar and keeps other keys and marketplaces", () => {
    const home = tmp();
    settingsOf(home, JSON.stringify({ theme: "dark", extraKnownMarketplaces: { juicebar: { autoUpdate: true }, other: { x: 1 } } }));
    assert.equal(removeMarketplaceEntry(home).status, "ok");
    assert.deepEqual(read(home), { theme: "dark", extraKnownMarketplaces: { other: { x: 1 } } });
  });
  it("drops extraKnownMarketplaces when it ends empty", () => {
    const home = tmp();
    settingsOf(home, JSON.stringify({ theme: "dark", extraKnownMarketplaces: { juicebar: {} } }));
    removeMarketplaceEntry(home);
    assert.deepEqual(read(home), { theme: "dark" });
  });
  it("removes the language too, and keeps the user's other variables", () => {
    const home = tmp();
    settingsOf(home, JSON.stringify({ env: { A: "1", SKUIZOPS_LANG: "es" } }));
    assert.equal(removeMarketplaceEntry(home).status, "ok");
    assert.deepEqual(read(home), { env: { A: "1" } });
  });
  it("fails on invalid JSON without writing", () => {
    const home = tmp();
    settingsOf(home, "{x");
    assert.equal(removeMarketplaceEntry(home).status, "fail");
    assert.equal(readFileSync(join(home, ".claude", "settings.json"), "utf8"), "{x");
  });
  it("skips when absent", () => {
    assert.equal(removeMarketplaceEntry(tmp()).status, "skip");
  });
});

describe("claude commands", () => {
  const fake = (plugins, marketplaces) => {
    const calls = [];
    const exec = async (cmd, args, opts) => {
      calls.push(`${args.join(" ")}${opts?.cwd ? ` @${opts.cwd}` : ""}`);
      if (args.join(" ") === "plugin list --json") return { stdout: JSON.stringify(plugins) };
      if (args.join(" ") === "plugin marketplace list --json") return { stdout: JSON.stringify(marketplaces) };
      return { stdout: "" };
    };
    return { exec, calls };
  };
  const at = (scope, projectPath) => ({ id: "skuizops@juicebar", scope, projectPath });
  it("skips both when not installed", async () => {
    const { exec, calls } = fake([], []);
    assert.equal((await uninstallPlugin(exec, ["/work/a"])).status, "skip");
    assert.equal((await removeMarketplace(exec)).status, "skip");
    assert.ok(!calls.some((c) => /uninstall|remove/.test(c)));
  });
  it("skips when only another project has it", async () => {
    const { exec, calls } = fake([at("project", "/work/b")], []);
    assert.equal((await uninstallPlugin(exec, ["/work/a"])).status, "skip");
    assert.equal(await pluginElsewhere(exec), true);
    assert.ok(!calls.some((c) => /uninstall/.test(c)));
  });
  it("removes this project's install in its folder, and a user-scope one", async () => {
    const { exec, calls } = fake([at("project", "/work/a"), at("project", "/work/b"), at("user")], [{ name: "juicebar" }]);
    assert.equal((await uninstallPlugin(exec, ["/work/a"])).status, "ok");
    assert.equal((await removeMarketplace(exec)).status, "ok");
    assert.ok(calls.includes("plugin uninstall skuizops@juicebar --scope project @/work/a"));
    assert.ok(calls.includes("plugin uninstall skuizops@juicebar --scope user"));
    assert.ok(!calls.some((c) => c.includes("@/work/b")));
    assert.ok(calls.includes("plugin marketplace remove juicebar"));
  });
});

describe("scripts folder", () => {
  it("is removed with scripts/guard when empty, kept when it holds anything", () => {
    const a = repo();
    installHooks(a);
    uninstallHooks(a);
    assert.ok(!existsSync(join(a, "scripts")));
    const b = repo();
    installHooks(b);
    writeFileSync(join(b, "scripts", "mine.sh"), "x\n");
    uninstallHooks(b);
    assert.ok(!existsSync(join(b, "scripts", "guard")));
    assert.ok(existsSync(join(b, "scripts", "mine.sh")));
  });
});

describe("claude not installed", () => {
  it("skips plugin and marketplace on ENOENT, rethrows other errors", async () => {
    const exec = async () => {
      throw Object.assign(new Error("spawn claude ENOENT"), { code: "ENOENT" });
    };
    for (const r of [await uninstallPlugin(exec, ["/work/a"]), await removeMarketplace(exec)]) assert.deepEqual(r, { status: "skip", message: "Claude Code not found" });
    assert.equal(await pluginElsewhere(exec), false);
    await assert.rejects(uninstallPlugin(async () => { throw new Error("boom"); }, ["/work/a"]), /boom/);
    await assert.rejects(pluginElsewhere(async () => { throw new Error("boom"); }), /boom/);
  });
});

describe("uninstall end to end", () => {
  const snapshot = (...dirs) => {
    const out = {};
    const walk = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (p.endsWith(join(".git", "objects"))) continue;
        if (e.isDirectory()) {
          out[p] = "dir";
          walk(p);
        } else out[p] = createHash("sha256").update(readFileSync(p)).digest("hex");
      }
    };
    dirs.forEach(walk);
    return out;
  };
  const setup = () => {
    const root = repo();
    const home = tmp();
    installHooks(root);
    writeFileSync(join(root, ".githooks", "pre-commit"), "my edit\n");
    writeFileSync(join(root, ".githooks", "my-hook"), "#!/bin/sh\n");
    settingsOf(root, JSON.stringify({ agent: "skuizops:lemon", outputStyle: "brief", model: "x" }));
    settingsOf(home, JSON.stringify({ theme: "dark", extraKnownMarketplaces: { juicebar: { a: 1 }, other: { x: 1 } } }));
    const trust = trustFile({ HOME: home });
    mkdirSync(dirname(trust), { recursive: true });
    writeFileSync(trust, `/other/a\n${root}\n# mine\n/other/b\n`);
    const calls = [];
    // Stateful: an uninstall in a folder drops that folder's project-scope entry.
    const plugins = [{ id: "skuizops@juicebar", scope: "project", projectPath: root }];
    const exec = async (cmd, args, opts) => {
      if (cmd === "git") return { stdout: execFileSync("git", args, { encoding: "utf8" }) };
      calls.push(args.join(" "));
      if (args.join(" ") === "plugin list --json") return { stdout: JSON.stringify(plugins) };
      if (args.join(" ") === "plugin marketplace list --json") return { stdout: JSON.stringify([{ name: "juicebar" }]) };
      if (args.join(" ") === "plugin uninstall skuizops@juicebar --scope project") plugins.splice(plugins.findIndex((p) => p.projectPath === opts?.cwd), 1);
      return { stdout: "" };
    };
    const lines = [];
    const step = async (label, fn) => {
      try {
        return await fn();
      } catch (e) {
        return { status: "fail", text: e.message };
      }
    };
    const ui = { step, out: (s) => lines.push(s), MARK: { ok: "ok", fail: "fail" }, dim: (s) => s };
    const go = (opts, shown = ui) => uninstall(shown, { cwd: root, home, env: { HOME: home }, exec, ...opts });
    return { root, home, trust, calls, lines, go, plugins };
  };
  const mutating = (calls) => calls.filter((c) => /uninstall|remove/.test(c));

  it("no TTY: changes nothing", async () => {
    const { root, home, calls, lines, go } = setup();
    const before = snapshot(root, home);
    assert.equal(await go({ isTTY: false }), 0);
    assert.ok(lines.includes("Nothing was changed."));
    assert.deepEqual(snapshot(root, home), before);
    assert.deepEqual(mutating(calls), []);
  });
  it("answer n: changes nothing", async () => {
    const { root, home, calls, lines, go } = setup();
    const before = snapshot(root, home);
    assert.equal(await go({ isTTY: true, ask: async () => "n" }), 0);
    assert.ok(lines.includes("Nothing was changed."));
    assert.deepEqual(snapshot(root, home), before);
    assert.deepEqual(mutating(calls), []);
  });
  it("answer y: removes ours, keeps the user's files, hooksPath and other entries", async () => {
    const { root, home, trust, calls, go } = setup();
    assert.equal(await go({ isTTY: true, ask: async () => "y" }), 0);
    assert.equal(readFileSync(join(root, ".githooks", "pre-commit"), "utf8"), "my edit\n");
    assert.equal(readFileSync(join(root, ".githooks", "my-hook"), "utf8"), "#!/bin/sh\n");
    assert.equal(hooksPath(root), ".githooks");
    assert.deepEqual(read(root), { model: "x" });
    assert.deepEqual(read(home), { theme: "dark", extraKnownMarketplaces: { other: { x: 1 } } });
    assert.equal(readFileSync(trust, "utf8"), "/other/a\n# mine\n/other/b\n");
    assert.ok(calls.includes("plugin uninstall skuizops@juicebar --scope project"));
    assert.ok(calls.includes("plugin marketplace remove juicebar"));
  });
  it("answer y while another project has the plugin: keeps the marketplace and its setting", async () => {
    const { home, calls, lines, go, plugins } = setup();
    plugins.push({ id: "skuizops@juicebar", scope: "project", projectPath: "/other/a" });
    assert.equal(await go({ isTTY: true, ask: async () => "y" }), 0);
    assert.ok(calls.includes("plugin uninstall skuizops@juicebar --scope project"));
    assert.ok(!calls.includes("plugin marketplace remove juicebar"));
    assert.deepEqual(read(home).extraKnownMarketplaces, { juicebar: { a: 1 }, other: { x: 1 } });
    assert.ok(!lines.some((l) => /fail/.test(l)));
  });
  it("says everything in Spanish when that is the language", async () => {
    const { root, go } = setup();
    settingsOf(join(root, "Game"), JSON.stringify({ agent: "skuizops:lemon", outputStyle: "brief" }));
    const shown = [];
    const print = terminal.io.print;
    terminal.io.print = (s) => shown.push(s);
    setLang("es");
    try {
      assert.equal(await go({ cwd: join(root, "Game"), isTTY: true, ask: async () => "s" }, terminal), 0);
    } finally {
      terminal.io.print = print;
      setLang("en");
    }
    const english = shown.join("\n").split("\n").filter((l) => /\b(the|is|not|your|already|added|removed|kept|missing|rules|still|other|remove|delete|trusted|done|restart)\b/i.test(l.replace(/claude plugin marketplace remove \S+|codex plugin (marketplace )?remove \S+|\S*[/.]\S*/g, "")));
    assert.deepEqual(english, []);
    assert.ok(shown.join("\n").includes("Reinicia las sesiones de Claude abiertas."));
  });
  it("run from a subfolder: also removes lemon and the output style there, and lists them in the plan", async () => {
    const { root, lines, go } = setup();
    const sub = join(root, "Game");
    settingsOf(sub, JSON.stringify({ agent: "skuizops:lemon", outputStyle: "brief", model: "y" }));
    assert.equal(await go({ cwd: sub, isTTY: true, ask: async () => "y" }), 0);
    assert.deepEqual(read(sub), { model: "y" });
    assert.deepEqual(read(root), { model: "x" });
    assert.ok(lines.some((l) => l.includes(`${sub}/.claude/settings.json`)));
  });
});

describe("uninstall flow", () => {
  it("changes nothing without a TTY", async () => {
    const lines = [];
    const exec = async () => {
      throw new Error("no exec expected");
    };
    const ui = { step: async () => assert.fail("no step"), out: (s) => lines.push(s), MARK: {}, dim: (s) => s };
    assert.equal(await uninstall(ui, { cwd: tmp(), home: tmp(), env: {}, exec, isTTY: false }), 0);
    assert.ok(lines.includes("Nothing was changed."));
  });
});
