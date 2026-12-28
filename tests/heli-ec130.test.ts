import { describe, expect, test } from "bun:test";
import { EC130 } from "../src/heli/ec130";
import { HeliFlight, isaAir } from "../src/heli/flight";
import { H145 } from "../src/heli/h145";
import { freshHeli, gasPower, type HeliIn, type HeliMachine, stepHeli } from "../src/heli/machine";
import { heliPose } from "../src/heli/pose";
import { type Trim, trimHeli } from "../src/heli/trim";

// H8 (docs/PLAN-NAVETTE-HELICOPTERES.md): the EC130 on the H145's physics — its own sheet (src/heli/ec130.ts) held against EASA's R.008 (section
// 9) and Airbus's page —, its rotor turning the other way, its one engine.
const FAR = Number.POSITIVE_INFINITY;
const ONE = [true, false] as const;
const L = EC130.limits;
const LET_GO = { roll: 0, pitch: 0, yaw: 0, lever: 0, climb: 0 };
const at = (h: number, ahead: number, o: { climb?: number; height?: number; on?: boolean } = {}, from?: Trim | null) =>
  trimHeli(
    {
      ...{ machine: EC130, mass: 2500, ...isaAir(h), ahead, climb: o.climb ?? 0, height: o.height ?? FAR },
      engines: [o.on !== false, false],
    },
    from,
  );
const given = (h: number) => Math.min(L.takeoff * EC130.torque100, gasPower(EC130, "takeoff", isaAir(h).rho / 1.225));
const ceiling = (height: number) => {
  let lo = 0,
    hi = 6000;
  for (let k = 0; k < 10; k++) {
    const h = (lo + hi) / 2;
    const t = at(h, 0, { height });
    if (t && t.out.need < given(h) && Math.abs(t.pedal) < 1) lo = h;
    else hi = h;
  }
  return lo;
};

describe("the EC130 against its published figures", () => {
  test("hovers at 2 500 kg as high as Airbus says out of the ground effect; in it, higher than said by a sixth at the most", () => {
    expect(Math.abs(ceiling(FAR) - 2957)).toBeLessThan(320);
    expect(ceiling(2.4) - 3429).toBeWithin(0, 580);
    expect(at(0, 0)!.out.torque[0]).toBeWithin(0.7, 0.85);
  });
  test("cruises at 237 km/h on its continuous torque; climbs nine metres a second at full mass", () => {
    let t: Trim | null = null;
    for (const k of [40, 80, 120, 160, 200, 237]) t = at(0, k / 3.6, {}, t);
    expect(Math.abs(t!.out.torque[0] - L.continuous)).toBeLessThan(0.05);
    expect(t!.fore).toBeLessThan(0.8);
    expect(at(0, 33.4, { climb: 9 })!.out.need).toBeLessThan(given(0));
  });
  test("its engine out: the air alone turns the rotor, some nine metres a second down at 120 km/h", () => {
    const left = (climb: number) => {
      const o = at(0, 33.4, { climb, on: false })!.out;
      return o.main + o.tail + EC130.loss.fixed;
    };
    expect(left(-7)).toBeGreaterThan(0);
    expect(left(-11)).toBeLessThan(0);
  });
  test("its rotor turns clockwise: a hover leans to its right, the pedals the other way than the H145's", () => {
    const a = at(0, 0)!,
      b = trimHeli({ mass: 3800, ...isaAir(0), ahead: 0, climb: 0 })!;
    expect([Math.sign(a.roll), Math.sign(b.roll)]).toEqual([1, -1]);
    expect([Math.sign(a.pedal), Math.sign(b.pedal)]).toEqual([-1, 1]);
  });
});

describe("one physics, two hands", () => {
  const i: HeliIn = {
    ...{ dt: 1 / 240, rho: 1.1, a: 335, mass: 3000, vel: [22, 3, -1.5], rate: [0.2, -0.1, 0.3] },
    ...{ collective: 0.45, fore: 0.2, left: 0.15, pedal: 0.3, height: 9, engines: [true, true] },
  };
  test("the same machine turning the other way: the mirror's answer, to the last figure", () => {
    const other: HeliMachine = { ...H145, turn: -1 };
    const A = freshHeli(H145),
      B = freshHeli(other);
    for (let k = 0; k < 200; k++) {
      const a = stepHeli(A, i, H145);
      const b = stepHeli(B, { ...i, vel: [22, -3, -1.5], rate: [-0.2, -0.1, -0.3], left: -0.15, pedal: -0.3 }, other);
      expect([b.force[0], -b.force[1], b.force[2]]).toEqual(a.force);
      expect([-b.moment[0], b.moment[1], -b.moment[2]]).toEqual(a.moment);
      expect(b.torque).toEqual(a.torque);
    }
  });
  test("one engine: the second is never there, whatever is asked", () => {
    const X = freshHeli(EC130);
    let o = stepHeli(X, { ...i, engines: [true, true] }, EC130);
    for (let k = 0; k < 600; k++) o = stepHeli(X, { ...i, engines: [true, true] }, EC130);
    expect(o.torque[1]).toBe(0);
    expect(o.torque[0]).toBeGreaterThan(0.1);
    // (its governor lets it a little past the take-off's torque, no more)
    for (let k = 0; k < 600; k++) o = stepHeli(X, { ...i, rho: 1.225, collective: 1, engines: ONE }, EC130);
    expect(o.torque[0]).toBeWithin(1, L.transient + 1e-9);
  });
  test("drawn: three blades, its turn counted the other way", () => {
    const p = heliPose(
      { turn: 1, fan: 0, omega: 40, fanOmega: 0, b0: 0.05, bx: 0, by: 0, collective: 0.2, fore: 0, left: 0, pedal: 0 },
      1,
      EC130,
    );
    expect(p.spins["ec130/rotor"]).toBe(-1);
    expect(Object.keys(p.props).filter((k) => k.startsWith("ec130/flap-"))).toHaveLength(3);
  });
});

describe("the EC130 flown by its laws", () => {
  const flown = () => {
    const F = new HeliFlight({ lat: 0.8, lon: 0.1, heading: 1 }, () => 0, {}, EC130);
    F.placeAir({ lat: 0.8, lon: 0.1, heading: 1, h: 60 }, 0);
    return F;
  };
  test("let go, it holds its place, its height, its heading; the lever up, it climbs; a pedal turns it as it is pushed", () => {
    const F = flown();
    const was = [...F.state.p];
    for (let k = 0; k < 30 * 20; k++) F.advance(1 / 30, LET_GO);
    expect(F.lost).toBeNull();
    expect(Math.hypot(F.state.p[0]! - was[0]!, F.state.p[1]! - was[1]!)).toBeLessThan(2.5);
    expect(Math.abs(F.state.p[2]! - was[2]!)).toBeLessThan(1);
    const h0 = F.sensed().heading;
    for (let k = 0; k < 30 * 2; k++) F.advance(1 / 30, { ...LET_GO, yaw: 0.5 });
    const right = Math.atan2(Math.sin(F.sensed().heading - h0), Math.cos(F.sensed().heading - h0));
    expect(right).toBeGreaterThan(0.2);
    for (let k = 0; k < 30 * 4; k++) F.advance(1 / 30, { ...LET_GO, climb: 1 });
    expect(F.sensed().climb).toBeGreaterThan(1.5);
  });
  test("ahead: it takes speed, stops, still upright; its engine cut, the rotor kept by the air", () => {
    const F = flown();
    for (let k = 0; k < 30 * 15; k++) F.advance(1 / 30, { ...LET_GO, pitch: -0.7 });
    const fast = F.sensed().ahead;
    expect(Math.abs(fast)).toBeGreaterThan(15);
    // (let go, the speed is kept; the stick back, it comes to a stop)
    for (let k = 0; k < 30 * 5; k++) F.advance(1 / 30, LET_GO);
    expect(Math.abs(F.sensed().ahead - fast)).toBeLessThan(3);
    for (let k = 0; k < 30 * 40 && Math.abs(F.sensed().ahead) > 0.4; k++) F.advance(1 / 30, { ...LET_GO, pitch: 0.6 });
    for (let k = 0; k < 30 * 8; k++) F.advance(1 / 30, LET_GO);
    expect(Math.hypot(F.sensed().ahead, F.sensed().right)).toBeLessThan(1);
    expect(F.lost).toBeNull();
    F.placeAir({ lat: 0.8, lon: 0.1, heading: 1, h: 900 }, 33);
    F.state.engines[0] = false;
    for (let k = 0; k < 30 * 20; k++) F.advance(1 / 30, { ...LET_GO, climb: -1 });
    expect(F.lost).toBeNull();
    expect(F.out!.nr).toBeWithin(L.nrOffMin, L.nrOffMax);
    expect(F.sensed().climb).toBeLessThan(-6);
  });
});

// (27 Dec 2026, its panel's e2e: 3 400 m, its height held 50 m higher — the lever kept up on a rotor at 90 %, the warning on for half a minute
//  and no climb to show for it)
test("a climb its engine cannot give: the lever waits for the rotor, on both, high, heavy, slow; no warning, and the height is reached", () => {
  for (const [K, h, v, load, s] of [
    [EC130, 3400, 45, 260, 60],
    [EC130, 3400, 2, 260, 75],
    [EC130, 2000, 33, 700, 60],
    [H145, 4500, 2, 260, 60],
  ] as const) {
    const F = new HeliFlight({ lat: 0.8, lon: 0.1, heading: 1 }, () => 0, {}, K);
    F.load = load;
    expect(F.placeAir({ lat: 0.8, lon: 0.1, heading: 1, h }, v)).toBe(true);
    F.afcs.up.alt = 300;
    let least = 9,
      up = 0;
    for (let k = 0; k < 30 * s; k++) {
      F.advance(1 / 30, LET_GO);
      least = Math.min(least, F.sensed().nr);
      if (!up && F.sensed().height > 290) up = k / 30;
    }
    expect(least).toBeGreaterThan(K.limits.nrMin);
    expect(up).toBeWithin(30, s);
  }
});

/** The lines that ask for the H145 by its name with no word of the EC130 near: what the second helicopter would silently go without (27 Dec
 *  2026: its rotor stood still in the picture, its sling and its searchlight were not drawn, the renderer asking for "h145" alone). */
const onlyH145 = (src: string) =>
  src
    .split("\n")
    .map((l, k, all) => ({ l, near: all.slice(Math.max(k - 1, 0), k + 3).join(" ") }))
    .filter(({ l, near }) => /[!=]== "h145"/.test(l) && !/ec130/.test(near))
    .map(({ l }) => l.trim());
test("nothing in the game asks for the H145 alone", async () => {
  const out: string[] = [];
  for await (const f of new Bun.Glob("src/**/*.ts").scan(".")) out.push(...onlyH145(await Bun.file(f).text()).map((l) => `${f}: ${l}`));
  expect(out).toEqual([]);
  // (its witness: the line that was there)
  expect(onlyH145('heli: s.vessel === "h145" ? this.heliPose : null,')).toHaveLength(1);
});
