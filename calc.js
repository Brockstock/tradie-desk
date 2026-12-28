// Calcs: pure construction maths. No DOM, no storage. Metric only.
// Every calculator takes a plain inputs object and returns either
// { ok: true, ...results, warnings: [] } or { ok: false, error: "plain English" } — never throws.

const CERTIFIER = "Check with your certifier before you build.";

// Cement Australia quotes ~110 x 20 kg Concrete Mix bags per m³ (cementaustralia.com.au
// "Concrete Mix" sell sheet); other brands say 100–108. 110 is the safe (more bags) end.
export const PREMIX_BAG_M3 = 1 / 110;
export const READYMIX_STEP_M3 = 0.2; // ready-mix is ordered in 0.2 m³ steps
export const CONCRETE_WASTE_PCT = 10;

// NCC 2022 Housing Provisions Table 11.2.2a (non-spiral stairs), ncc.abcb.gov.au part 11.2:
// riser 115–190, going 240–355, 2R+G 550–700. 11.2.2(1)(a): 2 to 18 risers per flight.
export const STAIR = { riserMin: 115, riserMax: 190, goingMin: 240, goingMax: 355, slopeMin: 550, slopeMax: 700, maxRisers: 18, minRisers: 2 };
const STAIR_SLOPE_TARGET = 625; // middle of 550–700, a comfortable stair when we pick the going ourselves

// NCC 2022 Housing Provisions Part 11.3 (barriers): openings must not let a 125 mm sphere through.
export const BALUSTER_MAX_GAP = 125;

// Paint makers quote ~12–16 m²/L per coat (e.g. Dulux/Taubmans acrylics ~16). 14 allows for rough walls.
export const PAINT_SPREAD = 14;
export const DOOR = { w: 820, h: 2040 }; // standard AU internal door leaf
export const WINDOW = { w: 1200, h: 1200 };

// Unit sizes in mm. Bricks are fully bedded; blocks are face-shell bedded (two ~32 mm shells).
export const UNITS = {
  brick: { name: "Standard brick 230×110×76", length: 230, height: 76, width: 110, bedWidth: 110 },
  block: { name: "Block 390×190 (200 series)", length: 390, height: 190, width: 190, bedWidth: 64 },
};
export const JOINT = 10;
// Extra mortar over the joint volume for frogs, droppings and mixing loss — rule of thumb, not a standard.
export const MORTAR_WASTE_PCT = 25;

// ---------------------------------------------------------------- helpers
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const round = (n, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp;
const fail = (error) => ({ ok: false, error });
const deg = (rad) => (rad * 180) / Math.PI;
const rad = (d) => (d * Math.PI) / 180;

/** Fill defaults, then check required/optional numbers. Returns { v } or { error }. */
function read(inputs, spec) {
  const v = { ...inputs };
  for (const [key, label, opts = {}] of spec) {
    if (v[key] === undefined || v[key] === null || v[key] === "") v[key] = opts.default;
    if (v[key] === undefined) {
      if (opts.optional) continue;
      return { error: `Please enter the ${label}.` };
    }
    const n = Number(v[key]);
    if (!isNum(n)) return { error: `The ${label} needs to be a number.` };
    if (n < 0 || (n === 0 && !opts.zeroOk)) return { error: `The ${label} needs to be more than 0.` };
    v[key] = n;
    // every size is typed in mm; sums that want metres read the same name without the last "m" (lengthMm → lengthM)
    if (key.endsWith("Mm")) v[key.slice(0, -1)] = n / 1000;
  }
  return { v };
}

// ---------------------------------------------------------------- 1. concrete
function concreteResult(m3, wastePct, warnings = []) {
  const withWaste = m3 * (1 + wastePct / 100);
  return {
    ok: true,
    m3: round(m3, 3),
    m3WithWaste: round(withWaste, 3),
    premixBags: Math.ceil(withWaste / PREMIX_BAG_M3 - 1e-9),
    orderM3: round(Math.ceil(withWaste / READYMIX_STEP_M3 - 1e-9) * READYMIX_STEP_M3, 1),
    warnings: withWaste > 1 ? [...warnings, "Over 1 m³ is a lot of bags to mix by hand — ready-mix is usually cheaper and easier."] : warnings,
  };
}
const wasteSpec = [["wastePct", "waste %", { default: CONCRETE_WASTE_PCT, zeroOk: true }]];

export function concreteSlab(inputs) {
  const { v, error } = read(inputs, [["lengthMm", "length"], ["widthMm", "width"], ["thicknessMm", "thickness"], ...wasteSpec]);
  if (error) return fail(error);
  const warnings = v.thicknessMm < 75 ? ["That slab is thinner than 75 mm — check the engineer's design."] : [];
  return concreteResult(v.lengthM * v.widthM * (v.thicknessMm / 1000), v.wastePct, warnings);
}

export function concreteFooting(inputs) {
  const { v, error } = read(inputs, [["lengthMm", "length"], ["widthMm", "width"], ["depthMm", "depth"], ...wasteSpec]);
  if (error) return fail(error);
  return concreteResult(v.lengthM * (v.widthMm / 1000) * (v.depthMm / 1000), v.wastePct);
}

export function concretePiers(inputs) {
  const { v, error } = read(inputs, [["count", "number of holes"], ["diameterMm", "hole diameter"], ["depthMm", "hole depth"], ...wasteSpec]);
  if (error) return fail(error);
  if (!Number.isInteger(v.count)) return fail("The number of holes needs to be a whole number.");
  const r = v.diameterMm / 2000;
  return concreteResult(v.count * Math.PI * r * r * (v.depthMm / 1000), v.wastePct);
}

/** Solid steps sitting on the ground. Step k (1 = bottom) is k risers high. A landing replaces the top step's going. */
export function concreteSteps(inputs) {
  const { v, error } = read(inputs, [["steps", "number of steps"], ["widthMm", "step width"], ["riserMm", "rise per step"],
    ["goingMm", "going (tread depth)"], ["landingMm", "landing depth", { default: 0, zeroOk: true }], ...wasteSpec]);
  if (error) return fail(error);
  if (!Number.isInteger(v.steps)) return fail("The number of steps needs to be a whole number.");
  const [w, r, g, n] = [v.widthMm / 1000, v.riserMm / 1000, v.goingMm / 1000, v.steps];
  const top = v.landingMm > 0 ? v.landingMm / 1000 : g;
  const m3 = w * r * g * ((n - 1) * n) / 2 + w * r * n * top;
  return concreteResult(m3, v.wastePct);
}

// ---------------------------------------------------------------- 2. stairs
export function stairs(inputs) {
  const { v, error } = read(inputs, [["totalRiseMm", "total rise (floor to floor)"],
    ["preferredRiserMm", "preferred riser", { default: 175 }],
    ["totalGoingMm", "total going available", { optional: true }],
    ["treadThicknessMm", "tread thickness", { default: 0, zeroOk: true }]]);
  if (error) return fail(error);
  const risers = Math.max(STAIR.minRisers, Math.ceil(v.totalRiseMm / STAIR.riserMax - 1e-9), Math.round(v.totalRiseMm / v.preferredRiserMm));
  const riser = v.totalRiseMm / risers;
  const treads = risers - 1; // the top floor is the last "tread"
  const going = v.totalGoingMm !== undefined
    ? v.totalGoingMm / treads
    : Math.min(STAIR.goingMax, Math.max(STAIR.goingMin, Math.round(STAIR_SLOPE_TARGET - 2 * riser)));
  const totalGoing = going * treads;
  const slope = 2 * riser + going;
  const warnings = stairWarnings(riser, going, slope, risers);
  return {
    ok: true,
    risers, treads,
    riserMm: round(riser, 1),
    goingMm: round(going, 1),
    twoRPlusG: round(slope, 1),
    angleDeg: round(deg(Math.atan2(riser, going)), 1),
    totalGoingMm: Math.round(totalGoing),
    // Pitch-line length floor to floor. Cut your stringer longer to allow for the ends.
    stringerMm: Math.round(Math.hypot(v.totalRiseMm, totalGoing)),
    // The bottom tread sits on the first cut, so the first riser is cut short by the tread thickness.
    firstRiserCutMm: round(riser - v.treadThicknessMm, 1),
    setOut: Array.from({ length: treads }, (_, i) => ({ tread: i + 1, heightMm: round(riser * (i + 1), 1), fromFirstRiserMm: round(going * i, 1) })),
    warnings,
  };
}

function stairWarnings(riser, going, slope, risers) {
  const out = [];
  const check = (val, min, max, what) => {
    if (val < min - 0.05 || val > max + 0.05) out.push(`${what} of ${round(val, 1)} mm is outside ${min}–${max} mm.`);
  };
  check(riser, STAIR.riserMin, STAIR.riserMax, "Riser");
  check(going, STAIR.goingMin, STAIR.goingMax, "Going");
  check(slope, STAIR.slopeMin, STAIR.slopeMax, "2R+G");
  if (risers > STAIR.maxRisers) out.push(`${risers} risers is more than ${STAIR.maxRisers} in one flight — you'll need a landing.`);
  return out.length ? [...out, CERTIFIER] : out;
}

// ---------------------------------------------------------------- 3. decking
export function decking(inputs) {
  const { v, error } = read(inputs, [["lengthMm", "deck length (along the boards)"], ["widthMm", "deck width"],
    ["boardWidthMm", "board width", { default: 90 }], ["gapMm", "gap between boards", { default: 5, zeroOk: true }],
    ["stockLengthMm", "board stock length", { default: 5400 }], ["joistSpacingMm", "joist spacing", { default: 450 }],
    ["screwsPerCrossing", "screws per board per joist", { default: 2 }], ["wastePct", "waste %", { default: 10, zeroOk: true }]]);
  if (error) return fail(error);
  const rows = Math.ceil((v.widthM * 1000) / (v.boardWidthMm + v.gapMm) - 1e-9);
  const boardLm = rows * v.lengthM;
  const joists = Math.ceil((v.lengthM * 1000) / v.joistSpacingMm - 1e-9) + 1; // +1 for the end joist
  const warnings = [];
  if (v.joistSpacingMm > 450) warnings.push("Joists wider than 450 mm apart — check the board maker's span for your board.");
  if (v.lengthM > v.stockLengthM) warnings.push("Boards will need joins — stagger them and land each join on a joist.");
  return {
    ok: true,
    boardRows: rows,
    boardLm: round(boardLm, 1),
    boardLmWithWaste: round(boardLm * (1 + v.wastePct / 100), 1),
    stockLengths: Math.ceil((boardLm * (1 + v.wastePct / 100)) / v.stockLengthM - 1e-9),
    joists,
    joistLm: round(joists * v.widthM, 1),
    screws: rows * joists * v.screwsPerCrossing,
    warnings,
  };
}

// ---------------------------------------------------------------- 4. roof
/** Give rise+run (mm, run = horizontal half-span) or pitch degrees + run. Overhang is measured flat. */
export function roofPitch(inputs) {
  const { v, error } = read(inputs, [["runMm", "run (horizontal)"], ["riseMm", "rise", { optional: true }],
    ["pitchDeg", "pitch", { optional: true }], ["eaveOverhangMm", "eave overhang", { default: 0, zeroOk: true }]]);
  if (error) return fail(error);
  if (v.riseMm === undefined && v.pitchDeg === undefined) return fail("Please enter the rise or the pitch.");
  if (v.riseMm === undefined && v.pitchDeg >= 90) return fail("The pitch needs to be less than 90°.");
  const pitch = v.riseMm !== undefined ? deg(Math.atan2(v.riseMm, v.runMm)) : v.pitchDeg;
  const rise = v.riseMm !== undefined ? v.riseMm : v.runMm * Math.tan(rad(pitch));
  const factor = 1 / Math.cos(rad(pitch));
  const warnings = [];
  if (pitch < 2) warnings.push("Very low pitch — check the roof sheet maker's minimum.");
  if (pitch > 45) warnings.push("Steep roof — plan for roof safety rails and harnesses.");
  return {
    ok: true,
    pitchDeg: round(pitch, 1),
    riseMm: Math.round(rise),
    risePer1000: Math.round((rise / v.runMm) * 1000),
    oneIn: round(v.runMm / rise, 1),
    rafterMm: Math.round(v.runMm * factor),
    rafterWithEaveMm: Math.round((v.runMm + v.eaveOverhangMm) * factor),
    areaFactor: round(factor, 3),
    warnings,
  };
}

// ---------------------------------------------------------------- 5. balusters
export function balusters(inputs) {
  const { v, error } = read(inputs, [["lengthMm", "length between posts"], ["balusterWidthMm", "baluster width"],
    ["maxGapMm", "biggest gap allowed", { default: BALUSTER_MAX_GAP }]]);
  if (error) return fail(error);
  if (v.lengthMm <= v.maxGapMm) return { ok: true, count: 0, gapMm: v.lengthMm, centresMm: [], warnings: [] };
  const count = Math.ceil((v.lengthMm - v.maxGapMm) / (v.balusterWidthMm + v.maxGapMm) - 1e-9);
  const gap = (v.lengthMm - count * v.balusterWidthMm) / (count + 1);
  const warnings = [];
  if (gap > v.maxGapMm + 0.05) warnings.push(`Gap of ${round(gap, 1)} mm is over ${v.maxGapMm} mm.`);
  if (v.maxGapMm > BALUSTER_MAX_GAP) warnings.push(`The NCC limit is a ${BALUSTER_MAX_GAP} mm gap. ${CERTIFIER}`);
  return {
    ok: true,
    count,
    gapMm: round(gap, 1),
    centresMm: Array.from({ length: count }, (_, i) => round(gap + v.balusterWidthMm / 2 + i * (v.balusterWidthMm + gap), 1)),
    warnings,
  };
}

// ---------------------------------------------------------------- 6. paint
/** Walls from perimeterMm × heightMm, or a walls list [{ lengthMm, heightMm }]. */
export function paint(inputs) {
  const walls = Array.isArray(inputs.walls) && inputs.walls.length ? inputs.walls : null;
  const spec = [["doors", "number of doors", { default: 0, zeroOk: true }], ["doorWMm", "door width", { default: DOOR.w }],
    ["doorHMm", "door height", { default: DOOR.h }], ["windows", "number of windows", { default: 0, zeroOk: true }],
    ["windowWMm", "window width", { default: WINDOW.w }], ["windowHMm", "window height", { default: WINDOW.h }],
    ["ceilingM2", "ceiling area", { default: 0, zeroOk: true }], ["coats", "number of coats", { default: 2 }],
    ["spreadM2PerL", "spread rate", { default: PAINT_SPREAD }],
    ["price4L", "4 L tin price", { optional: true }], ["price10L", "10 L tin price", { optional: true }]];
  const { v, error } = read(inputs, walls ? spec : [["perimeterMm", "room perimeter"], ["heightMm", "wall height"], ...spec]);
  if (error) return fail(error);
  let wallM2 = v.perimeterM * v.heightM;
  if (walls) {
    const checked = walls.map((w, i) => read(w, [["lengthMm", `wall ${i + 1} length`], ["heightMm", `wall ${i + 1} height`]]));
    const bad = checked.find((c) => c.error);
    if (bad) return fail(bad.error);
    wallM2 = checked.reduce((sum, c) => sum + c.v.lengthM * c.v.heightM, 0);
  }
  const openings = v.doors * (v.doorWMm * v.doorHMm) / 1e6 + v.windows * (v.windowWMm * v.windowHMm) / 1e6;
  if (openings >= wallM2) return fail("The doors and windows add up to more than the wall area — check the sizes.");
  const area = wallM2 - openings + v.ceilingM2;
  const litres = (area * v.coats) / v.spreadM2PerL;
  const tins = tinMix(litres, v.price4L, v.price10L);
  return { ok: true, wallM2: round(wallM2 - openings, 1), areaM2: round(area, 1), litres: round(litres, 1), ...tins, warnings: [] };
}

/** Fewest litres bought (or cheapest, if both prices are given), then fewest tins. */
export function tinMix(litres, price4L, price10L) {
  const priced = isNum(price4L) && isNum(price10L);
  let best = null;
  for (let tens = 0; tens <= Math.ceil(litres / 10); tens++) {
    const fours = Math.max(0, Math.ceil((litres - tens * 10) / 4 - 1e-9));
    const c = { tins10L: tens, tins4L: fours, litresBought: tens * 10 + fours * 4, cost: priced ? tens * price10L + fours * price4L : undefined };
    const key = (x) => [priced ? x.cost : x.litresBought, x.tins10L + x.tins4L];
    const [a, b] = [key(c), best && key(best)];
    if (!best || a[0] < b[0] - 1e-9 || (Math.abs(a[0] - b[0]) < 1e-9 && a[1] < b[1])) best = c;
  }
  return priced ? { ...best, cost: round(best.cost) } : { tins10L: best.tins10L, tins4L: best.tins4L, litresBought: best.litresBought };
}

// ---------------------------------------------------------------- 7. bricks & blocks
export function bricks(inputs) {
  const unit = UNITS[inputs.unit || "brick"];
  if (!unit) return fail("Please pick brick or block.");
  const { v, error } = read(inputs, [["lengthMm", "wall length"], ["heightMm", "wall height"],
    ["openingsM2", "openings area", { default: 0, zeroOk: true }], ["unitLengthMm", "unit length", { default: unit.length }],
    ["unitHeightMm", "unit height", { default: unit.height }], ["bedWidthMm", "mortar bed width", { default: unit.bedWidth }],
    ["jointMm", "joint thickness", { default: JOINT }], ["wastePct", "waste %", { default: 5, zeroOk: true }],
    ["mortarWastePct", "mortar extra %", { default: MORTAR_WASTE_PCT, zeroOk: true }]]);
  if (error) return fail(error);
  const area = v.lengthM * v.heightM - v.openingsM2;
  if (area <= 0) return fail("The openings are bigger than the wall — check the sizes.");
  const cellM2 = ((v.unitLengthMm + v.jointMm) * (v.unitHeightMm + v.jointMm)) / 1e6;
  const perM2 = 1 / cellM2;
  // Mortar per unit = the joint ring around one unit's face × bed width.
  const jointM3PerUnit = (cellM2 - (v.unitLengthMm * v.unitHeightMm) / 1e6) * (v.bedWidthMm / 1000);
  const units = area * perM2;
  return {
    ok: true,
    areaM2: round(area, 2),
    perM2: round(perM2, 1),
    units: Math.ceil(units - 1e-9),
    unitsWithWaste: Math.ceil(units * (1 + v.wastePct / 100) - 1e-9),
    mortarM3: round(units * jointM3PerUnit * (1 + v.mortarWastePct / 100), 3),
    warnings: ["Mortar is an estimate — ask your supplier for bags of mix per m³."],
  };
}

// ---------------------------------------------------------------- 8. wall framing
export const PLATE_MM = 45; // seasoned framing timber is 35 or 45 thick; 45 is the common plate
export function wallFraming(inputs) {
  const { v, error } = read(inputs, [["lengthMm", "wall length"], ["heightMm", "wall height", { default: 2400 }],
    ["spacingMm", "stud spacing", { default: 450 }], ["topPlates", "number of top plates", { default: 2 }],
    ["nogginRows", "rows of noggins", { default: 1, zeroOk: true }], ["plateMm", "plate thickness", { default: PLATE_MM }]]);
  if (error) return fail(error);
  const studLen = v.heightMm - (v.topPlates + 1) * v.plateMm;
  if (studLen <= 0) return fail("The wall height is less than the plates — check the sizes.");
  const studs = Math.ceil((v.lengthM * 1000) / v.spacingMm - 1e-9) + 1; // +1 for the end stud
  const [studLm, plateLm, nogginLm] = [(studs * studLen) / 1000, (v.topPlates + 1) * v.lengthM, v.nogginRows * v.lengthM];
  return {
    ok: true, studs, studLengthMm: Math.round(studLen), studLm: round(studLm, 1), plateLm: round(plateLm, 1), nogginLm: round(nogginLm, 1),
    totalLm: round(studLm + plateLm + nogginLm, 1),
    warnings: v.spacingMm > 600 ? ["Studs more than 600 mm apart — check AS 1684 for your wall."] : [],
  };
}

// ---------------------------------------------------------------- 9. even spacing (joists, studs, battens)
export function spacing(inputs) {
  const { v, error } = read(inputs, [["lengthMm", "length to fill"], ["maxCentresMm", "biggest spacing allowed", { default: 450 }],
    ["memberMm", "timber thickness", { default: 45 }]]);
  if (error) return fail(error);
  if (v.lengthMm <= v.memberMm) return fail("The length needs to be longer than one piece of timber.");
  const bays = Math.max(1, Math.ceil((v.lengthMm - v.memberMm) / v.maxCentresMm - 1e-9));
  const centres = (v.lengthMm - v.memberMm) / bays;
  return { ok: true, count: bays + 1, bays, centresMm: round(centres, 1), clearGapMm: round(centres - v.memberMm, 1),
    marksMm: Array.from({ length: bays + 1 }, (_, i) => round(i * centres, 1)), warnings: [] };
}

// ---------------------------------------------------------------- 10. check square
export function checkSquare(inputs) {
  const { v, error } = read(inputs, [["lengthMm", "length"], ["widthMm", "width"]]);
  if (error) return fail(error);
  const unit = Math.floor(Math.min(v.lengthMm / 4, v.widthMm / 3) / 100) * 100; // biggest tidy 3-4-5 that fits
  return { ok: true, diagonalMm: round(Math.hypot(v.lengthMm, v.widthMm), 1),
    threeFourFive: unit >= 100 ? [3 * unit, 4 * unit, 5 * unit] : null, warnings: [] };
}

// ---------------------------------------------------------------- 11. tiles
export function tiles(inputs) {
  const { v, error } = read(inputs, [["lengthMm", "length"], ["widthMm", "width"], ["tileLMm", "tile length", { default: 600 }],
    ["tileWMm", "tile width", { default: 600 }], ["gapMm", "grout gap", { default: 3, zeroOk: true }],
    ["wastePct", "waste %", { default: 10, zeroOk: true }], ["tilesPerBox", "tiles per box", { optional: true }]]);
  if (error) return fail(error);
  const area = v.lengthM * v.widthM;
  const count = Math.ceil(area / (((v.tileLMm + v.gapMm) * (v.tileWMm + v.gapMm)) / 1e6) - 1e-9);
  const withWaste = Math.ceil(count * (1 + v.wastePct / 100) - 1e-9);
  return { ok: true, areaM2: round(area, 2), tiles: count, tilesWithWaste: withWaste,
    boxes: v.tilesPerBox !== undefined ? Math.ceil(withWaste / v.tilesPerBox - 1e-9) : null,
    warnings: v.wastePct < 10 ? ["Under 10% waste is tight — allow 15% for diagonal or herringbone layouts."] : [] };
}

// ---------------------------------------------------------------- 12. paling fence
export const POST_HOLE = { diameterMm: 300, depthMm: 600 };
export function fencing(inputs) {
  const { v, error } = read(inputs, [["lengthMm", "fence length"], ["heightMm", "fence height", { default: 1800 }],
    ["postSpacingMm", "post spacing", { default: 2400 }], ["rails", "number of rails", { default: 3 }],
    ["palingWidthMm", "paling width", { default: 100 }], ["palingGapMm", "gap between palings", { default: 0, zeroOk: true }],
    ["holeDiameterMm", "post hole diameter", { default: POST_HOLE.diameterMm }], ["holeDepthMm", "post hole depth", { default: POST_HOLE.depthMm }]]);
  if (error) return fail(error);
  const bays = Math.ceil((v.lengthM * 1000) / v.postSpacingMm - 1e-9);
  const posts = bays + 1;
  const holeM3 = posts * Math.PI * (v.holeDiameterMm / 2000) ** 2 * (v.holeDepthMm / 1000);
  return { ok: true, posts, bays, bayMm: Math.round((v.lengthM * 1000) / bays), postLengthMm: Math.round(v.heightMm + v.holeDepthMm),
    railLm: round(v.rails * v.lengthM, 1), palings: Math.ceil((v.lengthM * 1000) / (v.palingWidthMm + v.palingGapMm) - 1e-9),
    concreteM3: round(holeM3, 3), premixBags: Math.ceil(holeM3 / PREMIX_BAG_M3 - 1e-9), // the post takes up some room, so this errs on the high side
    warnings: v.heightMm > 2000 ? ["Fences over 2 m usually need council approval — check before you build."] : [] };
}

// ---------------------------------------------------------------- 13. soil, sand and gravel
// Loose bulk densities in tonnes per m³. Rough landscape-yard figures; they move with moisture, so the supplier's number wins.
export const BULK = { topsoil: ["Topsoil", 1.3], sand: ["Sand", 1.5], gravel: ["Gravel", 1.6], roadbase: ["Road base", 1.9], mulch: ["Mulch", 0.4] };
export function bulkFill(inputs) {
  const material = BULK[inputs.material || "topsoil"];
  if (!material) return fail("Please pick a material.");
  const { v, error } = read(inputs, [["lengthMm", "length"], ["widthMm", "width"], ["depthMm", "depth"], ["extraPct", "extra %", { default: 10, zeroOk: true }]]);
  if (error) return fail(error);
  const m3 = v.lengthM * v.widthM * (v.depthMm / 1000);
  const withExtra = m3 * (1 + v.extraPct / 100);
  return { ok: true, m3: round(m3, 2), m3WithExtra: round(withExtra, 2), tonnes: round(withExtra * material[1], 1), warnings: [] };
}

// ---------------------------------------------------------------- 14. fall
/** Fall over a run. Give the fall in mm, or a "1 in X" grade. A typed fall wins. */
export function fall(inputs) {
  const { v, error } = read(inputs, [["runMm", "run (length)"], ["fallMm", "fall", { optional: true }], ["oneIn", "grade (1 in ...)", { optional: true }]]);
  if (error) return fail(error);
  if (v.fallMm === undefined && v.oneIn === undefined) return fail("Please enter the fall or the grade.");
  const drop = v.fallMm !== undefined ? v.fallMm : (v.runM * 1000) / v.oneIn;
  const slope = drop / (v.runM * 1000);
  return { ok: true, fallMm: round(drop, 1), oneIn: round(1 / slope, 1), percent: round(slope * 100, 2), angleDeg: round(deg(Math.atan(slope)), 2), warnings: [] };
}

// ---------------------------------------------------------------- 15. sleeper retaining wall
export const RETAINING_ENGINEER_MM = 1000; // most councils (Qld included) want engineering and approval above 1 m
export function retainingWall(inputs) {
  const { v, error } = read(inputs, [["lengthMm", "wall length"], ["heightMm", "wall height"],
    ["sleeperLengthMm", "sleeper length", { default: 2400 }], ["sleeperHeightMm", "sleeper height", { default: 200 }],
    ["holeDiameterMm", "post hole diameter", { default: 450 }]]);
  if (error) return fail(error);
  const bays = Math.ceil((v.lengthM * 1000) / v.sleeperLengthMm - 1e-9);
  const rows = Math.ceil(v.heightMm / v.sleeperHeightMm - 1e-9);
  const posts = bays + 1;
  const holeM3 = posts * Math.PI * (v.holeDiameterMm / 2000) ** 2 * (v.heightMm / 1000); // hole as deep as the wall is high
  return { ok: true, bays, rows, posts, sleepers: bays * rows, postLengthMm: Math.round(v.heightMm * 2), embedMm: Math.round(v.heightMm),
    concreteM3: round(holeM3, 2), premixBags: Math.ceil(holeM3 / PREMIX_BAG_M3 - 1e-9),
    warnings: v.heightMm > RETAINING_ENGINEER_MM ? ["Walls over 1 m need an engineer's design and usually council approval."] : [] };
}

// ---------------------------------------------------------------- registry (screens are built from this)
// Each calc: fields for the form, notes = the assumptions line, lines(r, v) = result text (headline first),
// table(r) = optional { head, rows } for set-out marks.
const f = (key, label, unit, def, required = true) => ({ key, label, unit, default: def, required });
const wasteField = f("wastePct", "Waste", "%", CONCRETE_WASTE_PCT, false);
const n = (x) => Number(x).toLocaleString("en-AU", { maximumFractionDigits: 3 });
export const plural = (count, one, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;

const concrete = {
  notes: `~110 × 20 kg bags per m³ (Cement Australia). Ready-mix is ordered in 0.2 m³ steps. Waste ${CONCRETE_WASTE_PCT}% unless you change it.`,
  lines: (r) => [`${n(r.m3)} m³ — order ${n(r.orderM3)} m³ · ${n(r.premixBags)} × 20 kg bags`, `${n(r.m3WithWaste)} m³ with waste`],
};

export const CALCS = [
  { id: "concreteSlab", fn: concreteSlab, name: "Concrete slab", description: "Cubic metres, premix bags and a ready-mix order for a flat slab.",
    fields: [f("lengthMm", "Length", "mm"), f("widthMm", "Width", "mm"), f("thicknessMm", "Thickness", "mm", 100), wasteField], ...concrete },
  { id: "concreteFooting", fn: concreteFooting, name: "Strip footing", description: "Concrete for a long trench footing.",
    fields: [f("lengthMm", "Total length", "mm"), f("widthMm", "Width", "mm", 300), f("depthMm", "Depth", "mm", 400), wasteField], ...concrete },
  { id: "concretePiers", fn: concretePiers, name: "Piers and post holes", description: "Concrete for round holes.",
    fields: [f("count", "Number of holes", ""), f("diameterMm", "Diameter", "mm", 300), f("depthMm", "Depth", "mm", 600), wasteField], ...concrete },
  { id: "concreteSteps", fn: concreteSteps, name: "Concrete steps", description: "Concrete for solid steps, with an optional top landing.",
    fields: [f("steps", "Number of steps", ""), f("widthMm", "Width", "mm", 1000), f("riserMm", "Rise per step", "mm", 170),
      f("goingMm", "Going", "mm", 280), f("landingMm", "Landing depth (0 = none)", "mm", 0, false), wasteField], ...concrete },
  { id: "stairs", fn: stairs, name: "Stairs", description: "Risers, goings and set-out for a straight stair, checked against the NCC.",
    fields: [f("totalRiseMm", "Floor to floor", "mm"), f("preferredRiserMm", "Preferred riser", "mm", 175, false),
      f("totalGoingMm", "Total going available", "mm", undefined, false), f("treadThicknessMm", "Tread thickness", "mm", 0, false)],
    notes: `NCC 2022 Housing Provisions 11.2: riser ${STAIR.riserMin}–${STAIR.riserMax} mm, going ${STAIR.goingMin}–${STAIR.goingMax} mm, 2R+G ${STAIR.slopeMin}–${STAIR.slopeMax} mm. Check with your certifier.`,
    lines: (r) => [`${r.risers} risers of ${n(r.riserMm)} mm · ${plural(r.treads, "tread")} of ${n(r.goingMm)} mm`,
      `2R+G ${n(r.twoRPlusG)} mm · ${n(r.angleDeg)}°`, `Total going ${n(r.totalGoingMm)} mm · stringer ${n(r.stringerMm)} mm (pitch line)`,
      `First riser cut ${n(r.firstRiserCutMm)} mm`],
    table: (r) => ({ head: ["Tread", "Height (mm)", "From 1st riser (mm)"], rows: r.setOut.map((s) => [s.tread, n(s.heightMm), n(s.fromFirstRiserMm)]) }) },
  { id: "decking", fn: decking, name: "Decking", description: "Boards, joists and screws for a rectangular deck.",
    fields: [f("lengthMm", "Length (along boards)", "mm"), f("widthMm", "Width", "mm"), f("boardWidthMm", "Board width", "mm", 90),
      f("gapMm", "Gap", "mm", 5), f("stockLengthMm", "Board length", "mm", 5400), f("joistSpacingMm", "Joist spacing", "mm", 450),
      f("screwsPerCrossing", "Screws per board per joist", "", 2), f("wastePct", "Waste", "%", 10, false)],
    notes: "Joists include one at each end. Check the board maker's joist span and fixing guide.",
    lines: (r, v) => [`${plural(r.stockLengths, "board")} of ${n(v.stockLengthMm ?? 5400)} mm · ${n(r.screws)} screws`,
      `${n(r.boardLmWithWaste)} lm with waste (${plural(r.boardRows, "row")})`, `${plural(r.joists, "joist")} · ${n(r.joistLm)} lm`] },
  { id: "roofPitch", fn: roofPitch, name: "Roof pitch and rafters", description: "Pitch, rafter length and roof area factor from rise and run or degrees.",
    fields: [f("runMm", "Run (flat, half span)", "mm"), f("riseMm", "Rise", "mm", undefined, false),
      f("pitchDeg", "Or pitch", "°", undefined, false), f("eaveOverhangMm", "Eave overhang (flat)", "mm", 450, false)],
    notes: "Rafter lengths are along the slope, before plumb and birdsmouth cuts. Roof area = flat area × area factor.",
    lines: (r) => [`${n(r.pitchDeg)}° pitch · rafter ${n(r.rafterWithEaveMm)} mm with eave`,
      `Rise ${n(r.riseMm)} mm (${n(r.risePer1000)} per 1000, 1 in ${n(r.oneIn)})`, `Rafter without eave ${n(r.rafterMm)} mm · area factor ${n(r.areaFactor)}`] },
  { id: "balusters", fn: balusters, name: "Baluster spacing", description: "How many balusters and where to mark them for even gaps.",
    fields: [f("lengthMm", "Length between posts", "mm"), f("balusterWidthMm", "Baluster width", "mm", 42),
      f("maxGapMm", "Biggest gap allowed", "mm", BALUSTER_MAX_GAP, false)],
    notes: `NCC 2022 Housing Provisions 11.3: no gap over ${BALUSTER_MAX_GAP} mm. Marks are baluster centres from the first post. Check with your certifier.`,
    lines: (r) => [`${plural(r.count, "baluster")} · ${n(r.gapMm)} mm gaps`],
    table: (r) => ({ head: ["Baluster", "Centre from post (mm)"], rows: r.centresMm.map((c, i) => [i + 1, n(c)]) }) },
  { id: "paint", fn: paint, name: "Paint", description: "Litres and tins for a room's walls and ceiling.",
    fields: [f("perimeterMm", "Room perimeter", "mm"), f("heightMm", "Wall height", "mm", 2400), f("doors", "Doors", "", 1, false),
      f("windows", "Windows", "", 1, false), f("ceilingM2", "Ceiling area", "m²", 0, false), f("coats", "Coats", "", 2, false),
      f("spreadM2PerL", "Spread rate", "m²/L", PAINT_SPREAD, false)],
    notes: `~${PAINT_SPREAD} m²/L per coat (Dulux and Taubmans quote 12–16). Doors ${DOOR.w}×${DOOR.h}, windows ${WINDOW.w}×${WINDOW.h} taken off.`,
    lines: (r) => [`${n(r.litres)} L — buy ${[r.tins10L && `${r.tins10L} × 10 L`, r.tins4L && `${r.tins4L} × 4 L`].filter(Boolean).join(" + ") || "nothing"}`,
      `${n(r.areaM2)} m² to paint (walls ${n(r.wallM2)} m²) · ${n(r.litresBought)} L bought`] },
  { id: "bricks", fn: bricks, name: "Bricks and blocks", description: "Bricks or blocks and mortar for a single-skin wall.",
    fields: [{ key: "unit", label: "Type", options: [["brick", "Bricks"], ["block", "Blocks"]], default: "brick", required: false },
      f("lengthMm", "Wall length", "mm"), f("heightMm", "Wall height", "mm"), f("openingsM2", "Openings", "m²", 0, false),
      f("wastePct", "Waste", "%", 5, false)],
    notes: `${UNITS.brick.name} or ${UNITS.block.name}, ${JOINT} mm joints. Mortar is a rough guide.`,
    lines: (r, v) => [`${n(r.unitsWithWaste)} ${v.unit === "block" ? "blocks" : "bricks"} with waste`,
      `${n(r.areaM2)} m² · ${n(r.perM2)} per m² · ${n(r.units)} before waste`, `Mortar ~${n(r.mortarM3)} m³`] },
  { id: "wallFraming", fn: wallFraming, name: "Wall framing", description: "Studs, plates and noggins for a straight stud wall.",
    fields: [f("lengthMm", "Wall length", "mm"), f("heightMm", "Wall height", "mm", 2400), f("spacingMm", "Stud spacing", "mm", 450),
      f("topPlates", "Top plates", "", 2, false), f("nogginRows", "Rows of noggins", "", 1, false)],
    notes: `Straight wall with no openings, ${PLATE_MM} mm plates. Add studs for corners, doors and windows. Stud size and spacing come from AS 1684.`,
    lines: (r) => [`${plural(r.studs, "stud")} at ${n(r.studLengthMm)} mm`, `Studs ${n(r.studLm)} lm · plates ${n(r.plateLm)} lm · noggins ${n(r.nogginLm)} lm`,
      `${n(r.totalLm)} lm of timber all up`] },
  { id: "spacing", fn: spacing, name: "Joist and stud spacing", description: "Even set-out marks for joists, studs or battens.",
    fields: [f("lengthMm", "Length to fill", "mm"), f("maxCentresMm", "Biggest spacing", "mm", 450), f("memberMm", "Timber thickness", "mm", 45, false)],
    notes: "One piece sits flush at each end and the rest are spaced evenly. Marks are to the near edge of each piece, measured from the start.",
    lines: (r) => [`${n(r.count)} pieces at ${n(r.centresMm)} mm centres`, `${plural(r.bays, "bay")} · ${n(r.clearGapMm)} mm clear between`],
    table: (r) => ({ head: ["Piece", "Edge from start (mm)"], rows: r.marksMm.map((x, i) => [i + 1, n(x)]) }) },
  { id: "checkSquare", fn: checkSquare, name: "Check square", description: "The diagonal to measure so a set-out is square.",
    fields: [f("lengthMm", "Length", "mm"), f("widthMm", "Width", "mm")],
    notes: "Measure both diagonals. When they match this number, the corners are square.",
    lines: (r) => [`Diagonal ${n(r.diagonalMm)} mm`, ...(r.threeFourFive ? [`3-4-5 check: ${r.threeFourFive.map(n).join(" · ")} mm`] : [])] },
  { id: "tiles", fn: tiles, name: "Tiles", description: "Tiles and boxes for a floor or wall.",
    fields: [f("lengthMm", "Length", "mm"), f("widthMm", "Width", "mm"), f("tileLMm", "Tile length", "mm", 600), f("tileWMm", "Tile width", "mm", 600),
      f("gapMm", "Grout gap", "mm", 3, false), f("wastePct", "Waste", "%", 10, false), f("tilesPerBox", "Tiles per box", "", undefined, false)],
    notes: "Counted by area. Allow 10% waste for a straight lay and 15% for diagonal or herringbone.",
    lines: (r) => [`${plural(r.tilesWithWaste, "tile")} with waste${r.boxes ? ` · ${plural(r.boxes, "box", "boxes")}` : ""}`, `${n(r.areaM2)} m² · ${n(r.tiles)} before waste`] },
  { id: "fencing", fn: fencing, name: "Paling fence", description: "Posts, rails, palings and post-hole concrete.",
    fields: [f("lengthMm", "Fence length", "mm"), f("heightMm", "Height", "mm", 1800), f("postSpacingMm", "Post spacing", "mm", 2400),
      f("rails", "Rails", "", 3, false), f("palingWidthMm", "Paling width", "mm", 100, false), f("palingGapMm", "Paling gap", "mm", 0, false)],
    notes: `Posts are evened out along the fence. Holes ${POST_HOLE.diameterMm} mm wide and ${POST_HOLE.depthMm} mm deep. Lapped palings need about half as many again.`,
    lines: (r) => [`${plural(r.posts, "post")} · ${n(r.palings)} palings · ${n(r.railLm)} lm of rail`, `${plural(r.bays, "bay")} of ${n(r.bayMm)} mm · posts ${n(r.postLengthMm)} mm long`,
      `Post holes ${n(r.concreteM3)} m³ · ${n(r.premixBags)} × 20 kg bags`] },
  { id: "retainingWall", fn: retainingWall, name: "Sleeper retaining wall", description: "Sleepers, posts and concrete for a sleeper wall.",
    fields: [f("lengthMm", "Wall length", "mm"), f("heightMm", "Wall height", "mm"), f("sleeperLengthMm", "Sleeper length", "mm", 2400),
      f("sleeperHeightMm", "Sleeper height", "mm", 200, false)],
    notes: "Rule of thumb: posts go as deep in the ground as the wall is high, in 450 mm holes. Walls over 1 m need an engineer.",
    lines: (r) => [`${plural(r.sleepers, "sleeper")} · ${plural(r.posts, "post")}`, `${plural(r.rows, "row")} high · ${plural(r.bays, "bay")} · posts ${n(r.postLengthMm)} mm long`,
      `Post holes ${n(r.concreteM3)} m³ · ${n(r.premixBags)} × 20 kg bags`] },
  { id: "bulkFill", fn: bulkFill, name: "Soil, sand and gravel", description: "Cubic metres and rough tonnes of bulk material.",
    fields: [{ key: "material", label: "Material", options: Object.entries(BULK).map(([k, [label]]) => [k, label]), default: "topsoil", required: false },
      f("lengthMm", "Length", "mm"), f("widthMm", "Width", "mm"), f("depthMm", "Depth", "mm", 100), f("extraPct", "Extra for settling", "%", 10, false)],
    notes: "Tonnes are a rough guide (loose material). Your supplier's figure wins.",
    lines: (r) => [`${n(r.m3WithExtra)} m³ · about ${n(r.tonnes)} t`, `${n(r.m3)} m³ before the extra`] },
  { id: "fall", fn: fall, name: "Fall and grade", description: "Fall over a run for drains, paths and paving.",
    fields: [f("runMm", "Run (length)", "mm"), f("oneIn", "Grade: 1 in", "", 100, false), f("fallMm", "Or fall", "mm", undefined, false)],
    notes: "Type a fall to work out the grade instead. 100 mm sewer drains are usually 1 in 60 at least (AS/NZS 3500.2). Check with your plumber.",
    lines: (r) => [`${n(r.fallMm)} mm fall · 1 in ${n(r.oneIn)}`, `${n(r.percent)}% · ${n(r.angleDeg)}°`] },
];

export const findCalc = (id) => CALCS.find((c) => c.id === id) || null;

/** The typed inputs with each blank box filled by that field's default (what the drawing shows). */
export const withDefaults = (calc, inputs) => ({ ...Object.fromEntries(calc.fields.filter((fl) => fl.default !== undefined).map((fl) => [fl.key, fl.default])), ...inputs });

/** Calcs saved before every size became mm stored metres under names like lengthM. Returns them as mm. */
export const toMm = (inputs) => Object.fromEntries(Object.entries(inputs).map(([k, val]) =>
  (new RegExp(`^(${"lengthM|widthM|heightM|perimeterM|stockLengthM|runM"})$`).test(k) && typeof val === "number" ? [`${k}m`, val * 1000] : [k, val])));

/** Runs a calc and returns { ok, lines, table, warnings } or { ok: false, error }. */
export function runCalc(calc, inputs) {
  const r = calc.fn(inputs);
  if (!r.ok) return r;
  return { ok: true, lines: calc.lines(r, inputs), table: calc.table?.(r) || null, warnings: r.warnings, raw: r };
}

/** "Length 6 m · Width 4 m": only the inputs that were filled in. */
export function inputsText(calc, inputs) {
  return calc.fields.filter((fl) => inputs[fl.key] !== undefined && inputs[fl.key] !== "").map((fl) => {
    const val = fl.options ? fl.options.find(([k]) => k === inputs[fl.key])?.[1] ?? inputs[fl.key] : n(inputs[fl.key]);
    return `${fl.label} ${val}${fl.unit ? (fl.unit === "%" || fl.unit === "°" ? fl.unit : ` ${fl.unit}`) : ""}`;
  }).join(" · ");
}

/** One line for a saved calc: the result lines joined. */
export function summaryText(calc, inputs) {
  const r = runCalc(calc, inputs);
  return r.ok ? r.lines.join(" · ") : "";
}
