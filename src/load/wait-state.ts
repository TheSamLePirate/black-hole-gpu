// PLAN-REGLAGES-MACHINES C1 (LOAD-5, Sam's D14) — one wait state: what the player is waiting for now, since when, for how long still,
// and what the world shows meanwhile. Before it, four systems were read apart: the loading stages (loading.ts), the compiles
// (renderer.compilesPending, compilingNow, sceneCompileEta), the tiles (earthTiles.pending), the veil and the GPU's recovery
// (gameEntry.busy, session.gpuHeld) — the compile meter read the renderer, the veil its own, TARS none. Here they are read once a
// frame (main.ts) into one state that the meter, __bh.loads.wait() and TARS read; the next lots (C2–C6: the cockpit, the shutters,
// the wireframe, the frozen simulation) decide from it. Pure: tested under Bun (tests/wait-state.test.ts).

/** what the frame loop reads each frame */
export interface WaitInputs {
  now: number;
  /** the entry's veil (gameEntry.busy) or the GPU's recovery (session.gpuHeld): the inputs held */
  veil: boolean;
  gpuRecovering: boolean;
  /** the loading stages running: id, label, started [ms], their own estimate [s] */
  stages: readonly { id: string; label: string; startedAt: number; eta?: number }[];
  /** the compiles queued or running, the first named, the scene's tracer's time left [s] (null: unknown) */
  compiles: number;
  compilingNow: readonly string[];
  compileEtaS: number | null;
  /** what the world shows: stage 0 drew it, the waiting sky, stand-ins, the last image kept */
  stage0: boolean;
  waitingSky: boolean;
  standIns: number;
  imageHeld: boolean;
  /** tiles pending */
  tiles: number;
}

export type WaitKind = "none" | "gpu" | "veil" | "compile" | "data";
/** what the world shows: all of it, part of it (stand-ins, the waiting sky), stage 0's stand-in, the last image held */
export type WorldShown = "full" | "partial" | "stage0" | "held";

export interface WaitState {
  /** the player waits for something that the image lacks (not a background compile behind a full image) */
  waiting: boolean;
  kind: WaitKind;
  /** the works waited for, most important first */
  what: string[];
  /** since when this wait runs [ms]; null: none */
  since: number | null;
  /** the time announced [s] (null: unknown) */
  etaS: number | null;
  world: WorldShown;
  /** works under way that the image does not wait for (background compiles, tiles behind a full image) */
  background: number;
}

export const NO_WAIT: WaitState = { waiting: false, kind: "none", what: [], since: null, etaS: null, world: "full", background: 0 };

/** the state of this frame, from the inputs and the previous state (its `since` kept while the wait goes on) */
export function waitState(i: WaitInputs, prev: WaitState = NO_WAIT): WaitState {
  const world: WorldShown = i.imageHeld ? "held" : i.stage0 ? "stage0" : i.waitingSky || i.standIns > 0 ? "partial" : "full";
  let kind: WaitKind = "none";
  const what: string[] = [];
  let etaS: number | null = null;
  if (i.gpuRecovering) {
    kind = "gpu";
    what.push("gpu");
  } else if (i.veil) {
    kind = "veil";
    for (const s of i.stages) what.push(s.id);
    if (!what.length) what.push("entry");
  } else if (world !== "full") {
    // (the image lacks its own kernels: the compiles are waited for)
    kind = "compile";
    what.push(...(i.compilingNow.length ? i.compilingNow : i.compiles ? [`${i.compiles} compiles`] : ["kernels"]));
    etaS = i.compileEtaS;
  } else if (i.stages.length) {
    kind = "data";
    for (const s of i.stages) what.push(s.id);
    const left = i.stages.map((s) => (s.eta ?? 0) - (i.now - s.startedAt) / 1000).filter((x) => x > 0);
    etaS = left.length ? Math.ceil(Math.max(...left)) : null;
  }
  const waiting = kind !== "none";
  const background = (waiting ? 0 : i.compiles) + (i.tiles > 0 && world === "full" ? 1 : 0);
  return {
    waiting,
    kind,
    what,
    since: waiting ? (prev.waiting && prev.kind === kind ? prev.since : i.now) : null,
    etaS,
    world,
    background,
  };
}

/** The page's wait state, kept frame to frame (main.ts writes it; the meter, __bh and TARS read it). */
export class WaitTracker {
  state: WaitState = NO_WAIT;
  update(i: WaitInputs): WaitState {
    this.state = waitState(i, this.state);
    return this.state;
  }
}

export const waitTracker = new WaitTracker();
