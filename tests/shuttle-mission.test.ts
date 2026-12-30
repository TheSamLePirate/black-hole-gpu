import { afterAll, expect, setDefaultTimeout, test } from "bun:test";
import { fleet, fleetStart } from "../src/fleet";
import { ourGroundPose } from "../src/game/place";
import { IGNITION } from "../src/controller/ascent";
import { SITES } from "../src/game/sites";
import { checkPad, padWindow } from "../src/controller/launchpad";
import { PAD_CLEAR, PAD_CLOSED } from "../src/launch/parts";
import { SHUTTLE_COUNT } from "../src/launch/sequence";
import { WINDOW_OPEN } from "../src/launch/window";
import { cross, dot, sub, unit, type Vec3 } from "../src/math/vec3";
import { gameTimeOf, issElements, issOrbit, setIssElements } from "../src/system/iss";
import { ourState } from "../src/system/our-side";
import { M_METRES, M_SECONDS } from "../src/units";
import { flight, resetFlights, touchdown } from "./helpers/flight";

// The Shuttle's whole mission (docs/PLAN-NAVETTE-HELICOPTERES.md N15) — one flight, on the real controller, its own engines and what its tanks hold:
// the pad, the wait for the window to the station, the climb into its plane, the orbit round, the rendezvous, the docking; then undocked,
// the bay shut, the deorbit, the entry, Kennedy's or Edwards' runway. No page, no engine.
setDefaultTimeout(840_000);
afterAll(resetFlights);

const normal = (X: Vec3, V: Vec3, t: number) => {
  const E = ourState("earth", t);
  return unit(cross(sub(X, E.pos as Vec3), sub(V, E.vel as Vec3)));
};
function onPad() {
  const w = flight(ourGroundPose("earth", 28.615, -80.69, 0), false, "shuttle");
  const { c, s } = w;
  s.autoWarp = true;
  const t0 = gameTimeOf(Date.UTC(2026, 9, 2, 12));
  c.time = c.shipTime = t0;
  fleetStart(t0, "shuttle");
  fleet.active = "shuttle";
  fleet.activePose = () => c.activePoseNow();
  c.padPlace("lc39a");
  const until = (done: () => boolean, most: number) => {
    let k = 0;
    for (; k < most * 30 && !done(); k++) {
      const was = c.nowTime();
      w.fly(1 / 30);
      const dt = (c.nowTime() - was) * M_SECONDS;
      c.ascentLoose(dt);
      c.padStep(dt);
    }
    return k / 30;
  };
  return { ...w, t0, until };
}

/** `f` run while the station's orbit is known less tilted than the pad's latitude — its plane never over it —, then its own put back
 *  (newer by a millisecond each time, its place along the orbit with it: only newer elements are taken). */
function onFlatOrbit(f: () => void) {
  const E = { ...issElements() };
  const omm = (ms: number, inc: number) => ({
    ...{ EPOCH: new Date(E.epochMs + ms).toISOString(), MEAN_MOTION: E.n, ECCENTRICITY: E.e, INCLINATION: inc, BSTAR: E.bstar },
    ...{ RA_OF_ASC_NODE: E.raan, ARG_OF_PERICENTER: E.argp, MEAN_ANOMALY: E.m + (E.n * 360 * ms) / 86_400_000 },
  });
  setIssElements(omm(1, 20));
  try {
    f();
  } finally {
    setIssElements(omm(2, E.i));
  }
}

test("from pad 39A to the station's latches, and home", async () => {
  const { c, s, msgs, t0, until } = onPad();
  const log = (...a: unknown[]) => process.env.TRACE && console.log(...a);
  expect(c.padDo("station")).toMatch(/^Launch window to the ISS: lift-off in \d+ h \d\d/);
  const w = c.pads.window!;
  // (no more than a few days; the time run on, a minute of the player's at the most; the count on by itself, its lift-off on the window)
  expect((w.t - t0) * M_SECONDS).toBeWithin(540, 4 * 86_400);
  expect(until(() => !!c.pads.count?.running, 120)).toBeLessThan(60);
  expect(s.timeSpeed * M_SECONDS).toBeCloseTo(1, 6);
  until(() => !!c.ascent, 560);
  expect(Math.abs((c.nowTime() - w.t) * M_SECONDS)).toBeLessThan(1);
  expect(c.ascent!.to).toBe("iss");
  expect(c.ascent!.incDeg).toBeCloseTo(51.6, 0);
  until(() => !c.ascent, 700);
  const t = c.nowTime();
  const st = issOrbit(t)!,
    P = c.activePoseNow()!;
  const off = (Math.acos(dot(normal(st.X, st.V, t), normal(P.X as Vec3, P.V as Vec3, t))) * 180) / Math.PI;
  log("off its plane", off);
  expect(off).toBeLessThan(0.1);
  expect(c.toStation).toBe(true);
  until(() => !c.toStation, 400);
  const plan = msgs.find((m) => /^Rendezvous/.test(m))!;
  log(plan);
  expect(Number(/Δv ([\d.]+) m\/s/.exec(plan)![1])).toBeLessThan(170);
  log(
    "docked after",
    until(() => c.docked, 1500),
    "s,",
    ((c.nowTime() - t0) * M_SECONDS) / 86_400,
    "days",
    fleet.shuttle.kg,
  );
  expect(c.docked).toBe(true);
  // (what the way home asks: some 120 m/s, its thrusters for the entry)
  expect(fleet.shuttle.kg.omsL).toBeGreaterThan(2200);
  expect(Math.min(fleet.shuttle.kg.rcsL, fleet.shuttle.kg.rcsR)).toBeGreaterThan(500);

  // ---- home
  expect(c.keepKey()).toMatch(/^Undocked/);
  until(() => (c.dockGeometry()?.range ?? 0) > 25, 200);
  expect(c.docked).toBe(false);
  c.entrySite = SITES.find((q) => q.name.startsWith("Edwards"))!;
  c.pilot.setAuto("entry");
  const seen: string[] = [];
  for (let i = 0; i < 30 * 2400 && !c.ourLanded && !c.airFlight.failure; i++) {
    until(() => false, 1 / 30);
    if (c.entryRun && seen.at(-1) !== c.entryRun.phase) seen.push(c.entryRun.phase);
    // (its deorbit planned aside)
    await Promise.resolve();
  }
  log(seen, msgs.slice(-14), fleet.shuttle.kg);
  expect(c.airFlight.failure).toBeNull();
  expect(touchdown(msgs).said).toMatch(/Touchdown on Earth/);
  // (planned at first a day off, aimed again as it nears)
  expect(seen[0]).toBe("plan");
  expect(seen.slice(-4)).toEqual(["wait", "burn", "entry", "glide"]);
  // (the aft thrusters on the orbital engines' tanks while it was in orbit, both drawn alike; their own kept for the entry)
  expect(c.shuttleProp.inter).toBe(false);
  expect(Math.min(fleet.shuttle.kg.rcsL, fleet.shuttle.kg.rcsR)).toBeGreaterThan(200);
  expect(Math.abs(fleet.shuttle.kg.omsL - fleet.shuttle.kg.omsR)).toBeLessThan(60);
});

test("the wait let go (⌫): the tower, the arms, the warp and the words at its end; no pad, no window", () => {
  const { c, s, until } = onPad();
  const said: string[] = [];
  c.onRadio = (m) => void said.push(m);
  const S = c.pads.at[c.pads.on!]!;
  // (refused with the rotating tower about the vehicle)
  S.pose = { ...S.pose, rss: 0.5 };
  expect(c.padDo("station")).toMatch(/rotating tower/);
  expect(c.pads.count).toBeNull();
  // (the arms sent away earlier: back against the vehicle for the count)
  S.pose = { ...PAD_CLEAR };
  S.goal = { ...PAD_CLEAR };
  expect(c.padDo("station")).toMatch(/^Launch window/);
  expect(S.pose).toEqual({ ...PAD_CLOSED, rss: 1 });
  expect(S.goal).toEqual(S.pose);
  // (the tower closed about it during the wait: rolled back in time, the lift-off kept)
  S.goal = { ...S.goal, rss: 0 };
  S.pose = { ...S.pose, rss: 0 };
  const w = c.pads.window!;
  until(() => !!c.pads.count?.running, 300);
  expect(S.pose.rss).toBe(1);
  expect(c.pads.window!.t).toBe(w.t);
  expect(Math.abs((w.t - c.nowTime()) * M_SECONDS + c.pads.count!.t)).toBeLessThan(1);
  expect(s.timeSpeed * M_SECONDS).toBeCloseTo(1, 6);
  expect(said.filter((m) => m.startsWith(SHUTTLE_COUNT[0]!.say!)).length).toBe(1);
  // (taken up later — « by itself » —: held there, on the window all the same, its arms clear by then, without the nine minutes' words)
  c.padDo("recycle");
  expect(c.padDo("station", { from: 155 })).toMatch(/the count held at T−02:35/);
  expect([c.pads.count!.t, c.pads.window!.from]).toEqual([-155, 155]);
  until(() => !!c.pads.count?.running, 300);
  expect(Math.abs((c.pads.window!.t - c.nowTime()) * M_SECONDS + c.pads.count!.t)).toBeLessThan(1);
  expect(c.pads.count!.t).toBeWithin(-156, -140);
  expect(S.goal).toMatchObject({ rss: 1, oaa: 1 });
  expect(said.filter((m) => m.startsWith(SHUTTLE_COUNT[0]!.say!)).length).toBe(1);
  // (a pilot with the warp in hand: the hub leaves it alone, at the wait and at its end)
  c.padDo("recycle");
  s.autoWarp = false;
  s.timeSpeed = 40 / M_SECONDS;
  c.padDo("station");
  until(() => false, 1);
  expect(s.timeSpeed * M_SECONDS).toBeCloseTo(40, 6);
  c.time = c.shipTime = c.pads.window!.t - (-SHUTTLE_COUNT[0]!.at + 5) / M_SECONDS;
  until(() => !!c.pads.count?.running, 10);
  expect(c.pads.count!.running).toBe(true);
  expect(s.timeSpeed * M_SECONDS).toBeCloseTo(40, 6);
  // (a save at the instant of the ignition is no pad's)
  const save = c.padSave()!;
  expect(checkPad({ ...save, t: IGNITION - 1 })).toBe(true);
  expect(checkPad({ ...save, t: IGNITION })).toBe(false);
  c.pads.leave(null);
  expect(padWindow(c)).toBeNull();
});

test("the wait let go (⌫), recycled, resumed too early, kept in a save; the window closed on a count held past it", () => {
  const { c, s, until } = onPad();
  c.padDo("station");
  until(() => false, 1);
  expect(s.timeSpeed * M_SECONDS).toBeGreaterThan(100);
  expect(c.padDo("resume")).toMatch(/goes on by itself/);
  expect(c.releaseFlight()).toContain("the wait for the launch window");
  expect([c.pads.count, c.pads.window]).toEqual([null, null]);
  expect(s.timeSpeed * M_SECONDS).toBeCloseTo(1, 6);
  c.padDo("station");
  const save = c.padSave()!;
  expect(save.to).toBe("iss");
  c.padRestore(save);
  expect(c.pads.count!.held).toBe("window");
  // (the clock set past it: the next one)
  const first = c.pads.window!.t;
  c.time = c.shipTime = first + 3600 / M_SECONDS;
  c.padStep(1);
  expect(c.pads.window!.t).toBeGreaterThan(first + 3600 / M_SECONDS);
  until(() => !!c.pads.count?.running, 200);
  c.padDo("hold");
  c.time = c.shipTime = c.nowTime() + (WINDOW_OPEN + 60) / M_SECONDS;
  expect(c.padDo("resume")).toMatch(/window to the ISS has closed/);
  // (held to the last second of its window, on it still: it goes on)
  const P = c.pads;
  P.window = { ...P.window!, t: c.nowTime() };
  P.count = { ...P.count!, t: -WINDOW_OPEN };
  expect(c.padDo("resume")).toMatch(/^The count resumes at T−05:00/);
  // (an ordinary count is bound for nowhere)
  c.padDo("recycle");
  c.padDo("start", { from: 40 });
  until(() => !!c.ascent, 60);
  expect(c.ascent!.to).toBeNull();
});

test("the wait let go (⌫) by the clock: past the window at the hub's pace, the warp back to 1; the station lost, the count held, asked again refused", () => {
  const { c, s, until } = onPad();
  c.padDo("station");
  until(() => false, 1);
  expect(s.timeSpeed * M_SECONDS).toBeGreaterThan(100);
  const P = c.pads;
  c.time = c.shipTime = P.window!.t - (P.window!.from - 5) / M_SECONDS;
  c.padStep(1 / 30);
  expect([P.count!.running, s.timeSpeed * M_SECONDS]).toEqual([true, expect.closeTo(1, 6)]);
  c.padDo("recycle");
  c.padDo("station");
  // (its plane found not to come over the pad any more, the clock set past the window waited for)
  const then = c.nowTime();
  const st = issOrbit(then)!.X;
  onFlatOrbit(() => {
    c.time = c.shipTime = P.window!.t + 1;
    c.padStep(1 / 30);
    expect([P.window, P.count!.running, P.count!.held]).toEqual([null, false, "asked"]);
    expect(c.padDo("station")).toMatch(/does not pass over this pad/);
    expect(P.window).toBeNull();
  });
  // (its own orbit back, to a metre: a window again)
  const back = sub(issOrbit(then)!.X, st);
  expect(Math.sqrt(dot(back, back)) * M_METRES).toBeLessThan(1);
  expect(c.padDo("station")).toMatch(/^Launch window/);
});

test("the wait let go (⌫) is one thing, the pads' own frame another: another player's towers move; a count held on the ignition's instant keeps its engines", () => {
  const { c } = onPad();
  const P = c.pads;
  P.room.hear(3, { id: "lc39b", who: "flown", pose: { ...PAD_CLOSED }, goal: { ...PAD_CLEAR }, t: null, lift: null });
  c.padStep(5);
  expect(P.room.told.get(3)!.pose.rss).toBeGreaterThan(0);
  c.padDo("start", { from: 40 });
  P.count = { ...P.count!, t: IGNITION };
  expect(c.padDo("hold")).toMatch(/^The count is held at/);
  expect(P.count!.held).toBe("asked");
});
