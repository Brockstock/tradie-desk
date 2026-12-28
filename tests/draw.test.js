import { test } from "node:test";
import assert from "node:assert/strict";
import { CALCS, withDefaults } from "../calc.js";
import { drawCalc } from "../calc-draw.js";

// A sensible job for every calc, plus an awkward one (huge, tiny, lopsided) to catch broken shapes.
const SAMPLES = {
  concreteSlab: [{ lengthM: 6, widthM: 4 }, { lengthM: 40, widthM: 0.3 }], concreteFooting: [{ lengthM: 10 }, { lengthM: 0.5, widthMm: 900, depthMm: 100 }],
  concretePiers: [{ count: 4 }, { count: 60 }, { count: 1 }], concreteSteps: [{ steps: 3 }, { steps: 1, landingMm: 1200 }],
  stairs: [{ totalRiseMm: 2700 }, { totalRiseMm: 300 }], decking: [{ lengthM: 6, widthM: 4 }, { lengthM: 30, widthM: 1 }],
  roofPitch: [{ runMm: 4000, riseMm: 1500 }, { runMm: 4000, pitchDeg: 60, eaveOverhangMm: 0 }], balusters: [{ lengthMm: 2400 }, { lengthMm: 100 }, { lengthMm: 12000 }],
  paint: [{ perimeterM: 14 }, { perimeterM: 60, doors: 9, windows: 9 }], bricks: [{ lengthM: 6, heightM: 2.4 }, { lengthM: 30, heightM: 0.4, unit: "block" }],
  wallFraming: [{ lengthM: 3.6 }, { lengthM: 20, nogginRows: 0 }], spacing: [{ lengthMm: 3645 }, { lengthMm: 30000 }, { lengthMm: 100 }],
  checkSquare: [{ lengthMm: 4000, widthMm: 3000 }], tiles: [{ lengthM: 3, widthM: 2 }, { lengthM: 20, widthM: 15, tileLMm: 100, tileWMm: 100 }],
  fencing: [{ lengthM: 12 }, { lengthM: 200 }, { lengthM: 1 }], retainingWall: [{ lengthM: 4.8, heightMm: 600 }, { lengthM: 2, heightMm: 150 }],
  bulkFill: [{ lengthM: 5, widthM: 4 }], fall: [{ runM: 6 }, { runM: 6, fallMm: 900 }],
};

test("every calc has a drawing that holds up for normal and awkward sizes", () => {
  for (const calc of CALCS) {
    assert.ok(SAMPLES[calc.id], `no sample for ${calc.id}`);
    for (const inputs of SAMPLES[calc.id]) {
      const v = withDefaults(calc, inputs);
      const r = calc.fn(v);
      assert.equal(r.ok, true, `${calc.id} ${JSON.stringify(inputs)}: ${r.error}`);
      const svg = drawCalc(calc.id, v, r);
      assert.match(svg, /^<svg class="dg"/, `${calc.id} ${JSON.stringify(inputs)} drew nothing`);
      assert.doesNotMatch(svg, /="-\d/, `${calc.id} ${JSON.stringify(inputs)} has a negative size`);
    }
  }
});

test("no drawing when the calc has no answer", () => {
  assert.equal(drawCalc("concreteSlab", {}, { ok: false, error: "x" }), "");
  assert.equal(drawCalc("nope", {}, { ok: true }), "");
});
