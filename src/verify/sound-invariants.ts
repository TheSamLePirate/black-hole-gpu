// The sound's invariants (docs/AUDIO.md « Preuves »), read on the live state — the engine's, the alarms' desk's, the settings' —, never
// on the intentions of the code that made it: the explorer (tests/verify/sound-explore.test.ts) judges every sequence of actions by
// them, and `__bh.mixer.check()` reads the same ones in the real page. The mixer's rule is written a second time here, on purpose:
// an oracle that called audio/mixer.ts would agree with its faults.
//   SND-2  muted is silent: the output at 0, no alarm's tone, no voice of the browser;
//   SND-3  one mixer: each bus at its channel's level — lowered under a voice, silent when another is soloed, the music off at 0;
//   SND-5  what is heard is what is written: the tone is the one of the alarm said to sound, which is among those shown; one at most.

import { type AlarmFrame, ALARMS, type ToneId } from "../audio/alarms";
import type { Settings } from "../settings";

export interface SoundView {
  settings: Settings;
  /** who speaks now */
  ducks: readonly ("players" | "voice" | "ear")[];
  solo: string | null;
  /** the gain each bus is going to; null: the graph not built yet */
  busses: Record<string, number> | null;
  /** the audio clock runs */
  running: boolean;
  tone: ToneId | null;
  alarms: AlarmFrame;
  /** the browser's own speech being said: its volume; null: none */
  speech: number | null;
}

export interface Violation {
  id: string;
  why: string;
}

/** Each bus's channel: its setting, whether a voice lowers it. */
export const BUS_RULE: Record<string, { setting: keyof Settings; ducks: boolean }> = {
  alerts: { setting: "soundAlerts", ducks: false },
  voice: { setting: "soundVoice", ducks: false },
  engine: { setting: "soundEngines", ducks: true },
  rcs: { setting: "soundEngines", ducks: true },
  world: { setting: "soundWorld", ducks: true },
  worldIn: { setting: "soundWorld", ducks: true },
  ambience: { setting: "soundAmbience", ducks: true },
  beeps: { setting: "soundBeeps", ducks: false },
  ui: { setting: "soundUi", ducks: false },
  music: { setting: "soundMusic", ducks: true },
};

const near = (a: number, b: number) => Math.abs(a - b) <= 2e-3;

export function soundViolations(v: SoundView): Violation[] {
  const out: Violation[] = [];
  const bad = (id: string, why: string) => out.push({ id, why });
  const S = v.settings;
  const B = v.busses;

  // ---- SND-2
  if (!S.sound) {
    if (B && !near(B.master!, 0)) bad("SND-2", `muted, the output at ${B.master}`);
    if (v.tone) bad("SND-2", `muted, the ${v.tone} tone on`);
  }
  if (v.speech !== null && (!S.sound || S.soundVolume === 0 || S.soundVoice === 0))
    bad("SND-2", "the voices silent, the browser's speech goes on");

  // ---- SND-3
  if (B) {
    if (S.sound && !near(B.master!, S.soundVolume)) bad("SND-3", `the output at ${B.master}, its volume set to ${S.soundVolume}`);
    const lowest = v.ducks.includes("ear") ? 0.2 : v.ducks.length ? 0.4 : 1;
    for (const [bus, r] of Object.entries(BUS_RULE)) {
      const soloed = v.solo === null || BUS_RULE[bus]!.setting === SOLO_SETTING[v.solo];
      const level = bus === "music" && !S.music ? 0 : Number(S[r.setting]);
      const want = soloed ? level * (r.ducks ? lowest : 1) : 0;
      if (B[bus] === undefined || !near(B[bus]!, want)) bad("SND-3", `the ${bus} bus at ${B[bus]}, wanted ${want}`);
    }
  }

  // ---- SND-5
  const F = v.alarms;
  const loud = F.shown.filter((a) => a.sounding);
  if (loud.length > 1) bad("SND-5", `${loud.length} alarms sound at once`);
  if (F.heard !== (loud[0]?.id ?? null)) bad("SND-5", `${F.heard} sounds, written: ${loud[0]?.id ?? "nothing"}`);
  const want = F.heard ? ALARMS[F.heard].tone : null;
  if (v.tone !== null && v.tone !== want) bad("SND-5", `the ${v.tone} tone on, the alarm said to sound: ${F.heard}`);
  if (S.sound && v.running && v.tone !== want) bad("SND-5", `${F.heard} said to sound, its tone not on`);
  for (const a of F.shown)
    if (!ALARMS[a.id].name || !(a.why ?? ALARMS[a.id].why) || !(a.todo ?? ALARMS[a.id].todo)) bad("SND-5", `${a.id} has no words`);
  return out;
}

const SOLO_SETTING: Record<string, keyof Settings> = {
  alerts: "soundAlerts",
  voice: "soundVoice",
  engines: "soundEngines",
  world: "soundWorld",
  ambience: "soundAmbience",
  beeps: "soundBeeps",
  ui: "soundUi",
  music: "soundMusic",
};
