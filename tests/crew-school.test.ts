import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { heliApi } from "../src/heli/api";
import { LESSONS } from "../src/game/lessons";
import { SCENARIOS } from "../src/game/scenarios";
import { CHALLENGES } from "../src/game/challenges";
import { AIR_MISSIONS } from "../src/game/airmissions";
import { SPACE_LESSONS } from "../src/game/spacecourse";
import { SPACE_CHALLENGES } from "../src/game/spacechallenges";
import { SPACE_MISSIONS } from "../src/game/spacemissions";
import { exerciseCraft, withSpaceLessons, withSpaceMissions } from "../src/game/exercises";
import { part } from "../src/crew/craft/school";
import { schoolLists } from "../src/net/crewcmd-school";
import { crewSchool, exerciseNow, ownNamed } from "../src/ui/crew-school";
import { setLang } from "../src/crew/lang";
import { ourGroundPose } from "../src/game/place";
import { setGroundRelief } from "../src/system/our-surface";
import { setSceneTime } from "../src/wormhole";
import { flight, resetFlights } from "./helpers/flight";
import { console_, sent, wordsOf } from "./helpers/crew-console";

// The exercises from a crew's console (docs/PLAN-CREW-TOUS-APPAREILS.md L5), on the real controller: each kind under way read whole and drawn
// in both languages; begun and left by the game's own tools, for the craft flown only, confirmed; its lists under a room event's size.

setDefaultTimeout(60_000);
afterEach(() => {
  setGroundRelief("earth", null);
  setSceneTime(0);
  resetFlights();
  setLang("en");
});
/** a craft on Edwards's lake bed */
function atEdwards(vessel: "f35") {
  setGroundRelief("earth", () => 702);
  const run = flight(ourGroundPose("earth", 34.905, -117.884, 0), false, vessel);
  run.c.s.wind = 0;
  run.c.onJetStart = () => {};
  return run;
}

const drawn = (s: ReturnType<typeof sent>) => {
  for (const l of ["fr", "en"] as const)
    for (const [w, hh] of [
      [1100, 700],
      [360, 900],
    ] as const)
      wordsOf(s, l, part, "school", w, hh);
  return wordsOf(s, "fr", part, "school");
};

test("an order's exercise is named by the pilot's game, in its language — not by the console's words", () => {
  const { c, fly } = atEdwards("f35");
  fly(0.2);
  const x = CHALLENGES[0]!;
  const a = { list: "challenge", id: x.id, name: "autre langue", confirm: true };
  expect(ownNamed(c, "school.start", a, "en").name).toBe(x.title.en);
  expect(ownNamed(c, "school.start", a, "fr").name).toBe(x.title.fr);
  expect(ownNamed(c, "school.start", { ...a, id: "unknown" }, "en").name).toBe("autre langue");
  expect(ownNamed(c, "nav.target", { name: "MOON" }, "en").name).toBe("MOON");
});

test("no exercise: its lists drawn, the block none; each kind under way: its name, what is asked, its state", () => {
  const { c, fly } = atEdwards("f35");
  fly(0.2);
  let s = sent(c);
  expect(s.exo).toBeNull();
  expect(drawn(s).join(" ")).toContain("LEÇONS");
  c.challengeStart(CHALLENGES.find((x) => x.kind === "gates")!);
  s = sent(c);
  expect(s.exo).toMatchObject({ kind: "challenge", over: false, step: 1 });
  expect(s.exo!.steps).toBeGreaterThan(3);
  expect(drawn(s).join(" ")).toContain("DÉFI");
  // (its result in both languages, whichever the game speaks: an English one was read on a French console, 28 Dec 2026)
  c.chal!.status = "failed";
  for (const text of ["The Mach Loop — another craft taken", "Le Mach Loop — autre appareil pris"]) {
    c.chal!.result = { score: Number.NaN, medal: null, best: false, text };
    expect(sent(c).exo!.result).toEqual({ fr: "autre appareil pris", en: "another craft taken" });
  }
  c.chal!.result = { score: 118.2, medal: "gold", best: true, text: "The Mach Loop — 118.2 s · GOLD · best" };
  expect(sent(c).exo!.result).toEqual({ fr: "118.2 s · OR · record", en: "118.2 s · GOLD · best" });
  c.combatStart(SCENARIOS[0]!);
  s = sent(c);
  expect(s.exo).toMatchObject({ kind: "fight", id: SCENARIOS[0]!.id, step: 0, steps: SCENARIOS[0]!.targets.length });
  c.missionStart(AIR_MISSIONS[0]!.make());
  s = sent(c);
  // (the mission, not the fight that carries its units)
  expect(s.exo).toMatchObject({ kind: "mission", id: AIR_MISSIONS[0]!.id });
  expect(s.exo!.goals.length).toBeGreaterThan(0);
  expect(drawn(s).join(" ")).toContain("OBJECTIFS");
  c.courseStart(LESSONS[0]!.id as never, "guided");
  fly(0.3);
  s = sent(c);
  expect(s.exo).toMatchObject({ kind: "lesson", id: LESSONS[0]!.id, by: "tars" });
  c.spaceCourseBegin(SPACE_LESSONS[0]!.id, "try");
  expect(exerciseNow(c)).toMatchObject({ kind: "lesson", id: SPACE_LESSONS[0]!.id, by: "you" });
  c.spaceMissionBegin(SPACE_MISSIONS[0]!);
  expect(exerciseNow(c)).toMatchObject({ kind: "mission", step: 1, steps: SPACE_MISSIONS[0]!.objectives.length });
  c.spaceChallengeBegin(SPACE_CHALLENGES[0]!.id);
  s = sent(c);
  expect(s.exo).toMatchObject({ kind: "challenge", limit: SPACE_CHALLENGES[0]!.max });
  expect(s.exo!.rows.length).toBeGreaterThanOrEqual(3);
  drawn(s);
});

test("a helicopter's rescue, its steps; begun and left from the console", async () => {
  const { c, fly } = atEdwards("f35");
  const heli = heliApi(c);
  heli.fly("h145");
  fly(0.5);
  const K = console_(c, { heli });
  await K.yes("heli.task", { id: "hover" });
  const s = sent(c);
  expect(s.exo).toMatchObject({ kind: "lesson", id: "hover", step: 1 });
  expect(s.exo!.goals[0]).toMatchObject({ s: "now" });
  drawn(s);
  expect(await K.no("school.leave", { confirm: false })).toContain("confirm");
  await K.yes("school.leave", { confirm: true });
  expect(sent(c).exo).toBeNull();
  expect(await K.no("school.leave", { confirm: true })).toContain("No exercise");
});

test("an F-35's challenge and a spacecraft's lesson begin by the game's tools, confirmed, for the craft flown only", async () => {
  const { c, fly } = atEdwards("f35");
  fly(0.2);
  const asked: string[] = [];
  const host = {
    f35: { fly: (id: string) => (asked.push(id), c.challengeStart(CHALLENGES.find((x) => x.id === id)!), "started") },
    lessons: withSpaceLessons((id, mode) => (asked.push(id), c.spaceCourseBegin(id, mode)), {
      ...{ list: () => [], demo: String, open: () => {} },
      ...{ tryIt: () => "it did not begin", guided: (id: string) => (asked.push(id), c.courseStart(id as never, "guided"), id) },
    }),
    missions: withSpaceMissions({ mission: String, challenge: String, done: () => 0 }, { list: () => [], fly: String } as never),
  };
  const K = console_(c, host, { patience: 300 });
  const id = CHALLENGES[0]!.id;
  expect(await K.no("school.start", { list: "challenge", id, confirm: false })).toContain("confirm");
  expect(asked).toEqual([]);
  await K.yes("school.start", { list: "challenge", id, confirm: true });
  expect(c.chal?.def.id).toBe(id);
  await K.yes("school.start", { list: "lesson", id: LESSONS[0]!.id, how: "guided", confirm: true });
  expect(c.course?.id).toBe(LESSONS[0]!.id as never);
  // (one that does not begin is no « ✓ »)
  expect(await K.no("school.start", { list: "lesson", id: LESSONS[1]!.id, how: "try", confirm: true })).toContain("did not begin");
  // (another craft's: refused by both doors, the School's and the tools')
  const other = SPACE_LESSONS[0]!;
  expect(await K.no("school.start", { list: "lesson", id: other.id, confirm: true })).toContain("Flown in");
  expect(await K.no("tool.run", { name: "lesson", args: JSON.stringify({ action: "guided", id: other.id }) })).toContain("Flown in");
  expect(asked).not.toContain(other.id);
});

test("each list of each craft: its own craft's exercises, both languages, under a room event's size", async () => {
  const { c, fly } = atEdwards("f35");
  const { fleet } = await import("../src/fleet");
  let n = 0;
  for (const id of ["f35", "ranger", "lander", "endurance", "shuttle", "a320"] as const) {
    const was = fleet.active;
    fleet.active = id;
    try {
      for (const k of schoolLists(id)) {
        const l = crewSchool(c, k);
        const size = JSON.stringify({ type: "event", ev: { kind: "crew-told", to: 7, what: `school:${k}`, data: l } }).length;
        expect([id, k, size < 16_000]).toEqual([id, k, true]);
        for (const x of l) {
          n++;
          expect(x.l.fr.length * x.l.en.length).toBeGreaterThan(0);
          const craft = exerciseCraft(x.id);
          if (id !== "f35") expect(craft).toBe(id);
        }
      }
      // (a list that is not this craft's: empty)
      expect(crewSchool(c, "race")).toEqual([]);
    } finally {
      fleet.active = was;
    }
  }
  // (none forgotten: every table's)
  expect(n).toBeGreaterThanOrEqual(
    LESSONS.length +
      CHALLENGES.length +
      SCENARIOS.length +
      AIR_MISSIONS.length +
      SPACE_LESSONS.length +
      SPACE_CHALLENGES.length +
      SPACE_MISSIONS.length,
  );
  fly(0.1);
});
