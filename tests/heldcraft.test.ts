import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { fleet } from "../src/fleet";
import { advanceFrameClock } from "../src/frameclock";
import { CRAFT_SETTINGS, HeldCraft, PAGE_FIELDS, TOLD, UNTOLD } from "../src/game/heldcraft";
import { FREE, waitView } from "../src/load/wait-view";
import { setGroundRelief, toBodyFixed } from "../src/system/our-surface";
import { M_METRES } from "../src/units";
import type { VesselId } from "../src/vessels";
import { resetFlights, type Run } from "./helpers/flight";
import { glideFrom } from "./helpers/glide";
import { teardownWorld, WORLDS } from "./verify/flight-world";

// Our craft held by its autopilot while another player is followed (docs/PLAN-RESEAU-APPAREILS.md §5, HELD-2): the flight given to the second
// controller and given back is the flight never given — the same model, the same autopilots, the same orders —, and nothing of the one followed
// comes into ours. The page's controller shows him meanwhile, as in a room: his puppet, his kind, his fuel.

setDefaultTimeout(120_000);
// (the craft another file left parked, not taken for ours in the first of the two flights compared)
beforeEach(() => resetFlights());
afterEach(() => {
  setGroundRelief("earth", null);
  resetFlights();
});

const world = (id: string): Run => {
  const run = WORLDS.find((w) => w.id === id)!.setup();
  // (a helicopter is shown over a known ground only)
  setGroundRelief("earth", () => 700);
  return run;
};
/** a frame of the page: ours held flown first, then the page's controller (sim.ts step) */
const frame = (run: Run, H: HeldCraft | null) => {
  const c = run.c;
  advanceFrameClock(1000 / 30);
  if (H?.c) {
    H.step(1 / 30, c.time);
    c.puppetStep(1 / 30);
  } else c.update(1 / 30, c.time);
  if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
};
/** as ui/netsession.ts puppetFrame: his kind, his place, his fuel */
const follow = (run: Run, H: HeldCraft, his: VesselId) => {
  const c = run.c;
  const P = c.activePoseNow()!;
  expect(H.begin()).toBe(true);
  c.s.vessel = his;
  c.onJetStart = () => {};
  c.puppet = () => {
    const now = H.run((h) => h.activePoseNow());
    const Q = now ?? P;
    return { X: [Q.X[0] + 5000 / M_METRES, Q.X[1], Q.X[2]], vel: Q.V, fwd: Q.ax[2], up: Q.ax[1] };
  };
  c.followsOther = true;
  c.puppetStep(1 / 30);
  fleet.fuel[his] = 1234;
  c.pilot.throttle = 0.123;
};
const at = (run: Run) => {
  const P = run.c.activePoseNow()!;
  return toBodyFixed("earth", P.X, P.t).map((x) => x * M_METRES);
};
const apart = (a: number[], b: number[]) => Math.hypot(...a.map((x, k) => x - b[k]!));

for (const [id, his] of [
  ["air-B", "a320"],
  ["air-B", "f35"],
  ["air-A320", "h145"],
  ["air-A320", "a320"],
] as [string, VesselId][])
  test(`${id}, a ${his} followed ten seconds: ours where it would have come to, its fuel, its lever, its holds its own`, () => {
    const fly = (held: boolean) => {
      const run = world(id);
      try {
        const kind = fleet.active;
        for (let i = 0; i < 60; i++) frame(run, null);
        run.c.apSet({ ap: true, athr: true });
        for (let i = 0; i < 60; i++) frame(run, null);
        const H = new HeldCraft({ camera: () => run.c, lost: (why) => expect(why).toBe(""), say: () => {}, key: () => "⇧K" });
        const settings = run.c.s;
        if (held) follow(run, H, his);
        for (let i = 0; i < 300; i++) frame(run, H);
        if (held) {
          expect(fleet.active).toBe(his);
          expect(H.end()).toBe(true);
        }
        // (the page's settings object, everyone's: still the same one, our craft's again)
        expect(run.c.s).toBe(settings);
        expect(fleet.active).toBe(kind);
        expect(settings.vessel).toBe(kind);
        const free = Object.keys(fleet.free);
        const back = at(run);
        for (let i = 0; i < 60; i++) frame(run, null);
        return {
          back,
          free,
          after: at(run),
          fuel: fleet.fuel[kind],
          throttle: run.c.pilot.throttle,
          jet: { ...run.c.jetModes },
          ap: run.c.a320Fmgc?.ap,
        };
      } finally {
        teardownWorld(run);
      }
    };
    const [never, given] = [fly(false), fly(true)];
    expect(apart(never.back, given.back)).toBeLessThan(0.01);
    expect(apart(never.after, given.after)).toBeLessThan(0.01);
    // (no copy of the one followed among ours)
    expect(given.free).toEqual(never.free);
    expect(given.fuel).toBeCloseTo(never.fuel ?? 0, 3);
    expect(given.throttle).toBeCloseTo(never.throttle, 4);
    expect(given.jet).toEqual(never.jet);
    expect(given.ap).toEqual(never.ap);
  });

// (29 Dec 2026, probes/follow-ground on a cold cache: the cockpit a compile had forced as he left to look at another came back with his craft, and
// stayed, the view he had chosen lost)
test("a player followed while a wait forces the cockpit: the view given back with our craft is the one chosen; one chosen itself is kept", () => {
  const back = (forced: boolean) => {
    const run = world("air-A320");
    try {
      const c = run.c;
      c.s.shipMount = "chase";
      const i = { flying: true, craft: "aircraft" as const, worldMissing: forced, view: "ours" };
      for (const now of [0, 1000]) {
        const m = waitView.step({ ...i, now, mount: c.s.shipMount });
        if (m) c.s.shipMount = m as typeof c.s.shipMount;
      }
      const shown = c.s.shipMount;
      const H = new HeldCraft({ camera: () => c, lost: () => {}, say: () => {}, key: () => "⇧K" });
      follow(run, H, "f35");
      frame(run, H);
      for (const now of [2000, 3000]) waitView.step({ ...i, now, worldMissing: false, mount: c.s.shipMount });
      expect(H.end()).toBe(true);
      return [shown, c.s.shipMount];
    } finally {
      waitView.state = { ...FREE };
      teardownWorld(run);
    }
  };
  expect(back(true)).toEqual(["cockpit", "chase"]);
  expect(back(false)).toEqual(["chase", "chase"]);
});

test("our Shuttle gliding home by its autopilot, an A320 followed all the way: on the runway where it lands never given, its report told once", () => {
  const fly = (held: boolean) => {
    const run = glideFrom({ alongKm: -40, acrossKm: 4, hKm: 13, speed: 330, vs: -70, psiDeg: 0 }, "shuttle");
    try {
      const reports: string[] = [];
      run.c.onFlightReport = (r) => void (r && reports.push(`${r.title} ${r.letter}`));
      for (let i = 0; i < 60; i++) frame(run, null);
      const lost: string[] = [];
      const H = new HeldCraft({ camera: () => run.c, lost: (why) => void lost.push(why), say: () => {}, key: () => "⇧K" });
      if (held) follow(run, H, "a320");
      const ours = <T>(f: (c: Run["c"]) => T): T => (H.c ? (H.run(f) as T) : f(run.c));
      let s = 0;
      while (s++ < 30 * 600 && !ours((c) => !!c.ourLanded || !!c.airFlight.failure)) frame(run, H);
      expect(H.how).toBe(held ? "auto" : "ground");
      if (held) expect(H.end()).toBe(true);
      expect(fleet.active).toBe("shuttle");
      return {
        lost,
        reports,
        landed: !!run.c.ourLanded,
        at: at(run),
        chute: run.c.shuttle.chute,
        s: s / 30,
        td: run.c.entryLog!.summary().touchdown,
      };
    } finally {
      teardownWorld(run);
    }
  };
  const [never, given] = [fly(false), fly(true)];
  console.log(`  down ${given.s.toFixed(0)} s later, ${given.td?.along.toFixed(0)} m past the threshold; ${given.reports.join(", ")}`);
  expect([given.lost, given.landed, given.chute]).toEqual([[], true, "gone"]);
  expect(given.reports).toEqual(never.reports);
  expect(given.reports.length).toBe(1);
  // (stopped at the same place, to what a last bit makes of 230 s of guidance: 0.09 m apart on the M1 Max, 3.2 m on GitHub's machines,
  // 33 m with one sine in 7919 off by its last bit — the flights of ten seconds above hold the centimetre)
  expect(apart(never.at, given.at)).toBeLessThan(100);
});

test("what stays with the page's controller exists on it: a field renamed is not silently taken for the flight's", () => {
  const run = world("air-B");
  try {
    const own = new Set(Object.keys(run.c));
    // (set by the page alone: main.ts)
    const pages = new Set(["trafficRigVisible", "radioRead"]);
    expect([...PAGE_FIELDS].filter((k) => !own.has(k) && !pages.has(k))).toEqual([]);
    expect(CRAFT_SETTINGS.filter((k) => !(k in run.c.s))).toEqual([]);
  } finally {
    teardownWorld(run);
  }
});

test("every word a controller has for its page is sorted: told by the craft held (TOLD), or not, for a reason (UNTOLD)", async () => {
  const words = new Set<string>();
  const src = `${import.meta.dir}/../src`;
  for (const f of ["controls.ts", ...new Bun.Glob("controller/*.ts").scanSync(src)])
    for (const m of (await Bun.file(`${src}/${f}`).text()).matchAll(/^\s+(on[A-Z]\w*)(\?:|: \(\() /gm)) words.add(m[1]!);
  // (its loss: the host's `lost`)
  const known = [...TOLD, ...UNTOLD, "onCraftLost"] as string[];
  expect([...words].filter((k) => !known.includes(k)).sort()).toEqual([]);
  expect(words.size).toBeGreaterThan(30);
  expect(TOLD.filter((k) => (UNTOLD as readonly string[]).includes(k))).toEqual([]);
});
