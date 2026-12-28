import { expect, test } from "bun:test";
import { gameTools } from "../src/ai/game-tools";
import { AIR_MISSIONS } from "../src/game/airmissions";
import { exerciseCraft, withSpaceLessons, withSpaceMissions } from "../src/game/exercises";
import { LESSONS } from "../src/game/lessons";
import { SPACE_CHALLENGES } from "../src/game/spacechallenges";
import { SPACE_LESSONS } from "../src/game/spacecourse";
import { SPACE_MISSIONS } from "../src/game/spacemissions";
import { VIEWS } from "../src/game/views";
import { VESSELS } from "../src/vessels";

// The spacecraft's exercises by the tools `lesson` and `mission` (src/game/exercises.ts): every one of the game's tables listed and begun —
// a new one by itself —, the menus' refusals kept, the aircraft's as before.

function school(done = 99) {
  const begun: string[] = [];
  const go =
    (kind: string) =>
    (id: string, how = "") => (begun.push([kind, id, how].filter(Boolean).join(":")), "started");
  const air = go("air");
  const tools = gameTools({
    lessons: withSpaceLessons(go("space"), {
      list: () => LESSONS.map((L) => ({ id: L.id, title: L.title })),
      demo: (id: string) => air(id, "demo"),
      tryIt: (id: string) => air(id, "try"),
      guided: (id: string) => air(id, "guided"),
      open: () => {},
    } as never),
    missions: withSpaceMissions({ mission: go("mission"), challenge: go("challenge"), done: () => done }, {
      list: () => AIR_MISSIONS.map((d) => ({ id: d.id, title: d.make().title, mine: false })),
      fly: (x: string | object) => air(String(x)),
    } as never),
    log: () => [],
  } as never);
  const run = async (name: string, args: Record<string, unknown>) => {
    const r = (await tools.find((x) => x.name === name)!.run(args as never, new AbortController().signal)) as never;
    return (r as { result?: unknown }).result ?? r;
  };
  return { begun, run };
}

test("every space lesson, mission and challenge is listed with its craft, and begins by the tool", async () => {
  const S = school();
  const lessons = (await S.run("lesson", { action: "list" })) as { id: string; title: string; craft?: string }[];
  const missions = (await S.run("mission", { action: "list" })) as { id: string; title: string; craft?: string }[];
  expect(lessons.length).toBe(LESSONS.length + SPACE_LESSONS.length);
  expect(missions.length).toBe(AIR_MISSIONS.length + SPACE_MISSIONS.length + SPACE_CHALLENGES.length);
  // (no name for two: one asked is one begun)
  for (const l of [lessons, [...missions, ...VIEWS]]) expect(new Set(l.map((x) => x.id)).size).toBe(l.length);
  for (const x of [...lessons, ...missions].filter((q) => q.craft)) expect(Object.keys(VESSELS)).toContain(x.craft!);
  for (const L of SPACE_LESSONS)
    for (const [action, mode] of [
      ["guided", "guided"],
      ["demo", "demo"],
      ["try", "try"],
    ] as const) {
      await S.run("lesson", { action, id: L.id });
      expect(S.begun.at(-1)).toBe(`space:${L.id}:${mode}`);
      expect(exerciseCraft(L.id)).toBe(L.start.vessel as never);
    }
  for (const M of SPACE_MISSIONS) {
    await S.run("mission", { action: "fly", id: M.id });
    expect(S.begun.at(-1)).toBe(`mission:${M.id}`);
  }
  for (const C of SPACE_CHALLENGES) {
    await S.run("mission", { action: "fly", id: C.id });
    expect(S.begun.at(-1)).toBe(`challenge:${C.id}`);
  }
  // (the aircraft's as before; none of theirs a spacecraft's)
  for (const L of LESSONS) {
    await S.run("lesson", { action: "guided", id: L.id });
    expect(S.begun.at(-1)).toBe(`air:${L.id}:guided`);
    expect(exerciseCraft(L.id)).toBeNull();
  }
  await S.run("mission", { action: "fly", id: AIR_MISSIONS[0]!.id });
  expect(S.begun.at(-1)).toBe(`air:${AIR_MISSIONS[0]!.id}`);
});

test("a chapter still locked does not begin, by the menu's own rule", async () => {
  const S = school(0);
  const second = SPACE_MISSIONS.find((M) => M.chapter === 2)!;
  const said = await S.run("mission", { action: "fly", id: second.id }).then(
    (r) => JSON.stringify(r),
    (e: Error) => e.message,
  );
  expect(said).toContain("Locked");
  expect(S.begun).toEqual([]);
  // (the witness: its first chapter is open to all)
  await S.run("mission", { action: "fly", id: SPACE_MISSIONS.find((M) => M.chapter === 1)!.id });
  expect(S.begun).toHaveLength(1);
});
