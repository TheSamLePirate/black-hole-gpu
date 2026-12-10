// A drone's flight played in the game (docs/PLAN-DRONE-AAA.md §4, D2, D6): the playback (gis/track-playback.ts) and what it asks of
// the rest of the game — the camera put on the drone and given back, the scene's date while « heure du vol » is on and given back
// after, the playback stopped when the GIS is hidden or the camera leaves the drone, no drone published while the GIS is hidden.
// One owner, made by main.ts with the game's camera and clock behind a small interface; the explorer (tests/verify/
// track-play-explore.test.ts) drives this same code with its own.

import type { DroneShot } from "./track-play";
import { droneSubject, TrackPlayback, type TrackPlaybackDeps } from "./track-playback";

/** the game's camera as the playback moves it (main.ts: the view controller and the settings) */
export interface DroneCamera {
  /** the camera's target now (a body, a craft, `drn:<feature>`) */
  target(): string;
  /** the view about a subject (`aboard`, `around`, `chase`, `tower`…) */
  subjectView(): string;
  setSubjectView(v: string): void;
  /** the view's mode (`orbit`, …) */
  mode(): string;
  setMode(m: string): void;
  /** a craft flown: the camera stays with it (S12) */
  piloting(): boolean;
  /** the camera on a subject (`focus`: framed about it) */
  select(target: string, o: { focus: boolean; frame?: boolean }): void;
  /** a cut: the spectator's follow off, the head's turn and the tower given back */
  cut(): void;
  /** the interface told */
  refresh(): void;
}

export interface DroneSessionDeps extends Omit<TrackPlaybackDeps, "camera" | "sceneDate"> {
  camera: DroneCamera;
  /** the GIS hidden — a craft without « GIS data », no layer, away from the Earth —: nothing played, nothing published */
  hidden(): boolean;
  /** the scene's date [UTC ms], and setting it (« heure du vol ») */
  dateNow(): number;
  setDate(ms: number): void;
}

export class DroneSession {
  readonly playback: TrackPlayback;
  /** what the camera was on before the drone (given back when it stops) */
  private was: { target: string; view: string; mode: string } | null = null;
  /** the camera put on the drone by the playback (not while a craft is flown) */
  private aimed: string | null = null;
  /** the view about a subject the playback set last (given back when it stops, unless the player chose another since) */
  private viewSet: string | null = null;
  /** the scene's date before « heure du vol » moved it (given back when the playback stops) */
  private dateWas: number | null = null;

  constructor(private readonly d: DroneSessionDeps) {
    this.playback = new TrackPlayback({
      ...d,
      camera: (id, view) => this.aim(id, view),
      sceneDate: (ms) => this.sceneDate(ms),
    });
  }

  /** The drone shown now (null: none, or the GIS hidden — SIG fermé = aucun sujet). */
  now() {
    return this.d.hidden() ? null : this.playback.pose();
  }

  /** ⌫, the layer's ⏹: stopped, the camera left where it stands. */
  stop() {
    this.playback.stop();
  }

  /** A frame: stopped when the GIS is hidden or the camera has left the drone, else its clock stepped by the game's `dt`. */
  frame(dt: number) {
    const P = this.playback;
    const id = P.active;
    if (id && this.d.hidden()) P.stop("the GIS hidden");
    else if (id && this.aimed === id && !this.d.camera.piloting() && this.d.camera.target() !== droneSubject(id))
      P.stop(`the camera taken off the drone (on ${this.d.camera.target()})`);
    else P.frame(dt);
  }

  /** the camera put on the drone in a view, or (null) let go: left where it stands, on what it looked at before */
  private aim(featureId: string | null, want: DroneShot) {
    const C = this.d.camera;
    if (featureId === null) {
      if (this.was) {
        // (the view the playback set — the gimbal's « aboard » above all —, still there, given back: the camera put on the Moon
        // while the drone played, then ⌫, stayed « aboard » the Moon — the explorer, 10 Dec 2026)
        const back = this.was.view === "aboard" ? "around" : this.was.view;
        if (C.subjectView() === this.viewSet) C.setSubjectView(back);
        if (C.target().startsWith("drn:")) {
          C.select(this.was.target, { focus: false });
          // (« around » put the view in orbit about the drone: the mode it had before given back — else it orbits the Earth from there)
          if (C.mode() !== this.was.mode) C.setMode(this.was.mode);
        }
      }
      this.was = null;
      this.viewSet = null;
      this.aimed = null;
      if (this.dateWas !== null) {
        this.d.setDate(this.dateWas);
        this.dateWas = null;
      }
      C.refresh();
      return;
    }
    if (C.piloting()) return;
    const id = droneSubject(featureId);
    if (!this.was && C.target() !== id) this.was = { target: C.target(), view: C.subjectView(), mode: C.mode() };
    C.cut();
    this.viewSet = want === "gimbal" ? "aboard" : want;
    C.setSubjectView(this.viewSet);
    if (want === "around" && C.mode() !== "orbit") C.setMode("orbit");
    C.select(id, { focus: want === "around", frame: want === "around" });
    this.aimed = featureId;
    C.refresh();
  }

  /** « heure du vol »: the scene's date the flight's — set again only when a second or more off (the scene's own clock runs
   *  between) —, the date before kept to be given back */
  private sceneDate(ms: number) {
    const now = this.d.dateNow();
    if (this.dateWas === null) this.dateWas = now;
    if (Math.abs(now - ms) >= 1000) this.d.setDate(ms);
  }
}
