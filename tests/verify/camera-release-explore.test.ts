import { beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { airportStart, airportState, airportStop } from "../../src/controller/airportview";
import type { TravelGoal } from "../../src/controller/travel";
import type { Airfield } from "../../src/world/runways";
import { fieldsNear } from "../../src/world/runways";
import { CameraController } from "../../src/controls";
import { setHomePose } from "../../src/camera";
import { M_METRES } from "../../src/units";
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
// And the spectator itself (9 Dec 2026, the mutation bench's camera-release domain: 16 of 38 mutants seen — its way out and back
// never judged), right after each:
//   SPEC-IN   out: a free camera (not the ship's view, no rotation held), on the scene's clock, following the ship, started at the pilot's eye (no cut:
//             as far from the craft as its eye is), gliding back to 38 m behind and 9 m above (spectator.ts BACK_M, UP_M), at
//             rest; asked again while out, the same spectator;
//   SPEC-OUT  back: no spectator, no glide, the ship's view carried from where the spectator was (a blend, not a cut).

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
  // (the spectator flown by its keys: its drift — what its motion leaves in specVel, kept after it is back aboard (stopSpectator
  //  does not clear it): the state « out, flown, back » in one step)
  { id: "spec:drift", run: ({ c }) => void (c.specVel = [5, 0, 0]) },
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

const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const norm = (a: readonly number[]) => Math.hypot(a[0]!, a[1]!, a[2]!);
/** SPEC-IN and SPEC-OUT, right after the spectator's way out and back */
function spectatorChecks(w: W, action: string, b?: { sp: unknown }): { id: string; why: string }[] {
  const { c } = w;
  const v: { id: string; why: string }[] = [];
  if (action === "spectator" && c.spectator) {
    const sp = c.spectator;
    if (b?.sp && sp !== b.sp) v.push({ id: "SPEC-IN", why: "asked again while out: another spectator" });
    if (!b?.sp) {
      if (sp.s.ship || sp.s.rotation !== "free") v.push({ id: "SPEC-IN", why: `not a free camera (ship ${sp.s.ship}, ${sp.s.rotation})` });
      if (!c.spectatorFollow) v.push({ id: "SPEC-IN", why: "not following the ship" });
      const a = c.rigWorld();
      const s = sp.rigWorld();
      const eye = norm(c.shipPose().eye);
      // (5 cm, and 1e-4 of the eye's distance: the airport director's view is 8 km off the craft — 9 cm of rounding there)
      if (a && s && Math.abs(dist(a.X, s.X) * M_METRES - eye) > 0.05 + 1e-4 * eye)
        v.push({ id: "SPEC-IN", why: `started ${(dist(a.X, s.X) * M_METRES).toFixed(2)} m from the craft, its eye ${eye.toFixed(2)} m` });
      const g = c.specGlide;
      if (!g || Math.abs(norm(g.to) - Math.hypot(38, 9)) > 0.01 || dist(g.from, c.specOff) > 1e-9)
        v.push({ id: "SPEC-IN", why: `the glide back ${g ? `to ${norm(g.to).toFixed(2)} m` : "missing"}` });
      if (norm(c.specVel) !== 0) v.push({ id: "SPEC-IN", why: "not at rest" });
      // (the scene's clock: the spectator's from the ship's — its worlds where the ship's are —, and the warp's settings the ship's)
      if (!(Math.abs(sp.time - c.nowTime()) < 1e-9)) v.push({ id: "SPEC-IN", why: `its clock ${sp.time}, the scene's ${c.nowTime()}` });
      if (sp.timeHost !== c.s) v.push({ id: "SPEC-IN", why: "its clock's settings not the ship's" });
    }
  }
  if (action === "ship" && b?.sp) {
    if (c.spectator || c.specGlide) v.push({ id: "SPEC-OUT", why: `still out (${c.spectator ? "spectator" : "glide"})` });
    if (!c.viewCarry) v.push({ id: "SPEC-OUT", why: "the ship's view cut in, not carried from the spectator's place" });
  }
  return v;
}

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
  key: (w) => [w.c.spectating ? "spec" : "ship", norm(w.c.specVel) ? "drift" : "", ...running(w)].join("|"),
  before: (w) => ({ sp: w.c.spectator }),
  check: (w, action, b) => {
    const out = spectatorChecks(w, action, b as { sp: unknown } | undefined);
    if (action !== "backspace") return out;
    const on = running(w);
    return on.length ? [...out, { id: "CAM-RELEASE", why: `after Backspace: ${on.join(", ")}` }] : out;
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
      "CAM-RELEASE": r.counterexamples.map((x) => `${x.invariant} ${x.why} ← ${x.path.join(" ")}`),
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

  test("witnesses of SPEC-IN and SPEC-OUT: the spectator out at the craft's centre, back with a cut — seen", () => {
    const P = CameraController.prototype;
    const [start, stop] = [P.startSpectator, P.stopSpectator];
    // (out: the eye's offset forgotten — the free camera at the craft's centre, a jump of the eye's length)
    P.startSpectator = function (this: CameraController) {
      const ok = start.call(this);
      if (ok && this.spectator) {
        const w = this.rigWorld()!;
        const v = this.spectator.s as never;
        setHomePose(v, w.X, w.fwd, w.up, [0, 0, 0]);
        this.spectator.sync();
      }
      return ok;
    };
    // (back: the ship's view cut in — no carry)
    P.stopSpectator = function (this: CameraController) {
      this.spectator = null;
      this.specGlide = null;
    };
    try {
      const actions = ACTIONS.filter((a) => a.id === "spectator" || a.id === "ship");
      const r = explore({ ...spec(), actions, depth: 2 });
      const ids = new Set(r.counterexamples.map((x) => x.invariant));
      expect([...ids].sort()).toEqual(["SPEC-IN", "SPEC-OUT"]);
    } finally {
      [P.startSpectator, P.stopSpectator] = [start, stop];
    }
  });
});
