import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { captureCraft, checkCraft, restoreCraft } from "../../src/controller/craftsave";
import { launchFrame, launchVehicle } from "../../src/controller/launchfx";
import { launchCamNow, launchSound } from "../../src/controller/launchcine";
import { COUNT_LATEST, PAD_ORDERS, PAD_VIEW, padFrames } from "../../src/controller/launchpad";
import { fleet } from "../../src/fleet";
import { VEHICLE } from "../../src/launch/layout";
import { LEAN_MOST } from "../../src/launch/parts";
import { MASS } from "../../src/shuttle/ascent";
import { SHUTTLE_COUNT } from "../../src/launch/sequence";
import { toPad } from "../../src/launch/sites";
import { M_METRES } from "../../src/system/solar";
import { M_SECONDS } from "../../src/units";
import { padViolations } from "../../src/verify/pad-invariants";
import { flight, HELD, resetFlights, type Run } from "../helpers/flight";
import { ourGroundPose } from "../../src/game/place";
import { overGround } from "../../src/game/tools";
import { explore, type ExploreAction } from "./explorer";

// The launch pads on the REAL controller (docs/PLAN-NAVETTE-HELICOPTERES.md N5): every sequence of the orders its card, its wheel, __bh and
// TARS give — the Shuttle set on a pad, its towers and arms sent, its count started, held, resumed, recycled, the controls released, an
// autopilot asked, the engines at full, another craft taken, the flight saved and loaded —, judged by src/verify/pad-invariants.ts PAD-1…5
// right after each order and after the pad has moved (PAD-6, the view about it, on its own). Then its witnesses: each invariant sees the defect injected for it.

// (depth 4: 766 states, 240 s alone, 390 beside seven others — 26 Dec 2026, the window to the station added)
setDefaultTimeout(2_520_000);
const DEPTH = Number(process.env.PAD_DEPTH ?? 4);
afterAll(resetFlights);

const world = (): Run => {
  const g = ourGroundPose("earth", 28.615, -80.69, 0);
  const run = flight(g, false, "shuttle");
  // (the other craft: an F-35, on a runway by the page's hook)
  run.c.onJetStart = () => {};
  run.c.padPlace("lc39a");
  return run;
};
/** the scene's seconds given to the craft (a frame each second is enough for a craft that stands) and to the pad */
const pass = (w: Run, s: number) => {
  for (let i = 0; i < s; i++) {
    // (climbing: each second flown whole, at ten frames a second — a second skipped is a second it falls)
    if (w.c.ascent) for (let k = 0; k < 30; k++) w.fly(1 / 30);
    else if (i < 2) w.fly(1 / 30);
    w.c.padStep(1);
    w.c.ascentLoose(1);
  }
};
const ACTIONS: ExploreAction<Run>[] = [
  { id: "place:39a", run: ({ c }) => c.padDo("place", { pad: "lc39a" }) },
  { id: "place:39b", run: ({ c }) => c.padDo("place", { pad: "lc39b" }) },
  { id: "start:540", run: ({ c }) => c.padDo("start") },
  { id: "start:155", run: ({ c }) => c.padDo("start", { from: 155 }) },
  { id: "start:40", run: ({ c }) => c.padDo("start", { from: 40 }) },
  { id: "station", run: ({ c }) => c.padDo("station") },
  // (the wait for its window done: the clock at it, as the page's own warp brings it there)
  {
    id: "window:in",
    run: (w) => {
      const W = w.c.pads.window;
      if (W && w.c.pads.count?.held === "window") w.c.time = w.c.shipTime = W.t - 539 / M_SECONDS;
      w.c.sync();
      pass(w, 1);
    },
  },
  { id: "hold", run: ({ c }) => c.padDo("hold") },
  { id: "resume", run: ({ c }) => c.padDo("resume") },
  { id: "recycle", run: ({ c }) => c.padDo("recycle") },
  ...(["rss-close", "rss-open", "arm-extend", "hood-extend", "all-clear", "all-close"] as const).map((o) => ({
    id: o,
    run: ({ c }: Run) => c.padDo(o),
  })),
  { id: "release", run: ({ c }) => c.releaseFlight() },
  { id: "auto:takeoff", run: ({ c }) => c.pilotAutoCmd("takeoff") },
  { id: "auto:hover", run: ({ c }) => c.pilotAutoCmd("hover") },
  { id: "fly:hand", run: ({ c }) => c.padDo("fly-hand") },
  { id: "fly:auto", run: ({ c }) => c.padDo("fly-auto") },
  { id: "cameras", run: ({ c }) => c.padDo("cameras") },
  { id: "engine-out", run: ({ c }) => c.padDo("engine-out") },
  { id: "abort-rtls", run: ({ c }) => c.padDo("abort-rtls") },
  { id: "abort-tal", run: ({ c }) => c.padDo("abort-tal") },
  { id: "abort-aoa", run: ({ c }) => c.padDo("abort-aoa") },
  { id: "abort-ato", run: ({ c }) => c.padDo("abort-ato") },
  { id: "throttle", run: ({ c }) => void (c.pilot.throttle = 1) },
  { id: "switch:f35", run: ({ c }) => void c.switchVessel("f35") },
  { id: "switch:shuttle", run: ({ c }) => void c.switchVessel("shuttle") },
  {
    id: "save-load",
    run: ({ c }) => {
      const b = checkCraft(JSON.parse(JSON.stringify(captureCraft(c))));
      if (!b) throw new Error("a save refused");
      restoreCraft(c, b);
    },
  },
  // (the clock set three hours on — a date, a scene's own hour —: the Earth turned under it; seen at the next frame, as the page does)
  {
    id: "clock:+3h",
    run: (w) => {
      // (climbing, carried over its ground by the page's own way — game/tools.ts jumpTo)
      const t0 = w.c.nowTime(),
        t1 = t0 + 10800 / M_SECONDS;
      const over = w.c.ascent ? overGround(w.c, "earth", t0) : null;
      w.c.time = t1;
      w.c.shipTime = over ? Number.NaN : t1;
      over?.(t1);
      w.c.sync();
      pass(w, 1);
    },
  },
  { id: "wait:30", run: (w) => pass(w, 30) },
  { id: "wait:100", run: (w) => pass(w, 100) },
];
const third = (x: number) => (x <= 0 ? "0" : x >= 1 ? "1" : "~");
const key = ({ c }: Run) => {
  const P = c.pads;
  const S = P.on ? P.at[P.on] : null;
  const n = P.count;
  return [
    fleet.active,
    P.on ?? "-",
    c.ascent ? `up:${c.ascentNow()!.stage}` : c.loose.length ? "loose" : "-",
    n ? `${n.running ? "run" : n.held}:${SHUTTLE_COUNT.filter((e) => e.at < n.t).length}` : "-",
    S ? (["rss", "oaa", "hood", "gox"] as const).map((k) => third(S.pose[k]) + S.goal[k]).join() : "-",
    c.pilot.auto,
    c.pilot.throttle > 0 ? "thr" : "",
    launchCamNow(c) ? "film" : "",
    P.window ? "window" : c.ascent?.to ? "station" : c.toStation ? "rendezvous" : "",
    c.ascent?.out ? "out" : "",
    c.ascent?.abort ? `${c.ascent.abort.mode}:${c.ascent.abort.leg}` : "",
    c.ourLanded ? "landed" : "air",
  ].join("|");
};

describe("N5 — the launch pads, on the real controller", () => {
  test("every sequence of the pad's orders keeps PAD-1…5", () => {
    const r = explore<Run>({
      setup: world,
      teardown: resetFlights,
      actions: ACTIONS,
      key,
      // (as the page draws it: at the next frame, no time passed)
      check: ({ c }) => (c.padStep(0), padViolations(c)),
      settle: (w) => pass(w, 3),
      held: HELD,
      depth: DEPTH,
    });
    console.log(`  depth ${DEPTH}: ${r.states} states, ${r.transitions} transitions, ${(r.ms / 1000).toFixed(1)} s`);
    for (const x of r.counterexamples.slice(0, 8)) console.log(`    ${x.invariant} (${x.when}) after ${x.path.join(" → ")}: ${x.why}`);
    for (const x of r.thrown.slice(0, 4)) console.log(`    thrown after ${x.path.join(" → ")}: ${x.error}`);
    expect(r.counterexamples).toEqual([]);
    expect(r.thrown).toEqual([]);
    // (the walk reaches what it must: the count at its stop, held by hand, the other pad, another craft)
    const keys = [...r.reached.keys()].join("\n");
    for (const k of ["|asked:", "|lc39b|", "f35|-|", "|up:boosters|", "|up:engines|", "|window:0|"]) expect(keys).toContain(k);
  });

  test("the whole count, second by second: its events said, the arms clear, the vehicle on its posts to the last — then off them", () => {
    const w = world();
    const said: string[] = [];
    w.c.onRadio = (m, who) => who === "launch" && said.push(m);
    w.c.pilot.throttle = 1;
    w.c.padDo("start");
    for (let i = 0; i < 539; i++) {
      pass(w, 1);
      expect(padViolations(w.c)).toEqual([]);
    }
    const n = w.c.padNow();
    expect(n).toMatchObject({ t: -1, running: true, on: "lc39a", ascent: null });
    expect(n.pose).toMatchObject({ rss: 1, oaa: 1, hood: 1, gox: 1 });
    // (the engines lit six seconds before, the tank lighter by what they drank)
    expect(fleet.stack!.tank!).toBeLessThan(MASS.propellant - 4000);
    expect(fleet.stack!.tank!).toBeGreaterThan(MASS.propellant - 10_000);
    pass(w, 3);
    expect(w.c.padNow()).toMatchObject({ on: null, t: null, ascent: { stage: "boosters" } });
    expect(padViolations(w.c)).toEqual([]);
    // (each event once)
    expect(said.length).toBe(SHUTTLE_COUNT.filter((e) => e.say).length);
    // (its pad left empty: no other Shuttle put there in its place)
    expect(w.c.pads.flown).toBe("lc39a");
    resetFlights();
  });

  test("the orders refused: off a pad, the count running, the tower closed, a late start; the crew stays aboard", () => {
    const w = world();
    const { c } = w;
    expect(c.padCount("start", 20)).toContain("T−00:31");
    expect(c.pads.count).toBeNull();
    c.padDo("start");
    expect(c.padSend("arm-extend")).toMatch(/hold|arrêtez/);
    c.padDo("hold");
    for (const o of Object.keys(PAD_ORDERS)) expect(c.padSend(o)).not.toMatch(/unknown|inconnu/);
    expect(c.padSend("nonsense")).toMatch(/unknown|inconnu/);
    c.padSend("rss-close");
    pass(w, 95);
    expect(c.padDo("resume")).toMatch(/rolled back|reculée/);
    c.padDo("recycle");
    expect(c.padDo("start")).toMatch(/rolled back|reculée/);
    expect(c.character.disembark()).toMatch(/launch pad|pas de tir/);
    expect(c.padPlace("nowhere")).toMatch(/nowhere/);
    c.switchVessel("f35");
    expect(c.padPlace("lc39a")).toMatch(/Space Shuttle|navette/);
    expect(c.padCount("start")).toMatch(/not on|n'est pas/);
    resetFlights();
  });

  test("left standing on its pad for another craft, it is found there again: its posts, its arms, its count held", () => {
    const w = world();
    const { c } = w;
    c.padDo("start", { from: 200 });
    pass(w, 60);
    const before = c.padNow();
    c.switchVessel("f35");
    expect(c.padNow()).toMatchObject({ on: null, t: null });
    pass(w, 5);
    c.switchVessel("shuttle");
    const after = c.padNow();
    expect(after).toMatchObject({ on: "lc39a", held: "asked", running: false, pose: before.pose! });
    expect(after.t!).toBeCloseTo(before.t!, 6);
    expect(padViolations(c)).toEqual([]);
    pass(w, 5);
    expect(padViolations(c)).toEqual([]);
    // (a new flight elsewhere: the pad let go for good)
    c.newFlight();
    expect(c.pads.parked).toBeNull();
    expect(c.pads.on).toBeNull();
    resetFlights();
  });

  test("each order does what it says: the latest start, held twice, resumed, recycled, a craft no longer there", () => {
    const w = world();
    const { c } = w;
    // (at its first second, saved: a pad's save)
    c.padDo("start");
    expect(checkCraft(captureCraft(c))).not.toBeNull();
    pass(w, 120);
    expect(c.padDo("resume")).toMatch(/is running|tourne|en cours/);
    c.padDo("hold");
    const t0 = c.padNow().t!;
    expect(c.padDo("hold")).toMatch(/already|déjà/);
    // (the arm brought back during the hold: cleared again by the resumption, the clock going)
    c.padDo("arm-extend");
    pass(w, 60);
    expect(c.padNow()).toMatchObject({ t: t0, pose: { oaa: 0 } });
    c.padDo("resume");
    expect(c.padNow().running).toBe(true);
    pass(w, 60);
    expect(c.padNow().t!).toBeCloseTo(t0 + 60, 3);
    expect(c.padNow().pose!.oaa).toBe(1);
    // (recycled: no count, its parts back to a start's)
    c.padDo("recycle");
    pass(w, 200);
    expect(c.padNow()).toMatchObject({ t: null, pose: { rss: 1, oaa: 0, hood: 0, gox: 0 } });
    expect(c.padCount("nonsense")).toMatch(/none|aucun/);
    // (the latest start allowed; held once the engines are lit: an abort, they are shut down, the count only recycled)
    c.padDo("start", { from: -COUNT_LATEST });
    expect(c.padNow()).toMatchObject({ t: COUNT_LATEST, running: true });
    pass(w, 27);
    expect(fleet.stack).not.toBeNull();
    expect(checkCraft(captureCraft(c))).not.toBeNull();
    expect(c.padDo("hold")).toMatch(/abort|interrompu/);
    expect(c.padNow()).toMatchObject({ held: "cutoff", running: false });
    expect(fleet.stack).toBeNull();
    expect(c.padDo("resume")).toMatch(/recycle|départ/);
    c.padDo("recycle");
    expect(c.padNow().t).toBeNull();
    expect(c.padSend("rss-open", "lc40")).toMatch(/lc40/);
    // (gone from its posts by any other way: the pad let go at the next step)
    c.setOurLanded(null);
    c.padStep(1);
    expect(c.padNow()).toMatchObject({ on: null, t: null });
    // (a pad's save restored under another craft: the pads left as they are)
    c.switchVessel("f35");
    const before = JSON.stringify(c.pads.at);
    c.padRestore({ id: "lc39b", pose: { rss: 0, oaa: 1, hood: 1, gox: 0, vent: 0 }, t: -100 });
    expect(JSON.stringify(c.pads.at)).toBe(before);
    expect(c.pads.count).toBeNull();
    resetFlights();
  });

  test("a save not a pad's is refused", () => {
    const w = world();
    const b = captureCraft(w.c);
    const bad = (pad: unknown) => checkCraft({ ...b, pad });
    expect(bad({ id: "lc39a", pose: { rss: 1, oaa: 0, hood: 0, gox: 0, vent: 0 }, t: -100 })).not.toBeNull();
    for (const p of [
      { id: "lc40", pose: { rss: 1, oaa: 0, hood: 0, gox: 0, vent: 0 }, t: null },
      { id: "lc39a", pose: { rss: 1.5, oaa: 0, hood: 0, gox: 0, vent: 0 }, t: null },
      { id: "lc39a", pose: { rss: 1, oaa: 0, hood: 0.5, gox: 0.2, vent: 0 }, t: null },
      { id: "lc39a", pose: { rss: 1, oaa: 0, hood: 0, gox: 0, vent: 0 }, t: 5 },
      { id: "lc39a", pose: { rss: 1, oaa: 0, hood: 0, gox: 0, vent: 0 }, t: -900 },
      { id: "lc39a", t: null },
      null,
    ])
      expect(bad(p)).toBeNull();
    resetFlights();
  });

  test("witnesses: each invariant sees its defect, and nothing on a sound pad", () => {
    const seen = (spoil: (w: Run) => void) => {
      const w = world();
      expect(padViolations(w.c)).toEqual([]);
      spoil(w);
      const ids = padViolations(w.c).map((v) => v.id);
      resetFlights();
      return ids;
    };
    expect(seen(({ c }) => void (c.pads.at.lc39a.pose.gox = 0.3))).toContain("PAD-1");
    expect(seen(({ c }) => void (c.pads.on = null))).toContain("PAD-2");
    expect(seen(({ c }) => (c.padDo("start"), void (c.pads.count = { ...c.pads.count!, held: "asked" })))).toContain("PAD-3");
    expect(seen(({ c }) => (c.padDo("start"), void (c.pads.count = { ...c.pads.count!, t: 3 })))).toContain("PAD-3");
    expect(seen(({ c }) => (c.padDo("start", { from: 40 }), void (c.pads.at.lc39a.goal.oaa = 0)))).toContain("PAD-4");
    // (bound for the station: its window lost, met by a count that has gone on without it, its wait elsewhere than at the start; the
    // rendezvous asked for on the ground; a plane not the station's)
    expect(seen(({ c }) => (c.padDo("station"), void (c.pads.window = null)))).toContain("PAD-11");
    expect(seen(({ c }) => void (c.pads.window = { t: c.nowTime(), ahead: 10, from: 540 }))).toContain("PAD-11");
    expect(seen(({ c }) => (c.padDo("station"), void (c.pads.count = { ...c.pads.count!, t: -300 })))).toContain("PAD-11");
    expect(
      seen(({ c }) => (c.padDo("station"), void (c.pads.count = { ...c.pads.count!, running: true, held: null }))).filter(
        (x) => x === "PAD-11",
      ),
    ).toEqual(["PAD-11"]);
    expect(seen(({ c }) => void (c.toStation = true))).toContain("PAD-11");
    expect(
      seen((w) => {
        w.c.padDo("start", { from: 40 });
        pass(w, 45);
        w.c.ascent!.to = "iss";
      }),
    ).toContain("PAD-11");
    expect(seen(({ c }) => void (c.pilot.auto = "hover"))).toContain("PAD-5");
    expect(seen(({ c }) => void (c.s.roll += 5))).toContain("PAD-5");
    expect(seen(({ c }) => void (c.ourLanded!.q = [...c.ourLanded!.q.slice(0, 2), c.ourLanded!.q[2]! * (1 + 1e-7)] as never))).toContain(
      "PAD-5",
    );
  });

  test("PAD-6: about it, the horizon is level — locked on a target too (the title's scene opened on its side) — and entered from the pilot's seat", () => {
    const w = world();
    const { c } = w;
    c.s.shipMount = "around";
    for (const lock of [null, [0, 0, 1], [0.6, -0.8, 0]] as const) {
      c.shipAim = lock && ([...lock] as [number, number, number]);
      expect(padViolations(c)).toEqual([]);
    }
    c.shipAim = null;
    c.s.shipMount = "cockpit";
    w.fly(1 / 30);
    c.s.shipMount = "around";
    w.fly(1 / 30);
    expect(c.outside).toMatchObject(PAD_VIEW);
    expect(padViolations(c)).toEqual([]);
    // (its witness: the craft's own view about it, as anywhere else)
    const own = c.mountTarget.bind(c);
    c.mountTarget = () => ({ ...own(), up: undefined });
    expect(padViolations(c).map((v) => v.id)).toContain("PAD-6");
    resetFlights();
  });

  test("PAD-8: the flames, the water and the lean follow the engines; shut down, the stack comes back upright — and each defect is seen", () => {
    const w = world();
    const { c } = w;
    const quick = (s: number) => {
      for (let t = 0; t < s; t += 0.1) c.padStep(0.1);
      expect(padViolations(c)).toEqual([]);
    };
    c.padDo("start", { from: 31 });
    quick(23);
    const fx = c.pads.fx!.fx;
    expect(fx.water).toMatchObject({ to: null });
    expect(fx.spark).toMatchObject({ to: null });
    expect(fx.input!.flames.some((f) => f.level > 0)).toBe(false);
    expect(c.pads.lean).toBe(0);
    quick(5);
    expect(fx.input!.flames.filter((f) => f.level > 0).map((f) => f.kind)).toEqual(["ssme", "ssme", "ssme"]);
    expect(fx.puffs.length).toBeGreaterThan(20);
    expect(c.pads.lean).toBeGreaterThan(0.6 * LEAN_MOST);
    // (its own axes as they were: only the drawing leans)
    const seen = (spoil: () => () => void) => {
      const back = spoil();
      const ids = padViolations(c).map((v) => v.id);
      back();
      return ids;
    };
    expect(seen(() => ((c.pads.lean = 0.05), () => void (c.pads.lean = 0.01)))).toContain("PAD-8");
    expect(seen(() => (fx.puffs.push({ ...fx.puffs[0]!, born: Number.NaN }), () => void fx.puffs.pop()))).toContain("PAD-8");
    // (an abort)
    c.padDo("hold");
    c.padStep(0.1);
    expect(c.pads.lean).toBeGreaterThan(0.5 * LEAN_MOST);
    expect(padViolations(c)).toEqual([]);
    quick(5);
    expect(c.pads.lean).toBe(0);
    expect(fx.input!.flames.some((f) => f.level > 0)).toBe(false);
    expect(
      seen(
        () => (((fx.input!.flames[0]! as { level: number }).level = 1), () => void ((fx.input!.flames[0]! as { level: number }).level = 0)),
      ),
    ).toContain("PAD-8");
    // (its smoke gone, nothing left of it)
    quick(400);
    expect(c.pads.fx).toBeNull();
    resetFlights();
  });

  test("PAD-10: an engine lost, an abort — and each defect injected is seen", () => {
    const w = world();
    const { c } = w;
    c.padDo("start", { from: 40 });
    while (!c.ascent) pass(w, 1);
    c.padDo("engine-out");
    expect(c.padDo("abort-rtls")).toMatch(/Kennedy/);
    pass(w, 130);
    expect(c.ascent!.abort).toMatchObject({ mode: "rtls", leg: "out" });
    expect(padViolations(c)).toEqual([]);
    const A = c.ascent!,
      B = A.abort!;
    const seen = (defect: Partial<typeof A>, abort: Partial<typeof B> = {}) => {
      const was = { ...A },
        b = { ...B };
      Object.assign(A, defect);
      Object.assign(B, abort);
      const ids = padViolations(c).map((v) => v.id);
      Object.assign(A, was);
      Object.assign(B, b);
      return ids;
    };
    expect(seen({ out: { engine: 3, t: 1 } })).toContain("PAD-10");
    expect(seen({}, { mode: "moon" as never })).toContain("PAD-10");
    // (a second one lost: another than the first; a contingency: only then)
    expect(seen({ out2: { engine: A.out!.engine, t: 2 } })).toContain("PAD-10");
    expect(seen({ out: null, out2: { engine: 0, t: 2 } })).toContain("PAD-10");
    expect(seen({}, { mode: "contingency", site: null })).toContain("PAD-10");
    expect(seen({}, { site: null })).toContain("PAD-10");
    expect(seen({}, { mode: "ato" })).toContain("PAD-10");
    expect(seen({}, { mode: "tal", leg: "turn" })).toContain("PAD-10");
    expect(seen({}, { site: { body: "moon", name: "Shackleton", lat: -89, lon: 0 } })).toContain("PAD-10");
    expect(seen({ th: 4 })).toContain("PAD-10");
    expect(seen({ power: 140 })).toContain("PAD-10");
    expect(seen({})).toEqual([]);
    resetFlights();
  });

  test("PAD-9: filmed from the count to the climb, cut by cut; heard late from the beach, at once aboard; the pieces' motors — and each defect is seen", () => {
    const w = world();
    const { c } = w;
    const go = (s: number) => {
      // (a frame at a time, as the page's step: a piece let go moves with the frames of the craft it leaves)
      const dt = 1 / 30;
      for (let t = 0; t < s - 1e-6; t += dt) {
        w.fly(dt);
        c.ascentLoose(dt);
        c.padStep(dt);
        // (the view placed, as the page's frame does)
        if (c.outsideView() === "director") c.cineStep(dt);
        else if (c.cineOn) c.cineLeave();
        c.stepMount(dt);
      }
      expect(padViolations(c)).toEqual([]);
    };
    c.s.shipMount = "around";
    expect(c.padNow().camera).toBeNull();
    expect(c.padDo("cameras")).toMatch(/cut on the count|suivent le compte/);
    expect(c.s.shipMount).toBe("director");
    go(0.2);
    expect(c.padNow().camera?.id).toBe("wide");
    c.padDo("start", { from: 31 });
    const seen: string[] = [];
    for (let k = 0; k < 90; k++) {
      go(0.5);
      const id = c.padNow().camera!.id;
      if (seen.at(-1) !== id) seen.push(id);
      expect(c.cineFov).not.toBeNull();
    }
    expect(seen).toEqual(["wide", "deck", "nozzles", "lean", "cabin", "liftoff", "tower", "roll"]);
    // from the ground, the sound late; from the seat, at once
    expect(c.pads.air.now).toMatchObject({ aboard: false });
    expect(c.pads.air.now!.lag).toBeGreaterThan(1.5);
    const bangs: string[] = [];
    c.s.shipMount = "cockpit";
    go(1.5);
    expect(c.pads.air.now).toMatchObject({ aboard: true, lag: 0 });
    // the boosters let go: their motors, their bang
    go(120 - c.ascent!.t);
    while (fleet.stack!.boost !== null) go(1 / 30);
    bangs.push(...(launchSound(c)?.bangs.map((b) => b.kind) ?? []));
    expect(bangs).toContain("separation");
    const kicks = c.pads.fx!.fx.input!.flames.filter((f) => f.kind === "sep");
    expect(kicks.length).toBe(4);
    // (at the boosters' two ends, along the vehicle: not a frame of its way — 50 m at this speed — before or behind them)
    const V = launchVehicle(c, launchFrame(c)!)!;
    const along = kicks.map((f) => f.at.reduce((n, x, i) => n + (x - V.at[i]!) * V.ax[2]![i]!, 0)).sort((a, b) => a - b);
    [-15.3, -15.3, 23.7, 23.7].forEach((z, i) => expect(Math.abs(along[i]! - z)).toBeLessThan(1));
    expect(c.padDo("cameras")).toMatch(/cut on the count|suivent le compte/);
    go(0.2);
    expect(c.padDo("cameras")).toMatch(/off|coupées/);
    expect(c.s.shipMount).toBe("around");
    // (its witnesses)
    const spoilt = (spoil: () => () => void) => {
      const back = spoil();
      const ids = padViolations(c).map((v) => v.id);
      back();
      return ids;
    };
    const L = c.pads.air.now!;
    expect(spoilt(() => ((L.srb = 3), () => void (L.srb = 0)))).toContain("PAD-9");
    expect(spoilt(() => ((L.lag = -2), () => void (L.lag = 0)))).toContain("PAD-9");
    const { loose } = c;
    expect(spoilt(() => ((c.loose = []), () => void (c.loose = loose)))).toContain("PAD-9");
    c.s.shipMount = "director";
    go(0.2);
    expect(spoilt(() => ((c.cineFov = 0), () => void (c.cineFov = 40)))).toContain("PAD-9");
    resetFlights();
  });

  test("the vehicle stands on its pad's posts to a centimetre", () => {
    for (const id of ["lc39a", "lc39b"] as const) {
      const w = world();
      w.c.padDo("place", { pad: id });
      pass(w, 5);
      const F = padFrames().find((f) => f.site.id === id)!;
      const p = toPad(
        F,
        w.c.ourLanded!.q.map((x) => x * M_METRES),
      );
      VEHICLE.forEach((x, i) => expect(Math.abs(p[i]! - x)).toBeLessThan(0.01));
      resetFlights();
    }
  });
});
