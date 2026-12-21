import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { applyRuleset, publish, rulesetBody, rulesetState } from "./publish.mjs";

// Fake exec: records every call; `rulesets` is what the list endpoint returns, `failOn` makes a matching call reject.
function fake({ visibility = "PRIVATE", files = ["README.md"], rulesets = [], failOn } = {}) {
  const calls = [];
  const exec = async (cmd, args, opts = {}) => {
    const line = `${cmd} ${args.join(" ")}`;
    calls.push({ line, input: opts.input });
    if (failOn && line.includes(failOn)) throw new Error("boom");
    if (line.startsWith("gh repo view")) return { stdout: JSON.stringify({ nameWithOwner: "o/r", visibility, defaultBranchRef: { name: "main" } }) };
    if (line.startsWith("git ls-files")) return { stdout: files.join("\n") };
    if (line === "gh api repos/o/r/rulesets") return { stdout: JSON.stringify(rulesets) };
    return { stdout: "" };
  };
  const mutating = () => calls.filter((c) => /-X|repo edit/.test(c.line));
  return { exec, calls, mutating };
}

describe("publish", () => {
  it("dry run without confirm changes nothing and shows the plan", async () => {
    const f = fake();
    const out = await publish({ exec: f.exec });
    assert.equal(f.mutating().length, 0);
    assert.match(out, /To apply, run: \/skuizops:publish o\/r/);
    assert.match(out, /main/);
  });

  it("dry run with a wrong confirm changes nothing", async () => {
    const f = fake();
    await publish({ confirm: "x/y", exec: f.exec });
    assert.equal(f.mutating().length, 0);
  });

  it("a tracked secret stops before any mutating call", async () => {
    const f = fake({ files: ["src/a.js", "config/.env.production", "deploy/server.pem"] });
    await assert.rejects(publish({ confirm: "o/r", exec: f.exec }), /\.env\.production[\s\S]*server\.pem/);
    assert.equal(f.mutating().length, 0);
  });

  it("allows .example and .sample templates", async () => {
    const f = fake({ files: [".env.example", "id_rsa.sample", "credentials.sample"] });
    await publish({ confirm: "o/r", exec: f.exec });
    assert.equal(f.mutating().length, 3);
  });

  it("applies policy, then visibility, then ruleset", async () => {
    const f = fake();
    const out = await publish({ confirm: "o/r", exec: f.exec });
    const m = f.mutating().map((c) => c.line);
    assert.equal(m.length, 3);
    assert.match(m[0], /^gh api -X PATCH repos\/o\/r -f pull_request_creation_policy=collaborators_only$/);
    assert.match(m[1], /^gh repo edit o\/r --visibility public --accept-visibility-change-consequences$/);
    assert.match(m[2], /^gh api -X POST repos\/o\/r\/rulesets --input -$/);
    assert.match(out, /fork/);
  });

  it("skips the visibility edit when already public", async () => {
    const f = fake({ visibility: "PUBLIC" });
    await publish({ confirm: "o/r", exec: f.exec });
    assert.equal(f.calls.filter((c) => c.line.includes("repo edit")).length, 0);
  });

  it("updates an existing ruleset with PUT instead of creating another", async () => {
    const f = fake({ rulesets: [{ id: 7, name: "skuizops-protected" }] });
    await publish({ confirm: "o/r", exec: f.exec });
    const m = f.mutating().map((c) => c.line);
    assert.match(m.at(-1), /^gh api -X PUT repos\/o\/r\/rulesets\/7 --input -$/);
    assert.equal(m.filter((l) => l.includes("POST")).length, 0);
  });

  it("sends a ruleset body covering the default and protected branches", async () => {
    const f = fake();
    await publish({ confirm: "o/r", exec: f.exec });
    const body = JSON.parse(f.calls.find((c) => c.line.includes("POST")).input);
    assert.equal(body.name, "skuizops-protected");
    assert.equal(body.target, "branch");
    assert.equal(body.enforcement, "active");
    assert.ok(body.conditions.ref_name.include.includes("~DEFAULT_BRANCH"));
    assert.ok(body.conditions.ref_name.include.includes("refs/heads/main"));
    assert.ok(body.conditions.ref_name.include.includes("refs/heads/main/**"));
    assert.deepEqual(body.conditions.ref_name.exclude, []);
    const types = body.rules.map((r) => r.type);
    assert.ok(types.includes("deletion") && types.includes("non_fast_forward"));
    // Every parameter GitHub's REST schema marks required for a pull_request rule, or the API answers 422.
    assert.deepEqual(body.rules.find((r) => r.type === "pull_request").parameters, {
      required_approving_review_count: 0,
      dismiss_stale_reviews_on_push: true,
      require_code_owner_review: false,
      require_last_push_approval: false,
      required_review_thread_resolution: true,
    });
    // No workflow in git: requiring a check nothing posts would block every merge.
    assert.ok(!types.includes("required_status_checks"));
  });

  it("requires the verify check, pinned to GitHub Actions, when the verify workflow is tracked", async () => {
    const f = fake({ files: ["README.md", ".github/workflows/verify.yml"] });
    assert.match(await publish({ exec: f.exec }), /the verify check must pass on an up-to-date branch/);
    await publish({ confirm: "o/r", exec: f.exec });
    const body = JSON.parse(f.calls.find((c) => c.line.includes("POST")).input);
    assert.deepEqual(body.rules.find((r) => r.type === "required_status_checks").parameters, {
      strict_required_status_checks_policy: true,
      do_not_enforce_on_create: true,
      required_status_checks: [{ context: "verify", integration_id: 15368 }],
    });
  });

  // The required context is the job name; a job behind `if:` is skipped, and a skipped job counts as passed.
  for (const [label, url] of [["the project template", "../templates/github/verify.yml"], ["this repo", "../../../.github/workflows/verify.yml"]]) {
    it(`${label} has the unconditional verify job the ruleset requires`, () => {
      const text = readFileSync(new URL(url, import.meta.url), "utf8");
      assert.match(text, /^jobs:\n  verify:\n    name: verify\n/m);
      assert.match(text, /^on:\n  pull_request:/m);
      assert.doesNotMatch(text, /^\s+if:/m);
      assert.match(text, /run: node scripts\/control\.mjs verify$/m);
    });
  }

  it("says how to get the required check when the workflow is missing", async () => {
    assert.match(await publish({ exec: fake().exec }), /no required check: commit \.github\/workflows\/verify\.yml/);
  });

  it("a failure in the visibility step reports that the policy step applied", async () => {
    const f = fake({ failOn: "repo edit" });
    await assert.rejects(publish({ confirm: "o/r", exec: f.exec }), /Repo is public failed[\s\S]*Already applied: Only collaborators can open pull requests/);
    assert.equal(f.calls.filter((c) => c.line.includes("rulesets")).length, 0);
  });

  it("fails clearly when gh cannot read the repo", async () => {
    await assert.rejects(publish({ exec: async () => { throw new Error("ENOENT"); } }), /gh/);
  });
});

describe("rulesetState", () => {
  const state = ({ permission = "ADMIN", files = [], list = [], live, fail } = {}) => {
    const calls = [];
    const exec = async (cmd, args) => {
      const line = `${cmd} ${args.join(" ")}`;
      calls.push(line);
      if (fail && line.includes(fail[0])) throw Object.assign(new Error("x"), { stderr: fail[1] });
      if (line.startsWith("gh repo view")) return { stdout: JSON.stringify({ nameWithOwner: "o/r", viewerPermission: permission }) };
      if (line.startsWith("git ls-files")) return { stdout: files.join("\n") };
      return { stdout: JSON.stringify(line.endsWith("/7") ? live : list) };
    };
    return rulesetState({ exec }).then((r) => ({ ...r, calls }));
  };
  const VERIFY = ".github/workflows/verify.yml";
  const list = [{ id: 7, name: "skuizops-protected" }];
  // GitHub adds keys and defaults of its own to what was sent.
  const asLive = (body) => ({ id: 7, ...body, rules: body.rules.map((r) => ({ ...r, parameters: r.parameters && { ...r.parameters, allowed_merge_methods: ["merge"] } })) });

  it("ok when GitHub holds everything the ruleset asks for, extra keys and all", async () => {
    const r = await state({ files: [VERIFY], list, live: asLive(rulesetBody({ requireVerify: true })) });
    assert.deepEqual([r.state, r.repo, r.requireVerify], ["ok", "o/r", true]);
  });
  it("outdated when a rule or a parameter is missing", async () => {
    assert.equal((await state({ files: [VERIFY], list, live: asLive(rulesetBody()) })).state, "outdated", "no verify check");
    const loose = asLive(rulesetBody());
    loose.rules.find((r) => r.type === "pull_request").parameters.required_review_thread_resolution = false;
    assert.equal((await state({ list, live: loose })).state, "outdated", "threads may stay open");
    assert.equal((await state({ list, live: { ...asLive(rulesetBody()), enforcement: "disabled" } })).state, "outdated", "disabled");
  });
  it("missing when there is no such ruleset", async () => assert.equal((await state()).state, "missing"));
  it("none, with the reason, when this person cannot set it", async () => {
    assert.match((await state({ fail: ["repo view", "no gh"] })).why, /needs gh/);
    assert.match((await state({ permission: "WRITE" })).why, /only an admin of o\/r/);
    assert.equal((await state({ fail: ["rulesets", "gh: Upgrade to GitHub Pro or make this repository public (HTTP 403)\nmore"] })).why, "private repo: rulesets need a paid plan");
    assert.equal((await state({ fail: ["rulesets", "gh: Not Found (HTTP 404)\nmore"] })).why, "Not Found (HTTP 404)");
  });
  it("only reads", async () => assert.ok(!(await state()).calls.some((c) => /-X|repo edit/.test(c))));
});

describe("applyRuleset", () => {
  it("creates or updates the ruleset and touches nothing else", async () => {
    for (const [rulesets, line] of [[[], "gh api -X POST repos/o/r/rulesets --input -"], [[{ id: 7, name: "skuizops-protected" }], "gh api -X PUT repos/o/r/rulesets/7 --input -"]]) {
      const { exec, mutating } = fake({ rulesets });
      await applyRuleset({ repo: "o/r", requireVerify: true, exec });
      assert.deepEqual(mutating().map((c) => c.line), [line]);
      assert.deepEqual(JSON.parse(mutating()[0].input), rulesetBody({ requireVerify: true }));
    }
  });
});
