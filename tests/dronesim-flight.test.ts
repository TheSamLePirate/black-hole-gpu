// The flown drone's flight on the Earth (src/drone/flight.ts; PLAN-DRONE-SIM-AAA DS2): WGS84's normal gravity, the drone put on
// the ground and resting there (flat, on a slope its friction holds), armed and taking off, landing (the impact recorded), the
// anchor moved under it without a jump (position, velocity, attitude in ECEF), the frame's cap, a ground not yet known.
import { describe, expect, test } from "bun:test";
import { idleRadio } from "../src/drone/fc/controller";
import { anchorAt, DroneFlight, MAX_FRAME_S, normalGravity } from "../src/drone/flight";
import { FPV5_FREESTYLE as af } from "../src/drone/presets";
import { WGS84_A, WGS84_F, geodeticToCart } from "../src/system/ellipsoid";

const DEG = Math.PI / 180;
const PARIS = { lat: 48.8584 * DEG, lon: 2.2945 * DEG, heading: 0 };
const flat = (h: number) => () => h;

/** a slope rising eastwards by `deg` at a place (heights over the ellipsoid, the slope along the local east) */
function slope(deg: number, at: { lat: number; lon: number }, h0: number) {
  const a = anchorAt(at.lat, at.lon, 0);
  return (lat: number, lon: number) => {
    const p = geodeticToCart(WGS84_A, WGS84_F, lat, lon, 0);
    const east = a.e[0] * (p[0] - a.origin[0]) + a.e[1] * (p[1] - a.origin[1]) + a.e[2] * (p[2] - a.origin[2]);
    return h0 + Math.tan(deg * DEG) * east;
  };
}

describe("the drone on the Earth", () => {
  test("WGS84's normal gravity: 9.7803 at the equator, 9.8322 at the poles, less with height", () => {
    expect(normalGravity(0, 0)).toBeCloseTo(9.7803253, 6);
    expect(normalGravity(Math.PI / 2, 0)).toBeCloseTo(9.8321849, 5);
    expect(normalGravity(PARIS.lat, 1000)).toBeCloseTo(normalGravity(PARIS.lat, 0) - 0.003086, 6);
  });

  test("put on flat ground, it rests on its frame: its height, its place, its heading", () => {
    const d = new DroneFlight(af, flat(120), { ...PARIS, heading: 90 * DEG });
    // (on the ground from its placing, before any step, and at every step after: set at its rest, it neither drops nor hops — set
    // 2 mm above its rest before 10 Dec, it fell and spent its first steps off the ground)
    expect(d.onGround).toBe(true);
    const r = idleRadio();
    const z0 = d.state.p[2]!;
    for (let i = 0; i < 8; i++) {
      d.advance(1 / 240, r);
      expect(d.onGround).toBe(true);
    }
    expect(Math.abs(d.state.p[2]! - z0)).toBeLessThan(2e-4);
    for (let i = 0; i < 180; i++) d.advance(1 / 60, r);
    expect(d.onGround).toBe(true);
    expect(d.heightOverGround()!).toBeGreaterThan(af.frameBelow - 0.004);
    expect(d.heightOverGround()!).toBeLessThan(af.frameBelow + 0.001);
    expect(Math.hypot(...d.state.v)).toBeLessThan(1e-3);
    const g = d.geodetic();
    expect(g.lat / DEG).toBeCloseTo(PARIS.lat / DEG, 7);
    expect(g.lon / DEG).toBeCloseTo(PARIS.lon / DEG, 7);
    expect(g.h).toBeCloseTo(120 + af.frameBelow, 2);
    // nose east: the body's x along the local east
    const [fwd] = d.axes();
    expect(fwd[0] * d.anchor.e[0] + fwd[1] * d.anchor.e[1] + fwd[2] * d.anchor.e[2]).toBeCloseTo(1, 6);
  });

  test("on a 15° slope its friction holds it (μ 0.6 > tan 15°)", () => {
    const d = new DroneFlight(af, slope(15, PARIS, 300), PARIS);
    const r = idleRadio();
    for (let i = 0; i < 60; i++) d.advance(1 / 60, r);
    const p0 = d.position();
    for (let i = 0; i < 180; i++) d.advance(1 / 60, r);
    const p1 = d.position();
    expect(Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])).toBeLessThan(0.002);
    expect(d.onGround).toBe(true);
  });

  test("witness: on a 35° slope (past atan 0.6 = 31°) it slides down", () => {
    const d = new DroneFlight(af, slope(35, PARIS, 300), PARIS);
    const r = idleRadio();
    for (let i = 0; i < 60; i++) d.advance(1 / 60, r);
    const p0 = d.position();
    for (let i = 0; i < 60; i++) d.advance(1 / 60, r);
    const p1 = d.position();
    expect(Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])).toBeGreaterThan(0.3);
  });

  test("armed past the boot grace, it takes off, climbs, comes down and lands, the impact recorded", () => {
    const d = new DroneFlight(af, flat(50), PARIS);
    const r = idleRadio();
    for (let i = 0; i < 330; i++) d.advance(1 / 60, r);
    r.switches.arm = true;
    for (let i = 0; i < 10; i++) d.advance(1 / 60, r);
    expect(d.fc.arming.armed).toBe(true);
    r.throttle = -0.3;
    for (let i = 0; i < 60; i++) d.advance(1 / 60, r);
    expect(d.onGround).toBe(false);
    expect(d.heightOverGround()!).toBeGreaterThan(2);
    d.takeEvents();
    r.throttle = -0.65;
    let landed = false;
    for (let i = 0; i < 600 && !landed; i++) {
      d.advance(1 / 60, r);
      landed = d.onGround;
    }
    expect(landed).toBe(true);
    const e = d.takeEvents();
    expect(e.impact).toBeGreaterThan(0.2);
    r.throttle = -1;
    r.switches.arm = false;
    for (let i = 0; i < 120; i++) d.advance(1 / 60, r);
    expect(d.fc.arming.armed).toBe(false);
    expect(Math.hypot(...d.state.v)).toBeLessThan(0.01);
  });

  test("the anchor moves under the drone without a jump: position, velocity, attitude, in ECEF", () => {
    const d = new DroneFlight(af, flat(0), PARIS);
    const s = d.state;
    s.p.set([620, -340, 85]);
    s.v.set([22, -3, 4]);
    const qn = Math.hypot(1, 0.2, -0.1, 0.3);
    s.q.set([1 / qn, 0.2 / qn, -0.1 / qn, 0.3 / qn]);
    const P0 = d.position();
    const A0 = d.axes();
    const V0 = [0, 1, 2].map((i) => d.anchor.e[i]! * s.v[0]! + d.anchor.n[i]! * s.v[1]! + d.anchor.u[i]! * s.v[2]!);
    const old = d.anchor;
    d.reanchor();
    expect(d.anchor).not.toBe(old);
    expect(Math.hypot(s.p[0]!, s.p[1]!)).toBeLessThan(1e-6);
    const P1 = d.position();
    for (let i = 0; i < 3; i++) expect(Math.abs(P1[i]! - P0[i]!)).toBeLessThan(1e-6);
    const V1 = [0, 1, 2].map((i) => d.anchor.e[i]! * s.v[0]! + d.anchor.n[i]! * s.v[1]! + d.anchor.u[i]! * s.v[2]!);
    for (let i = 0; i < 3; i++) expect(Math.abs(V1[i]! - V0[i]!)).toBeLessThan(1e-9);
    const A1 = d.axes();
    for (let a = 0; a < 3; a++) for (let i = 0; i < 3; i++) expect(Math.abs(A1[a]![i]! - A0[a]![i]!)).toBeLessThan(1e-9);
    // the new frame's up is the ellipsoid's normal under the drone, the old height kept
    expect(s.p[2]!).toBeCloseTo(85 + (620 ** 2 + 340 ** 2) / (2 * 6.37e6), 1);
  });

  test("a long frame is capped (no catching up): the time dropped is counted", () => {
    const d = new DroneFlight(af, flat(0), PARIS);
    const n = d.advance(0.5, idleRadio());
    expect(n).toBe(Math.round(MAX_FRAME_S / d.dt));
    expect(d.takeEvents().dropped).toBeCloseTo(0.4, 9);
  });

  // (DS12, 11 Dec 2026 — the e2e drone-journey: the game's relief comes in finer tiles and may not be known yet where the drone is
  // set down; a change of the ground under it is the world's, not a flight. Before: set down on an unknown ground it fell 80 m into
  // the void and the ground, known late, broke its four props; a revision of 2 m threw it 44 m up, one of 0.3 m chipped its props)
  /** parked 1 s on `h0` (null: not known), the ground then revised to `h1` and flown 5 s: its props, strikes, height, place */
  const revised = (h0: number | null, h1: number, follow = true) => {
    let H: number | null = h0;
    const d = new DroneFlight(af, () => H, PARIS);
    if (!follow) d.followGround = () => {};
    const r = idleRadio();
    for (let i = 0; i < 60; i++) d.advance(1 / 60, r);
    const before = { v: [...d.state.v], onGround: d.onGround, xy: [d.state.p[0]!, d.state.p[1]!] };
    H = h1;
    for (let i = 0; i < 300; i++) d.advance(1 / 60, r);
    return { d, before, moved: Math.hypot(d.state.p[0]! - before.xy[0]!, d.state.p[1]! - before.xy[1]!) };
  };

  test("set down before its ground is known: it waits where it is — no fall, no NaN —, then stands on it unharmed", () => {
    const { d, before, moved } = revised(null, 80);
    expect(before.v).toEqual([0, 0, 0]);
    expect(before.onGround).toBe(false);
    expect(d.ground.known).toBe(true);
    expect(d.onGround).toBe(true);
    expect([...d.state.propHealth]).toEqual([1, 1, 1, 1]);
    expect(d.hits.count).toBe(0);
    expect(d.heightOverGround()!).toBeCloseTo(af.frameBelow, 2);
    expect(moved).toBeLessThan(0.01);
    expect([...d.state.p, ...d.state.q].every(Number.isFinite)).toBe(true);
    // (set on it once: lifted 3 m by hand, it is in the air the next frame — not set down again at each one)
    d.state.p[2] = d.state.p[2]! + 3;
    d.advance(1 / 60, idleRadio());
    expect(d.heightOverGround()!).toBeGreaterThan(2);
  });

  test("standing, its ground revised up or down: carried with it, unharmed, at rest where it stood", () => {
    for (const [h0, h1] of [
      [80, 82],
      [80, 80.3],
      [80, 78],
      [80, 80.01],
    ] as const) {
      const { d, moved } = revised(h0, h1);
      expect([...d.state.propHealth]).toEqual([1, 1, 1, 1]);
      expect(d.hits.count).toBe(0);
      expect(d.onGround).toBe(true);
      expect(d.heightOverGround()!).toBeCloseTo(af.frameBelow, 2);
      expect(moved).toBeLessThan(0.01);
      expect(d.events.impact).toBeLessThan(0.5);
    }
  });

  test("standing on a 15° slope, its ground revised 0.3 m up: carried with its feet's holds, not slid", () => {
    const base = slope(15, PARIS, 300);
    let off = 0;
    const d = new DroneFlight(af, (lat, lon) => base(lat, lon) + off, PARIS);
    const r = idleRadio();
    for (let i = 0; i < 60; i++) d.advance(1 / 60, r);
    const p0 = d.position();
    off = 0.3;
    for (let i = 0; i < 120; i++) d.advance(1 / 60, r);
    const p1 = d.position();
    // (its place along the slope kept: the 0.3 m along the ellipsoid's normal only)
    const up = d.anchor.u;
    const [dx, dy, dz] = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const along = dx * up[0] + dy * up[1] + dz * up[2];
    expect(along).toBeCloseTo(0.3, 2);
    expect(Math.hypot(dx - along * up[0], dy - along * up[1], dz - along * up[2])).toBeLessThan(0.005);
    expect([...d.state.propHealth]).toEqual([1, 1, 1, 1]);
  });

  test("in the air, a ground come up through it: set on top, its fall stopped, no strike", () => {
    let H = 80;
    const d = new DroneFlight(af, () => H, PARIS);
    const r = idleRadio();
    d.advance(1 / 60, r);
    // (lifted 3 m and let fall 0.4 s — 4 m/s down, still 2 m up —; the ground then revised 4 m up — through it)
    d.state.p[2] = d.state.p[2]! + 3;
    for (let i = 0; i < 24; i++) d.advance(1 / 60, r);
    expect(d.onGround).toBe(false);
    expect(d.state.v[2]!).toBeLessThan(-3);
    d.events.impact = 0;
    H = 84;
    d.advance(1 / 60, r);
    expect(d.heightOverGround()!).toBeGreaterThan(af.frameBelow - 0.01);
    // (its fall stopped: no impact into the ground it was set on)
    expect(d.events.impact).toBeLessThan(0.5);
    for (let i = 0; i < 120; i++) d.advance(1 / 60, r);
    expect([...d.state.propHealth]).toEqual([1, 1, 1, 1]);
    expect(d.onGround).toBe(true);
  });

  test("in the air going up, a ground come up through it: set on top, its climb kept", () => {
    let H = 80;
    const d = new DroneFlight(af, () => H, PARIS);
    const r = idleRadio();
    d.advance(1 / 60, r);
    d.state.p[2] = d.state.p[2]! + 1;
    d.state.v[2] = 6;
    d.advance(1 / 240, r);
    const v = d.state.v[2]!;
    expect(v).toBeGreaterThan(5);
    H = 84;
    d.advance(1 / 240, r);
    expect(d.heightOverGround()!).toBeGreaterThan(af.frameBelow - 0.01);
    expect(d.state.v[2]!).toBeGreaterThan(v - 0.5);
  });

  test("its witnesses: without following its ground, each case harms or throws it (the defect of before 11 Dec seen)", () => {
    // (never set on its ground once known: left 80 m under it)
    const unknown = revised(null, 80, false);
    expect(unknown.d.onGround).toBe(false);
    expect(unknown.d.heightOverGround()!).toBeLessThan(-50);
    const up = revised(80, 82, false);
    expect(up.d.heightOverGround()!).toBeGreaterThan(1);
    const chip = revised(80, 80.3, false);
    expect(Math.min(...chip.d.state.propHealth)).toBeLessThan(1);
    const down = revised(80, 78, false);
    expect(down.d.hits.count + (down.d.events.impact > 0.5 ? 1 : 0)).toBeGreaterThan(0);
  });

  test("seated once, its ground lost a frame in flight: it flies on (only a drone never on a known ground waits)", () => {
    let known = true;
    const d = new DroneFlight(af, () => (known ? 10 : null), PARIS);
    d.advance(1 / 60, idleRadio());
    d.state.p[2] = d.state.p[2]! + 20;
    known = false;
    for (let i = 0; i < 30; i++) d.advance(1 / 60, idleRadio());
    expect(d.state.v[2]!).toBeLessThan(-4);
    expect([...d.state.p, ...d.state.q].every(Number.isFinite)).toBe(true);
    // (its ground known again: nothing to compare with — no revision followed, it flies on)
    const v = d.state.v[2]!;
    known = true;
    d.advance(1 / 240, idleRadio());
    expect(d.state.v[2]!).toBeLessThan(v);
    expect(d.heightOverGround()!).toBeGreaterThan(5);
  });
});
