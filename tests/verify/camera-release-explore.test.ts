import { beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { airportStart, airportState, airportStop } from "../../src/controller/airportview";
import type { TravelGoal } from "../../src/controller/travel";
import type { Airfield } from "../../src/world/runways";
import { fieldsNear } from "../../src/world/runways";
import type { Run } from "../helpers/flight";
import { type ExploreAction, type ExploreSpec, explore } from "./explorer";
import { EDWARDS, loadEdwardsData, teardownWorld, WORLDS } from "./flight-world";

// Backspace's camera part explored on the REAL controller (docs/PLAN-VERIFICATION-REELLE.md, V10 lot 12 — the simulation graph's
// SYS-2 obligations « Backspace with the free camera, spectator or a voyage » and « in the airport director », unproved until
// then). The F-35 on Edwards' runway; the actions the keys, the wheel, TARS and the camera panel take: the spectator out and back,
// the three cinematics (the orbit, the dive, the journey), the relativistic voyage, the cinematic voyage, the free camera's travel,
// the airport's director on Edwards' real airfield, and Backspace — releaseFlight then releaseCamera, what main.ts releaseControls
// runs —, in every order up to DEPTH. Judged right after each Backspace:
//   CAM-RELEASE  no cinematic (the controller's, the view's), no voyage, no cinematic voyage, no travel, no airport director left.
// (A view chosen — a mount, an ISS camera — is no automation: Backspace keeps it, as it keeps the mounts.)

setDefaultTimeout(240_000);
const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 3);

interface W extends Run {
  /** the witness's: Backspace as main.ts ran it before 9 Dec 2026 — the travel not let go */
  old?: boolean;
}

let kedw: Airfield | undefined;
beforeAll(async () => {
  expect(await loadEdwardsData()).toBeGreaterThan(0);
  kedw = fieldsNear(EDWARDS.lat, EDWARDS.lon, 20_000).find((f) => f.icao === "KEDW");
  expect(kedw).toBeDefined();
});

/** a goal 2 km ahead of where the view is, about the Earth's centre */
const ahead = (w: W): ((t: number) => TravelGoal) | null => {
  const r = w.c.viewController().rigWorld();
  if (!r) return null;
  const X = r.X.map((x, i) => x + r.fwd[i]! * 2000) as [number, number, number];
  return () => ({ X, fwd: r.fwd, up: r.up, V: [0, 0, 0], C: [0, 0, 0] });
};

/** Backspace, the camera's part as main.ts runs it (the witness: the old list, the travel left out) */
function backspace(w: W) {
  const { c } = w;
  c.releaseFlight();
  if (!w.old) return c.releaseCamera();
  if (c.cinematic) c.setCinematic(null);
  const vc = c.viewController();
  if (vc !== c && vc.cinematic) vc.setCinematic(null);
  if (vc.cineVoyage) vc.stopCineVoyage();
  if (vc.voyage) vc.endVoyage(false);
  if (airportState()) airportStop();
}

const ACTIONS: ExploreAction<W>[] = [
  { id: "spectator", run: ({ c }) => c.startSpectator() },
  { id: "ship", run: ({ c }) => c.stopSpectator() },
  { id: "cine:orbit", run: ({ c }) => c.viewController().setCinematic("orbit") },
  { id: "cine:dive", run: ({ c }) => c.viewController().setCinematic("dive") },
  { id: "cine:journey", run: ({ c }) => c.viewController().setCinematic("journey") },
  {
    id: "voyage",
    run: (w) => {
      const g = ahead(w);
      return g ? w.c.viewController().startVoyage(g, () => {}, "test") : "no view";
    },
  },
  {
    id: "cinevoyage",
    run: (w) => {
      const g = ahead(w);
      return g ? w.c.viewController().startCineVoyage(g, () => {}, "test", "moon", "sequence") : "no view";
    },
  },
  {
    id: "travel",
    run: (w) => {
      const g = ahead(w);
      return g ? w.c.viewController().startTravel(g, () => {}) : "no view";
    },
  },
  // (the airport's director on Edwards — controller/airportview.ts, its free camera the page's setSpectator)
  { id: "airport", run: ({ c }) => (kedw ? airportStart(c, kedw, "cinema", () => void c.startSpectator()) : "no field") },
  { id: "backspace", run: backspace },
];

/** the camera's automations running now */
function running(w: W): string[] {
  const { c } = w;
  const vc = c.viewController();
  const on: string[] = [];
  if (c.cinematic) on.push(`cinematic ${c.cinematic}`);
  if (vc !== c && vc.cinematic) on.push(`view's cinematic ${vc.cinematic}`);
  if (vc.cineVoyage) on.push("cinematic voyage");
  if (vc.voyage) on.push("voyage");
  if (vc.travel || c.travel) on.push("travel");
  if (airportState()) on.push("airport director");
  return on;
}

const spec = (old = false): ExploreSpec<W> => ({
  setup: () => {
    const w = Object.assign(WORLDS.find((x) => x.id === "runway-B")!.setup(), { old }) as W;
    // (the test's controller is built headless — no listeners on a page —; the game's is not, and only it may send a spectator
    //  out: as the game's, so that the free camera, its cinematics and the airport's director are reached)
    (w.c as unknown as { headless: boolean }).headless = false;
    return w;
  },
  teardown: (w) => {
    if (airportState()) airportStop();
    teardownWorld(w);
  },
  actions: ACTIONS,
  key: (w) => [w.c.spectating ? "spec" : "ship", ...running(w)].join("|"),
  check: (w, action) => {
    if (action !== "backspace") return [];
    const on = running(w);
    return on.length ? [{ id: "CAM-RELEASE", why: `after Backspace: ${on.join(", ")}` }] : [];
  },
  settle: (w) => w.fly(1 / 3),
  depth: DEPTH,
});

describe("V10 lot 12 — Backspace's camera part on the real controller", () => {
  test(`every sequence of the camera's automations and Backspace, depth ${DEPTH}: nothing left running (CAM-RELEASE)`, () => {
    const r = explore(spec());
    console.log(
      `  camera-release: ${r.states} states, ${r.transitions} transitions, ${r.ms.toFixed(0)} ms; reached ${[...r.reached.keys()].join(" · ")}`,
    );
    // (each automation reached at least once — a start refused everywhere would prove nothing)
    const reached = [...r.reached.keys()].join(" ");
    expect({
      "CAM-RELEASE": r.counterexamples.map((x) => `${x.why} ← ${x.path.join(" ")}`),
      thrown: r.thrown.map((x) => `${x.error} ← ${x.path.join(" ")}`),
      // (the dive is the wormhole's — refused over the Earth, setCinematic's own rule)
      started: ["spec", "cinematic orbit", "cinematic journey", "voyage", "cinematic voyage", "travel", "airport director"].filter(
        (x) => !reached.includes(x),
      ),
    }).toEqual({ "CAM-RELEASE": [], thrown: [], started: [] });
  });

  test("witness: Backspace as main.ts ran it before 9 Dec 2026 — the free camera's travel flew on — is caught", () => {
    const r = explore({ ...spec(true), depth: 2 });
    expect(r.counterexamples.some((x) => x.invariant === "CAM-RELEASE" && x.why.includes("travel"))).toBe(true);
  });
});
