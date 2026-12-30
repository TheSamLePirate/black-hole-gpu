// The sound engine: everything synthesized with the Web Audio API — but an aircraft's own recordings (the A320's,
// FlightGear's: audio/samples.ts — PLAN-A320 A12), fetched when first heard.
//
//   sources ─┬─ engine, rcs [engines] (the flown craft) ─────────┐
//            ├─ worldIn [world] (wind, ground, others) ──────────┴→ listener (cockpit / outside, air) ─┐
//            ├─ world [world] (thunder, booms, explosions) ──────────────────────────────────────────┤
//            ├─ alerts, beeps (the panel's place) ───────────────────────────────────────────────────┤→ master → limiter → out
//            └─ ambience, ui, voice, music ──────────────────────────────────────────────────────────┘
//   [the channel]: every source is on one channel of the one mixer (audio/mixer.ts), which alone sets the busses' gains — the
//   volumes, the mute, the lowering under a voice. `ctx.destination` has one connection, here.
//   a small procedural room (convolution) gives the beeps and the thrusters the cabin they ring in.
//   the main engine is placed (PLAN-AUDIO S1, audio/space.ts): a panner at its nozzles — equal-power, or HRTF
//   with headphones —, the air's absorption over the distance, its Doppler from a spectator's view.
//   its roar granular (S2, audio/rocket.ts in an AudioWorklet: the exhaust's eddies as grains, the Mach
//   waves' crackle in the air); without worklets, the filtered noises before it.
//
// The context starts on the first user gesture (browsers keep audio off until then) and sleeps
// while the page is hidden.

import { IDENT_HZ, MARKERS, type MarkerKind, morseTimes } from "../game/approach-audio";
import type { CraftVoice } from "../a320/sound/types";
import type { ToneId } from "./alarms";
import { type Channel, CHANNELS, type DuckBy, gainsOf, type Mix, outsideVoice } from "./mixer";
import { CraftVoices, type Ear, SampleBank } from "./samples";
import { VoiceGroup } from "./voicegroup";
import type { FilmTape } from "./film-sound";
import type { LaunchBang } from "../launch/sound";
import type { Knock, WorkId } from "../shuttle/sound";
import type { RotorVoice } from "./drone-voice";
import type { HeliVoice } from "./heli-voice";
import { SEA_BREAKERS, SEA_REF_M, type SeaVoice } from "./sea-voice";
import { airCutoff } from "./space";

export type Cue =
  | "sas-on"
  | "sas-off"
  | "hold"
  | "hold-off"
  | "auto-on"
  | "auto-off"
  | "warp-up"
  | "warp-down"
  | "target"
  | "soi"
  | "node-tick"
  | "node-go"
  | "burn-end"
  | "touchdown"
  | "liftoff"
  | "error"
  | "notify"
  | "precision-on"
  | "precision-off"
  | "mount"
  | "click"
  | "hover"
  | "open"
  | "close"
  | "crash"
  | "arrive"
  | "wormhole"
  | "boom"
  | "dock"
  | "undock"
  | "transonic"
  | "scan-pulse"
  | "scan-on"
  | "scan-off";

export type { Mix } from "./mixer";

/** the busses each channel's gain is set on */
const BUSSES = {
  alerts: ["alerts"],
  voice: ["voice"],
  engines: ["engine", "rcs"],
  world: ["world", "worldIn"],
  ambience: ["ambience"],
  beeps: ["beeps"],
  ui: ["ui"],
  music: ["music"],
} as const satisfies Record<Channel, readonly string[]>;
type Bus = (typeof BUSSES)[Channel][number] | "master" | "room" | "listener";

/** a muted sound sleeps after this [ms]: what was sounding is over, the audio thread stops */
const MUTE_SLEEP_MS = 3000;
/** a continuous voice nothing asked for since [s] lets go (settle) */
const STALE_S = 0.3;

/** An alarm's tone: its notes [Hz, at s, for s, …], repeated every `every` s while asked. Each alarm its own, to be told by ear; a
 *  one-shot's (launch, fuel, fault) is over within audio/alarms.ts ONCE_MS. */
type Note = [freq: number, at: number, dur: number, o: { level: number; type: OscillatorType; to?: number; partial?: number }];
export const TONES: Record<ToneId, { every: number; notes: Note[] }> = {
  // (the RWR's: two tones, fast)
  missile: {
    every: 0.26,
    notes: [
      [1250, 0, 0.09, { level: 0.22, type: "square" }],
      [950, 0.11, 0.09, { level: 0.22, type: "square" }],
    ],
  },
  "pull-up": {
    every: 0.5,
    notes: [
      [950, 0, 0.16, { level: 0.2, type: "square" }],
      [740, 0.2, 0.16, { level: 0.2, type: "square" }],
    ],
  },
  // (a whoop, rising)
  collision: { every: 0.8, notes: [[480, 0, 0.42, { level: 0.2, type: "sawtooth", to: 1150 }]] },
  // (three strokes, a rest)
  master: {
    every: 1.1,
    notes: [0, 0.15, 0.3].map((at): Note => [1047, at, 0.1, { level: 0.18, type: "square" }]),
  },
  terrain: { every: 1.6, notes: [[880, 0, 0.22, { level: 0.14, type: "triangle", partial: 0.1 }]] },
  launch: { every: 6, notes: [0, 0.14, 0.28, 0.42].map((at): Note => [1600, at, 0.07, { level: 0.25, type: "square" }]) },
  // (falling, soft)
  fuel: {
    every: 6,
    notes: [
      [660, 0, 0.16, { level: 0.2, type: "triangle", partial: 0.1 }],
      [440, 0.2, 0.26, { level: 0.2, type: "triangle", partial: 0.1 }],
    ],
  },
  fault: {
    every: 6,
    notes: [
      [185, 0, 0.18, { level: 0.2, type: "square" }],
      [175, 0.2, 0.22, { level: 0.2, type: "square" }],
    ],
  },
};

/** What the thrusters and the cabin are doing now (set every frame by the director). */
export interface EngineState {
  /** main engine throttle actually applied, 0…1 */
  throttle: number;
  /** RCS firing: translation and rotation command magnitudes (0…1), and where it pushes (−1 left … 1 right) */
  rcs: number;
  rcsPan: number;
  /** reaction wheels: angular speed of the ship [rad/s] and its change */
  spin: number;
  torque: number;
  /** the camera hears the ship through its hull — in the cabin or on the structure (true) — or outside */
  inside: boolean;
  /** where the main engine is from the ear (none: straight behind, near) */
  space?: EngineSpace | null;
  /** the attitude thrusters by cluster (S3): each one's place from the ear [m] and how hard it fires 0…1
   *  — none: the single RCS voice, panned to the side that fires */
  rcsClusters?: { pos: [number, number, number]; level: number }[] | null;
  /** the cabin (S4): how the camera hears the ship (the cabin's air, the hull's structure, outside), the
   *  load the crew feels [g], the hull's heating [K/s], where the panel's screens are from the ear */
  hearing?: "cabin" | "hull" | "outside";
  g?: number;
  heating?: number;
  panel?: [number, number, number] | null;
  /** on the ground (S5): each wheel's place from the ear and its load [N], the speed over the ground [m/s],
   *  the brakes 0…1; the wind at the ground [m/s] */
  ground?: { wheels: { pos: [number, number, number]; load: number }[]; speed: number; brake: number } | null;
  groundWind?: number;
  /** a station near (S6: the ISS, the Endurance): where it is from the ear [m], docked to it (its hum
   *  through the structure) */
  station?: { pos: [number, number, number]; dist: number; docked: boolean } | null;
  /** air: density relative to sea level (0: vacuum) and the airspeed [m/s] */
  air: number;
  airspeed: number;
  /** the re-entry's plasma, 0…1 (its roar) */
  plasma?: number;
  /** someone aboard (the ship flown) */
  aboard: boolean;
  /** the simulation runs (paused / warping far: thrusters quiet) */
  live: boolean;
  /** the rain where the view is (PLAN-PLUIE P5: 0 none — or the time paused —, 1 heavy, 1.3 a storm's core) */
  rain?: number;
  /** the sea about the view (audio/sea-voice.ts); null: none near, or the time held */
  sea?: SeaVoice | null;
  /** an aircraft's turbofan (the F-35's — docs/PLAN-F35.md, F6) instead of a rocket: its core's spool 0…1, its
   *  thrust over its full wet thrust 0…1, its afterburner lit 0…1, its lift fan's power 0…1 */
  jet?: { spool: number; thrust: number; ab: number; fan: number } | null;
  /** a fighter's pilot in his mask (the F-35 from its cockpit): his breathing heard at rest too; passed out (G-LOC) */
  mask?: boolean;
  out?: boolean;
  /** the buffet of a wing at high incidence, 0…1 (its rumble through the airframe) */
  buffet?: number;
  /** the craft's voice (PLAN-VAISSEAUX X7 — vessels.ts sound): the main engine's pitch, the thrusters' tone, the
   *  structure's rumble, × the Ranger's */
  voice?: { pitch: number; rcs: number; sub: number } | null;
  /** (PLAN-DRONE-SIM-AAA DS9) the flown drone's rotors (audio/drone-voice.ts): each one's blade tone, motor whine, broadband and
   *  imbalance — the rocket's and the jet's voices silent then */
  drone?: readonly RotorVoice[] | null;
  /** (PLAN-NAVETTE-HELICOPTERES H2) the flown helicopter's rotor, fan and turbines (audio/heli-voice.ts): the rocket's voice silent then */
  heli?: HeliVoice | null;
  /** (PLAN-NAVETTE N6e) a launcher's engines as they reach the ear (launch/sound.ts): its solid boosters' level, the pad's water; the rocket's
   *  own voice (`throttle`, `space`, `voice`) carries the rest */
  launch?: { srb: number; water: number } | null;
  /** (PLAN-NAVETTE N13) the Space Shuttle's machinery at work (shuttle/sound.ts): each one's level 0…1, its motor's speed (1: rated),
   *  its place from the ear [m] */
  works?: { id: WorkId; level: number; pitch: number; pos: [number, number, number] }[] | null;
}

/** Where the main engine is from the ear (audio/space.ts): its place in the listener's frame [m], its
 *  distance, the Doppler factor, the air's low-pass there [Hz]. */
export interface EngineSpace {
  pos: [number, number, number];
  dist: number;
  dop: number;
  cutoff: number;
}

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);

/** An analyser's level now (RMS, dBFS). */
/** each analyser's buffer, kept: a meter read every frame (TARS's orb on the voice bus) makes none (audit TA-24) */
const meterBufs = new WeakMap<AnalyserNode, Float32Array>();
function meterBuf(a: AnalyserNode): Float32Array<ArrayBuffer> {
  let d = meterBufs.get(a);
  if (!d || d.length !== a.fftSize) meterBufs.set(a, (d = new Float32Array(a.fftSize)));
  return d as Float32Array<ArrayBuffer>;
}

function rms(a: AnalyserNode) {
  const d = meterBuf(a);
  a.getFloatTimeDomainData(d);
  let e = 0;
  for (const x of d) e += x * x;
  return 10 * Math.log10(e / d.length + 1e-20);
}

export class SoundEngine {
  ctx: AudioContext | null = null;
  /** a film under capture (PV3, audio/film-sound.ts): the calls a film keeps taped, each against its frame — set by `__bh.film` */
  tape: FilmTape | null = null;
  /** an engine rendering a film's sound on an OfflineAudioContext (audio/film-sound.ts `renderTape`): no gesture waited for, no
   *  page's visibility followed; running whenever it has its context (an offline one is « suspended » at each frame's stop) */
  readonly offline: boolean;
  private given: BaseAudioContext | null = null;
  /** the granular worklet loaded (or given up) */
  private granReady: Promise<void> = Promise.resolve();
  private mix: Mix = {
    master: 0.7,
    alerts: 0.8,
    voice: 0.9,
    engines: 0.9,
    world: 1,
    ambience: 0.5,
    beeps: 0.8,
    ui: 0.4,
    music: 0,
  };
  enabled = true;
  private busses!: Record<Bus, GainNode>;
  /** the parameters' targets last written: a target that has not moved is not written again (`put`) */
  private wrote = new WeakMap<AudioParam, number>();
  /** the automations written so far (the measurements) */
  automations = 0;
  /** the groups of continuous voices, by name: which are awake (the tests, the panel) */
  private groups: Record<string, VoiceGroup> = {};
  /** the panners that stay: their model changed with the headphones */
  private panners = new Set<PannerNode>();
  /** when each continuous voice was last asked for [the audio clock, s]: see settle() */
  private fed: Record<"update" | "other" | "otherDrone" | "otherHeli" | "traffic" | "gun" | "static", number> = {
    update: 0,
    other: 0,
    otherDrone: 0,
    otherHeli: 0,
    traffic: 0,
    gun: 0,
    static: 0,
  };
  /** TARS's voice being said (T5a) */
  private robotSrc: AudioBufferSourceNode | null = null;
  /** TARS's voice cut (a more urgent line) */
  stopRobot() {
    try {
      this.robotSrc?.stop();
    } catch {}
    this.robotSrc = null;
    const st = this.stream;
    this.stream = null;
    st?.stop();
  }
  /** gaps heard in voices played as they come: a part come after the one before had ended (tests: TA-22) */
  voiceGaps = 0;
  /** the voice being played as it comes (playStream), null: none */
  private stream: VoiceStream | null = null;
  /** the radio's hiss under a line said by radio (PLAN-TARS T1), its band; under the line now, and the blackout's static: the
   *  louder of the two is heard */
  private radioHiss: GainNode | null = null;
  private hissLine = 0;
  private hissStatic = 0;
  private listenerLP!: BiquadFilterNode;
  /** the noises, each made when first wanted */
  private noises = new Map<string, AudioBuffer>();
  private get white() {
    return this.noiseOf("white", 2);
  }
  private get brown() {
    return this.noiseOf("brown", 4);
  }
  private get slow() {
    return this.noiseOf("slow", 4);
  }
  private noiseOf(kind: "white" | "brown" | "slow", seconds: number) {
    let b = this.noises.get(kind);
    if (!b) this.noises.set(kind, (b = this.noise(this.ctx!, seconds, kind)));
    return b;
  }
  /** the rocket's structure shaking (its sub), and its filtered noises where the worklet is not to be had */
  private eng: { g: VoiceGroup; sub: GainNode; subOsc: OscillatorNode } | null = null;
  private engNoise: {
    g: VoiceGroup;
    rumble: GainNode;
    rumbleLP: BiquadFilterNode;
    roar: GainNode;
    roarBP: BiquadFilterNode;
    crackle: GainNode;
  } | null = null;
  private rcsV: { g: VoiceGroup; gain: GainNode; bp: BiquadFilterNode; pan: StereoPannerNode } | null = null;
  /** the engine's place: its panner, the air's low-pass after it; its Doppler [cents] */
  private engSpace: { panner: PannerNode; air: BiquadFilterNode; cents: number } | null = null;
  /** headphones: the panners in HRTF (else equal-power) */
  private hrtf = false;
  /** the attitude thrusters' clusters (S3): a hiss and a panner each, its level last frame (the valves) */
  private clusters: { gain: GainNode; panner: PannerNode; was: number }[] = [];
  private clusterG: VoiceGroup | null = null;
  /** the cabin (S4): the hull's resonances on the listener's path, the ventilation's fan, the panel's place
   *  for the beeps; the creaks', the regulator's and the breaths' clocks */
  private cab: {
    eq1: BiquadFilterNode;
    eq2: BiquadFilterNode;
    fan: GainNode;
    beepPan: PannerNode;
    /** where the beeps are placed (the panner's position read back lags: a panner with nothing playing through it
     *  runs no automation — its value stays where it was) */
    beepAt: number[];
    g: number;
    nextHiss: number;
    nextBreath: number;
    breathing: boolean;
  } | null = null;
  /** the granular engine (its worklet loaded), its output's gain; null: the filtered noises */
  private gran: { node: AudioWorkletNode; g: VoiceGroup } | null = null;
  /** its worklet asked for and given up: the noises instead */
  private granLost = false;
  /** the cabin's life support and its reaction wheels; the air past the hull; the entry's shock; a stalling wing's buffet */
  private life: {
    g: VoiceGroup;
    hum: GainNode;
    air: GainNode;
    wheel: GainNode;
    wheelOsc: OscillatorNode;
    wheelOsc2: OscillatorNode;
  } | null = null;
  private wind: { g: VoiceGroup; gain: GainNode; bp: BiquadFilterNode } | null = null;
  private shock: { g: VoiceGroup; roar: GainNode; hiss: GainNode } | null = null;
  private buffet: { g: VoiceGroup; gain: GainNode } | null = null;
  private last: EngineState | null = null;
  /** passed out last frame (G-LOC: a gasp as he comes to) */
  private wasOut = false;
  /** the audio clock at the last update [s] */
  private lastT = 0;
  /** the ground (S5): the rolling's rumble, the tyres' hiss, the brakes' squeal (all at the wheels), the wind
   *  over the ground; each wheel's load last frame (the touchdown's chirps), the runway's joints' distance */
  private gnd: {
    g: VoiceGroup;
    pan: PannerNode;
    roll: GainNode;
    rollLP: BiquadFilterNode;
    hiss: GainNode;
    squeal: GainNode;
  } | null = null;
  private groundWind: { g: VoiceGroup; gain: GainNode } | null = null;
  private wheelLoads: number[] = [];
  private jointDist = 0;
  /** the station's hum (S6): its fans, its pumps, its mains' harmonics — at the station */
  private stn: { g: VoiceGroup; gain: GainNode; pan: PannerNode } | null = null;
  /** the audio clock at the ground's last update [s] */
  private groundT = 0;
  /** the creaks and the breaths played so far (tests) */
  private counts = { creaks: 0, breaths: 0, chirps: 0, joints: 0, docks: 0, booms: 0, transonic: 0, launches: 0, knocks: 0 };
  /** when the thunders scheduled end [the context's s] (thunderAt: a few at once) */
  private thunderEnds: number[] = [];
  /** the alarm's tone now, the audio clock its notes are written to [s], the gate they go through (alarmTone) */
  private alarm: { tone: ToneId | null; next: number; gate: GainNode | null } = { tone: null, next: 0, gate: null };
  /** an aircraft's recorded voices (the A320's — audio/samples.ts): made with their first frame */
  private craft: CraftVoices | null = null;
  /** the recordings for the cues played once (playSample: the ECAM's chimes, the callouts), the ones repeating by id */
  private bank: SampleBank | null = null;
  private samplesOn = new Map<string, () => void>();
  private started = false;
  meter: AnalyserNode | null = null;
  /** each bus metered (S8: the mix's balance, measured) */
  private busMeters: Record<string, AnalyserNode> = {};
  /** the output's two channels, metered apart (tests: a source's side — S1) */
  private sides: [AnalyserNode, AnalyserNode] | null = null;

  /** The output's level now (RMS, dBFS). */
  level() {
    return this.meter ? rms(this.meter) : -Infinity;
  }

  /** Each bus's level now and the output's peak (S8): RMS [dBFS] by bus, the output's peak [dBFS]. */
  /** A bus's spectrum now [dB per bin, 0 … Nyquist] (the measurements' spectrograms — PLAN-TARS T4). */
  busSpectrum(bus: string): number[] | null {
    const a = this.busMeters[bus];
    if (!a) return null;
    const d = new Float32Array(a.frequencyBinCount);
    a.getFloatFrequencyData(d);
    return [...d];
  }

  busLevels() {
    const out: Record<string, number> = {};
    for (const [k, a] of Object.entries(this.busMeters)) out[k] = rms(a);
    let peak = 0;
    if (this.meter) {
      const d = meterBuf(this.meter);
      this.meter.getFloatTimeDomainData(d);
      for (const x of d) peak = Math.max(peak, Math.abs(x));
    }
    out.peak = 20 * Math.log10(peak + 1e-20);
    return out;
  }

  /** Each channel of the mixer's level now, and the output's (RMS, dBFS): the panel's meters. */
  channelLevels(): Mix {
    const out = { master: this.level() } as Mix;
    for (const c of CHANNELS)
      out[c] = Math.max(...BUSSES[c].map((b) => (this.busMeters[b] ? rms(this.busMeters[b]!) : Number.NEGATIVE_INFINITY)));
    return out;
  }

  /** Each output channel's level now (RMS, dBFS): left, right. */
  levels(): [number, number] {
    return this.sides ? [rms(this.sides[0]), rms(this.sides[1])] : [-Infinity, -Infinity];
  }

  constructor(o: { offline?: BaseAudioContext } = {}) {
    this.offline = !!o.offline;
    if (o.offline) {
      this.given = o.offline;
      return;
    }
    const start = () => this.start();
    // (audio may only start from a user gesture)
    for (const ev of ["pointerdown", "keydown", "touchstart"]) addEventListener(ev, start, { capture: true, passive: true });
    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else if (this.wanted) void this.ctx.resume();
    });
  }

  dispose() {
    this.alarmTone(null);
    this.craft?.stop();
    for (const s of this.samplesOn.values()) s();
    if (this.sleepTimer) clearTimeout(this.sleepTimer);
    this.enabled = false;
    if (!this.offline) void this.ctx?.close();
    this.ctx = null;
  }

  /** the mix as set (the player's: its levels 0…1 per bus) */
  mixNow(): Mix {
    return { ...this.mix };
  }

  get running() {
    return this.offline ? !!this.ctx : this.ctx?.state === "running";
  }

  /** An offline engine built on its context, its worklet loaded: ready to take a film's tape (`renderTape`). */
  async ready() {
    this.start();
    await this.granReady;
  }

  /** The mix asked (the player's settings — mixer.ts mixOf —, a film's): the busses' gains follow. Called every frame: only what
   *  changed is written. */
  setMix(m: Partial<Mix>, enabled = this.enabled) {
    Object.assign(this.mix, m);
    if (enabled !== this.enabled) this.setEnabled(enabled);
    this.applyGains();
  }

  /** the gains every bus takes now (the mixer's word: mute, ducks, solo) */
  gains(): Mix {
    return gainsOf(this.mix, { enabled: this.enabled, ducks: this.ducks, solo: this.solo });
  }

  private applyGains() {
    const g = this.gains();
    // (nothing left of the voices — muted, a level at 0, another channel alone —: the browser's own speech, begun, stops too)
    const v = outsideVoice(g);
    const cut = v === 0 && this.outside > 0;
    this.outside = v;
    if (cut) this.onMuted?.();
    if (!this.ctx || !this.busses) return;
    this.put(this.busses.master.gain, g.master, 0.05);
    for (const c of CHANNELS) for (const b of BUSSES[c]) this.put(this.busses[b].gain, g[c], 0.05);
  }

  /** The sound on or off. Off: silent at once (the master), what was being said or played stopped; the whole graph asleep a few
   *  seconds later, unless someone still listens through it (hold). */
  private setEnabled(on: boolean) {
    this.enabled = on;
    if (on) {
      // (first switched on by a key or a click: that gesture may start it)
      if (!this.started && this.gesture) this.start();
      else if (this.ctx && !this.pageHidden) void this.ctx.resume();
      return;
    }
    this.stopRobot();
    for (const stop of [...this.samplesOn.values()]) stop();
    this.alarmTone(null);
    this.sleepSoon();
  }

  /** the voices have just been made silent: what speaks outside the graph (the browser's) stops too */
  onMuted: (() => void) | null = null;
  private outside = 0;

  private sleepTimer: ReturnType<typeof setTimeout> | null = null;
  private sleepSoon() {
    if (this.offline || this.sleepTimer) return;
    this.sleepTimer = setTimeout(() => {
      this.sleepTimer = null;
      if (!this.wanted) void this.ctx?.suspend();
    }, MUTE_SLEEP_MS);
  }

  /** who needs the graph running though it is muted (the microphone's level read through it) */
  private holders = new Set<string>();
  hold(who: string, on: boolean) {
    if (on === this.holders.has(who)) return;
    if (on) {
      this.holders.add(who);
      if (this.ctx && !this.pageHidden) void this.ctx.resume();
    } else {
      this.holders.delete(who);
      if (!this.enabled) this.sleepSoon();
    }
  }
  /** the graph is to run: heard, or held */
  private get wanted() {
    return this.enabled || this.holders.size > 0;
  }
  private get pageHidden() {
    return typeof document !== "undefined" && document.hidden;
  }

  /** the only channel heard (the panel's « solo »: which sound is that?), null: all */
  private solo: Channel | null = null;
  setSolo(c: Channel | null) {
    this.solo = c;
    this.applyGains();
  }
  get soloed() {
    return this.solo;
  }

  /** The volume of a voice the browser says itself (Web Speech: no graph can carry it): the voice channel's, 0 when muted. */
  outsideVoice() {
    return outsideVoice(this.gains());
  }

  /** A way in for a sound made elsewhere (the players' voices, the onboard computer's): its channel's bus, and a silent sink for
   *  what must reach the output to run without being heard (a microphone's meter); null before the first gesture. */
  input(channel: Channel): { ctx: AudioContext; bus: GainNode; silent: GainNode } | null {
    this.start(true);
    if (!this.ctx || !this.busses) return null;
    if (!this.silent) {
      this.silent = new GainNode(this.ctx, { gain: 0 });
      this.silent.connect(this.busses.master);
    }
    return { ctx: this.ctx, bus: this.busses[BUSSES[channel][0]], silent: this.silent };
  }
  private silent: GainNode | null = null;

  /** The players' voices (docs/PLAN-RESEAU.md R2). */
  voiceInput() {
    return this.input("voice");
  }

  /** The gain each bus is going to (the invariants: src/verify/sound-invariants.ts); null before the first gesture. */
  busGoals(): Record<string, number> | null {
    if (!this.ctx || !this.busses) return null;
    return Object.fromEntries(Object.entries(this.busses).map(([k, n]) => [k, this.wrote.get(n.gain) ?? n.gain.value]));
  }
  /** who speaks now: what lowers the rest */
  get ducking(): DuckBy[] {
    return [...this.ducks];
  }

  /** A parameter eased to a target — written only when the target moved (0.1 %): a still flight writes nothing. `idle`: nothing
   *  plugged into its node — the audio thread does not run it, an easing would wait in its queue with all those before —: set. */
  private put(p: AudioParam, v: number, tau: number, idle = false) {
    if (!Number.isFinite(v)) return;
    const was = this.wrote.get(p);
    if (was !== undefined && Math.abs(v - was) <= 1e-3 * Math.max(Math.abs(was), 1e-3)) return;
    this.wrote.set(p, v);
    this.automations++;
    // (within the parameter's range: a filter's frequency tops at the device's Nyquist — 12 kHz on a 24 kHz output, a Bluetooth
    // headset's —, 20 kHz past it warned every frame)
    const to = Math.min(Math.max(v, p.minValue), p.maxValue);
    if (idle) {
      p.cancelScheduledValues(0);
      p.value = to;
    } else p.setTargetAtTime(to, this.ctx!.currentTime, tau);
  }

  /** No group of voices plugged into this bus: only a one-shot could still go through it. */
  private idle(bus: AudioNode): boolean {
    for (const k in this.groups) {
      const g = this.groups[k]!;
      if (g.awake && g.to === bus) return false;
    }
    return true;
  }

  /** who lowers the rest now (mixer.ts DUCK) */
  private ducks = new Set<DuckBy>();

  /** Someone speaking: the engines, the ambience and the score lowered under him; or back. By who: a room player's voice
   *  ("players") and a line said — TARS, the callouts, the radio — ("voice") −8 dB; the pilot speaking to TARS ("ear")
   *  −14 dB. The lowest holds while several speak. (Before 13 Nov 2026 only a player's voice lowered anything: TARS was
   *  covered by full power — audit 2026-11-10, TA-13.) */
  duck(on: boolean, by: DuckBy = "players") {
    if (on === this.ducks.has(by)) return;
    if (on) this.ducks.add(by);
    else this.ducks.delete(by);
    this.applyGains();
  }

  /** Headphones (the panners in HRTF: sources ahead, behind, above) or speakers (equal-power). */
  setHeadphones(on: boolean) {
    if (on === this.hrtf) return;
    this.hrtf = on;
    for (const p of this.panners) p.panningModel = on ? "HRTF" : "equalpower";
  }

  /** A panner that stays (followed by setHeadphones). */
  private panner(o: PannerOptions) {
    const p = new PannerNode(this.ctx!, {
      panningModel: this.hrtf ? "HRTF" : "equalpower",
      distanceModel: "inverse",
      rolloffFactor: 1,
      ...o,
    });
    this.panners.add(p);
    return p;
  }

  /** A group of voices on a bus, asleep until heard. */
  private group(name: string, to: AudioNode) {
    return (this.groups[name] = new VoiceGroup(this.ctx!, to));
  }

  /** The groups awake now (computed by the audio thread). */
  awake(): string[] {
    return Object.keys(this.groups).filter((k) => this.groups[k]!.awake);
  }

  /** Where the engine's panner is now, its model (tests: S1). */
  spaceState() {
    const p = this.engSpace?.panner;
    return p
      ? {
          x: p.positionX.value,
          y: p.positionY.value,
          z: p.positionZ.value,
          model: p.panningModel,
          cutoff: this.engSpace!.air.frequency.value,
          cents: this.engSpace!.cents,
          engine: this.gran ? "granular" : "noise",
          // (the rain's voices — P5 —: their gains now)
          rain: this.rainV ? Object.fromEntries(Object.entries(this.rainV).map(([k, g]) => [k, g.gain.value])) : null,
          cabin: this.cab
            ? {
                hull: this.cab.eq1.gain.value,
                fan: this.cab.fan.gain.value,
                breathing: this.cab.breathing,
                ...this.counts,
                roll: this.gnd?.roll.gain.value ?? 0,
                squeal: this.gnd?.squeal.gain.value ?? 0,
                wind: this.groundWind?.gain.gain.value ?? 0,
                plasma: { roar: this.shock?.roar.gain.value ?? 0, hiss: this.shock?.hiss.gain.value ?? 0 },
                station: this.stn
                  ? { g: this.stn.gain.gain.value, x: this.stn.pan.positionX.value, z: this.stn.pan.positionZ.value }
                  : null,
                g: this.cab.g,
                beep: [...this.cab.beepAt],
              }
            : null,
          // (an aircraft's recorded voices — A12 —: how many play, their gains wanted, the one-shots lately)
          craft: this.craft?.state() ?? null,
          clusters: this.clusters.map((c) => ({
            x: c.panner.positionX.value,
            y: c.panner.positionY.value,
            z: c.panner.positionZ.value,
            g: c.gain.gain.value,
          })),
        }
      : null;
  }

  /** the page has had a click or a key: the sound may start */
  private gesture = false;

  /** Starts the sound (a gesture's: the listeners of the constructor). Muted, nothing is built — unless it is `needed` (input). */
  private start(needed = false) {
    this.gesture = true;
    if (!this.started && !this.enabled && !needed) return;
    if (this.started) {
      // (suspended — a hidden tab —, or "interrupted": Safari's, a call or another app's audio took it — started again; before
      // 13 Nov 2026 an interrupted context stayed silent, audit TA-24)
      const st = this.ctx?.state as string | undefined;
      if ((st === "suspended" || st === "interrupted") && this.enabled && !document.hidden) void this.ctx!.resume();
      return;
    }
    this.started = true;
    // (an offline engine's context the one it was given: the BaseAudioContext's nodes alone are used past here)
    const ctx = (this.given ?? new AudioContext({ latencyHint: "interactive" })) as AudioContext;
    this.ctx = ctx;
    const gain = (v: number) => {
      const n = ctx.createGain();
      n.gain.value = v;
      return n;
    };
    // master → a gentle bus compressor → a limiter → out
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -18;
    glue.ratio.value = 3;
    glue.attack.value = 0.01;
    glue.release.value = 0.25;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -3;
    limit.knee.value = 0;
    limit.ratio.value = 20;
    limit.attack.value = 0.002;
    limit.release.value = 0.1;
    const mix = this.gains();
    const master = gain(mix.master);
    master.connect(glue).connect(limit).connect(ctx.destination);
    // (a meter on the output: tests, and the level shown in the settings)
    this.meter = ctx.createAnalyser();
    this.meter.fftSize = 2048;
    limit.connect(this.meter);
    const split = ctx.createChannelSplitter(2);
    limit.connect(split);
    this.sides = [ctx.createAnalyser(), ctx.createAnalyser()];
    this.sides.forEach((a, k) => {
      a.fftSize = 2048;
      split.connect(a, k);
    });

    // the cabin: a short procedural room
    const room = gain(0.22);
    const conv = ctx.createConvolver();
    conv.buffer = this.roomIR(ctx, 0.55);
    room.connect(conv).connect(master);

    // what the camera hears of the ship: through the hull (inside) or through the air (outside)
    const listener = gain(1);
    this.listenerLP = ctx.createBiquadFilter();
    this.listenerLP.type = "lowpass";
    this.listenerLP.frequency.value = 2400;
    this.listenerLP.Q.value = 0.5;
    // (the hull's own modes: what its structure carries rings at them — S4)
    const eq1 = new BiquadFilterNode(ctx, { type: "peaking", frequency: 85, Q: 2, gain: 0 });
    const eq2 = new BiquadFilterNode(ctx, { type: "peaking", frequency: 170, Q: 3, gain: 0 });
    listener.connect(this.listenerLP).connect(eq1).connect(eq2).connect(master);
    eq2.connect(room);

    // the flight computer's beeps: from the panel's screens in the cabin (S4), ahead elsewhere
    const beeps = gain(mix.beeps);
    const alerts = gain(mix.alerts);
    const beepPan = new PannerNode(ctx, {
      panningModel: "equalpower",
      distanceModel: "inverse",
      refDistance: 1,
      rolloffFactor: 0.3,
      positionZ: -1,
    });
    beeps.connect(beepPan).connect(master);
    alerts.connect(beepPan);
    beepPan.connect(room);
    const engine = gain(mix.engines);
    // (always two channels into its panner: a mono input comes out 3 dB lower on each side, and whether the bus is mono depended on
    // which voices were awake — the rocket's level fell as the others were put to sleep; measured, 23 Dec 2026)
    engine.channelCount = 2;
    engine.channelCountMode = "explicit";
    // (the engine placed: a panner at its nozzles, the air's absorption after it — S1)
    const panner = this.panner({ refDistance: 10, maxDistance: 1e5, positionZ: 8 });
    const airLP = ctx.createBiquadFilter();
    airLP.type = "lowpass";
    airLP.frequency.value = 20000;
    airLP.Q.value = 0.5;
    engine.connect(panner).connect(airLP).connect(listener);
    this.engSpace = { panner, air: airLP, cents: 0 };
    const rcs = gain(mix.engines);
    rcs.connect(listener);
    // (the world: what reaches the ear through the hull or the air, and what is heard anywhere — thunder, a boom)
    const world = gain(mix.world);
    world.connect(master);
    const worldIn = gain(mix.world);
    worldIn.connect(listener);
    const ambience = gain(mix.ambience);
    ambience.connect(master);
    const ui = gain(mix.ui);
    ui.connect(master);
    // (the voices: TARS's, the radio's frame — not through the hull: heard as a headset hears them)
    const voice = gain(mix.voice);
    voice.connect(master);
    // (the score: straight to the master — music is not in the cabin)
    const music = gain(mix.music);
    music.connect(master);
    this.busses = { master, alerts, beeps, engine, rcs, world, worldIn, ambience, ui, room, listener, voice, music };
    for (const [k, n] of Object.entries({
      alerts,
      beeps,
      engine,
      rcs,
      world,
      worldIn,
      ambience,
      ui,
      listener: eq2,
      voice,
      music,
      master,
    })) {
      const a = ctx.createAnalyser();
      a.fftSize = 2048;
      n.connect(a);
      this.busMeters[k] = a;
    }
    // the ventilation's fan: its blades' tone and a hiss of air (S4) — inside only
    const fan = gain(0);
    fan.connect(this.group("fan", ambience).out);
    const fanLP = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 900 });
    for (const [f, a] of [
      [147, 1],
      [294, 0.45],
      [441, 0.2],
    ] as const) {
      const o = new OscillatorNode(ctx, { type: "triangle", frequency: f * (1 + (Math.random() - 0.5) * 0.01) });
      const og = gain(a);
      o.connect(og).connect(fanLP);
      o.start();
    }
    fanLP.connect(fan);
    this.cab = { eq1, eq2, fan, beepPan, beepAt: [0, 0, -1], g: 1, nextHiss: 0, nextBreath: 0, breathing: false };
    // (every other voice is made when it is first heard — a jet's in a jet, the rain's in the rain —: the first click does not
    // pay for them all)
    this.granReady = this.buildGranular();
    // (muted, but needed by a microphone: the graph stays silent, then sleeps when let go)
    if (!this.wanted) this.sleepSoon();
    if (this.last) this.follow(this.last);
  }

  // ------------------------------------------------------------------------------ sources
  private noise(ctx: AudioContext, seconds: number, kind: "white" | "brown" | "slow") {
    const n = Math.floor(ctx.sampleRate * seconds);
    const step = Math.floor(ctx.sampleRate * 0.04);
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let b = 0,
        s = 0,
        left = 0,
        target = 0;
      for (let i = 0; i < n; i++) {
        if (kind === "white") d[i] = Math.random() * 2 - 1;
        else if (kind === "brown") {
          b = (b + 0.02 * (Math.random() * 2 - 1)) / 1.02;
          d[i] = b * 3.5;
        } else {
          // a random walk between random levels every ~40 ms: the flicker of a flame
          if (left-- <= 0) {
            left = step - 1;
            target = Math.random() * 2 - 1;
          }
          s += (target - s) * 0.002;
          d[i] = s;
        }
      }
      // (a seamless loop: fade the ends into each other)
      const f = Math.floor(ctx.sampleRate * 0.05);
      for (let i = 0; i < f; i++) {
        const k = i / f;
        d[i] = d[i]! * k + d[n - f + i]! * (1 - k);
      }
    }
    return buf;
  }

  /** A looped noise, started somewhere in it. */
  private loop(buf: AudioBuffer, rate = 1) {
    const src = this.ctx!.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = rate;
    src.loopEnd = buf.duration - 0.05;
    src.start(0, Math.random() * (buf.duration - 0.1));
    return src;
  }

  /** A room's impulse response: decaying noise, darker as it fades. */
  private roomIR(ctx: AudioContext, seconds: number) {
    const n = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const a = 1 - t * 0.9;
        lp += (Math.random() * 2 - 1 - lp) * a;
        d[i] = lp * (1 - t) ** 3.2 * (i < 40 ? i / 40 : 1);
      }
    }
    return buf;
  }

  /** The rocket's structure shaking: its sub. */
  private buildEngine() {
    const ctx = this.ctx!;
    const g = this.group("rocket", this.busses.engine);
    const sub = ctx.createGain();
    sub.gain.value = 0;
    const subOsc = ctx.createOscillator();
    subOsc.type = "sine";
    subOsc.frequency.value = 42;
    const subMod = ctx.createGain();
    subMod.gain.value = 3;
    this.loop(this.slow, 0.6).connect(subMod).connect(subOsc.frequency);
    subOsc.connect(sub).connect(g.out);
    subOsc.start();
    g.detune.push(subOsc.detune);
    return { g, sub, subOsc };
  }

  /** A launcher's boosters (PLAN-NAVETTE N6e): the ground shaking under them, their roar's body, the crackle — a second granular synth, an
   *  octave down: big shocks, far between —, and the water thrown on the pad. */
  private launchV: {
    g: VoiceGroup;
    quake: GainNode;
    roar: GainNode;
    crackle: { node: AudioWorkletNode; gain: GainNode } | null;
    wg: VoiceGroup;
    water: GainNode;
  } | null = null;
  private buildLaunch() {
    const ctx = this.ctx!;
    const g = this.group("launch", this.busses.engine);
    const slow = (rate: number, depth: number) => {
      const a = new GainNode(ctx, { gain: 1 });
      this.loop(this.slow, rate)
        .connect(new GainNode(ctx, { gain: depth }))
        .connect(a.gain);
      return a;
    };
    const quake = new GainNode(ctx, { gain: 0 });
    const low = this.loop(this.brown, 0.55);
    low
      .connect(new BiquadFilterNode(ctx, { type: "lowpass", frequency: 74, Q: 1.1 }))
      .connect(slow(5.5, 0.45))
      .connect(quake)
      .connect(g.out);
    const roar = new GainNode(ctx, { gain: 0 });
    const mid = this.loop(this.brown, 1.4);
    mid
      .connect(new BiquadFilterNode(ctx, { type: "bandpass", frequency: 210, Q: 0.45 }))
      .connect(slow(9, 0.55))
      .connect(roar)
      .connect(g.out);
    g.detune.push(low.detune, mid.detune);
    let crackle = null;
    if (this.gran) {
      const node = new AudioWorkletNode(ctx, "kerr-rocket", { numberOfInputs: 0, outputChannelCount: [1] });
      const gain = new GainNode(ctx, { gain: 0 });
      node.connect(gain).connect(g.out);
      crackle = { node, gain };
    }
    const wg = this.group("deluge", this.busses.worldIn);
    const water = new GainNode(ctx, { gain: 0 });
    this.loop(this.white, 0.8)
      .connect(new BiquadFilterNode(ctx, { type: "bandpass", frequency: 1300, Q: 0.35 }))
      .connect(water)
      .connect(wg.out);
    return { g, quake, roar, crackle, wg, water };
  }

  /** What bangs once in a launch, as it reaches the ear: the boosters lit, the bolts, the boosters let go, the tank. */
  launchCue(kind: LaunchBang, level: number) {
    this.tape?.rec("launchCue", [kind, level]);
    if (!this.running || !this.enabled) return;
    const k = clamp(level);
    const B = (at: number, amp: number, f: number, dur: number, q = 0.6) => this.burst(this.busses.world, amp * k, f, dur, q, at);
    if (kind === "boosters") {
      B(0, 0.95, 48, 2.6, 0.5);
      B(0.02, 0.6, 320, 0.9, 0.5);
      B(0.05, 0.35, 1500, 0.3);
    } else if (kind === "release") for (let i = 0; i < 4; i++) B(0.012 * i, 0.4, 2100, 0.06, 0.8);
    else if (kind === "separation") {
      B(0, 0.9, 70, 0.9);
      B(0, 0.6, 1900, 0.09);
      B(0.03, 0.5, 520, 0.95, 0.4);
    } else {
      B(0, 0.6, 85, 0.5, 1.2);
      B(0.02, 0.25, 1700, 0.07);
    }
    this.counts.launches++;
  }

  /** The rocket's roar and rumble in filtered noises: where the granular worklet is not to be had. */
  private buildEngineNoise() {
    const ctx = this.ctx!;
    const g = this.group("rocket-noise", this.busses.engine);
    // rumble: brown noise, low-passed — the body of the burn
    const rumble = ctx.createGain();
    rumble.gain.value = 0;
    const rumbleLP = ctx.createBiquadFilter();
    rumbleLP.type = "lowpass";
    rumbleLP.frequency.value = 120;
    rumbleLP.Q.value = 0.8;
    const rumbleSrc = this.loop(this.brown, 0.8);
    rumbleSrc.connect(rumbleLP).connect(rumble).connect(g.out);
    // roar: white noise, band-passed — the jet's hiss, brighter with the throttle
    const roar = ctx.createGain();
    roar.gain.value = 0;
    const roarBP = ctx.createBiquadFilter();
    roarBP.type = "bandpass";
    roarBP.frequency.value = 500;
    roarBP.Q.value = 0.6;
    // (a flickering flame: the roar's level modulated by a slow random signal)
    const crackle = ctx.createGain();
    crackle.gain.value = 0;
    const flick = this.loop(this.slow, 1.7);
    flick.connect(crackle);
    const roarAmp = ctx.createGain();
    roarAmp.gain.value = 1;
    crackle.connect(roarAmp.gain);
    const roarSrc = this.loop(this.white);
    roarSrc.connect(roarBP).connect(roarAmp).connect(roar).connect(g.out);
    g.detune.push(rumbleSrc.detune, roarSrc.detune);
    return { g, rumble, rumbleLP, roar, roarBP, crackle };
  }

  /**
   * An aircraft's turbofan (the F-35's F135 — PLAN-F35 F6), its voices into the engine's bus (placed, its Doppler):
   * the compressor's whine — the fan's blades passing, a chord of its stages rising with the spool —, the exhaust's
   * roar (the jet's mixing: broadband, its colour with the thrust), its rumble low; the afterburner's tearing
   * crackle and its pressure; the lift fan's own roar and its blade tone.
   */
  private jetV: {
    g: VoiceGroup;
    whine: GainNode;
    whineOsc: OscillatorNode[];
    whineBP: BiquadFilterNode;
    roar: GainNode;
    roarLP: BiquadFilterNode;
    low: GainNode;
    lowLP: BiquadFilterNode;
    ab: GainNode;
    abAmp: GainNode;
    fan: GainNode;
    fanOsc: OscillatorNode;
  } | null = null;
  private buildJet() {
    const ctx = this.ctx!;
    const grp = this.group("jet", this.busses.engine);
    const bus = grp.out;
    const whine = ctx.createGain();
    whine.gain.value = 0;
    const whineBP = ctx.createBiquadFilter();
    whineBP.type = "bandpass";
    whineBP.frequency.value = 2600;
    whineBP.Q.value = 2.5;
    const whineOsc = [1, 1.48, 2.02, 3.1].map((k, i) => {
      const o = ctx.createOscillator();
      o.type = i === 0 ? "sawtooth" : "triangle";
      o.frequency.value = 900 * k;
      const g = ctx.createGain();
      g.gain.value = [0.5, 0.3, 0.2, 0.12][i]!;
      o.connect(g).connect(whineBP);
      o.start();
      return o;
    });
    whineBP.connect(whine).connect(bus);
    const roar = ctx.createGain();
    roar.gain.value = 0;
    const roarLP = ctx.createBiquadFilter();
    roarLP.type = "lowpass";
    roarLP.frequency.value = 900;
    roarLP.Q.value = 0.4;
    const roarSrc = this.loop(this.white, 1.13);
    roarSrc.connect(roarLP).connect(roar).connect(bus);
    const low = ctx.createGain();
    low.gain.value = 0;
    const lowLP = ctx.createBiquadFilter();
    lowLP.type = "lowpass";
    lowLP.frequency.value = 140;
    const lowSrc = this.loop(this.brown, 0.71);
    lowSrc.connect(lowLP).connect(low).connect(bus);
    // (the afterburner: brown noise torn by a fast random amplitude — its crackle —, low and wide)
    const ab = ctx.createGain();
    ab.gain.value = 0;
    const abAmp = ctx.createGain();
    abAmp.gain.value = 0.6;
    const tear = ctx.createGain();
    tear.gain.value = 0.9;
    this.loop(this.slow, 14).connect(tear).connect(abAmp.gain);
    const abLP = ctx.createBiquadFilter();
    abLP.type = "lowpass";
    abLP.frequency.value = 700;
    const abSrc = this.loop(this.brown, 1.37);
    abSrc.connect(abLP).connect(abAmp).connect(ab).connect(bus);
    // (the lift fan: a broad roar and its blades' tone)
    const fan = ctx.createGain();
    fan.gain.value = 0;
    const fanBP = ctx.createBiquadFilter();
    fanBP.type = "bandpass";
    fanBP.frequency.value = 420;
    fanBP.Q.value = 0.7;
    this.loop(this.white, 0.87).connect(fanBP).connect(fan);
    const fanOsc = ctx.createOscillator();
    fanOsc.type = "sawtooth";
    fanOsc.frequency.value = 320;
    const fanTone = ctx.createGain();
    fanTone.gain.value = 0.08;
    fanOsc.connect(fanTone).connect(fan);
    fanOsc.start();
    fan.connect(bus);
    grp.detune.push(...whineOsc.map((o) => o.detune), roarSrc.detune, lowSrc.detune, abSrc.detune, fanOsc.detune);
    return { g: grp, whine, whineOsc, whineBP, roar, roarLP, low, lowLP, ab, abAmp, fan, fanOsc };
  }

  /**
   * (DS9) The flown drone's four rotors, into the engine's bus (placed: the drone where it is from the ear, its Doppler): each its
   * blades' tone (a sawtooth at the blade-passing frequency, its harmonics softened by a low-pass at four times it), its motor's
   * whine (a square at the windings' switching, band-passed), its broadband (noise band-passed about 2.5 × the blade rate), and an
   * imbalance's beat (a gain swung once a turn by a sine). audio/drone-voice.ts sets them every frame.
   */
  private droneV: { g: VoiceGroup; rotors: RotorNodes[] } | null = null;
  private buildDrone() {
    const g = this.group("drone", this.busses.engine);
    const rotors = this.rotorNodes(g.out);
    g.detune.push(...rotors.flatMap((r) => [r.toneOsc.detune, r.whineOsc.detune]));
    return { g, rotors };
  }

  /**
   * The flown helicopter (audio/heli-voice.ts), into the engine's bus (placed, its Doppler): the blades' beat — a pulse at their passing
   * (a wave of twenty harmonics), its slap the same pulse left bright —, the wash — noise breathing with the beat —, the shrouded fan's
   * whine, the turbines'.
   */
  private heliV: ReturnType<SoundEngine["buildHeli"]> | null = null;
  private buildHeli(g = this.group("heli", this.busses.engine), out: AudioNode = g.out) {
    const ctx = this.ctx!;
    const gain = (v: number, to: AudioNode) => {
      const n = ctx.createGain();
      n.gain.value = v;
      n.connect(to);
      return n;
    };
    const filter = (type: BiquadFilterType, f: number, Q: number, to: AudioNode) => {
      const n = ctx.createBiquadFilter();
      n.type = type;
      n.frequency.value = f;
      n.Q.value = Q;
      n.connect(to);
      return n;
    };
    // (a pulse a blade: every harmonic in step, each a little weaker)
    const N = 32;
    const re = new Float32Array(N + 1),
      im = new Float32Array(N + 1);
    for (let k = 1; k <= N; k++) re[k] = Math.exp(-k / 11);
    const pulse = ctx.createOscillator();
    pulse.setPeriodicWave(ctx.createPeriodicWave(re, im));
    pulse.frequency.value = 32;
    const beat = gain(0, out);
    pulse.connect(filter("lowpass", 190, 0.7, beat));
    const slap = gain(0, out);
    pulse.connect(filter("bandpass", 420, 0.6, slap));
    const wash = gain(0, out);
    // (the breath: its level swung by the beat)
    const breath = gain(0.6, wash);
    const swing = ctx.createGain();
    swing.gain.value = 0.55;
    swing.connect(breath.gain);
    pulse.connect(filter("lowpass", 70, 0.5, swing));
    const washBP = filter("bandpass", 480, 0.45, breath);
    this.loop(this.white, 0.93).connect(washBP);
    pulse.start();
    const tone = (type: OscillatorType, f: number, to: AudioNode, level: number) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.connect(gain(level, to));
      o.start();
      return o;
    };
    const fan = gain(0, out);
    const fanBP = filter("lowpass", 1900, 0.5, fan);
    const fanOsc = [tone("sawtooth", 600, fanBP, 0.5), tone("sawtooth", 606, fanBP, 0.4)];
    const turbine = gain(0, out);
    const turbBP = filter("bandpass", 3000, 1.6, turbine);
    // (two engines never quite in step)
    const turbOsc = [tone("triangle", 3000, turbBP, 0.6), tone("triangle", 3037, turbBP, 0.6)];
    this.loop(this.white, 1.1).connect(gain(0.12, turbBP));
    g.detune.push(pulse.detune, ...fanOsc.map((o) => o.detune), ...turbOsc.map((o) => o.detune));
    return { g, pulse, beat, slap, wash, washBP, fan, fanOsc, turbine, turbBP, turbOsc };
  }
  /** A helicopter's voice this frame, `on` its loudness (0: let down), heard from its seats (`inside`) or not. */
  private voiceHeli(HV: ReturnType<SoundEngine["buildHeli"]>, hv: HeliVoice | null, on: number, inside: boolean) {
    const set = (p: AudioParam, v: number, tau: number) => this.put(p, v, tau);
    // (from the seats: the hull and the headset between — the beat felt, the whines dulled)
    const k = inside ? 0.55 : 1;
    if (hv) {
      if (hv.beatHz > 0.5) set(HV.pulse.frequency, hv.beatHz, 0.05);
      HV.fanOsc.forEach((o, i) => set(o.frequency, Math.max(hv.fanHz, 20) * (1 + 0.01 * i), 0.05));
      HV.turbOsc.forEach((o, i) => set(o.frequency, hv.turbineHz * (1 + 0.012 * i), 0.3));
      set(HV.turbBP.frequency, hv.turbineHz, 0.3);
      set(HV.washBP.frequency, 340 + 260 * hv.wash, 0.2);
    }
    set(HV.beat.gain, on * 0.5 * (inside ? 0.8 : 1) * (hv?.beat ?? 0), 0.08);
    set(HV.slap.gain, on * 0.45 * k * (hv?.slap ?? 0), 0.06);
    set(HV.wash.gain, on * 0.5 * k * (hv?.wash ?? 0), 0.1);
    set(HV.fan.gain, on * 0.05 * k * (hv?.fan ?? 0), 0.1);
    set(HV.turbine.gain, on * 0.05 * (inside ? 0.5 : 1) * (hv?.turbine ?? 0), 0.25);
  }

  /** (PLAN-RESEAU-APPAREILS A3) another player's helicopter: the flown one's voice again, at its place, its high notes dulled by the way */
  private otherHeli: { voice: ReturnType<SoundEngine["buildHeli"]>; p: PannerNode; air: BiquadFilterNode } | null = null;
  /** how loud another's helicopter is given now (its beat's level, 0…: the e2e's, the tests') */
  otherHeliLevel = 0;
  /** Another's helicopter heard this frame (null: none turning near): its place in the camera's frame [m: x right, y up, z into the view],
   *  its voice (controller/netcraft.ts otherHeliVoice), how fast it goes away [m/s] (its Doppler). */
  otherHeliFrame(o: { at: [number, number, number]; voice: HeliVoice; vr: number } | null) {
    this.tape?.rec("otherHeliFrame", [o]);
    this.otherHeliSet(o);
  }
  private otherHeliSet(asked: { at: [number, number, number]; voice: HeliVoice; vr: number } | null) {
    const o = this.enabled ? asked : null;
    this.otherHeliLevel = o?.voice.beat ?? 0;
    if (!this.running || !this.ctx) return;
    const ctx = this.ctx;
    if (!this.otherHeli) {
      if (!o) return;
      const g = this.group("other-heli", this.busses.worldIn);
      const p = this.panner({ refDistance: 25 });
      const air = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 8000, Q: 0.5 });
      air.connect(p).connect(g.out);
      this.otherHeli = { voice: this.buildHeli(g, air), p, air };
    }
    const V = this.otherHeli;
    const t = ctx.currentTime;
    if (o) this.fed.otherHeli = t;
    if (!V.voice.g.hear(!!o, t)) return;
    this.voiceHeli(V.voice, o?.voice ?? null, o ? 1 : 0, false);
    if (!o) return;
    this.place(V.p, [o.at[0], o.at[1], -o.at[2]], 0.05);
    this.put(V.air.frequency, 900 + 9000 * Math.exp(-Math.hypot(...o.at) / 600), 0.2);
    for (const d of V.voice.g.detune) this.put(d, 1200 * Math.log2(340 / Math.max(340 + o.vr, 100)), 0.1);
  }

  /** (DS9, DS11) A drone's four rotors' voices into a node. */
  private rotorNodes(bus: AudioNode): RotorNodes[] {
    const ctx = this.ctx!;
    return [0, 1, 2, 3].map((i) => {
      const am = ctx.createGain();
      am.gain.value = 1;
      am.connect(bus);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 100;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0;
      lfo.connect(lfoDepth).connect(am.gain);
      lfo.start();
      const toneOsc = ctx.createOscillator();
      toneOsc.type = "sawtooth";
      toneOsc.frequency.value = 400;
      const toneLP = ctx.createBiquadFilter();
      toneLP.type = "lowpass";
      toneLP.frequency.value = 1600;
      toneLP.Q.value = 0.5;
      const tone = ctx.createGain();
      tone.gain.value = 0;
      toneOsc.connect(toneLP).connect(tone).connect(am);
      toneOsc.start();
      const whineOsc = ctx.createOscillator();
      whineOsc.type = "square";
      whineOsc.frequency.value = 1000;
      const whineBP = ctx.createBiquadFilter();
      whineBP.type = "bandpass";
      whineBP.frequency.value = 1000;
      whineBP.Q.value = 3;
      const whine = ctx.createGain();
      whine.gain.value = 0;
      whineOsc.connect(whineBP).connect(whine).connect(am);
      whineOsc.start();
      const noiseBP = ctx.createBiquadFilter();
      noiseBP.type = "bandpass";
      noiseBP.frequency.value = 1000;
      noiseBP.Q.value = 0.8;
      const noise = ctx.createGain();
      noise.gain.value = 0;
      this.loop(this.white, 0.9 + 0.07 * i)
        .connect(noiseBP)
        .connect(noise)
        .connect(am);
      return { toneOsc, toneLP, tone, whineOsc, whineBP, whine, noiseBP, noise, am, lfo, lfoDepth };
    });
  }

  /** (DS9, DS11) A drone's rotors set from their voices this frame (`on` 0 silences them). */
  private voiceRotors(rotors: RotorNodes[], voices: readonly RotorVoice[] | null, on: number) {
    const set = (p: AudioParam, v: number, tau: number) => this.put(p, v, tau);
    rotors.forEach((n, i) => {
      const v = voices?.[i];
      const o = v ? on : 0;
      const f = v?.bpfHz ?? 0;
      if (f > 1) {
        set(n.toneOsc.frequency, f, 0.03);
        set(n.toneLP.frequency, 4 * f, 0.05);
        set(n.noiseBP.frequency, Math.max(80, v!.noiseHz), 0.05);
      }
      if (v && v.motorHz > 1) {
        set(n.whineOsc.frequency, v.motorHz, 0.03);
        set(n.whineBP.frequency, v.motorHz, 0.05);
      }
      set(n.tone.gain, o * 0.07 * Math.min(v?.tone ?? 0, 3), 0.03);
      set(n.whine.gain, o * 0.03 * Math.min(v?.whine ?? 0, 3), 0.03);
      set(n.noise.gain, o * 0.1 * Math.min(v?.noise ?? 0, 4), 0.03);
      const depth = o * (v?.wobble ?? 0);
      if (v && v.revHz > 1) set(n.lfo.frequency, v.revHz, 0.03);
      set(n.am.gain, 1 - depth / 2, 0.05);
      set(n.lfoDepth.gain, depth / 2, 0.05);
    });
  }

  /** (DS11) another pilot's drone: its rotors placed where it is (a panner into the listener's bus — not the flown craft's engine) */
  private otherDrone: { g: VoiceGroup; rotors: RotorNodes[]; p: PannerNode } | null = null;
  /** how loud another's drone is heard now (its rotors' tone, 0…: the e2e's, the tests') */
  otherDroneLevel = 0;
  /** (DS11) Another's drone heard this frame (null: none spinning near): its place in the camera's frame [m: x right, y up, z into
   *  the view], its rotors' voices (audio/drone-voice.ts from its sample — controller/netcraft.ts otherDroneVoice). */
  otherDroneFrame(o: { at: [number, number, number]; rotors: readonly RotorVoice[] } | null) {
    this.tape?.rec("otherDroneFrame", [o]);
    this.otherDroneSet(o);
  }
  private otherDroneSet(asked: { at: [number, number, number]; rotors: readonly RotorVoice[] } | null) {
    const o = this.enabled ? asked : null;
    this.otherDroneLevel = o ? o.rotors.reduce((s, r) => s + Math.min(r.tone, 3), 0) : 0;
    if (!this.running || !this.ctx) return;
    if (!this.otherDrone) {
      if (!o) return;
      const g = this.group("other-drone", this.busses.worldIn);
      const p = this.panner({ refDistance: 3 });
      p.connect(g.out);
      this.otherDrone = { g, rotors: this.rotorNodes(p), p };
    }
    const V = this.otherDrone;
    const t = this.ctx.currentTime;
    if (o) this.fed.otherDrone = t;
    if (!V.g.hear(!!o, t)) return;
    this.voiceRotors(V.rotors, o?.rotors ?? null, o ? 1 : 0);
    if (o) this.place(V.p, [o.at[0], o.at[1], -o.at[2]], 0.05);
  }

  /** (DS9) A drone's strike on the world: a burst coloured by what it hit, as loud as it hit (speed [m/s] into it). */
  droneHit(mat: string, speed: number) {
    if (!this.ctx || !this.running || !this.enabled) return;
    const lv = Math.min(1, speed / 8) * 0.6;
    if (lv < 0.02) return;
    const bus = this.busses.engine;
    // (concrete: a crack and a knock; wood: a duller knock; foliage: a long swish; the ground: a thud)
    if (mat === "foliage") this.burst(bus, lv * 0.7, 3800, 0.35, 0.5);
    else if (mat === "wood") {
      this.burst(bus, lv, 900, 0.12, 1.5);
      this.burst(bus, lv * 0.6, 260, 0.18, 1);
    } else if (mat === "ground") this.burst(bus, lv, 220, 0.2, 0.8);
    else {
      this.burst(bus, lv, 2600, 0.06, 2);
      this.burst(bus, lv * 0.8, 420, 0.15, 1.2);
    }
  }

  /** The granular engine (S2): its worklet loaded (by URL next to the page), its voice into the engine's
   *  bus; the filtered noises' roar and rumble silenced from then on (the structure's sub kept). */
  private async buildGranular() {
    const ctx = this.ctx!;
    try {
      if (!ctx.audioWorklet) throw new Error("no worklet");
      await ctx.audioWorklet.addModule(new URL("audio-worklet.js", location.href));
    } catch {
      this.granLost = true;
      return;
    }
    if (this.ctx !== ctx) return;
    const node = new AudioWorkletNode(ctx, "kerr-rocket", { numberOfInputs: 0, outputChannelCount: [1] });
    // (the synth's full thrust at ~−15 dBFS RMS, at the mix's own level — S8: full thrust from the seat ~−12 dB RMS at the
    // output, its peaks under −3 dB; at 3.2 it held the limiter down, everything else crushed)
    const g = this.group("rocket-grains", this.busses.engine);
    node.connect(g.out);
    this.gran = { node, g };
    if (this.last) this.follow(this.last);
  }

  /** The thrusters in one voice, panned to the side that fires. */
  private buildRcs() {
    const ctx = this.ctx!;
    const grp = this.group("rcs", this.busses.rcs);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 700;
    const bp = ctx.createBiquadFilter();
    bp.type = "peaking";
    bp.frequency.value = 1800;
    bp.gain.value = 6;
    bp.Q.value = 1.2;
    const pan = ctx.createStereoPanner();
    this.loop(this.white, 0.9).connect(hp).connect(bp).connect(gain).connect(pan).connect(grp.out);
    return { g: grp, gain, bp, pan };
  }

  /** The clusters (S3): the same hiss — another stretch of the noise —, a gain and a panner each, at their places on the hull. */
  private buildClusters() {
    const ctx = this.ctx!;
    const grp = this.group("clusters", this.busses.rcs);
    const hp2 = ctx.createBiquadFilter();
    hp2.type = "highpass";
    hp2.frequency.value = 700;
    const pk2 = ctx.createBiquadFilter();
    pk2.type = "peaking";
    pk2.frequency.value = 2100;
    pk2.gain.value = 6;
    pk2.Q.value = 1.2;
    this.loop(this.white, 0.93).connect(hp2).connect(pk2);
    this.clusters = Array.from({ length: 8 }, () => {
      const g = ctx.createGain();
      g.gain.value = 0;
      const panner = this.panner({ refDistance: 4, maxDistance: 1e5 });
      pk2.connect(g).connect(panner).connect(grp.out);
      return { gain: g, panner, was: 0 };
    });
    return grp;
  }

  /** The cabin: its life support, its reaction wheels. */
  private buildLife() {
    const ctx = this.ctx!;
    const grp = this.group("cabin", this.busses.ambience);
    // life support: a mains-like hum (a few harmonics) and the air in the ducts
    const hum = ctx.createGain();
    hum.gain.value = 0;
    const humLP = ctx.createBiquadFilter();
    humLP.type = "lowpass";
    humLP.frequency.value = 260;
    for (const [f, a] of [
      [55, 1],
      [110, 0.5],
      [165, 0.25],
      [220, 0.12],
    ] as const) {
      const o = ctx.createOscillator();
      o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.004);
      const g = ctx.createGain();
      g.gain.value = a;
      o.connect(g).connect(humLP);
      o.start();
    }
    humLP.connect(hum).connect(grp.out);
    const air = ctx.createGain();
    air.gain.value = 0;
    const airLP = ctx.createBiquadFilter();
    airLP.type = "lowpass";
    airLP.frequency.value = 700;
    this.loop(this.white, 0.5).connect(airLP).connect(air).connect(grp.out);
    // reaction wheels: a faint whine that follows their speed
    const wheel = ctx.createGain();
    wheel.gain.value = 0;
    const wheelOsc = ctx.createOscillator();
    wheelOsc.type = "triangle";
    wheelOsc.frequency.value = 300;
    const wheelOsc2 = ctx.createOscillator();
    wheelOsc2.type = "sine";
    wheelOsc2.frequency.value = 600;
    const w2 = ctx.createGain();
    w2.gain.value = 0.4;
    wheelOsc.connect(wheel);
    wheelOsc2.connect(w2).connect(wheel);
    wheel.connect(grp.out);
    wheelOsc.start();
    wheelOsc2.start();
    return { g: grp, hum, air, wheel, wheelOsc, wheelOsc2 };
  }

  /** The wind: the air rushing past the hull, in an atmosphere. */
  private buildWind() {
    const ctx = this.ctx!;
    const g = this.group("wind", this.busses.worldIn);
    const wind = ctx.createGain();
    wind.gain.value = 0;
    const windBP = ctx.createBiquadFilter();
    windBP.type = "bandpass";
    windBP.frequency.value = 400;
    windBP.Q.value = 0.9;
    this.loop(this.white, 0.7).connect(windBP).connect(wind).connect(g.out);
    return { g, gain: wind, bp: windBP };
  }

  /** The re-entry's roar: the shock layer's low, buffeting rumble through the hull, the ionised flow's hiss. */
  private buildShock() {
    const ctx = this.ctx!;
    const g = this.group("entry", this.busses.worldIn);
    const roar = ctx.createGain();
    roar.gain.value = 0;
    const roarLP = ctx.createBiquadFilter();
    roarLP.type = "lowpass";
    roarLP.frequency.value = 140;
    roarLP.Q.value = 1.4;
    // (buffeting: the shock layer's level shaken by a slow random signal — S7)
    const buffet = ctx.createGain();
    buffet.gain.value = 1;
    const shake = ctx.createGain();
    shake.gain.value = 0.5;
    this.loop(this.slow, 3.2).connect(shake).connect(buffet.gain);
    this.loop(this.brown, 1.3).connect(roarLP).connect(buffet).connect(roar).connect(g.out);
    // the ionised flow's hiss along the hull (S7): bright, its level with the plasma's
    const hiss = ctx.createGain();
    hiss.gain.value = 0;
    this.loop(this.white, 1.05)
      .connect(new BiquadFilterNode(ctx, { type: "bandpass", frequency: 2800, Q: 0.6 }))
      .connect(hiss)
      .connect(g.out);
    return { g, roar, hiss };
  }

  /** The buffet at high incidence (V5): the flow breaking off the wing — a low, shaken rumble through the airframe. */
  private buildBuffet() {
    const ctx = this.ctx!;
    const g = this.group("buffet", this.busses.worldIn);
    const buf = ctx.createGain();
    buf.gain.value = 0;
    const bufShake = ctx.createGain();
    bufShake.gain.value = 1;
    const bufMod = ctx.createGain();
    bufMod.gain.value = 0.7;
    this.loop(this.slow, 11).connect(bufMod).connect(bufShake.gain);
    this.loop(this.brown, 0.9)
      .connect(new BiquadFilterNode(ctx, { type: "lowpass", frequency: 110, Q: 1.2 }))
      .connect(bufShake)
      .connect(buf)
      .connect(g.out);
    return { g, gain: buf };
  }

  /** The rain (PLAN-PLUIE P5), synthesized: two patters — drops striking, sparse and dense —, each a few
   *  seconds of impulses (a short burst of noise, some ringing like a drop on a hard skin), looped; and the
   *  rain's hiss. Outside: the hiss wide, the patter of the drops on the ground soft; in the cabin: the
   *  canopy drummed — denser and louder with the speed —, the hiss through the hull. */
  private buildRain() {
    const ctx = this.ctx!;
    const patter = (rate: number, seconds: number) => {
      const n = Math.floor(ctx.sampleRate * seconds);
      const buf = ctx.createBuffer(2, n, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c);
        const hits = Math.floor(rate * seconds);
        for (let k = 0; k < hits; k++) {
          const at = Math.floor(Math.random() * n);
          const amp = (0.25 + 0.75 * Math.random() ** 2) * (Math.random() < 0.08 ? 2 : 1);
          const tau = ctx.sampleRate * (0.0015 + 0.005 * Math.random());
          // (some ring: a drop on a hard skin — a damped tone 1.2–4 kHz)
          const ring = Math.random() < 0.35 ? (2 * Math.PI * (1200 + 2800 * Math.random())) / ctx.sampleRate : 0;
          const len = Math.min(Math.floor(tau * 6), n - at);
          let prev = 0;
          for (let i = 0; i < len; i++) {
            const env = Math.exp(-i / tau);
            const w = Math.random() * 2 - 1;
            // (the burst high-passed: a click, not a thud)
            const hp = w - prev;
            prev = w;
            d[at + i] = d[at + i]! + amp * env * (ring ? 0.6 * Math.sin(ring * i) + 0.4 * hp : hp);
          }
        }
        // (a seamless loop)
        const f = Math.floor(ctx.sampleRate * 0.03);
        for (let i = 0; i < f; i++) {
          const k = i / f;
          d[i] = d[i]! * k + d[n - f + i]! * (1 - k);
        }
      }
      return buf;
    };
    const sparse = patter(70, 3.1);
    const dense = patter(420, 2.7);
    // (on the world's channel, whose level is 1 as the cabin's is 0.5: the rain's own level halved, heard as before)
    const trim = new GainNode(ctx, { gain: 0.5 });
    const grp = this.group("rain", this.busses.world);
    trim.connect(grp.out);
    const out = trim;
    const g = (v = 0) => new GainNode(ctx, { gain: v });
    // outside: the hiss (the rain on everything round) and the drops on the ground
    const hissOut = g();
    this.loop(this.white, 0.83)
      .connect(new BiquadFilterNode(ctx, { type: "highpass", frequency: 900, Q: 0.5 }))
      .connect(new BiquadFilterNode(ctx, { type: "lowpass", frequency: 7500, Q: 0.4 }))
      .connect(hissOut)
      .connect(out);
    const patOut = g();
    this.loop(sparse, 1)
      .connect(new BiquadFilterNode(ctx, { type: "lowpass", frequency: 5000, Q: 0.5 }))
      .connect(patOut)
      .connect(out);
    const patOutDense = g();
    this.loop(dense, 0.9)
      .connect(new BiquadFilterNode(ctx, { type: "lowpass", frequency: 4200, Q: 0.5 }))
      .connect(patOutDense)
      .connect(out);
    // in the cabin: the canopy drummed — its skin's resonance —, the hiss through the hull
    const drum = g();
    const drumDense = g();
    const skin = new BiquadFilterNode(ctx, { type: "peaking", frequency: 1600, Q: 0.8, gain: 6 });
    const skinLP = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 6000, Q: 0.4 });
    skin.connect(skinLP).connect(out);
    this.loop(sparse, 1.07).connect(drum).connect(skin);
    this.loop(dense, 1.13).connect(drumDense).connect(skin);
    const hissIn = g();
    this.loop(this.white, 0.71)
      .connect(new BiquadFilterNode(ctx, { type: "bandpass", frequency: 900, Q: 0.6 }))
      .connect(hissIn)
      .connect(out);
    this.rainG = grp;
    return { hissOut, patOut, patOutDense, drum, drumDense, hissIn };
  }
  /** The sea (audio/sea-voice.ts): four breakers, each at its place — a deep roar and a hiss, torn by a slow noise as the water tumbles —,
   *  the surf along the coast, the open sea's chop, the sheet at the water's edge; all of it through one low-pass: the air's, a cabin's, the
   *  water's over the ear. */
  private buildSea() {
    const ctx = this.ctx!;
    const g = this.group("sea", this.busses.world);
    const lp = (frequency: number, Q = 0.5) => new BiquadFilterNode(ctx, { type: "lowpass", frequency, Q });
    const hp = (frequency: number) => new BiquadFilterNode(ctx, { type: "highpass", frequency, Q: 0.5 });
    const gain = (v = 0) => new GainNode(ctx, { gain: v });
    const through = lp(18_000);
    const muffle = gain(1);
    through.connect(muffle).connect(g.out);
    // (the water's tumbling: a slow noise over the level)
    const torn = (to: AudioNode, rate: number, depth: number) => {
      const am = gain(1);
      this.loop(this.slow, rate).connect(gain(depth)).connect(am.gain);
      am.connect(to);
      return am;
    };
    const breakers = Array.from({ length: SEA_BREAKERS }, (_, i) => {
      const panner = this.panner({ refDistance: SEA_REF_M });
      const air = lp(9000);
      air.connect(panner).connect(through);
      const am = torn(air, 1 + 0.17 * i, 0.5);
      const low = lp(500);
      const roar = gain();
      this.loop(this.brown, 0.9 + 0.13 * i)
        .connect(low)
        .connect(roar)
        .connect(am);
      const hiss = gain();
      this.loop(this.white, 0.8 + 0.09 * i)
        .connect(hp(700))
        .connect(lp(6500))
        .connect(hiss)
        .connect(am);
      return { panner, air, low, roar, hiss };
    });
    const surf = gain();
    const surfAm = torn(surf, 0.31, 0.4);
    this.loop(this.brown, 0.6).connect(lp(420)).connect(surfAm);
    this.loop(this.white, 0.43).connect(hp(500)).connect(lp(1600)).connect(gain(0.12)).connect(surfAm);
    surf.connect(through);
    const chop = gain();
    this.loop(this.white, 0.57)
      .connect(hp(350))
      .connect(lp(1900))
      .connect(torn(chop, 2.3, 0.7));
    chop.connect(through);
    const edgeAt = this.panner({ refDistance: 4 });
    const edgeLow = lp(6500);
    const edge = gain();
    this.loop(this.white, 1.09).connect(hp(600)).connect(edgeLow).connect(edge).connect(edgeAt).connect(through);
    return { g, through, muffle, breakers, surf, chop, edge, edgeLow, edgeAt };
  }
  private seaV: ReturnType<SoundEngine["buildSea"]> | null = null;
  private rainG: VoiceGroup | null = null;
  private rainV: Record<"hissOut" | "patOut" | "patOutDense" | "drum" | "drumDense" | "hissIn", GainNode> | null = null;

  /** The ground's voices (S5): at the wheels — the rolling's rumble, the tyres' hiss, the brakes' squeal —,
   *  and the wind over the ground (through the hull, as the flight's). */
  private buildGround() {
    const ctx = this.ctx!;
    const g = this.group("ground", this.busses.worldIn);
    const pan = this.panner({ refDistance: 6, positionY: -5 });
    pan.connect(g.out);
    const roll = ctx.createGain();
    roll.gain.value = 0;
    const rollLP = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 80, Q: 0.9 });
    this.loop(this.brown, 1.1).connect(rollLP).connect(roll).connect(pan);
    const hiss = ctx.createGain();
    hiss.gain.value = 0;
    this.loop(this.white, 0.8)
      .connect(new BiquadFilterNode(ctx, { type: "bandpass", frequency: 900, Q: 0.8 }))
      .connect(hiss)
      .connect(pan);
    // (the brakes: a squeal wavering — a disc's resonance, the anti-skid's pulses under it)
    const squeal = ctx.createGain();
    squeal.gain.value = 0;
    const so = new OscillatorNode(ctx, { type: "sine", frequency: 1180 });
    const vib = new OscillatorNode(ctx, { type: "sine", frequency: 6.5 });
    const vibG = new GainNode(ctx, { gain: 35 });
    vib.connect(vibG).connect(so.frequency);
    so.connect(squeal).connect(pan);
    so.start();
    vib.start();
    return { g, pan, roll, rollLP, hiss, squeal };
  }

  /** The wind over the ground, through the hull. */
  private buildGroundWind() {
    const ctx = this.ctx!;
    const g = this.group("ground-wind", this.busses.worldIn);
    const wind = ctx.createGain();
    wind.gain.value = 0;
    this.loop(this.white, 0.6)
      .connect(new BiquadFilterNode(ctx, { type: "bandpass", frequency: 320, Q: 0.7 }))
      .connect(wind)
      .connect(g.out);
    return { g, gain: wind };
  }

  /** A station's hum (S6): its mains' harmonics, its coolant pumps' whine wavering, its fans' air. */
  private buildStation() {
    const ctx = this.ctx!;
    const g = this.group("station", this.busses.worldIn);
    const pan = this.panner({ refDistance: 12 });
    const gain = new GainNode(ctx, { gain: 0 });
    gain.connect(pan).connect(g.out);
    const lp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 1200 });
    lp.connect(gain);
    for (const [f, a] of [
      [60, 1],
      [120, 0.6],
      [180, 0.3],
      [240, 0.15],
    ] as const) {
      const o = new OscillatorNode(ctx, { type: "sine", frequency: f * (1 + (Math.random() - 0.5) * 0.003) });
      o.connect(new GainNode(ctx, { gain: a })).connect(lp);
      o.start();
    }
    const pump = new OscillatorNode(ctx, { type: "triangle", frequency: 385 });
    const wob = new OscillatorNode(ctx, { type: "sine", frequency: 0.3 });
    wob.connect(new GainNode(ctx, { gain: 6 })).connect(pump.frequency);
    pump.connect(new GainNode(ctx, { gain: 0.12 })).connect(lp);
    pump.start();
    wob.start();
    this.loop(this.white, 0.55)
      .connect(new BiquadFilterNode(ctx, { type: "lowpass", frequency: 600 }))
      .connect(new GainNode(ctx, { gain: 0.5 }))
      .connect(gain);
    return { g, gain, pan };
  }

  /** The Shuttle's machinery (N13), a voice each, made when first at work: its gain, its place, the pitches its speed turns. */
  private works: Partial<Record<WorkId, { g: VoiceGroup; gain: GainNode; pan: PannerNode; hz: [AudioParam, number][] }>> = {};
  private buildWork(id: WorkId) {
    const ctx = this.ctx!;
    const g = this.group(`works-${id}`, this.busses.worldIn);
    const pan = this.panner({ refDistance: { vent: 25, apu: 14, arm: 5, drive: 5, pad: 30, sparks: 30 }[id] });
    const gain = new GainNode(ctx, { gain: 0 });
    gain.connect(pan).connect(g.out);
    const hz: [AudioParam, number][] = [];
    const osc = (type: OscillatorType, frequency: number, level: number, to: AudioNode = gain) => {
      const o = new OscillatorNode(ctx, { type, frequency });
      o.connect(new GainNode(ctx, { gain: level })).connect(to);
      o.start();
      hz.push([o.frequency, frequency]);
    };
    const air = (
      buf: AudioBuffer,
      rate: number,
      type: BiquadFilterType,
      frequency: number,
      Q: number,
      level: number,
      to: AudioNode = gain,
    ) => {
      this.loop(buf, rate)
        .connect(new BiquadFilterNode(ctx, { type, frequency, Q }))
        .connect(new GainNode(ctx, { gain: level }))
        .connect(to);
    };
    if (id === "arm") {
      // (a small electric motor through a hundred to one: its whine, its gears' mesh under it)
      osc("triangle", 620, 0.35);
      osc("sine", 1240, 0.12);
      osc("sawtooth", 78, 0.12);
      air(this.white, 0.7, "bandpass", 900, 1.2, 0.25);
    } else if (id === "drive") {
      // (400 Hz motors, two by two: their hum, not quite together, their screws' grind)
      osc("sine", 400, 0.28);
      osc("sine", 403, 0.28);
      osc("triangle", 133, 0.3);
      air(this.brown, 1.2, "bandpass", 260, 0.8, 0.9);
    } else if (id === "apu") {
      // (the turbine's whine: 72 000 rpm; the exhaust pulsing with the gas generator's valve, once a second)
      osc("sine", 1200, 0.1);
      osc("sine", 2400, 0.035);
      const pulse = new GainNode(ctx, { gain: 0.55 });
      const beat = new OscillatorNode(ctx, { type: "sine", frequency: 1.1 });
      beat.connect(new GainNode(ctx, { gain: 0.45 })).connect(pulse.gain);
      beat.start();
      pulse.connect(gain);
      air(this.white, 0.9, "bandpass", 750, 0.6, 0.9, pulse);
      air(this.brown, 1, "lowpass", 180, 0.7, 0.9, pulse);
    } else if (id === "pad") {
      // (the ground's air and nitrogen blown through the vehicle: fans of 60 Hz motors, a wide low breath; gas let go now and then)
      osc("sine", 59, 0.3);
      osc("triangle", 118, 0.1);
      air(this.brown, 0.9, "lowpass", 240, 0.6, 1);
      air(this.white, 0.7, "bandpass", 480, 0.5, 0.18);
      const puff = new GainNode(ctx, { gain: 0.12 });
      const slow = new OscillatorNode(ctx, { type: "sine", frequency: 0.11 });
      slow.connect(new GainNode(ctx, { gain: 0.12 })).connect(puff.gain);
      slow.start();
      puff.connect(gain);
      air(this.white, 1.1, "bandpass", 3200, 0.5, 0.6, puff);
    } else if (id === "sparks") {
      // (four sparklers: a dry crackle, its grains thrown at random — a slow noise that opens a bright one)
      const grains = new GainNode(ctx, { gain: 0.15 });
      this.loop(this.white, 0.004)
        .connect(new GainNode(ctx, { gain: 1.6 }))
        .connect(grains.gain);
      grains.connect(gain);
      air(this.white, 1.3, "highpass", 2200, 0.7, 0.9, grains);
      air(this.white, 0.8, "bandpass", 900, 0.8, 0.3);
    } else {
      // (cold oxygen through the vents: a steady breath, no tone)
      air(this.white, 1, "bandpass", 2600, 0.4, 0.5);
      air(this.white, 0.45, "bandpass", 700, 0.5, 0.35);
    }
    return { g, gain, pan, hz };
  }
  private readonly worksOn: Record<WorkId, number> = { arm: 0.045, drive: 0.06, apu: 0.14, vent: 0.07, pad: 0.06, sparks: 0.16 };
  private worksFrame(s: EngineState, t: number) {
    const on = s.aboard && s.live ? (s.works ?? []) : [];
    for (const id of Object.keys(this.worksOn) as WorkId[]) {
      const w = on.find((x) => x.id === id && x.level > 0);
      if (w) this.works[id] ??= this.buildWork(id);
      const V = this.works[id];
      if (!V?.g.hear(!!w, t)) continue;
      // (from outside in the void: a game's licence, faint; the exhaust and the vents far off through the walls)
      const far = s.hearing === "cabin" ? (id === "arm" || id === "drive" ? 1 : 0.35) : s.air > 0.02 ? 1 : 0.4;
      this.put(V.gain.gain, w ? this.worksOn[id] * w.level * far : 0, w ? 0.12 : 0.2);
      if (!w) continue;
      this.place(V.pan, w.pos, 0.05);
      for (const [p, f] of V.hz) this.put(p, f * Math.max(w.pitch, 0.1), 0.15);
    }
  }
  /** One of them knocks (N13): a snare closed, a latch, the gear let go and locked, the drag chute's mortar — through the structure. */
  worksKnock(kind: Knock, pos: [number, number, number]) {
    this.tape?.rec("worksKnock", [kind, pos]);
    if (!this.running || !this.enabled) return;
    const pan = new PannerNode(this.ctx!, { panningModel: "equalpower", distanceModel: "inverse", rolloffFactor: 1, refDistance: 12 });
    pan.positionX.value = pos[0];
    pan.positionY.value = pos[1];
    pan.positionZ.value = pos[2];
    pan.connect(this.busses.worldIn);
    const B = (at: number, amp: number, f: number, dur: number, q = 0.8) => this.burst(pan, amp, f, dur, q, at);
    let over = 2;
    if (kind === "snare") {
      B(0, 0.3, 2600, 0.07, 4);
      B(0.05, 0.35, 420, 0.16, 1.5);
    } else if (kind === "latch") {
      B(0, 0.4, 1700, 0.06, 4);
      B(0.02, 0.5, 170, 0.28);
    } else if (kind === "latches") {
      for (let i = 0; i < 4; i++) {
        B(0.42 * i, 0.32, 1900 - 160 * i, 0.05, 5);
        B(0.42 * i + 0.015, 0.4, 190, 0.22);
      }
      over = 4;
    } else if (kind === "gear") {
      // (the uplocks, the doors thrown open into the wind)
      B(0, 0.7, 900, 0.09, 2);
      B(0.06, 0.8, 120, 0.5);
      B(0.5, 0.35, 320, 1.4, 0.5);
      over = 4;
    } else if (kind === "locked") for (let i = 0; i < 3; i++) B(0.16 * i, 0.7, 150 + 40 * i, 0.3, 1.2);
    else {
      // (the mortar, then the canopy filling)
      B(0, 1, 90, 0.7);
      B(0, 0.6, 1400, 0.1);
      B(0.7, 0.6, 210, 0.9, 0.5);
      over = 4;
    }
    this.counts.knocks++;
    // (its place let go with it: nothing left hanging from the bus)
    const last = this.ctx!.createBufferSource();
    last.buffer = this.white;
    const nil = new GainNode(this.ctx!, { gain: 0 });
    last.connect(nil).connect(pan);
    last.onended = () => pan.disconnect();
    last.start();
    last.stop(this.ctx!.currentTime + over);
  }

  /** A sonic boom heard where the Mach cone sweeps the listener (S7): its N-wave — the bow's shock (the
   *  pressure's leap up), the fall, the tail's shock (its leap back): the "double bang", `gap` [s] apart (0.06
   *  s at least) —, `level` 0…1 (the distance's). */
  /** another pilot's engine (PLAN-VAISSEAUX N6): one voice, a rumble at the nearest craft firing near ours */
  private other: { grp: VoiceGroup; lp: BiquadFilterNode; g: GainNode; p: PannerNode } | null = null;
  /** how loud another's engine is heard now (0…1 — the e2e's, the tests') */
  otherLevel = 0;
  /**
   * Another's engine heard this frame (null: none firing near): its place in the camera's frame [m: x right, y up,
   * z into the view], its throttle, the air about it (none: vacuum — a game's licence, dulled and low).
   */
  othersFrame(o: { at: [number, number, number]; throttle: number; air: number } | null) {
    this.tape?.rec("othersFrame", [o]);
    this.othersSet(o);
  }
  private othersSet(asked: { at: [number, number, number]; throttle: number; air: number } | null) {
    // (muted: nothing made, what there is let go — as for every voice below)
    const o = this.enabled ? asked : null;
    const k = o ? clamp(o.throttle) : 0;
    const air = o ? clamp(o.air) : 0;
    this.otherLevel = k * (0.25 + 0.55 * air);
    const ctx = this.ctx;
    if (!this.running || !ctx) return;
    if (!this.other) {
      if (!o) return;
      const grp = this.group("other-engine", this.busses.worldIn);
      const lp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 400, Q: 0.7 });
      const g = new GainNode(ctx, { gain: 0 });
      const p = this.panner({ refDistance: 40 });
      this.loop(this.brown).connect(lp).connect(g).connect(p).connect(grp.out);
      this.other = { grp, lp, g, p };
    }
    const V = this.other;
    const t = ctx.currentTime;
    if (o) this.fed.other = t;
    if (!V.grp.hear(k > 0, t)) return;
    this.put(V.g.gain, this.otherLevel, 0.15);
    if (o) {
      this.place(V.p, [o.at[0], o.at[1], -o.at[2]], 0.05);
      this.put(V.lp.frequency, 250 + 900 * air + 200 * k, 0.2);
    }
  }

  /** A panner's place eased to. */
  private place(p: PannerNode, at: readonly number[], tau: number) {
    this.put(p.positionX, at[0]!, tau);
    this.put(p.positionY, at[1]!, tau);
    this.put(p.positionZ, at[2]!, tau);
  }

  /** the traffic airliners' engines heard (PLAN-AEROPORT-AAA V16): two voices at most, each a roar and its fan's whine */
  private jets: {
    grp: VoiceGroup;
    roar: AudioBufferSourceNode;
    rlp: BiquadFilterNode;
    whine: OscillatorNode;
    wbp: BiquadFilterNode;
    wg: GainNode;
    g: GainNode;
    air: BiquadFilterNode;
    p: PannerNode;
  }[] = [];
  /** how loud the traffic's engines are heard now (the loudest voice's, 0…1 — the tests', the e2e's) */
  jetLevel = 0;
  /**
   * The airliners heard this frame (the airport view's — none: silent): each its place in the camera's frame [m: x right, y up, z into
   * the view], its engines' N1 [%] and reversers 0…1, its speed along the line of sight [m/s, away > 0] — the Doppler's —, two at most.
   * A roar (brown noise, brighter with the N1 and the reversers), the fan's whine (its blade-passing tone, ~30 × N1 Hz), the air
   * dulling the highs with the distance, the pitch shifted by the approach and the going away.
   */
  trafficFrame(list: { at: [number, number, number]; n1: number; rev: number; vr: number }[]) {
    this.tape?.rec("trafficFrame", [list]);
    this.trafficSet(list);
  }
  private trafficSet(asked: { at: [number, number, number]; n1: number; rev: number; vr: number }[]) {
    const list = this.enabled ? asked : [];
    if (!this.running || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    if (list.length) this.fed.traffic = t;
    while (this.jets.length < Math.min(list.length, 2)) {
      const grp = this.group(`traffic-${this.jets.length}`, this.busses.worldIn);
      const roar = this.loop(this.brown);
      const rlp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 500, Q: 0.6 });
      const whine = new OscillatorNode(ctx, { type: "sawtooth", frequency: 2500 });
      const wbp = new BiquadFilterNode(ctx, { type: "bandpass", frequency: 2500, Q: 6 });
      const wg = new GainNode(ctx, { gain: 0 });
      const g = new GainNode(ctx, { gain: 0 });
      const air = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 12000, Q: 0.5 });
      const p = this.panner({ refDistance: 60 });
      roar.connect(rlp).connect(g);
      whine.connect(wbp).connect(wg).connect(g);
      g.connect(air).connect(p).connect(grp.out);
      whine.start();
      this.jets.push({ grp, roar, rlp, whine, wbp, wg, g, air, p });
    }
    let loud = 0;
    this.jets.forEach((V, k) => {
      const o = list[k];
      if (!V.grp.hear(!!o, t)) return;
      if (!o) {
        this.put(V.g.gain, 0, 0.3);
        return;
      }
      const n = clamp(o.n1 / 100);
      const dist = Math.hypot(...o.at);
      const level = clamp(0.15 + 0.85 * n * n + 0.3 * o.rev);
      loud = Math.max(loud, level * Math.min(1, 60 / Math.max(dist, 60)));
      // (the Doppler: c / (c + v) — coming closer higher, going away lower)
      const dop = 343 / Math.max(343 + clamp(o.vr, -200, 200), 100);
      this.put(V.g.gain, level, 0.2);
      this.put(V.rlp.frequency, (250 + 900 * n + 600 * o.rev) * dop, 0.2);
      this.put(V.roar.playbackRate, dop, 0.1);
      const f = (600 + 26 * o.n1) * dop;
      this.put(V.whine.frequency, f, 0.1);
      this.put(V.wbp.frequency, f, 0.1);
      this.put(V.wg.gain, 0.05 + 0.12 * n, 0.2);
      this.put(V.air.frequency, 700 + 11000 * Math.exp(-dist / 1500), 0.3);
      this.place(V.p, [o.at[0], o.at[1], -o.at[2]], 0.05);
    });
    this.jetLevel = loud;
  }

  boomAt(level: number, gap: number) {
    this.tape?.rec("boomAt", [level, gap]);
    if (!this.running || !this.enabled) return;
    this.nwave(this.busses.world, 0.95 * clamp(level), 0, Math.max(gap, 0.06));
    this.counts.booms++;
  }

  /**
   * Thunder from a flash `distM` metres off (docs/PLAN-NUAGES-AAA.md N5), heard after the sound's flight (distance / cSound —
   * 343 m/s in the Earth's air, ~1 km/s in a giant's hydrogen):
   * near, its crack — the channel's shock, a sharp tearing —; then the channel's length rolling in, its kilometres arriving one
   * after the other — a train of low bursts over seconds —; the deep rumble under them. Farther, softer, and duller: the air
   * eats the highs (the crack gone past ~5 km, the rumble alone at 15).
   */
  thunderAt(distM: number, cSound = 343) {
    this.tape?.rec("thunderAt", [distM, cSound]);
    if (!this.running || !this.enabled) return;
    const d = Math.max(distM, 300);
    const at = d / cSound;
    // (a storm under a fast clock brings a flash nearly every frame: at most four thunders rolling at once, the rest unheard)
    const now = this.ctx!.currentTime;
    this.thunderEnds = this.thunderEnds.filter((e) => e > now);
    if (this.thunderEnds.length >= 4) return;
    this.thunderEnds.push(now + at + 8);
    const level = clamp(1.2 * (1000 / d) ** 0.8);
    const near = clamp(1 - (d - 1500) / 3500);
    if (near > 0) {
      this.burst(this.busses.world, 0.9 * level * near, 2400, 0.35, 0.7, at);
      this.burst(this.busses.world, 0.6 * level * near, 900, 0.6, 0.6, at + 0.05);
    }
    const n = 4 + Math.floor(Math.random() * 4);
    let t = at + 0.1;
    for (let i = 0; i < n; i++) {
      const f = (60 + Math.random() * 90) * (0.6 + 0.4 * near);
      this.burst(this.busses.world, level * (0.55 + 0.45 * Math.random()) * (1 - i / (n + 2)), f, 1.2 + Math.random() * 1.8, 0.5, t);
      t += 0.25 + Math.random() * 0.9;
    }
    this.burst(this.busses.world, 0.7 * level, 45, 4 + 3 * Math.random(), 0.4, at + 0.2);
  }

  /** A boom's N-wave, `dur` [s] long: the pressure leaping up, falling linearly below, leaping back; a low
   *  rumble after it (the ground's echo). */
  private nwave(out: AudioNode, level: number, at: number, dur: number) {
    const ctx = this.ctx!;
    const R = ctx.sampleRate;
    const n = Math.round(R * dur);
    const buf = ctx.createBuffer(1, n, R);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = 1 - (2 * i) / (n - 1);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const lp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 1800 });
    const g = new GainNode(ctx, { gain: level });
    src.connect(lp).connect(g).connect(out);
    src.start(ctx.currentTime + at);
    this.burst(out, level * 0.5, 60, 1.2, 0.6, at + dur);
  }

  /** A tyre touching at speed: its chirp — the rubber dragged up to the wheel's speed —, at the wheel. */
  private chirp(at: [number, number, number], k: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const p = new PannerNode(ctx, {
      panningModel: this.hrtf ? "HRTF" : "equalpower",
      distanceModel: "inverse",
      refDistance: 6,
      positionX: at[0],
      positionY: at[1],
      positionZ: at[2],
    });
    p.connect(this.busses.worldIn);
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const bp = new BiquadFilterNode(ctx, { type: "bandpass", Q: 3 });
    bp.frequency.setValueAtTime(2600, t);
    bp.frequency.exponentialRampToValueAtTime(900, t + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.9 * k, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    src.connect(bp).connect(g).connect(p);
    src.start(t, Math.random());
    src.stop(t + 0.5);
    this.burst(p, 0.5 * k, 140, 0.25, 0.8);
    this.counts.chirps++;
  }

  // ------------------------------------------------------------------------------ continuous
  /** Follows the ship's state (every frame). */
  update(s: EngineState) {
    this.tape?.rec("update", [s]);
    this.follow(s);
  }
  private follow(s: EngineState) {
    const prev = this.last;
    this.last = { ...s };
    const ctx = this.ctx;
    if (!ctx || !this.busses || !this.running) return;
    const t = ctx.currentTime;
    this.fed.update = t;
    // (muted, the graph still running — its last seconds, a microphone listened to through it —: no voice made nor written, those
    // there are let go)
    if (!this.enabled) {
      for (const g of Object.values(this.groups)) g.hear(false, t);
      return;
    }
    const set = (p: AudioParam, v: number, tau: number) => this.put(p, v, tau);
    const live = s.live ? 1 : 0;
    // in vacuum only the hull carries the sound: inside, muffled and heavy; outside, far quieter
    const air = clamp(s.air);
    // (a game's licence: outside in vacuum the ship stays audible, dulled and further away)
    const cutoff = s.inside ? 2200 + 3000 * air : 1100 + 8000 * Math.sqrt(air);
    set(this.listenerLP.frequency, cutoff, 0.2);
    set(this.busses.listener.gain, s.inside ? 1 : 0.5 + 0.5 * Math.sqrt(air), 0.2);

    // the engine's place: where it is, the air between, its Doppler (S1)
    const sp = this.engSpace;
    if (sp) {
      const at = s.space?.pos ?? [0, 0, 8];
      const idle = this.idle(this.busses.engine);
      this.put(sp.panner.positionX, at[0], 0.03, idle);
      this.put(sp.panner.positionY, at[1], 0.03, idle);
      this.put(sp.panner.positionZ, at[2], 0.03, idle);
      this.put(sp.air.frequency, s.space?.cutoff ?? 20000, 0.1, idle);
      sp.cents = 1200 * Math.log2(s.space?.dop ?? 1);
    }
    // (the Doppler's pitch, on the voices awake)
    const shift = (g: VoiceGroup) => {
      for (const d of g.detune) set(d, sp?.cents ?? 0, 0.1);
    };

    // an aircraft's turbofan (PLAN-F35 F6): its voices; the rocket's silent then
    const jet = s.jet ?? null;
    if (jet && live) this.jetV ??= this.buildJet();
    const J = this.jetV;
    if (J?.g.hear(!!jet && live > 0, t)) {
      shift(J.g);
      const on = jet ? live : 0;
      const n = clamp(jet?.spool ?? 0),
        th2 = clamp(jet?.thrust ?? 0),
        abl = clamp(jet?.ab ?? 0),
        fl = clamp(jet?.fan ?? 0);
      // (the whine: the fan's blade-passing chord from ~900 Hz at idle to ~3 kHz at full, louder from inside)
      const f0 = 700 + 2300 * n;
      J.whineOsc.forEach((o, i) => set(o.frequency, f0 * [1, 1.48, 2.02, 3.1][i]!, 0.25));
      set(J.whineBP.frequency, f0 * 1.6, 0.25);
      // (from the seat: the canopy and the helmet between — the roar behind dulled, the whine through the structure)
      const cab = s.inside ? 0.45 : 1;
      set(J.whine.gain, on * (0.025 + 0.06 * n) * (s.inside ? 0.8 : 1), 0.2);
      set(J.roar.gain, on * cab * 0.55 * th2 ** 1.3, 0.15);
      set(J.roarLP.frequency, 500 + 2600 * th2, 0.2);
      set(J.low.gain, on * cab * (0.15 + 0.9 * th2), 0.15);
      set(J.lowLP.frequency, 90 + 120 * th2 + 120 * abl, 0.2);
      set(J.ab.gain, on * cab * 1.3 * abl, 0.12);
      set(J.fan.gain, on * cab * 0.5 * fl, 0.3);
      set(J.fanOsc.frequency, 180 + 220 * n, 0.3);
    }
    // (DS9: the flown drone's rotors — audio/drone-voice.ts —; silent when none is flown)
    if (s.drone && live) this.droneV ??= this.buildDrone();
    const DV = this.droneV;
    if (DV?.g.hear(!!s.drone && live > 0, t)) {
      shift(DV.g);
      this.voiceRotors(DV.rotors, s.drone ?? null, live);
    }
    // (the flown helicopter — audio/heli-voice.ts)
    const hv = s.heli ?? null;
    if (hv && live) this.heliV ??= this.buildHeli();
    const HV = this.heliV;
    if (HV?.g.hear(!!hv && live > 0, t)) {
      shift(HV.g);
      this.voiceHeli(HV, hv, hv ? live : 0, !!s.inside);
    }
    // main engine: granular (its worklet's controls), else the filtered noises
    const th = clamp(jet || s.drone || hv ? 0 : s.throttle) * live;
    const vs = s.voice?.sub ?? 1;
    const g = this.gran;
    if (g?.g.hear(th > 0, t)) {
      const P = g.node.parameters;
      set(P.get("throttle")!, th, 0.05);
      set(P.get("air")!, clamp(s.air, 0, 2), 0.2);
      set(P.get("pitch")!, Math.max(0.25, (s.space?.dop ?? 1) * (s.voice?.pitch ?? 1)), 0.1);
    }
    if (this.granLost && th > 0) this.engNoise ??= this.buildEngineNoise();
    const N = this.engNoise;
    if (N?.g.hear(th > 0, t)) {
      shift(N.g);
      set(N.rumble.gain, 0.9 * Math.sqrt(th), 0.08);
      set(N.rumbleLP.frequency, (90 + 260 * th) * vs, 0.1);
      set(N.roar.gain, 0.32 * th + 0.25 * th * air, 0.08);
      set(N.roarBP.frequency, 380 + 1200 * th + 1500 * air * th, 0.15);
      set(N.crackle.gain, 0.6 * th, 0.1);
    }
    if (th > 0) this.eng ??= this.buildEngine();
    const e = this.eng;
    if (e?.g.hear(th > 0, t)) {
      shift(e.g);
      set(e.sub.gain, 0.25 * Math.sqrt(th), 0.08);
      set(e.subOsc.frequency, (36 + 14 * th) * vs, 0.2);
    }
    // a launcher's boosters, the water on its pad
    const lsrb = clamp(s.launch?.srb ?? 0) * live,
      lwater = clamp(s.launch?.water ?? 0) * live;
    if (lsrb > 0 || lwater > 0) this.launchV ??= this.buildLaunch();
    const LV = this.launchV;
    if (LV?.g.hear(lsrb > 0, t)) {
      shift(LV.g);
      set(LV.quake.gain, 2.1 * lsrb, 0.08);
      set(LV.roar.gain, 1.1 * lsrb, 0.08);
      if (LV.crackle) {
        const P = LV.crackle.node.parameters;
        set(P.get("throttle")!, Math.sqrt(lsrb), 0.05);
        set(P.get("air")!, clamp(s.air, 0, 2), 0.2);
        set(P.get("pitch")!, Math.max(0.25, 0.45 * (s.space?.dop ?? 1)), 0.1);
        set(LV.crackle.gain.gain, 1.3 * Math.sqrt(lsrb), 0.05);
      }
    }
    if (LV?.wg.hear(lwater > 0, t)) set(LV.water.gain, 0.16 * lwater, 0.5);
    // ignition and shutdown: a thump / a sigh
    const was = prev ? clamp(prev.throttle) * (prev.live ? 1 : 0) : 0;
    if (was < 0.02 && th >= 0.02) this.ignition(th);
    else if (was >= 0.05 && th < 0.02) this.cutoff();

    // RCS: by cluster, each where it sits (S3) — else the single voice, panned to the side that fires
    const cl = s.rcsClusters;
    const firing = live > 0 && !!cl?.some((c) => c.level > 0);
    if (firing) this.clusterG ??= this.buildClusters();
    const heard = !!this.clusterG?.hear(firing, t);
    if (heard)
      this.clusters.forEach((c, k) => {
        const q = cl?.[k];
        const lv = q ? clamp(q.level) * live : 0;
        if (q) {
          set(c.panner.positionX, q.pos[0], 0.02);
          set(c.panner.positionY, q.pos[1], 0.02);
          set(c.panner.positionZ, q.pos[2], 0.02);
        }
        set(c.gain.gain, 0.5 * lv, 0.015);
        if (c.was < 0.05 && lv >= 0.05) this.valve(0, true, c.panner);
        else if (c.was >= 0.05 && lv < 0.05) this.valve(0, false, c.panner);
        c.was = lv;
      });
    const r = cl ? 0 : clamp(s.rcs) * live;
    if (r > 0) this.rcsV ??= this.buildRcs();
    const V = this.rcsV;
    if (V?.g.hear(r > 0, t)) {
      set(V.gain.gain, 0.9 * r, 0.02);
      set(V.pan.pan, clamp(s.rcsPan, -1, 1) * 0.7, 0.05);
      set(V.bp.frequency, (1500 + 900 * r) * (s.voice?.rcs ?? 1), 0.05);
    }
    const rWas = prev ? clamp(prev.rcs) * (prev.live ? 1 : 0) : 0;
    if (!cl && rWas < 0.05 && r >= 0.05) this.valve(s.rcsPan, true);
    else if (!cl && rWas >= 0.05 && r < 0.05) this.valve(s.rcsPan, false);

    // the cabin (S4): the hull's modes, the fan, the panel's beeps, the structure's creaks under the load and
    // the heat, the pressure regulator's sigh, the crew's breathing past 4 g
    const C = this.cab;
    const hear = s.hearing ?? (s.inside ? "cabin" : "outside");
    if (C) {
      const cabin = hear === "cabin" && s.aboard;
      set(C.eq1.gain, hear === "cabin" ? 5 : hear === "hull" ? 3 : 0, 0.3);
      set(C.eq2.gain, hear === "cabin" ? 4 : 0, 0.3);
      if (this.groups.fan!.hear(cabin, t)) set(C.fan.gain, cabin ? 0.012 : 0, 0.5);
      const pp = cabin && s.panel ? s.panel : [0, 0, -1];
      C.beepAt = [pp[0]!, pp[1]!, pp[2]!];
      set(C.beepPan.positionX, pp[0]!, 0.05);
      set(C.beepPan.positionY, pp[1]!, 0.05);
      set(C.beepPan.positionZ, pp[2]!, 0.05);
      const g = Math.max(s.g ?? 1, 0);
      const dt = prev ? Math.min(Math.max(t - (this.lastT || t), 0), 0.25) : 0;
      this.lastT = t;
      const dg = dt > 0 ? Math.abs(g - C.g) / dt : 0;
      C.g += (g - C.g) * Math.min(1, dt * 4);
      if (live && s.aboard && hear !== "outside" && dt > 0) {
        // (the structure creaks: as the load changes, under a heavy one, as the hull heats — a few a second
        // at most)
        const stress = Math.min(
          1.5 * Math.min(dg / 2, 1) + 0.25 * Math.max(g - 1.5, 0) + 0.15 * Math.min(Math.abs(s.heating ?? 0) / 20, 1),
          3,
        );
        if (Math.random() < stress * dt)
          this.creak(Math.min(0.15 + 0.25 * stress, 0.8) * (hear === "cabin" ? 1 : 0.6), (s.heating ?? 0) > 5);
        // (the pressure regulator: a soft sigh every half minute or so)
        if (cabin && t > C.nextHiss) {
          if (C.nextHiss > 0) this.burst(this.busses.ambience, 0.05, 2600, 1.4, 0.7);
          C.nextHiss = t + 25 + 20 * Math.random();
        }
      }
      // (breathing against the load: past 4 g, out of it under 3.6; faster and harder as it grows — a fighter
      // pilot's mask: heard at rest too, calm, some 14 a minute; passed out: nothing, a gasp as he comes to)
      const strained = C.breathing ? C.g > 3.6 : C.g > 4;
      C.breathing = cabin && live > 0 && !s.out && (strained || !!s.mask);
      if (s.out) C.nextBreath = t + 0.5;
      else if (this.wasOut && cabin) this.breath(0.32, 0.6);
      this.wasOut = !!s.out;
      if (C.breathing && t > C.nextBreath) {
        const k = strained ? Math.min((C.g - 3.6) / 4, 1) : 0;
        this.breath(strained ? 0.12 + 0.3 * k : 0.05, k);
        C.nextBreath = t + (strained ? Math.max(3.2 - 1.8 * k, 1.2) : 4.1 + 0.6 * Math.random());
      }
    }

    // the ground (S5): rolling, its tyres, the brakes, the joints of the runway's slabs; the touchdown's
    // chirps; the wind over the ground
    const G = s.ground;
    const loaded = !!G?.wheels.some((w) => w.load > 0);
    const on = loaded && live > 0;
    const v = on ? G!.speed : 0;
    if (on && v > 0.1) this.gnd ??= this.buildGround();
    const Gd = this.gnd;
    if (Gd?.g.hear(on && v > 0.1, t)) {
      const n = G?.wheels.length ?? 0;
      if (G && n) {
        const c = [0, 1, 2].map((k) => G.wheels.reduce((m, w) => m + w.pos[k]! / n, 0));
        set(Gd.pan.positionX, c[0]!, 0.05);
        set(Gd.pan.positionY, c[1]!, 0.05);
        set(Gd.pan.positionZ, c[2]!, 0.05);
      }
      set(Gd.roll.gain, on ? 1.1 * Math.min(v / 80, 1) ** 0.8 : 0, 0.08);
      set(Gd.rollLP.frequency, 50 + 2.5 * v, 0.1);
      set(Gd.hiss.gain, on ? 0.2 * Math.min(v / 100, 1) : 0, 0.08);
      set(Gd.squeal.gain, on && (G?.brake ?? 0) > 0 && v > 4 ? 0.018 * Math.min(v / 40, 1) : 0, 0.15);
      // (the slabs' joints every 15 m: a thump at the wheels, the rumble's beat)
      const dtG = prev ? Math.min(Math.max(t - this.groundT, 0), 0.25) : 0;
      if (on && v > 3) {
        this.jointDist += v * dtG;
        if (this.jointDist > 15) {
          this.jointDist %= 15;
          this.burst(Gd.pan, 0.25 * Math.min(v / 60, 1), 90, 0.09, 1.2);
          this.counts.joints++;
        }
      }
    }
    this.groundT = t;
    G?.wheels.forEach((w, k) => {
      if ((this.wheelLoads[k] ?? 0) <= 0 && w.load > 0 && G.speed > 15 && live) this.chirp(w.pos, Math.min(G.speed / 100, 1));
      this.wheelLoads[k] = w.load;
    });
    if (!G) this.wheelLoads = [];
    const gw = s.aboard && loaded ? 0.3 * Math.min((s.groundWind ?? 0) / 15, 1) : 0;
    if (gw > 0) this.groundWind ??= this.buildGroundWind();
    if (this.groundWind?.g.hear(gw > 0, t)) set(this.groundWind.gain.gain, gw, 0.5);

    // a station near (S6): its hum at it — through the structure, docked; else a game's licence, dulled
    const sn = s.station;
    const hum = !sn || !s.aboard ? 0 : sn.docked ? 0.09 : sn.dist < 400 ? 0.035 : 0;
    if (hum > 0) this.stn ??= this.buildStation();
    const St = this.stn;
    if (St?.g.hear(hum > 0, t)) {
      if (sn) this.place(St.pan, sn.pos, 0.05);
      set(St.gain.gain, hum, 0.6);
    }
    this.worksFrame(s, t);

    // cabin
    const aboard = s.aboard ? 1 : 0;
    if (aboard) this.life ??= this.buildLife();
    const a = this.life;
    if (a?.g.hear(aboard > 0, t)) {
      set(a.hum.gain, aboard * (s.inside ? 0.05 : 0.012), 0.5);
      set(a.air.gain, aboard * (s.inside ? 0.05 : 0.01), 0.5);
      const wheelSpeed = clamp(Math.abs(s.spin) / 0.6);
      const wheelWork = clamp(Math.abs(s.torque) / 0.4);
      set(a.wheel.gain, aboard * live * (s.inside ? 1 : 0.2) * (0.006 + 0.03 * wheelWork) * (0.3 + wheelSpeed), 0.15);
      set(a.wheelOsc.frequency, 220 + 900 * wheelSpeed + 200 * wheelWork, 0.2);
      set(a.wheelOsc2.frequency, 2 * (220 + 900 * wheelSpeed + 200 * wheelWork) * 1.003, 0.2);
    }
    // wind ∝ dynamic pressure (½ρv²), its pitch with the speed
    const wg = aboard * 0.6 * Math.sqrt(clamp((air * s.airspeed * s.airspeed) / 2.5e5));
    if (wg > 1e-3) this.wind ??= this.buildWind();
    if (this.wind?.g.hear(wg > 1e-3, t)) {
      set(this.wind.gain.gain, wg, 0.25);
      set(this.wind.bp.frequency, 200 + clamp(s.airspeed / 2000) * 1800, 0.3);
    }
    const plasma = aboard * clamp(s.plasma ?? 0);
    if (plasma > 0) this.shock ??= this.buildShock();
    if (this.shock?.g.hear(plasma > 0, t)) {
      set(this.shock.roar.gain, 2.2 * plasma ** 1.5, 0.3);
      set(this.shock.hiss.gain, 0.18 * plasma ** 2, 0.3);
    }
    const buffet = aboard * clamp(s.buffet ?? 0);
    if (buffet > 0) this.buffet ??= this.buildBuffet();
    if (this.buffet?.g.hear(buffet > 0, t)) set(this.buffet.gain.gain, (s.inside ? 1.6 : 0.6) * buffet ** 1.5, 0.15);

    // the rain (P5): outside, its hiss and the drops on the ground; in the cabin, the canopy drummed — the
    // drops met faster in flight: denser and louder with the speed, a roar past ~100 m/s
    const k = clamp(s.rain ?? 0, 0, 1.3);
    if (k > 0) this.rainV ??= this.buildRain();
    const R = this.rainV;
    if (R && this.rainG!.hear(k > 0, t)) {
      const kk = clamp(k);
      const cab = s.hearing === "cabin" || (s.hearing === undefined && s.inside);
      const fast = clamp(s.airspeed / 90, 0, 1.5);
      const dense = clamp(kk * 0.6 + 0.6 * fast * kk + (0.3 * Math.max(k - 1, 0)) / 0.3);
      set(R.hissOut.gain, cab ? 0 : 0.11 * k, 0.4);
      set(R.patOut.gain, cab ? 0 : 0.06 * kk * (1 - dense), 0.4);
      set(R.patOutDense.gain, cab ? 0 : 0.07 * kk * dense, 0.4);
      set(R.drum.gain, cab ? 0.22 * kk * (1 - dense) : 0, 0.3);
      set(R.drumDense.gain, cab ? 0.2 * kk * dense * (1 + 0.6 * fast) : 0, 0.3);
      set(R.hissIn.gain, cab ? 0.045 * k * (1 + fast) : 0, 0.4);
    }

    // the sea (audio/sea-voice.ts): on the world's bus as the rain, a cabin's walls its own — a free camera has no craft's air to hear by
    const sea = s.sea ?? null;
    if (sea) this.seaV ??= this.buildSea();
    const W = this.seaV;
    if (W?.g.hear(!!sea, t)) {
      const cab = s.hearing === "cabin" || (s.hearing === undefined && s.inside);
      set(W.through.frequency, Math.min(sea?.through ?? 18_000, cab ? 900 : 18_000), 0.08);
      set(W.muffle.gain, cab ? 0.35 : 1, 0.1);
      set(W.surf.gain, sea?.surf ?? 0, 0.8);
      set(W.chop.gain, sea?.chop ?? 0, 0.8);
      set(W.edge.gain, sea?.edge?.gain ?? 0, 0.15);
      if (sea?.edge) {
        set(W.edgeLow.frequency, sea.edge.cutoff, 0.5);
        this.place(W.edgeAt, sea.edge.at, 0.2);
      }
      W.breakers.forEach((n, i) => {
        const b = sea?.breakers[i] ?? null;
        // (a crash comes at once, a voice let go fades: what is left of its foam)
        set(n.roar.gain, b?.roar ?? 0, b ? 0.06 : 0.4);
        set(n.hiss.gain, b ? 0.35 * b.hiss : 0, b ? 0.09 : 0.9);
        if (!b) return;
        set(n.low.frequency, b.cutoff, 0.2);
        set(n.air.frequency, airCutoff(Math.hypot(...b.at), 1), 0.2);
        this.place(n.panner, b.at, 0.12);
      });
    }
  }

  /**
   * The end of the game's frame, every one: a continuous voice nobody asked for since a moment — its craft left, its page closed,
   * the flight held, the stage that feeds it failed — lets go. No voice depends on being told to stop.
   */
  settle() {
    const ctx = this.ctx;
    if (!ctx || !this.running) return;
    const t = ctx.currentTime;
    const stale = (k: keyof typeof this.fed) => t - this.fed[k] > STALE_S;
    if (this.other && stale("other")) this.othersSet(null);
    if (this.otherDrone && stale("otherDrone")) this.otherDroneSet(null);
    if (this.otherHeli && stale("otherHeli")) this.otherHeliSet(null);
    if (this.jets.length && stale("traffic")) this.trafficSet([]);
    if (this.gun && stale("gun")) this.gunSet(false);
    if (this.hissStatic > 0 && stale("static")) this.radioNoise(0);
    this.groups["radio-hiss"]?.hear(Math.max(this.hissLine, this.hissStatic) > 0 && this.enabled, t);
    if (this.last && stale("update")) {
      this.follow({ ...this.last, live: false, aboard: false, rain: 0 });
      this.craft?.stop();
    }
  }

  /** The structure creaking: a groan (a resonance gliding down) — or, as the hull heats, the ticks of the
   *  panels expanding. */
  private creak(level: number, thermal: boolean) {
    this.counts.creaks++;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const out = this.busses.ambience;
    if (thermal && Math.random() < 0.6) {
      // (a few ticks, a metal panel's)
      const n = 1 + Math.floor(Math.random() * 3);
      for (let k = 0; k < n; k++) this.burst(out, level * 0.7, 2200 + 1800 * Math.random(), 0.03, 6, k * (0.04 + 0.08 * Math.random()));
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const f0 = 180 + 700 * Math.random();
    const bp = new BiquadFilterNode(ctx, { type: "bandpass", Q: 18 });
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.exponentialRampToValueAtTime(f0 * (0.6 + 0.25 * Math.random()), t + 0.35);
    const g = ctx.createGain();
    const dur = 0.18 + 0.35 * Math.random();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(bp).connect(g).connect(out);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  /** A breath under load (`k` 0…1: the strain): the inhalation through the teeth, a held grunt, the
   *  exhalation — noise through the mouth's formants. */
  private breath(level: number, k: number) {
    this.counts.breaths++;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const out = this.busses.ambience;
    const part = (at: number, dur: number, f0: number, f1: number, q: number, lv: number) => {
      const src = ctx.createBufferSource();
      src.buffer = this.white;
      const bp = new BiquadFilterNode(ctx, { type: "bandpass", Q: q });
      bp.frequency.setValueAtTime(f0, t + at);
      bp.frequency.linearRampToValueAtTime(f1, t + at + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t + at);
      g.gain.linearRampToValueAtTime(lv, t + at + dur * 0.35);
      g.gain.linearRampToValueAtTime(0, t + at + dur);
      src.connect(bp).connect(g).connect(out);
      src.start(t + at, Math.random());
      src.stop(t + at + dur + 0.05);
    };
    const inh = 0.55 - 0.2 * k;
    part(0, inh, 1400, 2100, 2.5, level);
    // (the strain's grunt: the glottis closed against the load — the anti-g manoeuvre)
    if (k > 0.25) {
      const o = new OscillatorNode(ctx, { type: "sawtooth", frequency: 95 + 20 * k });
      const lp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 500 });
      const g = ctx.createGain();
      const at = t + inh + 0.05;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(level * 0.25 * k, at + 0.05);
      g.gain.linearRampToValueAtTime(0, at + 0.28);
      o.connect(lp).connect(g).connect(out);
      o.start(at);
      o.stop(at + 0.32);
    }
    part(inh + 0.12 + 0.2 * k, 0.6 - 0.15 * k, 900, 600, 2, level * 0.8);
  }

  private ignition(th: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // a low thump, a burst of hiss
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.7 * (0.5 + th), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    o.connect(g).connect(this.busses.engine);
    o.start(t);
    o.stop(t + 0.65);
    this.burst(this.busses.engine, 0.35, 900, 0.25, 0.8);
  }

  private cutoff() {
    this.burst(this.busses.engine, 0.12, 500, 0.5, 0.6);
  }

  /** An RCS valve: a pop when it opens, a softer one when it shuts — panned, or into a cluster's panner. */
  private valve(pan: number, open: boolean, at?: AudioNode) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const hp = ctx.createBiquadFilter();
    hp.type = "bandpass";
    hp.frequency.value = open ? 1700 : 1100;
    hp.Q.value = 2.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(open ? 0.35 : 0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (open ? 0.05 : 0.08));
    if (at) src.connect(hp).connect(g).connect(at);
    else {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1) * 0.7;
      src.connect(hp).connect(g).connect(p).connect(this.busses.rcs);
    }
    src.start(t, Math.random());
    src.stop(t + 0.12);
  }

  /** A burst of filtered noise (a puff, a thud's tail). */
  private burst(out: AudioNode, level: number, freq: number, dur: number, q = 1, at = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.4), t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  // ------------------------------------------------------------------------------ beeps
  /**
   * One tone of the flight computer: a clean oscillator with a soft attack and an exponential
   * decay, a touch of a second partial (a small speaker's colour).
   */
  private tone(
    freq: number,
    at: number,
    dur: number,
    o: { level?: number; type?: OscillatorType; to?: number; out?: AudioNode; partial?: number; attack?: number } = {},
  ) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + at;
    const level = o.level ?? 0.25;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + (o.attack ?? 0.006));
    g.gain.setTargetAtTime(0, t + dur * 0.55, dur * 0.22);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 5200;
    g.connect(lp).connect(o.out ?? this.busses.beeps);
    const osc = ctx.createOscillator();
    osc.type = o.type ?? "sine";
    osc.frequency.setValueAtTime(freq, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    osc.connect(g);
    osc.start(t);
    osc.stop(t + dur * 2 + 0.05);
    if (o.partial) {
      const p = ctx.createOscillator();
      p.type = "sine";
      p.frequency.setValueAtTime(freq * 2.01, t);
      if (o.to) p.frequency.exponentialRampToValueAtTime(o.to * 2.01, t + dur);
      const pg = ctx.createGain();
      pg.gain.value = o.partial;
      p.connect(pg).connect(g);
      p.start(t);
      p.stop(t + dur * 2 + 0.05);
    }
  }

  /** A bell (two-operator FM): chimes for arrivals and changes of sphere of influence. */
  private bell(freq: number, at: number, level = 0.18, dur = 1.6) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + at;
    const car = ctx.createOscillator();
    car.frequency.value = freq;
    const mod = ctx.createOscillator();
    mod.frequency.value = freq * 3.5;
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(freq * 2.2, t);
    mg.gain.exponentialRampToValueAtTime(freq * 0.05, t + dur);
    mod.connect(mg).connect(car.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    car.connect(g).connect(this.busses.beeps);
    car.start(t);
    mod.start(t);
    car.stop(t + dur + 0.05);
    mod.stop(t + dur + 0.05);
  }

  /** what an approach made heard (PLAN-APPROCHES AP9 — tests): the idents keyed, the last; each marker's passages */
  private heard = { idents: 0, lastIdent: "", markers: { O: 0, M: 0, I: 0 } as Record<MarkerKind, number> };
  /** the marker sounding now and the audio clock its keying is scheduled to [s] */
  private mk: { kind: MarkerKind | null; until: number } = { kind: null, until: 0 };

  /** A localizer's ident keyed in Morse (1 020 Hz, some 7 words a minute), on the beeps' bus (PLAN-APPROCHES AP9). */
  morse(ident: string) {
    if (!this.ctx || !this.enabled) return;
    for (const k of morseTimes(ident)) this.tone(IDENT_HZ, k.at, k.dur, { level: 0.1, type: "sine", attack: 0.004 });
    this.heard.idents++;
    this.heard.lastIdent = ident;
  }

  /** The marker beacon heard now (null: none): its keying scheduled half a second ahead while it lasts — called every frame. */
  marker(kind: MarkerKind | null) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (kind !== this.mk.kind) {
      this.mk = { kind, until: now };
      if (kind) this.heard.markers[kind]++;
    }
    if (!kind || !this.enabled) return;
    const M = MARKERS[kind];
    for (let n = 0; this.mk.until < now + 0.5 && n < 16; n++) {
      const at = Math.max(this.mk.until - now, 0);
      for (const k of M.keys) this.tone(M.hz, at + k.at, k.dur, { level: 0.08, type: "sine", attack: 0.004 });
      this.mk.until = now + at + M.period;
    }
  }

  /** What an approach made heard so far (tests). */
  approachHeard() {
    return { ...this.heard, markers: { ...this.heard.markers }, marker: this.mk.kind };
  }

  /** Plays a cue of the flight computer (or of the interface). */
  play(cue: Cue, arg = 0) {
    this.tape?.rec("play", [cue, arg]);
    if (!this.running || !this.enabled) return;
    const T = (f: number, at: number, dur: number, o?: Parameters<SoundEngine["tone"]>[3]) => this.tone(f, at, dur, o);
    switch (cue) {
      case "sas-on":
        T(988, 0, 0.07, { partial: 0.15 });
        T(1319, 0.08, 0.1, { partial: 0.15 });
        break;
      case "sas-off":
        T(1319, 0, 0.07, { partial: 0.15 });
        T(988, 0.08, 0.12, { partial: 0.15 });
        break;
      // (a hold: one blip, its pitch naming the mode — arg: 0…8)
      case "hold":
        T(1047 * 2 ** ((arg % 9) / 12), 0, 0.09, { level: 0.22, partial: 0.2 });
        T(1568, 0.1, 0.05, { level: 0.12 });
        break;
      case "hold-off":
        T(784, 0, 0.08, { level: 0.18 });
        break;
      case "auto-on":
        [659, 880, 1175].forEach((f, i) => T(f, i * 0.075, 0.09, { level: 0.2, partial: 0.12 }));
        break;
      case "auto-off":
        [1175, 880, 659].forEach((f, i) => T(f, i * 0.075, 0.09, { level: 0.18 }));
        break;
      case "warp-up":
        T(1400 + 90 * arg, 0, 0.035, { level: 0.14, type: "triangle" });
        break;
      case "warp-down":
        T(1100 + 60 * arg, 0, 0.035, { level: 0.14, type: "triangle" });
        break;
      case "target":
        T(1568, 0, 0.35, { level: 0.14 });
        T(2093, 0.06, 0.4, { level: 0.07 });
        break;
      // (PLAN-SCANNER-AAA SC7 — the scanner: a pulse, a sonar's ping falling away and its two echoes, its pitch naming the mode —
      // arg 0…4 —; the held scan, a rising and a falling pair)
      case "scan-pulse": {
        const f = 1320 * 2 ** ((arg % 5) / 12);
        T(f, 0, 0.5, { level: 0.2, to: f * 0.62, partial: 0.1, attack: 0.003 });
        T(f * 0.62, 0.42, 0.35, { level: 0.06, to: f * 0.5 });
        T(f * 0.5, 0.78, 0.3, { level: 0.03, to: f * 0.42 });
        break;
      }
      case "scan-on":
        T(880, 0, 0.12, { level: 0.16, to: 1320, partial: 0.12 });
        T(1760, 0.12, 0.22, { level: 0.1, type: "triangle" });
        break;
      case "scan-off":
        T(1320, 0, 0.14, { level: 0.14, to: 660 });
        break;
      case "soi":
        this.bell(784, 0);
        this.bell(1175, 0.18, 0.12);
        break;
      case "arrive":
        this.bell(988, 0, 0.16);
        this.bell(1319, 0.14, 0.13);
        this.bell(1976, 0.28, 0.08, 2.2);
        break;
      case "node-tick":
        T(1000, 0, 0.06, { level: 0.2, type: "square", partial: 0 });
        break;
      case "node-go":
        T(1500, 0, 0.45, { level: 0.2, type: "square" });
        break;
      case "burn-end":
        T(1200, 0, 0.07, { level: 0.2 });
        T(1200, 0.12, 0.07, { level: 0.2 });
        break;
      case "boom":
        this.boomAt(1, arg);
        break;
      case "transonic":
        // (aboard, through Mach 1: no boom — one's own is never heard —, the airframe's shudder)
        this.burst(this.busses.worldIn, 0.6, 70, 0.9, 0.7);
        this.burst(this.busses.worldIn, 0.35, 160, 0.6, 1.2, 0.15);
        this.counts.transonic++;
        break;
      case "touchdown":
        this.burst(this.busses.engine, 0.6, 220, 0.4, 0.7);
        T(880, 0.25, 0.08, { level: 0.18 });
        T(1320, 0.36, 0.14, { level: 0.18 });
        break;
      case "liftoff":
        T(660, 0, 0.1, { level: 0.18 });
        T(990, 0.12, 0.1, { level: 0.18 });
        T(1320, 0.24, 0.18, { level: 0.18 });
        break;
      case "error":
        T(185, 0, 0.18, { level: 0.2, type: "square" });
        T(175, 0.2, 0.22, { level: 0.2, type: "square" });
        break;
      case "notify":
        T(1175, 0, 0.08, { level: 0.1 });
        T(1568, 0.07, 0.14, { level: 0.08 });
        break;
      case "precision-on":
        T(2093, 0, 0.04, { level: 0.1 });
        T(2637, 0.05, 0.05, { level: 0.1 });
        break;
      case "precision-off":
        T(2637, 0, 0.04, { level: 0.1 });
        T(2093, 0.05, 0.05, { level: 0.1 });
        break;
      case "mount":
        this.burst(this.busses.ui, 0.12, 1800, 0.08, 1.5);
        T(740, 0.02, 0.06, { level: 0.08, out: this.busses.ui });
        break;
      case "click":
        this.burst(this.busses.ui, 0.2, 3200, 0.025, 3);
        break;
      case "hover":
        this.burst(this.busses.ui, 0.05, 4800, 0.015, 4);
        break;
      case "open":
        T(620, 0, 0.06, { level: 0.08, to: 900, out: this.busses.ui });
        break;
      case "close":
        T(900, 0, 0.06, { level: 0.07, to: 600, out: this.busses.ui });
        break;
      case "dock": {
        // (the capture: the rings meet — a thud through the structure —; the hooks' motor; the latches,
        // one after the other; the last one hard: hard-mated)
        const L = this.busses.worldIn;
        this.burst(L, 0.9, 110, 0.5, 0.8);
        this.burst(L, 0.4, 1800, 0.08, 4, 0.02);
        T(220, 0.6, 1.6, { level: 0.05, type: "sawtooth", to: 260, out: L, attack: 0.2 });
        for (let k = 0; k < 6; k++) this.burst(L, 0.35, 2400 - 150 * k, 0.04, 6, 2.3 + 0.18 * k);
        this.burst(L, 0.8, 150, 0.35, 0.9, 3.5);
        this.counts.docks++;
        break;
      }
      case "undock":
        // (the hooks open, the springs push: a release's clank, a soft thrust's hiss)
        this.burst(this.busses.worldIn, 0.6, 600, 0.15, 3);
        this.burst(this.busses.worldIn, 0.7, 120, 0.4, 0.8, 0.12);
        this.burst(this.busses.worldIn, 0.15, 3000, 0.8, 0.6, 0.2);
        this.counts.docks++;
        break;
      case "crash":
        this.burst(this.busses.engine, 1, 160, 1.4, 0.5);
        this.burst(this.busses.engine, 0.6, 1200, 0.6, 0.8, 0.05);
        break;
      case "wormhole":
        T(110, 0, 2.5, { level: 0.2, to: 55, attack: 0.6 });
        T(165, 0.2, 2.2, { level: 0.1, to: 330, attack: 0.8 });
        this.bell(523, 1.2, 0.1, 3);
        break;
    }
  }

  // ------------------------------------------------------------------------------ a fight (PLAN-F35 F10)
  private gun: { g: GainNode; nodes: AudioScheduledSourceNode[] } | null = null;

  /**
   * Each frame of a fight: the gun's roar while it fires (the GAU-22/A's 55 rounds a second — a buzz at that
   * rate through the airframe, its crackle). (The missile warning is an alarm: audio/alarms.ts.)
   */
  combatFrame(firing: boolean) {
    this.tape?.rec("combatFrame", [firing]);
    this.gunSet(firing);
  }
  private gunSet(asked: boolean) {
    const firing = asked && this.enabled;
    if (!this.running || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    if (firing) this.fed.gun = t;
    if (firing && !this.gun) {
      const g = new GainNode(ctx, { gain: 0 });
      g.gain.setTargetAtTime(0.55, t, 0.01);
      const osc = new OscillatorNode(ctx, { type: "sawtooth", frequency: 55 });
      const lp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 900, Q: 0.8 });
      const noise = ctx.createBufferSource();
      noise.buffer = this.white;
      noise.loop = true;
      const bp = new BiquadFilterNode(ctx, { type: "bandpass", frequency: 1800, Q: 0.7 });
      const ng = new GainNode(ctx, { gain: 0.35 });
      // (the noise chopped at the firing rate: each round's crack)
      const am = new OscillatorNode(ctx, { type: "square", frequency: 55 });
      const amg = new GainNode(ctx, { gain: 0.3 });
      am.connect(amg).connect(ng.gain);
      osc.connect(lp).connect(g);
      noise.connect(bp).connect(ng).connect(g);
      g.connect(this.busses.engine);
      for (const n of [osc, noise, am]) n.start(t);
      this.gun = { g, nodes: [osc, noise, am] };
    } else if (!firing && this.gun) {
      const G = this.gun;
      G.g.gain.setTargetAtTime(0, t, 0.03);
      for (const n of G.nodes) n.stop(t + 0.2);
      this.gun = null;
    }
  }

  /** A fight's one-shot: the player's missile off (its motor's roar going away), an explosion — late by the sound's travel,
   *  quieter and duller with the distance —, a hit on the jet. */
  combatCue(cue: "launch" | "explode" | "hit", o: { dist?: number; size?: number } = {}) {
    this.tape?.rec("combatCue", [cue, o]);
    if (!this.running || !this.enabled || !this.ctx) return;
    const E = this.busses.engine;
    switch (cue) {
      case "launch":
        this.burst(E, 0.9, 500, 2.2, 0.6);
        this.burst(E, 0.6, 140, 1.6, 0.7);
        break;

      case "explode": {
        const d = o.dist ?? 1000;
        const s = o.size ?? 1;
        const lvl = Math.min(1, (s * 400) / Math.max(d, 80));
        if (lvl < 0.02) break;
        const at = Math.min(d / 340, 12);
        this.burst(this.busses.world, lvl, 70, 2.8 + s, 0.6, at);
        if (d < 4000) this.burst(this.busses.world, lvl * 0.7, 900, 0.5, 0.8, at);
        break;
      }
      case "hit":
        this.burst(E, 1, 300, 0.6, 0.6);
        this.burst(E, 0.8, 90, 1.4, 0.6, 0.02);
        break;
    }
  }

  /**
   * A radio line's frame (PLAN-TARS T1) — the system's voice cannot be filtered, the radio is heard round
   * it: at its start Quindar's intro tone (2525 Hz, 250 ms, as Apollo's capcom keyed) and the squelch's
   * click, a hiss in the voice's band while it is said; at its end the outro tone (2475 Hz) and the
   * squelch's tail. `static` 0…1: the hiss louder (a radio blackout's, T3).
   */
  radio(on: boolean, staticLevel = 0) {
    // (the hiss follows whether heard or not: a line that ends muted must not leave it on)
    this.hissLine = on ? 0.012 + 0.16 * clamp(staticLevel) : 0;
    this.hiss(on ? 0.02 : 0.08);
    if (!this.running || !this.enabled) return;
    const out = this.busses.voice;
    this.tone(on ? 2525 : 2475, 0, 0.25, { level: 0.07, type: "sine", out });
    this.burst(out, 0.09, 2600, on ? 0.06 : 0.14, 0.8, on ? 0.25 : 0);
  }

  private hiss(tau: number) {
    const v = Math.max(this.hissLine, this.hissStatic);
    const ctx = this.ctx;
    if (!ctx || !this.busses || (!this.radioHiss && (v === 0 || !this.enabled))) return;
    if (!this.radioHiss) {
      const g = new GainNode(ctx, { gain: 0 });
      this.loop(this.white)
        .connect(new BiquadFilterNode(ctx, { type: "bandpass", frequency: 1800, Q: 0.7 }))
        .connect(g)
        .connect(this.group("radio-hiss", this.busses.voice).out);
      this.radioHiss = g;
    }
    this.groups["radio-hiss"]!.hear(v > 0, ctx.currentTime);
    this.put(this.radioHiss.gain, v, tau);
  }

  /** The score's way out (audio/music.ts): the context and the music bus, once the sound runs. */
  musicOut(): { ctx: AudioContext; bus: GainNode } | null {
    return this.running && this.enabled && this.ctx ? { ctx: this.ctx, bus: this.busses.music } : null;
  }

  /**
   * TARS's voice played (PLAN-TARS T5a): the samples of audio/formant.ts through a robot's timbre — the
   * voice's presence lifted, a short metallic comb (a small resonant chassis), a gentle saturation — placed
   * behind the pilot on the right in the cabin (his seat), ahead from outside; on the voice bus. Resolves
   * when it has been said (null: the sound not running).
   */
  playRobot(
    samples: Float32Array,
    sampleRate: number,
    inside: boolean,
    effect: "robot" | "clean" | "radio" = "robot",
  ): Promise<void> | null {
    if (!this.running || !this.enabled || !this.ctx) return null;
    const ctx = this.ctx;
    const src =
      effect === "robot"
        ? robotVoice(ctx, samples, sampleRate, this.busses.voice, inside, this.hrtf)
        : plainVoice(ctx, samples, sampleRate, this.busses.voice, inside, this.hrtf, effect === "radio");
    this.robotSrc = src;
    return new Promise((done) => {
      src.onended = () => {
        if (this.robotSrc === src) this.robotSrc = null;
        done();
      };
    });
  }

  /** A voice played as its sound comes (audit TA-22: a Deepgram line heard ≈ 0.8 s after it is asked, not after the
   *  whole of it — up to 6.8 s measured); null: no sound now. Its parts follow one another without a gap. */
  playStream(sampleRate: number, inside: boolean, effect: "robot" | "clean" | "radio" = "robot"): VoiceStream | null {
    if (!this.running || !this.enabled || !this.ctx) return null;
    const ctx = this.ctx;
    const ch = voiceChain(ctx, this.busses.voice, inside, this.hrtf, effect);
    const live = new Set<AudioBufferSourceNode>();
    let next = 0;
    let ended = false;
    let over = false;
    let heard: () => void = () => {};
    const done = new Promise<void>((r) => (heard = r));
    const finish = () => {
      if (over || !ended || live.size) return;
      over = true;
      setTimeout(ch.release, 300);
      if (this.stream === S) this.stream = null;
      heard();
    };
    const S: VoiceStream = {
      push: (samples) => {
        if (ended || !samples.length) return;
        const buf = ctx.createBuffer(1, samples.length, sampleRate);
        buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
        const src = new AudioBufferSourceNode(ctx, { buffer: buf });
        src.connect(ch.input);
        // (the first part a little ahead — the next ones' jitter absorbed —, each after the one before; a part come after
        // the one before had ended: a gap heard, counted)
        if (next && ctx.currentTime > next) this.voiceGaps++;
        const at = Math.max(ctx.currentTime + (next ? 0.02 : 0.12), next);
        src.start(at);
        next = at + buf.duration;
        live.add(src);
        src.onended = () => {
          live.delete(src);
          finish();
        };
      },
      end: () => {
        ended = true;
        finish();
      },
      stop: () => {
        ended = true;
        for (const src of live)
          try {
            src.stop();
          } catch {}
        live.clear();
        finish();
      },
      done,
    };
    this.stopRobot();
    this.stream = S;
    return S;
  }

  /** The radio's hiss alone, asked every frame it lasts (the blackout's static — PLAN-TARS T3): 0 off … 1 loud. */
  radioNoise(level: number) {
    if (level > 0) this.fed.static = this.ctx?.currentTime ?? 0;
    this.hissStatic = level > 0 ? 0.012 + 0.16 * Math.min(level, 1) : 0;
    this.hiss(0.3);
  }

  /**
   * An aircraft's recorded voices this frame (the A320's — src/a320/sound, audio/samples.ts; null: all faded out), the
   * ear (inside the cabin or not; the ship's places into its frame), the frame's time [s]. The engines' sounds go the
   * ship's way to the ear (the thrusters' bus: the engines' mix, into the listener's path — the cabin's low-pass inside,
   * update()'s), the alarms into the alarms' channel, the callouts into the voices', the switches' clicks into the
   * interface's; paused: all silent.
   */
  craftFrame(voices: CraftVoice[] | null, ear: Ear, dt: number) {
    // (taped with each voice's place as the ear has it now — the ear's function not copied)
    this.tape?.rec("craftFrame", [voices, { inside: ear.inside, at: voices?.map((v) => (v.pos ? ear.toEar(v.pos) : null)) ?? [] }, dt]);
    const ctx = this.ctx;
    if (!ctx || !this.busses || !this.running) return;
    if (!this.craft) {
      if (!voices?.length) return;
      const B = this.busses;
      this.craft = new CraftVoices(
        ctx,
        B.rcs,
        B.rcs,
        (id) =>
          id.startsWith("alarm/")
            ? B.alerts
            : id.startsWith("gpws/")
              ? B.voice
              : id.startsWith("beep/")
                ? B.beeps
                : id.startsWith("click/")
                  ? B.ui
                  : B.rcs,
        () => (this.hrtf ? "HRTF" : "equalpower"),
      );
    }
    // (muted: its one-shots passed over — none played late when the sound is back —, no recording looped for nothing)
    if (this.enabled) this.craft.frame(voices, ear, dt, this.last?.live ?? true);
    else this.craft.frame(voices?.filter((v) => !v.loop) ?? null, ear, dt, false);
  }

  /**
   * A recording played once (or looped) on a bus — the ECAM's chimes, the GPWS's callouts (A12) —: its gain; an id — a
   * new play of the same id stops the old one (a callout repeating). Its stop. Nothing without sound; played as soon as
   * the recording is decoded, unless stopped meanwhile.
   */
  playSample(url: string, o: { bus?: "alerts" | "beeps" | "ui" | "voice"; gain?: number; id?: string; loop?: boolean } = {}): () => void {
    const ctx = this.ctx;
    if (!ctx || !this.busses || !this.enabled) return () => {};
    if (o.id) this.samplesOn.get(o.id)?.();
    this.bank ??= new SampleBank(ctx);
    let src: AudioBufferSourceNode | null = null;
    let stopped = false;
    const stop = () => {
      stopped = true;
      try {
        src?.stop();
      } catch {}
      if (o.id && this.samplesOn.get(o.id) === stop) this.samplesOn.delete(o.id);
    };
    if (o.id) this.samplesOn.set(o.id, stop);
    void this.bank.load(url).then((buf) => {
      if (!buf || stopped || this.ctx !== ctx) return;
      const s = new AudioBufferSourceNode(ctx, { buffer: buf, loop: !!o.loop });
      src = s;
      const g = new GainNode(ctx, { gain: o.gain ?? 1 });
      s.connect(g).connect(this.busses[o.bus ?? "beeps"]);
      s.onended = () => {
        s.disconnect();
        g.disconnect();
        if (o.id && this.samplesOn.get(o.id) === stop) this.samplesOn.delete(o.id);
      };
      s.start();
    });
    return stop;
  }

  /**
   * The alarm's tone this frame (audio/alarms.ts: the one the board lets sound; null: none). Its notes are written a tenth of a
   * second ahead, no further: not asked again, it is over — there is no timer to forget. Changed or stopped: cut at once.
   */
  alarmTone(tone: ToneId | null) {
    const A = this.alarm;
    const ctx = this.ctx;
    const on = this.running && this.enabled && !!ctx;
    const want = on ? tone : null;
    if (want !== A.tone) {
      // (the old notes behind a gate of their own, shut: the new tone does not wait for them)
      if (A.gate && ctx) {
        const g = A.gate;
        g.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
        setTimeout(() => g.disconnect(), 200);
      }
      A.gate = null;
      // (back within its own period — a condition that flickers —: on its beat, not started over)
      if (want && want !== this.lastTone) A.next = 0;
      if (want) this.lastTone = want;
      A.tone = want;
    }
    if (!want || !ctx) return;
    if (!A.gate) {
      A.gate = new GainNode(ctx, { gain: 1 });
      A.gate.connect(this.busses.alerts);
    }
    const now = ctx.currentTime;
    if (A.next < now) A.next = now;
    // (counted before the first is written: the loop ends whatever the beat does)
    const { every } = TONES[want];
    const due = Math.max(0, Math.ceil((now + 0.1 - A.next) / every));
    for (let k = 0; k < due; k++) this.notes(want, A.next + k * every - now, A.gate);
    A.next += due * every;
  }
  private lastTone: ToneId | null = null;
  /** the alarm's tone sounding now (tests, the panel) */
  get alarmNow() {
    return this.alarm.tone;
  }

  private notes(tone: ToneId, at: number, out: AudioNode) {
    for (const [f, t, dur, o] of TONES[tone].notes) this.tone(f, at + t, dur, { ...o, out });
  }

  /** An alarm's tone heard once, to learn it (the sound panel's « listen »). */
  tryTone(tone: ToneId) {
    if (this.running && this.enabled) this.notes(tone, 0, this.busses.alerts);
  }
}

/** TARS's voice's chain (PLAN-TARS T5a): its samples, the robot's timbre — the presence lifted, a short
 *  metallic comb (a small resonant chassis), a gentle saturation —, placed (his seat in the cabin, ahead from
 *  outside), into `out`; started. Its source (to stop it). Any context: the game's, or an offline one (its
 *  measurement). */
export function robotVoice(
  ctx: BaseAudioContext,
  samples: Float32Array,
  sampleRate: number,
  out: AudioNode,
  inside: boolean,
  hrtf: boolean,
): AudioBufferSourceNode {
  return playThrough(ctx, samples, sampleRate, voiceChain(ctx, out, inside, hrtf, "robot"));
}

/**
 * A natural voice played (Deepgram's): as it is — its low rumble cut, its presence a touch lifted —, or through a
 * radio's band (300–3 400 Hz, a little clipping: mission control, the tower); placed beside the pilot in the
 * cockpit, before him outside.
 */
export function plainVoice(
  ctx: BaseAudioContext,
  samples: Float32Array,
  sampleRate: number,
  out: AudioNode,
  inside: boolean,
  hrtf: boolean,
  radio: boolean,
): AudioBufferSourceNode {
  return playThrough(ctx, samples, sampleRate, voiceChain(ctx, out, inside, hrtf, radio ? "radio" : "clean"));
}

/** One sound played through a voice's chain, the chain let go a little after it ends. */
function playThrough(ctx: BaseAudioContext, samples: Float32Array, sampleRate: number, ch: VoiceChain): AudioBufferSourceNode {
  const buf = ctx.createBuffer(1, samples.length, sampleRate);
  buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
  const src = new AudioBufferSourceNode(ctx, { buffer: buf });
  src.connect(ch.input);
  src.start();
  src.addEventListener("ended", () => setTimeout(ch.release, 300));
  return src;
}

/** A voice's chain of effects: where its sound goes in, and its letting go. */
/** (DS9) A rotor's voice: its blades' tone, its motor's whine, its broadband, its imbalance's beat. */
interface RotorNodes {
  toneOsc: OscillatorNode;
  toneLP: BiquadFilterNode;
  tone: GainNode;
  whineOsc: OscillatorNode;
  whineBP: BiquadFilterNode;
  whine: GainNode;
  noiseBP: BiquadFilterNode;
  noise: GainNode;
  am: GainNode;
  lfo: OscillatorNode;
  lfoDepth: GainNode;
}

interface VoiceChain {
  input: AudioNode;
  release: () => void;
}

/**
 * A voice's chain: TARS's grit (robot: its presence lifted, a short comb, a soft saturation), a natural voice (clean), or a
 * radio's band (radio); placed beside the pilot in the cockpit, before him outside (the radio: before him always).
 */
function voiceChain(
  ctx: BaseAudioContext,
  out: AudioNode,
  inside: boolean,
  hrtf: boolean,
  effect: "robot" | "clean" | "radio",
): VoiceChain {
  const beside = inside && effect !== "radio";
  const pan = new PannerNode(ctx, {
    panningModel: hrtf ? "HRTF" : "equalpower",
    distanceModel: "inverse",
    refDistance: 1,
    rolloffFactor: 0.2,
    positionX: beside ? 0.7 : 0,
    positionY: beside ? -0.1 : 0,
    positionZ: beside ? 0.5 : -1,
  });
  pan.connect(out);
  const release = () => pan.disconnect();
  if (effect === "robot") {
    const hp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 110, Q: 0.7 });
    const pres = new BiquadFilterNode(ctx, { type: "peaking", frequency: 2600, Q: 1, gain: 4 });
    const dry = new GainNode(ctx, { gain: 0.8 });
    const comb = new DelayNode(ctx, { delayTime: 0.0045 });
    const fb = new GainNode(ctx, { gain: 0.32 });
    const wet = new GainNode(ctx, { gain: 0.3 });
    const shape = new WaveShaperNode(ctx, { curve: robotCurve() });
    hp.connect(pres);
    pres.connect(dry).connect(shape);
    pres.connect(comb).connect(fb).connect(comb);
    comb.connect(wet).connect(shape);
    shape.connect(pan);
    return { input: hp, release };
  }
  const radio = effect === "radio";
  const hp = new BiquadFilterNode(ctx, { type: "highpass", frequency: radio ? 320 : 90, Q: 0.7 });
  const lp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: radio ? 3400 : 16000, Q: radio ? 0.9 : 0.5 });
  const pres = new BiquadFilterNode(ctx, { type: "peaking", frequency: radio ? 1800 : 3000, Q: 1, gain: radio ? 6 : 2 });
  const gain = new GainNode(ctx, { gain: radio ? 0.9 : 1 });
  let chain: AudioNode = hp.connect(lp).connect(pres);
  if (radio) chain = chain.connect(new WaveShaperNode(ctx, { curve: robotCurve() }));
  chain.connect(gain).connect(pan);
  return { input: hp, release };
}

/** A voice played as its sound comes (Deepgram's, part by part): `push` each part, `end` once all came; `done` when heard. */
export interface VoiceStream {
  push(samples: Float32Array): void;
  end(): void;
  stop(): void;
  done: Promise<void>;
}

/** A soft saturation's curve (TARS's voice: a little grit, its peaks rounded). */
let curve: Float32Array<ArrayBuffer> | null = null;
function robotCurve() {
  if (curve) return curve;
  curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    const x = (i / 1023) * 2 - 1;
    curve[i] = Math.tanh(1.8 * x) / Math.tanh(1.8);
  }
  return curve;
}

/** (a hot reload replaces the engine: the old one is silenced, not left humming underneath) */
const g = globalThis as { __sound?: SoundEngine };
g.__sound?.dispose();
export const sound = (g.__sound = new SoundEngine());
