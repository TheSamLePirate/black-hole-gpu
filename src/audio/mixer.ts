// The one mixer (docs/AUDIO.md): every sound of the game goes to the output through one of these channels, then the master —
// one place for its volume, its mute, its lowering under a voice. Pure: the player's settings in, each bus's gain out; the
// engine (audio/engine.ts) owns the nodes and only writes what this says. A sound source has no volume of its own to look up,
// and no other way out (src/verify/sound-invariants.ts, tests/verify/sound-explore.test.ts).

import type { Settings } from "../settings";

/** The channels, in the panel's order. */
export const CHANNELS = ["alerts", "voice", "engines", "world", "ambience", "beeps", "ui", "music"] as const;
export type Channel = (typeof CHANNELS)[number];

/** The levels as set, 0…1: the master's and each channel's. */
export type Mix = Record<Channel | "master", number>;

type NumberSetting = { [K in keyof Settings]-?: Settings[K] extends number ? K : never }[keyof Settings];

export interface ChannelDef {
  /** the setting that holds its level */
  setting: NumberSetting;
  /** its name, and what is heard on it (English: the i18n's keys) */
  label: string;
  what: string;
  /** lowered while someone speaks */
  ducks: boolean;
}

export const CHANNEL_DEFS: Record<Channel, ChannelDef> = {
  alerts: {
    setting: "soundAlerts",
    label: "Alarms",
    what: "The warnings and cautions, the missile warning, an airliner's own aural alerts. Each is named on the screen while it sounds.",
    ducks: false,
  },
  voice: {
    setting: "soundVoice",
    label: "Voices",
    what: "TARS, the callouts, the radio, the other players.",
    ducks: false,
  },
  engines: {
    setting: "soundEngines",
    label: "Engines & RCS",
    what: "The flown craft: its engines, its thrusters, its gun.",
    ducks: true,
  },
  world: {
    setting: "soundWorld",
    label: "World",
    what: "The wind, the rain, the sea, thunder, sonic booms, explosions, the runway, the other craft and the stations.",
    ducks: true,
  },
  ambience: {
    setting: "soundAmbience",
    label: "Cabin",
    what: "Life support, the reaction wheels, the hull's creaks, the pilot's breathing.",
    ducks: true,
  },
  beeps: {
    setting: "soundBeeps",
    label: "Flight computer",
    what: "SAS, holds, autopilots, warp, targets, the manoeuvres' countdowns, the radio aids, the onboard computer's own sound.",
    ducks: false,
  },
  ui: { setting: "soundUi", label: "Interface", what: "The buttons' clicks, the scanner.", ducks: false },
  music: { setting: "soundMusic", label: "Music", what: "The score, off unless it is switched on.", ducks: true },
};

const unit = (v: unknown, or: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(Math.max(v, 0), 1) : or);

/** The mix the player's settings ask for, and whether the sound is on at all. */
export function mixOf(s: Settings): { mix: Mix; enabled: boolean } {
  const mix = { master: unit(s.soundVolume, 0.7) } as Mix;
  for (const c of CHANNELS) mix[c] = unit(s[CHANNEL_DEFS[c].setting], 1);
  if (!s.music) mix.music = 0;
  return { mix, enabled: !!s.sound };
}

/** Who lowers the rest, and to what gain: a room player's voice and a line said −8 dB, the pilot speaking to TARS −14 dB. */
export type DuckBy = "players" | "voice" | "ear";
export const DUCK: Record<DuckBy, number> = { players: 0.4, voice: 0.4, ear: 0.2 };

/** The gain every bus takes: the master 0 when muted, a channel lowered under a voice, silent when another is soloed. */
export function gainsOf(mix: Mix, o: { enabled: boolean; ducks: Iterable<DuckBy>; solo: Channel | null }): Mix {
  let duck = 1;
  for (const d of o.ducks) duck = Math.min(duck, DUCK[d]);
  const out = { master: o.enabled ? unit(mix.master, 0) : 0 } as Mix;
  for (const c of CHANNELS) {
    const heard = o.solo === null || o.solo === c;
    out[c] = heard ? unit(mix[c], 0) * (CHANNEL_DEFS[c].ducks ? duck : 1) : 0;
  }
  return out;
}

/** The volume of a voice said outside the engine (the browser's own speech, which no audio graph can carry): what the voice
 *  channel would give it — 0 when muted. */
export const outsideVoice = (g: Mix) => g.master * g.voice;
