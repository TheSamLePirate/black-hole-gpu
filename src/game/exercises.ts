// The spacecraft's exercises beside the aircraft's (docs/PLAN-CREW-TOUS-APPAREILS.md L5): their school, their missions — the campaign's
// chapters, each opened by the one before —, their challenges, listed and begun by the same two tools as the F-35's lessons and missions
// (ai/game-tools.ts `lesson`, `mission`): TARS and a crew's console have what the menus have. The page gives how each is set up; the
// refusals are said here, the menus' own. Every exercise of the game's tables is in, a new one by itself (tests/exercises.test.ts).
import type { VesselId } from "../vessels";
import { t, tf } from "../i18n";
import { SPACE_CHALLENGES, type SpaceChallengeId } from "./spacechallenges";
import { SPACE_LESSONS, type SpaceLessonId } from "./spacecourse";
import { chapterOpen, SPACE_MISSIONS, type SpaceMissionId } from "./spacemissions";

export type LessonMode = "guided" | "demo" | "try";
interface Lessons {
  list(): { id: string; title: string; craft?: string }[];
  demo(id: string): string;
  tryIt(id: string): string;
  guided(id: string): string;
}
interface Missions {
  list(): { id: string; title: string; mine: boolean; craft?: string }[];
  fly(x: string | object): string;
}

/** The craft a spacecraft's exercise is flown in (null: not one of theirs). */
export function exerciseCraft(id: string): VesselId | null {
  const x = SPACE_LESSONS.find((q) => q.id === id) ?? SPACE_MISSIONS.find((q) => q.id === id) ?? SPACE_CHALLENGES.find((q) => q.id === id);
  return (x?.start.vessel as VesselId | undefined) ?? null;
}

/** The school's lessons, the space school's after them. */
export function withSpaceLessons<T extends Lessons>(place: (id: SpaceLessonId, mode: LessonMode) => string, air: T): T {
  const either = (mode: LessonMode, other: (id: string) => string) => (id: string) => {
    const L = SPACE_LESSONS.find((x) => x.id === id);
    return L ? place(L.id, mode) : other(id);
  };
  return {
    ...air,
    list: () => [...air.list(), ...SPACE_LESSONS.map((L) => ({ id: L.id, title: t(L.title), craft: L.start.vessel }))],
    demo: either("demo", air.demo),
    tryIt: either("try", air.tryIt),
    guided: either("guided", air.guided),
  };
}

/** The missions, the spacecraft's after them, then their challenges; `done`: the campaign's chapters flown. */
export function withSpaceMissions<T extends Missions>(
  go: { mission(id: SpaceMissionId): string; challenge(id: SpaceChallengeId): string; done(): number },
  air: T,
): T {
  return {
    ...air,
    list: () => [
      ...air.list(),
      ...SPACE_MISSIONS.map((M) => ({ id: M.id, title: t(M.title), mine: false, craft: M.start.vessel })),
      ...SPACE_CHALLENGES.map((C) => ({ id: C.id, title: tf("Challenge: {0}", t(C.title)), mine: false, craft: C.start.vessel })),
    ],
    fly: (x: string | object) => {
      const M = SPACE_MISSIONS.find((q) => q.id === x);
      if (M) {
        // (the menu's rule: a locked chapter does not begin)
        if (!chapterOpen(M, go.done())) throw new Error(t("Locked: the chapter before it must be flown whole first"));
        return go.mission(M.id as SpaceMissionId);
      }
      const C = SPACE_CHALLENGES.find((q) => q.id === x);
      return C ? go.challenge(C.id) : air.fly(x);
    },
  };
}
