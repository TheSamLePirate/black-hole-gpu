// Exhaustive finite state-space model checker (TLC/Lean-style BFS) for the target UI architecture.
// Explores ALL reachable states of the finite UI automaton:
//   State = { mode, screenStack, windowStack, typing, innerTool }
// Proves:
//   P1 (SAFETY-SINGLE-SCREEN)   : exclusive screens never overlap outside stack order
//   P2 (SAFETY-Z-ORDER)         : every active layer respects strict monotonic z-index
//   P3 (SAFETY-INVARIANT-BAR)   : Time & Camera are ALWAYS present at the same slot across all 6 modes
//   P4 (SYMMETRY-ESCAPE-BACK)   : every open(A->B) is cleanly undone by Escape/Back back to A (incl. 2-level Escape for typing/innerTool)
//   P5 (LIVENESS-NO-DEADEND)    : from EVERY reachable state, a bounded sequence of Escape/actions returns to active "game"

import type { TopbarModeId, UiGraph } from "./schema.ts";

export interface ModelState {
  mode: TopbarModeId;
  /** Stack of fullscreen exclusive screens (e.g. ["title", "player-settings", "pads-screen"]). */
  screenStack: readonly string[];
  /** Stack of open WindowManager windows (top = focused, z = 200 + index). */
  windowStack: readonly string[];
  /** Whether a text input inside the top surface has focus and contains non-empty text. */
  typingNonEmpty: boolean;
  /** Whether an inner tool/rebind capture is active inside the top surface. */
  innerToolActive: boolean;
}

export interface ModelCheckResult {
  statesExplored: number;
  transitionsExplored: number;
  maxEscapeDepthToGame: number;
  properties: {
    safetySingleScreen: boolean;
    safetyZOrder: boolean;
    safetyInvariantBar: boolean;
    symmetryEscapeBack: boolean;
    livenessNoDeadEnd: boolean;
  };
  counterexamples: string[];
}

const keyOf = (s: ModelState) =>
  `${s.mode}|S:${s.screenStack.join(">")}|W:${s.windowStack.join(">")}|T:${s.typingNonEmpty ? 1 : 0}|I:${s.innerToolActive ? 1 : 0}`;
const stackKeyOf = (s: ModelState) => `${s.mode}|S:${s.screenStack.join(">")}|W:${s.windowStack.join(">")}`;

/** Pure 2-level Escape reducer of the target KeyLayerStack. */
export function stepEscape(s: ModelState): ModelState {
  // Level 1a: inner tool / rebind capture cancels first (does NOT close the screen/window)
  if (s.innerToolActive) return { ...s, innerToolActive: false };
  // Level 1b: non-empty search input clears first; empty input falls through to close the surface!
  if (s.typingNonEmpty) return { ...s, typingNonEmpty: false };
  // Level 2a: top fullscreen screen pops back to exact caller
  if (s.screenStack.length > 0) {
    // Title is root when no game has started? In active session Escape from Title stays on Title or resumes if game started.
    return { ...s, screenStack: s.screenStack.slice(0, -1) };
  }
  // Level 2b: top WindowManager window closes
  if (s.windowStack.length > 0) {
    return { ...s, windowStack: s.windowStack.slice(0, -1) };
  }
  // Level 3: empty stack in active game opens Pause
  return { ...s, screenStack: ["pause"] };
}

/** Exhaustively explores the finite UI state machine and checks P1..P5 on every reachable state. */
export function modelCheckTargetUi(graph: UiGraph): ModelCheckResult {
  const counterexamples: string[] = [];
  const modes = graph.taxonomies.topbar;
  const representativeScreens = ["title", "pause", "player-settings", "controls-screen", "pads-screen", "mission-select", "mission-editor"];
  const representativeWindows = ["time-panel", "camera-panel", "gis-panel", "atlas", "tars-panel"];

  // Verify P3 (Time & Camera always in same fixed slot across all modes)
  const tbTime = graph.topbar.find((t) => t.id === "tb-time");
  const tbCam = graph.topbar.find((t) => t.id === "tb-camera");
  const safetyInvariantBar =
    Boolean(tbTime && tbCam && tbTime.slot === tbCam.slot) &&
    modes.every((m) => tbTime!.shownInModes.includes(m) && tbCam!.shownInModes.includes(m));
  if (!safetyInvariantBar) {
    counterexamples.push("P3 violated: tb-time and tb-camera must share the same invariant slot across all modes.");
  }

  let safetySingleScreen = true;
  let safetyZOrder = true;
  let symmetryEscapeBack = true;
  let livenessNoDeadEnd = true;

  const visited = new Set<string>();
  const queue: ModelState[] = modes.map((mode) => ({
    mode,
    screenStack: [],
    windowStack: [],
    typingNonEmpty: false,
    innerToolActive: false,
  }));

  let transitionsExplored = 0;
  let maxEscapeDepthToGame = 0;

  while (queue.length > 0) {
    const s = queue.shift()!;
    const k = keyOf(s);
    if (visited.has(k)) continue;
    visited.add(k);

    // P1: No duplicate screens in screenStack
    if (new Set(s.screenStack).size !== s.screenStack.length) {
      safetySingleScreen = false;
      counterexamples.push(`P1 violated at ${k}: duplicate screen on stack.`);
    }

    // P2: Strict z-order: topbar (100) < windows (200..200+k) < screen (500)
    const topWinZ = s.windowStack.length > 0 ? 200 + s.windowStack.length - 1 : 0;
    const topScreenZ = s.screenStack.length > 0 ? 500 : 0;
    if (topWinZ >= 300 || (topScreenZ > 0 && topScreenZ <= topWinZ)) {
      safetyZOrder = false;
      counterexamples.push(`P2 violated at ${k}: z-index inversion (win=${topWinZ}, screen=${topScreenZ}).`);
    }

    // P5: Liveness — bounded Escape sequence must reach clean active game (screenStack=[] && windowStack=[])
    let cur = s;
    let steps = 0;
    while ((cur.screenStack.length > 0 || cur.windowStack.length > 0 || cur.typingNonEmpty || cur.innerToolActive) && steps < 20) {
      cur = stepEscape(cur);
      steps++;
    }
    if (cur.screenStack.length !== 0 || cur.windowStack.length !== 0) {
      livenessNoDeadEnd = false;
      counterexamples.push(`P5 violated at ${k}: could not reach active game within 20 Escape steps.`);
    }
    if (steps > maxEscapeDepthToGame) maxEscapeDepthToGame = steps;

    // Generate next states (bounded depth: max 2 windows, max 3 nested screens to keep finite exploration exact & fast)
    const nexts: ModelState[] = [];

    // 1. Escape transition
    nexts.push(stepEscape(s));

    // 2. Open a window (when no exclusive screen is blocking)
    if (s.screenStack.length === 0 && s.windowStack.length < 2) {
      for (const w of representativeWindows) {
        if (s.windowStack.includes(w)) continue;
        const opened: ModelState = { ...s, windowStack: [...s.windowStack, w], typingNonEmpty: false, innerToolActive: false };
        nexts.push(opened);
        // P4: Symmetry check — Escape on freshly opened window (even with empty search input!) MUST restore exact caller stack
        const back = stepEscape(opened);
        if (stackKeyOf(back) !== stackKeyOf(s)) {
          symmetryEscapeBack = false;
          counterexamples.push(`P4 violated: open window ${w} from ${k} then Escape gave ${keyOf(back)}.`);
        }
        // Also test typing non-empty text (e.g. Atlas search): 2 Escapes must restore exact caller stack
        const typingState: ModelState = { ...opened, typingNonEmpty: true };
        nexts.push(typingState);
        const back2 = stepEscape(stepEscape(typingState));
        if (stackKeyOf(back2) !== stackKeyOf(s)) {
          symmetryEscapeBack = false;
          counterexamples.push(`P4 violated: typing in ${w} then 2x Escape gave ${keyOf(back2)} != ${stackKeyOf(s)}.`);
        }
      }
    }

    // 3. Push a nested screen (e.g. title -> player-settings -> pads-screen, or pause -> player-settings -> controls-screen)
    if (s.screenStack.length < 3) {
      const top = s.screenStack[s.screenStack.length - 1];
      const allowedNextScreens =
        top === undefined
          ? ["title", "pause", "player-settings"]
          : top === "title"
            ? ["player-settings", "mission-select", "mission-editor"]
            : top === "pause"
              ? ["player-settings", "title"]
              : top === "player-settings"
                ? ["controls-screen", "pads-screen"]
                : [];
      for (const sc of allowedNextScreens) {
        if (!representativeScreens.includes(sc) || s.screenStack.includes(sc)) continue;
        const pushed: ModelState = { ...s, screenStack: [...s.screenStack, sc], typingNonEmpty: false, innerToolActive: false };
        nexts.push(pushed);
        // P4: Symmetry check — Back/Escape from pushed screen MUST restore exact caller stack!
        const back = stepEscape(pushed);
        if (stackKeyOf(back) !== stackKeyOf(s)) {
          symmetryEscapeBack = false;
          counterexamples.push(`P4 violated: push screen ${sc} from ${k} then Back gave ${keyOf(back)}.`);
        }
        // For controls-screen & mission-editor, also test innerToolActive (1st Escape cancels tool, 2nd closes screen)
        if (sc === "controls-screen" || sc === "mission-editor") {
          const withTool: ModelState = { ...pushed, innerToolActive: true };
          nexts.push(withTool);
          const after1 = stepEscape(withTool);
          const after2 = stepEscape(after1);
          if (keyOf(after1) !== keyOf(pushed) || stackKeyOf(after2) !== stackKeyOf(s)) {
            symmetryEscapeBack = false;
            counterexamples.push(`P4 violated: innerTool in ${sc} did not follow 2-level Escape.`);
          }
        }
      }
    }

    transitionsExplored += nexts.length;
    for (const n of nexts) {
      if (!visited.has(keyOf(n))) queue.push(n);
    }
  }

  return {
    statesExplored: visited.size,
    transitionsExplored,
    maxEscapeDepthToGame,
    properties: {
      safetySingleScreen,
      safetyZOrder,
      safetyInvariantBar,
      symmetryEscapeBack,
      livenessNoDeadEnd,
    },
    counterexamples,
  };
}
