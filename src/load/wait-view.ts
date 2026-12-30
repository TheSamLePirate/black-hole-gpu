// PLAN-REGLAGES-MACHINES C3 (Sam's D8) — the view while the world cannot be shown. A spacecraft (Ranger, Lander, Endurance): its
// cockpit view taken and its shutters closed over the windows; an aircraft (F-35, A320, the drone): its cockpit view taken, the
// world drawn by stage 0 (the waiting sky, the wireframe ground — B2). Once the world is back the shutters open and the view the
// player had is given back, as it looked (controller/piloting.ts waitMount) — unless the player chose another one meanwhile, or a
// scene or a craft that has its own: their choice wins, and nothing is forced again until
// this wait ends. ⌫ (the automatisms cut) and Escape (the menus) are not this machine's: they act as before.
//
// "The world cannot be shown": the wait state (C1, load/wait-state.ts) says stage 0 stands in for it, or the last image is held.
// A wait shorter than ENTER_MS changes nothing (no view flicking for a hitch); the world back for LEAVE_MS, it ends.
// Pure: tested under Bun (tests/wait-view.test.ts); main.ts applies what it says each frame.

export type CraftClass = "spacecraft" | "aircraft" | "none";

/** the craft flown's class (settings.vessel) */
export function craftClass(vessel: string): CraftClass {
  if (vessel === "ranger" || vessel === "lander" || vessel === "endurance" || vessel === "shuttle") return "spacecraft";
  if (vessel === "f35" || vessel === "a320" || vessel === "h145" || vessel === "ec130" || vessel === "drone") return "aircraft";
  return "none";
}

export interface WaitViewInputs {
  now: number;
  /** the world not shown (wait-state: world "stage0" or "held") */
  worldMissing: boolean;
  /** a craft flown, its camera on it (settings.ship, not spectating) */
  flying: boolean;
  craft: CraftClass;
  /** the camera's mount now (settings.shipMount) */
  mount: string;
  /** what placed the view: another value once a scene, a craft or a view has been chosen since */
  view: string;
}

export type WaitViewPhase = "free" | "forced" | "yielded";

export interface WaitViewState {
  phase: WaitViewPhase;
  /** the mount the player had before it was forced (null: none to give back) */
  before: string | null;
  /** what had placed the view when the cockpit was taken (WaitViewInputs.view) */
  view: string | null;
  /** the shutters wanted: 0 open … 1 shut (the renderer eases towards it) */
  shutters: number;
  /** since when the world has been missing / back [ms]; null: not so */
  missingSince: number | null;
  backSince: number | null;
}

/** what to do this frame: the mount to set (null: none) */
export interface WaitViewStep {
  state: WaitViewState;
  setMount: string | null;
}

export const COCKPIT = "cockpit";
export const ENTER_MS = 400;
export const LEAVE_MS = 300;
export const FREE: WaitViewState = { phase: "free", before: null, view: null, shutters: 0, missingSince: null, backSince: null };

export function waitViewStep(i: WaitViewInputs, s: WaitViewState = FREE): WaitViewStep {
  const missingSince = i.worldMissing ? (s.missingSince ?? i.now) : null;
  const backSince = i.worldMissing ? null : (s.backSince ?? i.now);
  const base = { ...s, missingSince, backSince };
  // (nothing flown, or no craft of a class D8 names: nothing forced; a forced view left as it is)
  if (!i.flying || i.craft === "none") return { state: { ...base, phase: "free", before: null, shutters: 0 }, setMount: null };
  if (s.phase === "free") {
    if (missingSince !== null && i.now - missingSince >= ENTER_MS) {
      const shut = i.craft === "spacecraft" ? 1 : 0;
      if (i.mount === COCKPIT) return { state: { ...base, phase: "forced", before: null, view: i.view, shutters: shut }, setMount: null };
      return { state: { ...base, phase: "forced", before: i.mount, view: i.view, shutters: shut }, setMount: COCKPIT };
    }
    return { state: base, setMount: null };
  }
  const over = backSince !== null && i.now - backSince >= LEAVE_MS;
  if (s.phase === "forced") {
    // (the player chose another view meanwhile: theirs, the shutters open, nothing forced again this wait)
    if (i.mount !== COCKPIT) return { state: { ...base, phase: over ? "free" : "yielded", before: null, shutters: 0 }, setMount: null };
    // (a scene or a craft chosen meanwhile, its view the cockpit: that one stays — the view of the one left is not brought back)
    const before = i.view === s.view ? s.before : null;
    if (over) return { state: { ...base, phase: "free", before: null, shutters: 0 }, setMount: before };
    return { state: { ...base, before, view: i.view }, setMount: null };
  }
  // (yielded: until this wait ends)
  return { state: over ? { ...base, phase: "free", before: null, shutters: 0 } : base, setMount: null };
}

/** The page's machine, kept frame to frame (main.ts) */
export class WaitView {
  state: WaitViewState = FREE;
  step(i: WaitViewInputs): string | null {
    const r = waitViewStep(i, this.state);
    this.state = r.state;
    return r.setMount;
  }
}

export const waitView = new WaitView();
