// The free "try before you buy" demo. Open the app with ?demo on the address: sample jobs, no sign-in,
// its own storage box on the phone (never mixed with a buyer's real data), and only a few calcs unlocked.
import { serialToYmd, ymdToSerial } from "./logic.js";

export const DEMO = new URLSearchParams(globalThis.location?.search || "").has("demo");
export const DEMO_CALCS = ["concreteSlab", "stairs", "wallFraming", "paint"];
export const calcLocked = (id, demo = DEMO) => demo && !DEMO_CALCS.includes(id);
export const HOUSE_PHOTO = "demo-house";

/** Sample jobs dated around today, so the demo never looks stale. */
export function demoDoc(today) {
  const day = (n) => serialToYmd(ymdToSerial(today) + n);
  const [a, b, c] = ["demo-job-a", "demo-job-b", "demo-job-c"];
  return {
    v: 1, savedAt: 0, profile: { name: "Dave Example", email: "" }, currentJobId: a, calcs: [],
    jobs: [
      { id: a, name: "Ashgrove reno", client: "J. Citizen", address: "12 Example St, Ashgrove", startDate: day(-28), photos: [HOUSE_PHOTO] },
      { id: b, name: "Paddington deck", client: "S. Sample", address: "4 Sample Tce, Paddington", startDate: day(-18), photos: [] },
      { id: c, name: "Carindale bathroom", client: "A. Nother", address: "3 Banksia Ct, Carindale", startDate: day(-60), finishedAt: day(-21), photos: [] },
    ],
    diary: [
      { id: "demo-d1", jobId: a, date: day(-4), weather: "Hot", who: "Dave, Mick", work: "Wall sheeting kitchen side, tiler measured up", hoursLost: 0, variation: false, photos: [] },
      { id: "demo-d2", jobId: a, date: day(-5), weather: "Showers", who: "Dave, Mick", work: "Slab edge forms, plumber rough-in", hoursLost: 1.5, delays: "Rain from 1 pm", instructions: "Client wants a second power point at the island bench", variation: true, photos: [] },
      { id: "demo-d3", jobId: a, date: day(-6), weather: "Fine", who: "Dave", work: "Frame up rear extension, lintels in", hoursLost: 0, variation: false, photos: [] },
      { id: "demo-d4", jobId: b, date: day(-3), weather: "Fine", who: "Dave", work: "Set out posts, dug six holes", hoursLost: 0, variation: false, photos: [] },
    ],
    defects: [
      { id: "demo-x1", jobId: a, no: 1, room: "Kitchen", what: "Chipped benchtop edge near sink", who: "Stone guy", foundOn: day(-12), fixBy: day(-8), status: "Open", fixedOn: "", photos: [] },
      { id: "demo-x2", jobId: a, no: 2, room: "Bathroom", what: "Grout gap at shower hob", who: "Tiler", foundOn: day(-6), fixBy: day(11), status: "Open", fixedOn: "", photos: [] },
      { id: "demo-x3", jobId: a, no: 3, room: "Hallway", what: "Door binds on frame", who: "Dave", foundOn: day(-9), fixBy: day(-3), status: "Fixed", fixedOn: day(-5), photos: [] },
      { id: "demo-x4", jobId: a, no: 4, room: "Laundry", what: "Missing skirting piece", who: "Dave", foundOn: day(-14), fixBy: day(-9), status: "Signed off", fixedOn: day(-10), photos: [] },
      { id: "demo-x5", jobId: b, no: 1, room: "Deck", what: "Split board at the top step", who: "Dave", foundOn: day(-2), fixBy: day(5), status: "Open", fixedOn: "", photos: [] },
    ],
    ute: { vehicle: "Hilux SR 2019, 123ABC", startDate: day(-30), startOdo: 84210 },
    trips: [
      { id: "demo-t1", date: day(-6), odoStart: 84380, odoEnd: 84406, where: "Bunnings Alderley", why: "Pick up materials" },
      { id: "demo-t2", date: day(-5), odoStart: 84446, odoEnd: 84469, where: "12 Example St, Ashgrove", why: "Work on job" },
    ],
    receipts: [
      { id: "demo-r1", date: day(-6), supplier: "Bunnings Alderley", amount: 486.4, category: "Materials", hasGst: true, whatFor: "Framing timber", photos: [] },
      { id: "demo-r2", date: day(-5), supplier: "Servo Ashgrove", amount: 92.5, category: "Fuel", hasGst: true, whatFor: "Diesel", photos: [] },
      { id: "demo-r3", date: day(-3), supplier: "Tile shop", amount: 482, category: "Materials", hasGst: true, whatFor: "Bathroom floor tiles", photos: [] },
    ],
  };
}

/** A simple drawn house, so the sample job shows what a job photo looks like. No real address or photo is used. */
export function drawHouse() {
  const c = Object.assign(document.createElement("canvas"), { width: 1200, height: 800 });
  const x = c.getContext("2d");
  const box = (fill, ...r) => { x.fillStyle = fill; x.fillRect(...r); };
  box("#A9CBDD", 0, 0, 1200, 800); box("#7FA06B", 0, 640, 1200, 160); box("#EADDB8", 300, 360, 600, 300);
  x.fillStyle = "#5A6B7A"; x.beginPath(); x.moveTo(240, 370); x.lineTo(600, 150); x.lineTo(960, 370); x.fill();
  box("#26384A", 540, 480, 120, 180); box("#F6F3EA", 360, 440, 130, 110); box("#F6F3EA", 710, 440, 130, 110);
  return new Promise((resolve) => c.toBlob(resolve, "image/jpeg", 0.85));
}
