// The exercises a crew begins and ends (docs/PLAN-CREW-TOUS-APPAREILS.md L5; net/crewcmd-school.ts the catalogue): by the game's own tools —
// TARS's `lesson`, `mission`, `f35` —, for the craft flown only, asked for by a button held; « ✓ » once it is under way. In the simulator
// only.
import type { Args } from "../ai/tool-schema";
import type { CameraController } from "../controls";
import { leaveActivities } from "../controller/activity";
import { fleet } from "../fleet";
import { CHALLENGES } from "../game/challenges";
import { exerciseCraft } from "../game/exercises";
import { SCENARIOS } from "../game/scenarios";
import type { SCHOOL_ACTS, SchoolList } from "../net/crewcmd-school";
import { VESSELS } from "../vessels";
import { bothWords } from "./crew-alerts";
import { readResult } from "./crew-answer";
import type { ExecCtx } from "./crew-exec";
import { crewSchool, exercising } from "./crew-school";

const runs = (c: CameraController): unknown[] => [
  ...[c.mission, c.combat, c.course, c.chal, c.qual, c.aero, c.aeroPending],
  ...[c.spaceMission, c.spaceChal, c.spaceCourse],
];
const no = (x: ExecCtx, fr: string, en: string) => ({ ok: false, note: x.lang === "fr" ? fr : en });

/** An exercise of another craft than the one flown: said why not (null: it is this one's). A crew never changes the pilot's craft. */
export function otherCraft(id: string, lang: "fr" | "en"): string | null {
  const craft = exerciseCraft(id);
  if (!craft || craft === fleet.active) return null;
  const name = bothWords(VESSELS[craft].name)[lang];
  return lang === "fr" ? `Se vole avec : ${name} — le pilote le prend d'abord` : `Flown in: ${name} — the pilot takes it first`;
}

export const SCHOOL_RUN: Record<keyof typeof SCHOOL_ACTS, (a: Args, x: ExecCtx) => Promise<unknown>> = {
  "school.start": async (a, x) => {
    if (a.confirm !== true) return no(x, "À confirmer : le vol en cours est laissé", "To confirm: the flight under way is left");
    const c = x.camera;
    const id = String(a.id);
    const item = crewSchool(c, a.list as SchoolList).find((q) => q.id === id);
    if (!item)
      return {
        ok: false,
        note: otherCraft(id, x.lang) ?? (x.lang === "fr" ? "Pas un exercice de cet appareil" : "Not an exercise of this craft"),
      };
    if (item.lock) return { ok: false, note: item.lock[x.lang] };
    const was = runs(c);
    const r = await (a.list === "lesson"
      ? x.tool("lesson", { action: a.how ?? "guided", id })
      : CHALLENGES.some((q) => q.id === id) || SCENARIOS.some((q) => q.id === id)
        ? x.tool("f35", { action: "fly", id })
        : x.tool("mission", { action: "fly", id }));
    // (its scene set up first: a spacecraft's takes a few seconds)
    const until = performance.now() + (x.patience ?? 15_000);
    const begun = () => runs(c).some((q, i) => q && q !== was[i]);
    while (!begun() && performance.now() < until) await new Promise((f) => setTimeout(f, 50));
    return begun() ? item.l[x.lang] : { ok: false, note: readResult(r).line || (x.lang === "fr" ? "Pas commencé" : "Not begun") };
  },
  "school.leave": async (a, x) => {
    const c = x.camera;
    if (!exercising(c)) return no(x, "Aucun exercice en cours", "No exercise under way");
    if (a.confirm !== true) return no(x, "À confirmer : l'exercice en cours est perdu", "To confirm: the exercise under way is lost");
    if (c.flownHeli() && c.heliTask) await x.tool("helicopter", { action: "task_stop" });
    if (fleet.active === "drone") {
      await x.tool("drone", { action: "lesson_stop" });
      await x.tool("drone", { action: "race_stop" });
    }
    // (the pause menu's « leave »: the game's one table — controller/activity.ts)
    leaveActivities(c);
    return exercising(c) ? no(x, "L'exercice continue", "The exercise goes on") : "✓";
  },
};
