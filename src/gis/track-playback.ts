// The GIS tracks' playbacks (docs/PLAN-DRONE-AAA.md D2): the one authority the layer's ▶, the card, `__bh.gis.track` and TARS call.
// A player per track (gis/track-play.ts TrackPlayer), its settings kept with the project (GisService.trackPlays); one playback
// shown at a time — ▶ on another track stops the first. Each frame the game steps it (main.ts, before the camera is placed: the pose
// published is the one of the instant the frame shows) and reads the drone's pose: the camera's subject `drn:<feature>`, its model.
// The preparation before ▶ (the ground near the track) is the game's (`prepare`): given up after its own bound, what is missing said.

import { enuAxes, type Track, type TrackPose } from "./track";

/** a pose's velocity east and north [m/s] */
const enuHorizontal = (q: TrackPose): [number, number] => {
  const [e, n] = enuAxes(q.lat, q.lon);
  return [e[0] * q.v[0] + e[1] * q.v[1] + e[2] * q.v[2], n[0] * q.v[0] + n[1] * q.v[1] + n[2] * q.v[2]];
};
import {
  type DroneShot,
  directorCut,
  directorShot,
  type TrackPlayKept,
  TrackPlayer,
  type TrackPlayState,
  trackPlayPatch,
} from "./track-play";

/** the camera's subject id of a track's drone */
export const droneSubject = (featureId: string) => `drn:${featureId}`;
/** the feature a drone subject id stands for (null: not a drone's) */
export const droneFeature = (id: string): string | null => (id.startsWith("drn:") ? id.slice(4) : null);

export interface TrackPlaybackDeps {
  /** the track a feature stands for (null: none, or its geoid not loaded yet) */
  trackOf: (featureId: string) => Track | null;
  /** the settings kept with the project, and keeping them */
  kept: (featureId: string) => Partial<TrackPlayKept> | undefined;
  keep: (featureId: string, k: TrackPlayKept) => void;
  /** the scene near the track made ready (its ground, its cells); resolves with what is still missing (null: all ready) */
  prepare: (track: Track) => Promise<string | null>;
  /** the camera put on the drone in a view (▶, a view chosen, the director's cut), or let go (stopped): main.ts */
  camera: (featureId: string | null, view: DroneShot) => void;
  /** the scene's date set (« heure du vol », UTC ms) */
  sceneDate: (ms: number) => void;
  /** the ground's height over the ellipsoid at a place [m] (null: not known) — the drone's height over it, the card's line */
  ground?: (lat: number, lon: number) => number | null;
}

/** a track's playback as `__bh.gis.track.state()` and the card read it */
export interface TrackPlayRow {
  id: string;
  name: string;
  state: TrackPlayState;
  why: string | null;
  t: number;
  duration: number;
  settings: TrackPlayKept;
  /** what the preparation left missing when it gave up waiting (played all the same) */
  missing: string | null;
  /** the view the camera is in now (the director's cut when it directs; null: not shown) */
  shot: DroneShot | null;
  /** the director's cuts so far this playback */
  cuts: number;
  /** the drone's pose now (shown: preparing, playing, paused, ended) */
  pose: {
    lat: number;
    lon: number;
    h: number;
    /** over the ground there [m] (null: its ground not known) */
    agl: number | null;
    /** its speed over the ground [m/s] */
    gs: number;
    yaw: number;
    pitch: number;
    roll: number;
    gap: boolean;
  } | null;
}

export class TrackPlayback {
  private players = new Map<string, TrackPlayer>();
  /** the track shown (its drone published), or null */
  active: string | null = null;
  private missing: string | null = null;
  /** the director (D2c): its shot now, its cuts made, the flight's time of its next cut and of its last */
  private dir: { shot: DroneShot | null; k: number; next: number; at: number } = { shot: null, k: 0, next: 0, at: 0 };
  /** the camera put on the drone: in the view chosen, or the director's shot (a cut now when `cut`) */
  private aim(featureId: string, p: TrackPlayer, cut = false) {
    if (p.set.view !== "director") {
      this.dir.shot = null;
      this.d.camera(featureId, p.set.view);
      return;
    }
    const t = p.set.t;
    if (cut || this.dir.shot === null || t >= this.dir.next || t < this.dir.at) {
      const prev = this.dir.shot;
      this.dir.shot = directorShot(p.track, t, prev, this.dir.k);
      this.dir.next = t + directorCut(this.dir.k);
      this.dir.at = t;
      this.dir.k++;
      this.d.camera(featureId, this.dir.shot);
    }
  }
  /** a preparation under way: its generation (a ▶ again, a stop: the older one's outcome dropped) */
  private gen = 0;
  /** the frames since the time was last kept (kept every 2 s of play, and at each change) */
  private sinceKept = 0;
  private listeners = new Set<() => void>();
  constructor(private readonly d: TrackPlaybackDeps) {}
  /** told when a playback's state or settings change (the panel's row and card) */
  listen(f: () => void): () => void {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }
  private told() {
    for (const f of this.listeners) f();
  }

  /** a feature's player (made at its first asking); null: not a track */
  player(featureId: string): TrackPlayer | null {
    const T = this.d.trackOf(featureId);
    if (!T) return null;
    let p = this.players.get(featureId);
    if (!p || p.track !== T) {
      p = new TrackPlayer(T, this.d.kept(featureId) ?? {});
      this.players.set(featureId, p);
    }
    return p;
  }
  private keep(featureId: string, p: TrackPlayer) {
    this.sinceKept = 0;
    this.d.keep(featureId, { ...p.set });
  }

  /** ▶ on a track: its preparation, then its playback; the camera on its drone. A string: refused (why). */
  play(featureId: string): TrackPlayRow | string {
    const p = this.player(featureId);
    if (!p) return "not a timed track shown (hidden by its switch, or the geoid not loaded yet)";
    if (this.active && this.active !== featureId) this.stop();
    p.play();
    this.active = featureId;
    // (prepared only when it starts again — idle, ended, refused —: ▶ on one playing re-prepared it while it played, and that
    // preparation's failure let it go still « playing » — the explorer, 10 Dec 2026; paused or playing, ▶ puts the camera back on
    // the drone, else a ▶ after the camera was taken elsewhere was stopped at the next frame)
    if (p.state !== "preparing") {
      if (p.set.view === "director" && this.dir.shot) this.d.camera(featureId, this.dir.shot);
      else this.aim(featureId, p, true);
    } else {
      this.missing = null;
      const g = ++this.gen;
      this.dir = { shot: null, k: 0, next: 0, at: 0 };
      this.aim(featureId, p);
      void this.d
        .prepare(p.track)
        .then((missing) => {
          if (g !== this.gen) return;
          this.missing = missing;
          p.ready();
          this.told();
        })
        .catch((e) => {
          if (g !== this.gen) return;
          p.refuse(String((e as Error)?.message ?? e));
          this.keep(featureId, p);
          this.release();
          this.told();
        });
    }
    this.told();
    return this.row(featureId)!;
  }
  /** ⏸ (the active playback) */
  pause(): TrackPlayRow | null {
    const id = this.active;
    const p = id ? this.players.get(id) : null;
    if (!id || !p) return null;
    p.pause();
    if (p.state === "idle") this.release();
    this.keep(id, p);
    this.told();
    return this.row(id);
  }
  /** Stopped (⌫, the layer removed, the GIS hidden, the camera taken off the drone): the camera left where it is. */
  stop(why: string | null = null): void {
    const id = this.active;
    const p = id ? this.players.get(id) : null;
    this.gen++;
    if (id && p) {
      p.stop();
      // (a stop the player did not ask — the GIS hidden, the camera taken off the drone, its layer removed —: said in its row)
      p.why = why;
      this.keep(id, p);
    }
    this.release();
    this.told();
  }
  private release() {
    if (this.active === null) return;
    this.active = null;
    this.d.camera(null, "gimbal");
  }
  /** The time dragged (the active playback, or a given track's). */
  seek(t: number, featureId = this.active): TrackPlayRow | string {
    const p = featureId ? this.player(featureId) : null;
    if (!featureId || !p) return "no track";
    p.seek(t);
    this.keep(featureId, p);
    this.told();
    return this.row(featureId)!;
  }
  /** Its settings changed (speed, loop, view, « heure du vol », time); checked. */
  set(patch: Record<string, unknown>, featureId = this.active): TrackPlayRow | string {
    const p = featureId ? this.player(featureId) : null;
    if (!featureId || !p) return "no track";
    const v = trackPlayPatch(patch, p.duration);
    if (typeof v === "string") return v;
    // (a view chosen — the same one again too —: the camera put back in it, the head's turn given back — « rendre à la nacelle »)
    const viewChanged = v.view !== undefined;
    Object.assign(p.set, v);
    if (viewChanged && this.active === featureId) this.aim(featureId, p, true);
    // (the time dragged in a directed playback: the director cuts there)
    else if (v.t !== undefined && this.active === featureId && p.set.view === "director") this.aim(featureId, p, true);
    this.keep(featureId, p);
    this.told();
    return this.row(featureId)!;
  }
  /** A frame: the active playback's clock stepped by the game's `dt` [s] (0 while paused), the scene's date following it. */
  frame(dt: number): void {
    const id = this.active;
    const p = id ? this.players.get(id) : null;
    if (!id || !p) return;
    // (its track gone — the layer removed, the track hidden by its own switch —: stopped)
    if (this.d.trackOf(id) !== p.track) {
      this.stop("its track gone or hidden");
      return;
    }
    const was = p.state;
    p.step(dt);
    // (the director's cut when its time comes — the time dragged back before its last: at once)
    if (p.set.view === "director" && p.active && p.state !== "preparing") this.aim(id, p);
    if (p.set.flightTime && p.active) this.d.sceneDate(p.date);
    if (p.state !== was || ++this.sinceKept > 120) this.keep(id, p);
    if (p.state !== was) this.told();
  }
  /** The drone shown now: its feature, its pose (null: none) */
  /** The drone shown now: its feature, its pose, and how fast its time runs against the game's (its speed playing, else 0 — a
   *  paused drone stands still: its velocity is the track's × this, else the camera about it drifts with a velocity it does not have) */
  pose(): { id: string; pose: TrackPose; track: Track; rate: number } | null {
    const id = this.active;
    const p = id ? this.players.get(id) : null;
    if (!id || !p?.active) return null;
    return { id, pose: p.pose(), track: p.track, rate: p.state === "playing" ? p.set.speed : 0 };
  }
  /** a track's row (its player made if it is one); null: not a track */
  row(featureId: string): TrackPlayRow | null {
    const p = this.player(featureId);
    if (!p) return null;
    const shown = this.active === featureId && p.active;
    const q = shown ? p.pose() : null;
    return {
      id: featureId,
      name: p.track.name,
      state: this.active === featureId ? p.state : p.state === "refused" ? "refused" : "idle",
      why: p.why,
      t: +p.set.t.toFixed(3),
      duration: p.duration,
      settings: { ...p.set },
      missing: this.active === featureId ? this.missing : null,
      shot: shown ? (p.set.view === "director" ? this.dir.shot : p.set.view) : null,
      cuts: this.active === featureId ? this.dir.k : 0,
      pose: q
        ? {
            lat: +q.lat.toFixed(7),
            lon: +q.lon.toFixed(7),
            h: +q.h.toFixed(2),
            agl: ((g) => (g === null ? null : +(q.h - g).toFixed(2)))(this.d.ground?.(q.lat, q.lon) ?? null),
            gs: +Math.hypot(...enuHorizontal(q)).toFixed(2),
            yaw: +q.yaw.toFixed(2),
            pitch: +q.pitch.toFixed(2),
            roll: +q.roll.toFixed(2),
            gap: q.gap,
          }
        : null,
    };
  }
  /** players of tracks no longer there dropped (the layers changed) */
  prune(exists: (featureId: string) => boolean) {
    for (const id of [...this.players.keys()]) if (!exists(id)) this.players.delete(id);
    if (this.active && !exists(this.active)) this.stop("its layer removed");
  }
}
