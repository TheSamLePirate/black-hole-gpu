// The A320's own aural alerts, named (docs/AUDIO.md « Alarmes »): its recordings that are warnings — the FWC's repeating and single
// chimes, the stall's cricket and voice, the autopilot's cavalry charge, the altitude's C chord… — told apart from its other
// sounds, so that each one heard is an alarm on the board (audio/alarms.ts), written while it sounds. Pure.

import type { AlarmId } from "../../audio/alarms";
import type { CraftVoice } from "./types";

const ALARM: [RegExp, AlarmId][] = [
  [/^cockpit-(cricket|stall)/, "a320-stall"],
  [/^cockpit-crc/, "a320-crc"],
  [/^cockpit-cavalry/, "a320-ap-off"],
  [/^cockpit-c-chord/, "a320-altitude"],
  [/^cockpit-dual-input/, "a320-dual"],
  [/^cockpit-elt/, "a320-elt"],
  [/^cockpit-triplebelt/, "a320-call"],
  [/^cockpit-chime/, "a320-chime"],
];

/** The alarm a recording is (its file's name), null: none. */
export const alarmOf = (name: string): AlarmId | null => ALARM.find(([r]) => r.test(name))?.[1] ?? null;

/** The channel's prefix of a recording's id (audio/engine.ts craftFrame): an alarm, a callout, the cockpit's other tones, a
 *  switch's click; "": the craft's noise. An alarm's carries its name: "alarm/a320-crc/…". */
export function prefixOf(name: string): string {
  const a = alarmOf(name);
  if (a) return `alarm/${a}/`;
  if (/^gpws-|^cockpit-v1/.test(name)) return "gpws/";
  if (/^cockpit-(1000hz|700hz|cabin-chime|atc)/.test(name)) return "beep/";
  if (/^cockpit-(button|knob|switch|pushbutton|click|detent|relay|cockpitdoor)/.test(name)) return "click/";
  return "";
}

const idOf = (v: CraftVoice): AlarmId | null => (v.id.startsWith("alarm/") ? (v.id.split("/")[1] as AlarmId) : null);

/** What a frame's voices ask of the board: the alarms that repeat, raised as long as they are heard from here; those said once, at
 *  each new shot. */
export class CraftAlarms {
  private shots = new Map<string, number | undefined>();

  step(voices: readonly CraftVoice[] | null, inside: boolean): { raise: AlarmId[]; event: AlarmId[] } {
    const raise = new Set<AlarmId>(),
      event = new Set<AlarmId>();
    const shots = new Map<string, number | undefined>();
    for (const v of voices ?? []) {
      const id = idOf(v);
      if (!id) continue;
      const heard = v.gain > 0 && (v.where === "both" || (v.where === "inside") === inside);
      if (v.loop) {
        if (heard) raise.add(id);
        continue;
      }
      if (heard && (!this.shots.has(v.id) || this.shots.get(v.id) !== v.shot)) event.add(id);
      shots.set(v.id, v.shot);
    }
    this.shots = shots;
    return { raise: [...raise], event: [...event].filter((id) => !raise.has(id)) };
  }
}

/** The voices let through: of the alarms, the one the board lets sound (one alarm at a time). */
export const heardVoices = (voices: CraftVoice[], heard: AlarmId | null): CraftVoice[] =>
  voices.map((v) => {
    const id = idOf(v);
    return id && id !== heard ? { ...v, gain: 0 } : v;
  });
