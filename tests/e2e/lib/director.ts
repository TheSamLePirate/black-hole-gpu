// The tests' film director (Sam, 1 Dec 2026: « les e2e temps réel, rends les cinématiques en créant des beaux plans caméra — full
// cinematic, mode réalisateur, plans sélectionnés sur les événements »). A flight flown in real time — an e2e, a flight-lab scenario
// flown with --realtime — is filmed with the game's own cameras, as a director cuts a broadcast:
//   - the craft flown: the Director view (cine/brain.ts — `shipMount: "director"`, its shot: chase, orbit, pass, tracking) or one of its
//     mounts (cockpit, chase, the orbit about it — `around`, its yaw, pitch, distance);
//   - another craft — a wingman, a member of the air fleet (`wing:k`), an airliner (`trf:…`) —: the free camera on it, its subject's
//     views (camera/subjectcam.ts: chase, aboard, tower, around).
// Each event the test announces (`cue`) cuts to its sequence of shots — the fleet formed (the establishing shot, wide, from behind and
// above), a craft joining (on it, then the whole flight), a take-over (the member about to be taken, the new cockpit, a fly-by, the
// craft left), a touchdown, a loss —; between them, a playlist of shots held 7–12 s, varied. Every cut said in the log; the film
// recorded (DevTools' screencast, the frames as they come) and made an .mp4 by ffmpeg when there is one.
// The page's state is not the director's to change: placing the pilot back aboard (`aboard()`) before any action that moves his craft.
// The film is the real-time raster image (Sam, 1 Dec 2026: « s'assurer de la faire en raster temps réel »): the page's own frames as
// it draws them live — never `__bh.render`'s traced stills —, `earthPipeline` set to "raster" when it starts, the pipeline actually
// drawing (`renderer.earthPipelineNow`) read at each cut and kept with it (cuts.json); a cut drawn otherwise is said.
//
// Its promo mode (docs/PLAN-VIDEOS-PROMO.md PV0 — Sam, 2 Dec 2026: « que des plans exceptionnels, avec toutes les données chargées ;
// raster 100 %, chaque pixel, rendu en ×1, ratio de pixel 1 ; ça tournera en faible fps, mais voir le jeu en 24 fps et donc la vidéo en
// 24 fps » — « le tooling vidéo e2e qu'on a fait hier doit être amélioré au niveau vidéos promotionnelles PRO »): `recordPromo()` films
// frame by frame instead of the live screencast — the page at 1920×1080 (or 1280×720), pixel ratio 1, the raster at its full scale with
// every pixel shaded; each frame one step of 1/24 s of the flight (`__bh.film`), the frame that step draws captured alone (lossless PNG),
// its motion blurred on the film's shutter; the scene's data waited for before each frame (`flightReady`, capped, said); the shots' holds,
// zooms and switches on the film's clock, not the wall's. `roll(s)` films s seconds; `stop()` makes the .mp4 at 24 i/s, high quality.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../../../src/system/ellipsoid";
import { SDR_WHITE_NITS, x265Hdr10Params } from "../../../src/hdr10";
import { EXPOSURE_BACK, EXPOSURE_SETTLE, exposureStep } from "./film-exposure";
import { mixRadio, type RadioLine } from "./radio-voices";

/** What the director needs of the page: its JS, and its DevTools for the film (optional). */
export interface DirectorPage {
  js<T = unknown>(expr: string): Promise<T>;
  cdp?: {
    send<T = unknown>(method: string, params?: Record<string, unknown>, timeoutS?: number): Promise<T>;
    on(method: string, fn: (params: Record<string, unknown>, sessionId?: string) => void): () => void;
  };
}

export type CineShot = "chase" | "orbit" | "pass" | "tracking" | "auto";
/** A shot: the craft flown by one of its views, or another craft by the free camera. `hold` [s]. `preroll` [s]: the flight played
 *  unseen at its cut (the film's `prerollS` by default) — 0 for a cut on an event (a missile's launch, its burst): none of it skipped,
 *  two frames drawn over the scene as it stands instead (the temporal history and the motion blur's last pose primed). */
export type Shot = ShotKind & { preroll?: number };
type ShotKind =
  | { kind: "own"; mount: "director"; cine: CineShot; hold: number; label: string }
  /** (PV4) the A320's own cameras too — the passenger at his window, along the left wing, under the belly on the gear, the fin's top */
  | {
      kind: "own";
      /** (PV5, the dockings) `dock` the Ranger's hatch camera along its docking axis, `station` the target's port camera on it */
      mount: "cockpit" | "chase" | "passenger" | "wing" | "gear" | "tail" | "quarter" | "rear" | "dorsal" | "belly" | "dock" | "station";
      hold: number;
      label: string;
    }
  /** (the dockings — Sam, 4 Dec 2026: « des longs mouvements de caméra hyper cinématiques ») the outside view's angles [°] and distance
   *  [m], each from → to eased over the shot, as an orbit's — the game's own view, fixed to the craft: nothing computed from its place */
  | { kind: "own"; mount: "around"; yaw: Range; pitch: Range; dist: Range; hold: number; label: string }
  | {
      kind: "subject";
      target: string;
      view: "chase" | "aboard" | "tower" | "around";
      /** (the dockings) each may move from → to over the shot, eased: a long glide about the subject */
      yaw?: Range;
      pitch?: Range;
      zoom?: Range;
      hold: number;
      label: string;
    }
  /** from the pilot's seat, his look locked on another craft (the game's C — `lookAt` — on its target) and the lens drawn in (Sam, 1 Dec
   *  2026: « la vue cockpit avec le regard vers l'objectif et le zoom ») — its field [°] */
  | { kind: "look"; target: string; fov: number; from?: number; hold: number; label: string }
  /** several craft framed together (the game's « group » view — camera/subjectcam.ts): the first the one the side is chosen about; the
   *  lens pushed in from `from` to `fov` [°] (an animated zoom) */
  /** (the dockings — Sam, 4 Dec 2026: « des longs mouvements de caméra hyper cinématiques ») its side, its distance (`zoom`: the times
   *  the group's own framing) and its lens each from → to, eased over the shot: a slow orbit about two craft, a pull-back revealing how
   *  small they are over the Earth, a push-in — the game's own view moving them, frame by frame, nothing computed from their places */
  | { kind: "group"; targets: string[]; yaw: Range; pitch: Range; zoom?: Range; fov: Range; from?: number; hold: number; label: string }
  /** the pilot's seat, the head a little down — the HUD (its symbology, the sight), the instruments, the canopy's frame in the shot */
  /** (PV4) each of yaw, pitch, field may move over the shot (from → to, eased): the pilot's head turned to the instruments, to the
   *  HUD, to a wingman through the canopy */
  | { kind: "cockpit"; yaw: Range; pitch: Range; fov: Range; hold: number; label: string }
  /** (PV4) a chase behind any subject (`about`: `self`, `wing:k`, `cbt:<id>` / `cbt:first`, `msl:<id>` / `msl:last` — resolved at the
   *  cut and kept: a missile that bursts leaves the eye on its burst): `back` [m] behind it, `up` [m] over it, `side` [m] to its right,
   *  in its axes — the picture's horizon taking `bank` (0…1, 0.35) of its roll —, the eye lagging on a spring of `lag` [s] (0.35: it
   *  swings out in the turns, the speed shown), the look `ahead` [m] in front of it, shaken by `shake` [°] (grows with its speed and
   *  its load); `focus`: the lens's focus on it (depth of field) */
  | {
      kind: "chase";
      about?: string;
      back: Range;
      up: Range;
      side?: Range;
      fov?: Range;
      bank?: number;
      lag?: number;
      ahead?: number;
      shake?: number;
      focus?: boolean;
      hold: number;
      label: string;
    }
  /** (PV4) a fly-by: an eye fixed `lead` seconds ahead of the subject on its path (straight on from its velocity at the cut), `side` [m]
   *  to the path's right (negative: its left), `up` [m] over the path — or, with `ground`, that many metres over the ground or the sea
   *  under it —, turning to hold it as it comes, passes and goes; the field `fov` [°], or `frame`: the subject's length held at that
   *  share of the picture's height (a lens zooming with the distance, between 4 and 70°) */
  | {
      kind: "flyby";
      about?: string;
      lead: number;
      side: number;
      up: number;
      ground?: boolean;
      fov?: Range;
      frame?: number;
      shake?: number;
      focus?: boolean;
      hold: number;
      label: string;
    }
  /** (PV4) a tracking shot: the eye flies beside the subject at its speed on its level heading — `side` [m] to its right, `up` [m] over
   *  it, `along` [m] ahead of it (negative: behind) — each moving over the shot (a slide from its tail to its nose, an overtaking), the
   *  horizon level, the spring `lag` [s] (0.25) on the offsets */
  /** `look`: another subject the eye turns to (an id, as `about`) — the eye then rides with `about` and films that one: a camera on a
   *  carrier's deck (`about: "cv:0"`) on the jet its catapult fires; with `frame`, that subject's length held at that share of the
   *  picture's height */
  | {
      kind: "track";
      about?: string;
      look?: string;
      frame?: number;
      side: Range;
      up: Range;
      along: Range;
      fov?: Range;
      lag?: number;
      shake?: number;
      focus?: boolean;
      hold: number;
      label: string;
    }
  /** about the craft flown, the orbit moving over the shot — each value from → to, eased in and out (PLAN-VIDEOS-PROMO PV1): a crane
   *  up, a slow push in, a reveal round it. The free camera placed each frame by the director (`__bh.film.eye`) on the craft's local
   *  horizon — level when it banks —: yaw [°] (0 behind it, 90 its right, 180 ahead), pitch [°] over its horizon, distance [m], field [°] */
  | { kind: "orbit"; about?: string; yaw: Range; pitch: Range; dist: Range; fov?: Range; focus?: boolean; hold: number; label: string }
  /** a camera set down on the ground at a place (its height over the ground [m]), its lens on the craft flown — or `target` — as it
   *  passes: the free camera's tower, kept there (PV1) */
  /** With `with` (PV2), a place framed with the craft from the tripod (its height `h` over the sea [m]): the director's eye fixed there
   *  — the ground under it read each frame —, its look shared between the two (`aim`, 0.5) and its field opened to hold both
   *  (`fovMin`…`fovMax`, 20…60), as a « poi » shot's; without it, the tower's telephoto on the craft alone (the jet on an empty sky). */
  | {
      kind: "tripod";
      lat: number;
      lon: number;
      h?: number;
      target?: string;
      with?: { lat: number; lon: number; h: number };
      aim?: Range;
      fovMin?: number;
      fovMax?: number;
      hold: number;
      label: string;
    }
  /** the craft flown and a place framed together (PV2: a bridge, a summit, a town): the free camera placed each frame behind the craft
   *  on the line from the place to it — `yaw` [°] turned about the craft off that line (0: the place straight beyond it), `pitch` [°]
   *  over its horizon, `dist` [m] —, its look shared between the two (`aim`: 0 the craft, 1 the place; 0.5) and its field opened to hold
   *  both (`fovMin`…`fovMax` [°], vertical: 20…60). The place's height `h` over the sea [m] (the geoid's N added: WGS84). Too far
   *  apart for `fovMax`, the craft is held first (`framePair`). A negative pitch sets the craft against the sky: level with the eye
   *  it lies on the horizon's land and blends in (Sam, 2 Dec 2026, a side shot at 75° of field). */
  /** (PV4) `at` another subject (an id, as `about`): two craft framed together, both moving — the fighter and its prey, the missile and
   *  its target; `about` the one the eye is behind (the pilot's craft by default) */
  | {
      kind: "poi";
      about?: string;
      at: { lat: number; lon: number; h: number } | string;
      yaw?: Range;
      pitch?: Range;
      dist: Range;
      aim?: Range;
      fovMin?: number;
      fovMax?: number;
      hold: number;
      label: string;
    }
  /** (PV5 — Sam, 3 Dec 2026: « la Terre en entier, de la vue totale de la planète vers des points d'intérêt ») the free camera on a
   *  path with no craft in it: its keys (`PathKey`) passed through on a Catmull-Rom curve, the shot eased in and out as a whole (`ease`
   *  false: at an even pace); the eye's height between keys on a log scale — from 20 000 km to 500 m the descent slows as it nears the
   *  ground, as a real one would —; the look at a point turned from wherever the eye is. Every key a `look`, or every key a heading. */
  | { kind: "path"; keys: PathKey[]; ease?: boolean; hold: number; label: string; body?: string }
  /** (PV5) the game's own free camera, the director's hands off: `js` run at the cut (a voyage begun — `__bh.goTo`, `__bh.tour`, the
   *  cinematic ⇧G —), the eye then as the game moves it, frame by frame; `every`: JS run before each frame is drawn, `u` (0…1, the
   *  share of the hold, not eased) and `dt` (the step [s]) in scope — an orbit about the view's target at a steady pace
   *  (`__bh.camera.viewController().orbitBy(6 * dt, 0)`), a slow zoom */
  | { kind: "free"; js?: string; every?: string; hold: number; label: string };

/** (PV5) a key of a free camera's path: the eye at a place — `h` over the sea [m] (the geoid's N added: WGS84; about another body —
 *  the shot's `body` —, over its figure, `__bh.sys.figure`) — looking at a point
 *  (`look`, its height over the sea) or along a heading and pitch [°]; its field [°], its roll [°]; `u` its share of the shot (0…1) */
export interface PathKey {
  u: number;
  at: { lat: number; lon: number; h: number };
  look?: { lat: number; lon: number; h: number };
  heading?: number;
  pitch?: number;
  fov?: number;
  roll?: number;
}

/** a value over a shot: from → to (one number: held) */
export type Range = number | readonly [number, number];

/** A point of a path at `u` (0…1): each channel on a Catmull-Rom curve through the keys (the ends' tangents one-sided) — exported for its
 *  test. The eye's height on a log scale; longitudes unwrapped from the first key's. */
export function pathAt(keys: readonly PathKey[], u: number) {
  const K = [...keys].sort((a, b) => a.u - b.u);
  const unwrap = (lon: number, ref: number) => lon + 360 * Math.round((ref - lon) / 360);
  let ref = K[0]!.at.lon;
  const eyeLon = K.map((k) => (ref = unwrap(k.at.lon, ref)));
  ref = K[0]!.look?.lon ?? 0;
  const lookLon = K.map((k) => (ref = k.look ? unwrap(k.look.lon, ref) : ref));
  ref = K[0]!.heading ?? 0;
  const head = K.map((k) => (ref = unwrap(k.heading ?? ref, ref)));
  const x = Math.min(1, Math.max(0, u));
  let i = 0;
  while (i < K.length - 2 && x > K[i + 1]!.u) i++;
  const j = Math.min(i + 1, K.length - 1);
  const span = K[j]!.u - K[i]!.u;
  const w = span > 0 ? Math.min(1, Math.max(0, (x - K[i]!.u) / span)) : 0;
  // (each key's tangent its neighbours' difference over the time between them — a Catmull-Rom curve on the keys' own `u` —, the segment's
  // Hermite polynomial scaled to its span: the pace goes on through a key whatever the keys' spacing. With one tangent per segment's
  // own uniform parameter the speed jumped at each key unevenly spaced — 0.3 then 0.25 of the shot —: the planets' descents jolted,
  // 3 Dec 2026, Sam: « certains mouvements … trop brusques ». Evenly spaced keys: the same curve as before.
  // An inner key's tangent bounded as Fritsch and Carlson's (a monotone cubic): none where the channel turns back or holds on one side —
  // a key over the next one's place, the eye coming straight down —, at most three times either side's slope: the curve never goes past
  // a key to come back. Without it a high key over the descent carried the voyage's sideways sweep on below it and past: the eye 265 km
  // over Jupiter sliding 1.4 rad/s, back and forth, 3 Dec 2026, Sam: « on va beaucoup trop vite à la surface ». The ends' tangents
  // half the slope to the next key, as before)
  const slope = (v: number[], k: number) => {
    const n = K.length - 1;
    if (k === 0) return (v[1]! - v[0]!) / (2 * (K[1]!.u - K[0]!.u) || 1);
    if (k === n) return (v[n]! - v[n - 1]!) / (2 * (K[n]!.u - K[n - 1]!.u) || 1);
    const dl = (v[k]! - v[k - 1]!) / (K[k]!.u - K[k - 1]!.u || 1),
      dr = (v[k + 1]! - v[k]!) / (K[k + 1]!.u - K[k]!.u || 1);
    if (dl * dr <= 0) return 0;
    const t = (v[k + 1]! - v[k - 1]!) / (K[k + 1]!.u - K[k - 1]!.u);
    return Math.sign(t) * Math.min(Math.abs(t), 3 * Math.abs(dl), 3 * Math.abs(dr));
  };
  const cr = (v: number[]) => {
    const p1 = v[i]!,
      p2 = v[j]!;
    if (!(span > 0) || K.length < 2) return p1;
    const m1 = slope(v, i) * span,
      m2 = slope(v, j) * span;
    const w2 = w * w,
      w3 = w2 * w;
    return (2 * w3 - 3 * w2 + 1) * p1 + (w3 - 2 * w2 + w) * m1 + (-2 * w3 + 3 * w2) * p2 + (w3 - w2) * m2;
  };
  const ch = (f: (k: PathKey) => number) => cr(K.map(f));
  // (a path that goes under the sea, or skims it: its height as it is — a log scale has no place there)
  const high = K.every((k) => k.at.h >= 1);
  return {
    at: { lat: ch((k) => k.at.lat), lon: cr(eyeLon), h: high ? Math.exp(ch((k) => Math.log(k.at.h))) : ch((k) => k.at.h) },
    look: K[0]!.look ? { lat: ch((k) => k.look!.lat), lon: cr(lookLon), h: ch((k) => k.look!.h) } : null,
    heading: cr(head),
    pitch: ch((k) => k.pitch ?? 0),
    fov: ch((k) => k.fov ?? 50),
    roll: ch((k) => k.roll ?? 0),
  };
}
const at = (r: Range | undefined, u: number) => (r === undefined ? undefined : typeof r === "number" ? r : r[0] + (r[1] - r[0]) * u);
/** The seconds a shot's moves take: its hold, or `MOVE_SPAN` for a shot held until its cut (a hold of 60 s or more — the event-driven
 *  films' `hold: 99`). Their moves eased over 99 s played 5–10 % of them before the cut: the valley's crane, an orbit, a cockpit's look all
 *  but still (PV4, 2 Dec 2026). */
export const MOVE_SPAN = 8;
export const moveSpan = (hold: number) => (hold >= 60 ? MOVE_SPAN : hold);
type V3 = [number, number, number];
const dot3 = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const norm3 = (a: readonly number[]): V3 => {
  const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};
/** the local east, north, up at a place fixed to the Earth [m] (WGS84's normal; another body's figure: `fig`) */
function enuAt(p: readonly number[], fig: Figure = WGS84) {
  const g = cartToGeodetic(fig.a, fig.f, p as V3);
  const sl = Math.sin(g.lat),
    cl = Math.cos(g.lat),
    so = Math.sin(g.lon),
    co = Math.cos(g.lon);
  return { g, E: [-so, co, 0] as V3, N: [-sl * co, -sl * so, cl] as V3, U: [cl * co, cl * so, sl] as V3 };
}
/** An orbit's eye about a craft at P [m, fixed to the Earth], its nose `fwd`: on its local horizon — yaw from behind it, pitch over the
 *  horizon [°] —, `dist` metres off. */
export function orbitEye(P: V3, fwd: V3, yawDeg: number, pitchDeg: number, dist: number): V3 {
  const { U } = enuAt(P);
  const f = norm3(fwd.map((x, i) => x - U[i]! * dot3(fwd, U)));
  const r: V3 = [f[1]! * U[2]! - f[2]! * U[1]!, f[2]! * U[0]! - f[0]! * U[2]!, f[0]! * U[1]! - f[1]! * U[0]!];
  const y = (yawDeg * Math.PI) / 180,
    p = (pitchDeg * Math.PI) / 180;
  return [0, 1, 2].map((i) => P[i]! + dist * (Math.cos(p) * (-Math.cos(y) * f[i]! + Math.sin(y) * r[i]!) + Math.sin(p) * U[i]!)) as V3;
}
/** A place framed with the craft (PV2): the eye behind the craft at P on the line from the place Q to it — turned `yawDeg` about the
 *  craft's vertical off that line, raised `pitchDeg` over its horizon, `dist` metres off. */
export function poiEye(P: V3, Q: V3, yawDeg: number, pitchDeg: number, dist: number): V3 {
  const { U } = enuAt(P);
  const away = P.map((x, i) => x - Q[i]!);
  const b = norm3(away.map((x, i) => x - U[i]! * dot3(away, U)));
  const r: V3 = [b[1]! * U[2]! - b[2]! * U[1]!, b[2]! * U[0]! - b[0]! * U[2]!, b[0]! * U[1]! - b[1]! * U[0]!];
  const y = (yawDeg * Math.PI) / 180,
    p = (pitchDeg * Math.PI) / 180;
  return [0, 1, 2].map((i) => P[i]! + dist * (Math.cos(p) * (Math.cos(y) * b[i]! + Math.sin(y) * r[i]!) + Math.sin(p) * U[i]!)) as V3;
}
/** The look that holds a craft at P and a place at Q from an eye: its direction shared between the two (`share` 0 the craft, 1 the
 *  place), its vertical field [°] opened so both lie within the frame — a fifth of margin, at least `fovMin`, at most `fovMax`.
 *  The craft is the subject: when the two lie too far apart for `fovMax` (an eye turned far off the line from the place), the look
 *  slides back toward the craft until it sits within the frame's inner four fifths, and `craftFirst` says so — the place then
 *  only partly in, or out (PV2, 2 Dec 2026: a side shot at 65–85° held the bridge and lost the jet out of the frame's edge). */
export function framePair(eye: V3, P: V3, Q: V3, share: number, aspect: number, fovMin = 20, fovMax = 60) {
  const dP = norm3(P.map((x, i) => x - eye[i]!)),
    dQ = norm3(Q.map((x, i) => x - eye[i]!));
  const { U } = enuAt(eye);
  // (for a share: the look, and the half field's tangent each one needs across (over the aspect) and up the picture)
  const fit = (k: number) => {
    const f = norm3(dP.map((x, i) => x * (1 - k) + dQ[i]! * k));
    const r = norm3([f[1]! * U[2]! - f[2]! * U[1]!, f[2]! * U[0]! - f[0]! * U[2]!, f[0]! * U[1]! - f[1]! * U[0]!]);
    const u: V3 = [r[1]! * f[2]! - r[2]! * f[1]!, r[2]! * f[0]! - r[0]! * f[2]!, r[0]! * f[1]! - r[1]! * f[0]!];
    const need = (d: V3) => {
      const z = Math.max(dot3(d, f), 1e-3);
      return Math.max(Math.abs(dot3(d, u)) / z, Math.abs(dot3(d, r)) / z / aspect);
    };
    return { f, craft: need(dP), both: Math.max(need(dP), need(dQ)) };
  };
  const tanMax = Math.tan((fovMax * Math.PI) / 360);
  let k = share,
    F = fit(k),
    craftFirst = false;
  if (F.both * 1.25 > tanMax && F.craft * 1.25 > tanMax) {
    // (the largest share that keeps the craft within the frame's inner four fifths at the widest field)
    craftFirst = true;
    let lo = 0,
      hi = share;
    for (let i = 0; i < 24; i++) {
      const m = (lo + hi) / 2;
      if (fit(m).craft * 1.25 <= tanMax) lo = m;
      else hi = m;
    }
    k = lo;
    F = fit(k);
  }
  const fov = Math.min(fovMax, Math.max(fovMin, (2 * Math.atan(F.both * 1.25) * 180) / Math.PI));
  return { target: eye.map((x, i) => x + F.f[i]! * 1000) as V3, fov, share: k, craftFirst };
}
/** a body's figure: its equatorial radius [m], its flattening */
export interface Figure {
  a: number;
  f: number;
}
const WGS84: Figure = { a: WGS84_A, f: WGS84_F };
/** The look from an eye to a point (both fixed to the Earth [m] — or to another body, over its figure `fig`): the eye's latitude,
 *  longitude [°], height over the ellipsoid [m], heading and pitch [°]. */
export function lookFrom(eye: V3, target: V3, fig: Figure = WGS84) {
  const { g, E, N, U } = enuAt(eye, fig);
  const d = norm3(target.map((x, i) => x - eye[i]!));
  return {
    lat: (g.lat * 180) / Math.PI,
    lon: (g.lon * 180) / Math.PI,
    h: g.h,
    heading: ((Math.atan2(dot3(d, E), dot3(d, N)) * 180) / Math.PI + 360) % 360,
    pitch: (Math.asin(Math.max(-1, Math.min(1, dot3(d, U)))) * 180) / Math.PI,
  };
}
const cross3 = (a: readonly number[], b: readonly number[]): V3 => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
];
/** `a` less its part along the unit `d`, made unit (null when nothing is left: `a` along `d`) */
const across = (a: readonly number[], d: readonly number[]): V3 | null => {
  const k = dot3(a, d);
  const x = [a[0]! - d[0]! * k, a[1]! - d[1]! * k, a[2]! - d[2]! * k];
  return Math.hypot(x[0]!, x[1]!, x[2]!) < 1e-6 ? null : norm3(x);
};
/** A chase's eye (PV4) about a subject at P [m, fixed to the Earth], its nose `fwd` and its up `up`: `back` metres behind it, `up` over
 *  it, `side` to its right, in axes whose up is taken `bank` of the way from the level (the local vertical, square to its nose) to its
 *  own; the look `ahead` metres in front of it. The eye, the look's target, the picture's up. */
export function chaseEye(
  P: V3,
  fwd: readonly number[],
  upC: readonly number[],
  o: { back: number; up: number; side?: number; bank?: number; ahead?: number },
) {
  const { U } = enuAt(P);
  const f = norm3(fwd);
  const uC = across(upC, f) ?? U;
  const uL = across(U, f) ?? uC;
  const b = o.bank ?? 0.35;
  const u = norm3(uL.map((x, i) => x * (1 - b) + uC[i]! * b));
  const r = cross3(f, u);
  const side = o.side ?? 0;
  const eye = [0, 1, 2].map((i) => P[i]! - f[i]! * o.back + u[i]! * o.up + r[i]! * side) as V3;
  const target = [0, 1, 2].map((i) => P[i]! + f[i]! * (o.ahead ?? 0)) as V3;
  return { eye, target, up: u };
}
/** The roll [°] that turns a look's level picture until its up lies along `up` (positive: the camera banked right — `__bh.film.eye`'s) */
export function rollFor(eye: V3, target: V3, up: readonly number[]): number {
  const d = norm3(target.map((x, i) => x - eye[i]!));
  const { U } = enuAt(eye);
  const uL = across(U, d);
  const u = across(up, d);
  if (!uL || !u) return 0;
  const right = cross3(d, uL);
  return (Math.atan2(dot3(u, right), dot3(u, uL)) * 180) / Math.PI;
}
/** The level heading of a velocity (or a nose) at P: its part along the local horizon, unit; the right hand on that horizon */
function levelAxes(P: V3, dir: readonly number[]) {
  const { U } = enuAt(P);
  const h = across(dir, U) ?? norm3(dir);
  return { h, r: cross3(h, U), U };
}
/** A fly-by's eye (PV4): `lead` seconds on along the velocity `v` [m/s] from P, `side` metres to the path's right on the level, `up`
 *  over it. (The place under it then, to set it over the ground: the caller's.) */
export function flybyEye(P: V3, v: readonly number[], lead: number, side: number, up: number, level: readonly number[] = v): V3 {
  const { r, U } = levelAxes(P, level);
  return [0, 1, 2].map((i) => P[i]! + v[i]! * lead + r[i]! * side + U[i]! * up) as V3;
}
/** A tracking shot's eye (PV4): beside a subject at P on its level heading (`dir`: its velocity, or its nose): `side` metres to its
 *  right, `up` over it, `along` ahead of it. */
export function trackEye(P: V3, dir: readonly number[], side: number, up: number, along: number): V3 {
  const { h, r, U } = levelAxes(P, dir);
  return [0, 1, 2].map((i) => P[i]! + r[i]! * side + U[i]! * up + h[i]! * along) as V3;
}
/** The vertical field [°] that holds a subject `len` metres long at `dist` metres as `share` of the picture's height (4…70°) */
export function lensFor(len: number, dist: number, share: number): number {
  const a = 2 * Math.atan(len / 2 / Math.max(dist, 1));
  return Math.min(70, Math.max(4, (a / Math.max(share, 0.01)) * (180 / Math.PI)));
}
/** A hand-held camera's shake at time t [s]: heading, pitch, roll [°] for an amplitude `amp` [°] — sums of sines at unrelated
 *  frequencies (a few hertz and less): deterministic, the same film twice the same */
export function shakeAt(t: number, amp: number): [number, number, number] {
  const n = (a: number, b: number, c: number, p: number) =>
    (Math.sin(t * a + p) * 0.5 + Math.sin(t * b + 2 * p) * 0.3 + Math.sin(t * c + 3 * p) * 0.2) * amp;
  return [n(5.3, 11.7, 23.1, 0.3), n(4.1, 13.3, 19.7, 1.7), 0.5 * n(3.7, 9.1, 17.3, 2.9)];
}
/** eased in and out (a smoothstep): a camera move starts and ends at rest */
const ease = (u: number) => {
  const x = Math.min(1, Math.max(0, u));
  return x * x * (3 - 2 * x);
};

/** The events a flight announces. */
export type CineEvent =
  | { kind: "start" }
  | { kind: "formed" }
  | { kind: "join"; target: string }
  | { kind: "before-takeover"; target: string }
  | { kind: "takeover"; left: string }
  | { kind: "landed" }
  | { kind: "lost"; target?: string }
  | { kind: "end" };

/** The promo film's settings (PV0). */
export interface PromoOptions {
  /** images a second (24); `game`: the game's own rate at these settings, measured before the film (PV6) */
  fps?: number | "game";
  /** PV6 (Sam, 3 Dec 2026 — tests/e2e/lib/promo-settings.ts, PROMO_*): the game's extended-range output filmed HDR10 (false) */
  hdr?: boolean;
  /** settings.pixelRatio: the canvas's pixels a film pixel, the frame its size (1) */
  pixelRatio?: number;
  /** settings.realtimeSubsampling ("auto") */
  subsampling?: "auto" | 1 | 2 | 3 | 4 | 6 | 8;
  /** settings.earthRasterShading ("every") */
  shading?: "auto" | "every" | "half" | "quarter" | "eighth" | "sixteenth";
  /** settings.lensFlare (0) */
  flare?: number;
  /** the frame's size [px] (1920×1080; 1280×720) */
  width?: number;
  height?: number;
  /** waited at most for the scene's data before a frame [s] (the first frame of a shot: `shotDataS`) — 0: none waited for, what is
   *  missing at a shot's first frame only said (`dataWaits[].skipped`). By default 0 for the tests' films, 60 / 120 s for the real
   *  ones (PROMO_FULL=1) or PROMO_WAIT=1 (Sam, 2 Dec 2026: « tant qu'on teste, on peut se permettre de ne plus attendre le chargement
   *  des données pour aller plus vite ») */
  dataS?: number;
  shotDataS?: number;
  /** the film's shutter: a share of each frame's motion (0.5: 180°) */
  shutter?: number;
  /** H.264's quality (14: visually lossless) */
  crf?: number;
  /** the flight played at each cut before the shot's first frame is captured, its views settled [s] (0.5) */
  prerollS?: number;
  /** the raster's render scale (1: every pixel — the promo films'; Sam, 2 Dec 2026: the e2e at 720p and 0.5, to go faster) */
  scale?: number;
  /** the game's sound in the film (PV3: the engines, the wind, the game's own events — no beeps, voices, alarms, music): taped frame
   *  by frame, rendered offline, muxed AAC (true) */
  audio?: boolean;
  /** (PV5) each frame of a traced scene — the hole, the wormhole — rendered to convergence (`__bh.film.still`): its samples a pixel
   *  (0: the live frame, as the raster's Earth must be) — Sam, 3 Dec 2026: « on n'attend pas que chaque image soit convergée » */
  spp?: number;
  /** the game's interface kept in the film (VIDEOS-PROMO §10 — the airport view's panels, tags, radio; false: the clean frame). HDR10:
   *  each frame's interface captured alone and laid over the image at SDR white (`__bh.film.uiLayer`) */
  ui?: boolean;
  /** a frame's wait for what its shot already gave up on [s] (3): 0 where it is known never to come */
  gaveUpS?: number;
  /** the captures written fast (a PNG twice the size, half its time): a frame come out black is then not told by its size, nor drawn again */
  fastPng?: boolean;
  /** (PLAN-REGLAGES-MACHINES RM12 — PROMO_PROFILE=1) the film at the machine's real profile: the game in its Game automatic mode, its
   *  environment classified as it plays, the machine's profile for it applied by the game itself (src/quality/machine.ts) — the film
   *  asks only for what is no quality setting (the raster, the lens flare, the path hidden), never a pixel ratio, a scale, a shading
   *  or a subsampling; with `fps: "game"`, the game's rate measured at each shot, each frame one step of that shot's 1/fps. What the
   *  game chose is read each second and kept (cuts.json `render.seen`: the environment, the profile, the canvas). SDR only (Q15). */
  profile?: boolean;
}

export interface DirectorOptions {
  /** the subject's size [m] — the formation's span: the wide shots' distance */
  span?: number;
  /** where the film goes (a folder: frames, then film.mp4); none: not recorded */
  filmDir?: string;
  log?(text: string): void;
}

/** a promo film's settings, its rate known (`game`'s measured) */
type PromoSet = Omit<Required<PromoOptions>, "fps"> & { fps: number };

/** the settings a promo film holds (PV6), as the page has them: the asked ones checked against these each second — at the real profile
 *  (RM12), only those that are no quality setting: the game in its automatic mode chooses the rest */
const promoSettings = (P: PromoSet) =>
  P.profile
    ? {
        quality: "game",
        earthPipeline: "raster",
        realtimeSubsampling: "auto",
        dynamicResolution: true,
        lensFlare: P.flare,
        hdr: "off",
        pathInView: false,
        hudPath: false,
      }
    : promoFixed(P);
const promoFixed = (P: PromoSet) => ({
  pixelRatio: P.pixelRatio,
  earthPipeline: "raster",
  earthRasterShading: P.shading,
  realtimeSubsampling: P.subsampling,
  dynamicResolution: false,
  lensFlare: P.flare,
  hdr: P.hdr ? "on" : "off",
  // (the ship's predicted path not drawn in the view — the cyan tube, its perspective line on the HUD —: Sam, 3 Dec 2026, « dans les
  // vidéos de trou noir, avec le vaisseau, il faut désactiver la trace de prédiction de trajectoire » — a film shows the scene, not the
  // pilot's aids; the map keeps it)
  pathInView: false,
  hudPath: false,
});

/** (page JS) a film's clean frame: the image alone — the render and its lights' overlay —; the toasts, the status pill, the minimap, the
 *  test's banner hidden while it rolls (the game's H leaves them: the first films showed them, 1 Dec 2026) — `body.film-clean`'s style,
 *  put in the page once; RM12's witness stills take it too, the film's frame and the game's compared alike */
export const FILM_CLEAN_JS = `if (!document.getElementById("film-clean")) { const st = document.createElement("style"); st.id = "film-clean";
        st.textContent = "body.film-clean > *:not(#view):not(#overlay):not(canvas.fl-hud):not(#film-stack) { visibility: hidden !important; }"
          + " body.film-clean:not(.film-cockpit) > canvas.fl-hud { visibility: hidden !important; }"
          + " body.film-clean ~ * { visibility: hidden !important; }"
          + " body.film-clean #view { pointer-events: none !important; }"; document.head.append(st); }`;

const ffmpegBin = () => Bun.which("ffmpeg") ?? (Bun.file("/opt/homebrew/bin/ffmpeg").size ? "/opt/homebrew/bin/ffmpeg" : null);

const now = () => performance.now() / 1000;
/** (PV5) a converged frame's longest render (`__bh.film.still`) [s]: its quality kernel compiled at the first, then each frame's samples */
const STILL_CAP_S = 180;
/** the converged frames' render times: median, 95th centile, longest [ms] */
const stillStats = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return { median: s[s.length >> 1] ?? null, p95: s[Math.floor(s.length * 0.95)] ?? null, max: s.at(-1) ?? null };
};
/** (PV5) the longest wait for a scene's kernels [s] — Director.compiled */
const COMPILE_CAP_S = 90;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** a promo frame's wait for what the shot already gave up on [s] (PromoOptions.dataS's cap waited once, not at every frame) */
const GAVE_UP_S = 3;
/** what a frame still waits for, each reason's numbers left out — the same missing data from one frame to the next (exported for its
 *  test) */
export const whyKeys = (why: readonly string[]) => why.map((w) => w.replace(/\d+(\.\d+)?/g, "#"));
/** whether `why` holds a reason of a kind not among those given up on (`gaveUp`: their keys, one a line) */
export const newWhy = (gaveUp: string, why: readonly string[]) => {
  const had = new Set(gaveUp.split("\n"));
  return whyKeys(why).some((k) => !had.has(k));
};
/** the scene's data waited for before the frames (PromoOptions.dataS): the real films' (PROMO_FULL=1), or asked (PROMO_WAIT=1) */
const PROMO_WAITS = process.env.PROMO_FULL === "1" || process.env.PROMO_WAIT === "1";
/** the films' shutter from the environment (a diagnosis — PROMO_SHUTTER=0: no motion blur, the copies of the trees in a pan told from the
 *  temporal history's, 3 Dec 2026); else the clip's, else 180° */
const PROMO_SHUTTER = process.env.PROMO_SHUTTER !== undefined ? Number(process.env.PROMO_SHUTTER) : undefined;
/** PROMO_TREE_MOTION=0 (a diagnosis, 3 Dec 2026): the swaying crowns' own motion not written (scenery-raster motionOn) — the history reprojects
 *  them by the camera and the depth, as their trunks */
const PROMO_TREE_MOTION_OFF = process.env.PROMO_TREE_MOTION === "0";
/** PROMO_DIAG (a diagnosis, 3 Dec 2026 — PROBLEMES « Toulon-Hyères : copies en chevrons »): passes left out over windows of the film's
 *  time, `from-to:what` joined by commas — what: `mb` (the motion blur), `taa` (the native temporal history), `taau` (the temporal
 *  upsampling) —, e.g. PROMO_DIAG=27-28.5:mb,28.5-30:taa,30-31.5:taau */
const PROMO_DIAG = (process.env.PROMO_DIAG ?? "")
  .split(",")
  .filter(Boolean)
  .map((e) => {
    const [span, what] = e.split(":");
    const [from, to] = (span ?? "").split("-").map(Number);
    return { from: from!, to: to!, what: what ?? "" };
  });

/** The filming's own server on this machine: the page posts each HDR10 frame to it whole (`__bh.film.hdrPost`). */
function frameInbox() {
  let give: ((b: Buffer) => void) | null = null;
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    maxRequestBodySize: 512 << 20,
    async fetch(r) {
      const b = Buffer.from(await r.arrayBuffer());
      give?.(b);
      return new Response(null, {
        status: 204,
        headers: { "Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin" },
      });
    },
  });
  return { port: server.port, next: () => new Promise<Buffer>((r) => (give = r)), close: () => server.stop(true) };
}

/** The look and lens a « look » shot set, given back — the field the page had, the look free, its target — before any other view. */
// (an ISS stream's camera left on by a `free` shot taken back: its view outranks the subject's — subjectcam —, the next group shot
// was that camera's mount turned by the group's angles, inside the station — promo-dock-iss, run t4)
const UNLOOK = `if (window.__filmLook) { const vc = __bh.camera.viewController(); vc.setLookAt(false); __bh.camera.setFov(window.__filmLook.fov);
  __bh.settings.target = vc.s.target = window.__filmLook.target; window.__filmLook = null; }
  if (__bh.camera.viewController().s.issView !== "off") __bh.issCamera("back");`;

export class Director {
  /** the shots queued by the last event, then the playlist's */
  private queue: Shot[] = [];
  private current: Shot | null = null;
  private since = 0;
  private n = 0;
  /** the members to film between events (`wing:k`) */
  members: string[] = [];
  readonly cuts: { t: number; label: string; why: string; pipeline: string | null; framed?: boolean | null }[] = [];
  /** the shot's framing checked (1.5 s after its cut: its craft in the picture — camera.inView) */
  private checked = false;
  private t0 = now();
  private film: { dir: string; frames: { file: string; t: number }[]; off: () => void } | null = null;
  /** the promo film (PV0): its options, frames so far, its clock's origin, the data waited for, the actions due on its clock */
  private promo: {
    o: PromoSet;
    /** the rate asked (`game`: measured — `measured` says how) */
    asked: number | "game";
    measured: { frames: number; s: number; fps: number } | null;
    /** PV6: the settings read back in the page at each second of the film, and what had drifted from the asked (put back, said) — at the
     *  real profile (RM12), the environment the game classified, the machine's class and the profile it applied too */
    seen: {
      t: number;
      canvas: number[];
      scale: number | null;
      hdr: boolean;
      s: Record<string, unknown>;
      env?: string | null;
      machine?: string | null;
      profile?: Record<string, unknown> | null;
    }[];
    drift: { t: number; what: string }[];
    /** (RM12) the film's time so far [s]: its frames' steps summed — each shot's rate its own at the real profile */
    t: number;
    /** (RM12) the flight's time the film stepped [s]: its frames' and its pre-rolls' steps summed */
    stepT: number;
    /** (RM12) each shot's rate: its start on the film's time, its label, its images a second, how they were measured */
    rates: { t: number; label: string; fps: number; measured: { frames: number; s: number; env: string | null } | null }[];
    /** the HDR10 film streamed to ffmpeg (null: an SDR film) — its file, its frames' brightest pixel and mean [cd/m²] */
    hdr: { file: string; ff: ReturnType<typeof Bun.spawn>; peak: number; maxNits: number; fallNits: number; frames: number } | null;
    frames: number;
    base: number;
    dataWaits: { frame: number; s: number; why: string[]; gaveUp: boolean; tiles?: string[]; skipped?: boolean }[];
    /** the frames held for the scene's kernels (`compiled`): before which frame, how long, what compiled — every one, a test's film too */
    compileWaits: { frame: number; s: number; what: string[] }[];
    /** what the shot's last give-up still waited for (null: none since its cut): the same still missing, the next frames wait
     *  `GAVE_UP_S` alone, not the full cap again */
    gaveUp: string | null;
    renderMs: number[];
    /** each converged frame's render (`spp`) [ms] */
    stillMs: number[];
    newShot: boolean;
    /** the game's own camera of the last frame (camera.cineCam: the launch's, the station's; null: none; undefined: no frame yet) */
    cam: string | null | undefined;
    /** the frames drawn again for coming out black */
    blackRetries: number[];
    /** the frames of a « poi » shot where the craft and the place lay too far apart: the look held the craft first */
    craftFirst: number[];
  } | null = null;
  private pending: { at: number; js: string; label?: string }[] = [];
  /** the craft's last place for an orbit (fixed to the Earth [m]), the clock then [s], its velocity [m/s] */
  private poses = new Map<string, { p: number[]; fwd: number[]; up: number[]; len: number; t: number; v: number[] }>();
  /** the computed shot's subject, resolved at its cut (`msl:last` → that missile: kept to its burst) */
  private about = "self";
  /** a chase's or a track's eye's offset from its subject now, on its spring (null: set at the next frame) */
  private offset: V3 | null = null;
  /** an orbit's « behind »: the craft's nose laid on its horizon, the last one that meant something — a craft standing on its tail
   *  has none (the Ranger's climb: the eye thrown off, the craft out of the picture — PV5 film 6, run 4) */
  private flatRef: V3 | null = null;
  /** a fly-by's eye, fixed at its cut */
  private flyAt: V3 | null = null;
  /** the subject's last velocity (a shake's load) */
  private lastV: number[] | null = null;
  /** the place a « poi » shot frames with the craft (fixed to the Earth [m]) */
  private poiAt: V3 | null = null;
  /** (PV5) the figure of the body a path shot is about (not the Earth's), read once */
  private figure: (Figure & { body: string }) | null = null;
  /** a program given (`program`): its shots in turn, the last held to the film's end — no playlist after it */
  private programmed = false;

  constructor(
    readonly page: DirectorPage,
    readonly o: DirectorOptions = {},
  ) {}

  private say(s: string) {
    this.o.log?.(s);
  }

  /** The director's clock [s]: the wall's — a promo film's own while it rolls (one 1/fps step a frame) */
  /** (PV5) the frames a promo film captured so far (`frames/00001.png`…) — not `__bh.film.state().frames`, which counts the pre-rolls'
   *  steps too: a frame picked by that count was past the last file (promo-planets, 3 Dec 2026) */
  get filmed() {
    return this.promo?.frames ?? 0;
  }

  clock() {
    return this.promo ? this.promo.base + this.promo.t : now();
  }

  /** An action on the promo film's clock (PV2): `js` run in the page when its clock reaches `t` [s from the film's start] — before that frame's
   *  step, so the frame shows its first effect —, said in the log; a manoeuvre (`__bh.camera.apSet`, a weapon, a light), a change of
   *  weather or of the hour placed to the frame (Sam, 2 Dec 2026: « une manœuvre simple pendant le plan »). */
  when(t: number, js: string, label?: string) {
    if (!this.promo) throw new Error("director: when() in a promo film only (recordPromo first)");
    this.pending.push({ at: this.promo.base + t, js, label });
  }

  /** An action `sec` seconds on (a zoom's end, a view's second half): on the film's clock in a promo film, else the page's own timer. */
  private later(sec: number, js: string) {
    if (this.promo) {
      this.pending.push({ at: this.clock() + sec, js });
      return Promise.resolve(true);
    }
    return this.page.js(`(setTimeout(() => { ${js} }, ${Math.round(sec * 1000)}), true)`);
  }

  /** The wide shot's distance for the formation [m]. */
  private wide(k = 2.6) {
    return Math.max(120, (this.o.span ?? 120) * k);
  }

  /** The sequence an event cuts to. */
  shotsFor(e: CineEvent): Shot[] {
    const me = "self";
    const all = [me, ...this.members];
    switch (e.kind) {
      case "start":
        return [
          {
            kind: "group",
            targets: all,
            yaw: 160,
            pitch: 14,
            fov: 34,
            from: 60,
            hold: 8,
            label: "establishing — the whole flight, the lens pushed in",
          },
          { kind: "cockpit", yaw: 0, pitch: -9, fov: 62, hold: 6, label: "the cockpit — the HUD, the instruments" },
          { kind: "own", mount: "director", cine: "orbit", hold: 8, label: "director: orbit" },
        ];
      case "formed":
        return [
          {
            kind: "group",
            targets: all,
            yaw: 250,
            pitch: 6,
            fov: 30,
            from: 44,
            hold: 9,
            label: "the formation, from its left, zooming in",
          },
          { kind: "own", mount: "director", cine: "pass", hold: 8, label: "director: fly-by" },
        ];
      case "join":
        return [
          { kind: "look", target: e.target, fov: 24, from: 50, hold: 5, label: `${e.target} joining — from the cockpit, the lens on it` },
          {
            kind: "group",
            targets: [e.target, me],
            yaw: 120,
            pitch: 10,
            fov: 32,
            from: 48,
            hold: 7,
            label: `${e.target} and the pilot — the two together`,
          },
          { kind: "subject", target: e.target, view: "chase", zoom: 1, hold: 6, label: `${e.target} joining — behind it` },
        ];
      case "before-takeover":
        return [
          { kind: "look", target: e.target, fov: 20, from: 45, hold: 4, label: `${e.target} — from the cockpit, zooming on it` },
          {
            kind: "group",
            targets: [e.target, me],
            yaw: 200,
            pitch: 8,
            fov: 30,
            from: 40,
            hold: 5,
            label: `${e.target} about to be taken over — with the pilot`,
          },
        ];
      case "takeover":
        return [
          { kind: "cockpit", yaw: 0, pitch: -9, fov: 62, hold: 5, label: "the new craft — its cockpit, its instruments" },
          { kind: "look", target: e.left, fov: 30, from: 50, hold: 5, label: `${e.left} — the craft left, from the new cockpit` },
          {
            kind: "group",
            targets: [me, e.left],
            yaw: 135,
            pitch: 12,
            fov: 32,
            from: 50,
            hold: 7,
            label: "the craft taken and the craft left",
          },
          { kind: "own", mount: "director", cine: "pass", hold: 8, label: "director: fly-by of the craft taken" },
        ];
      case "landed":
        return [{ kind: "own", mount: "director", cine: "tracking", hold: 10, label: "director: tracking the rollout" }];
      case "lost":
        return e.target
          ? [{ kind: "subject", target: e.target, view: "around", yaw: 160, pitch: 15, zoom: 2, hold: 8, label: `${e.target} — lost` }]
          : [{ kind: "own", mount: "director", cine: "tracking", hold: 8, label: "director: the loss, from afar" }];
      case "end":
        return [
          {
            kind: "group",
            targets: all,
            yaw: 170,
            pitch: 20,
            fov: 50,
            from: 30,
            hold: 7,
            label: "closing — the flight, the lens drawn out",
          },
        ];
    }
  }

  /** Between events: the director's own, a member, the flight wide, the chase — in turn, held 7–12 s. */
  private playlist(): Shot {
    const k = this.n++;
    const hold = 7 + ((k * 0.618034) % 1) * 5;
    const m = this.members.length ? this.members[k % this.members.length]! : null;
    const list: Shot[] = [
      { kind: "own", mount: "director", cine: "auto", hold, label: "director: its own choice" },
      ...(this.members.length
        ? [
            {
              kind: "group" as const,
              targets: ["self", ...this.members],
              yaw: 90 + ((k * 67) % 180),
              pitch: 6 + ((k * 11) % 16),
              fov: 32,
              from: 46,
              hold,
              label: "the flight together",
            },
          ]
        : []),
      ...(m ? [{ kind: "look" as const, target: m, fov: 26, from: 44, hold, label: `${m} — from the cockpit, the lens on it` }] : []),
      { kind: "cockpit", yaw: 0, pitch: -9, fov: 62, hold, label: "the cockpit — the HUD, the instruments" },
      ...(m ? [{ kind: "subject" as const, target: m, view: "chase" as const, zoom: 1, hold, label: `${m} — behind it` }] : []),
      { kind: "own", mount: "chase", hold, label: "the chase" },
    ];
    return list[k % list.length]!;
  }

  /** One shot now, as asked (a test's, a scripted film's), then the playlist — its framing checked as any other's. */
  async play(shot: Shot) {
    this.queue = [shot];
    await this.next("asked");
  }

  /** A program: these shots in turn, each held its time, the last to the film's end (a clip's script — PV1). */
  async program(shots: Shot[]) {
    this.programmed = true;
    this.queue = [...shots];
    await this.next("program");
  }

  /** A subject's pose now (PV4: `self` — netOwn's, the main camera's origin, the craft's own: the mount's eye is an offset the renderer
   *  adds —, or any id `__bh.film.subject` knows), with the film's step count; its velocity [m/s] from its last places on the film's
   *  clock (netOwn's own `v` is not on that scale — with it the jet ran a step ahead of the aim, 2 Dec 2026). Gone (a missile burst, a
   *  craft shot down): its last pose, still — the eye stays on where it was. */
  private async pose(id: string, extra = "null") {
    const o = await this.page
      .js<{
        s: { p: number[]; v?: number[] | null; fwd: number[]; up: number[]; len: number } | null;
        n: number | null;
        g: number | null;
      } | null>(`(() => ({ s: __bh.film.subject(${JSON.stringify(id)}), n: __bh.film?.state()?.frames ?? null, g: ${extra} }))()`)
      .catch(() => null);
    if (!o) return null;
    // (the flight's time: the page's film steps — pre-rolls counted, which the director's clock leaves out —, else the wall's)
    const t = this.promo && o.n !== null ? this.promo.stepT : now();
    const L = this.poses.get(id);
    if (!o.s) return L ? { ...L, v: [0, 0, 0], gone: true, g: o.g, t } : null;
    // (from the last two samples; else the game's own velocity — a shot's first frame about a subject no shot sampled before: the
    // runway's fly-by set its eye with none, on the jet itself, 2 Dec 2026 —, else the last known)
    const v =
      L && t - L.t > 1e-6 && t - L.t < 0.5
        ? o.s.p.map((x, i) => (x - L.p[i]!) / (t - L.t))
        : ((o.s.v?.length === 3 ? o.s.v : null) ?? L?.v ?? [0, 0, 0]);
    const P = { p: o.s.p, fwd: o.s.fwd, up: o.s.up, len: o.s.len, t, v };
    this.poses.set(id, P);
    return { ...P, gone: false, g: o.g };
  }

  /** The shot's moves at this moment of it — an orbit's angles, distance, field, eased from → to over its hold (a shot held until its
   *  cut — a hold of a minute or more — over `MOVE_SPAN` seconds); a chase's spring; a fly-by's turning eye —: the eye computed about its
   *  subject (in a promo film about where the next step takes it) and set as a cut. */
  private async animate(lead = true) {
    const s = this.current;
    if (!s) return;
    const u = ease((this.clock() - this.since) / moveSpan(s.hold));
    if (s.kind === "cockpit") {
      if (typeof s.yaw === "number" && typeof s.pitch === "number" && typeof s.fov === "number") return;
      await this.page.js(
        `(() => { if (__bh.settings.shipMount === "cockpit" && !__bh.camera.spectating) { __bh.camera.setLook(${at(s.yaw, u)}, ${at(s.pitch, u)}); __bh.camera.setFov(${at(s.fov, u)}); } return true; })()`,
      );
      return;
    }
    if (s.kind === "free") {
      if (!s.every) return;
      const u = Math.min(1, Math.max(0, (this.clock() - this.since) / s.hold));
      const dt = this.promo ? 1 / this.promo.o.fps : 1 / 30;
      await this.page.js(`(() => { const u = ${u}, dt = ${dt}; ${s.every}; return true; })()`);
      return;
    }
    if (s.kind === "path") {
      // (PV5: no subject — the eye on its keys' curve, its height over the sea made over the ellipsoid by the geoid there, WGS84)
      const raw = (this.clock() - this.since) / s.hold;
      const p = pathAt(s.keys, s.ease === false ? Math.min(1, Math.max(0, raw)) : ease(raw));
      const body = s.body ?? "earth";
      // (another body: no sea — its heights over its figure —; the figure read once for the shot)
      const earth = body === "earth";
      const [nE, nL] = earth
        ? await this.page
            .js<[number, number]>(
              `[__bh.sys.geoid(${p.at.lat}, ${p.at.lon}), ${p.look ? `__bh.sys.geoid(${p.look.lat}, ${p.look.lon})` : 0}]`,
            )
            .catch(() => [0, 0] as [number, number])
        : [0, 0];
      if (!earth && this.figure?.body !== body) {
        const fg = await this.page.js<Figure | null>(`__bh.sys.figure(${JSON.stringify(body)})`);
        if (!fg) throw new Error(`director: path shot about an unknown body « ${body} »`);
        this.figure = { body, ...fg };
      }
      const fig: Figure = earth ? WGS84 : this.figure!;
      const rad = Math.PI / 180;
      let heading = p.heading,
        pitch = p.pitch;
      if (p.look) {
        const eye = geodeticToCart(fig.a, fig.f, p.at.lat * rad, p.at.lon * rad, p.at.h + nE) as V3;
        const tgt = geodeticToCart(fig.a, fig.f, p.look.lat * rad, p.look.lon * rad, p.look.h + nL) as V3;
        const l = lookFrom(eye, tgt, fig);
        heading = l.heading;
        pitch = l.pitch;
      }
      // (refused — no craft flown, `settings.ship` off: the free camera cannot start — the shot failed loudly; left silent, the
      // solar system's film kept the eye where the voyage had left it, every world seen from far and still, and passed, 3 Dec 2026)
      const placed = await this.page.js<boolean>(
        `__bh.film.eye(${p.at.lat}, ${p.at.lon}, ${p.at.h + nE}, ${heading}, ${pitch}, ${p.fov}, ${p.roll}, ${JSON.stringify(body)})`,
      );
      if (placed === false)
        throw new Error(`director: « ${s.label} » — __bh.film.eye refused (no craft flown: settings.ship off?), the path not filmed`);
      return;
    }
    if (s.kind === "group" || s.kind === "subject" || (s.kind === "own" && s.mount === "around")) {
      // (the game's own views moved — their angles, distance, lens from → to —: the views themselves keep the craft framed)
      const moves =
        s.kind === "group" ? [s.yaw, s.pitch, s.zoom, s.fov] : s.kind === "subject" ? [s.yaw, s.pitch, s.zoom] : [s.yaw, s.pitch, s.dist];
      if (!moves.some((r) => Array.isArray(r))) return;
      if (s.kind === "own")
        await this.page.js(
          `(() => { if (!__bh.camera.spectating) Object.assign(__bh.camera.outside, { yaw: ${at(s.yaw, u)}, pitch: ${at(s.pitch, u)}, dist: ${at(s.dist, u)} }); return true; })()`,
        );
      else {
        const f = s.kind === "group" && Array.isArray(s.fov) ? at(s.fov, u) : null;
        await this.page.js(`(() => { if (!__bh.camera.spectating) return false; const vc = __bh.camera.viewController();
          vc.subject.yaw = ${at(s.yaw, u) ?? 0}; vc.subject.pitch = ${at(s.pitch, u) ?? 0}; vc.subject.zoom = ${at(s.zoom, u) ?? 1};
          ${f === null ? "" : `vc.s.fov = ${f}; vc.setFov(${f});`} return true; })()`);
      }
      return;
    }
    const computed = s.kind === "orbit" || s.kind === "poi" || s.kind === "chase" || s.kind === "flyby" || s.kind === "track";
    if (!computed && !(s.kind === "tripod" && s.with)) return;
    const id = s.kind === "tripod" ? "self" : this.about;
    // (a tripod's ground read with the craft: the finer tiles arriving raise or lower it)
    const o = await this.pose(id, s.kind === "tripod" ? `__bh.sys.groundAt(${s.lat}, ${s.lon})` : "null");
    if (!o) return;
    const ahead = this.promo && lead && !o.gone ? 1 / this.promo.o.fps : 0;
    const P = o.p.map((x, i) => x + o.v[i]! * ahead) as V3;
    const dt = this.promo ? 1 / this.promo.o.fps : 0.04;
    // (its nose laid on its horizon, each frame of every shot — kept across the cuts: a craft already on its tail at an orbit's cut
    // keeps the « behind » it had on the runway)
    {
      const { U } = enuAt(P);
      const fw = o.fwd as V3;
      const flat = fw.map((x, i) => x - U[i]! * dot3(fw, U)) as V3;
      if (Math.hypot(...flat) > 0.25 * Math.hypot(...fw)) this.flatRef = norm3(flat);
      else {
        // (none kept — the cuts before it a tripod's, a cockpit's —: a craft pitched up on its tail has its back the other way, its
        // top's opposite laid on the horizon is where its nose pointed)
        const up = o.up as V3;
        const back = up.map((x, i) => -(x - U[i]! * dot3(up, U))) as V3;
        if (!this.flatRef && Math.hypot(...back) > 0.25) this.flatRef = norm3(back);
      }
    }
    const shake = (amp: number | undefined) => {
      if (!amp) return [0, 0, 0] as const;
      // (more at speed and under load: the air's buffet — its speed [m/s] and its acceleration from its last velocities)
      const sp = Math.hypot(o.v[0]!, o.v[1]!, o.v[2]!);
      const A = this.lastV ? Math.hypot(...o.v.map((x, i) => x - this.lastV![i]!)) / dt / 9.81 : 0;
      this.lastV = o.v;
      return shakeAt(o.t, amp * (0.4 + Math.min(sp, 400) / 400 + Math.min(A, 9) / 9));
    };
    const set = async (eye: V3, target: V3, fov: number | undefined, up?: readonly number[], amp?: number, subject: V3 = P) => {
      let look = lookFrom(eye, target);
      // (never under the ground — Sam, 3 Dec 2026: « que pendant les transitions, les mouvements de caméra n'aillent pas sous le sol »:
      // an eye less than 3 m over the ground under it lifted to 3 m, its look kept on the subject)
      if (look.h < 9000) {
        const g = await this.page.js<number | null>(`__bh.sys.groundAt(${look.lat}, ${look.lon})`).catch(() => null);
        if (typeof g === "number" && Number.isFinite(g) && look.h < g + 3) {
          eye = geodeticToCart(WGS84_A, WGS84_F, (look.lat * Math.PI) / 180, (look.lon * Math.PI) / 180, g + 3) as V3;
          look = lookFrom(eye, target);
        }
      }
      const [dh, dp, dr] = shake(amp);
      const roll = (up ? rollFor(eye, target, up) : 0) + dr;
      if ("focus" in s && s.focus) await this.page.js(`__bh.film.focus(${Math.hypot(...subject.map((x, i) => x - eye[i]!))})`);
      const placed = await this.page.js<boolean>(
        `__bh.film.eye(${look.lat}, ${look.lon}, ${look.h}, ${look.heading + dh}, ${look.pitch + dp}, ${fov ?? "undefined"}, ${roll})`,
      );
      if (placed === false) throw new Error(`director: « ${s.label} » — __bh.film.eye refused (no craft flown: settings.ship off?)`);
    };
    // (a spring on the eye's offset from its subject, on the film's clock: a cut sets it where it is asked)
    const spring = (want: V3, lag: number) => {
      const k = this.offset && lag > 0 ? 1 - Math.exp(-dt / lag) : 1;
      const off = want.map((x, i) => x - P[i]!) as V3;
      this.offset = this.offset ? (this.offset.map((x, i) => x + (off[i]! - x) * k) as V3) : off;
      return P.map((x, i) => x + this.offset![i]!) as V3;
    };
    if (s.kind === "chase") {
      const c = chaseEye(P, o.fwd, o.up, {
        back: at(s.back, u)!,
        up: at(s.up, u)!,
        side: at(s.side, u),
        bank: s.bank,
        ahead: s.ahead ?? 30,
      });
      return set(spring(c.eye, s.lag ?? 0.35), c.target, at(s.fov, u), c.up, s.shake);
    }
    // (a heading on the level: a craft climbing on its tail — the Ranger's rocket climb — has none of its own, its velocity and its
    // nose straight up: the nose laid on the horizon it last had, as the orbit's)
    const level = (d: readonly number[]) => {
      const { U } = enuAt(P);
      const k = dot3(d, U);
      return this.flatRef && Math.hypot(...d.map((x, i) => x - U[i]! * k)) < 0.25 * Math.hypot(...d) ? this.flatRef : d;
    };
    if (s.kind === "track") {
      const dir = level(Math.hypot(o.v[0]!, o.v[1]!, o.v[2]!) > 5 ? o.v : o.fwd);
      const eye = spring(trackEye(P, dir, at(s.side, u)!, at(s.up, u)!, at(s.along, u)!), s.lag ?? 0.25);
      if (!s.look)
        return set(
          eye,
          P,
          s.frame ? lensFor(o.len, Math.hypot(...P.map((x, i) => x - eye[i]!)), s.frame) : at(s.fov, u),
          undefined,
          s.shake,
        );
      // (the one looked at: where it will be when this frame is drawn)
      const q = await this.pose(s.look);
      if (!q) return;
      const Q = q.p.map((x, i) => x + q.v[i]! * ahead) as V3;
      const d = Math.hypot(...Q.map((x, i) => x - eye[i]!));
      return set(eye, Q, s.frame ? lensFor(q.len, d, s.frame) : at(s.fov, u), undefined, s.shake, Q);
    }
    if (s.kind === "flyby") {
      // (the eye set at the cut — where the subject will pass `lead` s on, beside its path; over the ground there, read once)
      if (!this.flyAt) {
        let eye = flybyEye(P, o.v, s.lead, s.side, s.up, level(o.v));
        if (s.ground) {
          const g = cartToGeodetic(WGS84_A, WGS84_F, eye);
          const lat = (g.lat * 180) / Math.PI,
            lon = (g.lon * 180) / Math.PI;
          const h = await this.page.js<number | null>(`__bh.sys.groundAt(${lat}, ${lon})`).catch(() => null);
          eye = geodeticToCart(WGS84_A, WGS84_F, g.lat, g.lon, (h ?? 0) + s.up) as V3;
        }
        this.flyAt = eye;
      }
      const d = Math.hypot(...P.map((x, i) => x - this.flyAt![i]!));
      return set(this.flyAt, P, s.frame ? lensFor(o.len, d, s.frame) : (at(s.fov, u) ?? 40), undefined, s.shake);
    }
    if (s.kind === "poi" || s.kind === "tripod") {
      // (the other subject, moving — PV4 —, or the place fixed to the Earth)
      let Q = this.poiAt;
      if (s.kind === "poi" && typeof s.at === "string") {
        const q = await this.pose(s.at);
        Q = q ? (q.p as V3) : null;
      }
      if (!Q) return;
      const eye =
        s.kind === "poi"
          ? poiEye(P, Q, at(s.yaw, u) ?? 0, at(s.pitch, u) ?? 6, at(s.dist, u)!)
          : (geodeticToCart(WGS84_A, WGS84_F, (s.lat * Math.PI) / 180, (s.lon * Math.PI) / 180, (o.g ?? 0) + (s.h ?? 1.7)) as V3);
      const aspect = this.promo ? this.promo.o.width / this.promo.o.height : 16 / 9;
      const F = framePair(eye, P, Q, at(s.aim, u) ?? 0.5, aspect, s.fovMin, s.fovMax);
      if (F.craftFirst && this.promo) {
        if (!this.promo.craftFirst.length || this.promo.craftFirst.at(-1)! < this.promo.frames)
          this.say(
            `poi: the craft and the place too far apart at frame ${this.promo.frames + 1} — the craft held first (share ${F.share.toFixed(2)})`,
          );
        if (this.promo.craftFirst.at(-1) !== this.promo.frames + 1) this.promo.craftFirst.push(this.promo.frames + 1);
      }
      return set(eye, F.target, F.fov);
    }
    // (its « behind » the nose laid on the horizon while it has one — a quarter of it at least —, else the last such)
    const eye = orbitEye(P, this.flatRef ?? (o.fwd as V3), at(s.yaw, u)!, at(s.pitch, u)!, at(s.dist, u)!);
    return set(eye, P, at(s.fov, u));
  }

  /** An event: its shots now (the queue's rest dropped). */
  async cue(e: CineEvent) {
    this.queue = this.shotsFor(e);
    this.say(`🎬 ${e.kind}${"target" in e && e.target ? ` ${e.target}` : ""}${"left" in e ? ` (left: ${e.left})` : ""}`);
    await this.next(e.kind);
  }

  /** The clock's turn (called each second or so): the shot held its time — the next. */
  async tick() {
    if (!this.current || this.clock() - this.since >= this.current.hold) {
      // (a program's last shot: held to the film's end)
      if (this.programmed && !this.queue.length && this.current) return this.animate();
      return this.next("its time");
    }
    await this.animate();
    // (coherent: 1.5 s after the cut, the shot's craft in the picture — else the next shot at once)
    if (!this.checked && this.clock() - this.since > 1.5) {
      this.checked = true;
      const ids = this.framedIds(this.current);
      if (!ids.length) return;
      const framed = await this.framed(ids);
      const cut = this.cuts.at(-1);
      if (cut) cut.framed = framed;
      if (framed === false) {
        this.say(`🎬 ⚠ ${this.current.label}: its craft out of the picture — the next shot`);
        await this.next("out of frame");
      }
    }
  }

  /** The craft a shot must show (its group, its subject, a look's target). */
  private framedIds(s: Shot): string[] {
    return s.kind === "group" ? s.targets : s.kind === "look" || s.kind === "subject" ? [s.target] : [];
  }

  /** Whether all these craft are in the picture now (within the frame, ahead of the eye); null: not known. */
  async framed(ids: string[]): Promise<boolean | null> {
    const r = await this.page
      .js<Record<string, { x: number; y: number; ahead: boolean } | null>>(`__bh.camera.inView(${JSON.stringify(ids)})`)
      .catch(() => null);
    if (!r) return null;
    const v = Object.values(r);
    if (v.some((x) => x === null)) return null;
    return v.every((x) => !!x && x.ahead && Math.abs(x.x) <= 1.05 && Math.abs(x.y) <= 1.05);
  }

  private async next(why: string) {
    let s = this.queue.shift() ?? this.playlist();
    // (coherent: a shot names only craft there and alive — the others dropped from a group, a member gone skipped)
    // (the fleet's members alive; a fight's aircraft and its missiles still flying — cbt:, msl: — W6's films; an aircraft shot down
    // while its wreck falls, burning — the game films it until it crashes (main.ts subjectsEcef) —: promo-war's kill shot, which a
    // filter on `alive` alone turned into the director's own choice, the explosion unfilmed — PV5 film 4, run 1)
    const alive = await this.page
      .js<string[]>(`(() => { const W = __bh.camera.combat?.status === "run" ? __bh.camera.combat.world : null;
        return [...(__bh.camera.wing?.list ?? []).filter((w) => w.alive).map((w) => "wing:" + w.k),
          ...(W ? W.targets.filter((q) => q.peer === undefined && (q.alive || (q.wreck && Number.isNaN(q.wreck.crashedAt)))).map((q) => "cbt:" + q.id) : []),
          ...(W ? W.missiles.filter((m) => m.alive && !m.remote).map((m) => "msl:" + m.id) : [])]; })()`)
      .catch(() => [] as string[]);
    // (a target the game names — `iss`, the fleet's `endurance`, a body —: not a fight's or a fleet member's, kept: the dockings' films)
    const there = (id: string) => id === "self" || !id.includes(":") || alive.includes(id);
    if (s.kind === "group") {
      const t = s.targets.filter(there);
      s =
        t.length >= 2
          ? { ...s, targets: t }
          : { kind: "own", mount: "around", yaw: s.yaw, pitch: s.pitch, dist: this.wide(), hold: s.hold, label: `${s.label} (alone)` };
    } else if ((s.kind === "look" || s.kind === "subject") && !there(s.target)) {
      s = { kind: "own", mount: "director", cine: "auto", hold: s.hold, label: "director: its own choice (the craft gone)" };
    }
    // (a look from the cockpit only where its windows look — Sam, 1 Dec 2026: « qu'on regarde seulement par les fenêtres en A320 » —:
    // a craft behind or above the airliner's windscreen and side windows is filmed from outside instead)
    if (s.kind === "look" && !(await this.seenThroughWindows(s.target))) {
      this.say(`🎬 ${s.target} not in the cockpit's windows — from outside instead`);
      s = {
        kind: "subject",
        target: s.target,
        view: "around",
        yaw: 30,
        pitch: 8,
        zoom: 1.2,
        hold: s.hold,
        label: `${s.target} — from outside (not in the windows)`,
      };
    }
    await this.apply(s).catch((e) => this.say(`🎬 shot failed (${s.label}): ${e}`));
    this.current = s;
    this.since = this.clock();
    if (this.promo) {
      this.promo.newShot = true;
      this.promo.gaveUp = null;
    }
    this.checked = false;
    const pipeline = await this.pipeline();
    // (a promo film's cut on its own clock — from its first frame, not from the director's making: the setup's wall time between the
    // two put the first cut at 0.04 s on a slow CI runner, 3 Dec 2026)
    const from = this.promo ? this.promo.base : this.t0;
    this.cuts.push({ t: Math.round((this.clock() - from) * 100) / 100, label: s.label, why, pipeline });
    this.say(`🎬 cut → ${s.label}${pipeline && pipeline !== "raster" ? ` ⚠ drawn ${pipeline}, not raster` : ""}`);
  }

  /** Whether the craft `target` (`wing:k`, a fight's `cbt:<id>`) lies in the pilot's windows: its bearing and elevation on his craft's own axes within his
   *  cockpit's glass — the A320's windscreen and side windows (±115°, −12° … +18°), the F-35's bubble canopy (±150°, −20° … +80°). */
  seenThroughWindows(target: string) {
    return this.page
      .js<boolean>(`(() => {
        const o = __bh.camera.netOwn(), id = ${JSON.stringify(target)};
        // (a member of the fleet, or a fight's craft — cbt:<id>, W9's bandits —: its place fixed to the Earth)
        const W = __bh.camera.combat?.world, q = id.startsWith("cbt:") && W ? W.target(Number(id.slice(4))) : null;
        const w = id.startsWith("wing:") ? __bh.camera.wing?.list.find((x) => x.k === Number(id.slice(5))) : null;
        const p = q ? W.earthOf(q.p) : w ? w.jet.p : null;
        if (!o || !p) return false;
        const d = [0, 1, 2].map((i) => p[i] - o.p[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const f = dot(d, o.fwd), r = dot(d, o.right), u = dot(d, o.up);
        const az = Math.abs(Math.atan2(r, f)) * 180 / Math.PI, el = Math.atan2(u, Math.hypot(f, r)) * 180 / Math.PI;
        return __bh.fleet.active === "a320" ? az <= 115 && el >= -12 && el <= 18 : az <= 150 && el >= -20 && el <= 80;
      })()`)
      .catch(() => false);
  }

  /** The near Earth's pipeline drawing now ("raster" | "trace"; null: not known). */
  private pipeline() {
    return this.page
      .js<string | null>(`(() => { try { return String(__bh.renderer.earthPipelineNow(__bh.settings)); } catch { return null; } })()`)
      .catch(() => null);
  }

  /** The pilot's own view, before an action that moves his craft (a take-over, a placing): his look and lens given back too. */
  async aboard() {
    await this.page.js(`(() => { if (__bh.camera.spectating) __bh.spectate(false); ${UNLOOK} return true; })()`);
  }

  private async apply(s: Shot) {
    // (a computed shot's subject resolved once at its cut — `msl:last` the missile just fired, kept to its burst —; its spring, its
    // fly-by's eye set again at the first frame)
    this.offset = this.flyAt = this.lastV = null;
    this.about = "self";
    // (the velocities from the last places begun again: a cut may come with a jump — the craft placed elsewhere, its final)
    this.poses.clear();
    const want = "about" in s && s.about ? s.about : "self";
    if (want !== "self") {
      const r = await this.page.js<{ id: string } | null>(`__bh.film.subject(${JSON.stringify(want)})`).catch(() => null);
      if (r) this.about = r.id;
      else this.say(`🎬 ⚠ ${s.label}: no ${want} now — about the pilot's craft instead`);
    }
    // (the HUD kept in the frame only from the cockpit — its symbology, the sight —, the rest of the interface hidden: film-clean)
    const hud = s.kind === "look" || s.kind === "cockpit" || (s.kind === "own" && s.mount === "cockpit");
    // (the F-35's alone: an airliner's instruments are its panel's own, drawn in the scene — its seat showed the fighter's
    // runway box and azimuth bar over the A320's windscreen, 1 Dec 2026)
    const frame = `document.body.classList.toggle("film-cockpit", ${hud} && __bh.fleet.active === "f35");`;
    // (an animated zoom: the lens set at once to its wide field, then eased in 0.35 s on — the controller's spring, camera/lens.ts; the
    // second half on the director's clock — a promo film's own)
    const zoom = (from: number | undefined, to: number, who: string) =>
      from === undefined ? `${who}.setFov(${to});` : `${who}.s.fov = ${from}; ${who}.setFov(${from});`;
    const zoomIn = (from: number | undefined, to: number, view: boolean) =>
      from === undefined
        ? Promise.resolve(true)
        : this.later(0.35, `${view ? "__bh.camera.viewController()" : "__bh.camera"}.setFov(${to});`);
    // (the pilot's own craft: « self » — its id in the fleet)
    const ids = (t: string[]) => `${JSON.stringify(t)}.map((x) => (x === "self" ? __bh.fleet.active : x))`;
    if (s.kind === "look") {
      await this.page.js(`(() => { ${frame}
        if (__bh.camera.spectating) __bh.spectate(false);
        const vc = __bh.camera.viewController();
        window.__filmLook ??= { fov: __bh.settings.fov, target: vc.s.target };
        __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset();
        __bh.settings.target = vc.s.target = ${JSON.stringify(s.target)}; vc.setLookAt(true); ${zoom(s.from, s.fov, "__bh.camera")}
        return true; })()`);
      return zoomIn(s.from, s.fov, false);
    }
    if (s.kind === "cockpit") {
      await this.page.js(`(() => { ${UNLOOK} ${frame}
        if (__bh.camera.spectating) __bh.spectate(false);
        window.__filmLook ??= { fov: __bh.settings.fov, target: __bh.camera.viewController().s.target };
        __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset();
        __bh.camera.setLook(${at(s.yaw, 0)}, ${at(s.pitch, 0)}); __bh.camera.setFov(${at(s.fov, 0)});
        return true; })()`);
      // (again once a craft just taken has its seat: the switch of craft resets the look after this — 1 Dec 2026, the A320's
      // first shot looked up into its windscreen's pillar)
      return this.later(
        0.9,
        `if (__bh.settings.shipMount === "cockpit" && !__bh.camera.spectating) __bh.camera.setLook(${at(s.yaw, 0)}, ${at(s.pitch, 0)});`,
      );
    }
    if (s.kind === "chase" || s.kind === "flyby" || s.kind === "track") {
      // (computed about their subject — PV4 —, as an orbit: the main camera aboard the pilot's craft, the film's eye placed each frame)
      await this.page.js(`(() => { ${UNLOOK} ${frame}
        if (__bh.camera.spectating) __bh.spectate(false);
        __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset(); return true; })()`);
      await this.animate();
      return true;
    }
    if (s.kind === "group") {
      await this.page.js(`(() => { ${UNLOOK} ${frame}
        const ids = ${ids(s.targets)};
        __bh.spectate(true); const vc = __bh.camera.viewController();
        window.__filmLook ??= { fov: __bh.settings.fov, target: vc.s.target };
        __bh.settings.target = vc.s.target = ids[0]; __bh.settings.subjectView = vc.s.subjectView = "group";
        __bh.camera.setSpectatorFollow?.(false);
        vc.subject.group = ids; vc.subject.yaw = ${at(s.yaw, 0)}; vc.subject.pitch = ${at(s.pitch, 0)}; vc.subject.zoom = ${at(s.zoom, 0) ?? 1}; vc.subject.gX = null;
        ${zoom(Array.isArray(s.fov) ? undefined : s.from, at(s.fov, 0)!, "vc")}
        return true; })()`);
      return Array.isArray(s.fov) ? true : zoomIn(s.from, at(s.fov, 0)!, true);
    }
    if (s.kind === "free") {
      // (the free camera kept as the game has it — a path shot's eye left where it was —, the interface's clean frame; its `js` begun)
      await this.page.js(`(() => { ${UNLOOK} ${frame} ${s.js ?? ""}; return true; })()`);
      return true;
    }
    if (s.kind === "orbit" || s.kind === "path") {
      // (the main camera aboard — the pilot's seat —: netOwn's place, the orbit's centre, is that camera's, a few metres from the
      // jet's middle; left on the director's chase it was 24 m behind and above it, and the orbit turned about that point, the jet
      // drifting out of the frame — Sam saw it vanish, 2 Dec 2026)
      await this.page.js(`(() => { ${UNLOOK} ${frame}
        if (__bh.camera.spectating) __bh.spectate(false);
        __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset(); return true; })()`);
      await this.animate();
      return true;
    }
    if (s.kind === "poi") {
      // (the place fixed to the Earth: its height over the sea and the geoid's N there — WGS84's — once for the shot; the main camera
      // aboard, as for an orbit: netOwn's place the craft's)
      if (typeof s.at === "string") this.poiAt = null;
      else {
        const N = await this.page.js<number>(`__bh.sys.geoid(${s.at.lat}, ${s.at.lon})`).catch(() => 0);
        this.poiAt = geodeticToCart(WGS84_A, WGS84_F, (s.at.lat * Math.PI) / 180, (s.at.lon * Math.PI) / 180, s.at.h + N) as V3;
      }
      await this.page.js(`(() => { ${UNLOOK} ${frame}
        if (__bh.camera.spectating) __bh.spectate(false);
        __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset(); return true; })()`);
      await this.animate();
      return true;
    }
    if (s.kind === "tripod" && s.with) {
      // (the place framed with the craft, fixed to the Earth as a « poi »'s; the main camera aboard: netOwn's place the craft's)
      const N = await this.page.js<number>(`__bh.sys.geoid(${s.with.lat}, ${s.with.lon})`).catch(() => 0);
      this.poiAt = geodeticToCart(WGS84_A, WGS84_F, (s.with.lat * Math.PI) / 180, (s.with.lon * Math.PI) / 180, s.with.h + N) as V3;
      await this.page.js(`(() => { ${UNLOOK} ${frame}
        if (__bh.camera.spectating) __bh.spectate(false);
        __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset(); return true; })()`);
      await this.animate();
      return true;
    }
    if (s.kind === "tripod") {
      await this.page.js(`(() => { ${UNLOOK} ${frame}
        __bh.spectate(true); const vc = __bh.camera.viewController();
        const target = ${JSON.stringify(s.target ?? "self")} === "self" ? __bh.fleet.active : ${JSON.stringify(s.target ?? "self")};
        __bh.settings.target = vc.s.target = target; __bh.settings.subjectView = vc.s.subjectView = "tower";
        __bh.camera.setSpectatorFollow?.(false);
        __bh.film.tripod(${s.lat}, ${s.lon}, ${s.h ?? 1.7});
        return true; })()`);
      return true;
    }
    // (« around » is the rig's orbit from where the camera already is — a subject 38 km off orbited 38 km off, nothing seen (W7's convoys):
    // the chase first, which takes the camera to it, then the orbit from there, 1.5 s later)
    if (s.kind === "subject") {
      await this.page.js(`(() => { ${UNLOOK} ${frame}
        __bh.spectate(true); const vc = __bh.camera.viewController();
        const view = ${JSON.stringify(s.view)}, target = ${JSON.stringify(s.target)};
        __bh.settings.target = vc.s.target = target; __bh.settings.subjectView = vc.s.subjectView = view === "around" ? "chase" : view;
        __bh.camera.setSpectatorFollow?.(false);
        vc.subject.yaw = ${at(s.yaw, 0) ?? 0}; vc.subject.pitch = ${at(s.pitch, 0) ?? 0}; vc.subject.zoom = ${at(s.zoom, 0) ?? 1};
        return true; })()`);
      return s.view === "around"
        ? this.later(
            1.5,
            `const vc = __bh.camera.viewController(); if (vc.s.target === ${JSON.stringify(s.target)} && vc.s.subjectView === "chase") __bh.settings.subjectView = vc.s.subjectView = "around";`,
          )
        : true;
    }
    const extra =
      s.mount === "director"
        ? `__bh.settings.cineShot = ${JSON.stringify(s.cine)};`
        : s.mount === "around"
          ? `Object.assign(__bh.camera.outside, { yaw: ${at(s.yaw, 0)}, pitch: ${at(s.pitch, 0)}, dist: ${at(s.dist, 0)} });`
          : "";
    // (the mount set as the game sets it, its look reset; the outside view's angles after the reset)
    return this.page.js(`(() => { ${UNLOOK} ${frame}
      if (__bh.camera.spectating) __bh.spectate(false);
      __bh.settings.shipMount = ${JSON.stringify(s.mount)}; __bh.refresh(); __bh.camera.viewReset();
      ${extra} return true; })()`);
  }

  /** The film started: each frame the page draws, as DevTools gives it (JPEG), kept with its time. */
  async record() {
    const dir = this.o.filmDir;
    const cdp = this.page.cdp;
    if (!dir || !cdp || this.film) return;
    rmSync(join(dir, "frames"), { recursive: true, force: true });
    mkdirSync(join(dir, "frames"), { recursive: true });
    const frames: { file: string; t: number }[] = [];
    const off = cdp.on("Page.screencastFrame", (p) => {
      const n = String(frames.length).padStart(5, "0");
      const file = join(dir, "frames", `${n}.jpg`);
      writeFileSync(file, Buffer.from(String(p.data), "base64"));
      frames.push({ file, t: Number((p.metadata as { timestamp?: number } | undefined)?.timestamp ?? now()) });
      void cdp.send("Page.screencastFrameAck", { sessionId: p.sessionId }).catch(() => {});
    });
    this.film = { dir, frames, off };
    // (the real-time raster image: the setting asked, the page running — not frozen —, what it draws said; a film's screen: the
    // interface hidden — the game's own H, body.hide-ui —, the views cut, not blended over 1.2 s — camBlend, as a director cuts)
    await this.page.js(`(() => { __bh.settings.earthPipeline = "raster"; window.__filmBlend = [__bh.settings.camBlend, __bh.settings.camBlendTime];
      __bh.settings.camBlend = "cut"; __bh.settings.camBlendTime = 0.05; document.body.classList.add("hide-ui");
      // (a film's frame: the image alone — the render and its lights' overlay —; the toasts, the status pill, the minimap, the test's banner
      // hidden while it rolls (the game's H leaves them: the first films showed them, 1 Dec 2026))
      ${FILM_CLEAN_JS}
      document.body.classList.add("film-clean");
      __bh.freeze(false); __bh.refresh(); return true; })()`);
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 82, everyNthFrame: 1 });
    this.say(`🎬 recording → ${dir} (the page's live frames; pipeline ${await this.pipeline()})`);
  }

  /**
   * The promo film started (PV0): the page at the frame's size, pixel ratio 1; the raster at its full scale, every pixel shaded, no dynamic
   * resolution; the interface hidden; the views cut; the flight frozen and stepped by the film (`__bh.film`), the frames captured one by
   * one. Its settings kept to be given back by `stop()`.
   */
  async recordPromo(o: PromoOptions = {}) {
    const dir = this.o.filmDir;
    const cdp = this.page.cdp;
    if (!dir || !cdp || this.film) return;
    const asked = o.fps ?? 24;
    const P: PromoSet = {
      fps: asked === "game" ? 24 : asked,
      hdr: o.hdr ?? false,
      pixelRatio: o.pixelRatio ?? 1,
      subsampling: o.subsampling ?? "auto",
      shading: o.shading ?? "every",
      flare: o.flare ?? 0,
      width: o.width ?? 1920,
      height: o.height ?? 1080,
      // (Sam: « avec toutes les données chargées » — a frame waits a minute for a tile still on its way, a shot's first two: the 20 s first
      // given let 9 tiles miss a frame of an orbit opening onto a wider valley, 2 Dec 2026)
      dataS: o.dataS ?? (PROMO_WAITS ? 60 : 0),
      shotDataS: o.shotDataS ?? (PROMO_WAITS ? 120 : 0),
      // (90°, not the cinema's 180°: Sam, 3 Dec 2026, « certaines images sont un peu floues, je pense qu'il y a du flou de la caméra »)
      shutter: PROMO_SHUTTER ?? o.shutter ?? 0.25,
      crf: o.crf ?? 14,
      prerollS: o.prerollS ?? 0.5,
      scale: o.scale ?? 1,
      audio: o.audio ?? true,
      spp: o.spp ?? 0,
      ui: o.ui ?? false,
      gaveUpS: o.gaveUpS ?? GAVE_UP_S,
      fastPng: o.fastPng ?? false,
      profile: o.profile ?? false,
    };
    // (RM12: the profiles are measured on SDR — the colour measures on the mini's screen —; HDR's own is Q15, Sam's)
    if (P.profile && P.hdr) throw new Error("PROMO_PROFILE=1 with PROMO_HDR=1: the machines' profiles are SDR's (Q15, not decided)");
    rmSync(join(dir, "frames"), { recursive: true, force: true });
    mkdirSync(join(dir, "frames"), { recursive: true });
    // (the frame's size exactly, at one device pixel a CSS pixel — the canvas its own size, the image not scaled)
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: P.width, height: P.height, deviceScaleFactor: 1, mobile: false });
    // (PV6: the render settings asked — tests/e2e/lib/promo-settings.ts —, the page's own kept to be given back by stop())
    const want = promoSettings(P);
    await this.page.js(`(() => {
      const s = __bh.settings, want = ${JSON.stringify(want)};
      const keep = { showFps: s.showFps, motionBlur: s.motionBlur, camBlend: s.camBlend, camBlendTime: s.camBlendTime };
      for (const k of Object.keys(want)) keep[k] = s[k];
      window.__filmPromo = keep;
      Object.assign(s, want, { showFps: false, motionBlur: ${P.shutter}, camBlend: "cut", camBlendTime: 0.05 });
      __bh.forceScale?.(${P.profile ? "null" : P.scale});
      ${PROMO_TREE_MOTION_OFF ? "if (__bh.renderer.sceneryRaster) __bh.renderer.sceneryRaster.motionOn = false;" : ""}
      if (!${P.ui}) document.body.classList.add("hide-ui");
      ${FILM_CLEAN_JS}
      if (!${P.ui}) document.body.classList.add("film-clean");
      // (an interface kept: its capture alone for the HDR10 frames — the image and the 2D canvases hidden, the page transparent)
      if (!document.getElementById("film-ui-only")) { const st = document.createElement("style"); st.id = "film-ui-only";
        st.textContent = "body.film-ui-only :is(#view, #overlay, canvas.fl-hud) { visibility: hidden !important; }"
          + " html:has(body.film-ui-only), body.film-ui-only { background: transparent !important; }"; document.head.append(st); }
      // (the pointer's pick label let go — « F-35B · click: target » over the jet in the runway's film, 2 Dec 2026: the page's last
      // pointer move, at a click before the film, left it drawn on the overlay)
      __bh.camera.setHover?.(null);
      __bh.refresh(); __bh.film.start({ fps: ${P.fps}, shutter: ${P.shutter}, audio: ${P.audio} }); return true; })()`);
    this.promo = {
      o: P,
      asked,
      measured: null,
      seen: [],
      drift: [],
      t: 0,
      stepT: 0,
      rates: [],
      hdr: null,
      frames: 0,
      base: now(),
      stillMs: [],
      dataWaits: [],
      compileWaits: [],
      gaveUp: null,
      renderMs: [],
      newShot: true,
      cam: undefined,
      blackRetries: [],
      craftFirst: [],
    };
    this.film = { dir, frames: [], off: () => {} };
    // (PV6 — PROMO_FPS=game: measured at the first roll, the first shot set — roll(), measureGame —; HDR10's encoder started then too:
    // its rate the film's)
    if (P.hdr && asked !== "game") await this.startHdr(P);
    this.say(
      P.profile
        ? `🎬 promo film → ${dir}: ${P.width}×${P.height} SDR at the machine's real profile (the game's automatic mode, its environment classified as it plays) at ${asked === "game" ? "the game's rate measured at each shot" : `${P.fps} i/s`}, lens flare ${P.flare}, shutter ${P.shutter * 360}°`
        : `🎬 promo film → ${dir}: ${P.width}×${P.height} ${P.hdr ? "HDR10" : "SDR"} at ${asked === "game" ? "the game's rate (measured at the first shot)" : `${P.fps} i/s`}, pixel ratio ${P.pixelRatio}, raster ×${P.scale}, shading ${P.shading}, subsampling ${P.subsampling}, lens flare ${P.flare}, shutter ${P.shutter * 360}°${P.spp > 0 ? `, each frame converged to ${P.spp} samples a pixel` : ""}`,
    );
    await this.checkRender();
  }

  /**
   * PV6 — PROMO_FPS=game: the game's own rate at these settings, over the film's first shot — its cut made, its data waited for when
   * the film waits —: frames drawn back to back over the scene as it stands, as the game's loop draws them (rAF: the display's rate at
   * most), timed over 2 s after a few to settle; then the film at it (each frame one 1/fps s step, played at that rate). Said, kept in
   * cuts.json (`render.measured`). Measured at the film's start first, its tiles still coming: 8 i/s on kerr-mini, 3 Dec 2026.
   */
  private async measureGame() {
    const P = this.promo!;
    // (RM12 — at the real profile: measured at each shot, its cut made — `roll` calls it then —, the film not started again)
    const perShot = P.o.profile;
    if (!perShot) await this.tick();
    await this.animate(false);
    if (P.o.shotDataS > 0) await this.waitData(P.o.shotDataS);
    // (RM12: the game's environment settled first — its classifier holds a new one 1.5 s before taking it, then the profile's targets are
    // made again —: frames drawn over the scene until the environment and its profile stay the same 2 s, 15 s at most, said)
    let env: string | null = null;
    if (perShot) {
      const t0 = now();
      let key = "";
      let since = now();
      while (now() - t0 < 15) {
        const k = await this.page.js<string>(`(() => { __bh.film.converge(4); const e = __bh.env(), m = __bh.machine();
          return JSON.stringify([e.id, m.class?.id ?? null, m.profile?.settings ?? null]); })()`);
        if (k !== key) {
          key = k;
          since = now();
        } else if (now() - since >= 2) break;
        await sleep(100);
      }
      env = (JSON.parse(key || "[null]") as (string | null)[])[0] ?? null;
      if (now() - since < 2) this.say(`🎬 ⚠ the environment not settled in 15 s (${key}) — measured as it stands`);
    }
    let s: number;
    let k: number;
    if (perShot) {
      // (RM12: the game's rate in motion, as the player's — over a still view the game refines, a heavier kernel: 21 i/s measured over
      // the frozen orbit on kerr-mini where the game played 58.5, 16 Dec 2026 —: steps of 1/60 s played unseen in the page, one each
      // time the loop has drawn the last — the GPU's back-pressure pacing them as it paces the game —, the shot's own motion (a free
      // camera's `every`) with them; 0.5 s to settle, then the frames completed over 2 s. A jump of 2.5 s of flight at the cut, as a
      // pre-roll's.)
      const every = this.current?.kind === "free" ? (this.current.every ?? "") : "";
      const m = await this.page.js<{ frames: number; s: number; steps: number }>(`(async () => {
        const f = __bh.film, r = __bh.renderer, raf = () => new Promise((q) => requestAnimationFrame(q)), dt = 1 / 60;
        let steps = 0;
        // (the free camera's view put back after: the shot opens on its own pose, not 2.5 s of its motion on)
        const s0 = __bh.settings, v0 = ${every ? 'Object.fromEntries(["yaw", "pitch", "fov"].filter((k) => k in s0).map((k) => [k, s0[k]]))' : "null"};
        const go = async (ms) => { const c0 = r.completedFrames, t0 = performance.now();
          while (performance.now() - t0 < ms) {
            if ((f.state()?.held ?? 0) <= 0) { const u = 0; ${every}; f.frame({ take: false, dt }); steps++; }
            await raf();
          }
          return { frames: r.completedFrames - c0, s: (performance.now() - t0) / 1000 }; };
        await go(500);
        const o = await go(2000);
        if (v0) { Object.assign(s0, v0); __bh.touch?.(); }
        return { ...o, steps }; })()`);
      P.stepT += m.steps / 60;
      s = m.s;
      k = m.frames;
    } else {
      const c0 = await this.page.js<number>(`__bh.film.converge(6)`);
      let t1 = now();
      while ((await this.page.js<number>(`__bh.renderer.completedFrames`)) < c0 + 6 && now() - t1 < 30) await sleep(10);
      const n = 48;
      const c1 = await this.page.js<number>(`__bh.film.converge(${n})`);
      t1 = now();
      let done = c1;
      while (done < c1 + n && now() - t1 < 2) {
        await sleep(10);
        done = await this.page.js<number>(`__bh.renderer.completedFrames`);
      }
      s = now() - t1;
      k = done - c1;
    }
    if (!(k >= 3)) throw new Error(`PROMO_FPS=game: ${k} frames drawn in ${s?.toFixed?.(1)} s — the game's rate not measured`);
    P.o.fps = Math.min(60, Math.max(5, Math.round(k / s)));
    P.measured ??= { frames: k, s: Math.round(s * 1000) / 1000, fps: P.o.fps };
    if (perShot) {
      P.rates.push({
        t: Math.round(P.t * 1000) / 1000,
        label: this.current?.label ?? "—",
        fps: P.o.fps,
        measured: { frames: k, s: Math.round(s * 1000) / 1000, env },
      });
      this.say(`🎬 the game's rate at this shot (${env ?? "?"}): ${k} frames in ${s.toFixed(2)} s → ${P.o.fps} i/s`);
      return;
    }
    await this.page.js(`__bh.film.start({ fps: ${P.o.fps}, shutter: ${P.o.shutter}, audio: ${P.o.audio} })`);
    this.say(`🎬 the game's rate at these settings: ${k} frames in ${s.toFixed(2)} s → the film at ${P.o.fps} i/s`);
    if (P.o.hdr && !P.hdr) await this.startHdr(P.o);
  }

  /** PV6 — HDR10: each frame's extended-range image streamed to ffmpeg (x265 Main 10, PQ, BT.2020), its bound the display's own:
   *  hdrPeak × SDR white. */
  private async startHdr(P: PromoSet) {
    const dir = this.o.filmDir!;
    const ff = ffmpegBin();
    if (!ff) throw new Error("PROMO_HDR=1: no ffmpeg here to encode the HDR10 film");
    const peak = Math.round((await this.page.js<number>(`Math.max(1, __bh.settings.hdrPeak)`)) * SDR_WHITE_NITS);
    const file = join(dir, "film-hdr-video.mp4");
    const proc = Bun.spawn(
      [
        ff,
        "-y",
        "-loglevel",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb48le",
        "-s",
        `${P.width}x${P.height}`,
        "-r",
        String(P.fps),
        "-i",
        "-",
        "-vf",
        "scale=out_color_matrix=bt2020:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p10le",
        "-c:v",
        "libx265",
        "-preset",
        "medium",
        "-crf",
        String(Math.max(P.crf, 12)),
        "-tag:v",
        "hvc1",
        "-x265-params",
        `log-level=error:${x265Hdr10Params(peak)}`,
        "-color_primaries",
        "bt2020",
        "-color_trc",
        "smpte2084",
        "-colorspace",
        "bt2020nc",
        "-color_range",
        "tv",
        "-movflags",
        "+faststart",
        file,
      ],
      { stdin: "pipe", stdout: "ignore", stderr: "pipe" },
    );
    this.promo!.hdr = { file, ff: proc, peak, maxNits: 0, fallNits: 0, frames: 0 };
  }

  /** The promo film's images a second (PV6: `game`'s measured once the film started; 24 before). */
  get fps(): number {
    return this.promo?.o.fps ?? this.lastFps;
  }
  /** the last promo film's rate, kept once it stopped (a test's checks after `stop()`: its frames are `SECONDS * D.fps`) */
  private lastFps = 24;

  /**
   * PV6 — the asked settings checked in the page (Sam: « fiabilisons » — a film said to be at 1080p, every pixel shaded, must be): the
   * settings, the canvas's size (the film's × its pixel ratio, once a frame drew), the render scale; what drifted put back and said,
   * kept in cuts.json (`render.drift`).
   */
  private async checkRender() {
    const P = this.promo;
    if (!P) return;
    const want = promoSettings(P.o);
    const t = Math.round(P.t * 100) / 100;
    const got = await this.page.js<{
      s: Record<string, unknown>;
      canvas: number[];
      scale: number | null;
      hdr: boolean;
      env: string | null;
      machine: string | null;
      profile: Record<string, unknown> | null;
    }>(`(() => {
      const s = __bh.settings, c = document.getElementById("view"), want = ${JSON.stringify(want)}, out = {};
      for (const k of Object.keys(want)) out[k] = s[k];
      const m = __bh.machine();
      return { s: out, canvas: [c.width, c.height], scale: __bh.renderer.live ? Math.round((__bh.renderer.live.width / Math.max(c.width, 1)) * 1000) / 1000 : null,
        hdr: !!__bh.renderer.hdr, env: __bh.env().id ?? null, machine: m.class?.id ?? null, profile: m.profile?.settings ?? null }; })()`);
    P.seen.push(P.o.profile ? { t, ...got } : { t, s: got.s, canvas: got.canvas, scale: got.scale, hdr: got.hdr });
    const bad: string[] = [];
    for (const [k, v] of Object.entries(want)) if (got.s[k] !== v) bad.push(`${k} ${JSON.stringify(got.s[k])} ≠ ${JSON.stringify(v)}`);
    // (RM12 — at the real profile: the canvas, the scale and the shading are the game's choice, read and kept, not checked against the asked)
    if (!P.o.profile) {
      const cw = Math.round(P.o.width * P.o.pixelRatio),
        ch = Math.round(P.o.height * P.o.pixelRatio);
      // (the canvas resized at the next frame drawn: checked once one was)
      if (P.frames > 0 && (got.canvas[0] !== cw || got.canvas[1] !== ch)) bad.push(`canvas ${got.canvas.join("×")} ≠ ${cw}×${ch}`);
      // (the live target at the raster's scale of the canvas — the temporal upsampling's or the display's to the canvas)
      if (P.frames > 0 && got.scale !== null && Math.abs(got.scale - P.o.scale) > 0.01)
        bad.push(`render scale ${got.scale} ≠ ${P.o.scale}`);
    }
    if (P.frames > 0 && got.hdr !== P.o.hdr) bad.push(`HDR output ${got.hdr} ≠ ${P.o.hdr}`);
    if (!bad.length) return;
    for (const what of bad) P.drift.push({ t, what });
    this.say(`🎬 ⚠ ${t} s: the film's settings drifted — ${bad.join("; ")} — put back`);
    await this.page.js(
      `(() => { Object.assign(__bh.settings, ${JSON.stringify(want)}); __bh.forceScale?.(${P.o.profile ? "null" : P.o.scale}); __bh.refresh(); return 1; })()`,
    );
  }

  /**
   * (PV5) The scene changed under a promo film, between two of its frames — a preset applied (`__bh.preset` puts every setting back to
   * its default, then the preset's) —: `js` run, then the film's render settings put back (those asked, its shutter, its cuts), so
   * nothing drifts. Not filmed: the next frame is the new scene's, its kernels compiled first (`compiled`).
   */
  async scene(js: string, capS = COMPILE_CAP_S, o: { shutter?: number; taa?: boolean } = {}) {
    const P = this.promo;
    if (!P) throw new Error("scene(): no promo film started (recordPromo)");
    // (`shutter`: the scene's own — a camera riding a craft low and fast over a world, the world smeared past a sharp hull even at
    // 90°: Sam, 3 Dec 2026, Miller's sea and Mann's ice « très flous, sauf le vaisseau qui est net »); `taa` false: the live frames'
    // history off — each frame its own, none blended with the last —, else on (a preset carries it over from the one before)
    await this.page.js(`(() => { ${js}; Object.assign(__bh.settings, ${JSON.stringify(promoSettings(P.o))},
      { showFps: false, motionBlur: ${o.shutter ?? P.o.shutter}, camBlend: "cut", camBlendTime: 0.05 },
      ${o.taa === false ? `{ temporalBlend: 1, temporalReprojection: false }` : `{ temporalReprojection: true }`});
      __bh.forceScale?.(${P.o.profile ? "null" : P.o.scale}); __bh.refresh(); return 1; })()`);
    await this.compiled(capS);
    await this.exposed();
  }

  /**
   * (PV5) The auto exposure brought to the new scene's meter before its first frame: the film's frames come ~0.5 s apart, the
   * meter's easing (on the page's clock) and its hold of a still view within a stop (renderer.settleExposure) kept the last
   * scene's exposure — Miller's sea burnt white after the dark hot spot (kerr-mini, 3 Dec 2026). Frames drawn, none captured,
   * until it holds within a fiftieth of a stop twice, 8 s at most (said if not).
   */
  /** the exposure locked where each cut finds it, as an operator locks it over passing lights (false: it follows the meter) */
  steady = false;
  async exposed(capS = 8) {
    // (a scene on a fixed exposure — the hole's — has no meter to wait for)
    if (!(await this.page.js<boolean>(`!!__bh.settings.autoExposure`))) return;
    const t0 = now();
    let gap = Number.NaN;
    let calm = 0;
    while (now() - t0 < capS && calm < 2) {
      gap = await this.page.js<number>(EXPOSURE_SETTLE);
      calm = Number.isFinite(gap) && Math.abs(gap) < 0.02 ? calm + 1 : 0;
      await Bun.sleep(60);
    }
    if (calm < 2)
      this.say(`🎬 the exposure not settled in ${capS} s (${Number.isFinite(gap) ? `${gap.toFixed(2)} EV off` : "no reading"})`);
  }

  /**
   * (PV5) The tracer's kernels the scene asks compiled before the next frame (another scene — the hole, the wormhole — or a world
   * neared on a voyage asks its own; while one compiles the image is the waiting sky's): frames drawn over the scene as it stands, none
   * captured, the film's clock held, until none compiles — said every 10 s; past `capS` the film fails, naming what still compiles
   * (Sam's rule: no silent waits of minutes. The cap: the longest measured, a near Jupiter cold at a voyage's arrival, 73.7 s on
   * kerr-mini — GRAPHICS-PIPELINE §compilation, 13 Nov 2026 —, and a margin).
   */
  async compiled(capS = COMPILE_CAP_S) {
    const t0 = now();
    let said = t0;
    let clear = 0;
    let c: string[] = [];
    for (let k = 0; now() - t0 < capS; k++) {
      // (PLAN-RENDU-VIDEO-AAA RV1: every pipeline the device compiles — the scenery's, the craft's, the water's —, not the tracer's alone)
      c = await this.page.js<string[]>(`(() => { __bh.film.converge(1); return __bh.renderer.frameCompleteness().compiling; })()`);
      clear = c.length ? 0 : clear + 1;
      if (k >= 2 && clear >= 3) {
        if (now() - t0 > 2) this.say(`🎬 the scene's kernels compiled in ${(now() - t0).toFixed(1)} s`);
        return;
      }
      if (now() - said >= 10) {
        said = now();
        this.say(`🎬 … the scene's kernels: ${(now() - t0).toFixed(0)}/${capS} s — ${c.join(", ") || "settling"}`);
      }
      await Bun.sleep(c.length ? 400 : 50);
    }
    throw new Error(`director: the scene's kernels still compiling after ${capS} s — ${c.join(", ")}`);
  }

  /** What the scene still waits for (`__bh.sys.flightReady`'s reasons), [] when it is all in. */
  private dataMissing() {
    return this.page
      .js<{ ready: boolean; why: string[] }>(
        `(async () => { const r = await __bh.sys.flightReady(); return { ready: !!r.ready, why: r.why ?? [] }; })()`,
      )
      .then((r) => (r.ready ? [] : r.why))
      .catch((e) => [`flightReady failed: ${e}`]);
  }

  /** The scene converged while its data come in: frames drawn over it as it stands (none captured), until all is in or `capS` passed. */
  private async waitData(capS: number) {
    const t0 = now();
    const P = this.promo!;
    // (none waited for — a test's film —: what a shot opens without said, not held for)
    if (capS <= 0) {
      if (!P.newShot) return;
      const why = await this.dataMissing();
      if (why.length) {
        P.dataWaits.push({ frame: P.frames, s: 0, why, gaveUp: false, skipped: true });
        this.say(`🎬 (not waited for) frame ${P.frames}: ${why.join("; ")}`);
      }
      return;
    }
    let why = await this.dataMissing();
    // (the shot gave up on these already: what never came in the full cap is not waited for again at each frame — the voltige's third
    // shot sat 60 s on every frame for 8 tiles that never came, 2 Dec 2026: « très lent, voire bloqué sur une image fixe ») — a few
    // seconds, for what may come yet; the full cap again once something else is missing, or at the next cut)
    // (compared without their numbers — a scene « building (cover, 63.5 s) », « tiles 17 pending » —, each reason alone: with them each
    // frame's reasons were new, the full cap waited again nearly every frame — one frame a minute over New York, PV5, 3 Dec 2026; the
    // full cap again only for a reason of a kind not given up on yet)
    const cap = P.gaveUp !== null && !newWhy(P.gaveUp, why) ? Math.min(capS, P.o.gaveUpS) : capS;
    while (why.length && now() - t0 < cap) {
      await this.page.js(`__bh.film.converge(2)`);
      await sleep(250);
      why = await this.dataMissing();
    }
    const s = now() - t0;
    // (the tiles themselves, said once a give-up — each with what it waits for: its load, its national heights, its publication)
    const fresh = P.gaveUp === null || newWhy(P.gaveUp, why);
    const tiles =
      why.length && fresh ? await this.page.js<string[]>(`__bh.renderer.earthTiles?.pendingWhy?.(12) ?? []`).catch(() => []) : undefined;
    if (why.length || s > 0.5) P.dataWaits.push({ frame: P.frames, s: Math.round(s * 10) / 10, why, gaveUp: !!why.length, tiles });
    if (why.length && fresh)
      this.say(
        `🎬 ⚠ frame ${P.frames}: data still missing after ${cap} s — ${why.join("; ")}${tiles?.length ? ` — ${tiles.join(", ")}` : ""} (the next frames wait ${P.o.gaveUpS} s for it)`,
      );
    // (the kinds given up on kept while something is missing: one gone a frame and back the next is not new)
    P.gaveUp = why.length ? [...new Set([...(fresh ? [] : (P.gaveUp ?? "").split("\n")), ...whyKeys(why)])].join("\n") : null;
  }

  /** `n` steps of the flight played and drawn, none captured (a shot's settling), each waited for on the GPU. */
  private async preroll(n: number) {
    for (let k = 0; k < n; k++) {
      // (the shot's opening pose held through it — an orbit's angles, distance, field: the view entered recomputes its own from where the
      // camera was, at its first step —, and the view's spring set down on it once the new mount is taken, not eased from 300 m away:
      // the first orbits filmed the jet far off, 2 Dec 2026)
      await this.animate();
      // (a cut, not a glide: the mount's easing from the view before — mountAnim, which ignores the film's « cut » — dropped, the view's
      // spring set down on its new pose: the orbits filmed the jet 700 m off, gliding from the director's chase)
      if (k <= 1) await this.page.js(`(() => { __bh.camera.mountAnim = null; __bh.camera.camFollow?.reset?.(); return true; })()`);
      // (played unseen: its sound not taped either — the film's sound and its frames one timeline, PV3)
      const r = await this.page.js<{ before: number }>(`__bh.film.frame({ take: false, dt: ${1 / this.promo!.o.fps} })`);
      this.promo!.stepT += 1 / this.promo!.o.fps;
      const t0 = now();
      while ((await this.page.js<number>(`__bh.renderer.completedFrames`)) <= r.before && now() - t0 < 30) await sleep(15);
    }
  }

  /**
   * One frame of the promo film: the actions due on its clock done, the scene's data waited for (a shot's first frame longer), one step of
   * 1/fps s, the frame that step draws — alone: the loop draws none other — waited for on the GPU, then captured (PNG, lossless).
   */
  async frame() {
    const P = this.promo;
    const cdp = this.page.cdp;
    if (!P || !this.film || !cdp) throw new Error("frame(): no promo film started (recordPromo)");
    for (const a of this.pending.filter((x) => x.at <= this.clock() + 1e-6)) {
      if (a.label) this.say(`🎬 cue at ${(this.clock() - (this.promo?.base ?? 0)).toFixed(2)} s → ${a.label}`);
      await this.page.js(`(() => { ${a.js} ; return true; })()`);
    }
    this.pending = this.pending.filter((x) => x.at > this.clock() + 1e-6);
    // (the eye where the craft is now while frames are drawn over the scene as it stands — the data waited for —, then placed for the
    // step about to be drawn just before it: the frames drawn in between with the eye a step ahead of a craft not yet moved made the
    // captured frame's motion the craft's whole step — its blur smeared it into nothing, then it was back: Sam saw it vanish during the
    // orbit, 2 Dec 2026)
    await this.animate(false);
    await this.waitData(P.newShot ? P.o.shotDataS : P.o.dataS);
    // (the scene's own kernels before each frame — a test's film too —: while one compiles the game draws with the nearest compiled
    // key's, its missing features not drawn (renderer.rasterStandIn: the surface's, the scenery's bits), or the waiting sky; a descent
    // to a world's ground asks new ones on the way down. Only a voyage's end was waited for: Sam, 3 Dec 2026, « pour Mars et la Lune,
    // tu es sûr que les shaders pleine qualité compilent bien ? » — the frames held until none compiles, each hold kept in cuts.json)
    const busy = (await this.page.js<string[] | undefined>(`__bh.renderer.frameCompleteness().compiling`)) ?? [];
    if (Array.isArray(busy) && busy.length) {
      const t0 = now();
      this.say(`🎬 frame ${P.frames}: held for the scene's kernels — ${busy.join(", ")}`);
      await this.compiled();
      P.compileWaits.push({ frame: P.frames, s: Math.round((now() - t0) * 10) / 10, what: busy });
    }
    // (a shot's first frame: half a second of the flight played first, not captured — the view's springs (the chase's, the orbit's) set
    // down behind their craft, the temporal history primed —, so the captured frame blurs only its own step's motion, not the camera's
    // catching up after the cut: the first films' first frames were smeared across the screen, 2 Dec 2026. A cut is a jump in time.)
    const pr = this.current?.preroll ?? P.o.prerollS;
    if (P.newShot && pr > 0) await this.preroll(Math.round(P.o.fps * pr));
    else if (P.newShot && this.current?.preroll === 0) {
      await this.animate(false);
      const c0 = await this.page.js<number>(`__bh.film.converge(2)`);
      const t1 = now();
      while ((await this.page.js<number>(`__bh.renderer.completedFrames`)) < c0 + 2 && now() - t1 < 30) await sleep(15);
    }
    // (the new view's exposure found before its first step: the frame kept is a step's own — one drawn again over a still scene had part of
    // its sky left out, « ATLANTIS », 27 Dec 2026)
    if (P.newShot) await this.exposed();
    P.newShot = false;
    await this.animate(true);
    const t0 = now();
    // (its step the shot's 1/fps — RM12: the game's rate measured at each shot —, the film's time moved by it)
    const step = async (take: boolean) => {
      const r = await this.page.js<{ before: number }>(
        `(() => { ${exposureStep(1 / P.o.fps, this.steady)} return __bh.film.frame({ dt: ${1 / P.o.fps}${take ? "" : ", take: false"} }); })()`,
      );
      P.stepT += 1 / P.o.fps;
      // (its frame done on the GPU — counted by the renderer —, at most 60 s: a frame never drawn said, the film stopped)
      while ((await this.page.js<number>(`__bh.renderer.completedFrames`)) <= r.before) {
        if (now() - t0 > 60) throw new Error(`frame ${P.frames}: not drawn in 60 s`);
        await sleep(15);
      }
    };
    await step(true);
    // (the game's own cameras cut within a shot, known once the step is drawn: its exposure found, then one more step, the frame kept — its
    // sound the first's; at the last view's exposure the launch's beach opened black, its smoke red)
    const cam = await this.page.js<string | null>(`__bh.camera?.cineCam ?? null`);
    if (P.cam !== undefined && cam !== P.cam) {
      await this.exposed();
      await step(false);
    }
    P.cam = cam;
    // (a traced scene's frame rendered to convergence, shown for the capture — `PromoOptions.spp`)
    if (P.o.spp > 0) {
      const st = await this.page.js<{ ms: number; spp: number }>(`__bh.film.still({ spp: ${P.o.spp}, capS: ${STILL_CAP_S} })`);
      P.stillMs.push(st.ms);
      if (st.ms > 10_000) this.say(`🎬 frame ${P.frames + 1}: converged to ${st.spp} samples in ${(st.ms / 1000).toFixed(1)} s`);
    }
    // (PV5, the sky's films — a multiple exposure: the frame laid on the stack, the stack drawn over the view for the capture; its
    // HDR10 frame stacked in the page too)
    if (this.stacking) await this.page.js(`__bh.film.stackFrame()`);
    // (where a frame's time goes, said with each second filmed [ms]: drawn, captured, the interface alone, HDR10, sent)
    let from = t0;
    const lap = (k: string) => {
      const t = now();
      this.laps[k] = (this.laps[k] ?? 0) + (t - from) * 1000;
      from = t;
    };
    lap("drawn");
    let shot = await cdp.send<{ data: string }>("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
      optimizeForSpeed: P.o.fastPng,
    });
    // (a frame come out black — a PNG of a few kilobytes where a frame weighs megabytes: seen once at a tripod's cut, not reproduced,
    // 2 Dec 2026 —: drawn again over the same step, up to three times, said in cuts.json)
    // (black's PNG: some 60 KB — dithered, a pixel in thirty at 1 —, a frame's some 2.6 MB at 1080p: under a sixteenth of the pixels' count)
    const black = (d: string) => d.length < (P.o.width * P.o.height) / 16;
    for (let k = 0; k < 3 && !P.o.fastPng && black(shot.data); k++) {
      this.say(`🎬 ⚠ frame ${P.frames + 1}: black (${Math.round(shot.data.length / 1024)} KiB) — drawn again`);
      P.blackRetries.push(P.frames + 1);
      // (a tripod come out black stands inside something — a building, a canopy: Chamonix's, loaded or not in time — raised 10 m)
      const c = this.current;
      if (c?.kind === "tripod") {
        c.h = (c.h ?? 1.7) + 10;
        this.say(`🎬 ⚠ the tripod raised to ${c.h} m over the ground`);
        if (c.with) await this.animate(false);
        else await this.page.js(`__bh.film.tripod(${c.lat}, ${c.lon}, ${c.h})`);
      }
      const c0 = await this.page.js<number>(`__bh.film.converge(2)`);
      const t1 = now();
      while ((await this.page.js<number>(`__bh.renderer.completedFrames`)) < c0 + 2 && now() - t1 < 30) await sleep(15);
      shot = await cdp.send<{ data: string }>("Page.captureScreenshot", {
        format: "png",
        fromSurface: true,
        optimizeForSpeed: P.o.fastPng,
      });
    }
    lap("captured");
    // (PV6 — HDR10: the same frame's extended-range image, read back, streamed to the encoder)
    if (P.hdr) {
      // (§10 — the interface kept: captured alone, over a transparent page, given to the page for the frame's composite)
      if (P.o.ui) {
        await this.page.js(`(document.body.classList.add("film-ui-only"), 1)`);
        await cdp.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
        const layer = await cdp.send<{ data: string }>("Page.captureScreenshot", {
          format: "png",
          fromSurface: true,
          optimizeForSpeed: true,
        });
        await cdp.send("Emulation.setDefaultBackgroundColorOverride", {});
        await this.page.js(`(document.body.classList.remove("film-ui-only"), 1)`);
        if (P.frames === 0) writeFileSync(join(this.film.dir, "ui-layer-first.png"), Buffer.from(layer.data, "base64"));
        await this.page.js(`__bh.film.uiLayer(${JSON.stringify(layer.data)})`);
      }
      lap("ui");
      const h = await this.page.js<{ bytes: number; maxNits: number; meanNits: number }>(`__bh.film.hdrFrame(${P.o.width}, ${P.o.height})`);
      lap("hdr");
      // (posted whole by the page to the filming's own server: its bytes, not their text)
      this.inbox ??= frameInbox();
      const [buf] = await Promise.all([this.inbox.next(), this.page.js(`__bh.film.hdrPost("http://127.0.0.1:${this.inbox.port}/")`)]);
      lap("sent");
      if (buf.length !== P.o.width * P.o.height * 6)
        throw new Error(`frame ${P.frames + 1}: HDR10 frame of ${buf.length} bytes, not ${P.o.width}×${P.o.height}×6`);
      const sink = P.hdr.ff.stdin as import("bun").FileSink;
      sink.write(buf);
      await sink.flush();
      lap("coded");
      P.hdr.frames++;
      P.hdr.maxNits = Math.max(P.hdr.maxNits, h.maxNits);
      P.hdr.fallNits = Math.max(P.hdr.fallNits, h.meanNits);
    }
    P.frames++;
    P.t += 1 / P.o.fps;
    P.renderMs.push(Math.round((now() - t0) * 1000));
    const file = join(this.film.dir, "frames", `${String(P.frames).padStart(5, "0")}.png`);
    writeFileSync(file, Buffer.from(shot.data, "base64"));
    this.film.frames.push({ file, t: P.t });
  }

  /** (PV5, the sky's films: the analemma, the star trails) The film's multiple exposure (`__bh.film.stack`): "on" each frame from now laid
   *  on the stack — the brightest of each pixel kept — and the stack filmed; "over" only each frame's pixels at `over` of white or above
   *  laid on it (the HDR10 frame's at `overNits` cd/m², 0: at `over` of its peak), the stack laid on each frame filmed; "off" the view itself again (the stack
   *  kept); "reset" emptied. */
  private stacking = false;
  /** the server the HDR10 frames are posted to, once one is filmed */
  private inbox: ReturnType<typeof frameInbox> | null = null;
  /** where the frames' time went since it was last said [ms] */
  private laps: Record<string, number> = {};
  private lapFrames = 0;
  private lapsSaid() {
    const n = (this.promo?.frames ?? 0) - this.lapFrames;
    const said = Object.entries(this.laps).map(([k, ms]) => `${k} ${Math.round(ms / Math.max(n, 1))}`);
    this.laps = {};
    this.lapFrames = this.promo?.frames ?? 0;
    return said.length ? ` — ${said.join(", ")} ms` : "";
  }
  async stack(mode: "on" | "over" | "off" | "reset", over = 0.97, overNits = 0) {
    await this.page.js(`__bh.film.stack(${JSON.stringify(mode)}, ${over}, ${overNits})`);
    if (mode !== "reset") this.stacking = mode !== "off";
  }

  /** `seconds` of the promo film: a frame each 1/fps s of its clock, the shots changed on it (`tick`), progress said each second. */
  async roll(seconds: number, each?: (t: number) => Promise<void> | void) {
    const P = this.promo;
    if (!P) throw new Error("roll(): no promo film started (recordPromo)");
    // (PV6 — PROMO_FPS=game: the rate measured over the first shot, before the first frame; a roll of one frame — the tests' own
    // `roll(1 / D.fps)` loops — still one at least)
    // (RM12 — at the real profile: measured at each shot, below, once its cut is made)
    const perShot = P.asked === "game" && P.o.profile;
    if (P.asked === "game" && !P.measured && !perShot) await this.measureGame();
    // (the frames this roll films: its seconds at the rate — at the real profile, the rate changing at each shot, until its seconds of
    // the film's time are filmed, to half a frame)
    const n = Math.max(P.asked === "game" ? 1 : 0, Math.round(seconds * P.o.fps));
    const end = P.t + seconds;
    const t0 = now();
    let diagOn = "";
    for (let k = 0; perShot ? k === 0 || P.t + 0.5 / P.o.fps < end : k < n; k++) {
      await this.tick();
      if (perShot && P.newShot) await this.measureGame();
      // (PROMO_DIAG: the passes left out over its windows of the film's time — said at each change)
      const t = P.t;
      const want = PROMO_DIAG.filter((d) => t >= d.from && t < d.to).map((d) => d.what);
      const key = want.join("+");
      if (key !== diagOn) {
        diagOn = key;
        await this.page.js(`(() => { const s = __bh.settings, r = __bh.renderer, w = ${JSON.stringify(want)};
          s.motionBlur = w.includes("mb") ? 0 : ${P.o.shutter}; s.temporalReprojection = !w.includes("taa"); r.taauOn = !w.includes("taau");
          return 1; })()`);
        this.say(`🔬 ${t.toFixed(2)} s: ${key || "every pass"}`);
      }
      await each?.(t);
      await this.frame();
      // (PV6: the settings asked checked each second of the film — the film's time crossing a whole second)
      const second = Math.floor(P.t + 1e-6) > Math.floor(P.t - 1 / P.o.fps + 1e-6);
      if (second || P.frames === 1) await this.checkRender();
      if (second)
        this.say(
          `🎬 ${P.t.toFixed(0)} s filmed (${P.frames} frames, ${((now() - t0) / (k + 1)).toFixed(2)} s a frame${this.lapsSaid()}) · ${this.current?.label ?? "—"}`,
        );
    }
  }

  /** The interface shown while the film rolls (`on`) — a panel the test clicks: hidden by the film's clean frame, never clickable (war-fleet-
   *  orders' « fleet-member-5 », 2 Dec 2026) —, or hidden again. */
  async ui(on: boolean) {
    if (!this.film) return;
    await this.page.js(
      on
        ? `(() => { document.body.classList.remove("hide-ui", "film-clean"); return true; })()`
        : `(() => { document.body.classList.add("hide-ui", "film-clean"); return true; })()`,
    );
  }

  /** The film ended: its frames timed as they came (ffmpeg's concat), an .mp4 at 30 images a second; the cuts' list. */
  async stop(): Promise<string | null> {
    if (this.promo) return this.stopPromo();
    const F = this.film;
    this.film = null;
    if (!F) return null;
    await this.page.cdp?.send("Page.stopScreencast").catch(() => {});
    F.off();
    // (the page as it was: its interface, its blends — the test goes on)
    await this.page
      .js(
        `(() => { document.body.classList.remove("hide-ui", "film-clean", "film-cockpit"); const b = window.__filmBlend; if (b) { __bh.settings.camBlend = b[0]; __bh.settings.camBlendTime = b[1]; } return true; })()`,
      )
      .catch(() => {});
    writeFileSync(join(F.dir, "cuts.json"), `${JSON.stringify(this.cuts, null, 1)}\n`);
    if (F.frames.length < 2) return null;
    const lines: string[] = [];
    for (let i = 0; i < F.frames.length; i++) {
      const d = i + 1 < F.frames.length ? Math.min(Math.max(F.frames[i + 1]!.t - F.frames[i]!.t, 0.001), 2) : 0.1;
      // (absolute: ffmpeg's concat reads a list's paths from the list's own folder)
      lines.push(`file '${resolve(F.frames[i]!.file)}'`, `duration ${d.toFixed(4)}`);
    }
    lines.push(`file '${resolve(F.frames.at(-1)!.file)}'`);
    const list = join(F.dir, "frames.txt");
    writeFileSync(list, `${lines.join("\n")}\n`);
    const out = join(F.dir, "film.mp4");
    const ff = Bun.which("ffmpeg") ?? (Bun.file("/opt/homebrew/bin/ffmpeg").size ? "/opt/homebrew/bin/ffmpeg" : null);
    if (!ff) {
      this.say(`🎬 ${F.frames.length} frames kept (no ffmpeg here): ${F.dir}/frames`);
      return null;
    }
    const r = Bun.spawnSync([
      ff,
      "-y",
      "-loglevel",
      "error",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      list,
      "-vf",
      "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "23",
      out,
    ]);
    if (r.exitCode !== 0) {
      this.say(`🎬 ffmpeg failed: ${r.stderr.toString().slice(0, 300)}`);
      return null;
    }
    rmSync(join(F.dir, "frames"), { recursive: true, force: true });
    rmSync(list, { force: true });
    this.say(`🎬 film: ${out} (${F.frames.length} frames, ${this.cuts.length} cuts)`);
    return out;
  }

  /** The promo film ended: the page given back (its settings, its size, its time), the frames made an .mp4 at the film's rate — H.264 High,
   *  CRF 14, 4:2:0 —, the cuts, the data waited for and the frames' render times kept in cuts.json. */
  private async stopPromo(): Promise<string | null> {
    const P = this.promo!;
    const F = this.film;
    this.lastFps = P.o.fps;
    // (RM12 — the game's rate measured at each shot: the frames' own lengths, the film shown as a 60 Hz display shows the game)
    const variable = new Set(P.rates.map((r) => r.fps)).size > 1;
    this.promo = null;
    this.film = null;
    this.pending = [];
    // (the film's sound — PV3 —: its tape played back offline in the page, its WAV read by parts, before the film is stopped)
    let audio: { seconds: number; peakDb: number; rmsDb: number; frames: number; calls: number; renderS: number } | null = null;
    let wav: string | null = null;
    if (F && P.o.audio && P.frames >= 2) {
      const t0 = now();
      const a = await this.page
        .js<{ seconds: number; peakDb: number; rmsDb: number; frames: number; calls: number; bytes: number }>(`__bh.film.audio()`)
        .catch((e) => {
          this.say(`🎬 ⚠ the film's sound not rendered: ${String(e).slice(0, 200)}`);
          return null;
        });
      if (a && typeof a.seconds !== "number") this.say("🎬 ⚠ the film's sound not rendered: no tape (film.start({ audio: false })?)");
      if (a && typeof a.seconds === "number") {
        const parts: Buffer[] = [];
        for (let at = 0; at < a.bytes; at += 4 << 20)
          parts.push(Buffer.from(await this.page.js<string>(`__bh.film.audioPart(${at})`), "base64"));
        wav = join(F.dir, "film.wav");
        writeFileSync(wav, Buffer.concat(parts));
        audio = { seconds: a.seconds, peakDb: a.peakDb, rmsDb: a.rmsDb, frames: a.frames, calls: a.calls, renderS: now() - t0 };
        if (a.frames !== P.frames) this.say(`🎬 ⚠ the sound taped ${a.frames} frames, the film ${P.frames}`);
        // (§10 — the radio's lines taped with their frames: said again, through a radio, mixed in at their time)
        const radio = await this.page
          .js<{ fps: number; lines: RadioLine[] }>(`__bh.film.radio()`)
          .catch(() => ({ fps: P.o.fps, lines: [] as RadioLine[] }));
        const ff = ffmpegBin();
        if (radio.lines.length && ff) {
          // (RM12 — the rate changing at each shot: each line at its frame's start on the film's time, said at 1000 « frames » a second)
          const lines = variable
            ? radio.lines.map((l) => ({ ...l, f: Math.round((l.f > 0 ? (F.frames[l.f - 1]?.t ?? P.t) : 0) * 1000) }))
            : radio.lines;
          const m = await mixRadio(ff, wav, lines, variable ? 1000 : P.o.fps, P.t, F.dir, (s) => this.say(s));
          wav = m.wav;
        }
        // (a silent tape — no engine, no wind: the craft hidden — reads −∞ dB, null through JSON)
        const db = (x: number | null) => (typeof x === "number" && Number.isFinite(x) ? `${x.toFixed(1)} dBFS` : "silent");
        this.say(
          `🎬 sound: ${a.seconds.toFixed(2)} s, peak ${db(a.peakDb)}, RMS ${db(a.rmsDb)}, ${a.calls} calls over ${a.frames} frames (${(now() - t0).toFixed(1)} s)`,
        );
      }
    }
    await this.page
      .js(`(() => { __bh.film.stop(); ${EXPOSURE_BACK} const p = window.__filmPromo; if (p) Object.assign(__bh.settings, p); window.__filmPromo = null;
        __bh.forceScale?.(null); document.body.classList.remove("hide-ui", "film-clean", "film-cockpit"); __bh.refresh(); return true; })()`)
      .catch(() => {});
    await this.page.cdp?.send("Emulation.clearDeviceMetricsOverride").catch(() => {});
    this.inbox?.close();
    this.inbox = null;
    // (PV6 — the HDR10 stream closed, its encoder waited for)
    let hdrOut: string | null = null;
    let hdrErr: string | null = null;
    if (P.hdr) {
      const sink = P.hdr.ff.stdin as import("bun").FileSink;
      await sink.end();
      const code = await P.hdr.ff.exited;
      const err = await new Response(P.hdr.ff.stderr as ReadableStream).text();
      if (code !== 0 || !P.hdr.frames) hdrErr = `ffmpeg ${code}: ${err.slice(0, 300)}`;
      else hdrOut = P.hdr.file;
    }
    if (!F) return null;
    const ms = [...P.renderMs].sort((a, b) => a - b);
    const render = {
      asked: { ...promoSettings(P.o), scale: P.o.scale, fps: P.asked, width: P.o.width, height: P.o.height, shutter: P.o.shutter },
      fps: P.o.fps,
      measured: P.measured,
      // (RM12: at the machine's real profile; each shot's rate, measured at its cut; the film's length on its own time)
      profile: P.o.profile,
      rates: P.rates,
      seconds: Math.round(P.t * 1000) / 1000,
      drift: P.drift,
      seen: P.seen,
      hdr: P.hdr
        ? {
            peakNits: P.hdr.peak,
            maxNits: Math.round(P.hdr.maxNits),
            fallNits: Math.round(P.hdr.fallNits),
            frames: P.hdr.frames,
            error: hdrErr,
          }
        : null,
    };
    // (the game's kernel compiles over the film — each pipeline, its features, how long, whether it compiled —: which kernels drew the
    // worlds, and none failed; with `compileWaits` the frames held for them)
    const compiles = await this.page
      .js<{ count: number; cold: number; pending: number; compiles: { pipeline: string; seconds: number; ok: boolean }[] }>(
        `(() => { const r = __bh.renderer.compileReport(); return { count: r.count, cold: r.cold, pending: r.pending,
          compiles: r.compiles.map((c) => ({ pipeline: c.pipeline, seconds: Math.round(c.seconds * 10) / 10, ok: c.ok })) }; })()`,
      )
      .catch(() => null);
    if (Array.isArray(compiles?.compiles)) {
      const bad = compiles.compiles.filter((c) => !c.ok);
      this.say(
        `🎬 kernels: ${compiles.count} compiled over the film (${compiles.cold} cold), ${compiles.pending} still pending${bad.length ? ` — ⚠ FAILED: ${bad.map((c) => c.pipeline).join(", ")}` : ""}`,
      );
    }
    writeFileSync(
      join(F.dir, "cuts.json"),
      `${JSON.stringify({ fps: P.o.fps, size: [P.o.width, P.o.height], frames: P.frames, render, cuts: this.cuts, dataWaits: P.dataWaits, compileWaits: P.compileWaits, compiles, blackRetries: P.blackRetries, craftFirst: P.craftFirst, audio, renderMs: { median: ms[ms.length >> 1] ?? null, p95: ms[Math.floor(ms.length * 0.95)] ?? null, max: ms.at(-1) ?? null }, still: P.o.spp > 0 ? { spp: P.o.spp, ms: stillStats(P.stillMs) } : null }, null, 1)}\n`,
    );
    if (hdrErr) this.say(`🎬 ⚠ the HDR10 film failed: ${hdrErr}`);
    if (P.frames < 2) return null;
    // (an HDR film: its frames' PNGs are the canvas as the page's capture gives it — clipped at SDR white —: an SDR preview, said so)
    const out = join(F.dir, P.hdr ? "film-sdr-apercu.mp4" : "film.mp4");
    const ff = ffmpegBin();
    if (!ff) {
      this.say(`🎬 ${P.frames} frames kept (no ffmpeg here): ${F.dir}/frames`);
      return null;
    }
    // (RM12: each frame its own length — ffmpeg's concat —, the film then at 60 i/s, a frame held as long as the game held it)
    let list: string | null = null;
    if (variable) {
      const lines: string[] = [];
      for (let i = 0; i < F.frames.length; i++)
        lines.push(`file '${resolve(F.frames[i]!.file)}'`, `duration ${(F.frames[i]!.t - (F.frames[i - 1]?.t ?? 0)).toFixed(6)}`);
      lines.push(`file '${resolve(F.frames.at(-1)!.file)}'`);
      list = join(F.dir, "frames.txt");
      writeFileSync(list, `${lines.join("\n")}\n`);
    }
    const r = Bun.spawnSync([
      ff,
      "-y",
      "-loglevel",
      "error",
      ...(list ? ["-f", "concat", "-safe", "0", "-i", list] : ["-framerate", String(P.o.fps), "-i", join(F.dir, "frames", "%05d.png")]),
      // (the sound: AAC at 256 kb/s, cut to the picture)
      ...(wav ? ["-i", wav, "-map", "0:v", "-map", "1:a", "-c:a", "aac", "-b:a", "256k", "-shortest"] : []),
      "-vf",
      `${list ? "fps=60," : ""}scale=trunc(iw/2)*2:trunc(ih/2)*2`,
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-profile:v",
      "high",
      "-crf",
      String(P.o.crf),
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      out,
    ]);
    if (r.exitCode !== 0) {
      this.say(`🎬 ffmpeg failed: ${r.stderr.toString().slice(0, 300)}`);
      return null;
    }
    if (list) rmSync(list, { force: true });
    this.say(
      `🎬 promo film: ${out} (${P.frames} frames, ${P.t.toFixed(1)} s at ${variable ? `each shot's rate — ${P.rates.map((x) => x.fps).join(", ")} i/s —, shown at 60` : P.o.fps} i/s; a frame ${ms[ms.length >> 1]} ms median)`,
    );
    if (!hdrOut) return P.hdr ? null : out;
    // (the HDR10 film with its sound: the video copied, the WAV in AAC)
    const hdrFilm = join(F.dir, "film-hdr.mp4");
    const m = Bun.spawnSync([
      ff,
      "-y",
      "-loglevel",
      "error",
      "-i",
      hdrOut,
      ...(wav ? ["-i", wav, "-map", "0:v", "-map", "1:a", "-c:a", "aac", "-b:a", "256k", "-shortest"] : []),
      "-c:v",
      "copy",
      "-tag:v",
      "hvc1",
      "-movflags",
      "+faststart",
      hdrFilm,
    ]);
    if (m.exitCode !== 0) {
      this.say(`🎬 ffmpeg (HDR10 + sound) failed: ${m.stderr.toString().slice(0, 300)}`);
      return null;
    }
    rmSync(hdrOut, { force: true });
    this.say(
      `🎬 HDR10 film: ${hdrFilm} (HEVC Main 10, PQ, BT.2020; brightest ${Math.round(P.hdr!.maxNits)} cd/m² of ${P.hdr!.peak}, brightest frame's mean ${Math.round(P.hdr!.fallNits)})`,
    );
    return hdrFilm;
  }
}
