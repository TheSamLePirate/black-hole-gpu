// PLAN-DRONE-SIM-AAA DS5: the air in the flight (src/drone/dynamics.ts, flight.ts) — each rotor's height over the ground along its
// axis (the ground's plane, a roof under its hub); the ground effect's cushion (a slower rotor holds the hover near the ground) and
// its levelling torque (the rotors nearer the ground lift more); the vortex ring's loss at a fixed rotor speed in a vertical descent
// (at most 20 %, none in climb); the propwash seen in the drone's rates under its flight controller — the plan's criterion: strong in
// a descent through its wake, absent in hover and in climb.
import { afterAll, describe, expect, test } from "bun:test";
import { droneApi } from "../src/drone/api";
import { ourGroundPose } from "../src/game/place";
import { setGroundRelief } from "../src/system/our-surface";
import { flight, resetFlights } from "./helpers/flight";
import { inducedVh, VRS_LOSS_MAX } from "../src/drone/air";
import { quadX } from "../src/drone/airframe";
import { prism } from "../src/drone/colliders";
import { defaultEnv, hoverDuty, newSimState, stepDynamics } from "../src/drone/dynamics";
import { idleRadio } from "../src/drone/fc/controller";
import { DroneFlight } from "../src/drone/flight";
import { FPV5_FREESTYLE as af } from "../src/drone/presets";
import { propForces } from "../src/drone/prop";

afterAll(() => setGroundRelief("earth", null));

const DEG = Math.PI / 180;
const HERE = { lat: 48.9694 * DEG, lon: 2.4414 * DEG, heading: 90 * DEG };
const R = af.prop.diameter / 2;
const box = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0];

/** armed in Angle past the boot grace, its throttle a PI holding `target` (a height [m] or a climb rate [m/s]) */
function flown(mode: "height" | "climb", target: number, from = 0) {
  const d = new DroneFlight(af, () => 0, HERE);
  const r = idleRadio();
  r.switches.angle = true;
  for (let i = 0; i < 240 * 5.2; i++) d.advance(1 / 240, r);
  r.switches.arm = true;
  for (let i = 0; i < 24; i++) d.advance(1 / 240, r);
  if (from > 0) {
    d.state.p[2] = from;
    d.state.v.fill(0);
  }
  let i = 0;
  const fly = (s: number, each?: () => void) => {
    for (let k = 0; k < Math.round(s * 240); k++) {
      const s0 = d.state;
      const e = mode === "height" ? target - s0.p[2]! - 0.8 * s0.v[2]! : target - s0.v[2]!;
      i = Math.max(-0.3, Math.min(0.3, i + e * (mode === "height" ? 0.002 : 0.003)));
      // (the radio's throttle stick: −1 down, +1 up)
      const thr = Math.max(0, Math.min(1, 0.2 + i + (mode === "height" ? 0.15 : 0.05) * e));
      r.throttle = 2 * thr - 1;
      d.advance(1 / 240, r);
      each?.();
    }
  };
  return { d, r, fly };
}
const meanRotor = (d: DroneFlight) => d.state.rotor.reduce((s, w) => s + w, 0) / d.state.rotor.length;

describe("each rotor's height over the ground (flight.ts)", () => {
  test("level over flat ground: its hub's height; tilted, longer along its axis; over a roof, the roof's", () => {
    const d = new DroneFlight(af, () => 0, HERE);
    d.state.p.set([0, 0, 0.5]);
    d.advance(1 / 240, idleRadio());
    for (const g of d.gap) expect(g).toBeCloseTo(d.state.p[2]!, 3);
    // (rolled 30°: each rotor's axis meets the ground farther than its height — its rotors 4 cm over its centre: their hubs, not
    // the centre, measured)
    const hi = { ...af, rotors: quadX(0.225, 0.04) };
    const t = new DroneFlight(hi, () => 0, HERE);
    t.state.p.set([0, 0, 2]);
    t.state.q.set([Math.cos(15 * DEG), Math.sin(15 * DEG), 0, 0]);
    t.advance(1 / 8000, idleRadio());
    const ax = t.localAxes();
    hi.rotors.forEach((r, i) => {
      const hz = t.state.p[2]! + ax[0][2] * r.x + ax[1][2] * r.y + ax[2][2] * r.z;
      expect(t.gap[i]!).toBeCloseTo(hz / Math.cos(30 * DEG), 2);
    });
    // (half over a roof 1,5 m up, half over the street: the roof's rotors see it)
    const roof = new DroneFlight(af, () => 0, HERE);
    roof.collect = () => [prism(box(-10, 0, 10, 10), 0, 1.5)];
    roof.state.p.set([0, 0, 1.6]);
    roof.advance(1 / 240, idleRadio());
    const left = roof.localAxes()[1];
    af.rotors.forEach((r, i) => {
      // (nose east: the rotors on its left — y > 0 in the body — over the roof, north)
      const north = left[1] * r.y + roof.localAxes()[0][1] * r.x;
      if (north > 0) expect(roof.gap[i]!).toBeLessThan(0.2);
      else expect(roof.gap[i]!).toBeGreaterThan(1.4);
    });
  });
  test("on a slope, yawed, pitched and rolled, half over a roof: each rotor's gap as an oracle written apart finds it", () => {
    // (the ground rising 20 % east and falling 10 % north — its plane fitted by the flight's three probes —, a roof 1,5 m up over
    // the north half, the drone straddling its edge; its rotors 4 cm over its centre)
    const M = 6_371_000;
    const slope = (lat: number, lon: number) => 100 + 0.2 * (lon - HERE.lon) * M * Math.cos(HERE.lat) - 0.1 * (lat - HERE.lat) * M;
    const hi = { ...af, rotors: quadX(0.225, 0.04) };
    const d = new DroneFlight(hi, slope, HERE);
    d.collect = () => [prism(box(-10, 0, 10, 10), -5, 1.5)];
    d.state.p.set([0.05, 0.03, 1.8]);
    // (yaw 30°, pitch 20°, roll −15°: z-y-x)
    const [y, p, r] = [30 * DEG, 20 * DEG, -15 * DEG];
    const [cy, sy, cp, sp, cr, sr] = [Math.cos(y / 2), Math.sin(y / 2), Math.cos(p / 2), Math.sin(p / 2), Math.cos(r / 2), Math.sin(r / 2)];
    d.state.q.set([cr * cp * cy + sr * sp * sy, sr * cp * cy - cr * sp * sy, cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy]);
    d.advance(1 / 8000, idleRadio());
    const G = d.ground;
    expect(Math.abs(G.gx)).toBeGreaterThan(0.15);
    expect(Math.abs(G.gy)).toBeGreaterThan(0.05);
    const [ax, ay, az] = d.localAxes();
    const s = d.state;
    let roofs = 0;
    hi.rotors.forEach((rr, i) => {
      const hub = [0, 1, 2].map((k) => s.p[k]! + ax[k]! * rr.x + ay[k]! * rr.y + az[k]! * rr.z);
      const down = [-az[0]!, -az[1]!, -az[2]!];
      // the plane z = h + gx·x + gy·y met along hub + t·down
      const den = G.gx * down[0]! + G.gy * down[1]! - down[2]!;
      let want = den > 0.2 ? (hub[2]! - G.h - G.gx * hub[0]! - G.gy * hub[1]!) / den : Number.POSITIVE_INFINITY;
      // the roof under the hub (its outline, its top under the hub)
      // (its axis pointing down enough: −down·up > 0,2)
      if (hub[0]! > -10 && hub[0]! < 10 && hub[1]! > 0 && hub[1]! < 10 && 1.5 <= hub[2]! + 0.1 && -down[2]! > 0.2) {
        want = Math.min(want, Math.max(0, (hub[2]! - 1.5) / -down[2]!));
        roofs++;
      }
      expect(d.gap[i]!).toBeCloseTo(want, 6);
    });
    // (both sides of the edge flown over)
    expect(roofs).toBeGreaterThan(0);
    expect(roofs).toBeLessThan(4);
  });
  test("a rotor dipping just under a roof's top (within its 10 cm): its gap 0, never below", () => {
    const d = new DroneFlight(af, () => 0, HERE);
    d.collect = () => [prism(box(-10, -10, 10, 10), 0, 1.5)];
    d.state.p.set([0, 0, 1.45]);
    d.advance(1 / 8000, idleRadio());
    for (const g of d.gap) expect(g).toBe(0);
  });
  test("on its side or on its back, over the ground or a roof: no surface along its axis (Infinity); a roof above it, not its floor", () => {
    for (const deg of [85, 120, 180]) {
      const d = new DroneFlight(af, () => 0, HERE);
      d.collect = () => [prism(box(-10, -10, 10, 10), 0, 1)];
      d.state.p.set([0, 0, 1.3]);
      d.state.q.set([Math.cos((deg / 2) * DEG), Math.sin((deg / 2) * DEG), 0, 0]);
      d.advance(1 / 8000, idleRadio());
      for (const g of d.gap) expect(g).toBe(Number.POSITIVE_INFINITY);
    }
    // (the witness: tilted 60°, its axis still meets the roof — 0,3 m over it, about twice that along its axis)
    const w = new DroneFlight(af, () => 0, HERE);
    w.collect = () => [prism(box(-10, -10, 10, 10), 0, 1)];
    w.state.p.set([0, 0, 1.3]);
    w.state.q.set([Math.cos(30 * DEG), Math.sin(30 * DEG), 0, 0]);
    w.advance(1 / 8000, idleRadio());
    for (const g of w.gap) expect(g).toBeLessThan(1.2);
    // (under a deck 3 m up, 1 m over the street: the street's, not the deck's)
    const u = new DroneFlight(af, () => 0, HERE);
    u.collect = () => [prism(box(-10, -10, 10, 10), 3, 3.5)];
    u.state.p.set([0, 0, 1]);
    u.advance(1 / 240, idleRadio());
    for (const g of u.gap) expect(g).toBeCloseTo(u.state.p[2]!, 2);
  });
});

describe("the ground effect in flight", () => {
  test("the hover held 8 cm up takes slower rotors than 3 m up (its cushion); witness — 3 m and 5 m alike", () => {
    const at = (h: number) => {
      const f = flown("height", h);
      f.fly(8);
      let w = 0,
        zMin = 1e9,
        zMax = -1e9;
      f.fly(4, () => {
        w += meanRotor(f.d) / 960;
        zMin = Math.min(zMin, f.d.state.p[2]!);
        zMax = Math.max(zMax, f.d.state.p[2]!);
      });
      return { w, z: f.d.state.p[2]!, swing: zMax - zMin };
    };
    const low = at(0.08),
      mid = at(3),
      high = at(5);
    console.log(
      `  hover's rotor speed: 8 cm ${low.w.toFixed(0)}, 3 m ${mid.w.toFixed(0)}, 5 m ${high.w.toFixed(0)} rad/s (swings ${[low, mid, high].map((x) => x.swing.toFixed(2)).join(", ")} m)`,
    );
    expect(Math.abs(low.z - 0.08)).toBeLessThan(0.03);
    expect(mid.swing).toBeLessThan(0.2);
    // (the thrust ∝ ω²: a gain g near the ground needs ω/√g — Kan's 1,1–1,3 at 1–1,5R gives 0,87–0,95)
    expect(low.w / mid.w).toBeLessThan(0.97);
    expect(low.w / mid.w).toBeGreaterThan(0.85);
    expect(Math.abs(mid.w / high.w - 1)).toBeLessThan(0.005);
  });
  test("its levelling torque: rolled near the ground, its lower rotors lift more — the roll pushed back towards level", () => {
    const env = defaultEnv();
    const roll = (gaps: number[] | null) => {
      const s = newSimState(af);
      s.rotor.fill(hoverDuty(af, env, s.battery.voltage).omega);
      env.groundGap = gaps ? Float64Array.from(gaps) : undefined;
      const duty = new Array(4).fill(hoverDuty(af, env, s.battery.voltage).duty);
      for (let k = 0; k < 40; k++) stepDynamics(af, s, duty, env, 1 / 8000);
      return s.w[0]!;
    };
    // (the rotors on its left — y > 0 — 5 cm over the ground, those on its right 30 cm: it rolls right, away, up on its left)
    const gaps = af.rotors.map((r) => (r.y > 0 ? 0.05 : 0.3));
    expect(roll(gaps)).toBeGreaterThan(0.05);
    // (the witness: no ground, no roll)
    expect(Math.abs(roll(null))).toBeLessThan(1e-6);
  });
});

describe("the vortex ring at a fixed rotor speed (AIR-DS5 §5.2)", () => {
  /** its rotors held at hover's speed, the drone moved through the air at a steady (vx, vz): the mean thrust over the prop's own
   *  (its J law, prop.ts: the air's share alone) */
  function thrustShare(vx: number, vz: number) {
    const env = defaultEnv();
    const s = newSimState(af);
    const h = hoverDuty(af, env, s.battery.voltage);
    const T0 = propForces(af.prop, h.omega, vz, env.rho, { thrust: 0, torque: 0, dqdw: 0, j: 0 }).thrust;
    let sum = 0,
      n = 0;
    for (let k = 0; k < 8000 * 1.5; k++) {
      s.rotor.fill(h.omega);
      s.v.set([vx, 0, vz]);
      s.w.fill(0);
      s.q.set([1, 0, 0, 0]);
      stepDynamics(af, s, [0, 0, 0, 0], env, 1 / 8000);
      if (k > 8000 * 0.5) {
        sum += s.thrust.reduce((a, b) => a + b, 0) / 4;
        n++;
      }
    }
    return sum / n / T0;
  }
  const vh = inducedVh((af.mass * 9.80665) / 4, R, 1.225);
  test("at 1,2 vh of descent: 20 % lost (Veismann's mean maximum), within his ±; in climb and blown sideways past 0,95 vh, none", () => {
    const core = thrustShare(0, -1.2 * vh);
    expect(core).toBeGreaterThan(1 - VRS_LOSS_MAX - 0.03);
    expect(core).toBeLessThan(1 - VRS_LOSS_MAX + 0.03);
    expect(thrustShare(0, 1.2 * vh)).toBeCloseTo(1, 4);
    expect(thrustShare(0, 0)).toBeCloseTo(1, 4);
    // (sideways at vh through the ring's band: blown away — its loss gone)
    expect(thrustShare(vh, -1.2 * vh)).toBeGreaterThan(core + 0.1);
  });
});

describe("the propwash in its rates, under its flight controller (the plan's DS5 criterion)", () => {
  /** its roll and pitch rates' power above ~5 Hz [(rad/s)²], climbing at `vz` [m/s] held by its throttle, from 400 m */
  function washPower(vz: number) {
    const f = flown("climb", vz, 400);
    f.fly(3);
    const xs: number[][] = [];
    // (and the air's own share: how far any rotor's ring factor and its noise left neutral)
    let airOff = 0;
    f.fly(4, () => {
      xs.push([f.d.state.w[0]!, f.d.state.w[1]!]);
      for (let i = 0; i < 4; i++) airOff = Math.max(airOff, Math.abs(f.d.state.air.ring[i]! - 1), Math.abs(f.d.state.air.noise[i]!));
    });
    // (the slow part taken out: each sample less its 0,2 s mean — about a 5 Hz high-pass)
    const W = 48;
    let p = 0,
      n = 0;
    for (let k = W; k < xs.length - W; k++) {
      for (const a of [0, 1]) {
        let m = 0;
        for (let j = -W / 2; j < W / 2; j++) m += xs[k + j]![a]! / W;
        p += (xs[k]![a]! - m) ** 2;
      }
      n++;
    }
    return { p: p / n, vz: f.d.state.v[2]!, airOff };
  }
  test("descending through its wake: ten times the hover's at least; in hover and climb the air adds nothing to it — exactly", () => {
    const hover = washPower(0);
    const down = washPower(-8);
    const up = washPower(8);
    console.log(
      `  rates' power > 5 Hz: hover ${hover.p.toExponential(2)}, descent ${down.p.toExponential(2)} (${down.vz.toFixed(1)} m/s), climb ${up.p.toExponential(2)} (${up.vz.toFixed(1)} m/s)`,
    );
    expect(down.vz).toBeLessThan(-6);
    expect(down.p).toBeGreaterThan(10 * hover.p);
    expect(down.airOff).toBeGreaterThan(0.1);
    // (the hover's and the climb's rates move by the gyro's vibration — more with the rotors' speed —, never by the air: every
    // rotor's ring factor 1 and its noise never drawn)
    expect(hover.airOff).toBe(0);
    expect(up.airOff).toBe(0);
  });
});

describe("the game's wind on the drone (DS5: the weather's mean wind, Dryden's turbulence, its gusts — wind.ts)", () => {
  /** taken at Edwards, armed in Angle, its throttle holding 10 m over the ground for 6 s at the wind's level: how far it drifted [m] */
  function drift(level: 0 | 2) {
    resetFlights();
    setGroundRelief("earth", () => 702);
    const g = ourGroundPose("earth", 34.905, -117.884, 0);
    const run = flight({ ...g, landed: g.landed }, false, "f35");
    run.c.s.wind = level;
    run.c.onJetStart = () => {};
    run.fly(0.2);
    // (the jet's wind, in its home frame — what motion.ts subtracts for a jet's air speed)
    const jetHome = run.c.windHome;
    droneApi(run.c).fly();
    run.fly(5.5);
    // (armed its throttle down — up before its next loop, Betaflight would refuse: THROTTLE)
    run.c.pilot.throttle = 0;
    run.c.droneArm(true);
    run.fly(0.2);
    const F = run.c.droneRun!.flight;
    expect(F.fc.arming.armed).toBe(true);
    let i = 0;
    const hold = (s: number) => {
      // (the harness's frame: 1/30 s — fly() rounds to its frames)
      for (let k = 0; k < Math.round(s * 30); k++) {
        const e = 10 - (F.heightOverGround() ?? 0) - 0.8 * F.state.v[2]!;
        i = Math.max(-0.3, Math.min(0.3, i + e * 0.002));
        run.c.pilot.throttle = Math.max(0, Math.min(1, 0.2 + i + 0.15 * e));
        run.fly(1 / 30);
      }
    };
    hold(6);
    const p0 = [...F.state.p];
    hold(6);
    const dx = F.state.p[0]! - p0[0]!;
    const dy = F.state.p[1]! - p0[1]!;
    const wind = Math.hypot(F.env.wind[0]!, F.env.wind[1]!);
    const d = Math.hypot(dx, dy);
    // (the cosine between its drift and the air's motion: downwind, near 1)
    const along = d > 0 && wind > 0 ? (dx * F.env.wind[0]! + dy * F.env.wind[1]!) / (d * wind) : 0;
    const w = [...F.env.wind];
    const now = run.c.windNow;
    const wx = run.c.weatherNow;
    const home = run.c.windHome;
    // (then the wind set to calm in flight: the air still at once, nothing said of it)
    run.c.s.wind = 0;
    run.c.s.weather = "fair";
    hold(0.5);
    const after = { wind: [...F.env.wind], now: run.c.windNow, wx: run.c.weatherNow };
    return { d, wind, w, along, now, wx, jetHome, home, after };
  }
  test("a moderate wind (9 m/s at 10 m) carries it off downwind; the witness — calm, it holds its place", () => {
    const windy = drift(2);
    const calm = drift(0);
    console.log(`  6 s at 10 m: drifted ${windy.d.toFixed(1)} m in a ${windy.wind.toFixed(1)} m/s wind; ${calm.d.toFixed(2)} m calm`);
    expect(windy.wind).toBeGreaterThan(4);
    expect(windy.now?.speed).toBeCloseTo(windy.wind, 6);
    // (the air's speed, near enough: its drag carries it along, it cannot outrun it — the gusts aside)
    expect(windy.d / 6).toBeGreaterThan(0.6 * windy.wind);
    expect(windy.d / 6).toBeLessThan(1.6 * windy.wind);
    expect(windy.along).toBeGreaterThan(0.9);
    // (said as a wind comes from: its bearing the air's motion turned back — 0 from the north, 90 from the east)
    expect(windy.now!.from).toBeGreaterThanOrEqual(0);
    expect(windy.now!.from).toBeLessThan(360);
    const from = (windy.now!.from * Math.PI) / 180;
    expect(-Math.sin(from) * windy.wind).toBeCloseTo(windy.w[0]!, 6);
    expect(-Math.cos(from) * windy.wind).toBeCloseTo(windy.w[1]!, 6);
    expect(windy.wx).not.toBe(null);
    // (the jet's home-frame wind not left for the drone: it flies in its own frame — witness, the jet had one)
    expect(windy.jetHome).not.toBe(null);
    expect(windy.home).toBe(null);
    // (calmed in flight: the air still, its wind and weather no longer said)
    expect(windy.after.wind).toEqual([0, 0, 0]);
    expect(windy.after.now).toBe(null);
    expect(windy.after.wx).toBe(null);
    expect(calm.wind).toBe(0);
    expect(calm.now).toBe(null);
    expect(calm.d).toBeLessThan(0.5);
  });
});
