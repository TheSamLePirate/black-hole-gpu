// The Space Shuttle's navigation (src/shuttle/navigation.ts): its error grows by its inertial units' drift, each aid brings it down to its
// own; the probes' travel; what a switch, a breaker, a bus takes away. Then the glide to the runway flown with its aids, and without: down
// beside the strip by itself — the crew must take it.
import { afterEach, describe, expect, test } from "bun:test";
import {
  airDataFrom,
  channelSet,
  dialled,
  freshNav,
  imuWorks,
  inBeam,
  mlsChannel,
  NAV_SWITCHES,
  type NavIn,
  type NavState,
  type NavWorld,
  onAxis,
  probeReads,
  radarAlt,
  stepNav,
} from "../src/shuttle/navigation";
import { resetFlights } from "./helpers/flight";
import { glideFrom } from "./helpers/glide";

const world = (sw: Record<string, number> = {}, main: [number, number, number] = [30, 30, 30]): NavWorld => ({
  at: (k) => sw[k] ?? NAV_SWITCHES[k] ?? 1,
  main,
});
const NO_GPS = { "navigation/gps-power-switch": 0 };
const NO_TACAN = Object.fromEntries([1, 2, 3].map((k) => [`navigation/tacan-sys${k}-switch`, 0]));
const NO_MLS = Object.fromEntries([1, 2, 3].map((k) => [`navigation/mls-sys${k}-switch`, 0]));
const at = (o: Partial<NavIn> = {}): NavIn => ({ dt: 1, h: 80e3, mach: 20, blackout: false, known: false, runway: null, ...o });
const run = (N: NavState, W: NavWorld, i: NavIn, s: number) => {
  for (let t = 0; t < s; t += i.dt) stepNav(N, W, i);
  return Math.hypot(N.err[0], N.err[1]);
};
const FAR = { along: -300e3, across: 20e3, len: 4500, hdg: 330 };
const FINAL = { along: -12e3, across: 400, len: 4500, hdg: 330 };

describe("its error", () => {
  test("left alone through an entry: more than a kilometre; satellites, TACAN, landing system: each its own", () => {
    const N = freshNav();
    expect(run(N, world(NO_GPS), at(), 1500)).toBeWithin(1000, 2500);
    // (TACAN under 145,000 ft: 90 m)
    expect(run(N, world(NO_GPS), at({ h: 40e3, runway: FAR }), 200)).toBeWithin(80, 95);
    expect(N.tacan).toEqual([true, true, true]);
    // (its height by the air data, under Mach 2.5, a probe out)
    expect(Math.abs(N.err[2])).toBeGreaterThan(400);
    N.probes = [1, 0];
    const out = { "navigation/air-data-deploy-left-switch": 2 };
    run(N, world({ ...NO_GPS, ...out }), at({ h: 20e3, mach: 2, runway: FAR }), 200);
    expect(Math.abs(N.err[2])).toBeLessThan(16);
    // (in the landing system's beam, on its channel: none left)
    expect(run(N, world({ ...NO_GPS, ...dialled(mlsChannel(330)) }), at({ h: 4e3, mach: 0.6, runway: FINAL }), 60)).toBeLessThan(0.01);
    expect(Math.abs(N.err[2])).toBeLessThan(0.01);
  });
  test("with the satellites: some metres all the way; on orbit, Houston's own", () => {
    const N = freshNav();
    expect(run(N, world(), at(), 1500)).toBeLessThan(6);
    N.err = [900, 0, 200];
    run(N, world(NO_GPS), at({ known: true }), 600);
    expect(Math.hypot(...N.err)).toBeLessThan(0.1);
  });
  test("a wrong channel, a set off, its breaker, its bus: not heard; two buses dead leave the third's", () => {
    const N = freshNav();
    const i = at({ h: 4e3, mach: 0.6, runway: FINAL });
    const ch = dialled(mlsChannel(330));
    stepNav(N, world(), i);
    expect(N.mls).toEqual([false, false, false]);
    stepNav(N, world({ ...ch, "navigation/mls-sys1-switch": 0, "circuit-breakers/mls2": 0 }), i);
    expect(N.mls).toEqual([false, false, true]);
    stepNav(N, world(ch, [0, 0, 30]), i);
    expect(N.mls).toEqual([false, false, true]);
    expect(N.gps).toBe(true);
    stepNav(N, world({ ...ch, "navigation/gps-preamp-2-switch": 0 }, [0, 30, 30]), i);
    expect(N.gps).toBe(false);
    stepNav(N, world(ch), { ...i, blackout: true });
    expect([...N.mls, ...N.tacan, N.gps].some((x) => x)).toBe(false);
  });
  test("the beam: ahead of the runway and over it, 15° each side, 20 miles, 20,000 ft", () => {
    expect(inBeam(FINAL, 4e3)).toBe(true);
    expect(inBeam({ ...FINAL, across: 5000 }, 4e3)).toBe(false);
    expect(inBeam({ ...FINAL, along: 2000, across: 5 }, 5)).toBe(true);
    expect(inBeam({ ...FINAL, along: 9000 }, 4e3)).toBe(false);
    expect(inBeam({ ...FINAL, along: -40e3, across: 0 }, 4e3)).toBe(false);
    expect(inBeam(FINAL, 7e3)).toBe(false);
  });
  test("on a runway's axis: north-east of a 45° runway is ahead of it, south-east of its axis is its right", () => {
    const h = Math.PI / 4;
    expect(onAxis([10, 10, 3], h)).toEqual({ along: expect.closeTo(Math.SQRT2 * 10, 9), across: expect.closeTo(0, 9), up: 3 });
    expect(onAxis([10, -10, 0], h).across).toBeCloseTo(Math.SQRT2 * 10, 9);
  });
  test("a runway's channel is what its thumbwheels hold", () => {
    for (const hdg of [0, 45, 150, 330, 359.9]) expect(channelSet(world(dialled(mlsChannel(hdg))))).toBe(mlsChannel(hdg));
    expect(mlsChannel(150)).not.toBe(mlsChannel(330));
  });
});

describe("its instruments' sources", () => {
  test("the probes: 15 s out; stowed again only where the stowing is enabled; still without electricity", () => {
    const N = freshNav();
    const out = { "navigation/air-data-deploy-left-switch": 1 };
    run(N, world(out), at(), 8);
    expect(N.probes[0]).toBeCloseTo(8 / 15, 6);
    expect(N.probes[1]).toBe(0);
    run(N, world(out, [0, 0, 0]), at(), 8);
    expect(N.probes[0]).toBeCloseTo(8 / 15, 6);
    run(N, world(out), at(), 8);
    expect(N.probes[0]).toBe(1);
    run(N, world({ "navigation/air-data-stow-left-switch": 0 }), at(), 20);
    expect(N.probes[0]).toBe(1);
    run(N, world(), at(), 20);
    expect(N.probes[0]).toBe(0);
  });
  test("LEFT, RIGHT: that probe alone; NAV: either; both breakers of one open: nothing of it", () => {
    const N = { ...freshNav(), probes: [0, 1] as [number, number] };
    expect([1, 0, -1].map((s) => airDataFrom(N, world(), s))).toEqual([null, "right", "right"]);
    N.probes = [1, 1];
    expect([1, 0, -1].map((s) => airDataFrom(N, world(), s))).toEqual(["left", "left", "right"]);
    expect(probeReads(N, world({ "circuit-breakers/adta1": 0 }), 0)).toBe(true);
    expect(probeReads(N, world({ "circuit-breakers/adta1": 0, "circuit-breakers/adta3": 0 }), 0)).toBe(false);
  });
  test("an inertial unit on its bus or the next; the radar altimeters each on its own", () => {
    expect([1, 2, 3].map((k) => imuWorks(world({}, [0, 30, 0]), k))).toEqual([true, true, false]);
    expect(imuWorks(world({ "navigation/imu2-switch": 0 }), 2)).toBe(false);
    expect(([1, 2] as const).map((k) => radarAlt(world({ "navigation/radar-altimeter-1-power": 0 }), k))).toEqual([false, true]);
  });
});

describe("the glide on them", () => {
  afterEach(resetFlights);
  const down = { alongKm: -60, acrossKm: 5, hKm: 21, speed: 600, vs: -90, psiDeg: 0 };
  const flown = (off: Record<string, number>, err: [number, number, number] = [0, 0, 0]) => {
    const { c, fly } = glideFrom(down, "shuttle", "Edwards");
    fly(0.2);
    c.s.shuttleEngineer = false;
    for (const k in off) c.orbiterSwitch(k, off[k]!);
    c.orbiter.state.nav.err = err;
    fly(700, () => !!c.lastTouch?.n || !!c.airFlight.failure || !!c.ourLanded);
    fly(0.5);
    return { c, td: c.entryLog!.summary().touchdown };
  };
  test("its aids alive, 800 m wrong at the start: on the axis all the same, the flight engineer's probes out", () => {
    const { c, td } = flown({}, [600, -530, 200]);
    expect(Math.abs(td!.across)).toBeLessThan(12);
    expect(td!.along).toBeWithin(100, 1500);
    const N = c.orbiterInfo()!.navigation;
    expect(N.error.level).toBeLessThan(6);
    expect(N.probes).toEqual([1, 1]);
    expect(N.airData).toBe("left");
  }, 120_000);
  test("none of them, 300 m wrong: flown as true to its own reckoning, down beside the runway", () => {
    const { c } = flown({ ...NO_GPS, ...NO_TACAN, ...NO_MLS }, [260, 150, 0]);
    const A = c.entryRun?.app ?? c.entryLog!.summary().touchdown!;
    expect(Math.abs(A.across)).toBeGreaterThan(150);
    expect(c.orbiterInfo()!.navigation).toMatchObject({ gps: false, tacan: [], mls: [] });
  }, 120_000);
});
