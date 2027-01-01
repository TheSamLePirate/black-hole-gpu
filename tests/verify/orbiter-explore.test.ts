import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { captureCraft, checkCraft, restoreCraft } from "../../src/controller/craftsave";
import type { CameraController } from "../../src/controls";
import { ourOrbitPose } from "../../src/game/place";
import { alignItem } from "../../src/controller/startrack";
import { freshAlign, sizeOf } from "../../src/shuttle/alignment";
import { APU, type OrbiterState } from "../../src/shuttle/systems";
import { type OrbiterSeen, orbiterViolations } from "../../src/verify/orbiter-invariants";
import { flight, HELD, resetFlights } from "../helpers/flight";
import { glideFrom } from "../helpers/glide";
import { explore, type ExploreAction } from "./explorer";

// The Space Shuttle's systems on the REAL controller (docs/PLAN-NAVETTE-HELICOPTERES.md N10): every sequence of the crew's switches (the
// deck's, __bh's and TARS's one entry), of the failures and their actions, of the payload bay, of the flight engineer on or off, of a save
// loaded, of a minute, an hour, a day of them, on orbit and in the entry, judged by src/verify/orbiter-invariants.ts ORB-1…12. The panels of
// the navigation, the radios, the payload, the helium and the pyrotechnics (N30, N31) in an alphabet of their own. Then its witnesses: each
// invariant sees the defect injected for it.

setDefaultTimeout(1_380_000);
const DEPTH = Number(process.env.ORBITER_DEPTH ?? 3);
afterAll(resetFlights);

interface World {
  c: CameraController;
  seen: OrbiterSeen;
}
const step = (w: World, s: number, times = 1) => {
  const S = w.c.systemsOf("shuttle")!;
  for (let i = 0; i < times; i++) {
    // (judged on its last step alone: one copy for a day of them)
    if (i === times - 1) w.seen.before = structuredClone(w.c.orbiter.state) as OrbiterState;
    // (the flight's own way: the failures' fixes timed, then the systems)
    S.t += s;
    for (const f of S.failures) if (!f.fixed && f.fixAt !== undefined && S.t >= f.fixAt) f.fixed = true;
    w.c.orbiterStep(S, s);
  }
};
const begin = (where: "orbit" | "entry") => (): World => {
  if (where === "entry") {
    const { c, fly } = glideFrom({ alongKm: -30, acrossKm: 0, hKm: 9, speed: 230, vs: -60, psiDeg: 0 }, "shuttle");
    fly(0.2);
    const w = { c, seen: { before: null, nominal: true } };
    step(w, 1);
    return w;
  }
  const P = ourOrbitPose({ body: "earth", altKm: 340, inc: 28 } as never, 0);
  const { c, fly } = flight({ X: P.X, fwd: P.fwd, up: P.up, vel: P.vel } as never, false, "shuttle");
  fly(0.1);
  const w = { c, seen: { before: null, nominal: true } };
  step(w, 1);
  return w;
};
/** a switch turned over by the crew's hand */
const turn = (id: string, ...places: number[]): ExploreAction<World> => ({
  id: `switch:${id}`,
  run: (w) => {
    const now = w.c.orbiter.state.sw[id] ?? places[0]!;
    w.c.orbiterSwitch(id, places[(places.indexOf(now) + 1) % places.length]!);
    w.seen.nominal = false;
    step(w, 1);
  },
});
const ACTIONS: ExploreAction<World>[] = [
  turn("electrical/fc/reactant-valve-status", 1, 0),
  turn("electrical/fc[1]/bus-connector-status", 1, 0),
  turn("electrical/bus/tie-switch", 0, 1),
  turn("electrical/bus[1]/tie-switch", 0, 1),
  turn("electrical/ac/inverter-power-switch", 1, 0),
  turn("apu/apu/apu-operate", 0, 1),
  turn("apu/apu/fuel-valve-status", 0, 1),
  turn("apu/apu/boiler-power-status", 0, 1),
  turn("apu/apu[1]/hyd-pump-pressure-select", 0, 1),
  turn("atcs/freon-pump-1-status", 1, 0, -1),
  turn("atcs/water-pump-2-status", 1, 0),
  turn("atcs/topping-duct-heater-switch", 1, 0),
  turn("eclss/cabin/vent-valve", 0, 1),
  turn("eclss/cabin/vent-isolation-valve", 0, 1),
  turn("eclss/oxygen/sys1-o2-supply-valve-status", 1, 0),
  turn("fire-suppression/avbay-1-arm-switch", 0, 1),
  turn("mechanical/et-umbilical-door-mode", 0, 1),
  turn("dps/gpc1-power-switch", 1, 0),
  turn("dps/gpc2-mode-switch", 1, 0, -1),
  turn("dps/gpc5-mode-switch", 1, -1),
  turn("dps/gpc5-bus-switch", 1, 0),
  ...([true, false] as const).map(
    (on): ExploreAction<World> => ({
      id: on ? "backup:engage" : "backup:disengage",
      run: (w) => {
        w.c.orbiterBackup(on);
        w.seen.nominal = false;
        step(w, 1);
      },
    }),
  ),
  ...(["fuelCell", "apu", "freon", "cabinLeak", "avFire", "bus", "gpc", "gpcSet"] as const).flatMap((k): ExploreAction<World>[] => [
    {
      id: `fail:${k}`,
      run: (w) => {
        // (one of each under way at most: as they are drawn)
        if (!w.c.systemsOf("shuttle")!.failures.some((f) => f.kind === k && !f.fixed)) w.c.systemsFail(k);
        w.seen.nominal = false;
        step(w, 1);
      },
    },
    {
      id: `fix:${k}`,
      run: (w) => {
        w.c.systemsFix(k);
        step(w, 1);
      },
    },
  ]),
  { id: "discharge:1", run: (w) => (w.c.orbiterDischarge(1), step(w, 1)) },
  { id: "silence", run: (w) => w.c.orbiterSilence() },
  { id: "bay", run: (w) => (w.c.shuttleBaySet(), step(w, 1)) },
  { id: "engineer", run: (w) => void ((w.c.s.shuttleEngineer = !w.c.s.shuttleEngineer), (w.seen.nominal = false)) },
  {
    id: "save-load",
    run: ({ c, seen }) => {
      const b = checkCraft(JSON.parse(JSON.stringify(captureCraft(c))));
      if (!b) throw new Error("a save refused");
      const [power, effects, phase] = [c.orbiter.power, c.orbiter.effects, c.orbiter.phase];
      restoreCraft(c, b);
      // (this frame's figures: the next step's; the frame before the load's, the same state)
      Object.assign(c.orbiter, { power, effects, phase });
      seen.before = null;
    },
  },
  { id: "wait:60", run: (w) => step(w, 10, 6) },
];
/** the panels of N30 and N31, with what moves under them: a failure of the four computers, a cell's, a save, time */
const PANELS: ExploreAction<World>[] = [
  turn("navigation/gps-power-switch", 1, 0),
  turn("navigation/tacan-sys1-switch", 3, 0),
  turn("navigation/air-data-deploy-left-switch", 0, 1, 2),
  turn("dummy/switch/cont-bus-pwr-mn-a", 1, 0),
  turn("dummy/R1-panel-dummy/o2-man-valve-1", 1, 0),
  turn("dummy/switch/o2-tank1-r-t", 0, 2),
  turn("electrical/ac/ac-cont-1a", 1, 0),
  turn("mps/engine/helium-interconnect-valve-status", 0, 1, -1),
  turn("mps/helium-isolation-valve-Px-status", 0, 1),
  turn("mps/LO2-manifold-valve-status", 0, 1),
  turn("antenna/xpndr-sel-switch", 1, 0),
  turn("ku/mode", 0, -1),
  turn("ku/function", 0, 3),
  turn("antenna/ku-antenna-slew-azimuth-cmd", 0, 1),
  turn("mechanical/ku-antenna-deploy-switch", 0, 1),
  turn("mechanical/ku-antenna-arm-switch", 0, 1),
  turn("mechanical/ku-antenna-jett-switch", 0, 1),
  turn("fcs/controller-power-cdr", 1, 0),
  {
    id: "imus",
    run: (w) => {
      const off = (w.c.orbiter.state.sw["navigation/imu1-switch"] ?? 1) !== 0;
      for (const k of [1, 2, 3]) w.c.orbiterSwitch(`navigation/imu${k}-switch`, off ? 0 : 1);
      w.seen.nominal = false;
      step(w, 1);
    },
  },
  ...ACTIONS.filter((a) => ["fail:gpcSet", "fail:fuelCell", "bay", "engineer", "save-load", "wait:60"].includes(a.id)),
];
const panelsKey = (w: World) => {
  const S = w.c.orbiter.state;
  return `${key(w)}${JSON.stringify([S.nav.probes.map((x) => round(x, 0.5)), S.nav.gps, S.nav.tacan, S.ku.gone, S.ku.track, round(S.ku.off, 5), S.voice, S.tripped, S.he.map((x) => round(x, 400)), round(S.doors.ku, 0.5)])}`;
};
/** an item typed on SPEC 21 or SPEC 22 */
const item = (page: "imu" | "trk", n: number, v?: number): ExploreAction<World> => ({
  id: `${page}:${n}${v === undefined ? "" : `=${v}`}`,
  run: (w) => {
    alignItem(w.c.orbiter.state, page, n, v);
    w.seen.nominal = false;
    step(w, 1);
  },
});
/** the inertial units and the star trackers (N34): the order, their two pages, their switches, what moves under them. Two bright stars are
 *  put before them: the ship stands still here, the controller's step alone is run. */
const STARS: ExploreAction<World>[] = [
  { id: "align", run: (w) => (w.c.orbiterAlign(), step(w, 1)) },
  {
    id: "sky",
    run: (w) => {
      // (two sightings kept, as the trackers leave them)
      (w.c.orbiter.state.align ??= freshAlign()).table = [
        { id: 1, age: 0, err: 0.01 },
        { id: 5, age: 0, err: 0.01 },
      ];
      step(w, 1);
    },
  },
  ...[10, 16, 17].map((n) => item("imu", n)),
  ...[1, 3, 4, 7, 9, 15, 20].map((n) => item("trk", n)),
  item("trk", 11, 3),
  turn("mechanical/star-tracker-y-switch", 1, -1),
  turn("navigation/imu1-switch", 1, 0),
  { id: "backspace", run: (w) => void w.c.releaseFlight() },
  { id: "wait:70", run: (w) => step(w, 10, 7) },
  { id: "wait:1h", run: (w) => step(w, 60, 60) },
  { id: "wait:1d", run: (w) => step(w, 3600, 24) },
  ...ACTIONS.filter((a) => ["fail:bus", "engineer", "save-load"].includes(a.id)),
];
const starsKey = (w: World) => {
  const A = w.c.orbiter.state.align;
  return `${key(w)}${JSON.stringify(A && [A.units, A.turning > 0, A.table.map((s) => s.id), A.trackers.map((T) => [T.mode, T.id, T.want, T.open, T.status]), A.off.map((o) => round(sizeOf(o), 0.02))])}${w.c.orbiter.aligning}${!!w.c.orbiter.toStars}`;
};
/** the time an entry has, or an orbit */
const WAITS: Record<"orbit" | "entry", ExploreAction<World>[]> = {
  orbit: [
    { id: "wait:1h", run: (w) => step(w, 60, 60) },
    { id: "wait:1d", run: (w) => step(w, 3600, 24) },
  ],
  entry: [{ id: "wait:10min", run: (w) => step(w, 10, 60) }],
};
const round = (x: number, k: number) => Math.round(x / k);
const key = ({ c, seen }: World) => {
  const S = c.orbiter.state;
  return JSON.stringify([
    S.sw,
    S.phase,
    S.cells.map((q) => [q.on, q.dead, round(q.stack, 40)]),
    S.apus.map((a) => [a.dead, a.over, round(a.speed, 60), round(a.fuel, 60), round(a.oil, 120)]),
    S.freon.map((f) => [f.dead, round(f.out, 60)]),
    round(S.supply, 120),
    [round(S.cabin.o2, 1.5), round(S.cabin.n2, 6)],
    S.bays.map((b) => [b.halon, b.lost, round(b.smoke, 0.6)]),
    S.lit,
    S.heard.length,
    S.dps.gpcs.map((G) => [G.dead, G.halt, G.load > 0]),
    [S.dps.out, S.dps.strings, S.dps.crts, S.dps.sm, S.dps.engaged, S.dps.since > 180],
    c
      .systemsOf("shuttle")!
      .failures.filter((f) => !f.fixed)
      .map((f) => `${f.kind}${f.unit}${f.fixAt !== undefined}`),
    c.shuttleBay,
    c.s.shuttleEngineer,
    seen.nominal,
  ]);
};
const check = (w: World) => orbiterViolations(w.c.orbiter, w.seen);

describe("the Shuttle's systems, every sequence", () => {
  for (const where of ["orbit", "entry"] as const)
    test(`${where}: ${DEPTH} actions deep`, () => {
      const r = explore<World>({
        setup: begin(where),
        actions: [...ACTIONS, ...WAITS[where]],
        key,
        // (what the action burnt or lost is judged against the state just before it)
        before: (w) => structuredClone(w.c.orbiter.state),
        check: (w, _action, before) => orbiterViolations(w.c.orbiter, { ...w.seen, before: (before as OrbiterState) ?? null }),
        settle: (w) => step(w, 1),
        held: HELD,
        depth: DEPTH,
      });
      console.log(`  ${where}: ${r.states} states, ${r.transitions} transitions, ${(r.ms / 1000).toFixed(1)} s`);
      expect(r.thrown).toEqual([]);
      expect(r.counterexamples.slice(0, 5)).toEqual([]);
      expect(r.states).toBeGreaterThan(300);
    });
});

describe("the panels of its navigation, its radios, its payload, every sequence", () => {
  for (const where of ["orbit", "entry"] as const)
    test(`${where}: ${DEPTH} actions deep`, () => {
      const r = explore<World>({
        setup: begin(where),
        actions: PANELS,
        key: panelsKey,
        before: (w) => structuredClone(w.c.orbiter.state),
        check: (w, _action, before) => orbiterViolations(w.c.orbiter, { ...w.seen, before: (before as OrbiterState) ?? null }),
        settle: (w) => step(w, 1),
        held: HELD,
        depth: DEPTH,
      });
      console.log(`  panels, ${where}: ${r.states} states, ${r.transitions} transitions, ${(r.ms / 1000).toFixed(1)} s`);
      expect(r.thrown).toEqual([]);
      expect(r.counterexamples.slice(0, 5)).toEqual([]);
      expect(r.states).toBeGreaterThan(300);
    });
});

test(`its inertial units and its star trackers, every sequence: ${DEPTH} actions deep`, () => {
  const r = explore<World>({
    setup: begin("orbit"),
    actions: STARS,
    key: starsKey,
    before: (w) => structuredClone(w.c.orbiter.state),
    check: (w, _action, before) => orbiterViolations(w.c.orbiter, { ...w.seen, before: (before as OrbiterState) ?? null }),
    settle: (w) => step(w, 1),
    held: HELD,
    depth: DEPTH,
  });
  console.log(`  stars: ${r.states} states, ${r.transitions} transitions, ${(r.ms / 1000).toFixed(1)} s`);
  expect(r.thrown).toEqual([]);
  expect(r.counterexamples.slice(0, 5)).toEqual([]);
  // (467 at its own depth, 90 at 2, the mutation bench's: held to 300 there too, it judged nothing the night of 28 Dec 2026)
  expect(r.states).toBeGreaterThan(DEPTH > 2 ? 300 : 60);
  const all = [...r.reached.keys()];
  expect(all.some((k) => k.endsWith("truetrue"))).toBe(true);
});

describe("its witnesses: each defect injected is seen", () => {
  const seenBy = (id: string, spoil: (w: World) => void, where: "orbit" | "entry" = "orbit") =>
    test(id, () => {
      const w = begin(where)();
      expect(check(w)).toEqual([]);
      spoil(w);
      expect(check(w).map((v) => v.id)).toContain(id);
    });
  seenBy("ORB-1", (w) => void (w.c.orbiter.state.apus[0].fuel = APU.fuel + 1));
  seenBy("ORB-2", (w) => void (w.c.orbiter.power = { ...w.c.orbiter.power, main: [0, 30, 30] }));
  seenBy("ORB-3", (w) => void (w.c.orbiter.state.hyd[0].psi = 3000));
  seenBy("ORB-4", (w) => {
    step(w, 3600);
    w.seen.before!.o2[0] = 1;
  });
  seenBy("ORB-5", (w) => void w.c.orbiter.state.lit.push("mps"));
  seenBy("ORB-6", (w) => void ((w.seen.before = structuredClone(w.c.orbiter.state)).cells[0].dead = true));
  seenBy("ORB-7", (w) => {
    w.c.orbiterSwitch("atcs/water-pump-2-status", 0);
    step(w, 1);
  });
  seenBy("ORB-8", (w) => void (w.c.orbiter.state.sw["not/one"] = 1));
  seenBy("ORB-11", (w) => {
    w.c.orbiter.state.nav.tacan = [true, false, false];
    w.c.orbiterSwitch("navigation/tacan-sys1-switch", 0);
  });
  seenBy("ORB-11", (w) => {
    w.seen.before = structuredClone(w.c.orbiter.state);
    w.c.orbiter.state.nav.err = [40, 0, 0];
  });
  seenBy("ORB-12", (w) => void (w.c.orbiter.state.voice.touch = false));
  seenBy("ORB-12", (w) => {
    w.seen.before = structuredClone(w.c.orbiter.state);
    w.c.orbiter.state.pipes.lo2 = 100;
  });
  seenBy("ORB-12", (w) => void ((w.seen.before = structuredClone(w.c.orbiter.state)).ku.gone = true));
  seenBy("ORB-13", (w) => void (w.c.orbiter.toStars = [[1, 0, 0]]));
  seenBy("ORB-13", (w) => {
    const A = (w.c.orbiter.state.align ??= freshAlign());
    A.off[1] = [0.2, 0, 0];
    w.seen.before = structuredClone(w.c.orbiter.state);
    A.off[1] = [0, 0, 0];
  });
  seenBy("ORB-13", (w) => void ((w.c.orbiter.state.align ??= freshAlign()).table = [1, 1].map((id) => ({ id, age: 0, err: 0 }))));
  seenBy("ORB-10", (w) => void (w.c.orbiter.effects.strings[1] = false));
  seenBy("ORB-10", (w) => void (w.c.orbiter.effects.fly = false));
  seenBy("ORB-10", (w) => void (w.c.orbiter.state.dps.gpcs[0]!.halt = true), "entry");
  seenBy("ORB-10", (w) => {
    w.c.orbiter.state.dps.gpcs[0]!.dead = true;
    step(w, 1);
    w.c.orbiter.state.dps.gpcs[0]!.dead = false;
    w.seen.before!.dps.gpcs[0]!.dead = true;
  });
});
