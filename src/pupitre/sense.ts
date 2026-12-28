// The game as the panel reads it: the on-board computer's telemetry, and the few states it does not say (docs/PLAN-PUPITRE-CPX.md §4).
import { alarms } from "../audio/alarmdesk";
import { ACTIVITIES } from "../controller/activity";
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import type { ObcTelemetry } from "../obc/types";
import type { Settings } from "../settings";
import { isAircraft } from "../vessels";
import { modeOf } from "./modes";
import type { View } from "./view";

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

/** what the page alone knows */
export interface PageState {
  title: boolean;
  menu: boolean;
  paused: boolean;
  photo: boolean;
  inRoom: boolean;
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
    docking: flies && t.systems.autopilot === "dock",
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
  };
}
