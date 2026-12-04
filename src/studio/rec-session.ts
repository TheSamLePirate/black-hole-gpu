// PLAN-RENDU-VIDEO-AAA RV7 — the game's recordings: « rec » begins one, each frame drawn is kept (studio/recording.ts) as the image and
// its HUD were made — the view's settings as played, the scene's time, the flight as the renderer drew it, the flight's figures, the
// trails' step —, « stop » ends it and keeps it (recording-store.ts). Filmed, a recording sets that state at each film frame in place
// of the flight stepped (the Studio's `source`): its settings and poses interpolated between the two recorded frames about it, the
// HUD and the cockpit's screens fed its figures (`play.info`, read by main.ts's loop in place of the live ones), the tiles streamed
// about its craft (`play.focus`), the trails played again (game/trail-replay.ts).
// What is not kept is not played (D1): the inventory is the plan's (§3 RV7).

import { sound } from "../audio/engine";
import { FilmTape, recordingCalls } from "../audio/film-sound";
import type { CameraController } from "../controls";
import { POSE_KEYS } from "../controller/util";
import type { FlightInfo } from "../controller/telemetry";
import { VIEW_POSE_KEYS } from "../game/view-pose";
import { TrailReplay } from "../game/trail-replay";
import type { MountPose } from "../mounts";
import type { Renderer } from "../renderer";
import type { Settings } from "../settings";
import type { Simulation } from "../sim";
import { type Recording, Recorder, RecordingCursor, settingsBetween } from "./recording";
import { recordingStore } from "./recording-store";

/** What the renderer drew of the flight, a frame. */
export interface RecRender {
  pose: Renderer["shipPose"];
  place: Renderer["shipPlace"];
  thrust: Renderer["shipThrust"];
  plasma: Renderer["shipPlasma"];
  jet: Renderer["jetPose"];
  others: Renderer["combatOthers"];
  fromView: boolean;
  wakes: Renderer["seaWakes"];
  reentry: Renderer["shipReentry"];
  shake: Renderer["shake"];
  glares: Renderer["combatGlares"];
  heat: Renderer["eotsHeat"];
  focus: Renderer["shipFocus"];
  water: number;
  ev: number;
}

/** The flight's figures as kept: its functions left out (a sampler — `relief` —: the live one put back when played). */
export type RecInfo = Record<string, unknown>;

/** The settings that place the view and the craft: interpolated between two recorded frames. */
const PLACE_KEYS: readonly string[] = [...new Set<string>([...POSE_KEYS, ...VIEW_POSE_KEYS, "velR", "velT", "velP"])];
/** The settings the Studio owns while it films (the image's size and quality, the interface drawn in the scene): never the recording's. */
const STUDIO_OWNED = new Set<string>([
  "pixelRatio",
  "dynamicResolution",
  "fpsCap",
  "hdr",
  "pathInView",
  "hudPath",
  "autoExposure",
  "exposure",
]);

export interface RecDeps {
  renderer: Renderer;
  settings: Settings;
  camera: CameraController;
  sim: Simulation;
  setSceneTime(t: number): void;
  /** the others between two frames (u: 0 … 1) — main.ts's, the replay's */
  othersBetween(a: Renderer["combatOthers"], b: Renderer["combatOthers"], u: number): Renderer["combatOthers"];
  /** the craft flown (its id) and the place (words) */
  craft(): string | null;
  place(): string;
  /** the craft flown now (fleet.active) */
  active(): string;
}

const lerp = (a: readonly number[], b: readonly number[], u: number) => a.map((x, k) => x + (b[k]! - x) * u) as [number, number, number];
const unit = (v: [number, number, number]): [number, number, number] => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
function poseBetween(a: MountPose | null, b: MountPose | null, u: number): MountPose | null {
  if (!a || !b || u <= 0) return a;
  return {
    eye: lerp(a.eye, b.eye, u),
    aim: lerp(a.aim, b.aim, u),
    ...(a.up && b.up ? { up: unit(lerp(a.up, b.up, u)) } : a.up ? { up: a.up } : {}),
  };
}

function keepInfo(info: FlightInfo | null): RecInfo | null {
  if (!info) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(info)) if (typeof v !== "function") out[k] = v;
  try {
    return structuredClone(out);
  } catch {
    // (a part that does not clone — an instance with its methods —: the rest kept)
    for (const k of Object.keys(out)) {
      try {
        out[k] = structuredClone(out[k]);
      } catch {
        delete out[k];
      }
    }
    return out;
  }
}

export class RecSession {
  readonly recorder = new Recorder<RecRender, RecInfo>();
  /** the last recording made (kept in memory too: the store may refuse) */
  last: Recording<RecRender, RecInfo> | null = null;
  /** while one is filmed: the HUD's figures and the tiles' focus at the frame set (main.ts's loop reads them) */
  play: {
    info: FlightInfo | null;
    focus: Renderer["shipFocus"];
    at: { t: number; i: number; u: number; distance: number; inclination: number; azimuth: number };
  } | null = null;
  /** the game's sound while recording (RV4): its calls into the sound engine, each with the frame it belongs to */
  private tape: FilmTape | null = null;
  constructor(private d: RecDeps) {}

  start() {
    this.recorder.start({ craft: this.d.craft(), place: this.d.place() });
    // (the engine tapes into one tape at a time: a film's, when one is made, keeps it)
    this.tape = new FilmTape();
    if (!sound.tape) sound.tape = this.tape;
  }

  /** The loop's pass begins (main.ts, after the films' `sound.tape.pass()`): while recording, its sound taped into the frame kept next. */
  pass() {
    if (this.recorder.active && this.tape && sound.tape === this.tape) this.tape.openAt(this.recorder.count);
  }

  /** Ended and kept; the recording (null when too short), and whether the store took it. */
  async stop(name?: string): Promise<{ rec: Recording<RecRender, RecInfo> | null; saved: boolean; error?: string }> {
    const tape = this.tape;
    this.tape = null;
    if (tape && sound.tape === tape) sound.tape = null;
    const rec = this.recorder.stop(name);
    if (!rec) return { rec: null, saved: false };
    // (the calls past the last frame kept: with it)
    if (tape?.recs.length) {
      const last = rec.frames.length - 1;
      rec.sound = tape.recs.map((r) => (r.f > last ? { ...r, f: last } : r));
    }
    this.last = rec;
    try {
      await recordingStore.save(rec as Recording);
      return { rec, saved: true };
    } catch (e) {
      return { rec, saved: false, error: (e as Error).message };
    }
  }

  /** A frame drawn (main.ts, after renderer.frame): kept while recording. `drawn`: the settings the view was drawn with; `dt`: the step
   *  the loop took before it [s] — the one the flight was stepped by, not the wall's time at the capture (its few ms of noise against
   *  a 30 ms frame were a speed wrong by a fifth, frame to frame: the film's jitter, Sam 4 Dec) */
  capture(drawn: Settings, info: FlightInfo | null, dt: number) {
    const R = this.recorder;
    if (!R.active || this.play) return;
    const r = this.d.renderer;
    const c = this.d.camera;
    let rr: RecRender;
    const raw: RecRender = {
      pose: r.shipPose,
      place: r.shipPlace,
      thrust: r.shipThrust,
      plasma: r.shipPlasma,
      jet: r.jetPose,
      others: r.combatOthers,
      fromView: r.othersFromView,
      wakes: r.seaWakes,
      reentry: r.shipReentry,
      shake: r.shake,
      glares: r.combatGlares,
      heat: r.eotsHeat,
      focus: r.shipFocus,
      water: r.water.clock,
      ev: r.autoExposureEV,
    };
    try {
      rr = structuredClone(raw);
    } catch {
      rr = { ...raw };
    }
    const ok = R.push(dt, {
      settings: drawn,
      time: this.d.sim.time,
      r: rr,
      info: keepInfo(info),
      // (the step as the replay keeps it — its carrying a function, by reference; the store leaves it out: recording-store.ts)
      trail: c.contrailStep ? { ...c.contrailStep } : null,
      ...(R.wantsTrailSnap() && c.contrailStep ? { trailSnap: c.contrails.snapshot() } : {}),
    });
    if (!ok && R.full) void this.stop();
  }

  /** A recording as the Studio's source: its length, its state set at a time. `begin` before the film (its craft flown, its first
   *  frame set), `end` after (the loop's own figures again). */
  source(rec: Recording<RecRender, RecInfo>, from = 0, to?: number) {
    const cursor = new RecordingCursor(rec);
    const t0 = Math.min(Math.max(0, from), rec.seconds);
    const t1 = Math.min(rec.seconds, Math.max(t0, to ?? rec.seconds));
    // (a recording read back from the store has lost its trails' carrying — a function —: the points left where they were made)
    const still = (p: [number, number, number]) => p;
    const trails = new TrailReplay((i) => {
      const f = rec.frames[i];
      if (f?.trail && typeof f.trail.carry !== "function") f.trail.carry = still;
      return f;
    });
    const d = this.d;
    const targets = () => {
      const a = d.settings as unknown as Record<string, unknown>;
      const b = d.camera.viewSettings() as unknown as Record<string, unknown>;
      return a === b ? [a] : [a, b];
    };
    const apply = (t: number) => {
      const { i, a, b, u, sa, sb } = cursor.at(t0 + t);
      const s = settingsBetween(sa, sb, u, PLACE_KEYS) as Record<string, unknown>;
      // (the settings the view is drawn from — the spectator's when there is one, camera.viewSettings() — and the game's: the camera the
      // recording's exactly, not the ship's settings under a spectator still drawn from its own)
      for (const S of targets()) for (const k in s) if (!STUDIO_OWNED.has(k)) S[k] = s[k];
      const r = d.renderer;
      const A = a.r,
        B = b.r;
      r.shipPose = poseBetween(A.pose, B.pose, u);
      r.shipPlace = A.place;
      r.shipThrust = A.thrust;
      r.shipPlasma = A.plasma;
      r.jetPose = A.jet;
      r.combatOthers = d.othersBetween(A.others, B.others, u);
      r.othersFromView = A.fromView;
      r.seaWakes = A.wakes;
      r.shipReentry = A.reentry;
      r.shake = A.shake;
      r.combatGlares = A.glares;
      r.eotsHeat = A.heat;
      r.water.clock = A.water + (B.water - A.water) * u;
      r.autoExposureEV = A.ev + (B.ev - A.ev) * u;
      r.shipContrails = trails.at(i, u);
      const time = a.time + (b.time - a.time) * u;
      d.sim.time = time;
      d.sim.timeDirty = true;
      d.setSceneTime(time);
      // (the HUD's figures: the recorded ones, the live functions — a sampler — put back)
      const live = a.info ? d.camera.flightInfo() : null;
      const fns = live ? Object.fromEntries(Object.entries(live).filter(([, v]) => typeof v === "function")) : {};
      this.play = {
        info: a.info ? ({ ...a.info, ...fns } as unknown as FlightInfo) : null,
        focus: A.focus,
        at: { t: t0 + t, i, u, distance: s.distance as number, inclination: s.inclination as number, azimuth: s.azimuth as number },
      };
    };
    const last = rec.frames.length - 1;
    return {
      seconds: t1 - t0,
      apply,
      /** its sound for the film (RV4): the calls of [t0, t1], at their frames' times less t0 */
      sound: rec.sound ? recordingCalls(rec.sound, (f) => rec.frames[Math.min(f, last)]!.t, t0, t1) : null,
      /** its craft flown (the settings of its first frame), waited for (capped): why not, or null */
      begin: async (): Promise<string | null> => {
        const first = rec.frames[0]!.set as Record<string, unknown>;
        for (const S of targets()) for (const k in first) if (!STUDIO_OWNED.has(k)) S[k] = first[k];
        apply(0);
        const t0 = performance.now();
        while (rec.craft && d.active() !== rec.craft && performance.now() - t0 < 20_000) await new Promise((q) => setTimeout(q, 50));
        return rec.craft && d.active() !== rec.craft ? `the recording's craft (${rec.craft}) could not be flown` : null;
      },
      end: () => {
        this.play = null;
      },
    };
  }
}
