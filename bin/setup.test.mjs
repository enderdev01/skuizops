import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { firstErrorLine, hasPlaywright, hasUserPlugin, hasWebUi, install, installRecommended, keepAutoModeDefaults, look, menuView, missingSkills, offerRecommended, pickMarketplaceAction, pickPluginAction, place, playwrightInstallCommand, pluginHere, pluginVersion, recommendedSkills, savedLang, saveLang, setAutoUpdate, setDenyRules, setLemonAgent, setOutputStyle, staleFolder, useGithub, VERSION } from "./setup.mjs";
import { setLang, tr } from "./lang.mjs";
import { io } from "./ui.mjs";
import { addedTo, DENY } from "../plugins/skuizops/scripts/deny-rules.mjs";

describe("add vs update", () => {
  it("marketplace", () => {
    assert.equal(pickMarketplaceAction([]), "add");
    assert.equal(pickMarketplaceAction([{ name: "other" }]), "add");
    assert.equal(pickMarketplaceAction([{ name: "other" }, { name: "juicebar" }]), "update");
  });
  it("plugin: updates only this project's install, never counts a user or other project's one", () => {
    const here = "/work/a";
    const at = (scope, projectPath, version = "1") => ({ id: "skuizops@juicebar", scope, projectPath, version });
    assert.equal(pickPluginAction([], here), "install");
    assert.equal(pickPluginAction([{ id: "skuizops@other", scope: "project", projectPath: here }], here), "install");
    assert.equal(pickPluginAction([at("user")], here), "install");
    assert.equal(pickPluginAction([at("project", "/work/b")], here), "install");
    assert.equal(pickPluginAction([at("project", "/work/b"), at("project", here)], here), "update");
    assert.equal(pluginVersion([at("project", "/work/b", "1"), at("project", here, "2")], here), "2");
    assert.equal(pluginVersion([at("user")], here), null);
    assert.equal(hasUserPlugin([at("project", here)]), false);
    assert.equal(hasUserPlugin([at("project", here), at("user")]), true);
  });
});

describe("setAutoUpdate", () => {
  const source = { source: "github", repo: "enderdev01/skuizops" };
  // A fake home: `settings` is the text of settings.json (null: no file), `known` registers the marketplace.
  const home = (settings, known = true) => {
    const dir = mkdtempSync(join(tmpdir(), "setup-auto-"));
    mkdirSync(join(dir, ".claude", "plugins"), { recursive: true });
    if (settings !== null) writeFileSync(join(dir, ".claude", "settings.json"), settings);
    if (known) writeFileSync(join(dir, ".claude", "plugins", "known_marketplaces.json"), JSON.stringify({ "juicebar": { source } }));
    return dir;
  };
  const file = (dir) => join(dir, ".claude", "settings.json");
  const read = (dir) => JSON.parse(readFileSync(file(dir), "utf8"));

  it("turns it on with the registered source and keeps every other setting", () => {
    const dir = home(JSON.stringify({ outputStyle: "x", extraKnownMarketplaces: { other: { autoUpdate: false } } }));
    assert.deepEqual(setAutoUpdate(dir), { status: "ok", message: "on" });
    assert.deepEqual(read(dir), { outputStyle: "x", extraKnownMarketplaces: { other: { autoUpdate: false }, "juicebar": { source, autoUpdate: true } } });
    assert.deepEqual(readdirSync(join(dir, ".claude")).sort(), ["plugins", "settings.json"]);
  });
  it("creates the settings file when missing", () => {
    const dir = home(null);
    assert.equal(setAutoUpdate(dir).status, "ok");
    assert.equal(read(dir).extraKnownMarketplaces["juicebar"].autoUpdate, true);
  });
  it("keeps the entry's own source", () => {
    const own = { source: "directory", path: "/x" };
    const dir = home(JSON.stringify({ extraKnownMarketplaces: { "juicebar": { source: own } } }));
    setAutoUpdate(dir);
    assert.deepEqual(read(dir).extraKnownMarketplaces["juicebar"], { source: own, autoUpdate: true });
  });
  for (const [value, message] of [[true, "already on"], [false, "kept your setting (off)"]]) {
    it(`leaves the file untouched when autoUpdate is ${value}`, () => {
      const text = JSON.stringify({ extraKnownMarketplaces: { "juicebar": { source, autoUpdate: value } } });
      const dir = home(text);
      assert.deepEqual(setAutoUpdate(dir), { status: "skip", message });
      assert.equal(readFileSync(file(dir), "utf8"), text);
    });
  }
  it("fails on invalid JSON without touching the file", () => {
    const dir = home("{ nope");
    assert.equal(setAutoUpdate(dir).status, "fail");
    assert.equal(readFileSync(file(dir), "utf8"), "{ nope");
  });
  it("writes nothing when the marketplace is not registered", () => {
    const dir = home(null, false);
    assert.equal(setAutoUpdate(dir).status, "skip");
    assert.equal(existsSync(file(dir)), false);
  });
});

describe("setLemonAgent", () => {
  const project = () => mkdtempSync(join(tmpdir(), "setup-lemon-"));
  const withSettings = (text) => {
    const root = project();
    mkdirSync(join(root, ".claude"));
    writeFileSync(join(root, ".claude", "settings.json"), text);
    return root;
  };
  const read = (root) => readFileSync(join(root, ".claude", "settings.json"), "utf8");

  it("creates the file when missing", () => {
    const root = project();
    assert.equal(setLemonAgent(root).status, "ok");
    assert.equal(read(root), '{\n  "agent": "skuizops:lemon"\n}\n');
  });
  it("drops SKUIZOPS_DEFAULT_AGENT once an agent is set, and only that", () => {
    for (const agent of ["skuizops:lemon", "mine"]) {
      const root = withSettings(JSON.stringify({ env: { SKUIZOPS_DEFAULT_AGENT: "none" }, agent, model: "x" }));
      assert.equal(setLemonAgent(root).status, "ok");
      assert.deepEqual(JSON.parse(read(root)), { agent, model: "x" });
      assert.equal(setLemonAgent(root).status, "skip");
    }
    const root = withSettings(JSON.stringify({ env: { A: "1", SKUIZOPS_DEFAULT_AGENT: "none" }, agent: "dev-factory:lemon" }));
    setLemonAgent(root);
    assert.deepEqual(JSON.parse(read(root)), { env: { A: "1" }, agent: "skuizops:lemon" });
  });
  it("respects a project that chose to run without a default agent", () => {
    const text = '{"env":{"SKUIZOPS_DEFAULT_AGENT":"none"}}';
    const root = withSettings(text);
    assert.equal(setLemonAgent(root).status, "skip");
    assert.equal(read(root), text);
  });
  it("skips when already set", () => {
    const root = withSettings('{"agent":"skuizops:lemon"}');
    assert.equal(setLemonAgent(root).status, "skip");
    assert.equal(read(root), '{"agent":"skuizops:lemon"}');
  });
  it("adds the key and keeps the others", () => {
    const root = withSettings('{"model":"opus","env":{"A":"1"}}');
    assert.equal(setLemonAgent(root).status, "ok");
    assert.deepEqual(JSON.parse(read(root)), { model: "opus", env: { A: "1" }, agent: "skuizops:lemon" });
    assert.ok(read(root).endsWith("}\n"));
  });
  it("keeps a different agent", () => {
    const root = withSettings('{"agent":"mine"}');
    const r = setLemonAgent(root);
    assert.deepEqual(r, { status: "skip", message: "kept your agent mine" });
    assert.equal(read(root), '{"agent":"mine"}');
  });
  it("migrates the agent of the old plugin name and keeps the other keys", () => {
    const root = withSettings('{"model":"opus","agent":"dev-factory:lemon"}');
    assert.deepEqual(setLemonAgent(root), { status: "ok", message: "migrated from dev-factory:lemon" });
    assert.deepEqual(JSON.parse(read(root)), { model: "opus", agent: "skuizops:lemon" });
  });
  it("never overwrites invalid JSON or a non-object", () => {
    for (const text of ["{nope", "[1]", "null", '"x"']) {
      const root = withSettings(text);
      assert.deepEqual(setLemonAgent(root), { status: "fail", message: "fix .claude/settings.json (invalid JSON) and re-run" }, text);
      assert.equal(read(root), text);
    }
  });
});

describe("setDenyRules", () => {
  const withSettings = (text, dir = realpathSync(mkdtempSync(join(tmpdir(), "setup-deny-")))) => {
    if (text !== undefined) {
      mkdirSync(join(dir, ".claude"), { recursive: true });
      writeFileSync(join(dir, ".claude", "settings.json"), text);
    }
    return dir;
  };
  const read = (root) => JSON.parse(readFileSync(join(root, ".claude", "settings.json"), "utf8"));
  // Never the real ~/.config/skuizops: the record of added rules goes to a throwaway home.
  const env = () => ({ HOME: mkdtempSync(join(tmpdir(), "setup-deny-home-")) });

  it("creates the file with every rule, records them, then skips", () => {
    const root = withSettings();
    const e = env();
    assert.deepEqual(setDenyRules(root, { env: e }), { status: "ok", message: `added ${DENY.length} rules` });
    assert.deepEqual(read(root).permissions.deny, DENY);
    assert.deepEqual(addedTo(join(root, ".claude", "settings.json"), e), DENY);
    assert.deepEqual(setDenyRules(root, { env: e }), { status: "skip", message: "already set" });
  });
  it("keeps the user's keys and rules, and records only what it added", () => {
    const root = withSettings(`{"agent":"mine","permissions":{"deny":["Read(secrets/**)","${DENY[0]}"]}}`);
    const e = env();
    assert.equal(setDenyRules(root, { env: e }).status, "ok");
    const s = read(root);
    assert.equal(s.agent, "mine");
    assert.deepEqual(s.permissions.deny, ["Read(secrets/**)", ...DENY]);
    assert.deepEqual(addedTo(join(root, ".claude", "settings.json"), e), DENY.slice(1));
  });
  it("anchors the guard paths at the repo root for a subfolder session", () => {
    const root = withSettings();
    const sub = join(root, "Game");
    mkdirSync(sub);
    assert.equal(setDenyRules(sub, { root, env: env() }).status, "ok");
    const deny = read(sub).permissions.deny;
    assert.ok(deny.includes(`Edit(/${root}/.githooks/**)`), deny.join("\n"));
    assert.ok(deny.includes(`Edit(/${root}/scripts/guard/**)`));
    assert.ok(deny.includes("Edit(/.githooks/**)"));
  });
  it("never overwrites invalid JSON or a non-object", () => {
    for (const text of ["{nope", "[1]", "null"]) {
      const root = withSettings(text);
      assert.equal(setDenyRules(root, { env: env() }).status, "fail", text);
      assert.equal(readFileSync(join(root, ".claude", "settings.json"), "utf8"), text);
    }
  });
});

describe("Playwright detection", () => {
  it("detects a web UI in dependencies or devDependencies", () => {
    assert.equal(hasWebUi(null), false);
    assert.equal(hasWebUi({}), false);
    assert.equal(hasWebUi({ dependencies: { express: "4" } }), false);
    assert.equal(hasWebUi({ dependencies: { react: "19" } }), true);
    assert.equal(hasWebUi({ devDependencies: { "@sveltejs/kit": "2" } }), true);
    assert.equal(hasWebUi({ devDependencies: { "@angular/core": "19" } }), true);
  });
  it("detects playwright", () => {
    assert.equal(hasPlaywright({ devDependencies: { playwright: "1" } }), true);
    assert.equal(hasPlaywright({ devDependencies: { "@playwright/test": "1" } }), true);
    assert.equal(hasPlaywright({ dependencies: { react: "1" } }), false);
  });
  it("picks the package manager by lockfile", () => {
    assert.deepEqual(playwrightInstallCommand(["pnpm-lock.yaml"]), ["pnpm", "add", "-D", "playwright"]);
    assert.deepEqual(playwrightInstallCommand(["yarn.lock"]), ["yarn", "add", "-D", "playwright"]);
    assert.deepEqual(playwrightInstallCommand(["bun.lock"]), ["bun", "add", "-d", "playwright"]);
    assert.deepEqual(playwrightInstallCommand(["bun.lockb"]), ["bun", "add", "-d", "playwright"]);
    assert.deepEqual(playwrightInstallCommand(["package-lock.json"]), ["npm", "install", "-D", "playwright"]);
    assert.deepEqual(playwrightInstallCommand([]), ["npm", "install", "-D", "playwright"]);
  });
  it("shows the first useful error line", () => {
    assert.equal(firstErrorLine("\nnpm warn x\nnpm error code E404\nmore"), "npm error code E404");
    assert.equal(firstErrorLine("boom\nbang"), "boom");
  });
});

describe("recommended skills", () => {
  const names = (webUi) => recommendedSkills(webUi).map((s) => s.name);
  const fake = (plugins = [], { failOn, tamper } = {}) => {
    const calls = [];
    const exec = async (cmd, args) => {
      if (args[0] === "plugin" && args[1] === "list") return { stdout: JSON.stringify(plugins) };
      calls.push([cmd, ...args].join(" "));
      if (failOn && [cmd, ...args].join(" ").includes(failOn)) throw Object.assign(new Error("x"), { stderr: "npm error boom\nmore" });
      if (cmd === "git") {
        const repo = args.at(-1);
        mkdirSync(join(repo, "skills", "unslop"), { recursive: true });
        writeFileSync(join(repo, "skills", "unslop", "SKILL.md"), "s");
        writeFileSync(join(repo, "LICENSE"), "CC BY 4.0");
        tamper?.(repo);
      }
      return { stdout: "" };
    };
    return { exec, calls };
  };
  const dirs = () => ({ home: mkdtempSync(join(tmpdir(), "rec-home-")), project: mkdtempSync(join(tmpdir(), "rec-proj-")) });
  const only = (...picked) => recommendedSkills(true).filter((s) => picked.includes(s.name));
  const has = (...found) => (cmd) => found.includes(cmd);

  it("offers ponytail and engram, plus unslop and stageshow with a web UI", () => {
    assert.deepEqual(names(false), ["ponytail", "engram"]);
    assert.deepEqual(names(true), ["ponytail", "engram", "unslop", "stageshow"]);
  });
  it("asks for the missing ones only, and says yes only on an explicit yes", async () => {
    const questions = [];
    const offer = (skills, isTTY, answer) => offerRecommended({ skills, isTTY, ask: async (q) => (questions.push(q), answer), say() {} });
    for (const [isTTY, answer] of [[false, "y"], [true, ""], [true, "no"], [true, "maybe"]]) assert.equal(await offer(only("unslop"), isTTY, answer), false);
    assert.equal(await offer(only("unslop"), true, "y"), true);
    assert.match(questions.at(-1), /Install unslop\?/);
    questions.length = 0;
    assert.equal(await offer([], true, "y"), false);
    assert.deepEqual(questions, [], "nothing is missing, so nothing is asked");
  });
  it("counts a skill as installed however Claude Code loads it, for the user or in this project", () => {
    const missing = (setup, plugins = []) => {
      const d = dirs();
      setup?.(d);
      return missingSkills({ webUi: true, plugins, home: d.home, dirs: [d.project] }).map((s) => s.name);
    };
    const skill = (base, name) => mkdirSync(join(base, ".claude", "skills", name), { recursive: true });
    const json = (file, value) => writeFileSync(file, JSON.stringify(value));
    assert.deepEqual(missing(), ["ponytail", "engram", "unslop", "stageshow"]);
    assert.deepEqual(missing(null, [{ id: "ponytail@ponytail", scope: "user" }, { id: "engram@another-marketplace", scope: "user" }]), ["unslop", "stageshow"]);
    assert.deepEqual(missing((d) => (skill(d.home, "ponytail"), skill(d.project, "unslop"))), ["engram", "stageshow"]);
    assert.deepEqual(missing((d) => json(join(d.home, ".claude.json"), { mcpServers: { engram: {} } })), ["ponytail", "unslop", "stageshow"]);
    assert.deepEqual(missing((d) => json(join(d.project, ".mcp.json"), { mcpServers: { engram: {} } })), ["ponytail", "unslop", "stageshow"]);
    const localMcp = (path) => (d) => json(join(d.home, ".claude.json"), { projects: { [path ?? d.project]: { mcpServers: { engram: {} } } } });
    assert.deepEqual(missing(localMcp()), ["ponytail", "unslop", "stageshow"], "claude mcp add, local scope");
    assert.ok(missing(localMcp("/elsewhere")).includes("engram"));
    assert.ok(missing(null, [{ id: "ponytail@ponytail", scope: "project", projectPath: "/elsewhere" }]).includes("ponytail"), "another project's install does not count");
  });
  it("installs the given ones with the user-scope commands", async () => {
    const { exec, calls } = fake();
    const d = dirs();
    const r = await installRecommended({ skills: recommendedSkills(true), exec, home: d.home, has: has("brew") });
    assert.deepEqual(r.map((x) => x.status), Array(4).fill("ok"));
    assert.ok(calls.includes("claude plugin install ponytail@ponytail"));
    assert.ok(calls.includes("brew install gentleman-programming/tap/engram") && calls.includes("engram setup claude-code"));
    assert.ok(calls.includes("npx skills add benjitaylor/skills --skill stageshow -g -a claude-code -y"));
    assert.equal(readFileSync(join(d.home, ".claude", "skills", "unslop", "SKILL.md"), "utf8"), "s");
    assert.equal(readFileSync(join(d.home, ".claude", "skills", "unslop", "LICENSE"), "utf8"), "CC BY 4.0");
  });
  it("does not install the engram binary again, only connects it", async () => {
    const { exec, calls } = fake();
    await installRecommended({ skills: only("engram"), exec, home: dirs().home, has: has("engram") });
    assert.deepEqual(calls, ["engram setup claude-code"]);
  });
  it("copies nothing from an unslop repo that holds a symlink or lacks its LICENSE", async () => {
    const outside = mkdtempSync(join(tmpdir(), "rec-outside-"));
    const tampers = {
      "skill dir is a symlink": (repo) => (rmSync(join(repo, "skills", "unslop"), { recursive: true }), symlinkSync(outside, join(repo, "skills", "unslop"))),
      "symlink inside the skill": (repo) => symlinkSync(outside, join(repo, "skills", "unslop", "link")),
      "LICENSE is a symlink": (repo) => (rmSync(join(repo, "LICENSE")), symlinkSync(join(outside, "x"), join(repo, "LICENSE"))),
      "no LICENSE": (repo) => rmSync(join(repo, "LICENSE")),
      "skills is a symlink": (repo) => {
        const real = mkdtempSync(join(tmpdir(), "rec-real-"));
        mkdirSync(join(real, "unslop"));
        rmSync(join(repo, "skills"), { recursive: true });
        symlinkSync(real, join(repo, "skills"));
      },
    };
    for (const [name, tamper] of Object.entries(tampers)) {
      const d = dirs();
      const [r] = await installRecommended({ skills: only("unslop"), exec: fake([], { tamper }).exec, home: d.home });
      assert.equal(r.status, "fail", name);
      assert.equal(existsSync(join(d.home, ".claude", "skills", "unslop")), false, name);
      assert.deepEqual(readdirSync(outside), [], name);
    }
  });
  it("fails unslop, without crashing, when its destination is a broken link", async () => {
    const d = dirs();
    mkdirSync(join(d.home, ".claude", "skills"), { recursive: true });
    symlinkSync(join(d.home, "gone"), join(d.home, ".claude", "skills", "unslop"));
    const r = await installRecommended({ skills: only("unslop", "stageshow"), exec: fake().exec, home: d.home });
    assert.deepEqual(r.map((x) => [x.name, x.status]), [["unslop", "fail"], ["stageshow", "ok"]]);
    assert.equal(existsSync(join(d.home, "gone")), false);
  });
  it("reports a failing install by name and keeps going", async () => {
    const { exec, calls } = fake([], { failOn: "ponytail@ponytail" });
    const r = await installRecommended({ skills: only("ponytail", "engram"), exec, home: dirs().home, has: has("brew") });
    assert.deepEqual(r.map((x) => [x.name, x.status]), [["ponytail", "fail"], ["engram", "ok"]]);
    assert.equal(r[0].text, "npm error boom");
    assert.ok(calls.includes("engram setup claude-code"));
  });
  it("does not install engram without brew and shows the command", async () => {
    const { exec, calls } = fake();
    const r = await installRecommended({ skills: only("ponytail", "engram"), exec, home: dirs().home, has: has() });
    assert.equal(r[1].status, "skip");
    assert.match(r[1].text, /brew install gentleman-programming\/tap\/engram.*docs\/INSTALLATION\.md/);
    assert.ok(!calls.some((c) => c.includes("engram") && !c.includes("ponytail")));
  });
});

describe("setOutputStyle", () => {
  const source = join(mkdtempSync(join(tmpdir(), "style-src-")), "brief.md");
  writeFileSync(source, "---\nname: brief\n---\n");
  const setup = ({ project, home, local } = {}) => {
    const root = mkdtempSync(join(tmpdir(), "style-proj-"));
    const h = mkdtempSync(join(tmpdir(), "style-home-"));
    const put = (dir, name, text) => text !== undefined && (mkdirSync(join(dir, ".claude"), { recursive: true }), writeFileSync(join(dir, ".claude", name), text));
    put(root, "settings.json", project);
    put(root, "settings.local.json", local);
    put(h, "settings.json", home);
    return { root, h, file: join(root, ".claude", "settings.json") };
  };

  it("copies the style, sets the key and keeps the others", () => {
    const { root, h, file } = setup({ project: '{"model":"opus"}' });
    assert.deepEqual(setOutputStyle(root, h, source), { status: "ok", message: "set" });
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { model: "opus", outputStyle: "brief" });
    assert.equal(readFileSync(join(root, ".claude", "output-styles", "brief.md"), "utf8"), "---\nname: brief\n---\n");
  });
  it("works on a clean project", () => {
    const { root, h, file } = setup();
    assert.equal(setOutputStyle(root, h, source).status, "ok");
    assert.equal(readFileSync(file, "utf8"), '{\n  "outputStyle": "brief"\n}\n');
  });
  it("keeps a brief.md that is already there", () => {
    const { root, h } = setup();
    const style = join(root, ".claude", "output-styles", "brief.md");
    mkdirSync(join(style, ".."), { recursive: true });
    writeFileSync(style, "my edit");
    assert.equal(setOutputStyle(root, h, source).status, "ok");
    assert.equal(readFileSync(style, "utf8"), "my edit");
  });
  for (const where of ["home", "project", "local"]) {
    it(`keeps a style already set in the ${where} settings`, () => {
      const { root, h, file } = setup({ [where]: '{"outputStyle":"mine"}' });
      assert.deepEqual(setOutputStyle(root, h, source), { status: "skip", message: "kept your output style mine" });
      assert.equal(existsSync(join(root, ".claude", "output-styles")), false);
      if (where === "project") assert.equal(readFileSync(file, "utf8"), '{"outputStyle":"mine"}');
      else assert.equal(existsSync(file), false);
    });
  }
  it("fails on invalid JSON without writing", () => {
    const { root, h, file } = setup({ project: "{nope" });
    assert.equal(setOutputStyle(root, h, source).status, "fail");
    assert.equal(readFileSync(file, "utf8"), "{nope");
    assert.equal(existsSync(join(root, ".claude", "output-styles")), false);
  });
});

const settingsIn = (home, value) => {
  mkdirSync(join(home, ".claude"), { recursive: true });
  if (value !== undefined) writeFileSync(join(home, ".claude", "settings.json"), typeof value === "string" ? value : JSON.stringify(value));
  return () => JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
};
const tmp = (name) => realpathSync(mkdtempSync(join(tmpdir(), name)));

describe("keepAutoModeDefaults", () => {
  it("adds $defaults first in each list that lacks it, keeps the user's entries, and does nothing the second time", () => {
    const home = tmp("am-");
    const read = settingsIn(home, { model: "x", autoMode: { environment: ["mine"], soft_deny: ["$defaults", "a"], allow: [], note: "n" } });
    assert.match(keepAutoModeDefaults(home).message, /autoMode\.environment, autoMode\.allow$/);
    assert.deepEqual(read(), { model: "x", autoMode: { environment: ["$defaults", "mine"], soft_deny: ["$defaults", "a"], allow: ["$defaults"], note: "n" } });
    assert.equal(keepAutoModeDefaults(home).status, "skip");
  });
  it("writes nothing when the user sets no list, and never overwrites invalid JSON", () => {
    const home = tmp("am-");
    assert.equal(keepAutoModeDefaults(home).status, "skip");
    assert.equal(existsSync(join(home, ".claude", "settings.json")), false);
    settingsIn(home, "{ nope");
    assert.equal(keepAutoModeDefaults(home).status, "fail");
    assert.equal(readFileSync(join(home, ".claude", "settings.json"), "utf8"), "{ nope");
  });
});

describe("language", () => {
  it("is null until chosen, then comes from the user's settings, where the other keys stay", () => {
    const home = tmp("lang-");
    assert.equal(savedLang(home), null);
    const read = settingsIn(home, { model: "x", env: { A: "1" } });
    assert.equal(savedLang(home), null);
    saveLang(home, "es");
    assert.deepEqual(read(), { model: "x", env: { A: "1", SKUIZOPS_LANG: "es" } });
    assert.equal(savedLang(home), "es");
    assert.equal(savedLang(home, { SKUIZOPS_LANG: "en" }), "en");
  });
  it("never overwrites invalid JSON or an env that is not an object", () => {
    for (const text of ["{ nope", '{"env":"oops"}']) {
      const home = tmp("lang-");
      settingsIn(home, text);
      saveLang(home, "es");
      assert.equal(readFileSync(join(home, ".claude", "settings.json"), "utf8"), text);
    }
  });
});

describe("user settings kept in a dotfiles repo", () => {
  it("writes through the link and keeps the permissions", () => {
    const [home, dotfiles] = [tmp("link-"), tmp("dotfiles-")];
    mkdirSync(join(home, ".claude"));
    const target = join(dotfiles, "settings.json");
    writeFileSync(target, '{"autoMode":{"allow":["mine"]}}', { mode: 0o600 });
    symlinkSync(target, join(home, ".claude", "settings.json"));
    assert.equal(keepAutoModeDefaults(home).status, "ok");
    assert.ok(lstatSync(join(home, ".claude", "settings.json")).isSymbolicLink());
    assert.deepEqual(JSON.parse(readFileSync(target, "utf8")).autoMode.allow, ["$defaults", "mine"]);
    assert.equal(lstatSync(target).mode & 0o777, 0o600);
  });
  it("a broken link is an error, and stays as it is", async () => {
    const home = tmp("link-");
    mkdirSync(join(home, ".claude"));
    const link = join(home, ".claude", "settings.json");
    symlinkSync(join(home, "not-mounted", "settings.json"), link);
    assert.equal(keepAutoModeDefaults(home).status, "fail");
    assert.equal(setAutoUpdate(home).status, "fail");
    await assert.rejects(useGithub(home, async () => assert.fail("no add")), /broken link/);
    assert.ok(lstatSync(link).isSymbolicLink());
    assert.equal(existsSync(join(home, "not-mounted")), false);
  });
});

describe("marketplace from a local folder", () => {
  const folder = (version) => {
    const dir = tmp("mkt-");
    mkdirSync(join(dir, "plugins", "skuizops", ".claude-plugin"), { recursive: true });
    if (version) writeFileSync(join(dir, "plugins", "skuizops", ".claude-plugin", "plugin.json"), JSON.stringify({ version }));
    return dir;
  };
  const entry = (path) => [{ name: "juicebar", source: "directory", path }];
  it("is stale only when the folder holds an older version", () => {
    const [old, same, empty] = [folder("1.4.1"), folder("1.5.0"), folder()];
    assert.deepEqual(staleFolder(entry(old), "1.5.0"), { path: old, version: "1.4.1" });
    assert.equal(staleFolder(entry(same), "1.5.0"), null);
    assert.deepEqual(staleFolder(entry(empty), "1.5.0"), { path: empty, version: null });
    assert.equal(staleFolder([{ name: "juicebar", source: "github", repo: "enderdev01/skuizops" }], "1.5.0"), null);
    assert.equal(staleFolder([], "1.5.0"), null);
  });
  const local = { source: { source: "directory", path: "/old" }, autoUpdate: true };
  it("moves to GitHub: the settings entry changes before the add, and the other keys stay", async () => {
    const home = tmp("mkt-home-");
    const read = settingsIn(home, { model: "x", extraKnownMarketplaces: { other: 1, juicebar: local } });
    let atAdd;
    await useGithub(home, async (cmd, args) => (atAdd = [cmd, ...args, read().extraKnownMarketplaces.juicebar.source.source].join(" ")));
    assert.equal(atAdd, "claude plugin marketplace add enderdev01/skuizops github");
    assert.deepEqual(read(), { model: "x", extraKnownMarketplaces: { other: 1, juicebar: { source: { source: "github", repo: "enderdev01/skuizops" }, autoUpdate: true } } });
  });
  it("puts the entry back when the add fails", async () => {
    const offline = async () => Promise.reject(new Error("offline"));
    for (const before of [{ extraKnownMarketplaces: { juicebar: local } }, { extraKnownMarketplaces: {} }, { model: "x" }, {}]) {
      const home = tmp("mkt-home-");
      const read = settingsIn(home, before);
      await assert.rejects(useGithub(home, offline), /offline/);
      assert.deepEqual(read(), before);
    }
    const home = tmp("mkt-home-");
    await assert.rejects(useGithub(home, offline), /offline/);
    assert.equal(existsSync(join(home, ".claude", "settings.json")), false, "no file before, no file after");
  });
});

describe("menuView", () => {
  const state = { installed: "1.5.0", github: { state: "ok", repo: "o/r" }, missing: [], failing: [] };
  const view = (over) => menuView({ ...state, ...over }, "/p", "1.5.0");
  const values = (over) => view(over).items.map((i) => i.value);
  const text = (over) => view(over).status.map((l) => l.map(([, s]) => s).join("")).join("\n");
  it("offers only what this project needs", () => {
    assert.deepEqual(values(), ["install", "check", "uninstall", "lang", "exit"]);
    assert.deepEqual(values({ installed: null }), ["install", "check", "lang", "exit"]);
    assert.deepEqual(values({ github: { state: "outdated", repo: "o/r" }, missing: [{ name: "unslop" }] }), ["install", "check", "github", "skills", "uninstall", "lang", "exit"]);
    assert.deepEqual(values({ github: { state: "none", why: "w" } }), ["install", "check", "uninstall", "lang", "exit"]);
  });
  it("names the first entry after what it will do", () => {
    const first = (over) => view(over).items[0].label;
    assert.equal(first({ installed: null }), "Install v1.5.0");
    assert.equal(first({ installed: "1.4.1", failing: ["plugin"] }), "Update to v1.5.0");
    assert.equal(first({ failing: ["trusted project"] }), "Repair the setup");
    assert.equal(first(), "Run the setup again");
  });
  it("says what is wrong", () => {
    assert.match(text({ installed: "1.4.1", failing: ["plugin", "deny rules"], github: { state: "missing" } }), /v1\.4\.1, v1\.5\.0 is out\nSetup +1 to fix: deny rules\nGitHub +branches not protected/);
    assert.match(text({ github: { state: "none", why: "needs gh" } }), /GitHub +needs gh/);
  });
});

// The whole flow on a throwaway repo and home, with claude, gh and codex faked: nothing of this machine is touched.
describe("install", () => {
  const machine = ({ from = VERSION, folder = null, interactive = false, answers = {}, github = "ok", settings = {}, plugins = [], prError = null, picks = ["claude"] } = {}) => {
    const home = tmp("flow-home-");
    const project = tmp("flow-proj-");
    execFileSync("git", ["init", "-q", project]);
    const read = settingsIn(home, settings);
    const calls = [];
    const asked = [];
    let installed = from;
    let source = folder ? { name: "juicebar", source: "directory", path: folder } : { name: "juicebar", source: "github" };
    const exec = async (cmd, args, opts = {}) => {
      const text = [cmd, ...args].join(" ");
      if (cmd === "git") return { stdout: execFileSync("git", args, { encoding: "utf8", cwd: opts.cwd }) };
      if (cmd === "codex") throw new Error("no codex");
      if (text === "claude plugin list --json") return { stdout: JSON.stringify([...plugins, ...(installed ? [{ id: "skuizops@juicebar", scope: "project", projectPath: project, version: installed }] : [])]) };
      if (text === "claude plugin marketplace list --json") return { stdout: JSON.stringify([source]) };
      calls.push(text);
      if (text.startsWith("claude plugin marketplace add")) source = { name: "juicebar", source: "github" };
      if (text.startsWith("claude plugin enable skuizops")) {
        const file = join(opts.cwd, ".claude", "settings.json");
        const settings = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
        if (settings.enabledPlugins?.["skuizops@juicebar"]) throw new Error("already enabled at project scope");
        mkdirSync(join(opts.cwd, ".claude"), { recursive: true });
        writeFileSync(file, JSON.stringify({ ...settings, enabledPlugins: { ...settings.enabledPlugins, "skuizops@juicebar": true } }));
      }
      if (/^claude plugin (update|install) skuizops/.test(text) && source.source === "github") installed = VERSION;
      return { stdout: "" };
    };
    const gh = async (cmd, args) => {
      const text = [cmd, ...args].join(" ");
      if (cmd === "git") return { stdout: "" };
      if (text.startsWith("gh repo view")) return { stdout: JSON.stringify({ nameWithOwner: "o/r", viewerPermission: github === "ok" ? "READ" : "ADMIN" }) };
      if (args.includes("-X")) calls.push(text);
      if (text.startsWith("gh pr create")) {
        calls.push(text);
        if (prError) throw new Error(prError);
        return { stdout: "https://github.com/o/r/pull/7\n" };
      }
      if (text.endsWith("--web")) calls.push(text);
      return { stdout: "[]" };
    };
    const menus = [];
    const menu = async (view) => (menus.push(view), picks[menus.length - 1] ?? null);
    const ask = async (question) => {
      asked.push(question.trim());
      return Object.entries(answers).find(([key]) => question.includes(key))?.[1] ?? "";
    };
    return { home, project, read, calls, asked, menus, m: { home, env: {}, exec, github: gh, watch: async () => {}, open: async (args) => (calls.push(["open claude", ...args].join(" ")), 0), ask, menu, interactive } };
  };
  const go = async (f) => {
    const printed = [];
    const print = io.print;
    io.print = (s) => printed.push(s);
    try {
      const here = await place(f.project, f.m);
      const state = await look(here, f.m);
      return { state, code: await install(here, state, f.m), text: printed.join("\n") };
    } finally {
      io.print = print;
    }
  };
  const oldFolder = () => {
    const dir = tmp("flow-mkt-");
    mkdirSync(join(dir, "plugins", "skuizops", ".claude-plugin"), { recursive: true });
    writeFileSync(join(dir, "plugins", "skuizops", ".claude-plugin", "plugin.json"), '{"version":"1.0.0"}');
    return dir;
  };

  it("does in one run what the check asked the human to do by hand", async () => {
    const f = machine({ from: null, settings: { autoMode: { environment: ["mine"] } } });
    const { code, text } = await go(f);
    assert.equal(code, 0, text);
    assert.deepEqual(f.read().autoMode.environment, ["$defaults", "mine"]);
    const project = JSON.parse(readFileSync(join(f.project, ".claude", "settings.json"), "utf8"));
    assert.equal(project.agent, "skuizops:lemon");
    assert.ok(DENY.every((rule) => project.permissions.deny.includes(rule)));
    assert.ok(existsSync(join(f.project, ".githooks", "pre-commit")));
    assert.equal(readFileSync(join(f.home, ".config", "skuizops", "trusted-projects"), "utf8").trim(), f.project);
    assert.match(text, /✓ auto mode defaults/);
    assert.match(text, /✓ trusted project/);
  });

  it("ends by saying it is ready, and starts Claude when picked, without a message that would cost usage", async () => {
    const f = machine({ from: null, interactive: true });
    const { text } = await go(f);
    assert.equal(f.calls.at(-1), "open claude");
    assert.ok(text.includes(`skuizops v${VERSION} is ready to use in this project`) || /is installed\. Still to fix: /.test(text), text);
  });

  it("says everything in Spanish when that is the language", async () => {
    setLang("es");
    try {
      const { code, text } = await go(machine({ from: null, interactive: true, github: "missing", settings: { autoMode: { allow: ["mine"] } }, answers: { "Protect them": "s", Install: "s" } }));
      assert.equal(code, 0, text);
      const english = text.split("\n").filter((l) => /\b(the|is|not|your|already|added|updated|installed|kept|missing|rules|run|ready|new|with|up to date|trusted)\b/i.test(l.replace(/\(MIT\):.*|\S*[/.]\S*|git (switch|add|commit) .*/g, "")));
      assert.deepEqual(english, []);
      assert.match(text, /skuizops v\S+ está (listo para usar|instalado)/);
    } finally {
      setLang("en");
    }
  });

  it("asks nothing and changes nothing on GitHub without a terminal", async () => {
    const f = machine({ github: "missing" });
    await go(f);
    assert.deepEqual(f.asked, []);
    assert.ok(!f.calls.some((c) => c.startsWith("gh") || c.startsWith("open")), f.calls.join("\n"));
  });

  // The project as the human has it: one commit on develop, already on the remote (a bare repo).
  const onDevelop = (f, files = {}) => {
    const git = (...args) => execFileSync("git", args, { cwd: f.project, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    const remote = tmp("flow-remote-");
    execFileSync("git", ["init", "-q", "--bare", remote]);
    for (const [key, value] of [["user.name", "t"], ["user.email", "t@t"], ["commit.gpgsign", "false"]]) git("config", key, value);
    git("switch", "-q", "-c", "develop");
    for (const [file, text] of Object.entries({ "a.txt": "a", ...files })) {
      mkdirSync(join(f.project, file, ".."), { recursive: true });
      writeFileSync(join(f.project, file), text);
    }
    git("add", ".");
    git("commit", "-q", "-m", "first");
    git("remote", "add", "origin", remote);
    git("push", "-q", "-u", "origin", "develop");
    return git;
  };
  const settingsFile = ".claude/settings.json";

  it("leaves nothing loose: commits the setup on its branch, pushes it and prints the pull request", async () => {
    const f = machine({ from: null, interactive: true });
    const git = onDevelop(f, { [settingsFile]: '{"model":"x"}' });
    writeFileSync(join(f.project, "a.txt"), "work in progress");
    writeFileSync(join(f.project, "staged.txt"), "mine");
    git("add", "staged.txt");
    const { code, text } = await go(f);
    assert.equal(code, 0, text);
    assert.equal(git("branch", "--show-current"), "feat/skuizops-setup");
    assert.equal(git("status", "--porcelain"), "M a.txt\nA  staged.txt", "only the user's own work is left, as it was");
    const committed = git("show", "--name-only", "--format=", "HEAD").split("\n");
    for (const file of [settingsFile, ".githooks/pre-commit", ".githooks/.skuizops.json", "scripts/guard/scope.mjs"]) assert.ok(committed.includes(file), committed.join());
    assert.equal(git("rev-parse", "origin/feat/skuizops-setup"), git("rev-parse", "HEAD"));
    assert.equal(git("rev-parse", "develop"), git("rev-parse", "HEAD~1"));
    assert.ok(f.calls.some((c) => c.startsWith("gh pr create --base develop --title chore: add skuizops setup")), f.calls.join("\n"));
    assert.match(text, /Review and merge the pull request of the setup: https:\/\/github\.com\/o\/r\/pull\/7/);
    assert.ok(!text.includes("Commit the setup on a work branch"), text);
    assert.equal(f.calls.at(-1), "open claude");
  });

  it("ends in a menu with what is pending, and starts Claude only when picked", async () => {
    setLang("es");
    try {
      const f = machine({ from: null, interactive: true, picks: ["pr", "exit"] });
      onDevelop(f);
      writeFileSync(join(f.project, "a.txt"), "mine");
      writeFileSync(join(f.project, "b.txt"), "mine");
      const { code, text } = await go(f);
      assert.equal(code, 0, text);
      assert.match(text, /Revisa y mergea el pull request del setup: https:\/\/github\.com\/o\/r\/pull\/7/);
      assert.match(text, /Ahora estás en la rama feat\/skuizops-setup\. Después del merge: git switch develop && git pull/);
      assert.match(text, /Archivos tuyos sin commit, quedaron como estaban: 2/);
      assert.deepEqual(f.menus.map((m) => m.items.map((i) => i.value)), [["pr", "claude", "exit"], ["pr", "claude", "exit"]], "back in the menu after the browser");
      for (const s of [f.menus[0].title, f.menus[0].status[0][0][1], ...f.menus[0].items.flatMap((i) => [i.label, i.hint])]) assert.notEqual(tr(s), s);
      assert.equal(f.calls.at(-1), "gh pr view https://github.com/o/r/pull/7 --web");
      assert.ok(!f.calls.includes("open claude"));
    } finally {
      setLang("en");
    }
  });

  it("turns the plugin on when it is installed and the project's settings lost it, and commits that", async () => {
    const f = machine({ interactive: true });
    const git = onDevelop(f, { [settingsFile]: '{"agent":"skuizops:lemon"}' });
    const { text } = await go(f);
    assert.equal(JSON.parse(git("show", `HEAD:${settingsFile}`)).enabledPlugins["skuizops@juicebar"], true);
    assert.match(text, /it was off and now is on/);
    const calls = f.calls.length;
    const again = await go(f);
    assert.equal(again.code, 0, again.text);
    assert.ok(!f.calls.slice(calls).some((c) => c.startsWith("claude plugin enable")), "Claude Code fails when it is already on");
  });

  const PONYTAIL_ON = { enabledPlugins: { "skuizops@juicebar": true, "ponytail@ponytail": true } };
  const PONYTAIL_OFF = "claude plugin disable ponytail@ponytail --scope local";

  it("fixes the 30 s start by itself when only its own key causes it, and puts that in the pull request", async () => {
    const f = machine({ interactive: true, settings: PONYTAIL_ON });
    const git = onDevelop(f, { [settingsFile]: '{"env":{"SKUIZOPS_DEFAULT_AGENT":"none"},"agent":"skuizops:lemon"}' });
    const { state, text } = await go(f);
    assert.ok(state.failing.includes("start time"));
    assert.deepEqual(f.asked, []);
    assert.ok(!f.calls.includes(PONYTAIL_OFF));
    const committed = JSON.parse(git("show", `HEAD:${settingsFile}`));
    assert.equal(committed.env, undefined);
    assert.equal(committed.agent, "skuizops:lemon");
    assert.equal(git("status", "--porcelain"), "");
    assert.match(text, /pull\/7/);
    assert.ok(!text.includes("start time"), text);
  });

  it("asks before it turns ponytail off for a project that needs its env, and never moves the env", async () => {
    for (const [interactive, answer, asked, off] of [[true, "", 1, true], [true, "n", 1, false], [false, "", 0, false]]) {
      const f = machine({ interactive, settings: PONYTAIL_ON, answers: { "Turn ponytail off": answer } });
      onDevelop(f, { [settingsFile]: '{"env":{"A":"1"}}' });
      const { code } = await go(f);
      assert.equal(code, 0);
      assert.equal(f.asked.length, asked);
      assert.equal(f.calls.includes(PONYTAIL_OFF), off);
      assert.deepEqual(JSON.parse(readFileSync(join(f.project, settingsFile), "utf8")).env, { A: "1" });
    }
  });

  it("asks about ponytail when the same run installs it", async () => {
    const f = machine({ from: null, interactive: true, answers: { "Install ponytail": "y" } });
    onDevelop(f, { [settingsFile]: '{"env":{"A":"1"}}' });
    await go(f);
    assert.ok(f.asked.some((q) => q.startsWith("Turn ponytail off")), f.asked.join());
    assert.ok(f.calls.indexOf(PONYTAIL_OFF) > f.calls.indexOf("claude plugin install ponytail@ponytail"), f.calls.join("\n"));
  });

  it("picks up what an earlier setup left loose", async () => {
    const f = machine();
    const git = onDevelop(f);
    await go(f);
    assert.notEqual(git("status", "--porcelain"), "", "a pipe commits nothing");
    assert.equal(git("branch", "--show-current"), "develop");
    await go({ ...f, m: { ...f.m, interactive: true } });
    assert.equal(git("status", "--porcelain"), "");
  });

  it("commits the Playwright dependency it added, unless package.json already had edits of the user", async () => {
    for (const dirty of [false, true]) {
      const f = machine({ from: null, interactive: true });
      const pkg = join(f.project, "package.json");
      const git = onDevelop(f, { "package.json": '{"dependencies":{"react":"1"}}' });
      if (dirty) writeFileSync(pkg, '{"dependencies":{"react":"2"}}');
      const { exec } = f.m;
      f.m.exec = async (cmd, args, opts) => (cmd === "npm" && writeFileSync(pkg, `${readFileSync(pkg, "utf8")}\n`), exec(cmd, args, opts));
      const { text } = await go(f);
      assert.equal(git("status", "--porcelain"), dirty ? "M package.json" : "", text);
      assert.equal(git("branch", "--show-current"), "feat/skuizops-setup");
    }
  });

  it("never publishes the user's own edits of a file it writes", async () => {
    const f = machine({ from: null, interactive: true });
    const git = onDevelop(f, { [settingsFile]: "{}" });
    writeFileSync(join(f.project, settingsFile), '{"env":{"TOKEN":"secret"}}');
    const { text } = await go(f);
    assert.equal(git("branch", "--show-current"), "develop");
    assert.equal(git("log", "--all", "--format=%s"), "first");
    assert.match(text, /settings\.json also has edits of yours/);
    const hint = text.split("\n").find((l) => l.includes("Commit the setup on a work branch: "));
    assert.ok(hint.includes(".githooks/pre-commit") && !hint.includes("settings.json"), hint);
    const piped = await go({ ...f, m: { ...f.m, interactive: false } });
    assert.match(piped.text, /settings\.json also has edits of yours/);
    assert.ok(!/Commit the setup on a work branch: .*settings\.json/.test(piped.text), piped.text);
  });

  it("keeps an edit of the user that is only staged", async () => {
    for (const [file, text] of [[settingsFile, '{"env":{"A":"mine"}}'], [".githooks/pre-commit", "mine"]]) {
      const f = machine({ from: null, interactive: true });
      const git = onDevelop(f, { [file]: "{}" });
      writeFileSync(join(f.project, file), text);
      git("add", file);
      writeFileSync(join(f.project, file), "{}");
      const { text: printed } = await go(f);
      assert.equal(git("show", `:${file}`), text);
      assert.equal(git("log", "--all", "--format=%s"), "first");
      assert.ok(printed.includes(`${file} also has edits of yours`), printed);
    }
  });

  it("prints a command that commits only the setup, whatever the user has staged", async () => {
    for (const interactive of [true, false]) {
      const f = machine({ from: null, interactive });
      const git = onDevelop(f, { [settingsFile]: "{}" });
      writeFileSync(join(f.project, settingsFile), '{"env":{"A":"mine"}}');
      writeFileSync(join(f.project, "a.txt"), "mine");
      git("add", ".");
      const { text } = await go(f);
      const hint = text.split("\n").find((l) => l.includes("Commit the setup on a work branch: "));
      execFileSync("sh", ["-c", hint.trim().replace("Commit the setup on a work branch: ", "")], { stdio: "ignore" });
      const committed = git("show", "--name-only", "--format=", "HEAD").split("\n");
      assert.ok(committed.includes(".githooks/pre-commit"), committed.join());
      assert.ok(!committed.includes(settingsFile) && !committed.includes("a.txt"), committed.join());
      assert.deepEqual(git("diff", "--cached", "--name-only").split("\n"), [settingsFile, "a.txt"]);
    }
  });

  it("stages nothing when the commit fails", async () => {
    const f = machine({ from: null, interactive: true });
    const git = onDevelop(f, { [settingsFile]: "{}" });
    git("config", "commit.gpgsign", "true");
    git("config", "gpg.program", "false");
    const { code, text } = await go(f);
    assert.equal(code, 0, text);
    assert.equal(git("log", "--all", "--format=%s"), "first");
    assert.equal(git("diff", "--cached", "--name-only"), "");
    assert.match(text, /Commit the setup on a work branch: /);
    git("config", "commit.gpgsign", "false");
    await go(f);
    assert.equal(git("status", "--porcelain"), "", "the next run finishes it");
  });

  it("commits without pushing when the branch has commits GitHub lacks, or is a work branch", async () => {
    for (const branch of ["develop", "feat/mine"]) {
      const f = machine({ from: null, interactive: true });
      const git = onDevelop(f);
      if (branch !== "develop") git("switch", "-q", "-c", branch);
      git("commit", "-q", "--allow-empty", "-m", "not pushed");
      const { text } = await go(f);
      const on = branch === "develop" ? "feat/skuizops-setup" : branch;
      assert.equal(git("branch", "--show-current"), on);
      assert.equal(git("status", "--porcelain"), "");
      assert.equal(git("ls-remote", "--heads", "origin").split("\n").length, 1);
      assert.ok(!f.calls.some((c) => c.startsWith("gh pr")), f.calls.join("\n"));
      assert.ok(text.includes(`You are on the branch ${on}, with the setup committed only on this machine.`), text);
      const push = text.split("\n").find((l) => l.includes("To push it")).split(": ").at(-1);
      assert.equal(push, `git push -u origin ${on}`);
      git(...push.split(" ").slice(1));
      assert.equal(git("rev-parse", `origin/${on}`), git("rev-parse", "HEAD"));
      assert.deepEqual(f.menus[0].items.map((i) => i.value), ["claude", "exit"]);
    }
  });

  it("keeps the commit and says so when the pull request fails", async () => {
    const f = machine({ from: null, interactive: true, prError: "GraphQL error: no" });
    const git = onDevelop(f);
    const { code, text } = await go(f);
    assert.equal(code, 0, text);
    assert.equal(git("status", "--porcelain"), "");
    assert.match(text, /committed on feat\/skuizops-setup, but its pull request failed/);
    assert.match(text, /GraphQL error: no/);
    assert.match(text, /To open it: git push -u origin feat\/skuizops-setup && gh pr create --base develop --fill/);
  });

  it("a stale local folder: moves to GitHub on Enter, and the new version arrives", async () => {
    const f = machine({ from: "1.0.0", folder: oldFolder(), interactive: true });
    const { code, text } = await go(f);
    assert.equal(code, 0, text);
    assert.deepEqual(f.asked, ["Get it from GitHub instead? [Y/n]"]);
    assert.ok(f.calls.includes("claude plugin marketplace add enderdev01/skuizops"));
    assert.ok(text.includes(`v1.0.0 → v${VERSION}`), text);
  });

  it("a stale local folder that stays is an error, never a quiet \"up to date\"", async () => {
    for (const interactive of [true, false]) {
      const f = machine({ from: "1.0.0", folder: oldFolder(), interactive, answers: { "from GitHub": "n" } });
      const { code, text } = await go(f);
      assert.equal(code, 1);
      assert.match(text, /still v1\.0\.0.*the marketplace is the folder/);
      assert.ok(!f.calls.some((c) => c.includes("marketplace add")));
    }
  });

  it("protects the branches only after a yes", async () => {
    for (const [answer, sent] of [["", 0], ["y", 1]]) {
      const f = machine({ interactive: true, github: "missing", answers: { "Protect them": answer } });
      const { state } = await go(f);
      assert.equal(state.github.state, "missing");
      assert.equal(f.calls.filter((c) => c.startsWith("gh api -X POST repos/o/r/rulesets")).length, sent);
      assert.ok(!f.calls.some((c) => c.includes("visibility")));
    }
  });

  it("does not ask about skills the user already has", async () => {
    const f = machine({ from: null, interactive: true, plugins: [{ id: "ponytail@ponytail", scope: "user" }, { id: "engram@engram", scope: "user" }] });
    await go(f);
    assert.deepEqual(f.asked, []);
  });

  it("offers the missing skills on the first install, not again on an update", async () => {
    const first = machine({ from: null, interactive: true });
    await go(first);
    assert.deepEqual(first.asked, ["Install ponytail, engram? [y/N]"]);
    const later = machine({ interactive: true });
    await go(later);
    assert.deepEqual(later.asked, []);
  });
});
