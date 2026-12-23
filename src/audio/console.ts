// The sound console: what can be done to the game's sound, once, for all who do it — the Sound panel (ui/soundpanel.ts), the top
// bar's button, TARS (« sound »), __bh.mixer. It writes the player's settings, which the one mixer follows (audio/mixer.ts), and asks
// the alarms' desk (audio/alarmdesk.ts); it plays nothing by itself but an alarm's sound, to learn it.

import type { Settings } from "../settings";
import type { AlarmDesk } from "./alarmdesk";
import { ALARM_IDS, ALARMS, type AlarmId, type ToneId } from "./alarms";
import { CHANNEL_DEFS, CHANNELS, type Channel, type DuckBy, mixOf } from "./mixer";
import { soundViolations } from "../verify/sound-invariants";

export type Fader = Channel | "master";
export const FADERS: readonly Fader[] = ["master", ...CHANNELS];

/** a channel unmuted that has no level to go back to */
const DEFAULT_LEVEL = 0.7;

export interface ConsoleHost {
  settings: Settings;
  /** the settings written: applied, saved, shown everywhere */
  changed: (keys: (keyof Settings)[]) => void;
  engine: {
    setSolo(c: Channel | null): void;
    readonly soloed: Channel | null;
    tryTone(t: ToneId): void;
    playSample(url: string, o: { bus: "alerts"; id: string }): () => void;
    readonly alarmNow: ToneId | null;
    awake(): string[];
    busGoals(): Record<string, number> | null;
    readonly ducking: DuckBy[];
    readonly running: boolean;
  };
  alarms: AlarmDesk;
  /** the recording of an alarm a craft plays itself (the A320's), null: none */
  recording: (id: AlarmId) => string | null;
}

export const isFader = (s: string): s is Fader => (FADERS as readonly string[]).includes(s);

export class SoundConsole {
  /** the levels before their mutes, given back by the unmute */
  private before: Partial<Record<Channel, number>> = {};

  constructor(private h: ConsoleHost) {}

  private key(f: Fader) {
    return f === "master" ? ("soundVolume" as const) : CHANNEL_DEFS[f].setting;
  }

  /** A level as set, 0…1. */
  levelOf(f: Fader): number {
    return Number(this.h.settings[this.key(f)] ?? 0);
  }

  /** A channel's level, or the output's [0…1]. */
  level(f: Fader, v: number) {
    if (!Number.isFinite(v)) return;
    const k = this.key(f);
    Object.assign(this.h.settings, { [k]: Math.min(Math.max(v, 0), 1) });
    this.h.changed([k]);
  }

  /** Muted: the whole sound off, a channel at 0. */
  muted(f: Fader): boolean {
    return f === "master" ? !this.h.settings.sound : this.levelOf(f) === 0;
  }

  /** The whole sound off or on, a channel at 0 or back to its level. */
  mute(f: Fader, on = !this.muted(f)) {
    if (on === this.muted(f)) return;
    if (f === "master") {
      this.h.settings.sound = !on;
      this.h.changed(["sound"]);
      return;
    }
    if (on) this.before[f] = this.levelOf(f);
    this.level(f, on ? 0 : this.before[f] || DEFAULT_LEVEL);
  }

  /** One channel heard alone (null: all) — not a setting: gone with the panel, or with the page. */
  solo(c: Channel | null) {
    this.h.engine.setSolo(c);
  }
  get soloed() {
    return this.h.engine.soloed;
  }

  get musicOn() {
    return !!this.h.settings.music;
  }
  music(on: boolean) {
    if (on === this.musicOn) return;
    this.h.settings.music = on;
    this.h.changed(["music"]);
  }

  get headphones() {
    return !!this.h.settings.soundHeadphones;
  }
  setHeadphones(on: boolean) {
    this.h.settings.soundHeadphones = on;
    this.h.changed(["soundHeadphones"]);
  }

  /** The alarms on, silenced until they come back; which. */
  silence(): AlarmId[] {
    return this.h.alarms.silence();
  }

  /** An alarm's sound once, to learn it (its tone, or the A320's recording). False: the sound is off, nothing can be heard. */
  listen(id: AlarmId): boolean {
    const { mix, enabled } = mixOf(this.h.settings);
    if (!enabled || mix.master * mix.alerts === 0) return false;
    const tone = ALARMS[id].tone;
    if (tone) this.h.engine.tryTone(tone);
    else {
      const url = this.h.recording(id);
      if (!url) return false;
      this.h.engine.playSample(url, { bus: "alerts", id: "alarm-listen" });
    }
    return true;
  }

  /** The alarms on, the one heard, the last ones. */
  alarmsNow() {
    const F = this.h.alarms.frame;
    return { heard: F.heard, shown: F.shown, history: this.h.alarms.board.history(), now: this.h.alarms.now };
  }

  /** Everything, in words and figures (TARS, __bh.mixer). */
  state() {
    const A = this.alarmsNow();
    const say = (id: AlarmId, o: { text?: string; why?: string; todo?: string }) => ({
      id,
      name: ALARMS[id].name,
      level: ALARMS[id].level,
      about: o.text,
      why: o.why ?? ALARMS[id].why,
      todo: o.todo ?? ALARMS[id].todo,
    });
    return {
      on: !!this.h.settings.sound,
      master: this.levelOf("master"),
      channels: Object.fromEntries(CHANNELS.map((c) => [c, { level: this.levelOf(c), what: CHANNEL_DEFS[c].what }])),
      solo: this.soloed,
      music: this.musicOn,
      headphones: this.headphones,
      sounding: this.h.engine.awake(),
      alarm: A.heard,
      alarms: A.shown.map((a) => ({ ...say(a.id, a), sounding: a.sounding, silenced: a.silenced })),
      last: A.history.map((p) => ({ ...say(p.id, p), agoS: Math.round((A.now - p.at) / 1000) })),
    };
  }

  /** The sound's invariants broken now, in the running game (src/verify/sound-invariants.ts); none: []. */
  check() {
    return soundViolations({
      settings: this.h.settings,
      ducks: this.h.engine.ducking,
      solo: this.soloed,
      busses: this.h.engine.busGoals(),
      running: this.h.engine.running,
      tone: this.h.engine.alarmNow,
      alarms: this.h.alarms.frame,
      speech: null,
    });
  }

  /** Every alarm of the game: its name, what it means, what to do. */
  catalogue() {
    return ALARM_IDS.map((id) => ({ id, ...ALARMS[id] }));
  }
}
