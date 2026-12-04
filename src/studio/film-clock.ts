// PLAN-RENDU-VIDEO-AAA RV2 — the film's clock: the game held, its loop drawing only the frames a film asks, each one step of 1/fps s
// (its motion, its blur on the film's shutter), the renderer's clock and the real traffic's on the film's, the craft's poses moved by
// the steps only, the game's sound taped frame by frame. Moved from automation.ts's `__bh.film` (PLAN-VIDEOS-PROMO PV0): one owner for
// the player's Studio (studio.ts) and the promo films, which `__bh.film` now reaches through it.

import { sound } from "../audio/engine";
import { FilmTape, type TimedCall, tapeCalls } from "../audio/film-sound";
import { frameNow } from "../frameclock";
import type { Renderer } from "../renderer";

export interface FilmClockDeps {
  renderer: Renderer;
  /** the camera's real traffic clock (CameraController.trafficClock): set on the film's while it runs */
  camera: { trafficClock?: () => number };
  /** main.ts's loop hold: on, a frame drawn only while n > 0; dt the poses' time to move by */
  filmHold: { on: boolean; n: number; dt: number };
  /** the flight's step held (game/session.ts frozen) */
  freeze(on: boolean): void;
  /** one step of the flight's time [s]: the frame clock, the simulation, what it renders (automation's stepBy) */
  step(dt: number): number;
  /** the frame clock alone moved [s] (a recording played: its state set, the simulation not stepped — RV7) */
  advance(dt: number): void;
}

export class FilmClock {
  private run: { fps: number; frames: number; trafficClock: FilmClockDeps["camera"]["trafficClock"] } | null = null;
  constructor(private d: FilmClockDeps) {}

  get on() {
    return !!this.run;
  }
  get fps() {
    return this.run?.fps ?? 0;
  }
  get frames() {
    return this.run?.frames ?? 0;
  }

  /** The film begun: the game held, the loop drawing only the frames asked, the shutter a share of each step's motion (0.5: 180°),
   *  the sound taped unless refused. */
  start(o: { fps?: number; shutter?: number; audio?: boolean } = {}) {
    const fps = o.fps ?? 24;
    sound.tape = o.audio === false ? null : new FilmTape();
    const wall = Date.now() / 1000 - frameNow() / 1000;
    this.run = { fps, frames: 0, trafficClock: this.d.camera.trafficClock };
    this.d.freeze(true);
    this.d.filmHold.on = true;
    this.d.filmHold.n = 0;
    this.d.renderer.film = { shutter: o.shutter ?? 0.5 };
    // (the real traffic on the film's clock: its aircraft move one step a frame, as everything else)
    this.d.camera.trafficClock = () => wall + frameNow() / 1000;
    return { fps };
  }

  /** One step of `dt` s (1/fps by default), then that step's frame alone drawn. `take: false`: a step played but not captured (a
   *  pre-roll — its sound not taped). The renderer's completed frames before it: the frame is done once they pass it. */
  frame(o: { take?: boolean; dt?: number; apply?: () => void } = {}) {
    const r = this.run;
    if (!r) throw new Error("film.frame: no film started");
    // (the last frame's converged image — `still` — let go: the live image again)
    this.d.renderer.cancelOffline();
    const before = this.d.renderer.completedFrames;
    const dt = o.dt ?? 1 / r.fps;
    // (a recording played — RV7 —: the frame clock moved, the recording's state at this frame set; else the flight stepped)
    if (o.apply) {
      this.d.advance(dt);
      o.apply();
    } else this.d.step(dt);
    sound.tape?.stepped(o.take !== false);
    r.frames++;
    // (the craft's poses — its gear, its control surfaces — moved by the step: main.ts's loop gives them this, not its wall time)
    this.d.filmHold.dt += dt;
    this.d.filmHold.n = 1;
    return { before, frame: r.frames, t: r.frames / r.fps };
  }

  /** n more frames drawn over the scene as it stands (no step): its data coming in, its compiles landing, its history refining. */
  converge(n = 1) {
    if (!this.run) return 0;
    this.d.filmHold.n = Math.max(this.d.filmHold.n, n);
    return this.d.renderer.completedFrames;
  }

  /** The sound taped so far, each call at its frame's time in the film (null: none taped — refused at the start). */
  taped(): TimedCall[] | null {
    const r = this.run;
    return r && sound.tape ? tapeCalls(sound.tape, r.fps) : null;
  }

  /** The film ended: the page's own time back. */
  stop() {
    const r = this.run;
    if (!r) return false;
    this.d.renderer.cancelOffline();
    this.d.filmHold.on = false;
    this.d.filmHold.n = 0;
    this.d.renderer.film = null;
    this.d.camera.trafficClock = r.trafficClock;
    this.run = null;
    sound.tape = null;
    this.d.freeze(false);
    return true;
  }
}
