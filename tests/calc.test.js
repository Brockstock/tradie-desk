import { test } from "node:test";
import assert from "node:assert/strict";
import * as C from "../calc.js";

test("concrete slab: 6 × 4 m × 100 mm", () => {
  // 6 × 4 × 0.1 = 2.4 m³; +10% = 2.64; 2.64 × 110 = 290.4 → 291 bags; 2.64 / 0.2 = 13.2 → 14 × 0.2 = 2.8 m³
  const r = C.concreteSlab({ lengthMm: 6000, widthMm: 4000, thicknessMm: 100 });
  assert.deepEqual([r.ok, r.m3, r.m3WithWaste, r.premixBags, r.orderM3], [true, 2.4, 2.64, 291, 2.8]);
  assert.match(r.warnings.join(), /ready-mix/);
});

test("concrete footing and piers", () => {
  // 10 × 0.3 × 0.4 = 1.2; +10% = 1.32 → order 1.4
  const f = C.concreteFooting({ lengthMm: 10000, widthMm: 300, depthMm: 400 });
  assert.deepEqual([f.m3, f.m3WithWaste, f.orderM3], [1.2, 1.32, 1.4]);
  // 4 × π × 0.15² × 0.6 = 0.1696; +10% = 0.1866 → 0.1866 × 110 = 20.5 → 21 bags, order 0.2
  const p = C.concretePiers({ count: 4, diameterMm: 300, depthMm: 600 });
  assert.deepEqual([p.m3, p.m3WithWaste, p.premixBags, p.orderM3, p.warnings], [0.17, 0.187, 21, 0.2, []]);
});

test("concrete steps with and without a landing", () => {
  // 3 steps 1.0 × 0.17 × 0.28: heights 1+2+3 risers → 0.0476 × 6 = 0.2856
  assert.equal(C.concreteSteps({ steps: 3, widthMm: 1000, riserMm: 170, goingMm: 280 }).m3, 0.286);
  // landing 1.2 deep replaces the top step's going. Bottom two steps: 0.0476 × 1 + 0.0476 × 2 = 0.1428; landing 1 × 0.17 × 3 × 1.2 = 0.612 → 0.7548
  assert.equal(C.concreteSteps({ steps: 3, widthMm: 1000, riserMm: 170, goingMm: 280, landingMm: 1200 }).m3, 0.755);
});

test("concrete validation is friendly", () => {
  assert.deepEqual(C.concreteSlab({ lengthMm: 6000, thicknessMm: 100 }), { ok: false, error: "Please enter the width." });
  assert.match(C.concreteSlab({ lengthMm: -6000, widthMm: 4000, thicknessMm: 100 }).error, /more than 0/);
  assert.match(C.concreteSlab({ lengthMm: "abc", widthMm: 4000, thicknessMm: 100 }).error, /number/);
  assert.match(C.concretePiers({ count: 2.5, diameterMm: 300, depthMm: 600 }).error, /whole number/);
  assert.equal(C.concreteSlab({ lengthMm: "6000", widthMm: "4000", thicknessMm: "100", wastePct: 0 }).m3WithWaste, 2.4);
});

test("stairs: 2700 floor to floor", () => {
  // ceil(2700/190) = 15, round(2700/175) = 15 → 15 risers of 180, 14 treads
  // going = 625 − 2×180 = 265; total going 14 × 265 = 3710; pitch line √(2700² + 3710²) = 4588.5 → 4588
  // angle atan(180/265) = 34.2°
  const s = C.stairs({ totalRiseMm: 2700, treadThicknessMm: 40 });
  assert.deepEqual([s.risers, s.treads, s.riserMm, s.goingMm, s.twoRPlusG, s.angleDeg, s.totalGoingMm, s.stringerMm, s.firstRiserCutMm],
    [15, 14, 180, 265, 625, 34.2, 3710, 4588, 140]);
  assert.deepEqual(s.setOut[0], { tread: 1, heightMm: 180, fromFirstRiserMm: 0 });
  assert.deepEqual(s.setOut[13], { tread: 14, heightMm: 2520, fromFirstRiserMm: 3445 });
  assert.deepEqual(s.warnings, []);
});

test("stairs warn when out of NCC range", () => {
  // 3600 / 190 = 18.9 → 19 risers, over 18
  const tall = C.stairs({ totalRiseMm: 3600, preferredRiserMm: 190 });
  assert.equal(tall.risers, 19);
  assert.match(tall.warnings.join(" "), /landing.*certifier/);
  // 1000 rise → 6 risers of 166.7; 2000 going over 5 treads = 400 → going and 2R+G both out
  const long = C.stairs({ totalRiseMm: 1000, totalGoingMm: 2000 });
  assert.equal(long.goingMm, 400);
  assert.equal(long.warnings.length, 3);
  assert.match(C.stairs({}).error, /total rise/);
});

test("decking: 5.4 × 3.0 m", () => {
  // rows ceil(3000 / 95) = 32; 32 × 5.4 = 172.8 lm; +10% = 190.08 → 36 × 5.4 m lengths
  // joists ceil(5400 / 450) + 1 = 13, × 3 m = 39 lm; screws 32 × 13 × 2 = 832
  const d = C.decking({ lengthMm: 5400, widthMm: 3000 });
  assert.deepEqual([d.boardRows, d.boardLm, d.boardLmWithWaste, d.stockLengths, d.joists, d.joistLm, d.screws, d.warnings],
    [32, 172.8, 190.1, 36, 13, 39, 832, []]);
  assert.equal(C.decking({ lengthMm: 7000, widthMm: 3000, joistSpacingMm: 600 }).warnings.length, 2);
  assert.match(C.decking({ lengthMm: 5400 }).error, /deck width/);
});

test("roof pitch from rise/run and from degrees", () => {
  // atan(1000/4000) = 14.04°; factor √(1 + 0.25²) = 1.0308; rafter 4000 × 1.0308 = 4123; with 450 eave 4450 × 1.0308 = 4587
  const r = C.roofPitch({ runMm: 4000, riseMm: 1000, eaveOverhangMm: 450 });
  assert.deepEqual([r.pitchDeg, r.risePer1000, r.oneIn, r.rafterMm, r.rafterWithEaveMm, r.areaFactor], [14, 250, 4, 4123, 4587, 1.031]);
  // 22.5°: rise 3000 × tan 22.5 = 1242.6 → 1243
  assert.equal(C.roofPitch({ runMm: 3000, pitchDeg: 22.5 }).riseMm, 1243);
  assert.match(C.roofPitch({ runMm: 3000 }).error, /rise or the pitch/);
  assert.match(C.roofPitch({ runMm: 3000, pitchDeg: 50 }).warnings[0], /Steep/);
});

test("balusters: 1000 mm between posts, 42 mm balusters", () => {
  // ceil((1000 − 125) / (42 + 125)) = ceil(5.24) = 6; gap (1000 − 252) / 7 = 106.86
  // first centre 106.86 + 21 = 127.9; last 127.86 + 5 × 148.86 = 872.1
  const b = C.balusters({ lengthMm: 1000, balusterWidthMm: 42 });
  assert.deepEqual([b.count, b.gapMm, b.centresMm[0], b.centresMm[5], b.warnings], [6, 106.9, 127.9, 872.1, []]);
  assert.equal(C.balusters({ lengthMm: 100, balusterWidthMm: 42 }).count, 0);
  assert.match(C.balusters({ lengthMm: 1000, balusterWidthMm: 42, maxGapMm: 150 }).warnings[0], /125 mm.*certifier/);
});

test("paint: 4 × 4 room, 2.4 high, 1 door, 1 window, ceiling", () => {
  // walls 16 × 2.4 = 38.4 − door 1.6728 − window 1.44 = 35.29; + ceiling 16 = 51.29
  // × 2 coats / 14 = 7.33 L → 2 × 4 L (8 L) beats 1 × 10 L
  const p = C.paint({ perimeterMm: 16000, heightMm: 2400, doors: 1, windows: 1, ceilingM2: 16 });
  assert.deepEqual([p.wallM2, p.areaM2, p.litres, p.tins4L, p.tins10L, p.litresBought], [35.3, 51.3, 7.3, 2, 0, 8]);
  // with prices, 1 × 10 L at $110 beats 2 × 4 L at $120
  const priced = C.paint({ perimeterMm: 16000, heightMm: 2400, doors: 1, windows: 1, ceilingM2: 16, price4L: 60, price10L: 110 });
  assert.deepEqual([priced.tins10L, priced.tins4L, priced.cost], [1, 0, 110]);
  // wall list: 3 × 2.4 + 5 × 2.4 = 19.2 m² × 2 / 14 = 2.74 L → 1 × 4 L
  assert.equal(C.paint({ walls: [{ lengthMm: 3000, heightMm: 2400 }, { lengthMm: 5000, heightMm: 2400 }] }).tins4L, 1);
  assert.match(C.paint({ walls: [{ lengthMm: 3000 }] }).error, /wall 1 height/);
  assert.match(C.paint({ perimeterMm: 2000, heightMm: 1000, doors: 2 }).error, /more than the wall/);
  // 11 L: 3 × 4 = 12 L beats 10 + 4 = 14 L
  assert.deepEqual(C.tinMix(11), { tins10L: 0, tins4L: 3, litresBought: 12 });
});

test("bricks and blocks: 10 × 2 m wall", () => {
  // brick cell 240 × 86 = 0.02064 m² → 48.45/m²; 20 m² → 968.99 → 969; +5% → 1018
  // mortar per brick (0.02064 − 0.01748) × 0.11 = 0.000348 m³ × 969 = 0.337 × 1.25 = 0.421
  const b = C.bricks({ lengthMm: 10000, heightMm: 2000 });
  assert.deepEqual([b.perM2, b.units, b.unitsWithWaste, b.mortarM3], [48.4, 969, 1018, 0.421]);
  // block cell 400 × 200 = 0.08 m² → 12.5/m² → 250
  assert.deepEqual([C.bricks({ unit: "block", lengthMm: 10000, heightMm: 2000 }).perM2, C.bricks({ unit: "block", lengthMm: 10000, heightMm: 2000 }).units], [12.5, 250]);
  assert.match(C.bricks({ unit: "stone", lengthMm: 1000, heightMm: 1000 }).error, /brick or block/);
  assert.match(C.bricks({ lengthMm: 1000, heightMm: 1000, openingsM2: 2 }).error, /openings/);
});

test("registry: every calc has a function and its required fields", () => {
  for (const c of C.CALCS) {
    assert.equal(typeof c.fn, "function", c.id);
    assert.ok(c.name && c.description && c.fields.length, c.id);
    const missing = c.fn({});
    assert.equal(missing.ok, false, c.id);
  }
});

test("registry: every calc runs on its defaults plus required sizes, and gives a headline", () => {
  const sizes = { lengthMm: 6000, widthMm: 4000, count: 4, steps: 3, totalRiseMm: 2700, runMm: 3000, riseMm: 1000, lengthMm: 2400, perimeterMm: 16000, heightMm: 2400, heightMm: 600, runMm: 6000, widthMm: 3000 };
  for (const calc of C.CALCS) {
    const inputs = Object.fromEntries(calc.fields.map((fl) => [fl.key, fl.default ?? sizes[fl.key]]).filter(([, v]) => v !== undefined));
    const r = C.runCalc(calc, inputs);
    assert.equal(r.ok, true, `${calc.id}: ${r.error}`);
    assert.ok(r.lines[0].length > 5, calc.id);
    assert.ok(calc.notes, `${calc.id} has an assumptions line`);
  }
});

test("summary and inputs text for saving", () => {
  const slab = C.findCalc("concreteSlab");
  const inputs = { lengthMm: 6000, widthMm: 4000, thicknessMm: 100, wastePct: 10 };
  assert.equal(C.summaryText(slab, inputs), "2.4 m³ — order 2.8 m³ · 291 × 20 kg bags · 2.64 m³ with waste");
  assert.equal(C.inputsText(slab, inputs), "Length 6,000 mm · Width 4,000 mm · Thickness 100 mm · Waste 10%");
  assert.equal(C.inputsText(C.findCalc("bricks"), { unit: "block", lengthMm: 5000 }), "Type Blocks · Wall length 5,000 mm");
  assert.equal(C.summaryText(slab, { lengthMm: 6000 }), ""); // incomplete → nothing to save
  const st = C.runCalc(C.findCalc("stairs"), { totalRiseMm: 2700 });
  assert.match(st.lines[0], /^15 risers of 180 mm/);
  assert.equal(st.table.rows.length, 14);
  assert.deepEqual(st.table.head, ["Tread", "Height (mm)", "From 1st riser (mm)"]);
});

test("wall framing: 3.6 m wall, 2400 high, 450 centres", () => {
  // 3600 / 450 = 8 bays → 9 studs; stud = 2400 − 3 × 45 = 2265; studs 20.385 lm; plates 3 × 3.6 = 10.8; noggins 3.6
  const r = C.wallFraming({ lengthMm: 3600 });
  assert.deepEqual([r.studs, r.studLengthMm, r.studLm, r.plateLm, r.nogginLm, r.totalLm], [9, 2265, 20.4, 10.8, 3.6, 34.8]);
  assert.match(C.wallFraming({ lengthMm: 3000, spacingMm: 900 }).warnings.join(), /AS 1684/);
  assert.equal(C.wallFraming({ lengthMm: 3000, heightMm: 100 }).ok, false);
});

test("even spacing: 3645 mm with 45 mm joists at 450 max", () => {
  // (3645 − 45) / 450 = 8 bays exactly → 9 pieces at 450 centres, 405 clear
  const r = C.spacing({ lengthMm: 3645 });
  assert.deepEqual([r.count, r.bays, r.centresMm, r.clearGapMm, r.marksMm.at(-1)], [9, 8, 450, 405, 3600]);
  // 4000: (4000 − 45) / 450 = 8.79 → 9 bays of 439.4
  assert.deepEqual([C.spacing({ lengthMm: 4000 }).count, C.spacing({ lengthMm: 4000 }).centresMm], [10, 439.4]);
  assert.equal(C.spacing({ lengthMm: 40 }).ok, false);
});

test("check square, tiles, fall", () => {
  assert.deepEqual([C.checkSquare({ lengthMm: 4000, widthMm: 3000 }).diagonalMm, C.checkSquare({ lengthMm: 4000, widthMm: 3000 }).threeFourFive], [5000, [3000, 4000, 5000]]);
  assert.equal(C.checkSquare({ lengthMm: 300, widthMm: 200 }).threeFourFive, null);
  // 3 × 2 = 6 m²; cell 0.603² = 0.363609 → 16.5 → 17 tiles; +10% = 18.7 → 19; 4 a box → 5 boxes
  const t = C.tiles({ lengthMm: 3000, widthMm: 2000, tilesPerBox: 4 });
  assert.deepEqual([t.areaM2, t.tiles, t.tilesWithWaste, t.boxes], [6, 17, 19, 5]);
  // 6 m at 1 in 60 = 100 mm; a typed fall wins over the grade
  assert.deepEqual([C.fall({ runMm: 6000, oneIn: 60 }).fallMm, C.fall({ runMm: 6000, oneIn: 60 }).percent], [100, 1.67]);
  assert.equal(C.fall({ runMm: 10000, oneIn: 100, fallMm: 50 }).oneIn, 200);
  assert.equal(C.fall({ runMm: 10000 }).ok, false);
});

test("paling fence, sleeper wall, bulk fill", () => {
  // 12 m / 2.4 = 5 bays → 6 posts; rails 3 × 12 = 36 lm; palings 12000 / 100 = 120; holes 6 × π × 0.15² × 0.6 = 0.254 m³ → 28 bags
  const f = C.fencing({ lengthMm: 12000 });
  assert.deepEqual([f.posts, f.bays, f.bayMm, f.postLengthMm, f.railLm, f.palings, f.concreteM3, f.premixBags], [6, 5, 2400, 2400, 36, 120, 0.254, 28]);
  assert.match(C.fencing({ lengthMm: 5000, heightMm: 2100 }).warnings.join(), /council/);
  // 4.8 m × 600 high: 2 bays × 3 rows = 6 sleepers, 3 posts 1200 long; holes 3 × π × 0.225² × 0.6 = 0.29 m³
  const w = C.retainingWall({ lengthMm: 4800, heightMm: 600 });
  assert.deepEqual([w.sleepers, w.posts, w.rows, w.postLengthMm, w.concreteM3, w.warnings], [6, 3, 3, 1200, 0.29, []]);
  assert.match(C.retainingWall({ lengthMm: 4800, heightMm: 1200 }).warnings.join(), /engineer/);
  // 5 × 4 × 0.1 = 2 m³; +10% = 2.2; gravel 1.6 t/m³ → 3.5 t
  const b = C.bulkFill({ lengthMm: 5000, widthMm: 4000, depthMm: 100, material: "gravel" });
  assert.deepEqual([b.m3, b.m3WithExtra, b.tonnes], [2, 2.2, 3.5]);
  assert.equal(C.bulkFill({ lengthMm: 5000, widthMm: 4000, depthMm: 100, material: "lava" }).ok, false);
});

test("calcs saved in metres before the switch open as mm", () => {
  assert.deepEqual(C.toMm({ lengthM: 6, widthM: 4.5, thicknessMm: 100, unit: "block" }), { lengthMm: 6000, widthMm: 4500, thicknessMm: 100, unit: "block" });
});
