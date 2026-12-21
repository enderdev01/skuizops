// Terminal UI of the installer: steps, the animated panel, the menu and the questions. setup.mjs and uninstall.mjs use it.
// Three levels, picked once: animated panel (color terminal, big enough), one spinner line per step (color terminal,
// too small, or reduced motion), and plain lines (pipes, CI, NO_COLOR).
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { emitKeypressEvents } from "node:readline";
import { createInterface } from "node:readline/promises";
import { tr } from "./lang.mjs";
import { easeOut, JUICE, LOGO_MS, logo, SCENE, scene, sgr, toLines } from "./scene.mjs";

const { stdin, stdout } = process;
const depth = stdout.isTTY ? stdout.getColorDepth() : 1; // Node reads NO_COLOR, FORCE_COLOR and TERM here
const fancy = depth > 1;
// Claude Code's own setting: someone who turned its animations off does not want ours either.
const calm = (() => {
  try {
    return JSON.parse(readFileSync(join(homedir(), ".claude", "settings.json"), "utf8")).prefersReducedMotion === true;
  } catch {
    return false;
  }
})();
export const interactive = Boolean(stdin.isTTY && stdout.isTTY);
const FRAME_MS = 80;
const MIN = { columns: 72, rows: 18 };
const roomy = () => stdout.columns >= MIN.columns && stdout.rows >= MIN.rows;
const pictured = () => fancy && depth >= 8 && roomy();

// --- text ---

const CODES = { bold: "1", dim: "2", green: "32", yellow: "33", red: "31", accent: depth >= 8 ? `1;${sgr(38, JUICE.mango, depth)}` : "1;33" };
export const paint = (style, s) => (fancy && style && s ? `\x1b[${CODES[style]}m${s}\x1b[0m` : s);
export const dim = (s) => paint("dim", tr(s));
export const MARK = { ok: paint("green", "✓"), skip: paint("yellow", "•"), fail: paint("red", "✗") };

const WIDE = /[\p{Emoji_Presentation}\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/u;
const cells = (c) => (/\p{M}|\u200d|\ufe0f/u.test(c) ? 0 : WIDE.test(c) ? 2 : 1);
export const textWidth = (s) => [...s].reduce((n, c) => n + cells(c), 0);

// A line is a list of [style, text]. fit() paints it in exactly `width` cells: a longer one is cut with "…". A line that
// wrapped would break the redraw, which counts lines.
export function fit(line, width) {
  const total = line.reduce((n, [, text]) => n + textWidth(text), 0);
  const cut = total > width;
  let room = cut ? width - 1 : width;
  let shown = "";
  let full = false;
  for (const [style, text] of line) {
    let part = "";
    for (const c of text.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, " ")) {
      if ((full ||= cells(c) > room)) break;
      part += c;
      room -= cells(c);
    }
    shown += paint(style, part);
  }
  // A wide character that did not fit leaves a cell free: pad it, or the border moves.
  return shown + (cut ? "…" : "") + " ".repeat(room);
}

// The box: the picture (when given) at the left, `right` lines beside it. Every line is exactly `width` cells.
export function box({ title, right, picture, width }) {
  const inner = width - 4;
  const side = picture ? SCENE.width + 2 : 0;
  const height = Math.max(right.length, picture?.length ?? 0);
  const edge = (s) => paint("dim", s);
  const rows = Array.from({ length: height }, (_, i) => {
    const left = picture ? `${picture[i] ?? " ".repeat(SCENE.width)}  ` : "";
    return `${edge("│")} ${left}${fit(right[i] ?? [], inner - side)} ${edge("│")}`;
  });
  const name = Math.min(textWidth(title) + 2, width - 4);
  return [`${edge("╭─")}${fit([["bold", ` ${title} `]], name)}${edge(`${"─".repeat(width - 3 - name)}╮`)}`, ...rows, edge(`╰${"─".repeat(width - 2)}╯`)];
}

// --- redraw ---

let drawn = 0;
const erase = () => {
  if (drawn) stdout.write(`\x1b[${drawn}A\r\x1b[J`);
  drawn = 0;
};
function draw(lines) {
  // 2026: terminals that know it show the frame at once, without flicker; the others ignore it.
  stdout.write(`\x1b[?2026h${drawn ? `\x1b[${drawn}A` : ""}${lines.map((l) => `\r\x1b[2K${l}\n`).join("")}\x1b[J\x1b[?2026l`);
  drawn = lines.length;
}
const cursor = (on) => fancy && stdout.write(on ? "\x1b[?25h" : "\x1b[?25l");
const boxWidth = () => Math.min(stdout.columns - 1, 96);
if (interactive) {
  process.on("exit", () => cursor(true));
  process.on("SIGINT", () => process.exit(130));
  // The terminal rewraps what was drawn, so the line count no longer holds: start on a clean screen.
  stdout.on("resize", () => {
    if (drawn) stdout.write("\x1b[2J\x1b[H");
    drawn = 0;
  });
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const io = { print: (s) => stdout.write(`${s}\n`) }; // tests replace print
export const out = (s) => (live ? live.notes.push(tr(s)) : io.print(tr(s)));

// The wordmark, once. The caller starts reading what the menu needs before calling it, so it adds little time.
export async function intro(version) {
  const tag = dim(`v${version}`);
  if (!pictured()) {
    out(`\n${paint("accent", "skuizops")} ${tag}\n`);
    return;
  }
  out("");
  if (!calm) {
    cursor(false);
    for (let t = 0; t < LOGO_MS; t += 40) {
      draw(toLines(logo(t), depth).map((l) => `  ${l}`));
      await sleep(40);
    }
  }
  erase();
  const lines = toLines(logo(), depth).map((l) => `  ${l}`);
  out(`${lines.join("\n")}\n  ${dim("Five fruits squeeze your code.")} ${tag}\n`);
  cursor(true);
}

// One line with a spinner; text() returns the line after it, read again on every frame.
const spin = (text) => {
  let i = 0;
  return setInterval(() => stdout.write(`\r\x1b[2K${fit([["accent", SPIN[calm ? 0 : i++ % SPIN.length]], ...text()], stdout.columns - 1).trimEnd()}`), FRAME_MS);
};
export async function busy(label, promise) {
  const timer = fancy ? spin(() => [["dim", tr(` ${label}`)]]) : null;
  try {
    return await promise;
  } finally {
    clearInterval(timer);
    if (timer) stdout.write("\r\x1b[2K");
  }
}

// --- steps ---

// The open panel: { title, total, drain, steps, notes, level, at, timer }. Null when steps print line by line.
let live = null;
const SPIN = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
const STEP_ROWS = SCENE.height / 2;

export function panelFrame({ title, total, drain, steps, level, finish = 0, rows = STEP_ROWS }, t, width) {
  const done = steps.filter((s) => s.status !== "run").length;
  const working = done < steps.length;
  const rotten = steps.flatMap((s, i) => (s.status === "fail" ? [(i + 0.5) / Math.max(total, steps.length)] : []));
  const right = steps.slice(-rows).map((s) => [
    s.status === "run" ? ["accent", `${SPIN[Math.floor(t / FRAME_MS) % SPIN.length]} `] : [{ ok: "green", skip: "yellow", fail: "red" }[s.status], `${{ ok: "✓", skip: "•", fail: "✗" }[s.status]} `],
    [s.status === "run" ? "bold" : null, s.label],
    ["dim", s.text ? `  ${s.text}` : ""],
  ]);
  return box({ title: `${title}  ${done}/${Math.max(total, steps.length)}`, right, picture: toLines(scene({ t, level, working: working && !drain, finish: drain ? 0 : finish, rotten: drain ? [] : rotten }), depth), width });
}

// While the panel is open the terminal does not echo: a key pressed meanwhile would shift the frame. Raw mode also turns
// Ctrl-C into a plain byte, so pass it on to the whole process group, as the terminal would.
const onPanelKey = (data) => String(data).includes("\x03") && process.kill(0, "SIGINT");
const listenPanel = (on) => {
  stdin.setRawMode(on);
  stdin[on ? "on" : "off"]("data", onPanelKey);
  stdin[on ? "resume" : "pause"]();
};

// Opens the panel. drain: the glass empties instead (uninstall). Without room for it, steps print line by line.
export function openPanel(title, total, { drain = false } = {}) {
  if (!interactive || !pictured() || calm) return;
  cursor(false);
  listenPanel(true);
  live = { title: tr(title), total, drain, steps: [], notes: [], level: drain ? 1 : 0, at: Date.now() };
  const tick = () => {
    const done = live.steps.filter((s) => s.status !== "run").length;
    const share = Math.min(1, done / Math.max(live.total, live.steps.length, 1));
    live.level += ((drain ? 1 - share : share) - live.level) * 0.22;
    draw(panelFrame(live, Date.now() - live.at, boxWidth()));
  };
  live.timer = setInterval(tick, FRAME_MS);
  tick();
}

// Closes the panel: the glass settles and stays on the screen beside every step. Below it, whole, what did not fit in the box.
export async function closePanel() {
  if (!live) return;
  const { steps, notes, drain, at, timer } = live;
  clearInterval(timer);
  const [from, to] = [live.level, drain ? 0 : 1];
  const settled = (k) => ({ ...live, total: steps.length, level: from + (to - from) * easeOut(k), finish: steps.some((s) => s.status === "fail") ? 0 : k });
  for (let k = 1; k <= 12; k++) {
    draw(panelFrame(settled(k / 12), Date.now() - at, boxWidth()));
    await sleep(FRAME_MS / 2);
  }
  const last = panelFrame({ ...settled(1), rows: steps.length }, 0, boxWidth());
  live = null;
  listenPanel(false);
  erase();
  cursor(true);
  for (const l of last) out(l);
  const room = boxWidth() - 4 - SCENE.width - 2;
  for (const s of steps) if (s.status === "fail" || s.details.length || textWidth(`• ${s.label}  ${s.text}`) > room) printStep(s);
  for (const n of notes) out(n);
}

function printStep({ label, status, text, details = [] }) {
  out(`${MARK[status]} ${label}${text ? ` ${dim(text)}` : ""}`);
  for (const d of details) out(dim(`    ${d}`));
}

// fn(ui) returns { status: "ok" | "skip" | "fail", text?, details? } or throws. ui.progress(text) shows how it is going.
export async function step(label, fn) {
  const entry = { label: tr(label), status: "run", text: "", details: [] };
  const progress = (text) => (entry.text = tr(text));
  let timer;
  if (live) live.steps.push(entry);
  else if (fancy) timer = spin(() => [[null, ` ${entry.label}`], ["dim", entry.text ? `  ${entry.text}` : ""]]);
  let result;
  try {
    result = await fn({ progress });
  } catch (error) {
    result = { status: "fail", details: String(error.stderr || error.message || error).trim().split("\n") };
  }
  clearInterval(timer);
  Object.assign(entry, { status: result.status, text: tr(result.text ?? ""), details: (result.details ?? []).map(tr) });
  if (!live) {
    if (timer) stdout.write("\r\x1b[2K");
    printStep(entry);
  }
  return result;
}

// --- questions ---

export const isYes = (answer) => /^(y|yes|s|si|sí)$/i.test(answer.trim());
export async function ask(question) {
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    return await rl.question(tr(question));
  } finally {
    rl.close();
  }
}

// What a key does to the selected index: { index }, { pick: index } or { leave: true }; {} when it does nothing.
export function onKey(index, count, str, key = {}) {
  if ((key.ctrl && key.name === "c") || key.name === "escape" || str === "q") return { leave: true };
  if (key.name === "up" || str === "k") return { index: (index + count - 1) % count };
  if (key.name === "down" || str === "j" || key.name === "tab") return { index: (index + 1) % count };
  if (key.name === "return" || key.name === "enter") return { pick: index };
  if (/^[1-9]$/.test(str ?? "") && Number(str) <= count) return { pick: Number(str) - 1 };
  return {};
}

export function menuFrame({ title, status, items, index, level }, t, width, picture = pictured()) {
  const right = [
    ...status,
    [],
    ...items.map((item, i) => (i === index ? [["accent", `❯ ${i + 1} ${item.label}`]] : [["dim", `  ${i + 1} `], [null, item.label]])),
    [],
    [["dim", items[index].hint ?? ""]],
  ];
  return box({ title, right, picture: picture ? toLines(scene({ t, level }), depth) : null, width });
}

// items: [{ value, label, hint }]. Returns the chosen value, or null when the human leaves.
// Moving the selection redraws at once and never animates: only the juice behind it moves.
// picture: false keeps the box small, so what was printed above it stays in sight.
export async function menu({ title, status, items, level, picture = pictured() }) {
  const view = { level, title: tr(title), status: status.map((line) => line.map(([style, text]) => [style, tr(text)])), items: items.map((i) => ({ ...i, label: tr(i.label), hint: tr(i.hint) })) };
  // Without colors, or with fewer rows than the frame needs to be redrawn in place: a plain list and a number.
  if (!fancy || stdout.rows <= menuFrame({ ...view, index: 0 }, 0, boxWidth(), picture).length) {
    for (const line of view.status) out(line.map(([, text]) => text).join(""));
    view.items.forEach((item, i) => out(`  ${i + 1} ${item.label}`));
    return view.items[Number((await ask("Number: ")).trim()) - 1]?.value ?? null;
  }
  let index = 0;
  const at = Date.now();
  const show = () => draw(menuFrame({ ...view, index }, calm ? 0 : Date.now() - at, boxWidth(), picture));
  emitKeypressEvents(stdin);
  stdin.setRawMode(true);
  stdin.resume();
  cursor(false);
  show();
  const timer = calm || !picture ? null : setInterval(show, FRAME_MS * 1.5);
  try {
    return await new Promise((resolve) => {
      const listen = (str, key) => {
        const did = onKey(index, view.items.length, str, key);
        if (did.index !== undefined) index = did.index;
        if (did.index !== undefined) show();
        if (did.pick === undefined && !did.leave) return;
        stdin.off("keypress", listen);
        resolve(did.leave ? null : view.items[did.pick].value);
      };
      stdin.on("keypress", listen);
    });
  } finally {
    clearInterval(timer);
    stdin.setRawMode(false);
    stdin.pause();
    erase();
    cursor(true);
  }
}
