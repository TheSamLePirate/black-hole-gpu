import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { fleet } from "../src/fleet";
import { ourOrbitPose } from "../src/game/place";
import { M_METRES } from "../src/units";
import { type VesselId, VESSELS } from "../src/vessels";
import { flight, resetFlights } from "./helpers/flight";

// A spacecraft taken, the controls released (controller/fleet.ts switchVessel, controller/release.ts releaseFlight), order by order: nothing of the
// craft left flies the one taken, what it was is kept for it; Backspace lets go of each automation, says it, and says nothing of the others. Every
// automation engaged for real, on every craft, is tests/verify/vessel-explore.test.ts's; here each line of the two is asked alone, in milliseconds.

// biome-ignore lint/suspicious/noExplicitAny: a controller's fields written as they are, some stood in for
type Any = Record<string, any>;
beforeEach(() => resetFlights());
afterEach(() => resetFlights());

/** Our Ranger on its orbit, the Lander coasting 100 m off; what the controller was asked, by name. */
function world(left: Any = {}) {
  const P = ourOrbitPose({ body: "earth", altKm: 400, inc: 51.6 }, 0);
  const run = flight(P as never, false, "ranger");
  const { c } = run;
  const F = fleet as unknown as Any;
  F.free = {};
  F.links = [];
  F.config = {};
  const own = c.activePoseNow()!;
  const X = own.X.map((x, k) => x + (own.ax[0]![k]! * 100) / M_METRES);
  F.free.lander = { ...{ X, V: own.V, ax: own.ax, t: own.t, ref: "earth" }, ...left };
  run.msgs.length = 0;
  const asked: [string, ...unknown[]][] = [];
  const any = c as unknown as Any;
  const watch = (on: Any, k: string) => {
    const real = on[k];
    on[k] = (...x: unknown[]) => {
      asked.push([k, ...x]);
      return typeof real === "function" ? real.apply(on, x) : undefined;
    };
  };
  const of = (k: string) => asked.filter(([n]) => n === k).map(([, ...x]) => x);
  return { ...run, c, any, F, asked, of, watch };
}

describe("a craft taken", () => {
  test("the one flown: nothing; the other: flown, said, no longer coasting — the one left coasts where it was", () => {
    const { c, F, msgs, s } = world();
    expect([c.switchVessel("ranger"), msgs]).toEqual([null, []]);
    const was = c.activePoseNow()!;
    expect(c.switchVessel("lander")).toBeNull();
    expect([fleet.active, s.vessel, s.flightMode]).toEqual(["lander", "lander", "rocket"]);
    expect(Object.keys(F.free)).toEqual(["ranger"]);
    expect(F.free.ranger.X).toEqual(was.X);
    expect(msgs).toEqual([`Flying the ${VESSELS.lander.name}`]);
  });

  test("nothing of the craft left flies the one taken: its modes, its lever, its turn, its ground, its plan", () => {
    const { any, c, of, watch } = world();
    for (const k of ["clearAircraftModes", "armRelease", "settleMount", "carryCommit", "padBack", "setOurLanded", "groundChanged"])
      watch(any, k);
    watch(any.airFlight, "reset");
    watch(any.pilot, "newFlight");
    Object.assign(any, {
      ...{ rcsMode: "translate", guardTook: { a: 1 }, entryRun: { phase: "entry" }, recovering: { a: 1 }, spaceRecover: { a: 1 } },
      ...{
        ourLanded: { body: "earth", q: [1, 2, 3] },
        rolling: { body: "earth" },
        landed: true,
        local: { L: {} },
        spin: { a: 1 },
        sfCmd: {},
      },
      ...{ issGoal: {}, ourMission: {}, dockInfo: {}, plan: { nodes: [1], path: null, at: 0, note: "" } },
    });
    any.activePoseNow = (
      (P) => () =>
        P
    )(any.activePoseNow());
    Object.assign(any.pilot, { throttle: 0.8, omega: [1, 2, 3], auto: "hover", hold: "prograde" });
    any.outside.dist = 12_345;
    // (what is held now is the craft taken's: read at once, no frame flown)
    any.ourLanded = null;
    any.rolling = { body: "earth" };
    expect(c.switchVessel("lander")).toBeNull();
    expect(any).toMatchObject({
      ...{ rcsMode: "rotate", guardTook: null, entryRun: null, recovering: null, spaceRecover: null, spin: null, sfCmd: null },
      ...{ ourLanded: null, rolling: null, landed: false, local: null, issGoal: null, ourMission: null, dockInfo: null },
    });
    expect(any.plan.nodes).toEqual([]);
    expect([any.pilot.throttle, any.pilot.auto, any.pilot.hold]).toEqual([0, "none", "none"]);
    expect(any.pilot.omega.map(Math.abs)).toEqual([0, 0, 0]);
    expect(any.outside.dist).toBe(VESSELS.lander.viewDist);
    for (const k of ["clearAircraftModes", "armRelease", "newFlight", "settleMount", "carryCommit"])
      expect([k, of(k).length]).toEqual([k, 1]);
    expect(of("reset").map(([id]) => id)).toEqual(["lander", "lander"]);
    expect([of("padBack"), of("setOurLanded"), of("groundChanged")]).toEqual([[], [], []]);
  });

  test("where it stood when it was left: on the ground, not in its air; at rest", () => {
    const { any, c, of, watch, F } = world();
    c.ourLanded = { body: "earth", q: [0, 0, 1] } as never;
    any.local = { L: {} };
    for (const k of ["setOurLanded", "groundChanged"]) watch(any, k);
    // (the ground of a pose on the Earth: where its body carries it)
    F.free.lander.ground = { body: "earth", q: [0.5, 0.5, 0.7], ax: F.free.lander.ax };
    expect(c.switchVessel("lander")).toBeNull();
    expect(of("setOurLanded").map(([g]) => (g as Any).body)).toEqual(["earth"]);
    expect(of("groundChanged")).toHaveLength(1);
    expect(any.local).toBeNull();
  });

  test("each its own gear, flaps and brakes: those of the one left kept for it, given back once", () => {
    const { c, F, any } = world();
    Object.assign(c.airFlight.cfg, { flaps: 0.3, brake: 0.2 });
    c.gearDown = true;
    c.switchVessel("lander");
    expect([c.airFlight.cfg.flaps, any.gearInit]).toEqual([0, false]);
    expect(F.config.ranger.flaps).toBe(0.3);
    c.switchVessel("ranger");
    expect([c.airFlight.cfg.flaps, c.airFlight.cfg.brake, c.gearDown, any.gearInit]).toEqual([0.3, 0.2, true, true]);
    expect(Object.keys(F.config)).toEqual(["lander"]);
  });

  test("the pad it stands on kept for the Shuttle, found again by her alone", () => {
    const { any, c, of, watch, F } = world();
    const save = { id: "lc39a" };
    any.padSave = () => null;
    any.pads.parked = save;
    for (const k of ["leave"]) watch(any.pads, k);
    any.padBack = () => void any.backs++;
    any.backs = 0;
    c.switchVessel("lander");
    expect([of("leave"), any.backs]).toEqual([[[save]], 0]);
    F.free.shuttle = { ...F.free.ranger };
    any.padSave = () => ({ id: "lc39b" });
    c.switchVessel("shuttle");
    expect([of("leave")[1], any.backs]).toEqual([[{ id: "lc39b" }], 1]);
  });

  test("turning, it keeps turning; docked, its company named and its centre's velocity taken; the target flown, its world instead", () => {
    const { c, any, s } = world({ w: [0, 0, 2] });
    s.target = "lander";
    const at: unknown[] = [];
    any.selectTarget = (x: unknown) => void at.push(x);
    const before = c.activePoseNow()!;
    c.switchVessel("lander");
    expect(Math.hypot(...any.pilot.omega)).toBeGreaterThan(0);
    expect(at).toEqual(["earth"]);

    const w = world();
    w.F.links = [
      {
        a: "lander",
        b: "endurance",
        pa: 0,
        pb: 0,
        c: [0, 0, 10],
        ax: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
      },
    ];
    w.any.pilot.omega = [0, 0, 0];
    const placed: Any[] = [];
    w.any.placeOnPose = (P: Any) => void placed.push(P);
    const pose = { X: before.X, V: [0, 0, 0], Vc: [1e-5, 0, 0], ax: before.ax };
    const real = fleet.pose;
    fleet.pose = () => pose as never;
    try {
      w.c.switchVessel("lander");
    } finally {
      fleet.pose = real;
    }
    expect(placed.map((P) => P.V)).toEqual([[1e-5, 0, 0]]);
    expect(w.msgs.at(-1)).toContain(`docked: ${VESSELS.endurance.name} with it`);
    // (alone, its own velocity, whatever its centre's)
    const alone = world();
    alone.any.placeOnPose = (P: Any) => void placed.push(P);
    fleet.pose = () => pose as never;
    try {
      alone.c.switchVessel("lander");
    } finally {
      fleet.pose = real;
    }
    expect(placed.at(-1)!.V).toEqual([0, 0, 0]);
  });

  test("a drone or a helicopter left is put away by its own hand, no other; none coasts", () => {
    for (const [old, hand] of [
      ["drone", "droneLeave"],
      ["h145", "heliLeave"],
      ["ranger", null],
    ] as [VesselId, string | null][]) {
      const { any, c, F } = world();
      const hands: string[] = [];
      for (const k of ["droneLeave", "heliLeave"]) any[k] = () => void hands.push(k);
      fleet.active = old;
      expect(c.switchVessel("lander")).toBeNull();
      expect([old, hands, Object.keys(F.free)]).toEqual([old, hand ? [hand] : [], hand ? [] : ["ranger"]]);
    }
  });

  test("another player's kind looked at: no runway, no word, the page's own hooks given back, still followed", () => {
    const { any, c, msgs } = world();
    let starts = 0;
    const start = () => void starts++;
    any.onJetStart = start;
    const say = c.onPilotMessage;
    any.followsOther = true;
    expect(c.switchVessel("f35")).toBeNull();
    expect([fleet.active, starts, msgs]).toEqual(["f35", 0, []]);
    expect([any.onJetStart === start, c.onPilotMessage === say, any.followsOther]).toEqual([true, true, true]);
  });

  test("a mission's own craft taken over: its fight goes on in it", () => {
    const a = world();
    a.c.switchVessel("lander", { takenOver: true });
    expect(a.any.activityCraft).toBe("lander");
    const b = world();
    b.c.switchVessel("lander");
    expect(b.any.activityCraft).not.toBe("lander");
  });

  test("refused, said why, nothing changed: climbing, not found, no Earth or no ground under a drone or a helicopter", () => {
    const { any, c, F } = world();
    const no = (id: VesselId, why: string) => {
      expect([id, c.switchVessel(id)]).toEqual([id, expect.stringContaining(why)]);
      expect(fleet.active).toBe("ranger");
    };
    any.ascent = {};
    no("lander", "The Shuttle is climbing");
    any.ascent = null;
    F.free = {};
    no("lander", "not found");
    no("drone", "The drone waits for the ground");
    no("h145", "The helicopter waits for the ground");
    const nav = any.ourNav.bind(any);
    any.ourNav = (x: unknown) => ({ ...nav(x), ref: "moon" });
    no("drone", "The drone flies on the Earth only");
    no("h145", "The helicopter flies on the Earth only");
    any.ourNav = () => null;
    any.holeSwitch = (id: string) => `beside the hole: ${id}`;
    no("lander", "beside the hole: lander");
  });
});

describe("the controls released", () => {
  /** a Ranger with nothing engaged, `set` engaged by hand: what is let go, the controller after, what it was asked */
  const released = (set: (any: Any) => void) => {
    const w = world();
    const asks: [string, ...unknown[]][] = [];
    for (const k of ["padCount", "shuttleFwd", "heliMode", "droneRaceDemo"]) w.any[k] = (...x: unknown[]) => void asks.push([k, ...x]);
    w.any.pilot.auto = w.any.pilot.hold = "none";
    set(w.any);
    return { said: w.c.releaseFlight(), any: w.any, asks };
  };
  const drone = (over: Any = {}, switches: Any = {}) => ({
    radio: { switches: { crashflip: false, altHold: false, ...switches } },
    flight: {},
    ...over,
  });

  test("nothing engaged: nothing said, nothing asked; the computer's hand off, no station nor home sought", () => {
    const { said, asks, any } = released((c) => {
      c.computerStick.vessel = "ranger";
      c.toStation = true;
      c.onceHome = {};
      c.recovering = {};
    });
    expect([said, asks]).toEqual([[], []]);
    expect([any.computerStick.vessel, any.toStation, any.onceHome, any.recovering]).toEqual([null, false, null, null]);
  });

  type Case = [string, (c: Any) => void, [string, ...unknown[]][], (c: Any) => unknown];
  test.each([
    ["the hold", (c) => (c.pilot.hold = "prograde"), [], (c) => c.pilot.hold !== "none"],
    ["autopilot", (c) => (c.pilot.auto = "hover"), [], (c) => c.pilot.auto !== "none"],
    ["the wait for the launch window", (c) => (c.pads.count = { held: "window" }), [["padCount", "recycle"]], () => false],
    ["the countdown", (c) => (c.pads.count = { held: null, running: true }), [["padCount", "hold"]], () => false],
    ["the whole flight by itself", (c) => (c.shuttleAuto = {}), [], (c) => c.shuttleAuto],
    ["the forward RCS dump", (c) => (c.shuttleProp.fwd.dump = true), [["shuttleFwd", "off"]], () => false],
    ["the robot arm", (c) => (c.arm.hands = true), [], (c) => c.arm.hands],
    ["the star trackers' order", (c) => (c.orbiter.aligning = true), [], (c) => c.orbiter.aligning],
    ["recovery", (c) => (c.spaceRecover = {}), [], (c) => c.spaceRecover],
    ["turtle", (c) => (c.droneRun = drone({}, { crashflip: true })), [], (c) => c.droneRun.radio.switches.crashflip],
    ["altitude hold", (c) => (c.droneRun = drone({}, { altHold: true })), [], (c) => c.droneRun.radio.switches.altHold],
    ["autopilot", (c) => ((c.flownHeli = () => ({ afcs: { mode: "att" } })), (c.heliApOff = () => true)), [], () => false],
    [
      "hands-on hover",
      (c) => ((c.flownHeli = () => ({ afcs: { mode: "gtc" } })), (c.heliApOff = () => false)),
      [["heliMode", "att"]],
      () => false,
    ],
    ["the demonstration", (c) => (c.droneRace = { demo: true }), [["droneRaceDemo", false]], () => false],
  ] as Case[])("%s: let go, said, and nothing else", (label, set, asked, on) => {
    const { said, asks, any } = released(set);
    expect([said, asks, !!on(any)]).toEqual([[label], asked, false]);
  });

  test("a photo drone's holds, each of them; none held, nothing said; a height its own radio holds is the pilot's switch", () => {
    for (const hold of [{ hold: {} }, { holdH: 12 }, { holdPsi: 1 }]) {
      let let_ = 0;
      const nav = { hold: null, holdH: null, holdPsi: null, release: () => void let_++, ...hold };
      expect([released((c) => (c.droneRun = drone({ flight: { nav } }))).said, let_]).toEqual([["position hold"], 1]);
    }
    const nav = { hold: null, holdH: null, holdPsi: null, release: () => {} };
    expect(released((c) => (c.droneRun = drone({ flight: { nav } }))).said).toEqual([]);
    const own = released((c) => (c.droneRun = drone({ radioOwns: ["altHold"] }, { altHold: true })));
    expect([own.said, own.any.droneRun.radio.switches.altHold]).toEqual([[], true]);
  });
});
