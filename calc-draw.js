// Calc drawings: one small SVG per calculator, built from the typed sizes and the answer. Pure strings, no DOM.
// The shape is drawn to scale where it can be. Repeated parts (boards, bricks, palings) are thinned out
// when there are too many to see, so the count on the drawing's caption is the one to trust.
import { UNITS } from "./calc.js";

const VIEW = { w: 320, h: 196 };
const AREA = { x: 48, y: 22, w: 244, h: 112 }; // dimension lines sit to the left and underneath
const MIN_PX = 10; // a very long, thin shape still gets drawn this thick

const num = (x, dp = 1) => Number(Number(x).toFixed(dp)).toLocaleString("en-AU");
const mm = (x) => `${num(x)} mm`;
const m = (x) => `${num(x, 2)} m`;
const p = (x) => Number(x.toFixed(1)); // short coordinates

const rect = (x, y, w, h, cls = "m") => `<rect class="${cls}" x="${p(x)}" y="${p(y)}" width="${p(Math.max(w, 0.5))}" height="${p(Math.max(h, 0.5))}"/>`;
const line = (x1, y1, x2, y2, cls = "l") => `<line class="${cls}" x1="${p(x1)}" y1="${p(y1)}" x2="${p(x2)}" y2="${p(y2)}"/>`;
const poly = (pts, cls = "m") => `<polygon class="${cls}" points="${pts.map(([x, y]) => `${p(x)},${p(y)}`).join(" ")}"/>`;
const text = (x, y, s, anchor = "middle", cls = "") => `<text ${cls ? `class="${cls}" ` : ""}x="${p(x)}" y="${p(y)}" text-anchor="${anchor}">${s}</text>`;
const note = (s) => text(VIEW.w / 2, VIEW.h - 8, s, "middle", "n");

/** Dimension line under (or over) a shape, with end ticks and its size. */
function dimH(x1, x2, y, label, over = false) {
  return `${line(x1, y, x2, y, "d")}${line(x1, y - 4, x1, y + 4, "d")}${line(x2, y - 4, x2, y + 4, "d")}${text((x1 + x2) / 2, over ? y - 6 : y + 14, label, "middle", "dt")}`;
}
/** Dimension line beside a shape. side -1 = label on the left, 1 = on the right. */
function dimV(x, y1, y2, label, side = -1) {
  const tx = x + side * (side < 0 ? 6 : 14);
  return `${line(x, y1, x, y2, "d")}${line(x - 4, y1, x + 4, y1, "d")}${line(x - 4, y2, x + 4, y2, "d")}
    <text class="dt" text-anchor="middle" transform="translate(${p(tx)} ${p((y1 + y2) / 2)}) rotate(-90)">${label}</text>`;
}

/** Scales a real w × h to fit the drawing area, centred. */
function fit(rw, rh, area = AREA) {
  const s = Math.min(area.w / rw, area.h / rh);
  const [w, h] = [Math.max(rw * s, MIN_PX), Math.max(rh * s, MIN_PX)];
  return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h, s };
}

/** Even positions for `count` things across `span` px, thinned so they stay at least `minGap` px apart. */
function spread(count, span, minGap = 4) {
  const shown = Math.max(2, Math.min(count, Math.floor(span / minGap) + 1));
  return Array.from({ length: shown }, (_, i) => (span * i) / (shown - 1));
}

const dims = (b, wLabel, hLabel) => dimH(b.x, b.x + b.w, b.y + b.h + 9, wLabel) + dimV(b.x - 9, b.y, b.y + b.h, hLabel);

// ---------------------------------------------------------------- one drawing per calc
/** Plan view of a flat area with its depth called out (slab, soil). */
function flatArea(lengthM, widthM, caption) {
  const b = fit(lengthM, widthM);
  return rect(b.x, b.y, b.w, b.h) + dims(b, m(lengthM), m(widthM)) + note(caption);
}

function footing(v, r) {
  const b = fit(v.widthMm, v.depthMm, { x: 48, y: 22, w: 80, h: 104 });
  const [x1, x2, y] = [168, 300, 70];
  return rect(b.x, b.y, b.w, b.h) + dims(b, mm(v.widthMm), mm(v.depthMm)) + text(b.x + b.w / 2, 16, "End view", "middle", "n")
    + rect(x1, y, x2 - x1, 14) + dimH(x1, x2, y + 24, `${m(v.lengthM)} long`) + text((x1 + x2) / 2, 16, "Trench", "middle", "n")
    + note(`${num(r.m3, 3)} m³ of concrete`);
}

function piers(v) {
  const shown = Math.min(v.count, 5);
  const b = fit((2 * shown - 1) * v.diameterMm, v.depthMm, { ...AREA, y: 30, h: 100 });
  const d = b.w / (2 * shown - 1);
  const holes = Array.from({ length: shown }, (_, i) => rect(b.x + i * 2 * d, b.y, d, b.h)).join("");
  return line(AREA.x - 14, b.y, AREA.x + AREA.w + 14, b.y, "g") + holes + dimV(b.x - 9, b.y, b.y + b.h, mm(v.depthMm))
    + dimH(b.x, b.x + d, b.y - 9, mm(v.diameterMm), true) + note(`${num(v.count)} holes${v.count > shown ? ` (${shown} shown)` : ""}`);
}

/** Side view of a flight going up to the right. tops = how far each step runs before the next riser. */
function flight(riserMm, tops, solid) {
  const [run, rise] = [tops.reduce((a, c) => a + c, 0), riserMm * tops.length];
  const b = fit(run, rise);
  const pts = [[b.x, b.y + b.h]];
  let x = b.x;
  tops.forEach((top, i) => {
    const y = b.y + b.h - (i + 1) * riserMm * b.s;
    pts.push([x, y]);
    x += top * b.s;
    pts.push([x, y]);
  });
  const shape = solid ? poly([...pts, [x, b.y + b.h]]) : `<polyline class="l" points="${pts.map(([px, py]) => `${p(px)},${p(py)}`).join(" ")}"/>`;
  return { b, shape, run, rise };
}

function concreteSteps(v) {
  const top = v.landingMm > 0 ? v.landingMm : v.goingMm;
  const f = flight(v.riserMm, [...Array(v.steps - 1).fill(v.goingMm), top], true);
  return f.shape + dims(f.b, mm(f.run), mm(f.rise)) + note(`${num(v.steps)} steps · ${mm(v.riserMm)} rise · ${mm(v.goingMm)} going`);
}

function stairs(v, r) {
  // the top floor is the last tread, so the last riser lands on a short stub of floor
  const f = flight(r.riserMm, [...Array(r.treads).fill(r.goingMm), r.goingMm * 0.6], false);
  const b = f.b;
  const endX = b.x + r.totalGoingMm * b.s;
  return line(b.x - 10, b.y + b.h, b.x + b.w, b.y + b.h, "g") + line(b.x, b.y + b.h, endX, b.y, "dash") + f.shape
    + dimH(b.x, endX, b.y + b.h + 9, mm(r.totalGoingMm)) + dimV(b.x - 9, b.y, b.y + b.h, mm(v.totalRiseMm))
    + note(`${r.risers} risers of ${mm(r.riserMm)} · going ${mm(r.goingMm)}`);
}

function decking(v, r) {
  const b = fit(v.lengthM, v.widthM);
  const boards = spread(r.boardRows + 1, b.h).slice(1, -1).map((y) => line(b.x, b.y + y, b.x + b.w, b.y + y, "t")).join("");
  const joists = spread(r.joists, b.w, 7).map((x) => line(b.x + x, b.y, b.x + x, b.y + b.h, "dash")).join("");
  return rect(b.x, b.y, b.w, b.h) + boards + joists + dims(b, m(v.lengthM), m(v.widthM))
    + note(`${num(r.boardRows)} board rows · ${num(r.joists)} joists (dashed)`);
}

function roofPitch(v, r) {
  const eave = v.eaveOverhangMm || 0;
  const b = fit(v.runMm + eave, (r.riseMm * (v.runMm + eave)) / v.runMm);
  const plate = [b.x + eave * b.s, b.y + b.h - (eave * b.s * r.riseMm) / v.runMm]; // where the rafter sits on the wall
  const ridge = [b.x + b.w, b.y];
  return poly([plate, [ridge[0], plate[1]], ridge]) + line(b.x, b.y + b.h, ridge[0], ridge[1], "k")
    + dimH(plate[0], ridge[0], b.y + b.h + 9, `run ${mm(v.runMm)}`) + dimV(ridge[0] + 9, ridge[1], plate[1], `rise ${mm(r.riseMm)}`, 1)
    + text(plate[0] + (ridge[0] - plate[0]) * 0.66, plate[1] - 6, `${num(r.pitchDeg)}°`, "middle", "dt") + note(`Rafter ${mm(r.rafterWithEaveMm)}${eave ? " with eave" : ""}`);
}

function balusters(v, r) {
  const post = 90;
  const b = fit(v.lengthMm + 2 * post, 1000, { ...AREA, h: 96 });
  const [pw, inner] = [post * b.s, v.lengthMm * b.s];
  const x0 = b.x + pw;
  const bars = r.count ? spread(r.count + 2, inner, 5).slice(1, -1).map((x) => rect(x0 + x - Math.max(v.balusterWidthMm * b.s, 1.5) / 2, b.y + 8, Math.max(v.balusterWidthMm * b.s, 1.5), b.h - 16)).join("") : "";
  return bars + rect(x0, b.y + 4, inner, 5) + rect(x0, b.y + b.h - 10, inner, 5) + rect(b.x, b.y, pw, b.h, "k2") + rect(x0 + inner, b.y, pw, b.h, "k2")
    + dimH(x0, x0 + inner, b.y + b.h + 9, mm(v.lengthMm)) + note(`${num(r.count)} balusters · ${mm(r.gapMm)} gaps`);
}

function paint(v, r) {
  if (!v.perimeterM || !v.heightM) return "";
  const b = fit(v.perimeterM, v.heightM, { ...AREA, h: 96 });
  const base = b.y + b.h;
  const opening = (count, wMm, hMm, lift, from) => Array.from({ length: Math.min(count || 0, 3) }, (_, i) =>
    rect(b.x + b.w * (from + i * 0.16), base - (hMm / 1000 + lift) * b.s, Math.max((wMm / 1000) * b.s, 3), Math.max((hMm / 1000) * b.s, 3), "hole")).join("");
  return rect(b.x, b.y, b.w, b.h) + opening(v.doors, v.doorWMm || 820, v.doorHMm || 2040, 0, 0.08) + opening(v.windows, v.windowWMm || 1200, v.windowHMm || 1200, 0.9, 0.56)
    + dims(b, `${m(v.perimeterM)} around`, m(v.heightM)) + note(`Walls laid out flat · ${num(r.areaM2)} m² to paint`);
}

/** A wall or floor filled with a running pattern of units (bricks, blocks, tiles). */
function grid(b, unitW, unitH, stagger) {
  const rows = Math.max(1, Math.min(Math.round(b.h / unitH), Math.floor(b.h / 5)));
  const rh = b.h / rows;
  const uw = Math.max(unitW * (rh / unitH), 7);
  let out = "";
  for (let i = 0; i < rows; i++) {
    if (i) out += line(b.x, b.y + i * rh, b.x + b.w, b.y + i * rh, "t");
    for (let x = stagger && i % 2 ? uw / 2 : uw; x < b.w - 1; x += uw) out += line(b.x + x, b.y + i * rh, b.x + x, b.y + (i + 1) * rh, "t");
  }
  return out;
}

function bricks(v, r) {
  const unit = UNITS[v.unit || "brick"];
  const b = fit(v.lengthM, v.heightM);
  return rect(b.x, b.y, b.w, b.h) + grid(b, (unit.length + 10) / 1000 * b.s, (unit.height + 10) / 1000 * b.s, true)
    + dims(b, m(v.lengthM), m(v.heightM)) + note(`${num(r.unitsWithWaste)} ${v.unit === "block" ? "blocks" : "bricks"} with waste`);
}

function tiles(v, r) {
  const b = fit(v.lengthM, v.widthM);
  return rect(b.x, b.y, b.w, b.h) + grid(b, (v.tileLMm / 1000) * b.s, (v.tileWMm / 1000) * b.s, false)
    + dims(b, m(v.lengthM), m(v.widthM)) + note(`${mm(v.tileLMm)} × ${mm(v.tileWMm)} tiles · ${num(r.tilesWithWaste)} with waste`);
}

function wallFraming(v, r) {
  const b = fit(v.lengthM * 1000, v.heightMm);
  const plate = Math.max(45 * b.s, 2.5);
  const top = plate * v.topPlates;
  const studs = spread(r.studs, b.w - 3, 5).map((x) => rect(b.x + x, b.y + top, 3, b.h - top - plate)).join("");
  const noggins = Array.from({ length: v.nogginRows }, (_, i) => {
    const y = b.y + top + ((b.h - top - plate) * (i + 1)) / (v.nogginRows + 1);
    return line(b.x, y, b.x + b.w, y, "k");
  }).join("");
  return noggins + studs + rect(b.x, b.y, b.w, top) + rect(b.x, b.y + b.h - plate, b.w, plate)
    + dims(b, m(v.lengthM), mm(v.heightMm)) + note(`${num(r.studs)} studs at ${mm(v.spacingMm)} centres`);
}

function spacing(v, r) {
  const b = fit(v.lengthMm, v.lengthMm * 0.3, { ...AREA, y: 40, h: 80 });
  const w = Math.max(v.memberMm * b.s, 2);
  const xs = spread(r.count, b.w - w, 5);
  return xs.map((x) => rect(b.x + x, b.y, w, b.h)).join("") + line(b.x, b.y, b.x + b.w, b.y, "t") + line(b.x, b.y + b.h, b.x + b.w, b.y + b.h, "t")
    + dimH(b.x + xs[0] + w / 2, b.x + xs[1] + w / 2, b.y - 9, xs.length === r.count ? mm(r.centresMm) : "", true)
    + dimH(b.x, b.x + b.w, b.y + b.h + 9, mm(v.lengthMm)) + note(`${num(r.count)} pieces at ${mm(r.centresMm)} centres`);
}

function checkSquare(v, r) {
  const b = fit(v.lengthMm, v.widthMm);
  return rect(b.x, b.y, b.w, b.h) + line(b.x, b.y + b.h, b.x + b.w, b.y, "dash") + line(b.x, b.y, b.x + b.w, b.y + b.h, "dash")
    + dims(b, mm(v.lengthMm), mm(v.widthMm)) + note(`Both diagonals ${mm(r.diagonalMm)}`);
}

function fencing(v, r) {
  const b = fit(v.lengthM * 1000, v.heightMm, { ...AREA, h: 96 });
  const palings = spread(r.palings + 1, b.w, 4).slice(1, -1).map((x) => line(b.x + x, b.y, b.x + x, b.y + b.h, "t")).join("");
  const rails = Array.from({ length: v.rails }, (_, i) => line(b.x, b.y + (b.h * (i + 0.5)) / v.rails, b.x + b.w, b.y + (b.h * (i + 0.5)) / v.rails, "k")).join("");
  const posts = spread(r.posts, b.w, 8).map((x) => line(b.x + x, b.y - 3, b.x + x, b.y + b.h + 5, "k3")).join("");
  return rect(b.x, b.y, b.w, b.h) + palings + rails + posts + line(AREA.x - 14, b.y + b.h, AREA.x + AREA.w + 14, b.y + b.h, "g")
    + dims(b, m(v.lengthM), mm(v.heightMm)) + note(`${num(r.posts)} posts · bays of ${mm(r.bayMm)}`);
}

function retainingWall(v, r) {
  const b = fit(v.lengthM * 1000, v.heightMm * 2, { ...AREA, h: 104 });
  const wallH = b.h / 2;
  const shown = Math.max(1, Math.min(r.rows, Math.floor(wallH / 4)));
  const rows = Array.from({ length: shown - 1 }, (_, i) => line(b.x, b.y + (wallH * (i + 1)) / shown, b.x + b.w, b.y + (wallH * (i + 1)) / shown, "t")).join("");
  const posts = spread(r.posts, b.w, 8).map((x) => line(b.x + x, b.y - 2, b.x + x, b.y + wallH, "k3") + line(b.x + x, b.y + wallH, b.x + x, b.y + b.h, "dash")).join("");
  return rect(b.x, b.y, b.w, wallH) + rows + posts + line(AREA.x - 14, b.y + wallH, AREA.x + AREA.w + 14, b.y + wallH, "g")
    + dimH(b.x, b.x + b.w, b.y + b.h + 9, m(v.lengthM)) + dimV(b.x - 9, b.y, b.y + wallH, mm(v.heightMm))
    + note(`${num(r.sleepers)} sleepers · posts ${mm(r.embedMm)} in the ground`);
}

function fall(v, r) {
  // the fall is far too small to see at scale, so the slope is drawn exaggerated
  const [x1, x2, y, drop] = [AREA.x, AREA.x + AREA.w, 50, 44];
  return line(x1, y, x2, y, "dash") + poly([[x1, y], [x2, y + drop], [x2, y]]) + line(x1, y, x2, y + drop, "k")
    + dimH(x1, x2, y + drop + 16, `run ${m(v.runM)}`) + dimV(x2 + 9, y, y + drop, mm(r.fallMm), 1)
    + note(`1 in ${num(r.oneIn)} · ${num(r.percent, 2)}% · slope not to scale`);
}

const DRAW = {
  concreteSlab: (v) => flatArea(v.lengthM, v.widthM, `${mm(v.thicknessMm)} thick`),
  bulkFill: (v) => flatArea(v.lengthM, v.widthM, `${mm(v.depthMm)} deep`),
  concreteFooting: footing, concretePiers: piers, concreteSteps, stairs, decking, roofPitch, balusters, paint, bricks,
  wallFraming, spacing, checkSquare, tiles, fencing, retainingWall, fall,
};

/** SVG drawing for a calc, or "" when there is nothing sensible to draw. v = inputs with defaults filled, r = the raw answer. */
export function drawCalc(id, v, r) {
  const draw = DRAW[id];
  if (!draw || !r?.ok) return "";
  let inner;
  try { inner = draw(v, r); } catch (err) { console.warn("Calc drawing failed", id, err); return ""; }
  if (!inner || /NaN|undefined|Infinity/.test(inner)) return "";
  return `<svg class="dg" viewBox="0 0 ${VIEW.w} ${VIEW.h}" role="img" aria-label="Drawing of your sizes">${inner}</svg>`;
}
