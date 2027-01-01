// The game's sound, explored on the REAL code (docs/AUDIO.md « Preuves », 23 Dec 2026): the engine (audio/engine.ts), its mixer
// (mixer.ts), the director (director.ts), the alarms' desk and board (alarmdesk.ts, alarms.ts), the console (console.ts), the voices
// (voice.ts) and the onboard computer's sound (obc/runtime.ts), over a Web Audio graph that makes no sound (fake-audio.ts). Every
// sequence of what a player and a flight do to it — the mute, the volumes, the solo, the music, the pause, the craft changed or left,
// an engine, a gun, a radio line, an alarm of each kind, « Silence » —, up to the depth, judged after each action and once the frames
// have run on. The state's invariants are src/verify/sound-invariants.ts (SND-2, 3, 5); here, those that need the graph or the story:
//   SND-1  one way out: every source reaches the output through the master and one channel, never around them;
//   SND-4  no alarm is lost or left ringing: the condition holds ⇔ it is written; the gravest not silenced is the one heard; a one-shot
//          is written the time to read it, heard once;
//   SND-6  nothing is stuck: a continuous voice is on while its cause holds, let go when it is over — told or not;
//   SND-7  bounded: the sources alive, the nodes a frame makes; muted, nothing more is started and the audio thread sleeps.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import type { CraftVoice } from "../../src/a320/sound/types";
import type { AlarmId } from "../../src/audio/alarms";
import type { Settings } from "../../src/settings";
import { soundViolations } from "../../src/verify/sound-invariants";
import { type ExploreSpec, exploreAsync } from "./explorer";
import { type FakeContext, type FakeNode, FakePage } from "./fake-audio";

setDefaultTimeout(480_000);

const realNow = performance.now.bind(performance);
const page = new FakePage();
/** the game's modules, loaded with the page stood in (the engine is made on import) */
let M: Awaited<ReturnType<typeof load>>;
const load = async () => ({
  ...(await import("../../src/audio/engine")),
  ...(await import("../../src/audio/director")),
  ...(await import("../../src/audio/alarmdesk")),
  ...(await import("../../src/audio/alarms")),
  ...(await import("../../src/audio/console")),
  ...(await import("../../src/audio/voice")),
  ...(await import("../../src/audio/voicegroup")),
  ...(await import("../../src/a320/sound/alarms")),
  ...(await import("../../src/obc/runtime")),
  ...(await import("../../src/settings")),
  ...(await import("../../src/fleet")),
});
beforeAll(async () => {
  page.enter();
  M = await load();
});
afterAll(() => page.leave());

type Craft = "ranger" | "f35" | "a320" | null;
type V3 = [number, number, number];
const WORKS = ["arm", "drive", "apu", "vent", "pad", "sparks"] as const;
type Cause = "throttle" | "gun" | "other" | "traffic" | "static" | "rain" | "sea" | "rocket";

interface World {
  s: Settings;
  dir: InstanceType<typeof M.SoundDirector>;
  con: InstanceType<typeof M.SoundConsole>;
  voice: InstanceType<typeof M.Speech>;
  obc: InstanceType<typeof M.ObcRuntime>;
  // ---- the flight, as the game's loop knows it
  craft: Craft;
  live: boolean;
  /** what goes on now */
  on: Record<Cause, boolean>;
  cond: { missile: boolean; ground: boolean; path: boolean; red: boolean; crc: boolean; followed: boolean };
  // ---- the story, kept apart from the code's own books: what must be true is judged by it
  /** when each cause, each condition last held [ms] */
  last: Partial<Record<Cause | AlarmId, number>>;
  /** silenced by the player: since when; let go once the condition has been over long enough */
  hush: Set<AlarmId>;
  /** a red alert acknowledged, as long as it holds */
  acked: boolean;
  /** the one-shots: when they happened, whether silenced */
  once: Map<AlarmId, number>;
  /** when the sound was muted [ms]; null: on */
  mutedAt: number | null;
  startedAtMute: number;
  mic: boolean;
  /** the A320's single chime: its count, the last one that rang from its seat */
  chimes: number;
  rung: number;
}

/** a fault put into the code or its wiring (the positive witnesses), given each world built; null: none */
let fault: ((w: World) => void) | null = null;

const RED = { id: "hull", level: "warning" as const, text: "HULL TEMPERATURE", why: "too hot", todo: "slow down" };

const setup = async (): Promise<World> => {
  page.reset();
  const s = { ...M.defaultSettings(), soundHeadphones: false, haptics: 0 } as Settings;
  // (the game's one engine and one desk, as new — a witness's fault, an own method over the class's, taken away)
  for (const o of [M.sound, M.alarms] as object[])
    for (const k of Object.keys(o)) if (typeof Object.getPrototypeOf(o)[k] === "function") delete (o as Record<string, unknown>)[k];
  Object.assign(M.sound, new M.SoundEngine());
  Object.assign(M.alarms, new M.AlarmDesk());
  M.fleet.active = "ranger";
  const w = {
    s,
    dir: new M.SoundDirector(s),
    con: null as never,
    voice: new M.Speech({
      lang: () => "en",
      volume: () => M.sound.outsideVoice(),
      enabled: () => s.voice && M.sound.outsideVoice() > 0,
      onStart: (l) => {
        if (l.radio) M.sound.radio(true);
        M.sound.duck(true, "voice");
      },
      onEnd: (l) => {
        if (l.radio) M.sound.radio(false);
        M.sound.duck(false, "voice");
      },
    }),
    obc: new M.ObcRuntime(),
    craft: "ranger",
    live: true,
    on: { throttle: false, gun: false, other: false, traffic: false, static: false, rain: false, sea: false, rocket: false },
    cond: { missile: false, ground: false, path: false, red: false, crc: false, followed: false },
    last: {},
    hush: new Set(),
    acked: false,
    once: new Map(),
    mutedAt: null,
    startedAtMute: 0,
    mic: false,
    chimes: 0,
    rung: 0,
  } as World;
  w.con = new M.SoundConsole({
    settings: s,
    changed: () => w.dir.applyMix(),
    engine: M.sound,
    alarms: M.alarms,
    recording: () => "chime.ogg",
  });
  M.sound.onMuted = () => w.voice.cut();
  // (the computer's own sound is off by default: on here, or its path would not be walked)
  (w.obc as unknown as { config: { soundEnabled: boolean } }).config.soundEnabled = true;
  w.obc.audioOut = () => (s.sound ? M.sound.input("beeps") : null);
  // (the first click: the sound may start)
  (M.sound as unknown as { start(): void }).start();
  await flush();
  fault?.(w);
  frames(w, 0.2);
  return w;
};

const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

/** The conditions that hold this frame, as the flight has them (the gravest first is the registry's business). */
const holding = (w: World): AlarmId[] => {
  // (another player's craft followed: none of ours)
  if (!w.craft || w.cond.followed) return [];
  const out: AlarmId[] = [];
  if (w.cond.missile) out.push("missile");
  if (w.craft === "a320") {
    if (w.cond.crc && w.live) out.push("a320-crc");
  } else {
    if (w.cond.path) out.push("collision");
    else if (w.cond.ground) out.push("pull-up");
  }
  if (w.cond.red && !w.acked) out.push("master");
  return out;
};

const CRC: CraftVoice = { id: "alarm/a320-crc/0", url: "crc.ogg", gain: 1, rate: 1, loop: true, where: "inside" } as CraftVoice;

/** The A320's recordings this frame: its engine's, its repeating chime, its single one (once rung). */
const craftVoices = (w: World): CraftVoice[] => [
  { ...CRC, gain: w.cond.crc ? 1 : 0 },
  { ...CRC, id: "hum", gain: 0.3 },
  ...(w.chimes ? [{ ...CRC, id: "alarm/a320-chime/0", loop: false, shot: w.chimes }] : []),
];

/** One pass of the game's loop, as main.ts orders it. */
function frame(w: World, dt: number) {
  page.advance(dt);
  const { sound, alarms } = M;
  const flown = w.craft !== null;
  if (flown) M.fleet.active = w.craft!;
  // (the airport's view, the others in the room: before the flight)
  if (w.on.traffic && w.live) sound.trafficFrame([{ at: [0, 0, 100], n1: 60, rev: 0, vr: 0 }]);
  if (w.on.other) sound.othersFrame({ at: [0, 0, 50], throttle: 1, air: 1 });
  if (w.live) sound.combatFrame(flown && w.on.gun);
  const info = flown
    ? ({
        landed: false,
        sas: false,
        hold: "none",
        auto: "none",
        precision: false,
        path: w.cond.path ? { fate: "horizon" } : null,
        plan: null,
        engine: { fuel: null },
        surface: { alt: 500, vVert: -20, vHor: 200, air: 1.2 },
        air: { inAir: true, q: 20_000, stalled: false, mach: 0.5, heat: 1, g: 1 },
        terrainAhead: w.cond.ground ? 1.5 : Number.POSITIVE_INFINITY,
        accel: 0,
        followed: w.cond.followed,
      } as never)
    : null;
  if (flown) {
    alarms.flight(w.cond.red && !w.cond.followed ? [RED] : []);
    if (w.cond.missile && !w.cond.followed) alarms.raise("missile");
    // (the A320 taken with a chime just rung: heard at its first frame)
    if (w.craft === "a320" && w.live && !w.cond.followed && w.chimes > w.rung) {
      w.once.set("a320-chime", page.now);
      w.rung = w.chimes;
    }
    if (w.craft !== "a320" || w.cond.followed) w.rung = 0;
    if (w.on.static) sound.radioNoise(1);
  } else alarms.noFlight();
  w.s.shipMount = "cockpit";
  w.dir.update(dt, {
    flying: flown,
    live: w.live && flown,
    info,
    status: null,
    fired: { throttle: w.on.throttle ? 0.8 : 0, rcs: 0, rcsSide: 0, turn: 0, yaw: 0, at: page.now },
    rain: w.on.rain && w.live ? 1 : 0,
    // (a wave breaking ahead, the sheet at one's feet: audio/sea-voice.ts)
    sea:
      w.on.sea && w.live
        ? {
            breakers: [{ wave: 1, at: [0, 0, -20] as V3, height: 1.5, strength: 1, since: 1, length: 20 }],
            edge: { at: [2, -1, 0] as V3, speed: 0.3, stone: 0 },
            shore: 3,
            up: 2,
            under: false,
            hs: 1.5,
            wind: 6,
          }
        : null,
    jet: w.craft === "f35" ? { spool: 0.7, thrust: 0.4, ab: 0, fan: 0 } : null,
    craft: w.craft === "a320" ? craftVoices(w) : null,
    // (a launch heard from the ground — controller/launchcine.ts —: a rocket's, the Ranger standing for the Shuttle)
    launch:
      w.on.rocket && w.craft === "ranger"
        ? { dir: [300, 100, 900], dist: 950, srb: 0.6, ssme: 0.5, dop: 0.95, lag: 2.8, aboard: false, water: 0.3, bangs: [] }
        : null,
    // (its machinery with it — shuttle/sound.ts —, seen from beside it)
    ...(w.on.rocket && w.craft === "ranger"
      ? {
          pose: {
            S: [
              [1, 0, 0],
              [0, 1, 0],
              [0, 0, 1],
            ] as [V3, V3, V3],
            t: [12, 0, 20] as V3,
          },
          shuttle: { works: WORKS.map((id) => ({ id, level: 0.8, pitch: 1, at: [0, 4, 0] as V3 })), knocks: [] },
        }
      : {}),
  });
  sound.settle();
  // ---- the story
  const now = page.now;
  for (const id of holding(w)) w.last[id] = now;
  for (const id of w.hush) if (now - (w.last[id] ?? now) > M.REARM_MS) w.hush.delete(id);
  if (!w.cond.red || !flown || w.cond.followed) w.acked = false;
  const c: Record<Cause, boolean> = {
    // (a launch's engines: the rocket's voice, with the launcher's own over it)
    throttle: w.live && w.craft === "ranger" && (w.on.throttle || w.on.rocket),
    gun: w.on.gun && w.live && flown,
    other: w.on.other,
    traffic: w.on.traffic && w.live,
    static: w.on.static && flown,
    rain: w.on.rain && w.live,
    sea: w.on.sea && w.live,
    rocket: w.on.rocket && w.live && w.craft === "ranger",
  };
  for (const k of Object.keys(c) as Cause[]) if (c[k]) w.last[k] = now;
  if (w.s.sound) w.mutedAt = null;
  else if (w.mutedAt === null) {
    w.mutedAt = now;
    w.startedAtMute = ctxOf()?.started ?? 0;
  }
}

function frames(w: World, s: number, dt = 0.1) {
  for (let t = 0; t < s - 1e-9; t += dt) frame(w, dt);
}

const ctxOf = (): FakeContext | null => page.ctxs[page.ctxs.length - 1] ?? null;
const eng = () =>
  M.sound as unknown as {
    busses: Record<string, FakeNode>;
    groups: Record<string, { awake: boolean }>;
    gun: unknown;
    radioHiss: { gain: { goal: number } } | null;
    robotSrc: unknown;
    stream: unknown;
  };

const CHANNEL_OF: Record<string, string> = { rcs: "engine", worldIn: "world" };

/** SND-1, judged once per shape of the graph. */
let graphSeen = { ctx: null as FakeContext | null, version: -1, said: [] as { id: string; why: string }[] };
function graph(ctx: FakeContext) {
  if (graphSeen.ctx === ctx && graphSeen.version === ctx.version) return graphSeen.said;
  const said: { id: string; why: string }[] = [];
  const B = eng().busses;
  const master = new Set([B.master!]);
  const buses = Object.entries(B).filter(([k]) => !["master", "room", "listener"].includes(k));
  const channels = new Set(buses.map(([, n]) => n));
  for (const x of new Set<FakeNode>(ctx.sources)) {
    if (ctx.reach(x, master).has(ctx.destination)) said.push({ id: "SND-1", why: `a ${x.kind} reaches the output around the master` });
    if (ctx.reach(x, channels).has(B.master!)) said.push({ id: "SND-1", why: `a ${x.kind} reaches the master around the channels` });
    const all = ctx.reach(x);
    const through = new Set(buses.filter(([, n]) => all.has(n)).map(([k]) => CHANNEL_OF[k] ?? k));
    if (through.size > 1) said.push({ id: "SND-1", why: `a ${x.kind} goes through ${[...through].join(" and ")}` });
  }
  graphSeen = { ctx, version: ctx.version, said };
  return said;
}

function check(w: World, action: string): { id: string; why: string }[] {
  const { sound, alarms, ALARMS } = M;
  const out: { id: string; why: string }[] = [];
  const bad = (id: string, why: string) => out.push({ id, why });
  const settled = action.endsWith(":settled") || action === "setup";
  const ctx = ctxOf();
  const E = eng();
  const now = page.now;
  if (ctx) out.push(...graph(ctx));
  const F = alarms.frame;
  if (settled)
    out.push(
      ...soundViolations({
        settings: w.s,
        ducks: w.voice.queue.current ? ["voice"] : [],
        solo: w.con.soloed,
        busses: sound.busGoals(),
        running: sound.running,
        tone: sound.alarmNow,
        alarms: F,
        speech: page.utter ? page.utter.volume : null,
      }),
      ...w.con.check().map((v) => ({ id: v.id, why: `(the console's) ${v.why}` })),
    );
  // (at once, not only when settled: the mute, the browser's speech)
  if (!w.s.sound && page.utter) bad("SND-2", "muted, the browser's speech goes on");
  if (!w.s.sound && (E.robotSrc || E.stream)) bad("SND-2", "muted, a voice of ours goes on");
  if (page.utter && Math.abs(page.utter.volume - w.s.soundVolume * w.s.soundVoice) > 1e-6)
    bad("SND-3", `the browser's speech at ${page.utter.volume}, its channel's volume ${w.s.soundVolume * w.s.soundVoice}`);
  if (!settled) return out;

  // ---- SND-4
  const raised = holding(w);
  const shown = new Set(F.shown.map((a) => a.id));
  for (const id of raised) if (!shown.has(id)) bad("SND-4", `${id} holds, not written`);
  const once = [...w.once].filter(([, at]) => now - at < M.EVENT_MS - 1);
  for (const [id] of once) if (!shown.has(id)) bad("SND-4", `${id} has just happened, not written`);
  for (const a of F.shown) if (!raised.includes(a.id) && !once.some(([id]) => id === a.id)) bad("SND-4", `${a.id} written, over`);
  const loud = raised.filter((id) => !w.hush.has(id)).sort((a, b) => ALARMS[a].rank - ALARMS[b].rank)[0] ?? null;
  const live = w.live && w.craft !== null;
  if (!live && F.heard) bad("SND-4", `${F.heard} heard, the time held`);
  if (live && loud) {
    // (a graver one-shot may be heard first, its moment)
    if (F.heard !== loud && !(F.heard && once.some(([id]) => id === F.heard) && ALARMS[F.heard].rank < ALARMS[loud].rank))
      bad("SND-4", `${loud} holds, heard: ${F.heard}`);
  } else if (live && F.heard && !once.some(([id]) => id === F.heard)) bad("SND-4", `${F.heard} heard, silenced or over`);
  if (live && F.heard && once.some(([id]) => id === F.heard) && !raised.includes(F.heard)) {
    const since = now - w.once.get(F.heard)!;
    if (since > 2000 && !loud) bad("SND-4", `${F.heard} still heard ${since} ms after it happened`);
  }
  for (const a of F.shown)
    if (raised.includes(a.id) && a.silenced !== w.hush.has(a.id)) bad("SND-4", `${a.id} written ${a.silenced ? "" : "not "}silenced`);
  const hist = alarms.board.history();
  for (const id of [...raised, ...once.map(([id]) => id)]) if (!hist.some((p) => p.id === id)) bad("SND-4", `${id} not in the history`);
  if (hist.length > M.HISTORY) bad("SND-7", `${hist.length} alarms remembered`);

  // ---- SND-6
  if (ctx && ctx.state === "running" && w.s.sound) {
    const held = (k: Cause) => now - (w.last[k] ?? Number.NEGATIVE_INFINITY);
    const awake = (g: string) => !!E.groups[g]?.awake;
    const GROUP: [Cause, string[]][] = [
      ["throttle", ["rocket", "rocket-grains"]],
      ["other", ["other-engine"]],
      ["traffic", ["traffic-0"]],
      ["rain", ["rain"]],
      ["sea", ["sea"]],
      ["rocket", ["launch", "deluge", ...WORKS.map((x) => `works-${x}`)]],
    ];
    for (const [k, gs] of GROUP)
      for (const g of gs) {
        if (held(k) < 1 && !awake(g)) bad("SND-6", `${k} on, its voice ${g} asleep`);
        if (held(k) > (M.LINGER_S + 1.5) * 1000 && awake(g)) bad("SND-6", `${k} over, its voice ${g} still computed`);
      }
    if (held("gun") < 1 !== !!E.gun && !(held("gun") > 0 && held("gun") < 600))
      bad("SND-6", `the gun ${E.gun ? "roars, not firing" : "fires, silent"}`);
    const hiss = E.radioHiss?.gain.goal ?? 0;
    const lineByRadio = !!w.voice.queue.current?.radio;
    if (hiss > 0 && held("static") > 600 && !lineByRadio) bad("SND-6", "the radio's hiss left on");
    if (held("static") < 1 && !(hiss > 0)) bad("SND-6", "the blackout's static not heard");
    if (awake("jet") && w.craft !== "f35" && now - (w.last.throttle ?? now) > 1e9) bad("SND-6", "the jet's voice without its jet");
  }

  // ---- SND-7
  if (ctx) {
    if (ctx.sources.filter((x) => x.stopAt !== Number.POSITIVE_INFINITY).length > 80) bad("SND-7", `${ctx.sources.length} sources alive`);
    if (w.mutedAt !== null && now - w.mutedAt > 200 && ctx.started > w.startedAtMute) bad("SND-7", "muted, sources go on being started");
    if (w.mutedAt !== null && now - w.mutedAt > 3500 && !w.mic && ctx.state === "running")
      bad("SND-7", "muted, the audio thread still runs");
    if (w.mic && ctx.state !== "running") bad("SND-7", "the microphone's meter asleep");
    if (w.s.sound && ctx.state !== "running") bad("SND-6", "the sound on, the audio thread asleep");
    if (page.ctxs.length > 1) bad("SND-1", `${page.ctxs.length} audio contexts`);
  }
  return out;
}

const cause = (id: Cause) => ({ id, run: (w: World) => void (w.on[id] = !w.on[id]) });
const cond = (id: keyof World["cond"]) => ({ id: `!${id}`, run: (w: World) => void (w.cond[id] = !w.cond[id]) });

const ACTIONS: ExploreSpec<World>["actions"] = [
  { id: "mute", run: (w) => w.con.mute("master") },
  { id: "volume 0", run: (w) => w.con.level("master", w.s.soundVolume ? 0 : 0.7) },
  { id: "mute alerts", run: (w) => w.con.mute("alerts") },
  { id: "mute voice", run: (w) => w.con.mute("voice") },
  { id: "solo world", run: (w) => w.con.solo(w.con.soloed ? null : "world") },
  { id: "music", run: (w) => w.con.music(!w.con.musicOn) },
  { id: "pause", run: (w) => void (w.live = !w.live) },
  {
    id: "next craft",
    run: (w) => {
      w.craft = ({ ranger: "f35", f35: "a320", a320: "ranger" } as const)[w.craft ?? "a320"];
    },
  },
  { id: "leave the craft", run: (w) => void (w.craft = null) },
  cause("throttle"),
  cause("gun"),
  cause("other"),
  cause("traffic"),
  cause("static"),
  cause("rain"),
  cause("sea"),
  cause("rocket"),
  cond("missile"),
  cond("ground"),
  cond("path"),
  cond("red"),
  cond("crc"),
  cond("followed"),
  {
    id: "launch",
    run: (w) => {
      M.alarms.event("launch");
      w.once.set("launch", page.now);
    },
  },
  { id: "chime", run: (w) => void w.chimes++ },
  {
    id: "silence",
    run: (w) => {
      const on = w.con.silence();
      for (const id of on) if (id !== "master" && holding(w).includes(id)) w.hush.add(id);
      w.once.clear();
      if (w.cond.red && !w.cond.followed) w.acked = true;
      void on;
    },
  },
  { id: "radio line", run: (w) => w.voice.say({ text: "Ranger, Houston.", speaker: "mission", priority: 2, radio: true }) },
  { id: "warning said", run: (w) => w.voice.say({ text: "Pull up", speaker: "callout", priority: 0 }) },
  {
    id: "one-shots",
    run: async (w) => {
      // (what is asked of the engine from everywhere: the cues, a strike, thunder, an explosion, a recording, the console's lesson)
      w.dir.cue("sas-on");
      w.dir.cue("click");
      w.dir.thunder(900);
      M.sound.combatCue("explode", { dist: 300 });
      M.sound.boomAt(0.5, 0.08);
      for (const k of ["boosters", "release", "separation", "tank"] as const) M.sound.launchCue(k, 0.7);
      for (const k of ["snare", "latch", "latches", "gear", "locked", "mortar"] as const) M.sound.worksKnock(k, [3, 1, -8]);
      M.sound.playSample("chime.ogg", { bus: "alerts", id: "x" });
      w.con.listen("pull-up");
      w.con.listen("a320-crc");
      void M.sound.playRobot(new Float32Array(3000), 3000, true);
      const chunk = { data: new Uint8Array(8), format: { rate: 3000, channels: 1 } };
      (w.obc as unknown as { playAudioChunk(f: unknown, c: unknown): void }).playAudioChunk(() => new Float32Array(300), chunk);
      await flush();
    },
  },
  {
    id: "microphone",
    run: (w) => {
      w.mic = !w.mic;
      M.sound.hold("players", w.mic);
    },
  },
  { id: "8 s", run: (w) => frames(w, 8, 0.25) },
];

const spec = (depth: number, actions = ACTIONS): ExploreSpec<World> => ({
  setup,
  teardown: (w) => {
    w.voice.stop();
    M.sound.dispose();
  },
  actions,
  key: (w) =>
    [
      w.s.sound ? 1 : 0,
      w.s.soundVolume,
      w.s.soundAlerts,
      w.s.soundVoice,
      w.con.soloed,
      w.s.music ? 1 : 0,
      w.live ? 1 : 0,
      w.craft,
      ...Object.values(w.on).map(Number),
      ...Object.values(w.cond).map(Number),
      [...w.hush].sort(),
      w.acked ? 1 : 0,
      M.alarms.frame.shown.map((a) => a.id),
      M.alarms.frame.heard,
      w.voice.queue.current?.text ?? "",
      w.mic ? 1 : 0,
      M.sound.awake().sort(),
      ctxOf()?.state,
    ].join("|"),
  check,
  settle: (w) => frames(w, 1),
  depth,
});

const say = (cx: { invariant: string; why: string; path: string[]; when: string }[]) =>
  cx.map((c) => `${c.invariant} ${c.why} — ${c.path.join(" → ")} (${c.when})`);

describe("the sound: one mixer, named alarms, nothing stuck (SND-1…7)", () => {
  test("every sequence of the player's and the flight's actions keeps the invariants", async () => {
    const t0 = realNow();
    const r = await exploreAsync(spec(DEPTH));
    console.log(`  ${r.states} states, ${r.transitions} transitions, depth ${DEPTH}, ${((realNow() - t0) / 1000).toFixed(1)} s`);
    expect(r.thrown.map((x) => `${x.path.join(" → ")}: ${x.error}`)).toEqual([]);
    expect(say(r.counterexamples)).toEqual([]);
    expect(r.states).toBeGreaterThan(200);
  });

  // ---- the positive witnesses: a defect of each kind — those the game had, 23 Dec 2026 — put back, and seen
  const by = (...ids: string[]) => ACTIONS.filter((a) => ids.includes(a.id));
  type E = { busses: Record<string, FakeNode>; put(...a: unknown[]): void };
  const FAULTS: { name: string; sees: string; with: string[]; put: (w: World) => void }[] = [
    {
      name: "the onboard computer's sound on a context of its own",
      sees: "SND-1",
      with: ["one-shots"],
      put: (w) => {
        w.obc.audioOut = () => {
          const ctx = new AudioContext();
          return { ctx, bus: ctx.destination };
        };
      },
    },
    {
      name: "a voice sent to the cabin's room around its channel",
      sees: "SND-1",
      with: ["throttle"],
      put: () => {
        const src = ctxOf()!.createBufferSource();
        src.connect((M.sound as unknown as E).busses.room!);
        (src as unknown as { loop: boolean }).loop = true;
        src.start();
      },
    },
    {
      name: "the browser's speech deaf to the mute",
      sees: "SND-2",
      with: ["radio line", "mute"],
      put: () => {
        M.sound.onMuted = null;
      },
    },
    {
      name: "the music switched on, its bus left at 0",
      sees: "SND-3",
      with: ["music"],
      put: () => {
        const S = M.sound;
        const set = S.setMix.bind(S);
        S.setMix = (m, on) => set({ ...m, music: 0 }, on);
      },
    },
    {
      name: "the master warning left ringing once its alert is over",
      sees: "SND-4",
      with: ["!red", "leave the craft"],
      put: () => {
        const D = M.alarms;
        const flight = D.flight.bind(D);
        let rung = false;
        D.flight = (a, ring) => {
          flight(a, ring);
          rung ||= a.length > 0;
          if (rung && !a.length) D.raise("master");
        };
      },
    },
    {
      name: "an alarm heard, nothing written",
      sees: "SND-5",
      with: ["!missile"],
      put: () => {
        const B = M.alarms.board;
        const step = B.step.bind(B);
        B.step = (o) => (B.frame = { ...step(o), shown: [] });
      },
    },
    {
      name: "our own alarms over another player's craft, followed",
      sees: "SND-4",
      with: ["!ground", "!followed"],
      put: (w) => {
        const up = w.dir.update.bind(w.dir);
        w.dir.update = (dt, o) => up(dt, { ...o, info: o.info && { ...o.info, followed: false } });
      },
    },
    {
      name: "a tone of its own, unknown to the board",
      sees: "SND-5",
      with: ["!ground"],
      put: () => {
        const S = M.sound;
        const tone = S.alarmTone.bind(S);
        S.alarmTone = (x) => tone(x ?? "fuel");
      },
    },
    {
      name: "the frame never closed: the voices nobody asks for any more kept",
      sees: "SND-6",
      with: ["other", "gun", "pause", "static", "leave the craft", "8 s"],
      put: () => {
        M.sound.settle = () => {};
      },
    },
    {
      name: "muted, the audio thread kept awake",
      sees: "SND-7",
      with: ["mute", "8 s"],
      put: () => {
        M.sound.hold("forgotten", true);
      },
    },
  ];
  for (const F of FAULTS)
    test(`seen: ${F.name} (${F.sees})`, async () => {
      fault = F.put;
      try {
        const r = await exploreAsync(spec(2, by(...F.with)));
        if (process.env.SOUND_SAY) console.log(F.name, say(r.counterexamples));
        expect(r.counterexamples.map((c) => c.invariant)).toContain(F.sees);
      } finally {
        fault = null;
      }
    });
});
/** (3: every sequence of three actions, ≈ 45 s; the mutation bench runs it at 2) */
const DEPTH = Number(process.env.SOUND_DEPTH ?? 3);
