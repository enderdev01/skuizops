import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { stripVTControlCharacters as plain } from "node:util";
import { juiceAt, JUICE, LOGO_MS, logo, SCENE, scene, sgr, toLines } from "./scene.mjs";
import { box, fit, menuFrame, onKey, panelFrame, textWidth } from "./ui.mjs";

const count = (px, color) => px.flat().filter((c) => c && c.join() === color.join()).length;

describe("scene", () => {
  it("draws every line exactly as wide as the canvas, in 24-bit and 256 colors", () => {
    for (const depth of [24, 8]) {
      const lines = toLines(scene({ t: 1234, level: 0.6, working: true }), depth);
      assert.equal(lines.length, SCENE.height / 2);
      for (const l of lines) assert.equal(plain(l).length, SCENE.width);
    }
  });
  it("fills with the level, from an empty glass", () => {
    const juice = (level) => Object.values(JUICE).reduce((n, c) => n + count(scene({ level, finish: 0.01 }).slice(SCENE.height / 2), c), 0);
    assert.equal(juice(0), 0);
    assert.ok(juice(0.3) > 0 && juice(0.3) < juice(0.7) && juice(0.7) < juice(1));
  });
  it("puts one rotten layer in the glass per failed step, and none otherwise", () => {
    const rotten = [84, 70, 52];
    assert.equal(count(scene({ level: 1 }), rotten), 0);
    assert.ok(count(scene({ level: 1, rotten: [0.5] }), rotten) > 5);
  });
  it("goes through the five fruits from the bottom up", () => {
    assert.deepEqual([0.05, 0.25, 0.45, 0.65, 0.95].map(juiceAt), Object.values(JUICE));
  });
  it("maps a color to the 256-color cube", () => assert.equal(sgr(38, [255, 0, 0], 8), "38;5;196"));
  it("the wordmark starts empty and ends full", () => {
    const empty = [104, 104, 114];
    assert.ok(count(logo(0), empty) > 40);
    assert.equal(count(logo(LOGO_MS), empty), 0);
    assert.equal(count(logo(), empty), 0);
  });
});

describe("text", () => {
  it("counts cells, not characters", () => {
    assert.equal(textWidth("año"), 3);
    assert.equal(textWidth("🍋x"), 3);
    assert.equal(textWidth("日本"), 4);
  });
  it("fit fills or cuts to the exact width and never breaks the line", () => {
    for (const text of ["", "short", "a much longer text than the room there is", "🍋🍋🍋🍋🍋🍋🍋🍋", "日本語日本語日本語", "two\nlines\tand \x1b[31mcodes", "a\x9b31mb\x85c\u2028d"]) {
      const shown = plain(fit([[null, text]], 12));
      assert.equal(textWidth(shown), 12, JSON.stringify(shown));
      assert.ok(!/[\x00-\x1f\x7f-\x9f\u2028]/.test(shown));
    }
    assert.equal(plain(fit([[null, "abc"], ["dim", "defgh"]], 5)), "abcd…");
  });
});

describe("frames", () => {
  const same = (lines, width) => lines.forEach((l) => assert.equal(textWidth(plain(l)), width, plain(l)));
  const steps = Array.from({ length: 20 }, (_, i) => ({ label: `Step ${i}`, status: i === 19 ? "run" : "ok", text: i % 2 ? "a detail that is far too long for the room that is left beside the glass of juice" : "" }));
  it("the panel keeps its height and width however many steps it has", () => {
    for (const n of [1, 5, 20]) {
      const lines = panelFrame({ title: "Updating", total: 20, steps: steps.slice(0, n), level: 0.5 }, 500, 79);
      assert.equal(lines.length, SCENE.height / 2 + 2);
      same(lines, 79);
    }
  });
  it("the panel shows the running step when the list is longer than the box", () => {
    assert.match(plain(panelFrame({ title: "Updating", total: 20, steps, level: 0.5 }, 0, 79).join("\n")), /Step 19/);
  });
  it("the menu marks the selected entry and shows its hint", () => {
    const items = [{ label: "One", hint: "first" }, { label: "Two", hint: "second" }];
    for (const picture of [true, false]) {
      const lines = menuFrame({ title: "skuizops", status: [[["dim", "Project"]]], items, index: 1, level: 1 }, 0, 79, picture);
      same(lines, 79);
      const text = plain(lines.join("\n"));
      assert.ok(text.includes("❯ 2 Two") && text.includes("second") && !text.includes("first"));
    }
  });
  it("wide characters and a long title never move the border, at any width", () => {
    for (let width = 72; width <= 200; width += 7) {
      for (const text of ["🍋".repeat(80), `x${"日本語".repeat(50)}`]) {
        same(menuFrame({ title: text, status: [[["dim", text]]], items: [{ label: text, hint: text }], index: 0, level: 1 }, 0, width, true), width);
        same(panelFrame({ title: text, total: 1, steps: [{ label: text, status: "run", text }], level: 0.5 }, 0, width), width);
      }
    }
  });
  it("a box without a picture is as tall as its lines", () => assert.equal(box({ title: "t", right: [[], []], width: 40 }).length, 4));
});

describe("onKey", () => {
  it("moves and wraps, picks with Enter or a number, leaves with q, Esc or Ctrl-C", () => {
    assert.deepEqual(onKey(0, 3, undefined, { name: "up" }), { index: 2 });
    assert.deepEqual(onKey(2, 3, undefined, { name: "down" }), { index: 0 });
    assert.deepEqual(onKey(1, 3, "\r", { name: "return" }), { pick: 1 });
    assert.deepEqual(onKey(0, 3, "3", { name: "3" }), { pick: 2 });
    assert.deepEqual(onKey(0, 3, "4", { name: "4" }), {});
    assert.deepEqual(onKey(0, 3, "x", { name: "x" }), {});
    for (const [str, key] of [["q", { name: "q" }], ["\x1b", { name: "escape" }], ["\x03", { name: "c", ctrl: true }]]) assert.deepEqual(onKey(0, 3, str, key), { leave: true });
  });
});
