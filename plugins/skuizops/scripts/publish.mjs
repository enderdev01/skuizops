// Make the current GitHub repo public with only collaborators able to push or open pull requests. Run by the human only,
// through the /skuizops:publish command (which the model cannot invoke); human-only-guard.mjs blocks agents from running this script.
//   node publish.mjs [owner/repo]   dry run without the argument; applies when it equals the repo's nameWithOwner
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PROTECTED } from "./branch-guard.mjs";
import { isMain } from "./scope.mjs";

const SECRET = /(^|\/)(\.env(\..*)?|.*\.pem|.*\.key|id_rsa.*|id_ed25519.*|credentials.*)$/i;
const TEMPLATE = /\.(example|sample)$/i;
const RULESET = "skuizops-protected";

const run = promisify(execFile);
// The real exec: stdin (a string) is passed through to the child.
export const realExec = (cmd, args, { input, cwd } = {}) => {
  const p = run(cmd, args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (input !== undefined) p.child.stdin.end(input);
  return p;
};

// The workflow the create-verification-skill skill installs: its `verify` job runs the project's verify on every PR.
export const VERIFY_WORKFLOW = ".github/workflows/verify.yml";
// GitHub Actions' app id: pinning the check to it stops anyone with write access from posting a green `verify` status.
const GITHUB_ACTIONS = 15368;

export const rulesetBody = ({ requireVerify = false } = {}) => ({
  name: RULESET,
  target: "branch",
  enforcement: "active",
  conditions: { ref_name: { include: ["~DEFAULT_BRANCH", ...PROTECTED.flatMap((b) => [`refs/heads/${b}`, `refs/heads/${b}/**`])], exclude: [] } },
  // GitHub rejects (422) a pull_request rule missing any of these five parameters. Zero approvals: a solo maintainer
  // cannot approve their own PR. Review threads must be resolved, so a reviewer's finding is fixed or answered first.
  rules: [
    { type: "deletion" },
    { type: "non_fast_forward" },
    {
      type: "pull_request",
      parameters: { required_approving_review_count: 0, dismiss_stale_reviews_on_push: true, require_code_owner_review: false, require_last_push_approval: false, required_review_thread_resolution: true },
    },
    // A red verify cannot merge, whoever merges: the agent asked to, or the human. Strict: tested against the current base.
    // Not on create: the workflow runs on pull requests, so a new release/* branch's commit has no verify run of its own.
    ...(requireVerify
      ? [{ type: "required_status_checks", parameters: { strict_required_status_checks_policy: true, do_not_enforce_on_create: true, required_status_checks: [{ context: "verify", integration_id: GITHUB_ACTIONS }] } }]
      : []),
  ],
});

// True when `live` holds everything in `want`: GitHub answers with extra keys and defaults of its own.
const covers = (live, want) => {
  if (Array.isArray(want)) return Array.isArray(live) && want.every((w) => live.some((l) => covers(l, w)));
  if (want && typeof want === "object") return Boolean(live) && Object.entries(want).every(([key, value]) => covers(live[key], value));
  return live === want;
};
const trackedFiles = async (exec, cwd) => (await exec("git", ["ls-files"], { cwd })).stdout.split("\n").filter(Boolean);
const findRuleset = async (exec, cwd, repo) => JSON.parse((await exec("gh", ["api", `repos/${repo}/rulesets`], { cwd })).stdout || "[]").find((r) => r.name === RULESET);

// Whether the branches of this repo are protected on GitHub. Only reads. `cwd` is the repo root.
// state: "ok"; "missing" or "outdated", which applyRuleset fixes; "none" with `why` when this person cannot set it.
export async function rulesetState({ exec = realExec, cwd = process.cwd() } = {}) {
  let info;
  try {
    info = JSON.parse((await exec("gh", ["repo", "view", "--json", "nameWithOwner,viewerPermission"], { cwd })).stdout);
  } catch {
    return { state: "none", why: "needs gh, logged in, and a GitHub repo" };
  }
  const repo = info.nameWithOwner;
  if (info.viewerPermission !== "ADMIN") return { state: "none", repo, why: `only an admin of ${repo} can set it` };
  try {
    const requireVerify = (await trackedFiles(exec, cwd)).includes(VERIFY_WORKFLOW);
    const found = await findRuleset(exec, cwd, repo);
    if (!found) return { state: "missing", repo, requireVerify };
    const live = JSON.parse((await exec("gh", ["api", `repos/${repo}/rulesets/${found.id}`], { cwd })).stdout);
    return { state: covers(live, rulesetBody({ requireVerify })) ? "ok" : "outdated", repo, requireVerify };
  } catch (error) {
    const text = String(error.stderr || error.message).trim().split("\n")[0].replace(/^gh: /, "");
    return { state: "none", repo, why: /upgrade to github/i.test(text) ? "private repo: rulesets need a paid plan" : text };
  }
}

// Creates or updates the ruleset. Changes nothing else: visibility and who may open pull requests are publish()'s.
export async function applyRuleset({ repo, requireVerify, exec = realExec, cwd = process.cwd() }) {
  const existing = await findRuleset(exec, cwd, repo);
  const [method, path] = existing ? ["PUT", `repos/${repo}/rulesets/${existing.id}`] : ["POST", `repos/${repo}/rulesets`];
  await exec("gh", ["api", "-X", method, path, "--input", "-"], { cwd, input: JSON.stringify(rulesetBody({ requireVerify })) });
}

export async function publish({ confirm = "", exec = realExec, cwd = process.cwd() } = {}) {
  let info;
  try {
    info = JSON.parse((await exec("gh", ["repo", "view", "--json", "nameWithOwner,visibility,defaultBranchRef"], { cwd })).stdout);
  } catch (error) {
    throw new Error(`Could not read the repo with gh (is gh installed, logged in, and is this a GitHub repo?): ${error.message}`);
  }
  const repo = info.nameWithOwner;
  const tracked = await trackedFiles(exec, cwd);
  const secrets = tracked.filter((f) => SECRET.test(f) && !TEMPLATE.test(f));
  if (secrets.length) throw new Error(`Tracked files look like secrets; nothing was changed. Remove them from git (and rotate them) first:\n${secrets.join("\n")}`);

  const branches = ["the default branch", ...PROTECTED].join(", ");
  const requireVerify = tracked.includes(VERIFY_WORKFLOW);
  const checks = requireVerify
    ? "the verify check must pass on an up-to-date branch"
    : `no required check: commit ${VERIFY_WORKFLOW} (the create-verification-skill skill writes it) and run this again`;
  if (confirm.trim() !== repo) {
    return [
      `Plan for ${repo} (currently ${info.visibility}); nothing changed:`,
      "1. Only collaborators can open pull requests (pull_request_creation_policy=collaborators_only)",
      "2. The repo becomes public",
      `3. Ruleset "${RULESET}": no deletion, no force push, changes only through pull requests (0 approvals, review threads resolved), ${checks}, on: ${branches}`,
      `To apply, run: /skuizops:publish ${repo}`,
    ].join("\n");
  }

  const done = [];
  const step = async (label, fn) => {
    try {
      await fn();
      done.push(label);
    } catch (error) {
      throw new Error(`${label} failed: ${error.message}. Already applied: ${done.length ? done.join("; ") : "nothing"}.`);
    }
  };
  await step("Only collaborators can open pull requests", () => exec("gh", ["api", "-X", "PATCH", `repos/${repo}`, "-f", "pull_request_creation_policy=collaborators_only"], { cwd }));
  if (info.visibility?.toUpperCase() === "PUBLIC") done.push("Repo was already public");
  else await step("Repo is public", () => exec("gh", ["repo", "edit", repo, "--visibility", "public", "--accept-visibility-change-consequences"], { cwd }));
  await step(`Ruleset "${RULESET}"`, () => applyRuleset({ repo, requireVerify, exec, cwd }));
  return [...done.map((d) => `ok: ${d}`), "Anyone can still fork a public repo; only collaborators can push or open pull requests here."].join("\n");
}

if (isMain(import.meta.url)) {
  try {
    process.stdout.write(`${await publish({ confirm: process.argv[2] ?? "" })}\n`);
  } catch (error) {
    process.stderr.write(`skuizops: ${error.message}\n`);
    process.exit(1);
  }
}
