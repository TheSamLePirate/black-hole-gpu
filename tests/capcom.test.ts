import { expect, test } from "bun:test";
import { Capcom, type CapcomInput } from "../src/game/capcom";

// PLAN-TARS T3: mission control — its lines on the flight's moments, read from the flight's state; Houston
// after the light's delay (none past a minute), silent through the plasma's blackout and on Gargantua's side.

const base: CapcomInput = {
  now: 0,
  side: "ours",
  stage: "orbit",
  mode: "flight",
  callsign: "Ranger",
  height: 3,
  orbit: { apKm: 410, peKm: 395 },
  entry: null,
  site: null,
  final: null,
  plasma: 0,
  stopped: false,
  docked: false,
  grade: null,
  failed: false,
  lightS: 0,
  warp: 1,
};

/** A flight, frame by frame: the lines said (their ids, speakers and when they arrive). */
function fly(frames: Partial<CapcomInput>[]) {
  const c = new Capcom();
  const out: { id: string; speaker: string; at: number; text: string }[] = [];
  frames.forEach((f, k) => {
    for (const x of c.update({ ...base, now: k * 100, ...f }))
      out.push({ id: x.line.id!, speaker: x.line.speaker, at: x.at, text: x.line.text });
  });
  return { c, out };
}

test("a drone: neither Houston nor the tower — its set-down read as a lift-off said nothing (e2e drone-model, 10 Dec)", () => {
  const frames: Partial<CapcomInput>[] = [
    { mode: "landed", stage: "ground" },
    { mode: "flight", stage: "air" },
    { stage: "orbit", lightS: 0.002 },
  ];
  // (the positive witness: the same moments with a craft of the game said)
  expect(fly(frames).out.map((x) => x.id)).toEqual(["liftoff", "orbit"]);
  expect(fly(frames.map((f) => ({ ...f, drone: true }))).out).toEqual([]);
  // (a drone flown between two frames of another craft: no lift-off straddling the switch)
  expect(fly([{ mode: "landed", stage: "ground" }, { drone: true }, { mode: "flight", stage: "air" }]).out).toEqual([]);
});

test("a landing that skips on its wheels: no lift-off said; once stopped, the next one is (the Shuttle at Kennedy, 26 Dec 2026)", () => {
  const down: Partial<CapcomInput>[] = [
    { mode: "flight", stage: "air" },
    { mode: "landed", stage: "ground" },
    { mode: "flight", stage: "air" },
    { mode: "landed", stage: "ground" },
  ];
  expect(fly(down).out).toEqual([]);
  const again: Partial<CapcomInput>[] = [
    { mode: "landed", stage: "ground", stopped: true },
    { mode: "flight", stage: "air" },
  ];
  expect(fly([...down, ...again]).out.map((x) => x.id)).toEqual(["liftoff"]);
  // (stopped, then put 80 km out on its glide)
  expect(fly([again[0]!, { ...again[1]!, entry: "glide" }]).out).toEqual([]);
});

test("put on orbit, or in the air, from the ground: no lift-off said — it went up by itself or it did not (28 Dec 2026)", () => {
  const ground: Partial<CapcomInput> = { mode: "landed", stage: "ground", height: 0, stopped: true };
  expect(fly([ground, { height: null }, { height: null }]).out).toEqual([]);
  expect(fly([ground, { height: 340_000 }]).out).toEqual([]);
  expect(fly([ground, { stage: "air", height: 1000 }, { stage: "air", height: 1200 }]).out).toEqual([]);
  // (the witness: off the ground, then climbing; and with the time ten times faster, higher at the first frame seen)
  expect(fly([ground, { stage: "air", height: 2 }, { stage: "air", height: 900 }]).out.map((x) => x.id)).toEqual(["liftoff"]);
  expect(fly([ground, { stage: "air", height: 900, warp: 10 }]).out.map((x) => x.id)).toEqual(["liftoff"]);
});

test("down on its engines: no wheels said to the Lander (29 Dec 2026)", () => {
  const down: Partial<CapcomInput> = { mode: "landed", stage: "ground", callsign: "Lander", stopped: true, grade: "A", height: 0 };
  const flown: Partial<CapcomInput> = { stage: "approach", callsign: "Lander" };
  expect(fly([flown, { ...down, legs: true }]).out.map((x) => x.text)).toEqual(["Lander, Houston. Contact, engines stopped. Textbook."]);
  // (the witness: on a runway, the wheels)
  expect(fly([flown, down]).out.map((x) => x.text)).toEqual(["Lander, Houston. Wheels stop. Textbook."]);
});

test("lift-off, a good orbit, the escape: Houston's, with the light's delay", () => {
  const { out } = fly([
    { mode: "landed", stage: "ground" },
    { mode: "flight", stage: "air" },
    { stage: "air" },
    { stage: "orbit", lightS: 0.002 },
    { stage: "escape", lightS: 1.3 },
  ]);
  expect(out.map((x) => x.id)).toEqual(["liftoff", "orbit", "escape"]);
  expect(out[1]!.text).toBe("Ranger, Houston. Good orbit: 410 by 395 kilometres.");
  // (from the Moon's distance, 1.3 s late)
  expect(out[2]!.at - 400).toBeCloseTo(1300, 6);
});

test("the craft left, or another taken: neither the lines on their way nor a moment astride the two (29 Dec 2026)", () => {
  const ids = (frames: (Partial<CapcomInput> | null)[]) => {
    const c = new Capcom();
    return frames.flatMap((f, k) => c.hear(f && { ...base, now: k * 1000, ...f }).map((x) => x.id));
  };
  // (the witness: the same craft all along hears both, the second three seconds late)
  const orbit = { stage: "orbit" },
    away = { stage: "escape", lightS: 3 };
  expect(ids([{ stage: "air" }, orbit, away, away, away, away])).toEqual(["orbit", "escape"]);
  expect(ids([{ stage: "air" }, orbit, null, away, away, away, away])).toEqual(["orbit"]);
  expect(ids([{ stage: "air" }, orbit, away, null, away, away, away])).toEqual(["orbit"]);
  const other = { ...away, callsign: "Lander" };
  expect(ids([{ stage: "air" }, orbit, other, other, other, other])).toEqual(["orbit"]);
  expect(ids([{ stage: "air" }, orbit, away, other, other, other, other])).toEqual(["orbit"]);
});

test("the blackout: warned as it begins, silent in it, 'how do you read' after — what was said meanwhile after that", () => {
  const { out, c } = fly([
    { stage: "entry", entry: "entry", plasma: 0 },
    { stage: "entry", entry: "entry", plasma: 0.2 },
    { stage: "entry", entry: "entry", plasma: 0.6 },
    { stage: "entry", entry: "entry", plasma: 0.7, docked: false, failed: false, mode: "flight" },
    { stage: "entry", entry: "entry", plasma: 0.8, docked: true },
    { stage: "entry", entry: "entry", plasma: 0.1, docked: true },
  ]);
  expect(c.blackout).toBe(false);
  expect(out.map((x) => x.id)).toEqual(["los-warn", "aos", "dock"]);
  // (the line held in the blackout: on its way 4 s after it ends, behind the call)
  expect(out[2]!.at).toBeGreaterThanOrEqual(500 + 4000);
});

test("the tower on the final: the runway and the wind, at once; the wheels stopped: a word on the grade", () => {
  const { out } = fly([
    { stage: "approach", entry: "glide", site: "Edwards Air Force Base", final: null },
    { stage: "approach", entry: "glide", site: "Edwards Air Force Base", final: { rwy: 220, wind: { from: 235, u10: 5 } } },
    { stage: "approach", entry: "glide", site: "Edwards Air Force Base", final: { rwy: 220, wind: null } },
    { mode: "landed", stage: "ground", stopped: false, grade: null, site: "Edwards Air Force Base" },
    { mode: "landed", stage: "ground", stopped: true, grade: "A", site: "Edwards Air Force Base" },
    { mode: "landed", stage: "ground", stopped: true, grade: "A", site: "Edwards Air Force Base" },
  ]);
  expect(out.map((x) => [x.id, x.speaker])).toEqual([
    ["cleared", "tower"],
    ["wheels", "mission"],
  ]);
  // (metric by default: the wind in metres a second)
  expect(out[0]!.text).toBe("Ranger, Edwards Air Force Base tower. Runway 22, wind 240 at 5 metres a second, cleared to land.");
  expect(out[1]!.text).toBe("Ranger, Houston. Wheels stop. Textbook.");
  // (imperial: in knots)
  const imp = fly([
    { stage: "approach", entry: "glide", site: "Edwards Air Force Base", final: null, units: "imperial" },
    {
      stage: "approach",
      entry: "glide",
      site: "Edwards Air Force Base",
      final: { rwy: 220, wind: { from: 235, u10: 5 } },
      units: "imperial",
    },
  ]);
  expect(imp.out[0]!.text).toBe("Ranger, Edwards Air Force Base tower. Runway 22, wind 240 at 10 knots, cleared to land.");
});

test("Gargantua's side: the signal lost going in, nothing from Houston there, found again coming home", () => {
  const { out } = fly([
    { side: "ours" },
    { side: "throat" },
    { side: "gargantua", stage: "kerr", docked: true },
    { side: "gargantua", stage: "kerr", failed: true },
    { side: "ours", stage: "orbit" },
  ]);
  expect(out.map((x) => x.id)).toEqual(["lost", "home"]);
});

test("too far for the radio: Mars's 12 minutes at real time — nothing from Houston; docking said near", () => {
  expect(fly([{ lightS: 720 }, { lightS: 720, docked: true }]).out).toEqual([]);
  expect(fly([{}, { docked: true }, { docked: false }]).out.map((x) => x.id)).toEqual(["dock", "undock"]);
});
