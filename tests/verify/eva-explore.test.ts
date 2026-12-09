import { beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { airportStart, airportState, airportStop } from "../../src/controller/airportview";
import { ourGroundPose } from "../../src/game/place";
import type { Airfield } from "../../src/world/runways";
import { fieldsNear } from "../../src/world/runways";
import { flight, resetFlights, type Run } from "../helpers/flight";
import { type ExploreAction, type ExploreSpec, explore } from "./explorer";
import { EDWARDS, loadEdwardsData, teardownWorld, WORLDS } from "./flight-world";

// Going out on foot and back aboard (EVA), explored on the REAL controller (docs/PLAN-VERIFICATION-REELLE.md, lot V10 — the EVA
// pillar's EVA-2/EVA-3 were lines looked for in main.ts, its EVA-5 a hand-written BFS of six named states). From a craft set down —
// the Ranger on the Moon, the F-35 standing on Edwards —, every sequence of the ways out and in (the menu's and TARS's disembark,
// the pad's Y and the key's toggle, the boarding, the walk ended for the free camera), the walker moved off and back, the
// telescope raised, the airport view started (the real controller/airportview.ts, on Edwards' real airfield). Judged:
//   EVA-OUT — out on foot by ANY way: the page's part told (camera.onEva("foot"): the EOTS on the gaze, the helmet's, the ISS's
//   view), the figures let go; before (9 Dec 2026) only the menu's action did it — the pad's Y went out with the EOTS on the gaze;
//   EVA-IN — aboard by any way: the page told (onEva("ship")), the telescope down; before, only the menu's action closed it;
//   EVA-EXCLUSIVE — never on foot and in the airport view at once (CAM-9 — airportStart stops the walk, the walk stops the view).

setDefaultTimeout(600_000);
const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 3);

interface Eva extends Run {
  /** the page's hook, as called (onEva) */
  told: string[];
  /** the character's events (TARS's triggers: « disembarked », « boarded ») */
  events: string[];
}

let kedw: Airfield | undefined;
beforeAll(async () => {
  expect(await loadEdwardsData()).toBeGreaterThan(0);
  kedw = fieldsNear(EDWARDS.lat, EDWARDS.lon, 20_000).find((f) => f.icao === "KEDW");
  expect(kedw).toBeDefined();
});

const spy = (r: Run): Eva => {
  const e = r as Eva;
  e.told = [];
  e.events = [];
  e.c.onEva = (to) => void e.told.push(to);
  e.c.character.onEvent = (to) => void e.events.push(to);
  return e;
};
const EVA_WORLDS: { id: string; setup: () => Eva; teardown: (r: Eva) => void }[] = [
  {
    id: "moon-ranger",
    setup: () => spy(flight(ourGroundPose("moon", 0, 0, 0), false)),
    teardown: (r) => {
      r.c.character.stop();
      resetFlights();
    },
  },
  {
    id: "edwards-f35",
    setup: () => spy(WORLDS.find((w) => w.id === "runway-B")!.setup()),
    teardown: (r) => {
      r.c.character.stop();
      if (airportState()) airportStop();
      teardownWorld(r);
    },
  },
];

const ACTIONS: ExploreAction<Eva>[] = [
  // (the menu's « Go out », TARS's, __bh: main.ts's case « disembark » — its part beside the controller's: the spectator off)
  { id: "disembark", run: ({ c }) => c.character.disembark() },
  // (the pad's Y, the key: out or in by the same function)
  { id: "toggle", run: ({ c }) => c.character.toggle() },
  { id: "board", run: ({ c }) => c.character.board() },
  // (the walk ended for the free camera — leaveWalk « free »)
  { id: "stop", run: ({ c }) => void c.character.stop({ keepView: true }) },
  // (walked off 100 m, and back)
  { id: "away", run: ({ c }) => void (c.character.active && (c.character.q[0] += 100)) },
  { id: "back", run: ({ c }) => void (c.character.active && (c.character.q[0] -= 100)) },
  { id: "telescope", run: ({ c }) => void c.viewController().setTelescope(true) },
  // (the airport view of Edwards — controller/airportview.ts, its free camera the page's setSpectator)
  { id: "airport", run: ({ c }) => (kedw ? airportStart(c, kedw, "cinema", () => void c.startSpectator()) : "no field") },
  { id: "aero", run: ({ c }) => void c.aeroStart("loop", "demo") },
];

interface Before {
  active: boolean;
  told: number;
  events: number;
  /** at the hatch (3 m), the craft set down and still: a boarding must take the walker aboard */
  near: boolean;
}

function spec(world: (typeof EVA_WORLDS)[number], causes: Map<string, string[]>): ExploreSpec<Eva> {
  let path: string[] = [];
  return {
    setup: () => {
      path = [];
      return world.setup();
    },
    teardown: (r) => world.teardown(r),
    actions: ACTIONS.map((a) => ({ id: a.id, run: (r: Eva) => (path.push(a.id), a.run(r)) })),
    key: ({ c }) =>
      [
        c.character.active ? `foot${c.character.accessDistance() > 3 ? ":far" : ""}` : "ship",
        airportState() ? "airport" : "-",
        c.viewController().s.telescope ? "tele" : "-",
        // (the craft's own, kept while its pilot walks — what the boarding must close: the view's is the walker's then)
        c.s.telescope ? "ship-tele" : "-",
        c.aero ? "aero" : "-",
        c.spectating ? "spec" : "-",
      ].join("|"),
    before: (r): Before => ({
      active: r.c.character.active,
      told: r.told.length,
      events: r.events.length,
      near: r.c.character.active && r.c.character.accessDistance() <= 3,
    }),
    check: (r, action, before) => {
      const b = before as Before | undefined;
      const act = action.replace(/:settled$/, "");
      const out: { id: string; why: string }[] = [];
      const c = r.c;
      const told = b ? r.told.slice(b.told) : [];
      const events = b ? r.events.slice(b.events) : [];
      const boarding = act === "board" || act === "toggle";
      if (c.character.active && airportState()) out.push({ id: "EVA-EXCLUSIVE", why: `${act}: on foot in the airport view` });
      if (b && !b.active && c.character.active) {
        if (!told.includes("foot")) out.push({ id: "EVA-OUT", why: `${act}: out on foot, the page not told` });
        if (!events.includes("disembarked")) out.push({ id: "EVA-OUT", why: `${act}: out on foot, TARS not told` });
        if (c.aero) out.push({ id: "EVA-OUT", why: `${act}: out on foot, a figure flying on` });
      }
      if (b?.active && !c.character.active && boarding) {
        if (!told.includes("ship")) out.push({ id: "EVA-IN", why: `${act}: aboard, the page not told` });
        if (!events.includes("boarded")) out.push({ id: "EVA-IN", why: `${act}: aboard, TARS not told` });
        if (c.viewController().s.telescope || c.s.telescope) out.push({ id: "EVA-IN", why: `${act}: aboard, the telescope still up` });
        if (!b.near) out.push({ id: "EVA-IN", why: `${act}: aboard from away from the hatch` });
      }
      // (at the hatch, the craft down and still, the boarding takes the walker aboard — and only a walker: told nothing else)
      if (b?.near && boarding && c.character.active) out.push({ id: "EVA-IN", why: `${act}: at the hatch, still on foot` });
      if (b && !b.active && (told.includes("ship") || events.includes("boarded")))
        out.push({ id: "EVA-IN", why: `${act}: « aboard » told with nobody walking` });
      for (const x of out) {
        const k = `[${world.id}] ${x.id} ${act}`;
        if (!causes.has(k)) causes.set(k, [...path, `(${x.why})`]);
      }
      return out;
    },
    // (a third of a second of the app's frames — the controller's update: the craft, then the walker's own step; the test helper's
    //  `fly` steps the craft alone, the walker left behind: none of its boardings could succeed)
    settle: ({ c }) => {
      for (let i = 0; i < 10; i++) c.update(1 / 30);
    },
    depth: DEPTH,
  };
}

describe("V10 — going out on foot and back aboard, explored on the real controller", () => {
  for (const w of EVA_WORLDS)
    test(`${w.id}: every sequence of the ways out and in, the walk, the telescope, the airport view — depth ${DEPTH}`, () => {
      const causes = new Map<string, string[]>();
      const r = explore(spec(w, causes));
      console.log(
        `  ${w.id}: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms; ${causes.size} cause(s)` +
          [...causes].map(([k, p]) => `\n    ${k}  ← ${p.join(" › ")}`).join("") +
          r.thrown.map((x) => `\n    ! ${x.path.join(" › ")}: ${x.error}`).join(""),
      );
      for (const s of [...r.reached.keys()].sort()) console.log(`    reached ${s}`);
      expect(r.thrown).toEqual([]);
      expect([...causes.keys()]).toEqual([]);
      // (the walk and the ship both reached — else the exploration proves nothing of the EVA)
      expect([...r.reached.keys()].some((k) => k.startsWith("foot"))).toBe(true);
      expect([...r.reached.keys()].some((k) => k.startsWith("ship"))).toBe(true);
    });

  test("negative witnesses: the boarding with the telescope left up, the going out without the page told — each caught", () => {
    const w = EVA_WORLDS[0]!;
    // (the telescope's closing taken out of the boarding — what the pad's and the key's boarding did before 9 Dec)
    const causes = new Map<string, string[]>();
    explore({
      ...spec(w, causes),
      setup: () => {
        const e = w.setup();
        const v = e.c.viewController();
        const real = v.setTelescope.bind(v);
        v.setTelescope = (on: boolean) => (on ? real(on) : undefined);
        return e;
      },
      depth: 3,
    });
    console.log(`  caught: ${[...causes.keys()].join(" · ")}`);
    expect([...causes.keys()].some((k) => k.includes("EVA-IN"))).toBe(true);
    // (the page's hook never called — the pad's Y before 9 Dec)
    const c2 = new Map<string, string[]>();
    explore({
      ...spec(w, c2),
      setup: () => {
        const e = w.setup();
        e.c.onEva = null;
        return e;
      },
      depth: 1,
    });
    console.log(`  caught: ${[...c2.keys()].join(" · ")}`);
    expect([...c2.keys()].some((k) => k.includes("EVA-OUT"))).toBe(true);
  });
});
