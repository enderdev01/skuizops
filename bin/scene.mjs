// The installer's picture: a fruit squeezed into a glass that fills as the steps finish, and the wordmark.
// Pure functions of their input (time included), two pixels per terminal cell (▀ ▄). ui.mjs draws them.

export const JUICE = { fig: [126, 84, 168], cherry: [222, 44, 78], mango: [255, 146, 43], lemon: [255, 214, 51], kiwi: [138, 196, 62] };
const BANDS = Object.values(JUICE);
const ROTTEN = [84, 70, 52];
const GLASS = [150, 166, 184];
const LEAF = [84, 160, 72];
const EMPTY = [104, 104, 114];

const clamp = (v) => Math.min(1, Math.max(0, v));
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
const lighten = (c, k) => mix(c, [255, 255, 255], k);
export const easeOut = (k) => 1 - (1 - clamp(k)) ** 4;

// Juice color at height f (0 bottom, 1 rim): one band per fruit, blended where two meet.
export function juiceAt(f) {
  const at = clamp(f) * BANDS.length;
  const i = Math.min(BANDS.length - 1, Math.floor(at));
  const near = at - i;
  return near > 0.7 && i < BANDS.length - 1 ? mix(BANDS[i], BANDS[i + 1], (near - 0.7) / 0.6) : BANDS[i];
}

const canvas = (w, h) => Array.from({ length: h }, () => Array(w).fill(null));
const put = (px, x, y, color) => {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  if (cy >= 0 && cy < px.length && cx >= 0 && cx < px[0].length) px[cy][cx] = color;
};
function ellipse(px, cx, cy, rx, ry, color) {
  for (let y = 0; y < px.length; y++) for (let x = 0; x < px[0].length; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) px[y][x] = color(x, y);
}

const cube = (v) => (v < 48 ? 0 : v < 115 ? 1 : Math.min(5, Math.round((v - 55) / 40)));
// SGR parameters of an RGB color for a 24-bit or a 256-color terminal. base: 38 foreground, 48 background.
export const sgr = (base, [r, g, b], depth) => (depth >= 24 ? `${base};2;${r};${g};${b}` : `${base};5;${16 + 36 * cube(r) + 6 * cube(g) + cube(b)}`);

// Pixels -> text lines, one per two pixel rows, each exactly as many cells wide as the canvas.
export function toLines(px, depth) {
  const lines = [];
  for (let y = 0; y < px.length; y += 2) {
    let line = "";
    for (let x = 0; x < px[0].length; x++) {
      const [top, low] = [px[y][x], px[y + 1]?.[x] ?? null];
      if (!top && !low) line += " ";
      else if (top && low) line += `\x1b[${sgr(38, top, depth)};${sgr(48, low, depth)}m▀\x1b[0m`;
      else line += `\x1b[${sgr(38, top ?? low, depth)}m${top ? "▀" : "▄"}\x1b[0m`;
    }
    lines.push(line);
  }
  return lines;
}

export const SCENE = { width: 22, height: 26 };
const [CX, RIM, FLOOR] = [10.5, 10, 24];
const DEPTH = FLOOR - RIM - 1; // pixel rows the juice can fill
const PRESS = 900; // ms per squeeze

// t: ms. level: 0..1 of the glass. working: a step is running. finish: 0..1 of the straw and slice dropping in.
// rotten: levels (0..1) where a step failed.
export function scene({ t = 0, level = 0, working = false, finish = 0, rotten = [] }) {
  const px = canvas(SCENE.width, SCENE.height);
  const inset = (y) => (y > 18 ? 1 : 0);
  const beat = (t / PRESS) % 1;
  const press = working ? 0.5 - 0.5 * Math.cos(2 * Math.PI * beat) : 0;
  const fruit = juiceAt(level);
  const top = FLOOR + 1 - clamp(level) * DEPTH;
  const splash = working && beat < 0.2 ? 1 - beat / 0.2 : 0;
  const surface = (x) => top + (level > 0 ? (working ? 0.6 : 0.25) * Math.sin(x * 0.9 + t / 190) - (Math.abs(x - CX) < 2 ? splash : 0) : 0);

  if (finish > 0) {
    const drop = (1 - easeOut(finish)) * -14;
    for (let y = 1; y < FLOOR; y++) for (const dx of [0, 1]) put(px, 15 - y * 0.16 + dx, y + drop, y % 4 < 2 ? [240, 240, 245] : JUICE.cherry);
  } else {
    const [rx, ry, cy] = [4.8 * (1 + 0.15 * press), 3.5 * (1 - 0.28 * press), 4.2 + press];
    ellipse(px, CX, cy, rx, ry, (x, y) => (x < CX - 1 && y < cy - 0.6 ? lighten(fruit, 0.45) : fruit));
    for (const [dx, dy] of [[0, 0], [1, -0.6], [2, -0.6]]) put(px, CX + dx, cy - ry - 0.4 + dy, LEAF);
    // Leaves the fruit when it is pressed flat, then falls with gravity.
    if (working && beat > 0.5) for (const dy of [0, 1]) put(px, CX, 8 + (top - 9) * ((beat - 0.5) * 2) ** 2 + dy, fruit);
  }

  for (let y = RIM + 1; y <= FLOOR; y++) {
    for (let x = 5 + inset(y); x <= 16 - inset(y); x++) {
      if (level <= 0 || y + 0.5 < surface(x)) continue;
      const f = (FLOOR - y) / DEPTH;
      const bad = rotten.some((r) => Math.abs(r - f) < 0.6 / DEPTH);
      const color = bad ? ROTTEN : juiceAt(f);
      px[y][x] = x === 6 + inset(y) ? lighten(color, 0.3) : color;
    }
  }
  if (level > 0.15) {
    for (let i = 0; i < 4; i++) {
      const y = Math.round(FLOOR - ((t / 1600 + i * 0.29) % 1) * (FLOOR - top));
      const x = 7 + ((i * 5) % 8);
      if (y > top + 1 && y < FLOOR) px[y][x] = lighten(juiceAt((FLOOR - y) / DEPTH), 0.5);
    }
  }
  for (let y = RIM; y <= FLOOR; y++) for (const x of [4 + inset(y), 17 - inset(y)]) px[y][x] = GLASS;
  for (let x = 6; x <= 15; x++) px[FLOOR + 1][x] = GLASS;
  if (finish > 0.4) ellipse(px, 4, RIM, 3.4, 3.4, (x, y) => (Math.hypot(x - 4, y - RIM) > 2.5 ? JUICE.lemon : (x - 4) * (y - RIM) === 0 ? [255, 246, 200] : [255, 230, 120]));
  return px;
}

const FONT = {
  s: [".####", "#....", ".###.", "....#", "####.", "....."],
  k: ["#..#.", "#.#..", "##...", "#.#..", "#..#.", "....."],
  u: ["#...#", "#...#", "#...#", "#...#", ".###.", "....."],
  i: ["#", "#", "#", "#", "#", "."],
  z: ["#####", "...#.", "..#..", ".#...", "#####", "....."],
  o: [".###.", "#...#", "#...#", "#...#", ".###.", "....."],
  p: ["####.", "#...#", "####.", "#....", "#....", "....."],
};
export const WORD = "skuizops";
const POUR = 520; // ms a letter takes to fill
const STAGGER = 40;
export const LOGO_MS = POUR + STAGGER * WORD.length;

// The wordmark filling with juice from the bottom, one letter after the other. t >= LOGO_MS is the finished one.
export function logo(t = Infinity) {
  const width = [...WORD].reduce((n, c) => n + FONT[c][0].length + 1, -1);
  const px = canvas(width, 6);
  let left = 0;
  [...WORD].forEach((c, i) => {
    const filled = easeOut((t - i * STAGGER) / POUR) * 5;
    FONT[c].forEach((row, y) => [...row].forEach((bit, x) => bit === "#" && (px[y][left + x] = 5 - y <= filled + 0.001 ? juiceAt((left + x) / width) : EMPTY)));
    left += FONT[c][0].length + 1;
  });
  return px;
}
