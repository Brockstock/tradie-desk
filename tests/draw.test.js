import { test } from "node:test";
import assert from "node:assert/strict";
import { CALCS, withDefaults } from "../calc.js";
import { drawCalc } from "../calc-draw.js";

// A sensible job for every calc, plus an awkward one (huge, tiny, lopsided) to catch broken shapes.
const SAMPLES = {
  concreteSlab: [{ lengthMm: 6000, widthMm: 4000 }, { lengthMm: 40000, widthMm: 300 }], concreteFooting: [{ lengthMm: 10000 }, { lengthMm: 500, widthMm: 900, depthMm: 100 }],
  concretePiers: [{ count: 4 }, { count: 60 }, { count: 1 }], concreteSteps: [{ steps: 3 }, { steps: 1, landingMm: 1200 }],
  stairs: [{ totalRiseMm: 2700 }, { totalRiseMm: 300 }], decking: [{ lengthMm: 6000, widthMm: 4000 }, { lengthMm: 30000, widthMm: 1000 }],
  roofPitch: [{ runMm: 4000, riseMm: 1500 }, { runMm: 4000, pitchDeg: 60, eaveOverhangMm: 0 }], balusters: [{ lengthMm: 2400 }, { lengthMm: 100 }, { lengthMm: 12000 }],
  paint: [{ perimeterMm: 14000 }, { perimeterMm: 60000, doors: 9, windows: 9 }], bricks: [{ lengthMm: 6000, heightMm: 2400 }, { lengthMm: 30000, heightMm: 400, unit: "block" }],
  wallFraming: [{ lengthMm: 3600 }, { lengthMm: 20000, nogginRows: 0 }], spacing: [{ lengthMm: 3645 }, { lengthMm: 30000 }, { lengthMm: 100 }],
  checkSquare: [{ lengthMm: 4000, widthMm: 3000 }], tiles: [{ lengthMm: 3000, widthMm: 2000 }, { lengthMm: 20000, widthMm: 15000, tileLMm: 100, tileWMm: 100 }],
  fencing: [{ lengthMm: 12000 }, { lengthMm: 200000 }, { lengthMm: 1000 }], retainingWall: [{ lengthMm: 4800, heightMm: 600 }, { lengthMm: 2000, heightMm: 150 }],
  bulkFill: [{ lengthMm: 5000, widthMm: 4000 }], fall: [{ runMm: 6000 }, { runMm: 6000, fallMm: 900 }],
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
