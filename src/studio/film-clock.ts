// PLAN-RENDU-VIDEO-AAA RV2 — the film's clock: the game held, its loop drawing only the frames a film asks, each one step of 1/fps s
// (its motion, its blur on the film's shutter), the renderer's clock and the real traffic's on the film's, the craft's poses moved by
// the steps only, the game's sound taped frame by frame. Moved from automation.ts's `__bh.film` (PLAN-VIDEOS-PROMO PV0): one owner for
// the player's Studio (studio.ts) and the promo films, which `__bh.film` now reaches through it.

import { sound } from "../audio/engine";
import { FilmTape, type TimedCall, tapeCalls } from "../audio/film-sound";
import { frameNow } from "../frameclock";
import type { OfflineOptions, Renderer } from "../renderer";
import type { Settings } from "../settings";

/** a converged frame's offline render (RV3, PV5): 16 samples a pixel at the quality kernel's tolerance, its noise threshold 1 % */
export const STILL_DEFAULTS: Omit<OfflineOptions, "width" | "height"> = {
  spp: 16,
  tolerance: 1e-5,
  eps: 0.03,
  maxSteps: 6000,
  noiseThreshold: 0.01,
  minSpp: 8,
  shutter: 0,
  budgetMs: 250,
};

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
  /** `sub` (RV6): a later sub-image's step of the frame under way — its frame not counted again, its sound taped into that frame. */
  frame(o: { take?: boolean; dt?: number; apply?: () => void; sub?: boolean } = {}) {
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
    sound.tape?.stepped(o.take !== false, !!o.sub, dt);
    if (!o.sub) r.frames++;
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

  /**
   * The frame just stepped rendered to convergence (PLAN-RENDU-VIDEO-AAA RV3; PV5's `__bh.film.still`, moved here — one owner for the
   * promo films and the Studio): a traced scene's live frame is one sample a pixel at the live steps, blended with the last; this
   * renders the scene as it stands at the film's time offline — `spp` samples a pixel at the quality kernel's tolerance, the renderer's
   * offline path — at the canvas's size, and leaves it shown for the capture (renderer.exportRGBA reads it); the next `frame` lets it
   * go. Frames drawn meanwhile (the film's clock held) until done, `capS` at most (then thrown). The traced scenes only: the Earth's
   * raster has no offline path.
   */
  async still(settings: Settings, time: number, o: Partial<OfflineOptions> & { capS?: number } = {}, signal?: AbortSignal) {
    if (!this.run) throw new Error("film.still: no film started");
    const r = this.d.renderer;
    const { capS = 120, ...off } = o;
    const cv = document.getElementById("view") as HTMLCanvasElement;
    const opts: OfflineOptions = { ...STILL_DEFAULTS, width: cv.width & ~1, height: cv.height & ~1, ...off };
    const t0 = performance.now();
    r.startOffline(settings, time, opts);
    for (;;) {
      const st = r.offlineState;
      if (st?.error) throw new Error(`film.still: ${st.error}`);
      if (st?.done) break;
      if (signal?.aborted) {
        r.cancelOffline();
        throw new Error("film.still: stopped");
      }
      if (performance.now() - t0 > capS * 1000) {
        const spp = st?.spp ?? 0;
        r.cancelOffline();
        throw new Error(`film.still: not converged in ${capS} s (${spp.toFixed(1)}/${opts.spp} samples)`);
      }
      this.d.filmHold.n = Math.max(this.d.filmHold.n, 1);
      await new Promise((res) => setTimeout(res, 15));
    }
    // (the done image drawn to the canvas: frames let through, four of the page's — an offline frame is not counted in
    // `completedFrames`: waiting on it held each frame the whole cap, 3 Dec 2026)
    this.d.filmHold.n = Math.max(this.d.filmHold.n, 2);
    for (let k = 0; k < 4; k++) await new Promise((res) => requestAnimationFrame(res));
    return { ms: Math.round(performance.now() - t0), spp: r.offlineState?.spp ?? 0, size: [opts.width, opts.height] as [number, number] };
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
