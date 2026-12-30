import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { ACTIVITIES, leaveActivities } from "../../src/controller/activity";
import { CameraController } from "../../src/controls";
import { fleet } from "../../src/fleet";
import { CHALLENGES } from "../../src/game/challenges";
import { SCENARIOS } from "../../src/game/scenarios";
import { SPACE_CHALLENGES } from "../../src/game/spacechallenges";
import { SPACE_LESSONS } from "../../src/game/spacecourse";
import { SPACE_MISSIONS } from "../../src/game/spacemissions";
import { type GameContext, GameTools } from "../../src/game/tools";
import { t, tf } from "../../src/i18n";
import { CraftRefused, flyMission } from "../../src/ui/airmission";
import { type ChallengeHost, flyChallenge, flyFight, flyFigure } from "../../src/ui/challengepanel";
import { flightViolations } from "../../src/verify/flight-invariants";
import { flightKey } from "../../src/verify/flight-state";
import { AIR_MISSIONS } from "../../src/game/airmissions";
import { defaultSettings, presets } from "../../src/settings";
import { VESSELS } from "../../src/vessels";
import { type Run, resetFlights } from "../helpers/flight";
import { type ExploreAction, type ExploreSpec, explore } from "./explorer";
import { FLIGHT_ACTIONS, teardownWorld, WORLDS } from "./flight-world";

// The game's activities, explored on the REAL controller (docs/PLAN-VERIFICATION-REELLE.md, lot V10 — the activities graph's
// A-P1…A-P4 were a hand-written BFS, its ACTV-2/ACTV-6 names looked for in main.ts): an air mission, a fight, a lesson, a
// challenge, a carrier qualification, a figure of aerobatics — each begun by the controller's own start function, as the menus,
// the wheel, TARS and the room begin them —, mixed with Backspace, the ejection, a change of craft and the pause's « leave the
// activity ». Judged:
//   ACT-1:ONE-ACTIVITY — at most one activity at a time (the last one begun: Sam's D1), but those composed by design, declared
//   HERE apart from the game's table (controller/activity.ts): a world of combat made for another one (`def.mission`), a figure
//   lesson's own figure, a mission's own qualification;
//   ACT-2:LEAVE-ALL — the pause's « leave the activity » leaves none;
//   ACT-3:ITS-CRAFT — no activity goes on in another craft than the one that began it (28 Dec 2026: a challenge of the F-35 went on
//   timing the helicopter; the mission, the fight and the qualification too; a spacecraft's, 29 Dec 2026), but in a craft of the fleet taken over in the fight;
//   and the flight's FLT-1…7 (FLT-2: a lesson TARS flies is an automation — ⌫ ends it).
// First run (9 Dec 2026, before controller/activity.ts): 26 pairs at once — a mission and a lesson, a challenge and a
// qualification… — and ⌫ in a lesson's demonstration leaving the afterburner, set again by the lesson at its next frame.

setDefaultTimeout(600_000);
const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 2);

/** The activities, read from the controller's fields (as main.ts's activeActivity reads them) — not the game's table. */
const FIELDS: Record<string, (r: Run) => boolean> = {
  mission: ({ c }) => !!c.mission,
  combat: ({ c }) => !!c.combat && !c.combat.def.mission,
  course: ({ c }) => !!c.course,
  challenge: ({ c }) => !!c.chal,
  qual: ({ c }) => !!c.qual,
  aero: ({ c }) => !!c.aero || !!c.aeroPending,
  spaceMission: ({ c }) => !!c.spaceMission,
  spaceChal: ({ c }) => !!c.spaceChal,
  spaceCourse: ({ c }) => !!c.spaceCourse,
};
/** The activities under way, the compositions by design declared apart: a figure lesson's own figure, a mission's own
 *  qualification. */
function activeOf(r: Run): string[] {
  const c = r.c;
  const fig = c.aero?.id ?? c.aeroPending?.id;
  return Object.keys(FIELDS).filter(
    (k) =>
      FIELDS[k]!(r) &&
      !(k === "aero" && !!c.course && (c.course.id as string) === fig) &&
      !(k === "qual" && !!c.mission && !!c.qual?.ofMission),
  );
}

const D = Math.PI / 180;
const pilot = (id: string) => FLIGHT_ACTIONS.find((a) => a.id === id)!;
const STARTS: ExploreAction<Run>[] = [
  {
    id: "mission",
    run: ({ c }) => {
      const g = c.geoNow();
      if (!g) return "not in the air";
      c.missionStart({
        v: 1,
        id: "vfy",
        title: "VFY",
        brief: "",
        start: { lat: g.lat, lon: g.lon, alt: 3000, hdg: g.track / D, speed: 200 },
        units: [],
        objectives: [{ id: "o1", text: "north", kind: "reach", at: { lat: g.lat + 1, lon: g.lon, radius: 500 } }],
      });
      return undefined;
    },
  },
  {
    id: "combat",
    run: ({ c }) => {
      const g = c.geoNow();
      if (g) c.combatStart({ ...SCENARIOS.find((s) => s.id === "drones")!, anchor: { lat: g.lat, lon: g.lon } });
    },
  },
  { id: "course", run: ({ c }) => void c.courseStart("guns", "demo") },
  { id: "challenge", run: ({ c }) => c.challengeStart(CHALLENGES[0]!) },
  { id: "qual", run: ({ c }) => void c.qualStart("day") },
  { id: "aero", run: ({ c }) => void c.aeroStart("loop", "demo") },
  // (the spacecraft's, 29 Dec 2026: begun as the page begins them once their start is set — their craft is the one flown here)
  { id: "spaceMission", run: ({ c }) => void c.spaceMissionBegin("rescue") },
  { id: "spaceChal", run: ({ c }) => void c.spaceChallengeBegin(SPACE_CHALLENGES[0]!.id) },
  { id: "spaceCourse", run: ({ c }) => void c.spaceCourseBegin(SPACE_LESSONS[0]!.id, "try") },
];
const ACTIONS: ExploreAction<Run>[] = [
  ...STARTS,
  // (the pause's « leave the activity »: main.ts's leaveActivity, its controller's part)
  { id: "leave", run: ({ c }) => void leaveActivities(c) },
  pilot("release"),
  pilot("eject"),
  pilot("switch:a320"),
];

interface Before {
  craft: string;
  broken: string[];
  over: boolean;
}

function spec(causes: Map<string, string[]>, depth = DEPTH): ExploreSpec<Run> {
  let path: string[] = [];
  let left: string[] = [];
  return {
    setup: () => {
      path = [];
      return WORLDS[0]!.setup();
    },
    teardown: (r) => {
      leaveActivities(r.c);
      teardownWorld(r);
    },
    actions: ACTIONS.map((a) => ({ id: a.id, run: (r: Run) => (path.push(a.id), a.run(r)) })),
    key: (r) => `${flightKey(r.c)}|${activeOf(r).join("+") || "-"}`,
    before: (r): Before => ({
      craft: fleet.active,
      broken: flightViolations(r.c, { action: "-" }).map((x) => x.id),
      over: activeOf(r).length > 1,
    }),
    check: (r, action, before) => {
      const b = before as Before | undefined;
      const act = action.replace(/:settled$/, "");
      const out = flightViolations(r.c, { action: act, craftBefore: b?.craft }).filter((x) => !b?.broken.includes(x.id));
      const on = activeOf(r);
      if (on.length > 1 && !b?.over) out.push({ id: "ACT-1:ONE-ACTIVITY", why: `${act}: ${on.join(" + ")}` });
      if (act === "switch:a320" && b && fleet.active !== b.craft && !action.endsWith(":settled")) left = [...on];
      if (act === "switch:a320" && action.endsWith(":settled")) {
        // (« under way »: a result shown for some seconds is not)
        const going = on.filter((k) => left.includes(k) && !(k === "challenge" && r.c.chal!.status !== "run"));
        if (going.length) out.push({ id: "ACT-3:ITS-CRAFT", why: `goes on in the ${fleet.active}: ${going.join(", ")}` });
      }
      if (act === "leave" && on.length) out.push({ id: "ACT-2:LEAVE-ALL", why: `left after « leave »: ${on.join(", ")}` });
      for (const x of out) {
        const k = `${x.id} ${act}${x.id.startsWith("ACT-3") ? ` ${x.why}` : ""}`;
        if (!causes.has(k)) causes.set(k, [...path, `(${x.why})`]);
      }
      return out;
    },
    settle: (r) => void r.fly(1 / 3),
    depth,
  };
}

describe("V10 — the activities, explored on the real controller", () => {
  test(`the activities begun in every order, « leave », Backspace, the ejection, a change of craft — depth ${DEPTH}`, () => {
    const causes = new Map<string, string[]>();
    const r = explore(spec(causes));
    console.log(
      `  ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms; ${causes.size} cause(s)` +
        [...causes].map(([k, p]) => `\n    ${k}  ← ${p.join(" › ")}`).join("") +
        r.thrown.map((x) => `\n    ! ${x.path.join(" › ")}: ${x.error}`).join(""),
    );
    expect(r.thrown).toEqual([]);
    expect([...causes.keys()]).toEqual([]);
  });

  test("the starts reach: each one begins its activity, alone, on the F-35 in the air", () => {
    for (const s of STARTS) {
      const r = WORLDS[0]!.setup();
      try {
        s.run(r);
        r.fly(1 / 3);
        expect([s.id, activeOf(r)]).toEqual([s.id, [s.id]]);
      } finally {
        leaveActivities(r.c);
        teardownWorld(r);
      }
    }
  });

  test("the compositions by design stay: a figure lesson's own figure, a mission's own qualification", () => {
    const r = WORLDS[0]!.setup();
    try {
      const c = r.c;
      c.aeroStart("loop", "demo");
      c.courseStart("loop" as never, "demo");
      expect([!!c.aero || !!c.aeroPending, !!c.course]).toEqual([true, true]);
      leaveActivities(c);
      STARTS[0]!.run(r);
      c.qualStart("day", { ofMission: true });
      expect([!!c.mission, !!c.qual]).toEqual([true, true]);
      // (a qualification the player begins over a mission: the mission ended — the last one begun wins)
      leaveActivities(c);
      STARTS[0]!.run(r);
      c.qualStart("day");
      expect([!!c.mission, !!c.qual]).toEqual([false, true]);
    } finally {
      leaveActivities(r.c);
      teardownWorld(r);
    }
  });

  // (rule 3's positive witnesses: a mutant of the real code each, put back after)
  const witness = (mutate: () => () => void, id: string, say = "") => {
    const causes = new Map<string, string[]>();
    const undo = mutate();
    try {
      explore(spec(causes));
    } finally {
      undo();
    }
    console.log(`  ${id}: ${[...causes.keys()].filter((k) => k.startsWith(id)).join(" · ") || "nothing seen"}`);
    expect([...causes.keys()].some((k) => k.startsWith(`${id} `) && k.includes(say))).toBe(true);
  };
  const swap =
    <T extends object, K extends keyof T>(o: T, k: K, v: T[K]) =>
    () => {
      const was = o[k];
      o[k] = v;
      return () => void (o[k] = was);
    };
  const row = (id: string) => ACTIVITIES.find((a) => a.id === id)! as { on: (c: CameraController) => boolean };
  test("witness ACT-1: the table blind to the challenge — begun over, never ended (before V10)", () =>
    witness(
      swap(row("challenge"), "on", () => false),
      "ACT-1:ONE-ACTIVITY",
    ));
  test("witness ACT-3: the change of craft that ends nothing (before 28 Dec 2026)", () => {
    const real = CameraController.prototype.switchVessel;
    witness(
      swap(CameraController.prototype, "switchVessel", function (this: CameraController, id) {
        return real.call(this, id, { takenOver: true });
      }),
      "ACT-3:ITS-CRAFT",
    );
  });
  test("witness ACT-3: a spacecraft's mission the change of craft does not see (before 29 Dec 2026)", () =>
    witness(
      swap(row("spaceMission"), "on", () => false),
      "ACT-3:ITS-CRAFT",
      "spaceMission",
    ));
  test("witness ACT-3, the other way: a mission that asks for that craft goes on in it, and nothing is said of it", () => {
    const r = WORLDS[0]!.setup();
    const said: string[] = [];
    try {
      const { c } = r;
      c.onPilotMessage = (x) => void said.push(x);
      const M = SPACE_MISSIONS.find((m) => m.id === "rescue")!;
      c.spaceMissionBegin({ ...M, also: ["a320" as never] });
      expect(c.switchVessel("a320")).toBeNull();
      expect([fleet.active as string, !!c.spaceMission]).toEqual(["a320", true]);
      expect(said.join()).not.toContain(t(M.title));
    } finally {
      leaveActivities(r.c);
      teardownWorld(r);
    }
  });
  test("the tanker's own fight goes with the F-35, said ended; back in the craft it was called from, too", () => {
    const r = WORLDS[0]!.setup();
    const said: string[] = [];
    try {
      const { c } = r;
      c.onPilotMessage = (x) => void said.push(x);
      const ended = t("what was flown in the craft left has ended");
      c.tankerStart();
      expect(c.combat!.def.id).toBe("tanker");
      expect(c.switchVessel("a320")).toBeNull();
      expect(c.combat ?? null).toBeNull();
      expect(said.at(-1)).toContain(ended);
    } finally {
      leaveActivities(r.c);
      teardownWorld(r);
    }
  });
  test("a spacecraft's mission left for another craft: stopped, said by its name and its craft", () => {
    const r = WORLDS[0]!.setup();
    const said: string[] = [];
    try {
      const { c } = r;
      c.onPilotMessage = (x) => void said.push(x);
      const M = SPACE_MISSIONS.find((m) => m.id === "rescue")!;
      c.spaceMissionBegin(M);
      expect(c.switchVessel("a320")).toBeNull();
      expect(c.spaceMission ?? null).toBeNull();
      const line = said.at(-1)!;
      expect(line).toContain(t(M.title));
      expect(line).toContain(VESSELS[M.start.vessel as keyof typeof VESSELS].name);
    } finally {
      leaveActivities(r.c);
      teardownWorld(r);
    }
  });
  test("a challenge left for the airliner: over, and said; a craft of the fleet taken over keeps the mission; a start keeps its own", () => {
    const r = WORLDS[0]!.setup();
    const said: string[] = [];
    try {
      const { c } = r;
      c.onPilotMessage = (x) => void said.push(x);
      c.challengeStart(CHALLENGES[0]!);
      expect(c.chal!.status).toBe("run");
      expect(c.switchVessel("a320")).toBeNull();
      expect([fleet.active as string, c.chal!.status as string]).toEqual(["a320", "failed"]);
      expect(c.chal!.result!.text).toContain(t("another craft taken"));
      const ended = t("what was flown in the craft left has ended");
      expect(said.at(-1)).toContain(ended);
      // (nothing under way: nothing said of it)
      said.length = 0;
      expect(c.switchVessel("f35")).toBeNull();
      expect(said.at(-1)).not.toContain(ended);
      // (the F-35 left with only its lost challenge's result on screen: nothing ends, the result stays)
      const result = c.chal!.result!.text;
      expect(c.switchVessel("a320")).toBeNull();
      expect(said.at(-1)).not.toContain(ended);
      expect(c.chal?.result?.text).toBe(result);
      // (as a start does: its craft chosen, the activity begun, the switch made at the next frame)
      c.s.vessel = "f35";
      STARTS[0]!.run(r);
      expect(c.switchVessel("f35")).toBeNull();
      expect(!!c.mission).toBe(true);
      // (the wingman's A320 taken over: the mission goes on in it, then ends with it)
      expect(c.switchVessel("a320", { takenOver: true })).toBeNull();
      expect(!!c.mission).toBe(true);
      expect(c.switchVessel("f35")).toBeNull();
      expect(!!c.mission).toBe(false);
    } finally {
      leaveActivities(r.c);
      teardownWorld(r);
    }
  });
  test("a challenge begun from another craft: the F-35 at its start and under way, the switch made before the placing", () => {
    const r = WORLDS[0]!.setup();
    try {
      const { c } = r;
      expect(c.switchVessel("a320")).toBeNull();
      const none = () => {};
      const tools = new GameTools({
        settings: c.s,
        camera: c,
        time: () => c.nowTime(),
        changed: none,
        refresh: none,
        toast: none,
      } as unknown as GameContext);
      // (the page's hook: an aircraft chosen, never flown, lined up on a runway)
      delete fleet.free.f35;
      let lined = 0;
      c.onJetStart = () => void lined++;
      const def = CHALLENGES.find((d) => d.id === "rainbow")!;
      const start = def.start as { lat: number; lon: number };
      flyChallenge({ tools, camera: c, toast: none } as unknown as ChallengeHost, def);
      expect([fleet.active as string, lined]).toEqual(["f35", 1]);
      // (a frame later: no switch left to undo the place)
      r.fly(1 / 30);
      const g = c.geoNow()!;
      expect([c.chal?.status as string, lined]).toEqual(["run", 1]);
      expect(Math.hypot(g.lat - start.lat, g.lon - start.lon)).toBeLessThan(0.01);
    } finally {
      leaveActivities(r.c);
      teardownWorld(r);
    }
  });
  test("what is flown in the F-35, asked for on Gargantua's side: refused in words, the flight as it was", () => {
    const c = new CameraController(
      {} as HTMLCanvasElement,
      { ...defaultSettings(), ...presets["Gargantua: the Ranger by the Endurance"] },
      () => {},
      true,
    );
    fleet.active = c.s.vessel = "ranger";
    const placed: string[] = [];
    const tools = { set: () => placed.push("set"), flyAt: () => placed.push("flyAt"), glideTo: () => placed.push("glideTo") };
    const host = { tools, camera: c, toast: () => {} } as unknown as ChallengeHost;
    try {
      for (const ask of [
        () => flyChallenge(host, CHALLENGES[0]!),
        () => flyFight(host, SCENARIOS[0]!),
        () => flyFigure(host, "loop", "judge"),
        () => void flyMission(host, AIR_MISSIONS[0]!.make()),
      ]) {
        expect(ask).toThrow(CraftRefused);
        expect(ask).toThrow(tf("{0}: not on this side of the wormhole", VESSELS.f35.name));
      }
      expect([fleet.active as string, c.s.vessel as string, placed, activeOf({ c } as Run)]).toEqual(["ranger", "ranger", [], []]);
    } finally {
      resetFlights();
    }
  });
  test("witness ACT-2: the figure's end let go — the pause's « leave » leaves it flying", () =>
    witness(
      swap(CameraController.prototype, "aeroStop", () => {}),
      "ACT-2:LEAVE-ALL",
    ));
  test("witness FLT-2: the lesson's end let go — ⌫ in a demonstration, TARS flying on (before V10)", () =>
    witness(
      swap(CameraController.prototype, "courseOff", () => {}),
      "FLT-2:RELEASE-ALL",
    ));
});
