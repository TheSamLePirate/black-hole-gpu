// The one way out (docs/AUDIO.md): the mixer's rule (audio/mixer.ts), the console that sets it (audio/console.ts), the groups of
// voices that sleep (audio/voicegroup.ts), the invariants' own witnesses (src/verify/sound-invariants.ts) — and a guard on the text
// of src/: no sound of the game made outside the engine. Every sequence of actions: tests/verify/sound-explore.test.ts.
import { describe, expect, test } from "bun:test";
import { AlarmDesk } from "../src/audio/alarmdesk";
import type { AlarmFrame } from "../src/audio/alarms";
import { type ConsoleHost, FADERS, isFader, SoundConsole } from "../src/audio/console";
import { CHANNEL_DEFS, CHANNELS, gainsOf, mixOf, outsideVoice } from "../src/audio/mixer";
import { LINGER_S, VoiceGroup } from "../src/audio/voicegroup";
import { defaultSettings, type Settings } from "../src/settings";
import { BUS_RULE, type SoundView, soundViolations } from "../src/verify/sound-invariants";

const ALL = Object.fromEntries(CHANNELS.map((c) => [c, 1]));

describe("the mixer", () => {
  test("the player's settings are the mix; the music is off by default, its level kept", () => {
    const s = defaultSettings();
    expect(s.music).toBe(false);
    expect(mixOf(s)).toMatchObject({ enabled: true, mix: { music: 0, master: s.soundVolume, alerts: s.soundAlerts } });
    expect(s.soundMusic).toBeGreaterThan(0);
    expect(mixOf({ ...s, music: true }).mix.music).toBe(s.soundMusic);
    expect(mixOf({ ...s, sound: false }).enabled).toBe(false);
  });

  test("a level that is none (an old save) or out of 0…1 never reaches a gain", () => {
    const s = { ...defaultSettings(), soundVolume: Number.NaN, soundWorld: undefined, soundUi: 7, soundBeeps: -1 } as unknown as Settings;
    expect(mixOf(s).mix).toMatchObject({ master: 0.7, world: 1, ui: 1, beeps: 0 });
  });

  test("muted: the output at 0; a voice lowers what ducks, the lowest holds; a solo silences the rest", () => {
    const mix = { ...ALL, master: 0.5 } as ReturnType<typeof mixOf>["mix"];
    const g = (o: Partial<Parameters<typeof gainsOf>[1]>) => gainsOf(mix, { enabled: true, ducks: [], solo: null, ...o });
    expect(g({})).toEqual(mix);
    expect(g({ enabled: false }).master).toBe(0);
    expect(outsideVoice(g({ enabled: false }))).toBe(0);
    expect(outsideVoice(g({}))).toBe(0.5);
    for (const c of CHANNELS) {
      expect(g({ ducks: ["voice"] })[c]).toBe(CHANNEL_DEFS[c].ducks ? 0.4 : 1);
      expect(g({ ducks: ["ear", "players"] })[c]).toBe(CHANNEL_DEFS[c].ducks ? 0.2 : 1);
      expect(g({ solo: "world" })[c]).toBe(c === "world" ? 1 : 0);
    }
    // (what must be understood is never lowered: the alarms, the voices)
    expect([CHANNEL_DEFS.alerts.ducks, CHANNEL_DEFS.voice.ducks]).toEqual([false, false]);
  });
});

describe("the console", () => {
  const make = (over: Partial<Settings> = {}) => {
    const settings = { ...defaultSettings(), ...over };
    const log: string[] = [];
    let solo: ConsoleHost["engine"]["soloed"] = null;
    const alarms = new AlarmDesk();
    const con = new SoundConsole({
      settings,
      changed: (k) => log.push(k.join()),
      engine: {
        setSolo: (c) => void (solo = c),
        get soloed() {
          return solo;
        },
        tryTone: (t) => log.push(`tone ${t}`),
        playSample: (u, o) => (log.push(`play ${u} ${o.bus}`), () => {}),
        alarmNow: null,
        awake: () => ["rocket"],
        busGoals: () => null,
        ducking: [],
        running: true,
      },
      alarms,
      recording: (id) => (id === "a320-crc" ? "crc.ogg" : null),
    });
    return { settings, log, con, alarms };
  };

  test("a level: bounded, nothing written for what is no number", () => {
    const { settings: s, con, log } = make();
    con.level("world", 1.4);
    expect(s.soundWorld).toBe(1);
    con.level("world", -1);
    expect(s.soundWorld).toBe(0);
    con.level("world", Number.NaN);
    con.level("master", 0.3);
    expect([s.soundVolume, con.levelOf("master")]).toEqual([0.3, 0.3]);
    expect(log).toEqual(["soundWorld", "soundWorld", "soundVolume"]);
  });

  test("a channel muted, unmuted: its level given back; muted at 0 already: a level that is heard", () => {
    const { con, log } = make({ soundEngines: 0.35, soundBeeps: 0 });
    con.mute("engines");
    expect([con.muted("engines"), con.levelOf("engines")]).toEqual([true, 0]);
    con.mute("engines", true);
    con.mute("engines");
    expect(con.levelOf("engines")).toBe(0.35);
    con.mute("beeps", false);
    expect(con.levelOf("beeps")).toBe(0.7);
    expect(log.length).toBe(3);
  });

  test("the whole sound: off and on, its volume untouched", () => {
    const { con, settings: s, log } = make();
    con.mute("master");
    expect([s.sound, con.muted("master"), s.soundVolume]).toEqual([false, true, defaultSettings().soundVolume]);
    con.mute("master", true);
    con.mute("master", false);
    expect(s.sound).toBe(true);
    expect(log).toEqual(["sound", "sound"]);
  });

  test("the music, the headphones, the solo", () => {
    const { con, settings: s, log } = make();
    con.music(false);
    con.music(true);
    con.setHeadphones(true);
    con.solo("world");
    expect([s.music, con.musicOn, con.headphones, con.soloed]).toEqual([true, true, true, "world"]);
    expect(log).toEqual(["music", "soundHeadphones"]);
  });

  test("an alarm listened to: its tone, or the craft's recording; false when nothing would be heard", () => {
    const { con, log, settings: s } = make();
    expect([con.listen("missile"), con.listen("a320-crc"), con.listen("a320-elt")]).toEqual([true, true, false]);
    expect(log).toEqual(["tone missile", "play crc.ogg alerts"]);
    s.soundAlerts = 0;
    expect(con.listen("missile")).toBe(false);
    s.soundAlerts = 1;
    s.sound = false;
    expect(con.listen("missile")).toBe(false);
    expect(log.length).toBe(2);
  });

  test("the state says what sounds: the alarm on, its words, the last ones", () => {
    const { con, alarms } = make();
    alarms.raise("terrain", { text: "RIDGE" });
    alarms.step(1000, true);
    alarms.step(5000, true);
    alarms.raise("missile");
    alarms.step(6000, true);
    const S = con.state();
    expect(S).toMatchObject({ on: true, music: false, sounding: ["rocket"], alarm: "missile", solo: null });
    expect(S.alarms).toMatchObject([{ id: "missile", name: "MISSILE", sounding: true, silenced: false }]);
    expect(S.last).toMatchObject([
      { id: "missile", agoS: 0 },
      { id: "terrain", about: "RIDGE", agoS: 5 },
    ]);
    expect(Object.keys(S.channels)).toEqual([...CHANNELS]);
    expect(con.silence()).toEqual(["missile"]);
    expect(con.alarmsNow().heard).toBe("missile");
    // (said to sound, no tone on: the check sees it)
    expect(con.check().map((v) => v.id)).toEqual(["SND-5"]);
    expect(con.catalogue().every((a) => a.name && a.why && a.todo)).toBe(true);
    expect([FADERS.length, isFader("world"), isFader("bass")]).toEqual([9, true, false]);
  });
});

test("a group of voices is wired while heard, unplugged LINGER_S after", () => {
  const log: string[] = [];
  const ctx = { createGain: () => ({ connect: () => log.push("in"), disconnect: () => log.push("out") }) };
  const g = new VoiceGroup(ctx as unknown as BaseAudioContext, {} as AudioNode);
  expect([g.hear(false, 0), g.hear(true, 1), g.hear(true, 2)]).toEqual([false, true, true]);
  expect([g.hear(false, 2 + LINGER_S), g.hear(false, 2.1 + LINGER_S), g.awake]).toEqual([true, false, false]);
  expect(g.hear(true, 20)).toBe(true);
  expect(log).toEqual(["in", "out", "in"]);
});

describe("the invariants' own witnesses", () => {
  const none: AlarmFrame = { tone: null, heard: null, shown: [] };
  const settings = { ...defaultSettings(), music: true };
  const busses = {
    master: settings.soundVolume,
    ...Object.fromEntries(Object.entries(BUS_RULE).map(([b, r]) => [b, Number(settings[r.setting])])),
  };
  const ok: SoundView = { settings, ducks: [], solo: null, busses, running: true, tone: null, alarms: none, speech: null };
  const ids = (o: Partial<SoundView>) => [...new Set(soundViolations({ ...ok, ...o }).map((v) => v.id))];

  test("a sound state breaks nothing", () => expect(ids({})).toEqual([]));

  test("each fault is seen under its own name", () => {
    const shown = { id: "missile", level: "warning", sounding: true, silenced: false, once: false } as const;
    const on: AlarmFrame = { tone: "missile", heard: "missile", shown: [shown] };
    expect(ids({ alarms: on, tone: "missile" })).toEqual([]);
    const off = { ...settings, sound: false };
    expect(ids({ settings: off })).toEqual(["SND-2"]);
    expect(ids({ settings: off, busses: { ...busses, master: 0 }, tone: "missile", alarms: on })).toEqual(["SND-2"]);
    expect(ids({ settings: { ...settings, soundVoice: 0 }, busses: { ...busses, voice: 0 }, speech: 0.5 })).toEqual(["SND-2"]);
    expect(ids({ busses: { ...busses, engine: 0.01 } })).toEqual(["SND-3"]);
    expect(ids({ ducks: ["voice"] })).toEqual(["SND-3"]);
    expect(ids({ solo: "world" })).toEqual(["SND-3"]);
    expect(ids({ settings: { ...settings, music: false } })).toEqual(["SND-3"]);
    expect(ids({ alarms: on })).toEqual(["SND-5"]);
    expect(ids({ tone: "fuel" })).toEqual(["SND-5"]);
    expect(ids({ alarms: { ...on, shown: [] }, tone: "missile" })).toEqual(["SND-5"]);
    expect(ids({ alarms: { ...on, shown: [shown, { ...shown, id: "fuel-low" }] }, tone: "missile" })).toEqual(["SND-5"]);
  });
});

// ———————————————————————— the guard ————————————————————————
/** What makes a sound without the engine, and the only places it may be written, each with its reason. */
const OUTSIDE: [RegExp, Record<string, string>][] = [
  [
    /new (?:window\.)?(?:webkit)?AudioContext\b/,
    {
      "src/audio/engine.ts": "the game's",
      "src/crew/radio.ts": "the Crew's page: another device, no game in it",
      "src/ai/deepgram.ts": "the microphone's capture (its processor's output is silent)",
    },
  ],
  [
    /\.destination\b/,
    {
      "src/audio/engine.ts": "the master's one connection",
      "src/crew/radio.ts": "the Crew's page",
      "src/ai/deepgram.ts": "a capture's processor must reach an output to run: it writes nothing there",
      "src/obc/isolation.ts": "a request's kind (Fetch's Request.destination: a worker's script), no sound",
    },
  ],
  [
    /new Audio\(/,
    { "src/ui/netvoice.ts": "a muted element (Chrome decodes a remote stream only with one)", "src/crew/radio.ts": "the Crew's page" },
  ],
  [/\bsynth\.speak\(|speechSynthesis\.speak\(/, { "src/audio/voice.ts": "the browser's speech: its volume is the mixer's (outsideVoice)" }],
  [/createMediaElementSource|createElement\("audio"\)|<audio\b/, {}],
];

export function soundOutside(files: Iterable<[string, string]>): string[] {
  const out: string[] = [];
  for (const [file, text] of files)
    for (const [i, line] of text.split("\n").entries()) {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue;
      for (const [re, may] of OUTSIDE) if (re.test(line) && !may[file]) out.push(`${file}:${i + 1} ${line.trim()}`);
    }
  return out;
}

describe("no sound made outside the engine", () => {
  test("src/ as it is", async () => {
    const files: [string, string][] = [];
    const root = `${import.meta.dir}/..`;
    for await (const f of new Bun.Glob("src/**/*.ts").scan(root)) files.push([f, await Bun.file(`${root}/${f}`).text()]);
    expect(files.length).toBeGreaterThan(1000);
    expect(soundOutside(files)).toEqual([]);
    // (the engine's: one connection to the output)
    const engine = files.find(([f]) => f === "src/audio/engine.ts")![1];
    expect(engine.split("\n").filter((l) => !/^\s*\/\//.test(l) && /ctx\.destination/.test(l)).length).toBe(1);
  });

  test("witnesses: each way round the engine is seen, a comment is not", () => {
    for (const line of [
      "const c = new AudioContext();",
      "g.connect(ctx.destination);",
      'new Audio("beep.mp3").play();',
      "speechSynthesis.speak(u);",
      'document.createElement("audio");',
    ])
      expect(soundOutside([["src/ui/new.ts", line]]).length).toBe(1);
    expect(soundOutside([["src/ui/new.ts", "// new AudioContext()"]])).toEqual([]);
  });
});
