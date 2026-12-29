import { afterAll, afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { setNearBuildingsSolids } from "../src/system/scenery-contact";
import { freshAfcs, type Sensed, type Sticks, stepAfcs } from "../src/heli/afcs";
import { stripOn } from "../src/controller/heliaids";
import type { HeliRun } from "../src/controller/heliflight";
import { cylinder } from "../src/drone/colliders";
import { heliApi } from "../src/heli/api";
import { t } from "../src/i18n";
import { alertsOf } from "../src/ui/hud/alerts";
import { HeliFlight } from "../src/heli/flight";
import { MACHINES } from "../src/heli/machines";
import { clearStrip, GO, keepClear, KEEP, STRIP, type StripPlan, type StripSeen, stripCost, tourSpeed, tourStep } from "../src/heli/nav";
import { ourGroundPose } from "../src/game/place";
import { setGroundRelief } from "../src/system/our-surface";
import type { Vec3 } from "../src/math/vec3";
import { wgs84Inverse } from "../src/system/ellipsoid";
import { flight, resetFlights } from "./helpers/flight";

// H9 (docs/PLAN-NAVETTE-HELICOPTERES.md): what makes the helicopters easy. Their laws alone — the ground ahead cleared, the turn round a place, the
// clearest strip, the autorotation flown whole —, then the orders in the game (controller/heliaids.ts): steadied, home, the nearest airfield,
// round a place, the protections, the help kept from one flight to the next.
setDefaultTimeout(120_000);
const D = 180 / Math.PI;
const M = 6_371_000;
const LET_GO: Sticks = { roll: 0, pitch: 0, yaw: 0, lever: 0, climb: 0 };
afterEach(() => setNearBuildingsSolids(null));
afterAll(() => {
  resetFlights();
  setGroundRelief("earth", null);
});

describe("the ground ahead cleared", () => {
  const flat = (h: number) => () => h;
  test("slow: nothing asked, it lands where it is flown; fast and high: nothing but no sinking under its clearance", () => {
    expect(keepClear({ v: KEEP.from - 0.1, height: 3, ahead: flat(0) })).toBeNull();
    expect(keepClear({ v: 40, height: 3, ahead: () => null })).toBeNull();
    const S = keepClear({ v: 40, height: 300, ahead: flat(0) })!;
    // (down to thirty metres within its fourteen seconds: no faster)
    expect(S.climb).toBeWithin(-25, -15);
    expect(S.speed).toBe(Number.POSITIVE_INFINITY);
    expect(keepClear({ v: 40, height: KEEP.over, ahead: flat(0) })!.climb).toBeCloseTo(0, 9);
    expect(keepClear({ v: 40, height: 10, ahead: flat(0) })!.climb).toBe(GO.up);
  });
  test("a wall ahead: it climbs in time, or slows where it cannot; the less the farther; a house's top counted with the hill", () => {
    const wall = (at: number, h: number) => (d: number) => (d >= at ? h : 0);
    const near = keepClear({ v: 40, height: 60, ahead: wall(150, 100) })!,
      far = keepClear({ v: 40, height: 60, ahead: wall(450, 100) })!;
    expect([near.climb, near.speed < 15]).toEqual([GO.up, true]);
    expect(far.climb).toBeWithin(4, GO.up);
    expect(far.speed).toBeGreaterThan(near.speed);
    expect(near.speed).toBeGreaterThanOrEqual(KEEP.from);
    const house = keepClear({ v: 30, height: 40, ahead: flat(0), tops: (d) => (d > 100 && d < 130 ? 45 : Number.NEGATIVE_INFINITY) })!;
    expect(house.climb).toBeGreaterThan(1);
  });
  test("its control system obeys: the height held left for the climb asked, the speed held back; the stick down too — not on the ground", () => {
    const still: Sensed = {
      ...{ bank: 0, pitch: 0, heading: 0, p: 0, q: 0, r: 0, ahead: 30, right: 0, climb: 0, air: 30, slip: 0 },
      ...{ east: 0, north: 0, height: 50, radar: 50, antiTorque: 0, torque: 0.5, nr: 1, onGround: false },
    };
    const lever = (shield: { climb: number; speed: number } | null, u: Partial<Sticks> = {}, i: Partial<Sensed> = {}) => {
      const A = { ...freshAfcs(), ahead: 30, height: 50, lever: 0.4, shield };
      for (let k = 0; k < 60; k++) stepAfcs(A, { ...still, ...i }, { ...LET_GO, ...u }, 1 / 60);
      return { lever: A.lever, ahead: A.ahead };
    };
    expect(lever({ climb: 5, speed: 99 }).lever).toBeGreaterThan(lever(null).lever + 0.1);
    expect(lever({ climb: -3, speed: 99 }).lever).toBeCloseTo(lever(null).lever, 9);
    expect(lever({ climb: 3, speed: 99 }, { climb: -1 }).lever).toBeGreaterThan(0.4);
    // (no more than six metres a second under what it does, at once)
    expect(lever({ climb: 0, speed: 10 }).ahead).toBe(24);
    expect(lever({ climb: 5, speed: 99 }, {}, { onGround: true }).lever).toBeLessThan(0.4);
  });
});

describe("the clearest strip in its reach", () => {
  const NONE = Number.NEGATIVE_INFINITY;
  const seen = (o: Partial<StripSeen> = {}): StripSeen => ({
    ...{ height: 200, heading: 0, floor: () => 0, top: () => NONE },
    ...o,
  });
  const wood = 18;
  /** a second of its search, from there */
  const search = (i: StripSeen, was: StripPlan | null = null) => {
    let r = clearStrip(i, was);
    for (let k = STRIP.tries; k < 60 * STRIP.tries; k += STRIP.tries) r = clearStrip(i, r.plan, k);
    return r;
  };
  test("nothing about: straight on; woods but a field on its right: there; the left the same", () => {
    expect(clearStrip(seen(), null)).toEqual({ plan: { first: 0, turn: 0, then: 0 }, cost: 0 });
    for (const side of [1, -1]) {
      const i = seen({ top: (e, n) => (side * e > 200 && side * e < 700 && Math.abs(n) < 500 ? NONE : wood) });
      expect(stripCost(i, { first: 0, turn: 0, then: 0 })).toBeGreaterThan(20);
      expect([side, search(i).cost < 1]).toEqual([side, true]);
    }
  });
  test("a lane beside it, along its way: over to it, then along it — two turns, where one ends in the trees", () => {
    const i = seen({ height: 330, top: (e) => (Math.abs(e - 320) < 60 ? NONE : wood) });
    const { plan, cost } = search(i);
    expect(cost).toBeLessThan(3);
    expect(Math.abs(Math.sin(plan.then))).toBeLessThan(0.4);
    expect(stripCost(i, { ...plan, first: plan.then })).toBeGreaterThan(10);
  });
  test("a field lower than here is reached farther: a gorge before it, the woods after", () => {
    // (110 m under: thirty seconds more of glide than the ground here tells)
    const low = (_e: number, n: number) => (n > 420 ? -110 : 0);
    const i = seen({ floor: low, top: (_e, n) => (n > 780 && n < 1150 ? NONE : -110 + wood) });
    expect(stripCost(i, { first: 0, turn: 0, then: 0 })).toBeLessThan(6);
    expect(
      stripCost(seen({ floor: () => 0, top: (_e, n) => (n > 780 && n < 1150 ? NONE : wood) }), { first: 0, turn: 0, then: 0 }),
    ).toBeGreaterThan(20);
  });
  test("the sea is no strip, nor a bank, nor what is not read yet; the one held is kept for as good a one; into the wind", () => {
    const straight = { first: 0, turn: 0, then: 0 };
    expect(stripCost(seen({ floor: () => null }), straight)).toBeGreaterThan(10);
    expect(stripCost(seen({ floor: (_e, n) => (n > 600 ? 0.5 * (n - 600) : 0) }), straight)).toBeGreaterThan(5);
    expect(stripCost(seen({ top: () => null }), straight)).toBeWithin(10, stripCost(seen({ top: () => wood }), straight));
    const held = { first: 0.9, turn: Number.POSITIVE_INFINITY, then: 0.9 };
    // (a first heading held to the end never finishes its turn: the strip's own taken)
    expect(clearStrip(seen(), { ...held, turn: 0 }).plan).toEqual({ ...held, turn: 0 });
    expect(stripCost(seen({ wind: [0, -8] }), straight)).toBeLessThan(stripCost(seen({ wind: [0, 8] }), straight));
  });
  test("a lane of 200 m in the woods, both engines cut over it: turned back along it and down whole, by the game's own search", () => {
    let whole = 0;
    const N = 8;
    for (let k = 0; k < N; k++) {
      const at = { lat: 0.5, lon: 0.12, heading: (k * Math.PI) / 4 + 0.3, h: 300 + 15 * k };
      const F = new HeliFlight(at, () => 0, undefined, MACHINES[k % 2 ? "ec130" : "h145"]);
      const x = (e: number) => (Math.atan2(F.anchor.origin[1], F.anchor.origin[0]) - 0.12) * 6_387_000 * Math.cos(0.5) + e;
      F.world = {
        solids: (_a, p, r) => {
          const out = [];
          for (let i = Math.floor((p[0]! - r) / 9); i <= (p[0]! + r) / 9; i++)
            for (let j = Math.floor((p[1]! - r) / 9); j <= (p[1]! + r) / 9; j++)
              if (Math.abs(x(9 * i)) > 100) out.push(cylinder(9 * i, 9 * j, 2.5, -F.anchor.h, wood - F.anchor.h));
          return out;
        },
      };
      expect(F.placeAir(at, 40)).toBe(true);
      F.afcs.saves = true;
      F.state.engines = [false, false];
      const R = {
        flight: F,
        stands: { from: null, at: new Map(), plan: null, tried: 0 },
        sys: { sw: { floats: 0 } },
      } as unknown as HeliRun;
      for (let s = 0; s < 60 * 90 && !F.lost && !(F.onGround && Math.hypot(F.state.v[0]!, F.state.v[1]!) < 0.3); s++) {
        stripOn(R);
        F.advance(1 / 60, LET_GO);
      }
      if (!F.lost && F.onGround) whole++;
    }
    console.log(`  ${whole} of ${N} whole`);
    expect(whole).toBeGreaterThanOrEqual(N - 1);
  });
});

test("the autorotation flown by itself: both helicopters whole, from cruise and from a slow flight, in the wind, on a slope", () => {
  let r = 41;
  const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
  const lost: string[] = [];
  let worst = 0;
  for (let k = 0; k < 36; k++) {
    const id = k % 2 ? "ec130" : "h145";
    const v = rnd() * 65,
      up = 70 + rnd() * 250 + (v < 20 ? 130 : 0),
      w = rnd() * 18 - 9,
      way = rnd() * 6.28,
      alt = k % 3 ? 100 : 1500,
      slope = k % 4 ? 0 : 0.05;
    const at = { lat: 0.8, lon: 0.12, heading: 2 };
    const F = new HeliFlight(at, (lat) => alt + slope * (lat - 0.8) * M, undefined, MACHINES[id]);
    F.wind.set([w * Math.sin(way), w * Math.cos(way), 0]);
    if (!F.placeAir({ ...at, h: alt + 2 + up }, v)) continue;
    F.afcs.saves = true;
    for (let q = 0; q < 30; q++) F.advance(1 / 60, LET_GO);
    expect(F.afcs.fall).toBeNull();
    F.state.engines = [false, false];
    for (let s = 0; s < 90 * 60 && !(F.onGround && Math.hypot(F.state.v[0]!, F.state.v[1]!) < 0.2) && !F.lost; s++)
      F.advance(1 / 60, LET_GO);
    worst = Math.max(worst, F.touch);
    if (F.lost || !F.onGround)
      lost.push(`${id}, ${up.toFixed(0)} m, ${v.toFixed(0)} m/s, wind ${w.toFixed(0)}: ${F.lost} ${F.touch.toFixed(1)}`);
  }
  console.log(`  worst touch ${worst.toFixed(1)} m/s`);
  expect(lost).toEqual([]);
  expect(worst).toBeLessThan(3);
});
test("the autorotation: not with an engine, nor asked for, nor damped; the stick turns it, the strip does when the stick is let go", () => {
  const at = { lat: 0.8, lon: 0.12, heading: 0, h: 500 };
  const fall = (o: { saves?: boolean; mode?: "gtc" | "sas"; engines?: [boolean, boolean]; strip?: number; roll?: number }) => {
    const F = new HeliFlight(at, () => 100);
    F.placeAir(at, 35);
    Object.assign(F.afcs, { saves: o.saves ?? true, mode: o.mode ?? "gtc", strip: o.strip ?? null });
    F.state.engines = o.engines ?? [false, false];
    for (let s = 0; s < 60 * 8; s++) F.advance(1 / 60, { ...LET_GO, roll: o.roll ?? 0 });
    return { fall: F.afcs.fall, heading: F.sensed().heading };
  };
  expect(fall({}).fall).toBe("glide");
  expect(Math.abs(fall({}).heading)).toBeLessThan(0.1);
  expect([fall({ saves: false }).fall, fall({ mode: "sas" }).fall, fall({ engines: [true, false] }).fall]).toEqual([null, null, null]);
  expect(fall({ strip: 0.8 }).heading).toBeWithin(0.5, 1);
  expect(fall({ strip: 0.8, roll: -0.6 }).heading).toBeLessThan(-0.2);
  // (an engine back: its hover's laws again, the speed it has kept)
  const F = new HeliFlight(at, () => 100);
  F.placeAir(at, 35);
  F.afcs.saves = true;
  F.state.engines = [false, false];
  for (let s = 0; s < 240; s++) F.advance(1 / 60, LET_GO);
  F.state.engines = [true, true];
  for (let s = 0; s < 240; s++) F.advance(1 / 60, LET_GO);
  expect([F.afcs.fall, F.lost, F.sensed().ahead > 20]).toEqual([null, null, true]);
});

test("round a place: clockwise with it on the right, closing onto the circle; its nose to it, close; over a hill, higher", () => {
  const T = { r: 300, dir: 1 as const, height: 100, facing: false };
  const v = tourSpeed(T);
  // (on the circle, the place due east: going north)
  const on = tourStep(T, { east: 300, north: 0, height: 100, floor: 0 });
  expect(on.east).toBeCloseTo(0, 6);
  expect(on.north).toBeCloseTo(v, 6);
  expect(on.heading).toBeWithin(0.05, 0.4);
  expect(on.climb).toBe(0);
  expect(tourStep({ ...T, dir: -1 }, { east: 300, north: 0, height: 100, floor: 0 }).north).toBeCloseTo(-v, 6);
  // (outside: inwards; inside: outwards; no faster)
  const far = tourStep(T, { east: 900, north: 0, height: 100, floor: 0 }),
    near = tourStep(T, { east: 100, north: 0, height: 100, floor: 0 });
  expect([far.east > 0.7 * v, near.east < 0]).toEqual([true, true]);
  expect(Math.hypot(far.east, far.north)).toBeCloseTo(v, 6);
  expect(tourStep({ ...T, facing: true }, { east: 0, north: -60, height: 100, floor: 0 }).heading).toBeCloseTo(Math.PI, 6);
  expect(tourSpeed({ r: 60, facing: true })).toBeLessThan(9);
  expect(tourStep(T, { east: 300, north: 0, height: 100, floor: 150 }).climb).toBe(GO.up);
  // (nowhere yet: no NaN)
  expect(Object.values(tourStep(T, { east: 0, north: 0, height: 100, floor: null })).every(Number.isFinite)).toBe(true);
});

const HOME = { lat: 45.6, lon: 5.1 };
let said: string[] = [];
function taken(ground: (q: Vec3) => number = () => 200, at = HOME) {
  resetFlights();
  setGroundRelief("earth", ground);
  const g = ourGroundPose("earth", at.lat, at.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  said = [];
  run.c.onPilotMessage = (m) => void said.push(m);
  run.fly(0.1);
  const api = heliApi(run.c);
  expect(api.fly()).toBeNull();
  run.fly(0.1);
  const N = () => api.state()!;
  const until = (s: number, done: () => boolean) => run.fly(s, done) < s;
  const far = (p: { lat: number; lon: number }) => wgs84Inverse(N().lat, N().lon, p.lat, p.lon).d;
  return { run, api, N, until, far };
}

describe("its orders in the game", () => {
  test("steadied: thrown on its side and its nose down, let go by its pilot — level, stopped, high enough", () => {
    const { run, api, N, until } = taken();
    expect(api.recover()).toBe("Already on the ground");
    api.air({ ...HOME, h: 500, hdg: 40, speed: 55 });
    api.mode("sas");
    Object.defineProperty(run.c, "pilotInput", { value: () => ({ roll: 0.6, pitch: -0.5, yaw: 0, throttle: 0 }), configurable: true });
    run.fly(2);
    Object.defineProperty(run.c, "pilotInput", { value: () => ({ roll: 0, pitch: 0, yaw: 0, throttle: 0 }), configurable: true });
    expect(Math.abs(N().bank) + Math.abs(N().pitch)).toBeGreaterThan(25);
    expect(api.recover()).toMatch(/^Steadied/);
    expect(until(90, () => !N().go)).toBe(true);
    run.fly(3);
    expect([N().lost, Math.hypot(N().ahead, N().right) < 0.6, Math.abs(N().bank) < 6]).toEqual([null, true, true]);
    expect(N().radar).toBeGreaterThan(28);
    // (the generic order — ⇧X's on the aircraft, TARS's — is the same)
    expect(run.c.recoverStart()).toMatch(/^Steadied/);
  });

  test("refused where it cannot be, and nothing moved: none flown, on the ground, its engines out, its computers failed, lost", () => {
    const { run, api, N } = taken();
    const c = run.c;
    const all = () => [api.recover(), api.home(), api.field(), api.tour(), c.heliHelp("att")];
    expect([api.recover(), api.tour()]).toEqual(["Already on the ground", "The autopilot holds it in flight only"]);
    expect(api.tour(null)).toBe("Autopilot off");
    expect(c.heliHelp("nothing" as never)).toBe("No such mode: nothing");
    // (its computers failed: a hover is not held, nor a circle)
    api.air({ ...HOME, h: 500, hdg: 0, speed: 30 });
    api.fail("autopilot", true);
    expect(api.tour()).toBe("Its autopilot computers have failed: damped at the best");
    expect([N().tour, N().go]).toEqual([null, null]);
    // (its engines out: told what flies it)
    api.air({ ...HOME, h: 500, hdg: 0, speed: 30 });
    api.fail("autopilot", false);
    api.mode("gtc");
    c.heliRun!.flight.state.engines = [false, false];
    expect(api.recover()).toBe("Its engines are off");
    run.fly(1);
    expect(N().fall).toBe("glide");
    expect(api.recover()).toBe("No engine: the autorotation flies itself, the stick turns it");
    expect(api.tour()).toBe("Its engines are off");
    c.heliRun!.flight.lost = "ground";
    expect([api.recover(), api.tour()]).toEqual(Array(2).fill("⇧X sets it down again where it took off."));
    run.s.vessel = "f35";
    run.fly(0.1);
    expect([...all(), c.heliRecover(), c.heliField(), c.heliHome()]).toEqual(Array(8).fill("No helicopter flown"));
    expect(c.s.heliAssist).toBe("gtc");
    c.heliRun = null;
    expect(c.heliHome()).toBe("No helicopter flown");
  });

  test("an autopilot's hold gives way to a circle; round it the hands-on hover, whatever the help was; high enough over what is there", () => {
    const { run, api, N } = taken();
    api.air({ ...HOME, h: 400, hdg: 0, speed: 30 });
    api.mode("att");
    api.ap({ hdg: 90, ias: 30, alt: 350 });
    expect(N().ap).not.toBeNull();
    api.tour({ lat: HOME.lat + 0.004, lon: HOME.lon, r: 200, over: 5 });
    expect([N().ap, N().mode, N().tour!.r]).toEqual([null, "gtc", 200]);
    // (five metres asked: twenty-five the least — told from 400 m, the ground 200 under)
    expect(run.c.heliRun!.tour!.at.height).toBeCloseTo(-175, 0);
    api.tour({ r: 5 });
    expect(N().tour!.r).toBe(30);
    api.ap({ hdg: 90 });
    api.recover();
    expect([N().ap, N().tour, N().go !== null]).toEqual([null, null, true]);
  });

  test("on a touch screen, its lever let go in the middle: up, held, down — as the arrows", () => {
    const { run, api, N } = taken();
    const c = run.c;
    api.air({ ...HOME, h: 300, hdg: 0, speed: 0 });
    run.fly(1);
    c.touchInput.climb = 1;
    run.fly(3);
    expect(N().climb).toBeGreaterThan(2);
    c.touchInput.climb = 0;
    run.fly(6);
    expect([Math.abs(N().climb) < 0.3, N().holds.height]).toEqual([true, true]);
    c.touchInput.climb = -1;
    run.fly(3);
    expect(N().climb).toBeLessThan(-2);
    c.touchInput.climb = 0;
  });

  test("its engines cut on a circle, then in a hover: nothing held any more; in its exercise, the pilot's: no climb asked of its lever", () => {
    const { run, api, N } = taken();
    const A = () => run.c.heliRun!.flight.afcs;
    const cut = () => {
      run.c.heliRun!.flight.state.engines = [false, false];
      run.fly(1);
      return [N().fall, A().guide, A().place, A().height];
    };
    api.air({ ...HOME, h: 500, hdg: 0, speed: 30 });
    api.tour({ r: 300 });
    run.fly(1);
    expect(A().guide).not.toBeNull();
    expect(cut()).toEqual(["glide", null, null, null]);
    api.air({ ...HOME, h: 700, hdg: 0, speed: 0 });
    run.fly(6);
    expect([N().fall, N().holds.place, N().holds.height]).toEqual([null, true, true]);
    expect(cut()).toEqual(["glide", null, null, null]);
    api.task("autorotation");
    run.fly(0.5);
    run.c.heliRun!.flight.state.engines = [false, false];
    run.fly(0.3);
    expect([N().fall, A().saves, A().shield]).toEqual([null, false, null]);
  });

  test("home from a ship: back to the ship; without engines: gliding, every way tried, one kept; then flared, then down; nothing held", () => {
    const { run, api, N } = taken();
    const c = run.c;
    api.air({ ...HOME, h: 500, hdg: 0, speed: 35 });
    c.heliRun!.ship = "ford";
    expect(api.home()).toBe("No carrier at sea: send one first");
    c.heliRun!.ship = null;
    api.ap({ hdg: 90, alt: 400 });
    c.heliRun!.flight.state.engines = [false, false];
    run.fly(1);
    const A = c.heliRun!.flight.afcs;
    expect([A.guide, A.place, A.height, ...Object.values(A.up)]).toEqual(Array(8).fill(null));
    run.fly(8);
    expect(c.heliRun!.stands.tried).toBeGreaterThan(24 * 60);
    expect(c.heliRun!.stands.plan).not.toBeNull();
    const seen = new Set<string>();
    run.fly(60, () => {
      if (N().fall) seen.add(N().fall!);
      return N().onGround;
    });
    expect([...seen]).toEqual(["glide", "flare", "down"]);
  });

  test("home, from two kilometres; the nearest airfield told by its name; neither without engines", () => {
    const { api, N, until, far } = taken();
    const start = { lat: N().lat, lon: N().lon };
    api.air({ lat: HOME.lat + 0.018, lon: HOME.lon, h: 320, hdg: 90, speed: 30 });
    // (put in the air, not taken off: its start is still where it was set)
    expect(api.home()).toMatch(/where it took off/);
    expect(until(260, () => N().onGround && !N().go)).toBe(true);
    expect([far(start) < 45, N().lost]).toEqual([true, null]);
    expect(api.field()).toBe("No airfield within 300 km");
    // (the airfields the game knows without its world's list: Edwards)
    const e = taken(() => 700, { lat: 34.95, lon: -117.8 });
    e.api.air({ lat: 34.95, lon: -117.8, h: 900, hdg: 90, speed: 30 });
    expect(e.api.field()).toMatch(/^Flying to .*(Edwards|KEDW|Rosamond|Rogers).*, to land there$/);
    expect(e.N().to!.length).toBe(1);
    e.run.c.heliRun!.flight.state.engines = [false, false];
    expect([e.api.home(), e.api.field(), e.api.tour()]).toEqual(["Its engines are off", "Its engines are off", "Its engines are off"]);
  });

  test("round a place: the circle flown, kept over a rise; a hand on the stick, the order again, another order: let go", () => {
    // (a hill as high as it flies, on the circle's north)
    const rise = { lat: HOME.lat + 0.0027, lon: HOME.lon + 0.004 };
    const { run, api, N, until, far } = taken((q) => {
      const lat = Math.asin(q[2] / Math.hypot(...q)) * D,
        lon = Math.atan2(q[1], q[0]) * D;
      return 200 + 60 * Math.exp(-(((lat - rise.lat) * 111e3) ** 2 + ((lon - rise.lon) * 78e3) ** 2) / 120 ** 2);
    });
    expect(api.tour()).toMatch(/in flight only/);
    api.air({ ...HOME, h: 260, hdg: 0, speed: 25 });
    expect(api.tour({ lat: HOME.lat, lon: HOME.lon + 0.004, r: 300 })).toMatch(/^Round 45\.600, 5\.104/);
    expect(until(120, () => Math.abs(N().tour!.dist - 300) < 10)).toBe(true);
    let least = 1e9,
      off = 0;
    run.fly(60, () => {
      least = Math.min(least, N().radar);
      off = Math.max(off, Math.abs(far({ lat: HOME.lat, lon: HOME.lon + 0.004 }) - 300));
      return false;
    });
    expect([N().lost, off < 25, least > 20]).toEqual([null, true, true]);
    expect(api.tour(null)).toMatch(/let go/);
    expect(N().tour).toBeNull();
    // (close, its nose to what was before it)
    api.tour({ facing: true });
    expect(N().tour!.r).toBe(60);
    expect(until(60, () => Math.abs(N().tour!.dist - 60) < 4 && Math.abs(N().right) > 4)).toBe(true);
    Object.defineProperty(run.c, "pilotInput", { value: () => ({ roll: 0.5, pitch: 0, yaw: 0, throttle: 0 }), configurable: true });
    run.fly(0.2);
    expect(N().tour).toBeNull();
    expect([api.tour({ r: Number.NaN }), api.tour({ lat: 10, lon: 5 })]).toEqual([
      "The autopilot: a number is needed",
      "The autopilot: too far, a place within 100 km",
    ]);
  });

  test("its help kept: the setting follows the key, the key the setting; Backspace does not write it; its protections off: no shield, no fall", () => {
    const { run, api, N } = taken();
    const c = run.c;
    expect(N().mode).toBe("gtc");
    api.mode("att");
    expect([c.s.heliAssist, N().mode]).toEqual(["att", "att"]);
    c.s.heliAssist = "gtc";
    run.fly(0.1);
    expect(N().mode).toBe("gtc");
    api.air({ ...HOME, h: 260, hdg: 0, speed: 40 });
    c.releaseFlight();
    run.fly(0.1);
    expect([N().mode, c.s.heliAssist]).toEqual(["att", "gtc"]);
    api.mode("gtc");
    // (low and fast over a rise: its shield at work, and said so)
    api.air({ ...HOME, h: 208, hdg: 0, speed: 40 });
    run.fly(0.5);
    expect([N().guard, N().shield]).toEqual([true, true]);
    expect(api.protect(false)).toMatch(/^Protections off/);
    run.fly(0.1);
    expect([N().guard, N().shield, c.heliRun!.flight.afcs.saves]).toEqual([false, false, false]);
    expect(api.protect()).toMatch(/^Protections on/);
    run.fly(0.1);
    expect(c.heliRun!.flight.afcs.saves).toBe(true);
  });

  test("both engines out over woods and houses but one way: it turns there by itself and lands whole", () => {
    const { run, api, N, until } = taken();
    // (blocks everywhere but in the east)
    const leaves: { seg: Float32Array; bottom: number; top: number }[] = [];
    for (let e = -900; e <= 900; e += 30)
      for (let n = -900; n <= 900; n += 30)
        if (!(e > 120 && Math.abs(n) < 420))
          leaves.push({
            seg: Float32Array.of(...[e, n, e + 9, n], ...[e + 9, n, e + 9, n + 9], ...[e + 9, n + 9, e, n + 9], ...[e, n + 9, e, n]),
            bottom: 200,
            top: 214,
          });
    setNearBuildingsSolids(() => [{ origin: HOME, leaves }]);
    api.air({ ...HOME, h: 420, hdg: 0, speed: 35 });
    run.fly(0.5);
    api.engine(1, false);
    api.engine(2, false);
    expect(until(60, () => N().onGround || !!N().lost)).toBe(true);
    expect([N().lost, N().heading > 40 && N().heading < 140]).toEqual([null, true]);
    expect(N().touch).toBeLessThan(3);
  });
});

describe("the EC130, one engine (29 Dec 2026, found writing the guides)", () => {
  const ec130 = () => {
    const X = taken();
    expect(X.api.fly("ec130")).toBeNull();
    X.run.fly(0.1);
    expect(X.N().machine).toBe("ec130");
    return X;
  };
  test("its grip back to idle in flight: it flies itself down, whole; back to « flight » on the way: it flies on", () => {
    const { run, api, N } = ec130();
    const alerts = () => alertsOf({ heli: N(), animate: true } as never).map((a) => a.text);
    api.air({ ...HOME, h: 700, hdg: 0, speed: 35 });
    run.fly(2);
    expect([N().fall, N().driven]).toEqual([null, true]);
    api.switch("engine1", 1);
    run.fly(2);
    expect([N().engines, N().driven, N().fall]).toEqual([[true], false, "glide"]);
    expect(alerts()).toContain(t("ENGINE AT IDLE — IT LANDS ITSELF"));
    api.switch("engine1", 2);
    run.fly(4);
    expect([N().fall, N().driven]).toEqual([null, true]);
    api.switch("engine1", 1);
    expect(run.fly(240, () => N().onGround || !!N().lost)).toBeLessThan(240);
    expect([N().onGround, N().lost]).toEqual([true, null]);
  });
  test("its display's flow is what its tank loses", () => {
    const { run, api, N } = ec130();
    api.air({ ...HOME, h: 700, hdg: 0, speed: 50 });
    run.fly(10);
    // (a minute's, said at each second: its lever is never still)
    const from = N().fuel;
    let said = 0;
    for (let k = 0; k < 60; k++) {
      run.fly(1);
      said += run.c.heliRun!.sys.flow[0] / 60;
    }
    const lost = (from - N().fuel) * 60;
    expect(lost).toBeGreaterThan(60);
    expect(Math.abs(said - lost) / lost).toBeLessThan(0.02);
  });
  test("its alerts are of one engine, its hull turned to the left without its tail; over its VNE it says so, the H145 too", () => {
    const { N } = ec130();
    const H = { ...N(), onGround: false, agl: 200 };
    const of = (o: Partial<typeof H>) => alertsOf({ heli: { ...H, ...o }, animate: true } as never);
    const T = H.trouble;
    const all = [
      ...of({ trouble: { ...T, tail: true } }),
      ...of({ trouble: { ...T, fire: [true, false] } }),
      ...of({ engines: [false], driven: false }),
    ];
    for (const a of all) expect([a.id, /both engines|other engine|BOTH/i.test(`${a.text} ${a.why} ${a.todo}`)]).toEqual([a.id, false]);
    const tail = (machine: "h145" | "ec130") => of({ machine, trouble: { ...T, tail: true } })[0]!.why;
    expect(tail("ec130")).toBe(t("Nothing holds the hull against the rotor's torque any more: it turns to the left on itself."));
    expect(tail("h145")).toBe(t("Nothing holds the hull against the rotor's torque any more: it turns to the right on itself."));
    for (const machine of ["h145", "ec130"] as const) {
      expect(of({ machine, ias: H.vne + 2 }).map((a) => a.id)).toContain("heli-vne");
      expect(of({ machine, ias: H.vne - 2 }).map((a) => a.id)).not.toContain("heli-vne");
    }
  });
  test("its floats out: set down again folds them, as it says", () => {
    const { run, api, N } = ec130();
    api.switch("floats", 1);
    api.floats();
    run.fly(3);
    expect(N().floats).toBe(1);
    expect(api.floats()).toBe(t("Its floats are out: ⇧X, set down again, folds them"));
    api.relaunch();
    run.fly(0.2);
    expect(N().floats).toBe(0);
  });
});
