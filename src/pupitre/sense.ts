// The game as the panel reads it: the on-board computer's telemetry, and the few states it does not say (docs/PLAN-PUPITRE-CPX.md §4).
import { alarms } from "../audio/alarmdesk";
import { ACTIVITIES } from "../controller/activity";
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import type { ObcTelemetry } from "../obc/types";
import type { Settings } from "../settings";
import { gapOf } from "../game/aar";
import { rwrScan } from "../game/rwr";
import { stepsOf } from "../game/spacecourse";
import { M_METRES } from "../units";
import { isAircraft } from "../vessels";
import { modeOf } from "./modes";
import { type Extras, NO_EXTRAS, type PupitreMode, type View } from "./view";

/** the whole of the figures, this often [s]; an attitude read by itself between two (a horizon at twenty a second); a craft whose attitude is
 *  its own flight's — a helicopter, a drone —, twice as often */
export const WHOLE_S = 0.2;
export const WHOLE_OWN_S = 0.1;
/** The figures read no oftener than they need: whole now and then — at once while an answer is waited for —, the attitude in between. */
export class Reading {
  private last: View | null = null;
  private at = Number.NEGATIVE_INFINITY;
  private eager = Number.NEGATIVE_INFINITY;
  constructor(
    private whole: (now: number) => View,
    /** null: only the whole reading knows it */
    private attitude: () => ObcTelemetry["attitude"] | null,
  ) {}
  /** something was asked: its effect is looked for at every beat, a second */
  asked(now: number) {
    this.eager = now + 1;
  }
  view(now: number): View {
    const a = this.last && now >= this.eager ? this.attitude() : null;
    if (!this.last || now < this.eager || now - this.at >= (a ? WHOLE_S : WHOLE_OWN_S) - 0.01 || now < this.at) {
      this.at = now;
      this.last = this.whole(now);
      return this.last;
    }
    return { ...this.last, now, t: a ? { ...this.last.t, attitude: a } : this.last.t };
  }
}

const DEG = 180 / Math.PI;
/** a port this near is what is being done, whoever flies [m] */
const PORT_NEAR_M = 200;
/** steps and an end: the activities' own words for it, one shape */
const goal = (step: number, steps: number, state: "on" | "won" | "lost" = "on") => ({ step, steps, state });
function goalOf(c: CameraController, t: ObcTelemetry): Extras["goal"] {
  const how = (won: boolean, lost: boolean) => (won ? "won" : lost ? "lost" : "on");
  const race = c.droneRaceState();
  // (a lap ends at the gate it began at: the last to pass is the first of the list)
  if (race)
    return goal(
      (race.lap - 1) * race.gates + (race.gate === 0 && race.status === "run" ? race.gates : race.gate),
      race.laps * race.gates,
      how(race.status === "done", false),
    );
  const H = t.helicopter?.task ? c.heliTaskState() : null;
  if (H) return goal(H.step - 1, H.steps, how(H.state === "done", H.state === "failed"));
  if (c.mission) {
    const S = Object.values(c.mission.run.state);
    return goal(S.filter((x) => x === "done").length, S.length, how(c.mission.run.status === "won", c.mission.run.status === "failed"));
  }
  const K = c.course?.run;
  if (K) return goal(K.i, K.steps.length, how(K.done, !!c.course?.failed));
  const L = c.spaceCourse;
  if (L) return goal(L.step, stepsOf(L.lesson, L.mode).length, how(L.done, false));
  const M = c.spaceMission;
  if (M) return goal(M.i, M.M.objectives.length, how(M.i >= M.M.objectives.length, false));
  if (c.chal) return goal(c.chal.next, Math.max(c.chal.gates.length, 1), how(c.chal.status === "done", c.chal.status === "failed"));
  return null;
}
/** the mode's own figures: what the others would cost is not read */
function extras(c: CameraController, t: ObcTelemetry, mode: PupitreMode, p: PageState): Extras {
  const x: Extras = { ...NO_EXTRAS, players: p.players };
  switch (mode) {
    case "combat": {
      const C = c.combat;
      if (C?.last)
        x.threats = rwrScan(C.world.targets, C.world.missiles, C.last, t.position.height_over_ground_m).map((e) => ({
          deg: e.brg * DEG,
          mode: e.mode,
        }));
      if (C && C.status !== "run") x.goal = goal(1, 1, C.status);
      break;
    }
    case "refuel": {
      const A = c.aar;
      if (A) {
        const v = gapOf(A.s.tip as [number, number, number], A.s.basket as [number, number, number]).v;
        x.basket = { right: v[0]!, up: v[2]!, ahead: A.along, contact: A.s.flowing || A.s.takeup > 0, given: A.s.given };
      }
      break;
    }
    case "docking": {
      const D = c.dockInfo;
      if (D) {
        // (the craft's axes: x left, y up)
        const d = [0, 1, 2].map((k) => (D.c[k]! - D.ring[k]!) * M_METRES);
        const on = (a: readonly number[]) => d[0]! * a[0]! + d[1]! * a[1]! + d[2]! * a[2]!;
        x.port = { right: -on(D.sh[0]), up: on(D.sh[1]), range: D.range, closing: D.closing, angle: D.angle, docked: D.docked };
      }
      break;
    }
    case "aerobatics":
      if (c.aero) x.figure = { on: c.aero.status === "fly", mark: c.aero.result?.score ?? null };
      break;
    case "foot": {
      const at = c.character.place();
      const w = c.rigWorld();
      const s = at && w ? c.character.skyAzEl(w.X) : null;
      const m = c.character.accessDistance();
      if (at && s && Number.isFinite(m)) x.craft = { deg: s.az - at.viewDeg, m, reach: m <= 3 };
      break;
    }
    case "race":
      x.delta = c.droneRaceState()?.delta ?? null;
      x.goal = goalOf(c, t);
      break;
    case "school":
    case "challenge":
    case "rescue":
      x.goal = goalOf(c, t);
  }
  return x;
}

/** what the page alone knows */
export interface PageState {
  title: boolean;
  menu: boolean;
  paused: boolean;
  photo: boolean;
  inRoom: boolean;
  /** the room's players, us included */
  players: number;
}

export function senseView(c: CameraController, s: Settings, t: ObcTelemetry, p: PageState, now: number): View {
  const S = t.shuttle;
  const flies = c.piloting && !c.puppet;
  const height = t.position.height_over_ground_m;
  const R = t.nav.runway;
  const mode = modeOf({
    ...p,
    ejected: !!c.ejection,
    lost: !!t.helicopter?.lost || !!c.combat?.fall,
    onFoot: c.character.active,
    follows: !!c.puppet && c.followsOther,
    piloting: c.piloting,
    spectating: c.spectating,
    activity: ACTIVITIES.find((a) => a.on(c))?.id ?? null,
    refuelling: !!c.aar,
    task: !!t.helicopter?.task,
    race: !!t.drone?.race,
    lesson: !!t.drone?.lesson,
    onGround: t.flight.on_ground,
    launch: S?.phase === "pad" || S?.phase === "climb" || S?.phase === "abort",
    entry: S?.phase === "entry" || (flies && !!c.entryRun && c.entryRun.phase === "entry"),
    // (flown by hand too, once the port is near)
    docking: flies && (t.systems.autopilot === "dock" || (!!c.dockInfo && !c.dockInfo.docked && c.dockInfo.range < PORT_NEAR_M)),
    blackhole: t.body === "gargantua",
    aircraft: isAircraft(fleet.active),
    runway: !!R && height < 1500 && Math.abs(R.loc_deg) < 30 && R.dist_m < 25_000 && t.flight.vertical_speed_mps < 1,
    heightM: height,
    climbMps: t.flight.vertical_speed_mps,
  });
  const master = alarms.master;
  // (no alarm of ours on another's flight, nor over a menu)
  const heard = mode === "follow" || p.title ? null : master.lamp;
  return {
    now,
    t,
    mode,
    alarm: { level: heard, fresh: heard !== null && master.unacked.size > 0 },
    lights: s.landingLights,
    airBrake: c.airBrake,
    mount: `${s.shipMount}/${c.spectating}`,
    law: s.flightMode,
    x: extras(c, t, mode, p),
  };
}
