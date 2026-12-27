import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import type { CameraController } from "../src/controls";
import { ourGroundPose, ourOrbitPose } from "../src/game/place";
import { holds, SPACE_LESSONS, type SpaceFix, type SpaceLessonId } from "../src/game/spacecourse";
import { doneText, EDITOR_DONE, SPACE_MISSIONS, type SpaceMissionId } from "../src/game/spacemissions";
import { rangerStatus } from "../src/game/status";
import { fixOf } from "../src/controller/spacecourse";
import { flight, resetFlights } from "./helpers/flight";
import { glideFrom } from "./helpers/glide";
import { shuttleByHubble } from "./helpers/hubble";

// The Space Shuttle at school and on its missions (docs/PLAN-NAVETTE-HELICOPTERES.md, N14), on the real controller: TARS's demonstrations flown
// to their ends — every step met, none timed out —, the missions flown by the orders their objectives name. (The docking's own: the whole
// way flown by tests/shuttle-docking.test.ts; the page's acts — a burn planned — by the e2e.)
setDefaultTimeout(120_000);
afterEach(resetFlights);

interface Report {
  kind: string;
  score: number;
  lines: { label: string; value: string }[];
}
/** what the lesson or the mission says and marks; its frame, with the flight's figures ten times a second */
function watch(c: CameraController) {
  const said: string[] = [];
  const reports: Report[] = [];
  c.onLessonSay = (w) => said.push(w);
  c.onFlightReport = (r) => r && reports.push(r as Report);
  let k = 0;
  return {
    said,
    reports,
    frame() {
      if (k++ % 3) return;
      const st = rangerStatus(c.s, c, c.flightInfo(), c.time);
      c.spaceCourseFrame(0.1, st);
      c.spaceMissionFrame(0.1, st);
    },
  };
}
const whole = (r: Report | undefined, kind: string) => {
  expect(r?.kind).toBe(kind);
  expect(r!.lines.filter((l) => /^(✗|time up)/.test(l.value))).toEqual([]);
  expect(r!.score).toBe(20);
};
const demo = (id: SpaceLessonId, c: CameraController) => expect(c.spaceCourseBegin(id, "demo")).toMatch(/^Lesson: /);

const onPad = () => {
  const F = flight(ourGroundPose("earth", 28.615, -80.69, 0), false, "shuttle");
  F.c.padPlace("lc39a");
  const fly = (s: number, until: () => boolean) => {
    for (let i = 0; i < s * 30; i++) {
      F.fly(1 / 30);
      F.c.padStep(1 / 30);
      F.c.ascentLoose(1 / 30);
      if (until()) return true;
    }
    return false;
  };
  return { ...F, fly };
};

test("the lift-off demonstrated: the count, the boosters, three g, the tank gone — then the orbital engines' burn", () => {
  const F = onPad();
  const W = watch(F.c);
  demo("shuttle-launch", F.c);
  // (to the orbital engines' node; its burn at the top of the arc: an hour of the scene's time, tests/shuttle-launch-flight.test.ts's)
  expect(
    F.fly(700, () => {
      W.frame();
      return F.c.spaceCourse?.step === 4 && F.c.pilot.auto === "node";
    }),
  ).toBe(true);
  expect(F.c.spaceCourse!.results.map((r) => r.ok)).toEqual([true]);
  expect(W.said).toHaveLength(5);
});

test("the last lift-off, STS-135: its objectives in their order, to the cut-off", () => {
  const F = onPad();
  const W = watch(F.c);
  F.c.spaceMissionBegin("sts-135");
  F.c.padDo("start", { from: 31 });
  const at: number[] = [];
  F.fly(700, () => {
    const was = F.c.spaceMission?.i ?? -1;
    W.frame();
    if ((F.c.spaceMission?.i ?? -1) > was) at.push(F.c.spaceMission!.t);
    return F.c.spaceMission?.i === 3;
  });
  expect(at).toHaveLength(3);
  // (31 s of count, two minutes of boosters, eight and a half to the cut-off)
  expect(at[0]!).toBeWithin(30, 40);
  expect(at[1]! - at[0]!).toBeWithin(115, 130);
  expect(at[2]! - at[0]!).toBeWithin(480, 530);
});

test("Hubble demonstrated: under it, grappled, berthed — every step met", () => {
  const f = shuttleByHubble();
  const W = watch(f.c);
  demo("shuttle-hubble", f.c);
  f.until(() => (W.frame(), f.c.spaceCourse === null), 900);
  whole(
    W.reports.find((r) => r.kind === "lesson"),
    "lesson",
  );
});

test("STS-125 flown by the arm's orders: taken, berthed, given back, the arm home", () => {
  const f = shuttleByHubble();
  const { c } = f;
  const W = watch(c);
  c.spaceMissionBegin("sts-125");
  for (const [o, i] of [
    ["approach", 1],
    ["grapple", 2],
    ["berth", 3],
    ["raise", 4],
    ["release", 5],
    ["stow", 6],
  ] as const) {
    c.armOrder(o);
    f.until(() => (W.frame(), (c.spaceMission?.i ?? 6) >= i && !c.arm.state.task), 900);
    expect([o, c.spaceMission?.i ?? 6]).toEqual([o, i]);
  }
  whole(
    W.reports.find((r) => r.kind === "mission"),
    "mission",
  );
});

test("the landing demonstrated: on the runway, stopped", () => {
  const F = glideFrom({ alongKm: -80, acrossKm: 5, hKm: 25, speed: 745, vs: -110, psiDeg: 0 }, "shuttle", "Edwards");
  F.c.pilot.auto = "none";
  const W = watch(F.c);
  demo("shuttle-landing", F.c);
  F.fly(900, () => (W.frame(), F.c.spaceCourse === null));
  whole(
    W.reports.find((r) => r.kind === "lesson"),
    "lesson",
  );
});

test("a hold met by its engines' push, not its nose: prograde from behind, in two minutes", () => {
  const F = flight(ourOrbitPose({ body: "earth", altKm: 340, inc: 51.6 }, 0), false, "shuttle");
  const ok = () => fixOf(F.c, rangerStatus(F.c.s, F.c, F.c.flightInfo(), F.c.time)).holdOk;
  F.fly(1);
  F.c.pilot.setHold("retrograde");
  expect(F.fly(300, ok)).toBeLessThan(150);
  F.c.pilot.setHold("prograde");
  expect(ok()).toBe(false);
  expect(F.fly(300, ok)).toBeLessThan(150);
  expect(Math.abs((Math.atan2(F.c.pilot.pushes[1], F.c.pilot.pushes[2]) * 180) / Math.PI)).toBeWithin(12, 18);
});

test("the conditions of its own: read off the ship, each said; another craft has none of them", () => {
  const f = shuttleByHubble();
  f.step(1 / 30);
  expect(fixOf(f.c, null)).toMatchObject({ bay: 1, climb: "", armStowed: false, hubble: "free", stopped: false });
  f.c.armFit("none");
  f.c.shuttleBay = false;
  f.until(() => f.c.arm.bay === 0, 80);
  expect(fixOf(f.c, null)).toMatchObject({ bay: 0, armStowed: true, hubble: "" });
  const F = (o: Partial<SpaceFix>) => ({ stepT: 1, ...o }) as SpaceFix;
  expect(holds({ climb: "engines" }, F({ climb: "boosters" }))).toBe(false);
  for (const c of ["engines", "coast"] as const) expect(holds({ climb: "engines" }, F({ climb: c }))).toBe(true);
  expect(holds({ climb: "boosters" }, F({ climb: "" }))).toBe(false);
  expect(holds({ hubble: "reach" }, F({ hubble: "arm" }))).toBe(true);
  expect(holds({ hubble: "arm" }, F({ hubble: "berth" }))).toBe(false);
  // (a door on its way is neither)
  for (const d of ["open", "shut"] as const) expect(holds({ bay: d }, F({ bay: 0.5 }))).toBe(false);
  // (a Ranger has none: nothing of the Shuttle's ever holds there)
  for (const d of [{ bay: "shut" }, { climb: "boosters" }, { hubble: "free" }, { armStowed: true }] as const)
    expect(holds(d, F({}))).toBe(false);
  for (const K of EDITOR_DONE.slice(-5)) for (const v of K.pick ?? [true]) expect(doneText({ [K.key]: v } as never)).not.toBe(K.key);
});

test("its lessons and its missions begin aboard it, where they say", () => {
  const own = SPACE_LESSONS.filter((L) => L.id.startsWith("shuttle-"));
  expect(own).toHaveLength(5);
  const missions = (["sts-135", "sts-iss", "sts-125", "sts-home"] as SpaceMissionId[]).map(
    (id) => SPACE_MISSIONS.find((m) => m.id === id)!,
  );
  for (const s of [...own, ...missions]) expect([s.id, s.start.vessel]).toEqual([s.id, "shuttle"]);
});
