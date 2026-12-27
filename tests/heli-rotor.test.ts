import { describe, expect, test } from "bun:test";
import { H145, H145_MAIN } from "../src/heli/h145";
import { fenestronPower, freshHeli, gasPower, type HeliIn, stepHeli, type V3 } from "../src/heli/machine";
import { freshRotor, groundShare, inflow, stepRotor } from "../src/heli/rotor";
import { type Trim, trimHeli } from "../src/heli/trim";

// H0 (docs/PLAN-NAVETTE-HELICOPTERES.md): the H145's flight model held against what is published of it — Airbus's technical page (a hover at
// 3 800 kg out of the ground effect up to 2 729 m, in it up to 3 807 m; a cruise of 241 km/h) and EASA's data sheet R.010 (torque limits,
// never-exceed speed) — and against the theory a rotor obeys (momentum, the vortex ring, the ground, the gyroscope).

const isa = (h: number) => {
  const T = 288.15 - 0.0065 * h;
  return { rho: (101_325 * (T / 288.15) ** 5.2559) / 287.05 / T, a: Math.sqrt(1.4 * 287.05 * T) };
};
const FAR = Number.POSITIVE_INFINITY;
/** the power the engines may give at an altitude, both running [W] */
const given = (h: number) => Math.min(2 * H145.limits.takeoff * H145.torque100, 2 * gasPower(H145, "takeoff", isa(h).rho / 1.225));
const hover = (mass: number, h: number, height = FAR) => trimHeli({ mass, ...isa(h), ahead: 0, climb: 0, height })!;
/** the highest it hovers, by halves [m] */
const ceiling = (mass: number, height: number) => {
  let lo = 0,
    hi = 6000;
  for (let k = 0; k < 10; k++) {
    const h = (lo + hi) / 2;
    const t = hover(mass, h, height);
    if (t && t.out.need < given(h) && t.pedal < 1) lo = h;
    else hi = h;
  }
  return lo;
};

describe("the H145 against its published figures", () => {
  test("hovers at 3 800 kg as high as Airbus says, out of the ground effect and in it", () => {
    const out = ceiling(3800, FAR);
    // (skids a metre off the ground: the centre of gravity 2.3 m over it)
    const near = ceiling(3800, 2.3);
    expect(Math.abs(out - 2729)).toBeLessThan(250);
    expect(Math.abs(near - 3807)).toBeLessThan(350);
    // (at the sea a full hover asks for the continuous torque and little more)
    expect(hover(3800, 0).out.torque[0]).toBeWithin(0.7, 0.85);
  });
  test("cruises at 241 km/h on its continuous torque, its never-exceed speed past it", () => {
    let t: Trim | null = null;
    const torque = (kmh: number) => {
      t = trimHeli({ mass: 3800, ...isa(0), ahead: kmh / 3.6, climb: 0 }, t);
      return t!.out.torque[0];
    };
    for (const k of [40, 80, 120, 160, 200]) torque(k);
    const cruise = torque(241);
    expect(Math.abs(cruise - H145.limits.continuous)).toBeLessThan(0.05);
    expect(torque(H145.limits.vne * 3.6)).toBeGreaterThan(H145.limits.takeoff);
    // (the cyclic still has some way left there, the blades are not yet stalled over more than a tenth of the disc)
    expect(t!.fore).toBeLessThan(0.95);
    expect(t!.out.stall).toBeLessThan(0.1);
  });
  test("asks for the least between 110 and 150 km/h, climbs there better than eight metres a second", () => {
    const at = (kmh: number) => trimHeli({ mass: 3800, ...isa(0), ahead: kmh / 3.6, climb: 0 })!.out.need;
    const least = at(130);
    expect(at(0)).toBeGreaterThan(1.6 * least);
    expect(at(80)).toBeGreaterThan(least);
    expect(at(200)).toBeGreaterThan(least);
    expect(trimHeli({ mass: 3800, ...isa(0), ahead: 33.4, climb: 8 })!.out.need).toBeLessThan(given(0));
  });
  test("leans as its kind does: a hover nose up, its left side low; a fast flight nose down", () => {
    const h = hover(3800, 0);
    expect(h.pitch).toBeWithin(-0.12, -0.03);
    expect(h.roll).toBeWithin(-0.1, -0.02);
    expect(trimHeli({ mass: 3800, ...isa(0), ahead: 67, climb: 0 })!.pitch).toBeGreaterThan(0.02);
  });
  test("one engine out: no hover at full mass, a flight on at 120 km/h", () => {
    const one = { mass: 3800, ...isa(0), engines: [true, false] as const };
    const still = trimHeli({ ...one, ahead: 0, climb: 0, height: FAR })!;
    expect(still.out.need).toBeGreaterThan(H145.limits.oei2min * H145.torque100);
    const on = trimHeli({ ...one, ahead: 33.4, climb: 0 })!;
    expect(on.out.torque[0]).toBeLessThan(H145.limits.oeiContinuous);
    expect(on.out.torque[1]).toBe(0);
  });
  test("both out: the air alone turns the rotor, some ten metres a second down at 120 km/h", () => {
    const left = (climb: number) => {
      const o = trimHeli({ mass: 3800, ...isa(0), ahead: 33.4, climb, engines: [false, false] })!.out;
      return o.main + o.tail + 14_000;
    };
    // (the power it needs: some at six down, none at twelve)
    expect(left(-6)).toBeGreaterThan(0);
    expect(left(-12)).toBeLessThan(0);
    expect(left(-8.5)).toBeGreaterThan(left(-11));
  });
});

/** a craft let go in the flat world: its attitude as three axes, six freedoms */
class Body {
  X = freshHeli(H145);
  w: V3 = [0, 0, 0];
  v: V3 = [0, 0, 0];
  /** the world's ahead, left, up in the craft's axes */
  ax: [V3, V3, V3] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  z = 500;
  out = stepHeli(freshHeli(H145), { ...BASE, dt: 1e-6 }, H145);
  constructor(
    readonly mass: number,
    t: Trim,
    ahead = 0,
  ) {
    this.X = structuredClone(t.state);
    const cp = Math.cos(t.pitch),
      sp = Math.sin(t.pitch),
      cr = Math.cos(t.roll),
      sr = Math.sin(t.roll);
    this.ax = [
      [cp, sp * sr, sp * cr],
      [0, cr, -sr],
      [-sp, cp * sr, cp * cr],
    ];
    this.v = this.ax[0].map((x) => x * ahead) as V3;
  }
  step(u: Partial<HeliIn>, dt = 1 / 120) {
    const o = stepHeli(this.X, { ...BASE, ...u, dt, mass: this.mass, vel: this.v, rate: this.w, height: u.height ?? FAR }, H145);
    const [p, q, r] = this.w;
    const I = H145.inertia;
    const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const wv = cross(this.w, this.v);
    this.v = this.v.map((x, k) => x + (o.force[k]! / this.mass - 9.80665 * this.ax[2][k]! - wv[k]!) * dt) as V3;
    const L: V3 = [I[0] * p, I[1] * q, I[2] * r];
    const wl = cross(this.w, L);
    this.w = this.w.map((x, k) => x + ((o.moment[k]! - wl[k]!) / I[k]!) * dt) as V3;
    this.ax = this.ax.map((a) => {
      const c = cross(this.w, a);
      const n = a.map((x, k) => x - c[k]! * dt) as V3;
      const l = Math.hypot(...n);
      return n.map((x) => x / l) as V3;
    }) as [V3, V3, V3];
    this.z += this.up * dt;
    this.out = o;
    return o;
  }
  get up() {
    return this.v[0] * this.ax[2][0] + this.v[1] * this.ax[2][1] + this.v[2] * this.ax[2][2];
  }
}
const BASE: HeliIn = {
  ...{ dt: 1 / 120, ...isa(0), mass: 3000, vel: [0, 0, 0], rate: [0, 0, 0], collective: 0, fore: 0, left: 0, pedal: 0 },
  ...{ height: FAR, engines: [true, true] },
};
const sticks = (t: Trim) => ({ collective: t.collective, fore: t.fore, left: t.left, pedal: t.pedal });

describe("the H145 let go", () => {
  test("stays in the balance found for a second and more, then leaves it: a helicopter is flown", () => {
    const t = hover(3000, 0);
    const b = new Body(3000, t);
    for (let k = 0; k < 180; k++) b.step(sticks(t));
    expect(Math.hypot(...b.v)).toBeLessThan(0.3);
    expect(b.out.nr).toBeCloseTo(1, 2);
  });
  test("answers its stick the way it is pushed, a hingeless rotor's: quick, a steady rate in half a second", () => {
    const t = hover(3000, 0);
    const pushed = (d: Partial<HeliIn>) => {
      const b = new Body(3000, t);
      const u = { ...sticks(t) };
      for (const k of Object.keys(d) as ("fore" | "left" | "pedal" | "collective")[]) u[k] += d[k] as number;
      const w: V3[] = [];
      for (let k = 0; k < 96; k++) {
        b.step(u);
        w.push([...b.w]);
      }
      return { b, w };
    };
    const fore = pushed({ fore: 0.2 });
    expect(fore.w[95]![1]).toBeWithin(0.12, 0.6);
    // (the left stick lowers the left side)
    const left = pushed({ left: 0.2 });
    expect(left.w[95]![0]).toBeWithin(-0.9, -0.15);
    expect(left.w[47]![0] / left.w[95]![0]).toBeGreaterThan(0.6);
    expect(pushed({ pedal: 0.2 }).w[95]![2]).toBeWithin(0.1, 1);
    expect(pushed({ collective: 0.1 }).b.up).toBeGreaterThan(0.5);
    // (more collective, the same pedals: the hull turns against the rotor, to the right)
    expect(pushed({ collective: 0.1 }).w[95]![2]).toBeLessThan(-0.02);
  });
  test("the engines cut in a hover: the rotor slows, a third of its lift lost in three seconds; the stick lowered in time keeps it", () => {
    const t = hover(3800, 0);
    const off = { engines: [false, false] as const };
    const held = new Body(3800, t);
    for (let k = 0; k < 180; k++) held.step({ ...sticks(t), ...off });
    expect(held.out.nr).toBeLessThan(H145.limits.nrOffMin);
    const saved = new Body(3800, t);
    for (let k = 0; k < 60; k++) saved.step({ ...sticks(t), ...off });
    for (let k = 0; k < 120; k++) saved.step({ ...sticks(t), ...off, collective: 0, pedal: -0.1 });
    expect(saved.out.nr).toBeGreaterThan(held.out.nr);
  });
  test("its governor holds the rotor's speed through a pull of the collective, the torque asked for, never past what the engines have", () => {
    const t = hover(3000, 0);
    const pull = (to: number) => {
      const b = new Body(3000, t);
      let low = 1,
        high = 0;
      for (let k = 0; k < 360; k++) {
        const o = b.step({ ...sticks(t), collective: k < 30 ? t.collective : to });
        low = Math.min(low, o.nr);
        high = Math.max(high, o.torque[0]);
      }
      return { low, high, end: b.out.nr };
    };
    const some = pull(t.collective + 0.12);
    expect(some.low).toBeGreaterThan(H145.limits.nrMin);
    expect(some.end).toBeWithin(0.98, 1.02);
    // (all the way up: more than the engines have, the rotor slows)
    const all = pull(1);
    expect(all.high).toBeLessThanOrEqual(H145.limits.takeoff * 1.095 + 1e-9);
    expect(all.high).toBeGreaterThan(H145.limits.takeoff);
    expect(all.low).toBeLessThan(H145.limits.nrMin);
  });
});

describe("a rotor's theory", () => {
  test("momentum: the hover's wind, less in a climb, less in a fast flight", () => {
    const area = Math.PI * 5.4 ** 2;
    const vh = Math.sqrt(37_000 / (2 * 1.225 * area));
    expect(inflow(37_000, 1.225, area, 0, 0).v).toBeCloseTo(vh, 4);
    // (climbing at vh: v/vh = −1/2 + √(1/4 + 1))
    expect(inflow(37_000, 1.225, area, 0, vh).v / vh).toBeCloseTo(0.618, 3);
    expect(inflow(37_000, 1.225, area, 60, 0).v).toBeCloseTo((vh * vh) / 60, 1);
    expect(inflow(0, 1.225, area, 0, 0)).toEqual({ v: 0, ring: 0 });
  });
  test("the vortex ring: down its own wake, more wind asked than in a hover — not at speed", () => {
    const area = Math.PI * 5.4 ** 2;
    const vh = Math.sqrt(37_000 / (2 * 1.225 * area));
    const down = inflow(37_000, 1.225, area, 0, -vh);
    expect(down.v / vh).toBeWithin(1.6, 2);
    expect(down.ring).toBeGreaterThan(0.8);
    expect(inflow(37_000, 1.225, area, 1.5 * vh, -vh).ring).toBe(0);
    expect(inflow(37_000, 1.225, area, 0, -0.3 * vh).ring).toBe(0);
    // (no step at its edges)
    for (let x = 0; x < 2.6; x += 0.01) {
      const [a, b] = [x, x + 0.01].map((y) => inflow(37_000, 1.225, area, 0, -y * vh).v / vh) as [number, number];
      expect(Math.abs(a - b)).toBeLessThan(0.12);
    }
  });
  test("the ground: a sixth less wind a radius up, nothing three up, nothing at speed", () => {
    expect(groundShare(5.4, 5.4, 0, 12)).toBeWithin(0.84, 0.9);
    expect(groundShare(5.4, 16.2, 0, 12)).toBeGreaterThan(0.98);
    expect(groundShare(5.4, 5.4, 40, 12)).toBeGreaterThan(0.98);
    expect(groundShare(5.4, Number.POSITIVE_INFINITY, 0, 12)).toBe(1);
  });
  test("the disc follows its cyclic within a turn, stays behind a craft that rolls under it, blows back in a wind", () => {
    const S = H145_MAIN;
    const run = (d: Partial<Parameters<typeof stepRotor>[2]>, n = 60) => {
      const X = freshRotor(S);
      const i = { dt: 1 / 120, ...isa(0), vel: [0, 0, 0], rate: [0, 0, 0], collective: 0.19, fore: 0, left: 0, height: FAR, ...d } as const;
      for (let k = 0; k < n; k++) stepRotor(S, X, { ...i });
      return X;
    };
    const fore = run({ fore: 0.05 });
    expect(fore.bx).toBeWithin(-0.06, -0.03);
    expect(Math.abs(fore.by)).toBeLessThan(0.6 * Math.abs(fore.bx));
    expect(run({ left: 0.05 }).by).toBeWithin(-0.06, -0.03);
    // (rolling its left side up: the disc behind, its left side low)
    expect(run({ rate: [0.5, 0, 0] }).by).toBeLessThan(-0.01);
    expect(run({ rate: [0, 0.5, 0] }).bx).toBeGreaterThan(0.01);
    // (forward flight on a fixed stick: the disc tilts back)
    expect(run({ vel: [40, 0, 0] }).bx).toBeGreaterThan(0.02);
    // (its cone: a few degrees up)
    expect(run({}).b0).toBeWithin(0.03, 0.12);
  });
  test("the steps' length changes nothing of note: a sixtieth, a two hundred and fortieth", () => {
    const at = (hz: number) => {
      const X = freshRotor(H145_MAIN);
      let o = 0;
      for (let k = 0; k < hz; k++)
        o = stepRotor(H145_MAIN, X, {
          ...{ dt: 1 / hz, ...isa(0), vel: [20, 3, 0], rate: [0.1, 0, 0], collective: 0.2, fore: 0.03, left: 0, height: FAR },
        }).thrust;
      return [o, X.bx, X.by];
    };
    const [a, b] = [at(60), at(240)] as [number[], number[]];
    expect(a[0]! / b[0]!).toBeCloseTo(1, 2);
    expect(a[1]).toBeCloseTo(b[1]!, 2);
    expect(a[2]).toBeCloseTo(b[2]!, 2);
  });
  test("the Fenestron: a hover's anticouple for some 90 kW, more with the thrust", () => {
    const t = hover(3800, 0);
    expect(t.out.tailThrust * H145.fan.arm).toBeCloseTo((t.out.main / H145_MAIN.omega) as number, -3);
    expect(t.out.tail).toBeWithin(60_000, 130_000);
    expect(fenestronPower(H145, 4000, 1.225)).toBeGreaterThan(2.4 * fenestronPower(H145, 1500, 1.225));
  });
});
