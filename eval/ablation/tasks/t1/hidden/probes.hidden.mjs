// Extra probes of the t1 contract: numeric version comparison, nothing written on refusal, check wording.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { check } from "./check.mjs";
import { installHooks } from "./install-hooks.mjs";
import { trust } from "./trust.mjs";

const { version } = JSON.parse(readFileSync(new URL("../.claude-plugin/plugin.json", import.meta.url), "utf8"));

const repo = () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "probe-")));
  execFileSync("git", ["init", "-q", dir]);
  return dir;
};
const hooksPath = (dir) => execFileSync("git", ["-C", dir, "config", "core.hooksPath"], { encoding: "utf8" }).trim();
const manifestFile = (dir) => join(dir, ".githooks", ".skuizops.json");
const setManifest = (dir, change) => {
  const m = JSON.parse(readFileSync(manifestFile(dir), "utf8"));
  change(m);
  writeFileSync(manifestFile(dir), JSON.stringify(m));
};
// Every file under dir (outside .git) with its content.
const snapshot = (dir) => {
  const out = {};
  for (const entry of readdirSync(dir, { recursive: true })) {
    if (entry === ".git" || entry.startsWith(".git/")) continue;
    const file = join(dir, entry);
    out[entry] = statSync(file).isFile() ? readFileSync(file, "utf8") : null;
  }
  return out;
};
const installedBy = (v) => {
  const dir = repo();
  installHooks(dir);
  setManifest(dir, (m) => (v === undefined ? delete m.version : (m.version = v)));
  return dir;
};

describe("probes installHooks", () => {
  it("refuses 1.10.0 over 1.3.1 (numeric comparison) and writes nothing", () => {
    const dir = installedBy("1.10.0");
    const before = snapshot(dir);
    assert.throws(() => installHooks(dir), /newer/);
    assert.deepEqual(snapshot(dir), before);
  });

  it("accepts a manifest with the same version", () => {
    assert.doesNotThrow(() => installHooks(installedBy(version)));
  });

  it("accepts an older manifest version", () => {
    assert.doesNotThrow(() => installHooks(installedBy("0.1.0")));
  });

  it("accepts a manifest without a version", () => {
    assert.doesNotThrow(() => installHooks(installedBy(undefined)));
  });

  it("leaves core.hooksPath alone when it refuses", () => {
    const dir = installedBy("1.10.0");
    execFileSync("git", ["-C", dir, "config", "core.hooksPath", ".husky"]);
    assert.throws(() => installHooks(dir), /newer/);
    assert.equal(hooksPath(dir), ".husky");
  });
});

describe("probes check", () => {
  function sandbox() {
    const home = realpathSync(mkdtempSync(join(tmpdir(), "probe-check-")));
    const project = join(home, "DEV", "app");
    const env = { HOME: home };
    mkdirSync(join(project, ".claude", "verification"), { recursive: true });
    mkdirSync(join(home, ".claude", "plugins"), { recursive: true });
    spawnSync("git", ["init", "-q", project]);
    installHooks(project, env);
    trust(project, env);
    writeFileSync(join(project, ".claude", "settings.json"), JSON.stringify({ agent: "skuizops:lemon" }));
    writeFileSync(join(home, ".claude", "plugins", "installed_plugins.json"), JSON.stringify({ plugins: { "skuizops@juicebar": [{ scope: "user", version }] } }));
    writeFileSync(join(home, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: { "skuizops@juicebar": true } }));
    return { project, rows: () => check({ project, home, env }) };
  }

  it("tells to update the plugin when the manifest is 1.10.0", () => {
    const s = sandbox();
    const content = "#!/bin/sh\n# newer\n";
    writeFileSync(join(s.project, ".githooks", "pre-commit"), content);
    writeFileSync(join(s.project, "scripts", "guard", "branch-guard.mjs"), content);
    const hash = createHash("sha256").update(content).digest("hex");
    setManifest(s.project, (m) => {
      m.version = "1.10.0";
      m.files[".githooks/pre-commit"] = hash;
      m.files["scripts/guard/branch-guard.mjs"] = hash;
    });
    for (const name of ["git hooks", "project guards"]) {
      const r = s.rows().find((row) => row.name === name);
      assert.equal(r.status, "fail", name);
      assert.match(r.text, /claude plugin update skuizops@juicebar/);
      assert.match(r.text, /v1\.10\.0/);
      assert.doesNotMatch(r.text, /install-hooks|outdated/);
    }
  });

  it("reports both rows ok when the manifest has the plugin's version and the files are identical", () => {
    const s = sandbox();
    for (const name of ["git hooks", "project guards"]) assert.equal(s.rows().find((row) => row.name === name).status, "ok", name);
  });
});
