import { expect, test } from "bun:test";
import { cameraFrame, setHomePose } from "../src/camera";
import { defaultSettings, presets } from "../src/settings";
import { type BodyView, bodyView } from "../src/system/our-side";
import { SOLAR_BODIES, solarBody } from "../src/system/solar";
import { bodyDisc, discBehind } from "../src/targeting";

// The Moon's and the Sun's discs drawn by rays of their own (main.ts skyDiscsNow): not behind the world that hides them. Seen on
// 31 Dec 2026 on kerr-mini: a sharp square of 16 px on the Himalaya and on the Blue Marble, where the Moon stood behind the Earth.

const disc = (id: string, pose: BodyView, time: number, by: string) => {
  const s = { ...defaultSettings(), ...presets["game:world"], ship: false } as ReturnType<typeof defaultSettings>;
  const v = bodyView(time, pose);
  setHomePose(s, v.X, v.fwd, v.up, v.vel);
  const cam = cameraFrame(s);
  const d = bodyDisc(s, cam, id as "moon", time)!,
    w = bodyDisc(s, cam, by as "earth", time)!;
  const gap = (Math.acos(d.look[0] * w.look[0] + d.look[1] * w.look[1] + d.look[2] * w.look[2]) * 180) / Math.PI;
  return { hidden: discBehind(d, w, solarBody(by)!.surface === "gas"), gap, up: gap - (w.radius * 180) / Math.PI };
};
const of = (name: string) => ({ pose: presets[name]!.pose as BodyView, time: presets[name]!.time! });

test("the Moon behind the Earth: the two views where its square was seen", () => {
  for (const n of ["Earth: the Himalaya from orbit", "Earth: the Blue Marble"]) {
    const { pose, time } = of(n);
    expect(disc("moon", pose, time, "earth")).toMatchObject({ hidden: true });
  }
});

test("(the witness) a disc in the sky is never taken as hidden: over the ground, over the Earth's edge", () => {
  for (const [n, id] of [
    ["Earth: sunset from orbit", "sun"],
    ["Earth: sunset over the Andes", "sun"],
    ["Earth: full Moon rising over the Andes", "moon"],
    ["Earth: crescent Moon at dusk over the Alps", "moon"],
    ["Earth: first quarter over the Andes", "moon"],
  ] as const) {
    const { pose, time } = of(n);
    expect(`${n}: ${disc(id, pose, time, "earth").hidden}`).toBe(`${n}: false`);
  }
});

test("all round an orbit: hidden only where it is under the world's edge, and nearly wherever it is", () => {
  const { time } = of("Earth: the Blue Marble");
  let hidden = 0,
    missed = 0;
  for (let lon = -180; lon < 180; lon += 3) {
    const d = disc("sun", { at: [0, lon], altKm: 400, look: "earth" }, time, "earth");
    if (d.hidden) hidden++, expect(d.up).toBeLessThan(-0.26);
    else if (d.up < -4) missed++;
  }
  expect(hidden).toBeGreaterThan(20);
  expect(missed).toBe(0);
});

test("asked of every world (main.ts, 4 times a second)", () => {
  const { pose, time } = of("Earth: the Himalaya from orbit");
  const s = { ...defaultSettings(), ...presets["game:world"], ship: false } as ReturnType<typeof defaultSettings>;
  const v = bodyView(time, pose);
  setHomePose(s, v.X, v.fwd, v.up, v.vel);
  const cam = cameraFrame(s);
  const once = (k: number) => SOLAR_BODIES.map((b) => bodyDisc(s, cam, b.id as "moon", time + k * 1e-6));
  for (let k = 0; k < 200; k++) once(k);
  // (the best of ten runs: the code's own time, not the machine's load — 2.3 ms among the full suite, 31 Dec 2026)
  let ms = Infinity;
  for (let run = 0; run < 10; run++) {
    const t0 = performance.now();
    for (let k = 0; k < 20; k++) once(200 + 20 * run + k);
    ms = Math.min(ms, (performance.now() - t0) / 20);
  }
  console.log(`  ${SOLAR_BODIES.length} worlds: ${ms.toFixed(3)} ms`);
  expect(ms).toBeLessThan(10);
});
