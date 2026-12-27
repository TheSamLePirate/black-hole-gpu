// PLAN-RENDU-VIDEO-AAA RV7 — the game's recordings: « rec » begins one, each frame drawn is kept (studio/recording.ts) as the image and
// its HUD were made — the view's settings as played, the scene's time, the flight as the renderer drew it, the flight's figures, the
// trails' step —, « stop » ends it and keeps it (recording-store.ts). Filmed, a recording sets that state at each film frame in place
// of the flight stepped (the Studio's `source`): its settings and poses interpolated between the two recorded frames about it, the
// HUD and the cockpit's screens fed its figures (`play.info`, read by main.ts's loop in place of the live ones), the tiles streamed
// about its craft (`play.focus`), the trails played again (game/trail-replay.ts).
// What is not kept is not played (D1): the inventory is the plan's (§3 RV7).

import { sound } from "../audio/engine";
import { FilmTape, recordingCalls } from "../audio/film-sound";
import type { CameraController, FutureView, RunwayView } from "../controls";
import { POSE_KEYS } from "../controller/util";
import type { FlightInfo } from "../controller/telemetry";
import type { Props } from "../a320/rig";
import type { FilmScreens } from "../game/craft-feed";
import { VIEW_POSE_KEYS } from "../game/view-pose";
import { lampsBetween, netBetween } from "../game/others-between";
import { TrailReplay } from "../game/trail-replay";
import type { MountPose } from "../mounts";
import type { Renderer } from "../renderer";
import type { Settings } from "../settings";
import type { Simulation } from "../sim";
import { type Changes, ChangesReader, ChangesWriter } from "./changes";
import { type Recording, Recorder, RecordingCursor, settingsBetween } from "./recording";
import { recordingStore } from "./recording-store";
import { trackOf } from "./route";
import { treeBetween } from "./tree-between";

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
  /** the room's others (ui/netsession.ts) and those on foot — absent in a recording made before 4 Dec 18:00 UTC */
  net?: Renderer["netOthers"];
  walkers?: Renderer["netWalkers"];
  /** the real traffic's lights (main.ts, from the overlay's marks) */
  lamps?: Renderer["trafficLamps"];
  /** the craft's moving parts and cockpit as game/craft-feed.ts set them: the Ranger's gear, the cockpit's controls, its dashboard, its
   *  screens' glow */
  gear?: Renderer["shipGear"];
  controls?: Renderer["cockpitControls"];
  dash?: Renderer["cockpitDash"];
  glow?: Renderer["cockpitGlow"];
  /** the A320's ground vehicles, its windshield (rain, frost, wipers), the deck's control under the pointer; the F-35 PCD's light */
  ground?: Renderer["a320Ground"];
  glass?: Renderer["a320Glass"];
  /** a helicopter's blades and doors, what hangs under it (src/heli) — absent before 27 Dec 2026 */
  heli?: Renderer["heliPose"];
  hung?: Renderer["heliHung"];
  hover?: number[] | null;
  look?: Renderer["pcdLook"];
  /** the rain as seen from the view (its streaks), the craft's speed through the air on the Earth's axes (the streaks' slant), the swell */
  rain?: Renderer["rain"];
  carrierV?: Renderer["carrierVelocity"];
  swell?: Renderer["seaSwell"];
  /** the weather's clocks (the clouds' drift, the ground's wetness, the rain's): the film's clouds where the game's were */
  wx?: ReturnType<Renderer["weatherClocks"]>;
  /** the HUD's own views as it drew them in the pass of this frame (`hudView`): the runway's aid (its outline, gates, fixes, card) and
   *  the places to come and the impact, by their times asked — absent in a recording made before 4 Dec 21:30 UTC */
  hud?: { runway?: RunwayView | null; future?: Record<string, FutureView | null> };
  /** the view's place on the Earth [° WGS84 latitude, longitude] (the far layer's eye), null off it: the film's route (RV8) */
  geo?: [number, number] | null;
  /** the loop's pass it was captured in (what the HUD then draws in that pass is added to it) */
  capturedIn?: number;
  /** the records kept by their changes (studio/changes.ts): `a320`, `a320Spins` (the A320's moving parts — its surfaces, slats, flaps,
   *  spoilers, gear, doors, lights, wipers, its wings' bend —, its fans), `deck` (its flight deck's properties), `du` (its displays'
   *  data), `pcd` and `pcdView` (the F-35 PCD's data and pages) — absent in a recording made before 4 Dec 20:00 UTC */
  ch?: Record<string, Changes>;
}

/** The renderer's flight fields a recording sets at a film frame (`held`): written by `apply`, and again just before the frame is drawn
 *  (`reapply`) — the loop's own writers (the room's session, the overlay's traffic lights, craft-feed's moving parts and cockpit) run
 *  between them and would put the live state back (Sam, 4 Dec: « assure-toi que ça marche avec le jeu en réseau, les avions de ligne
 *  réels, les combats »). */
type Held = Partial<
  Pick<
    Renderer,
    | "shipPose"
    | "shipPlace"
    | "shipThrust"
    | "shipPlasma"
    | "jetPose"
    | "combatOthers"
    | "othersFromView"
    | "seaWakes"
    | "shipReentry"
    | "shake"
    | "combatGlares"
    | "eotsHeat"
    | "shipContrails"
    | "netOthers"
    | "netWalkers"
    | "trafficLamps"
    | "shipGear"
    | "cockpitControls"
    | "cockpitDash"
    | "cockpitGlow"
    | "a320Pose"
    | "a320Ground"
    | "heliPose"
    | "heliHung"
    | "a320Glass"
    | "a320Deck"
    | "pcdLook"
    | "rain"
    | "carrierVelocity"
    | "seaSwell"
    | "wxHeld"
    | "rainClock"
  >
>;

/** The flight's figures as kept: its functions left out (a sampler — `relief` —: the live one put back when played). */
export type RecInfo = Record<string, unknown>;

/** The settings that place the view and the craft: interpolated between two recorded frames. */
const PLACE_KEYS: readonly string[] = [...new Set<string>([...POSE_KEYS, ...VIEW_POSE_KEYS, "velR", "velT", "velP"])];
/** The settings the Studio owns while it films (the image's size and quality, the interface drawn in the scene): never the recording's. */
const STUDIO_OWNED = new Set<string>([
  "pixelRatio",
  "realtimeSubsampling",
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
  /** the displays as drawn this frame (game/craft-feed.ts screensIn) */
  screens?(): Omit<FilmScreens, "pcdRev" | "deck">;
  /** RV5: the settings the Studio's film holds (Studio.played: their keys) — its own, never the recording's */
  studioHeld?(): Partial<Settings> | null;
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
    /** the HUD's views at the frame set (`hudView`) */
    hud: RecRender["hud"] | null;
    focus: Renderer["shipFocus"];
    at: { t: number; i: number; u: number; distance: number; inclination: number; azimuth: number };
  } | null = null;
  /** a measuring lever (the e2e's positive witness): false — the frame's fields not written again before it is drawn, the live writers'
   *  left on it (the state before 4 Dec 18:00 UTC) */
  reapplyOn = true;
  /** a measuring lever (__bh.studio.rec.probe): called after each frame kept, with its time on the recording [s] — what the scene drew
   *  read at the very frame kept, not at a page's animation frame that may fall before or after the capture */
  probe: ((t: number) => void) | null = null;
  /** the renderer's fields set at the film frame under way (reapply) */
  private held: { fields: Held; water: number; ev: number; hover?: number[] | null } | null = null;
  /** while one is filmed: its displays' data and pages at the frame set (game/craft-feed.ts draws them in place of the live) */
  screens: FilmScreens | null = null;
  /** the records kept by their changes, while recording */
  private changes = new ChangesWriter();
  /** the game's sound while recording (RV4): its calls into the sound engine, each with the frame it belongs to */
  private tape: FilmTape | null = null;
  constructor(private d: RecDeps) {}

  start() {
    this.recorder.start({ craft: this.d.craft(), place: this.d.place() });
    this.changes = new ChangesWriter();
    // (the engine tapes into one tape at a time: a film's, when one is made, keeps it)
    this.tape = new FilmTape();
    if (!sound.tape) sound.tape = this.tape;
  }

  /** the pass under way (the HUD's views made once a pass: `hudView`) */
  private passN = 0;
  private hudMade = new Map<string, { pass: number; v: unknown }>();
  /**
   * The HUD's own view `key` (its runway's aid, its places to come — main.ts's flightHud.runway, .future): made once a pass by `live`;
   * while recording, kept in the frame captured in this pass (captured before the HUD draws: the same state); while a recording is
   * filmed, the frame's as recorded — the live flight's would put the runway where the frozen craft sees it (studio-rv7-a320: the
   * film's card read 21.9 km, R 6.1 km against the game's 20.3 km, L 2.8 km; its outline missing).
   */
  hudView<T>(key: "runway" | "future", live: () => T, at = ""): T | null {
    if (this.play) {
      const h = this.play.hud;
      return ((key === "runway" ? h?.runway : h?.future?.[at]) ?? null) as T | null;
    }
    const k = `${key}:${at}`;
    const m = this.hudMade.get(k);
    if (m && m.pass === this.passN) return m.v as T;
    const v = live();
    this.hudMade.set(k, { pass: this.passN, v });
    const f = this.recorder.active ? this.recorder.lastFrame() : null;
    if (f && f.r.capturedIn === this.passN) {
      let c: unknown = null;
      try {
        c = v === null || v === undefined ? null : structuredClone(v);
      } catch {
        c = null;
      }
      const h = (f.r.hud ??= {});
      if (key === "runway") h.runway = c as RunwayView | null;
      else (h.future ??= {})[at] = c as FutureView | null;
    }
    return v;
  }

  /** The loop's pass begins (main.ts, after the films' `sound.tape.pass()`): while recording, its sound taped into the frame kept next. */
  pass() {
    this.passN++;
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
    const sc = this.d.screens?.();
    const ch = this.changes.take({
      a320: r.a320Pose?.props ?? null,
      a320Spins: r.a320Pose?.spins ?? null,
      deck: r.a320Deck,
      du: sc?.du ?? null,
      pcd: sc?.pcd ?? null,
      pcdView: sc?.pcdView ?? null,
    });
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
      net: r.netOthers,
      walkers: r.netWalkers,
      lamps: r.trafficLamps,
      gear: r.shipGear,
      controls: r.cockpitControls,
      dash: r.cockpitDash,
      glow: r.cockpitGlow,
      ground: r.a320Ground,
      heli: r.heliPose,
      hung: r.heliHung,
      glass: r.a320Glass,
      hover: r.ship.deckHover,
      look: r.pcdLook,
      rain: r.rain,
      carrierV: r.carrierVelocity,
      swell: r.seaSwell,
      wx: r.weatherClocks(),
      geo: r.viewGeo ? [r.viewGeo.lat, r.viewGeo.lon] : null,
    };
    // (each field its own copy: one that does not clone kept as it is, not the whole frame by reference)
    const rr = {} as Record<string, unknown>;
    for (const [k, v] of Object.entries(raw)) {
      try {
        rr[k] = typeof v === "object" && v !== null ? structuredClone(v) : v;
      } catch {
        rr[k] = v;
      }
    }
    if (ch) rr.ch = ch;
    rr.capturedIn = this.passN;
    const ok = R.push(dt, {
      settings: drawn,
      time: this.d.sim.time,
      r: rr as unknown as RecRender,
      info: keepInfo(info),
      // (the step as the replay keeps it — its carrying a function, by reference; the store leaves it out: recording-store.ts)
      trail: c.contrailStep ? { ...c.contrailStep } : null,
      ...(R.wantsTrailSnap() && c.contrailStep ? { trailSnap: c.contrails.snapshot() } : {}),
    });
    if (!ok && R.full) void this.stop();
    if (ok && this.probe)
      try {
        this.probe(R.seconds);
      } catch {
        this.probe = null;
      }
  }

  /** While a recording is filmed: its frame's renderer fields written again (main.ts, just before renderer.frame — after the room's
   *  session, the overlay and craft-feed wrote the live ones). */
  reapply(force = false) {
    const h = this.held;
    if (!h || (!force && !this.reapplyOn)) return;
    const r = this.d.renderer;
    Object.assign(r, h.fields);
    r.water.clock = h.water;
    r.autoExposureEV = h.ev;
    if (h.hover !== undefined) r.ship.deckHover = h.hover;
  }

  /** A recording as the Studio's source: its length, its state set at a time. `begin` before the film (its craft flown, its first
   *  frame set), `end` after (the loop's own figures again). */
  source(rec: Recording<RecRender, RecInfo>, from = 0, to?: number) {
    const cursor = new RecordingCursor(rec);
    const changes = new ChangesReader((i) => rec.frames[i]?.r.ch);
    // (a recording made before they were kept: the live ones left as they are)
    const kept = !!rec.frames[0]?.r.ch;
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
      const held = d.studioHeld?.() ?? {};
      for (const S of targets()) for (const k in s) if (!STUDIO_OWNED.has(k) && !(k in held)) S[k] = s[k];
      const A = a.r,
        B = b.r;
      const fields: Held = {
        shipPose: poseBetween(A.pose, B.pose, u),
        shipPlace: A.place,
        shipThrust: A.thrust,
        shipPlasma: A.plasma,
        jetPose: A.jet,
        combatOthers: d.othersBetween(A.others, B.others, u),
        othersFromView: A.fromView,
        seaWakes: A.wakes,
        shipReentry: A.reentry,
        shake: A.shake,
        combatGlares: A.glares,
        eotsHeat: A.heat,
        shipContrails: trails.at(i, u),
        // (a recording made before they were kept: the live ones left as they are)
        ...(A.net ? { netOthers: netBetween(A.net, B.net, u), netWalkers: A.walkers ?? [] } : {}),
        ...(A.lamps ? { trafficLamps: lampsBetween(A.lamps, B.lamps, u) } : {}),
        ...("gear" in A ? { shipGear: A.gear, cockpitControls: A.controls, cockpitDash: A.dash, cockpitGlow: A.glow } : {}),
      };
      let hover: number[] | null | undefined;
      this.screens = null;
      if (kept) {
        const C = changes.to(i);
        const props = C.get("a320"),
          deck = C.get("deck") as Props | null;
        // (copies: the reader's records are its own, the renderer's are changed in place — the wipers', the lights')
        fields.a320Pose = props ? { props: { ...props } as Props, spins: { ...(C.get("a320Spins") ?? {}) } as Props } : null;
        fields.a320Deck = deck ? { ...deck } : null;
        fields.a320Ground = A.ground ?? null;
        if (A.heli) Object.assign(fields, { heliPose: A.heli, heliHung: A.hung ?? null });
        fields.a320Glass = A.glass ?? null;
        fields.pcdLook = A.look ?? null;
        fields.rain = A.rain ?? null;
        fields.carrierVelocity = A.carrierV ?? null;
        fields.seaSwell = A.swell ?? null;
        if (A.wx && B.wx) {
          // (the drift wraps — WX_DRIFT_PERIOD —: across a wrap, the earlier frame's)
          const bw = B.wx;
          const jump = A.wx.drift.some((x, k) => Math.abs(bw.drift[k]! - x) > 1000);
          fields.wxHeld = {
            drift: jump ? [...A.wx.drift] : (A.wx.drift.map((x, k) => x + (bw.drift[k]! - x) * u) as [number, number, number]),
            wet: A.wx.wet + (bw.wet - A.wx.wet) * u,
          };
          fields.rainClock = A.wx.rain + (bw.rain - A.wx.rain) * u;
        }
        hover = A.hover ?? null;
        this.screens = {
          pcd: C.get("pcd"),
          pcdView: C.get("pcdView"),
          pcdRev: Math.max(C.rev("pcd"), C.rev("pcdView")),
          du: C.get("du"),
          deck,
        };
      }
      this.held = { fields, water: A.water + (B.water - A.water) * u, ev: A.ev + (B.ev - A.ev) * u, hover };
      this.reapply(true);
      const time = a.time + (b.time - a.time) * u;
      d.sim.time = time;
      d.sim.timeDirty = true;
      d.setSceneTime(time);
      // (the HUD's figures: the recorded ones, the live functions — a sampler — put back)
      const live = a.info ? d.camera.flightInfo() : null;
      const fns = live ? Object.fromEntries(Object.entries(live).filter(([, v]) => typeof v === "function")) : {};
      this.play = {
        info: a.info ? ({ ...a.info, ...fns } as unknown as FlightInfo) : null,
        // (the HUD's views between the two frames as the view is — the same place's: across a cut, a mount changed, the first's)
        hud: (s as unknown) === sa ? (A.hud ?? null) : treeBetween(A.hud ?? null, B.hud ?? null, u),
        focus: A.focus,
        at: { t: t0 + t, i, u, distance: s.distance as number, inclination: s.inclination as number, azimuth: s.azimuth as number },
      };
    };
    const last = rec.frames.length - 1;
    return {
      seconds: t1 - t0,
      apply,
      /** its route (RV8): the view's places from t0 to t1, a point every 250 m — none in a recording made before them */
      track: trackOf(rec.frames.filter((f) => f.t >= t0 - 0.5 && f.t <= t1 + 0.5).map((f) => f.r.geo)),
      /** the view's places at the film's times (RV8: the near scene centred along them — Studio.focusRoute) */
      places: rec.frames.flatMap((f) =>
        f.t >= t0 && f.t <= t1 && f.r.geo && Number.isFinite(f.r.geo[0]) && Number.isFinite(f.r.geo[1])
          ? [{ t: f.t - t0, p: [f.r.geo[0], f.r.geo[1]] as [number, number] }]
          : [],
      ),
      /** its sound for the film (RV4): the calls of [t0, t1], at their frames' times less t0 */
      sound: rec.sound ? recordingCalls(rec.sound, (f) => rec.frames[Math.min(f, last)]!.t, t0, t1) : null,
      /** its craft flown (the settings of its first frame), waited for (capped): why not, or null */
      begin: async (): Promise<string | null> => {
        const first = rec.frames[0]!.set as Record<string, unknown>;
        const held = d.studioHeld?.() ?? {};
        for (const S of targets()) for (const k in first) if (!STUDIO_OWNED.has(k) && !(k in held)) S[k] = first[k];
        apply(0);
        const t0 = performance.now();
        while (rec.craft && d.active() !== rec.craft && performance.now() - t0 < 20_000) await new Promise((q) => setTimeout(q, 50));
        return rec.craft && d.active() !== rec.craft ? `the recording's craft (${rec.craft}) could not be flown` : null;
      },
      end: () => {
        this.play = null;
        this.held = null;
        this.screens = null;
        // (the weather's clocks moved by the time again)
        d.renderer.wxHeld = null;
      },
    };
  }
}
