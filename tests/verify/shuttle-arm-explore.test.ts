import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { ARM_ORDERS, freeOnShip } from "../../src/controller/arm";
import type { CameraController } from "../../src/controls";
import { fleet, fleetStart } from "../../src/fleet";
import { armReach } from "../../src/shuttle/arm";
import { endOf, readyArm } from "../../src/shuttle/armdrive";
import { ALOFT, BERTHED, gripOf, onPin } from "../../src/shuttle/payload";
import { type ArmBefore, armBefore, armViolations } from "../../src/verify/arm-invariants";
import { HELD, resetFlights } from "../helpers/flight";
import { shuttleByHubble } from "../helpers/hubble";
import { explore, type ExploreAction } from "./explorer";

// The Shuttle's robot arm on the REAL controller (docs/PLAN-NAVETTE-HELICOPTERES.md N11): every sequence of what its card, its panel (A8), the
// wheel, __bh and TARS ask of it — its sequences, the ship brought to Hubble, the snare, the brakes, the power, the arm in hand and its
// keys, the payload bay's doors, everything let go, another craft —, Hubble beside, held, berthed, or none and the arm in its cradles;
// judged by src/verify/arm-invariants.ts ARM-1…8 at every frame flown. Then its witnesses.

setDefaultTimeout(1_020_000);
const DEPTH = Number(process.env.ARM_DEPTH ?? 3);
afterAll(() => {
  fleetStart(0, "ranger");
  resetFlights();
});

interface World {
  c: CameraController;
  /** what a frame on the way broke: kept for the next check */
  seen: { id: string; why: string }[];
  fly(s: number, until?: () => boolean, dt?: number): void;
}
const by = (start: "beside" | "held" | "berthed" | "stowed" | "empty") => (): World => {
  const f = shuttleByHubble();
  const { c } = f;
  const w: World = {
    c,
    seen: [],
    fly(sec, until, dt = 0.2) {
      for (let i = 0; i < sec / dt - 1e-6; i++) {
        const before: ArmBefore = armBefore(c);
        f.step(dt);
        // (« home » told as far as its entry: the deorbit is another explorer's, and a day of flight)
        if (c.shuttleAuto?.stage === "entry") c.releaseFlight();
        for (const v of armViolations(c, before)) if (!w.seen.some((x) => x.id === v.id)) w.seen.push(v);
        if (until?.()) return;
      }
    },
  };
  if (start === "stowed") c.armFit("none");
  if (start === "empty") {
    c.armFit("none");
    c.arm.state = readyArm("none");
  }
  if (start === "berthed") c.armFit("berth");
  if (start === "held") {
    // (as its sequence leaves it: tests/shuttle-arm-flight.test.ts flies it whole)
    c.armFit("none");
    const S = (c.arm.state = readyArm("free"));
    Object.assign(S, { q: armReach(onPin(ALOFT), S.q)!, load: "arm", snare: 1, snareWant: 1, brakes: false });
    S.grip = gripOf(endOf(S), ALOFT);
  }
  w.fly(0.2);
  return w;
};

const keys = (id: string, codes: string[]): ExploreAction<World> => ({
  id,
  run: (w) => {
    for (const k of codes) w.c.codes.add(k);
    w.fly(6);
    for (const k of codes) w.c.codes.delete(k);
  },
});
const ACTIONS: ExploreAction<World>[] = [
  ...ARM_ORDERS.map((o): ExploreAction<World> => ({ id: o, run: ({ c }) => void c.armOrder(o) })),
  // (its panel's: a latch's switch, a joint driven alone, the pedestals')
  { id: "a8:latch", run: ({ c }) => void c.armSwitch("retention-release-1", c.arm.state.latchWant) },
  {
    id: "a8:elbow",
    run: ({ c }) => {
      c.armSwitch("joint-sel-mode", 2);
      c.armSwitch("direct-drive-switch", c.arm.direct ? 0 : 1);
    },
  },
  // (SPEC 94: a point a metre and a half higher typed; « point » flies there)
  {
    id: "spec94",
    run: ({ c }) => {
      const I = c.armInfo();
      if (I) c.armItem(20, Math.round(I.por[2]! - 60));
    },
  },
  { id: "a8:rollin", run: ({ c }) => void c.armSwitch("mpm-deploy-switch", 0) },
  keys("keys:down", ["KeyK", "KeyN"]),
  keys("keys:up", ["KeyI", "KeyQ"]),
  { id: "bay", run: ({ c }) => void c.shuttleBaySet(!c.shuttleBay) },
  {
    id: "backspace",
    run: (w) => {
      w.c.releaseFlight();
      if (w.c.shuttleAuto) w.seen.push({ id: "ARM-8", why: "⌫, still flying itself" });
    },
  },
  // (N35: the whole of it by itself, begun by one hand or another, let go)
  { id: "auto:hubble", run: ({ c }) => void c.shuttleAutoSet("hubble") },
  { id: "auto:letgo", run: ({ c }) => void c.shuttleAutoSet("letgo") },
  { id: "auto:home", run: ({ c }) => void c.shuttleAutoSet("home") },
  { id: "auto:stop", run: ({ c }) => void c.shuttleAutoSet(null) },
  { id: "switch", run: ({ c }) => void c.switchVessel(fleet.active === "shuttle" ? "ranger" : "shuttle") },
  { id: "wait:6", run: (w) => w.fly(6) },
  { id: "wait:120", run: (w) => w.fly(120, undefined, 0.4) },
];
/** (an order, then the page's next frame) */
const framed = ACTIONS.map((a) => ({
  ...a,
  run: (w: World) => {
    a.run(w);
    w.fly(0.2);
  },
}));
const key = ({ c }: World) => {
  const A = c.arm;
  const S = A.state;
  const at = (x: number) => (x === 0 ? "0" : x === 1 ? "1" : "~");
  return [
    fleet.active,
    `${S.load}${at(S.latch)}${S.latchWant}`,
    `snare${at(S.snare)}${S.snareWant}`,
    S.task ? `${S.task.id}:${S.task.leg}` : "-",
    `out${at(S.out)}${S.outWant}${at(S.cradle)}${S.cradleWant}`,
    S.power ? "" : "off",
    S.brakes ? "braked" : "",
    S.mode,
    A.hands ? "hands" : "",
    A.direct,
    A.approach ? (A.kept ? "kept" : "approach") : "",
    `bay${c.shuttleBay ? 1 : 0}${at(A.bay ?? 1)}`,
    S.stop ?? "",
    S.opr ? "typed" : "",
    c.shuttleAuto ? `${c.shuttleAuto.plan}:${c.shuttleAuto.stage}` : "",
    A.leaving ? "leaving" : "",
  ].join("|");
};

describe("N11 — the Shuttle's robot arm, on the real controller", () => {
  for (const [name, start, reached] of [
    ["Hubble beside", "beside", ["|approach|", "|hands|", "|ranger|"].slice(0, 2)],
    ["Hubble on the arm", "held", ["|release:", "|raise:", "|berth:", "free"]],
    ["Hubble on its berth", "berthed", ["berth11", "grapple:"]],
    ["the arm in its cradles", "stowed", ["deploy:", "bay00"]],
    ["the arm over an empty bay", "empty", ["stow:"]],
  ] as const)
    test(`every sequence of orders keeps ARM-1…8: ${name}`, () => {
      const r = explore<World>({
        setup: by(start),
        teardown: resetFlights,
        actions: framed,
        key,
        check: (w) => [...w.seen, ...armViolations(w.c)],
        settle: (w) => w.fly(0.2),
        held: HELD,
        depth: DEPTH,
      });
      console.log(`  ${name}: ${r.states} states, ${r.transitions} transitions, ${(r.ms / 1000).toFixed(1)} s`);
      for (const x of r.counterexamples.slice(0, 8)) console.log(`    ${x.invariant} (${x.when}) after ${x.path.join(" → ")}: ${x.why}`);
      for (const x of r.thrown.slice(0, 4)) console.log(`    thrown after ${x.path.join(" → ")}: ${x.error}`);
      expect(r.counterexamples).toEqual([]);
      expect(r.thrown).toEqual([]);
      const all = [...r.reached.keys()].join("\n");
      for (const k of reached) expect(all).toContain(k);
    });

  test("the witnesses: each invariant sees the defect injected for it", () => {
    const w = by("held")();
    const { c } = w;
    const S = c.arm.state;
    const seen = (b?: ArmBefore) => new Set(armViolations(c, b).map((v) => v.id));
    /** a defect put in, seen, taken out */
    const see = (id: string, put: () => () => void, b?: ArmBefore) => {
      const back = put();
      expect(seen(b)).toContain(id);
      back();
      expect([...seen()]).toEqual([]);
    };
    const set = <T extends object, K extends keyof T>(o: T, k: K, v: T[K]) => {
      return () => {
        const was = o[k];
        o[k] = v;
        return () => void (o[k] = was);
      };
    };
    expect([...seen()]).toEqual([]);
    see("ARM-8", set(c, "shuttleAuto", { plan: "home", stage: "entry", say: "", n: 1, idle: 0, tries: 4 }));
    see("ARM-1", set(S, "q", [0, 150, 0, 0, 0, 0]));
    see("ARM-1", set(S, "cradle", 1.2));
    // (Hubble swung through the cabin)
    see("ARM-2", set(S, "q", [10, 40, -60, 0, 0, 0]));
    see("ARM-3", set(S, "grip", null));
    see("ARM-3", set(fleet, "cargo", null));
    see("ARM-3", set(S, "snare", 0));
    see("ARM-4", set(c, "shuttleBay", false));
    see("ARM-5", set(S, "brakes", true), { q: S.q.map((x) => x + 0.1), bound: true, latching: false });
    see("ARM-5", set(c.arm, "approach", true));
    see("ARM-5", set(c.arm, "pushing", [true, false, false]));
    c.s.shipMount = "armElbow";
    w.fly(0.2);
    const E = c.armCams!.armElbow;
    see("ARM-6", set(E, "eye", [Number.NaN, 0, 0]));
    c.armOrder("berth");
    see("ARM-5", set(c.arm, "hands", true));
    see("ARM-7", set(fleet, "active", "ranger"));
    c.armRelease();
    // (let go: an arm that turned through it)
    const g = by("beside")();
    g.c.armFit("free");
    g.fly(0.2);
    const G = g.c.arm.state;
    const p = freeOnShip(g.c)!;
    G.q = armReach({ ...onPin(p, -1.6) }, armReach(onPin(p, 1.8), G.q)!) ?? G.q;
    expect(armViolations(g.c, { q: G.q.map((x) => x + 0.1), bound: false, latching: false }).map((v) => v.id)).toContain("ARM-2");
    const b = by("berthed")();
    expect(armViolations(b.c)).toEqual([]);
    b.c.arm.state.latch = 0.5;
    expect(armViolations(b.c).map((v) => v.id)).toContain("ARM-3");
    expect(BERTHED.at[1]).toBeGreaterThan(10);
    resetFlights();
  });
});
