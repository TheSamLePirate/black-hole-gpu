// The game's activities — one at a time, the last one begun wins (docs/PLAN-VERIFICATION-REELLE.md, lot V10; Sam's D1, 8 Dec
// 2026). An air mission, a fight, a lesson, a challenge, a carrier qualification, a figure of aerobatics, and the spacecraft's
// mission, challenge and lesson: each begun by its controller's start function (the menus, the wheel, TARS, the room), each
// start ending every other one first — here, one table, as controller/guidance.ts for the automations flying the jet.
// Before, every menu ended by hand the ones it thought of (main.ts: a lesson the mission and the fight, a challenge only the
// last challenge…): the activities' explorer (tests/verify/activities-explore.test.ts, 9 Dec 2026) found 26 pairs running at
// once on the real controller — a mission and a lesson, a challenge and a qualification, a fight and a figure judged.
// Composed by design, and only these: an activity's own world of combat (a mission's, a lesson's, the tanker's — its
// `def.mission`, not a fight), a figure lesson's own figure (the same id), the qualification a mission's objective began.
import type { CameraController } from "../controls";
import { t, tf } from "../i18n";
import { VESSELS, type VesselId } from "../vessels";

export type ActivityId = "mission" | "combat" | "course" | "challenge" | "qual" | "aero" | "spaceMission" | "spaceChal" | "spaceCourse";

export interface ActivityOwner {
  id: ActivityId;
  /** under way now (read from the controller) */
  on(c: CameraController): boolean;
  /** ended, quietly (or in its own words: the mission's « abandoned ») */
  off(c: CameraController): void;
}

export const ACTIVITIES: readonly ActivityOwner[] = [
  { id: "mission", on: (c) => !!c.mission, off: (c) => c.missionAbort() },
  // (a world of combat made for another activity — `def.mission`: a mission's, a lesson's, the tanker's — is not a fight)
  { id: "combat", on: (c) => !!c.combat && !c.combat.def.mission, off: (c) => c.combatEnd() },
  { id: "course", on: (c) => !!c.course, off: (c) => c.courseOff() },
  { id: "challenge", on: (c) => !!c.chal, off: (c) => c.challengeAbort() },
  { id: "qual", on: (c) => !!c.qual, off: (c) => c.qualStop() },
  { id: "aero", on: (c) => !!c.aero || !!c.aeroPending, off: (c) => ((c.aeroPending = null), c.aeroStop()) },
  { id: "spaceMission", on: (c) => !!c.spaceMission, off: (c) => c.spaceMissionStop() },
  { id: "spaceChal", on: (c) => !!c.spaceChal, off: (c) => (c.spaceChal = null) },
  { id: "spaceCourse", on: (c) => !!c.spaceCourse, off: (c) => (c.spaceCourse = null) },
];
const OWNER = Object.fromEntries(ACTIVITIES.map((a) => [a.id, a])) as Record<ActivityId, ActivityOwner>;

/** What makes an activity a part of another: its figure (a figure lesson's own), begun by the mission (its objective's). */
export interface ActivityPart {
  fig?: string;
  ofMission?: boolean;
}

/** `id`, with `o`, part of one under way by design: a figure lesson's own figure, a mission's own qualification. */
function partOf(c: CameraController, id: ActivityId, o: ActivityPart): boolean {
  if (id === "aero") return !!c.course && o.fig !== undefined && (c.course.id as string) === o.fig;
  if (id === "qual") return !!o.ofMission && !!c.mission;
  return false;
}

/** Part of another one under way, by design, read from the activity's own state: a figure lesson's figure, kept when the
 *  lesson begins after it (the page begins the figure first). (A mission's qualification needs no such reading: any other
 *  start ends the mission first — it comes before in the table —, the qualification then a part of nothing. The mutation
 *  bench found that reading changed no behaviour, 9 Dec 2026: taken out.) */
function activityComposed(c: CameraController, id: ActivityId): boolean {
  return id === "aero" && partOf(c, id, { fig: c.aero?.id ?? c.aeroPending?.id });
}

/** `id` begun: every other activity ended — the last one begun wins —, but those composed into one under way (a lesson's
 *  own figure: the lesson's start calls it once its own state is set). A part begun (`o`: the lesson's figure, the mission's
 *  qualification) ends nothing: its whole's business. Called by each start once its refusals are past. */
export function takeActivity(c: CameraController, id: ActivityId, o: ActivityPart = {}): void {
  if (partOf(c, id, o)) return;
  // (the craft it is flown in: the one chosen — a start sets it, the switch itself made at the next frame, piloting.ts)
  c.activityCraft = c.s.vessel;
  for (const a of ACTIVITIES) if (a.id !== id && a.on(c) && !activityComposed(c, a.id)) a.off(c);
}

/** The craft changed for `to` (controller/fleet.ts switchVessel, holeendurance.ts holeSwitch): an activity begun in another one ends
 *  — a challenge begun in the F-35 went on timing the helicopter taken after it (28 Dec 2026); a spacecraft's mission is stopped, not
 *  failed (Sam, 29 Dec 2026), but one that asks for that craft (`also`). What to say of it, "" when nothing ended. (Not a craft of
 *  the air fleet taken over in the fight: the fight and the mission go on in it — airfleet.ts.) */
export function activitiesLeft(c: CameraController, to: VesselId): string {
  // (the tanker's own world, no activity by itself: the F-35's weapons and radar stayed over the Lander's HUD on the Moon, 29 Dec 2026)
  const tanker = c.combat?.def.id === "tanker";
  if (tanker) c.combatEnd();
  const ended = ` — ${t("what was flown in the craft left has ended")}`;
  if (c.activityCraft === to) return tanker ? ended : "";
  const M = c.spaceMission?.M;
  if ((M?.also as VesselId[] | undefined)?.includes(to)) return tanker ? ended : "";
  let any = tanker;
  for (const a of ACTIVITIES) {
    // (a figure asked for, not begun: the start under way sets its craft — ui/challengepanel.ts flyFigure; a challenge over: its result
    // stays its seconds)
    if (!a.on(c) || (a.id === "aero" && !c.aero) || (a.id === "challenge" && c.chal!.status !== "run")) continue;
    if (a.id === "challenge") c.challengeFail(t("another craft taken"));
    else a.off(c);
    any = true;
  }
  if (M)
    return ` — ${tf("mission stopped: {0} — it is flown in the {1}; begin it again from Missions", t(M.title), VESSELS[M.start.vessel as VesselId].name)}`;
  return any ? ended : "";
}

/** Every activity ended (the pause's « leave the activity »): which were. */
export function leaveActivities(c: CameraController): ActivityId[] {
  const was = ACTIVITIES.filter((a) => a.on(c)).map((a) => a.id);
  for (const id of was) if (OWNER[id].on(c)) OWNER[id].off(c);
  return was;
}
