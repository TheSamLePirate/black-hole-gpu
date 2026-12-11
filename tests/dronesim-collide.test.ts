// PLAN-DRONE-SIM-AAA DS4b: the flown drone against the world's shapes (src/drone/flight.ts collide, colliders.ts): thrown at a wall it
// stops at it — never through, even a thin parapet at 30 m/s —, its props broken or not by the speed and the material; a crown's
// foliage chips them at 3 m/s; a roof holds it as the ground; under a deck it flies free; a new placing puts new props on. The
// witnesses: the same throws without the set go through; a chipped prop shakes the gyro more.
import { describe, expect, test } from "bun:test";
import { freshBattery } from "../src/drone/battery";
import { type Collider, cylinder, deepestContact, ellipsoid, newContact, prism } from "../src/drone/colliders";
import { defaultFcConfig, type FcConfig, GAME_CRASHFLIP_RATE, gameFcConfig, idleRadio } from "../src/drone/fc/controller";
import { collisionSpheres, contactPoints, DroneFlight, FRAME_ABOVE_M, rimPoints } from "../src/drone/flight";
import { FPV5_FREESTYLE as af } from "../src/drone/presets";
import { GyroSensor } from "../src/drone/sensors";

const DEG = Math.PI / 180;
const HERE = { lat: 48.9694 * DEG, lon: 2.4414 * DEG, heading: 90 * DEG };
/** an x0…x1 × y0…y1 box's edges */
const box = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0];

/** a disarmed drone (motors off: a body thrown) at `p`, moving at `v`, among `list` (local frame: x east, y north, z up; the
 *  ground at 0) */
function thrown(list: Collider[], p: [number, number, number], v: [number, number, number]) {
  const d = new DroneFlight(af, () => 0, HERE);
  d.collect = () => list;
  d.state.p.set(p);
  d.state.v.set(v);
  return d;
}
const fly = (d: DroneFlight, seconds: number, each?: () => void) => {
  const r = idleRadio();
  for (let i = 0; i < Math.round(seconds * 240); i++) {
    d.advance(1 / 240, r);
    each?.();
  }
};

describe("against a wall", () => {
  const wall = [prism(box(3, -10, 13, 10), 0, 20)];
  test("thrown at 10 m/s nose first: stopped at the wall, bounced back a little, its front props broken, its rear ones whole", () => {
    const d = thrown(wall, [0, 0, 5], [10, 0, 0]);
    let xMax = -Infinity;
    fly(d, 0.6, () => (xMax = Math.max(xMax, d.state.p[0]!)));
    // (its front props' spheres reach 3 m: its centre stops ~0.2 m short, ~3 cm in at the worst)
    expect(xMax).toBeLessThan(3);
    expect(xMax).toBeGreaterThan(2.6);
    expect(d.state.v[0]).toBeLessThan(0.5);
    expect(d.hits.count).toBeGreaterThan(0);
    expect(d.hits.last!.mat).toBe("concrete");
    // (nose east: Betaflight's 2 FR and 4 FL — indices 1, 3 — the front)
    expect([...d.state.propHealth]).toEqual([1, 0, 1, 0]);
    expect(d.hits.broken).toBe(2);
    // (one strike per sphere that met it — its two front props —, not one per step it stayed in; all concrete)
    expect(d.hits.count).toBe(2);
    expect(d.hits.byMat.concrete).toBe(2);
    expect(d.hits.last!.result).toBe("broken");
  });
  test("thrown tail first at a wall to its west: its rear props broken (Betaflight's 1 RR and 3 RL — indices 0 and 2)", () => {
    const d = thrown([prism(box(-13, -10, -3, 10), 0, 20)], [0, 0, 5], [-10, 0, 0]);
    fly(d, 0.6);
    expect([...d.state.propHealth]).toEqual([0, 1, 0, 1]);
  });
  test("thrown north at a wall: stopped there and sent back south (the wall's push across y)", () => {
    const d = thrown([prism(box(-10, 3, 10, 13), 0, 20)], [0, 0, 5], [0, 10, 0]);
    let yMax = -Infinity;
    fly(d, 0.6, () => (yMax = Math.max(yMax, d.state.p[1]!)));
    expect(yMax).toBeLessThan(3);
    expect(d.state.v[1]).toBeLessThan(-0.5);
  });
  test("struck askew (rolled, pitched, turned): the wall's push off its centre turns it about all three of its axes", () => {
    // (roll 25°, pitch 20°, heading 35° off the wall's normal: Tait–Bryan to a quaternion)
    const [r, p, y] = [25 * DEG, 20 * DEG, 35 * DEG];
    const [cr, sr, cp, sp, cy, sy] = [Math.cos(r / 2), Math.sin(r / 2), Math.cos(p / 2), Math.sin(p / 2), Math.cos(y / 2), Math.sin(y / 2)];
    const d = thrown(wall, [0, 0, 5], [10, 0, 0]);
    d.state.q.set([cr * cp * cy + sr * sp * sy, sr * cp * cy - cr * sp * sy, cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy]);
    // (its body rates 3 ms into the strike — the wall's torque alone so far: the rates' own coupling (Euler's) is still second
    // order —; thrown without turning, so each rate is the torque's about that axis)
    const r0 = idleRadio();
    let k = 0;
    while (d.hits.count === 0 && k++ < 4000) d.advance(1 / 4000, r0);
    for (let i = 0; i < 12; i++) d.advance(1 / 4000, r0);
    const w = [...d.state.w].map(Math.abs);
    console.log(`  askew: body rates 3 ms in ${w.map((v) => v.toFixed(3)).join(", ")} rad/s`);
    for (const v of w) expect(v).toBeGreaterThan(0.3);
  });
  test("touched at 3 m/s (under concrete's 4 m/s): stopped, nothing broken", () => {
    const d = thrown(wall, [1.5, 0, 5], [3, 0, 0]);
    fly(d, 0.6);
    expect(d.state.p[0]).toBeLessThan(3);
    expect(d.hits.count).toBeGreaterThan(0);
    expect([...d.state.propHealth]).toEqual([1, 1, 1, 1]);
    // (struck, nothing chipped: no prop's health went down)
    expect(d.hits.chipped).toBe(0);
    expect(d.hits.broken).toBe(0);
    expect(d.hits.last!.result).toBe("none");
  });
  test("leant on at 0.3 m/s (under STRIKE_MIN_MS): held, no strike — but in contact", () => {
    // (its front props' spheres 3 cm short of the wall at 3 m)
    const reach = Math.max(...af.rotors.map((k) => k.x)) + af.prop.diameter / 2;
    const d = thrown(wall, [3 - reach - 0.03, 0, 5], [0.3, 0, 0]);
    let xMax = -Infinity;
    fly(d, 0.6, () => (xMax = Math.max(xMax, d.state.p[0]! + reach)));
    // (it reached the wall and the wall stopped it: its 0.3 m/s gone)
    expect(xMax).toBeGreaterThan(2.995);
    expect(xMax).toBeLessThan(3.01);
    expect(d.state.v[0]).toBeLessThan(0.1);
    expect(d.hits.count).toBe(0);
  });
  test("bounced off and thrown at it again: a strike again; also when its set emptied while it was against it (a tile gone and back)", () => {
    for (const gone of [false, true]) {
      let list = wall;
      const d = thrown(wall, [0, 0, 5], [10, 0, 0]);
      const q0 = [...d.state.q];
      d.collect = () => list;
      let k = 0;
      while (d.hits.count === 0 && k++ < 240) fly(d, 1 / 240);
      // (its front props in the wall: its set emptied — or kept — while it is sent back west 1 m)
      if (gone) list = [];
      d.state.v.set([-5, 0, 0]);
      fly(d, 0.25);
      list = wall;
      // (thrown again as the first time — its attitude, still, 1.5 m from the wall —: the same front props meet it)
      d.state.q.set(q0);
      d.state.w.fill(0);
      d.state.p.set([1.5, 0, 5]);
      const was = d.hits.count;
      d.state.v.set([10, 0, 0]);
      fly(d, 0.3);
      expect(d.hits.count - was).toBe(2);
      expect([1, 3]).toContain(d.hits.last!.prop);
    }
  });
  test("a 30 cm parapet at 30 m/s: never through (8 kHz: under 4 mm a step); witness — without the set, through", () => {
    const parapet = [prism(box(5, -10, 5.3, 10), 0, 20)];
    const d = thrown(parapet, [0, 0, 5], [30, 0, 0]);
    let xMax = -Infinity;
    fly(d, 0.5, () => (xMax = Math.max(xMax, d.state.p[0]!)));
    expect(xMax).toBeLessThan(5);
    const free = thrown([], [0, 0, 5], [30, 0, 0]);
    fly(free, 0.5);
    expect(free.state.p[0]).toBeGreaterThan(10);
  });
});

describe("against trees", () => {
  test("into a crown at 3 m/s: the foliage holds it and chips the props it meets (over 2 m/s), none broken", () => {
    const crown = [ellipsoid(4, 0, 5, 2, 2, 2)];
    const d = thrown(crown, [1.2, 0, 5.5], [3, 0, 0]);
    fly(d, 0.5);
    expect(d.hits.last!.mat).toBe("foliage");
    expect(d.hits.chipped).toBeGreaterThan(0);
    expect(d.hits.broken).toBe(0);
    expect(Math.min(...d.state.propHealth)).toBeCloseTo(0.6, 9);
    // (soft: in it, not through it — its centre short of the crown's centre)
    expect(d.state.p[0]).toBeLessThan(4);
  });
  test("a trunk at 6 m/s: wood stops it, its front props chipped (4 < 6 < 8)", () => {
    const trunk = [cylinder(3, 0, 0.25, 0, 8)];
    const d = thrown(trunk, [0, 0, 3], [6, 0, 0]);
    fly(d, 0.5);
    expect(d.hits.last!.mat).toBe("wood");
    expect(d.state.p[0]).toBeLessThan(3);
    expect(d.hits.chipped).toBeGreaterThan(0);
  });
});

describe("on a roof, under a deck", () => {
  test("dropped on a flat roof at 10 m: it rests on it (the ground there), not through it", () => {
    const roof = [prism(box(-5, -5, 5, 5), 0, 10)];
    const d = thrown(roof, [0, 0, 11], [0, 0, 0]);
    fly(d, 2);
    expect(d.state.p[2]).toBeGreaterThan(10);
    expect(d.state.p[2]).toBeLessThan(10.2);
    expect(d.onGround).toBe(true);
    expect(Math.hypot(...d.state.v)).toBeLessThan(0.05);
  });
  test("under a deck 6–7 m up, flying across at 2 m: free, no strike", () => {
    const deck = [prism(box(2, -10, 12, 10), 6, 7)];
    const d = thrown(deck, [0, 0, 2], [10, 0, 3]);
    fly(d, 0.4);
    expect(d.hits.count).toBe(0);
    expect(d.state.p[0]).toBeGreaterThan(3);
    // (thrown up into it from below: a strike on its intrados — `ceiling` —, stopped under it)
    const up = thrown(deck, [5, 0, 4], [0, 0, 8]);
    let zMax = -Infinity;
    fly(up, 0.4, () => (zMax = Math.max(zMax, up.state.p[2]!)));
    expect(up.hits.ceiling).toBeGreaterThan(0);
    expect(zMax).toBeLessThan(6);
    expect(d.hits.ceiling).toBe(0);
  });
});

describe("its props", () => {
  test("a new placing puts new props on and forgets the strikes", () => {
    const d = thrown([prism(box(3, -10, 13, 10), 0, 20)], [0, 0, 5], [10, 0, 0]);
    fly(d, 0.5);
    expect(d.hits.broken).toBe(2);
    d.place(HERE);
    expect([...d.state.propHealth]).toEqual([1, 1, 1, 1]);
    expect(d.hits).toMatchObject({ count: 0, chipped: 0, broken: 0, last: null });
  });
  test("a chipped prop shakes the gyro more (its imbalance), the same rotor speeds", () => {
    const d = new DroneFlight(af, () => 0, HERE);
    const s = d.state;
    s.rotor.fill(2000);
    const rms = (health: number) => {
      s.propHealth.fill(1);
      s.propHealth[0] = health;
      const g = new GyroSensor(af.imu, 8000, 7);
      let sum = 0;
      for (let i = 0; i < 8000; i++) {
        const r = g.sample(s, 1 / 8000);
        sum += r[0]! ** 2;
      }
      return Math.sqrt(sum / 8000);
    };
    const whole = rms(1);
    expect(rms(0.6)).toBeGreaterThan(1.1 * whole);
    expect(rms(0)).toBeGreaterThan(1.5 * whole);
  });
});

describe("its props' rims (the ground under its back)", () => {
  test("each rim's lowest point: a prop's radius from its hub, towards the ground; the hub itself when the disc lies flat", () => {
    const rp = af.prop.diameter / 2;
    const pts = contactPoints(af).map((): [number, number, number] => [9, 9, 9]);
    const at = pts.length - af.rotors.length;
    // (the ground's downward normal in the body frame: tilted 30° about its x axis — down and towards its left)
    rimPoints(af, [0, Math.sin(30 * DEG), -Math.cos(30 * DEG)], pts, at);
    af.rotors.forEach((r, i) => {
      expect(pts[at + i]![0]).toBeCloseTo(r.x, 12);
      expect(pts[at + i]![1]).toBeCloseTo(r.y + rp, 12);
      expect(pts[at + i]![2]).toBeCloseTo(r.z, 12);
    });
    rimPoints(af, [0, 0, -1], pts, at);
    af.rotors.forEach((r, i) => expect(pts[at + i]).toEqual([r.x, r.y, r.z]));
  });
});

describe("upside down on the ground: the turtle", () => {
  test("it lies on its back (its top, not through the ground); the turtle's roll stick flips it upright; released, it sits on its feet", () => {
    const d = new DroneFlight(af, () => 0, HERE);
    d.state.q.set([0, 1, 0, 0]);
    d.state.p.set([0, 0, FRAME_ABOVE_M + 0.01]);
    const r = idleRadio();
    r.switches.crashflip = true;
    const step = (s: number) => {
      for (let i = 0; i < Math.round(s * 240); i++) d.advance(1 / 240, r);
    };
    step(5.2);
    // (on its back: its centre its top's height over the ground, its up axis down — tipped onto two props' tips, ~15°)
    expect(d.onGround).toBe(true);
    expect(d.state.p[2]).toBeGreaterThan(0.03);
    expect(d.state.p[2]).toBeLessThan(0.05);
    expect(d.localAxes()[2][2]).toBeLessThan(-0.9);
    r.switches.arm = true;
    step(0.1);
    expect(d.fc.arming.crashFlip).toBe(true);
    // (the roll stick full: one side's props spin backwards and lever it over)
    r.roll = 1;
    let t = 0;
    while (d.localAxes()[2][2] < 0.5 && t < 3) {
      step(0.05);
      t += 0.05;
    }
    expect(d.localAxes()[2][2]).toBeGreaterThan(0.5);
    r.roll = 0;
    r.switches.crashflip = false;
    step(1.5);
    expect(d.fc.arming.armed).toBe(false);
    expect(d.onGround).toBe(true);
    expect(d.localAxes()[2][2]).toBeGreaterThan(0.95);
  });
  /** on its back, armed in turtle, the roll stick held full `s` seconds (a key): its fastest turn [°/s], then its up axis */
  function heldTurtle(config: FcConfig, s: number) {
    const d = new DroneFlight(af, () => 0, HERE, config);
    d.state.q.set([0, 1, 0, 0]);
    d.state.p.set([0, 0, FRAME_ABOVE_M + 0.01]);
    const r = idleRadio();
    r.switches.crashflip = true;
    for (let i = 0; i < 240 * 5.2; i++) d.advance(1 / 240, r);
    r.switches.arm = true;
    for (let i = 0; i < 24; i++) d.advance(1 / 240, r);
    r.roll = 1;
    let wMax = 0;
    for (let i = 0; i < 240 * s; i++) {
      d.advance(1 / 240, r);
      wMax = Math.max(wMax, Math.hypot(d.state.w[0]!, d.state.w[1]!, d.state.w[2]!) / DEG);
    }
    return { wMax, up: d.localAxes()[2][2], w: Math.hypot(d.state.w[0]!, d.state.w[1]!, d.state.w[2]!) / DEG };
  }
  test("the game's crash flip (GAME_CRASHFLIP_RATE 30, Betaflight's race-pro value): a key held 3 s turns it upright and stops there", () => {
    expect(gameFcConfig().mixer.crashflipRate).toBe(GAME_CRASHFLIP_RATE);
    const h = heldTurtle(gameFcConfig(), 3);
    expect(h.up).toBeGreaterThan(0.95);
    expect(h.w).toBeLessThan(20);
    expect(h.wMax).toBeLessThan(1500);
  });
  test("witness: Betaflight's attenuators off (crashflip_rate 0), the same key spins it over and over", () => {
    const h = heldTurtle(defaultFcConfig(), 3);
    expect(defaultFcConfig().mixer.crashflipRate).toBe(0);
    expect(h.wMax).toBeGreaterThan(3000);
  });
  test("witness: without the turtle's switch it stays on its back", () => {
    const d = new DroneFlight(af, () => 0, HERE);
    d.state.q.set([0, 1, 0, 0]);
    d.state.p.set([0, 0, FRAME_ABOVE_M + 0.01]);
    const r = idleRadio();
    for (let i = 0; i < 240 * 6; i++) d.advance(1 / 240, r);
    r.roll = 1;
    r.switches.arm = true;
    for (let i = 0; i < 240 * 2; i++) d.advance(1 / 240, r);
    expect(d.fc.arming.armed).toBe(false);
    expect(d.localAxes()[2][2]).toBeLessThan(-0.9);
  });
});

describe("the empty pack (DS4)", () => {
  /** armed in Angle, full throttle for `s` seconds: its highest and its last height [m] */
  function fullThrottle(soc: number, s: number) {
    const d = new DroneFlight(af, () => 0, HERE);
    Object.assign(d.state.battery, freshBattery(af.battery, soc));
    const r = idleRadio();
    r.switches.angle = true;
    for (let i = 0; i < 240 * 5.2; i++) d.advance(1 / 240, r);
    r.switches.arm = true;
    for (let i = 0; i < 24; i++) d.advance(1 / 240, r);
    r.throttle = 1;
    let top = 0;
    for (let i = 0; i < 240 * s; i++) {
      d.advance(1 / 240, r);
      top = Math.max(top, d.state.p[2]!);
    }
    return { top, last: d.state.p[2]!, d };
  }
  test("empty, full throttle: a last hop on its dregs, then it cannot hold itself up and comes down; witness — a full pack climbs on", () => {
    const empty = fullThrottle(0, 8);
    expect(empty.top).toBeLessThan(40);
    expect(empty.last).toBeLessThan(1);
    expect(empty.d.state.battery.voltage).toBeLessThan(2);
    const full = fullThrottle(1, 3);
    expect(full.top).toBeGreaterThan(80);
  });
});

describe("set down against a shape (DS4)", () => {
  test("placed overlapping a wall: put out of it, no throw, no strike; witness — flown into it, struck", () => {
    // (nose east, the wall's face 3 cm inside its front props' reach: their spheres 3 cm into it)
    const reach = Math.max(...af.rotors.map((k) => k.x)) + af.prop.diameter / 2;
    const set = [prism(box(reach - 0.03, -10, 10, 10), -1, 20)];
    const d = thrown(set, [0, 0, 1], [0, 0, 0]);
    const r = idleRadio();
    /** its spheres' deepest way into the wall [m] */
    const deepest = () => {
      const K = newContact();
      const [f, l, u] = d.localAxes();
      const p = d.state.p;
      let most = 0;
      for (const S of collisionSpheres(af)) {
        const o = [0, 1, 2].map((k) => S.c[0] * f[k]! + S.c[1] * l[k]! + S.c[2] * u[k]!);
        if (deepestContact(set, p[0]! + o[0]!, p[1]! + o[1]!, p[2]! + o[2]!, S.r, K)) most = Math.max(most, K.depth);
      }
      return most;
    };
    expect(deepest()).toBeCloseTo(0.03, 3);
    d.advance(1 / 240, r);
    // (out of it at once — none of its spheres in it by more than a step's spring —, no throw, no strike)
    expect(deepest()).toBeLessThan(0.003);
    expect(Math.hypot(...d.state.v)).toBeLessThan(0.5);
    expect(d.hits.count).toBe(0);
    for (let i = 0; i < 120; i++) d.advance(1 / 240, r);
    expect(Math.hypot(d.state.v[0]!, d.state.v[1]!)).toBeLessThan(0.5);
    expect(d.state.p[0]).toBeGreaterThan(-0.2);
    const flown = thrown([prism(box(0.5, -10, 10, 10), -1, 20)], [0, 0, 3], [4, 0, 0]);
    fly(flown, 0.3);
    expect(flown.hits.count).toBeGreaterThan(0);
  });
  test("placed overlapping a wall to its north, or under a deck: put out of it the same way — sideways, downwards", () => {
    const pr = af.prop.diameter / 2;
    // (nose east: its left props north — their spheres 3 cm into a wall there; its props' discs 3 cm into a deck's underside)
    const north = Math.max(...af.rotors.map((k) => k.y)) + pr - 0.03;
    const up = 1 + Math.max(...af.rotors.map((k) => k.z)) + pr - 0.03;
    for (const set of [[prism(box(-10, north, 10, 10), -1, 20)], [prism(box(-10, -10, 10, 10), up, up + 0.5)]]) {
      const d = thrown(set, [0, 0, 1], [0, 0, 0]);
      const deepest = () => {
        const K = newContact();
        const [f, l, u] = d.localAxes();
        const p = d.state.p;
        let most = 0;
        for (const S of collisionSpheres(af)) {
          const o = [0, 1, 2].map((k) => S.c[0] * f[k]! + S.c[1] * l[k]! + S.c[2] * u[k]!);
          if (deepestContact(set, p[0]! + o[0]!, p[1]! + o[1]!, p[2]! + o[2]!, S.r, K)) most = Math.max(most, K.depth);
        }
        return most;
      };
      expect(deepest()).toBeCloseTo(0.03, 3);
      d.advance(1 / 240, idleRadio());
      expect(deepest()).toBeLessThan(0.003);
      expect(d.hits.count).toBe(0);
    }
  });
});
