// Who holds the flight (audit 2026-11-10, AR-02 and AR-12 — main() cut by responsibility, wave 4.8's second lot; strategy §19.3):
// the session's states in one place, asked by the loop instead of the same condition copied four times. The flight's own step
// (sim.step, the network's frame, the jitter probe) runs only when nothing holds it:
// - `frozen` — an automation steps the flight itself (__bh.freeze; __bh.step is then the only stepper);
// - `paused` — a menu holds the game (the pause, the title, the missions; in a network room the pause holds nothing);
// - `gpuHeld` — from a GPU device's loss to the new renderer's first image (the flight never runs without an image);
// - `waitHeld` — (PLAN-REGLAGES-MACHINES C5, Sam's D7, 15 Dec 2026) the world cannot be shown: stage 0 stands in for it, or the last
//   image is held — the flight never runs blind; the cockpit, its screens and TARS stay alive. In a room too, as the GPU's: the
//   player waiting is held alone, the room goes on (Q19's proposal, applied as the GPU's hold already did — Sam to confirm);
// - a render — an offline still or a video steps the scene itself;
// - a replay — the tape plays its own frames.
// `moving` (the rain, the camera's motion blur): held by the automation and the menus only.
// (13 Nov 2026: the flight clock and the replay's tape still read their own mixes of these — the clock runs during an offline
// render, the tape records while the GPU is made again: noticed, kept as they were — not reproduced, not changed here)

export type Holder = "frozen" | "paused" | "gpu" | "wait" | "render" | "replay";

export interface SessionDeps {
  /** an offline render or a video running (renderer.offlineActive) */
  rendering(): boolean;
  /** a replay playing (ReplayPlayer.active) */
  replaying(): boolean;
  /** in a network room (netPanel.net?.room): the room's clock is common — no menu holds the flight (V8: the one place that says
   *  it; main.ts repeated `if (room) return` at five holders before, the network graph's NET-2 only checked one was written) */
  inRoom?(): boolean;
}

export class Session {
  /** an automation steps the flight itself (__bh.freeze) */
  frozen = false;
  /** refcounted pause holders (Lot S4: overlapping menus never unpause behind another open menu) */
  private pauseHolders = new Set<string>();
  private legacyPaused = false;
  /** from a GPU device's loss to the new renderer's first image */
  gpuHeld = false;
  /** the world cannot be shown (C5 — load/wait-state.ts: stage 0, or the last image held) */
  waitHeld = false;

  constructor(private d: SessionDeps) {}

  /** a menu holds the game (the pause, the title, the missions) — not in a room: there, its holders wait, held again once out */
  get paused(): boolean {
    if (this.d.inRoom?.()) return false;
    return this.legacyPaused || this.pauseHolders.size > 0;
  }
  set paused(on: boolean) {
    this.legacyPaused = on;
    if (!on) this.pauseHolders.clear();
  }

  /** Named refcounted pause holder (preferred over direct `paused = ...`). */
  holdPause(id: string, on: boolean) {
    if (on) this.pauseHolders.add(id);
    else this.pauseHolders.delete(id);
  }

  /** what holds the flight's step this frame — the first of them —, null when it runs */
  holder(): Holder | null {
    if (this.frozen) return "frozen";
    if (this.paused) return "paused";
    if (this.gpuHeld) return "gpu";
    if (this.waitHeld) return "wait";
    if (this.d.rendering()) return "render";
    if (this.d.replaying()) return "replay";
    return null;
  }

  /** the flight's own step runs this frame */
  get runs(): boolean {
    return this.holder() === null;
  }

  /** the world's motion shown (the rain's clock, the motion blur): held by the automation and the menus */
  get moving(): boolean {
    return !this.frozen && !this.paused;
  }
}
