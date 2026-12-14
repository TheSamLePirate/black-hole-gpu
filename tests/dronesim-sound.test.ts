// PLAN-DRONE-SIM-AAA DS9: the flown drone's sound. Its voice (audio/drone-voice.ts) — the blade-passing frequency B·ω/2π, the
// windings' p·ω/2π, levels growing with the rotor's speed, a chipped prop's once-a-turn beat, a broken one's free whine —, read
// from the real flight in the game (controller/droneflight.ts droneSound: its rotors, its strikes heard once), and handed by the
// sound director to the engine with the rocket's synthesis silenced (audio/director.ts).
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { DRONE_ACOUSTICS, droneVoice, mainBpf } from "../src/audio/drone-voice";
import { hoverOmegaOf } from "../src/controller/droneflight";
import { droneApi } from "../src/drone/api";
import { AIRFRAME_PRESETS, FPV5_FREESTYLE, PHOTO_720, WHOOP_65 } from "../src/drone/presets";
import { ourGroundPose } from "../src/game/place";
import { defaultSettings } from "../src/settings";
import { setGroundRelief } from "../src/system/our-surface";
import { flight, resetFlights } from "./helpers/flight";

afterEach(() => resetFlights());
// (the engine's module makes its engine on import: a page's document stood in for, taken back after — as audio-engine-life)
const G = globalThis as unknown as Record<string, unknown>;
const stood = ["document", "addEventListener"].filter((k) => G[k] === undefined);
afterAll(() => {
  setGroundRelief("earth", null);
  for (const k of stood) delete G[k];
});

const TAU = 2 * Math.PI;
const five = (omega: number[], o: Partial<{ health: number[]; wash: number[] }> = {}) =>
  droneVoice({
    omega,
    health: o.health ?? [1, 1, 1, 1],
    wash: o.wash ?? [0, 0, 0, 0],
    id: FPV5_FREESTYLE.id,
    diameter: FPV5_FREESTYLE.prop.diameter,
    hoverOmega: hoverOmegaOf(FPV5_FREESTYLE),
  });

describe("the voice (audio/drone-voice.ts)", () => {
  test("its frequencies are the rotor's: the 5″ at hover — 175 turns/s, its three blades 524 Hz, its 7 pole pairs 1 222 Hz", () => {
    const h = hoverOmegaOf(FPV5_FREESTYLE);
    expect(h).toBeCloseTo(1097, 0);
    const [v] = five([h, h, h, h]);
    expect(v!.revHz).toBeCloseTo(h / TAU, 9);
    expect(v!.bpfHz).toBeCloseTo((3 * h) / TAU, 9);
    expect(v!.motorHz).toBeCloseTo((7 * h) / TAU, 9);
    expect(v!.noiseHz).toBeCloseTo((2.5 * 3 * h) / TAU, 9);
    // (at its hover, the 5″'s levels are the reference: 1)
    expect(v!.tone).toBeCloseTo(1, 6);
    expect(v!.noise).toBeCloseTo(1, 6);
    expect(v!.whine).toBeCloseTo(0.12, 6);
    expect(v!.wobble).toBe(0);
  });
  test("louder with the speed: the tone as its square, the broadband to the 2.5, the whine linearly (bounded at 2×); still: silent", () => {
    const h = hoverOmegaOf(FPV5_FREESTYLE);
    const [a, b, c, d] = five([h, 2 * h, 0.5 * h, 0]);
    expect(b!.tone / a!.tone).toBeCloseTo(4, 6);
    expect(b!.noise / a!.noise).toBeCloseTo(2 ** 2.5, 6);
    expect(b!.whine / a!.whine).toBeCloseTo(2, 6);
    expect(c!.tone).toBeCloseTo(0.25, 6);
    expect(five([3 * h])[0]!.whine).toBeCloseTo(0.24, 6);
    expect([d!.tone, d!.noise, d!.whine, d!.bpfHz]).toEqual([0, 0, 0, 0]);
    expect(five([-50])[0]!.revHz).toBe(0);
  });
  test("a chipped prop beats once a turn and sounds weaker; a broken one: no blade tone, its motor's whine freer", () => {
    const h = hoverOmegaOf(FPV5_FREESTYLE);
    const [whole, chipped, broken] = five([h, h, h], { health: [1, 0.6, 0] });
    expect(chipped!.wobble).toBeCloseTo(0.6, 9);
    expect(chipped!.tone).toBeCloseTo(0.6, 9);
    expect(chipped!.noise).toBeCloseTo(0.6, 9);
    expect([broken!.tone, broken!.noise, broken!.wobble]).toEqual([0, 0, 0]);
    expect(broken!.whine).toBeCloseTo(whole!.whine * 1.6, 9);
    expect(five([h], { health: [0.9] })[0]!.wobble).toBeCloseTo(0.15, 9);
    expect(five([h], { health: [0.1] })[0]!.wobble).toBe(1);
  });
  test("the propwash roughens the broadband: × (1 + 4 × its noise)", () => {
    const h = hoverOmegaOf(FPV5_FREESTYLE);
    const [calm, washed] = five([h, h], { wash: [0, 0.1] });
    expect(washed!.noise / calm!.noise).toBeCloseTo(1.4, 9);
    expect(washed!.tone).toBeCloseTo(calm!.tone, 9);
  });
  test("each family its blades and poles; levels by its tip speed: a whoop's buzz high (1.29 kHz) and quieter, a photo drone's two blades", () => {
    for (const af of AIRFRAME_PRESETS) expect(DRONE_ACOUSTICS[af.id]).toBeDefined();
    const w = droneVoice({
      omega: [hoverOmegaOf(WHOOP_65)],
      health: [1],
      wash: [0],
      id: WHOOP_65.id,
      diameter: WHOOP_65.prop.diameter,
      hoverOmega: hoverOmegaOf(WHOOP_65),
    })[0]!;
    expect(w.bpfHz).toBeCloseTo((3 * 2697) / TAU, -1);
    expect(w.motorHz / w.revHz).toBeCloseTo(6, 9);
    const tip = (hoverOmegaOf(WHOOP_65) * 0.0155) / (hoverOmegaOf(FPV5_FREESTYLE) * 0.0635);
    expect(w.tone).toBeCloseTo(tip ** 3, 6);
    expect(w.tone).toBeLessThan(0.3);
    const p = droneVoice({
      omega: [hoverOmegaOf(PHOTO_720)],
      health: [1],
      wash: [0],
      id: PHOTO_720.id,
      diameter: PHOTO_720.prop.diameter,
      hoverOmega: hoverOmegaOf(PHOTO_720),
    })[0]!;
    expect(p.bpfHz / p.revHz).toBeCloseTo(2, 9);
    // (an unknown airframe: three blades, seven pairs)
    const u = droneVoice({ omega: [100], health: [1], wash: [0], id: "?", diameter: 0.1, hoverOmega: 100 })[0]!;
    expect(u.bpfHz / u.revHz).toBeCloseTo(3, 9);
    expect(u.motorHz / u.revHz).toBeCloseTo(7, 9);
  });
  test("the buzz one hears: the loudest rotor's blade rate", () => {
    const h = hoverOmegaOf(FPV5_FREESTYLE);
    const v = five([h, 1.3 * h, 0.9 * h, h]);
    expect(mainBpf(v)).toBeCloseTo((3 * 1.3 * h) / TAU, 9);
    expect(mainBpf([])).toBe(0);
  });
});

/** a 5″ taken at Edwards and armed */
function flown() {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.s.wind = 0;
  run.c.onJetStart = () => {};
  run.fly(0.2);
  const d = droneApi(run.c);
  d.fly();
  run.fly(5.5);
  run.c.droneArm(true);
  run.fly(0.3);
  return { run, d, R: run.c.droneRun! };
}

describe("in the game (droneSound)", () => {
  test("its rotors as they turn: armed at idle a low buzz, the throttle up a higher, louder one; parked: silent", () => {
    const { run } = flown();
    const idle = run.c.droneSound()!;
    expect(idle.rotors).toHaveLength(4);
    const R = run.c.droneRun!;
    expect(idle.rotors[0]!.revHz).toBeCloseTo(R.flight.state.rotor[0]! / TAU, 6);
    run.c.pilot.throttle = 0.6;
    run.fly(0.5);
    const up = run.c.droneSound()!;
    expect(mainBpf(up.rotors)).toBeGreaterThan(mainBpf(idle.rotors) * 1.5);
    expect(up.rotors[0]!.tone).toBeGreaterThan(idle.rotors[0]!.tone);
    // (another craft taken: the drone parked, silent)
    run.c.s.vessel = "f35";
    run.fly(0.3);
    expect(run.c.droneSound()).toBe(null);
  });
  test("a strike heard once: the last one's material and speed, then none until the next", () => {
    const { run, R } = flown();
    expect(run.c.droneSound()!.hit).toBe(null);
    const H = R.flight.hits as { count: number; last: unknown };
    H.count++;
    H.last = { mat: "wood", speed: 6, prop: 1, result: "chipped" };
    expect(run.c.droneSound()!.hit).toEqual({ mat: "wood", speed: 6 });
    expect(run.c.droneSound()!.hit).toBe(null);
    // (a relaunch clears the strikes: none heard from the record it cleared)
    H.count = 0;
    H.last = null;
    expect(run.c.droneSound()!.hit).toBe(null);
  });
});

describe("the sound director (audio/director.ts)", () => {
  test("hands the drone's rotors to the engine, the rocket's throttle silenced; a strike played once, not paused", async () => {
    G.document ??= { hidden: false, addEventListener: () => {} };
    G.addEventListener ??= () => {};
    const { sound } = await import("../src/audio/engine");
    const { SoundDirector } = await import("../src/audio/director");
    const got: { drone: unknown; throttle: number }[] = [];
    const hits: [string, number][] = [];
    const up = sound.update.bind(sound);
    const hit = sound.droneHit.bind(sound);
    sound.update = (s) => {
      got.push({ drone: s.drone, throttle: s.throttle });
    };
    sound.droneHit = (m, v) => {
      hits.push([m, v]);
    };
    try {
      const D = new SoundDirector({ ...defaultSettings(), sound: true });
      const rotors = five([1000, 1000, 1000, 1000]);
      const fired = { throttle: 0.9, rcs: 0.5, rcsSide: 0, turn: 0, yaw: 0, at: performance.now() };
      const base = { live: true, info: null, status: null, fired };
      D.update(1 / 60, { ...base, flying: true, drone: { rotors, hit: { mat: "concrete", speed: 7 } } });
      expect(got.at(-1)!.drone).toBe(rotors);
      // (the pilot's fired throttle — the drone's own — not a rocket's)
      expect(got.at(-1)!.throttle).toBe(0);
      expect(hits).toEqual([["concrete", 7]]);
      // (paused: the strike not played; not flying: no drone heard)
      D.update(1 / 60, { ...base, live: false, flying: true, drone: { rotors, hit: { mat: "wood", speed: 3 } } });
      expect(hits).toHaveLength(1);
      D.update(1 / 60, { ...base, flying: false, drone: { rotors, hit: null } });
      expect(got.at(-1)!.drone).toBe(null);
      // (a rocket flown: its throttle heard)
      D.update(1 / 60, { ...base, flying: true, drone: null });
      expect(got.at(-1)!.throttle).toBe(0.9);
    } finally {
      sound.update = up;
      sound.droneHit = hit;
    }
  });
});
