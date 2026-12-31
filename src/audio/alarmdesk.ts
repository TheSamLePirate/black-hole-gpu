// The alarms' desk (docs/AUDIO.md « Alarmes »): where the game's conditions become alarms. The flight's alerts (ui/hud/alerts.ts)
// and their master warning live here, not in the HUD that draws them: a HUD hidden, a craft left, and the tone goes on or stops
// with the condition, not with the drawing. Stepped once a frame by the director, which then lets the one alarm heard sound; the
// strip (ui/alarmstrip.ts) writes the same frame.

import { type Alert, MasterCaution } from "../ui/hud/alerts";
import { AlarmBoard, type AlarmDetail, type AlarmFrame, type AlarmId } from "./alarms";

export class AlarmDesk {
  readonly board = new AlarmBoard();
  readonly caution = new MasterCaution();
  /** the flight's alerts this frame (none: no craft flown) */
  alerts: Alert[] = [];
  /** the master caution's lamp and what is not acknowledged */
  master: ReturnType<MasterCaution["update"]> = { lamp: null, sound: false, unacked: new Set() };
  /** the time it was last stepped [ms] */
  now = 0;
  /** when the player last silenced them [ms] */
  silencedAt = Number.NEGATIVE_INFINITY;
  /** when the craft last changed [ms]: an alarm of the one left is not written any more */
  leftAt = Number.NEGATIVE_INFINITY;
  /** what else is silenced with the alarms (the A320's own buttons) */
  onSilence: ((ids: AlarmId[]) => void) | null = null;

  /** The flight's alerts this frame; `ring`: a red one not acknowledged sounds the master warning. */
  flight(alerts: Alert[], ring = true) {
    this.alerts = alerts;
    this.master = this.caution.update(alerts);
    if (!ring || !this.master.sound) return;
    const reds = alerts.filter((a) => a.level === "warning" && this.master.unacked.has(a.id));
    const a = reds[0]!;
    this.board.raise("master", { text: reds.map((x) => x.text).join(" · "), why: a.why, todo: a.todo });
  }

  /** No craft flown: no alerts (what was acknowledged is remembered). */
  noFlight() {
    this.alerts = [];
    this.master = { lamp: null, sound: false, unacked: new Set() };
  }

  raise(id: AlarmId, detail?: AlarmDetail) {
    this.board.raise(id, detail);
  }

  /** Something that happens once: heard once, written the time to read it. */
  event(id: AlarmId, detail?: AlarmDetail) {
    this.board.event(id, this.now, detail);
  }

  /** The player's Enter, the strip's button, TARS: the lamp out, everything on silenced until it is over. What was. */
  silence(): AlarmId[] {
    const on = this.board.frame.shown.filter((a) => !a.silenced).map((a) => a.id);
    this.caution.acknowledge();
    this.master = { lamp: null, sound: false, unacked: new Set() };
    // (the master's acknowledgement is the caution's: a new red alert rings at once)
    this.board.silence(["master"]);
    this.silencedAt = this.now;
    this.onSilence?.(on);
    return on;
  }

  /** Another craft taken (`fight`: the fight goes on in it — a missile in the air is still one). */
  craftLeft(fight: boolean) {
    this.board.left(fight ? ["launch", "missile"] : []);
    this.leftAt = this.now;
  }

  step(now: number, live: boolean): AlarmFrame {
    this.now = now;
    return this.board.step({ now, live });
  }

  get frame() {
    return this.board.frame;
  }
}

/** the game's */
export const alarms = new AlarmDesk();
