import { describe, expect, test } from "bun:test";
import { baseMode, type GameMode, type ModeState, modeOf, planMode } from "../../src/game/modes";
import { MODE_MACHINE, MODE_STEP_EFFECTS, type ModeEvent } from "../../src/verify/machines/modes";
import { coverageOf, edgeKey } from "../../src/verify/coverage";
import { explore } from "./explorer";

/** (V11) the mode machine's edges the real planner walked — the main exploration's, not a witness's */
const modeEdges = new Set<string>();
let recording = false;

// The game's modes over the REAL planner (game/modes.ts planMode — what setGameMode executes and the top bar's tabs read), the
// steps carried out by their declared effects (src/verify/machines/modes.ts MODE_STEP_EFFECTS — the spec of main.ts
// runModeStep, checked on the real page by V5c). Every state reachable from the game's starts, every change of mode asked, the
// world changing under it (landed, a ground near, a render): docs/PLAN-VERIFICATION-REELLE.md V5b.

const MODES: GameMode[] = ["ship", "foot", "free", "photo"];
interface W {
  s: ModeState;
  hatch: boolean;
  /** the last change: asked, refused or not, failed at a step */
  last: { to: GameMode; refused?: string; failed?: string; reached?: GameMode } | null;
}

const base: ModeState = {
  ship: true,
  piloting: true,
  spectating: false,
  onFoot: false,
  photo: false,
  photoOver: null,
  landedStill: false,
  groundBelow: null,
  rendering: false,
};

/** The game's starts: a craft flown (the title's flights), the free camera without a ship (the free camera's scenes), on foot
 *  (the title's walk). */
const STARTS: Record<string, ModeState> = {
  flying: base,
  free: { ...base, ship: false, piloting: false },
  walking: { ...base, ship: false, piloting: false, onFoot: true },
};

function change(w: W, to: GameMode) {
  const p = planMode(w.s, to, { hatch: w.hatch });
  if ("refused" in p) {
    w.last = { to, refused: p.refused };
    return;
  }
  let s = w.s;
  for (const step of p.steps) {
    const n = MODE_STEP_EFFECTS[step](s, { to });
    if (!n) {
      w.last = { to, failed: step };
      w.s = s;
      return;
    }
    s = n;
  }
  w.s = s;
  w.last = { to, reached: modeOf(s) };
}

/** The world under the mode: landed (the craft flown at rest), taken off, a ground near the camera or not, a render. */
const ENV: Record<string, (s: ModeState) => ModeState> = {
  land: (s) => ({ ...s, landedStill: s.ship && s.piloting }),
  takeoff: (s) => ({ ...s, landedStill: false }),
  "ground:near": (s) => ({ ...s, groundBelow: s.onFoot ? null : "earth" }),
  "ground:none": (s) => ({ ...s, groundBelow: null }),
  "render:on": (s) => ({ ...s, rendering: true }),
  "render:off": (s) => ({ ...s, rendering: false }),
};

/** When on foot is possible (game/modes.ts's comment, the player's terms): out of the craft flown when it is at rest, or down on
 *  a ground near the free camera or the spectator — not out of a craft in flight, left to fly on by itself (29 Dec 2026) — and never
 *  during a render. */
const footPossible = (s: ModeState) =>
  !s.rendering && (s.onFoot || (s.groundBelow !== null && baseMode(s) !== "ship") || (s.landedStill && s.ship && s.piloting));

function check(w: W, step: string, before?: unknown): { id: string; why: string }[] {
  const v: { id: string; why: string }[] = [];
  // (the explorer checks again after its settle — nothing moves here: the same step)
  const action = step.replace(/:settled$/, "");
  const b = before as ModeState | undefined;
  const l = w.last;
  // (an environment's change — a render, a ground below, the craft at rest…: the machine's « env », which keeps the mode. V11 found it
  //  unchecked: the env steps were in the alphabet but never judged against the machine)
  if (!action.startsWith("to:") && b && step === action) {
    const from = modeOf(b);
    if (!MODE_MACHINE.allows(from, "env", modeOf(w.s)))
      v.push({ id: `MCH:modes ${action}`, why: `${from} --env (${action})--> ${modeOf(w.s)}` });
    else if (recording) modeEdges.add(edgeKey(from, "env", modeOf(w.s)));
  }
  if (action.startsWith("to:") && b && l) {
    const from = modeOf(b);
    // MODE-1: a change accepted goes where asked — no step of it fails
    if (l.failed) v.push({ id: "MODE-1:REACHES", why: `${from} → ${l.to}: the step ${l.failed} fails` });
    else if (!l.refused && l.reached !== l.to) v.push({ id: "MODE-1:REACHES", why: `${from} → ${l.to} reached ${l.reached}` });
    // MODE-2: refused only for a reason the player is told, and only when it must be: a render; on foot without a ground
    if (l.refused) {
      const must = b.rendering || (l.to === "foot" && !footPossible(b));
      if (!must) v.push({ id: "MODE-2:REFUSED-ONLY-WHEN", why: `${from} → ${l.to} refused: ${l.refused}` });
    } else if (b.rendering && from !== l.to) v.push({ id: "MODE-2:REFUSED-ONLY-WHEN", why: `${from} → ${l.to} during a render` });
    else if (l.to === "foot" && !footPossible(b) && from !== "foot")
      v.push({ id: "MODE-2:REFUSED-ONLY-WHEN", why: `${from} → foot with no ground near nor a landed craft` });
    // MODE-3: the photo mode leaves the way it came: back to its base mode, nothing else changed
    if (b.photo && !l.refused && l.to === baseMode(b)) {
      const { photo: _p, photoOver: _o, ...rest } = w.s;
      const { photo: _bp, photoOver: _bo, ...restB } = b;
      if (JSON.stringify(rest) !== JSON.stringify(restB))
        v.push({ id: "MODE-3:PHOTO-BACK", why: `photo → ${l.to} changed ${JSON.stringify(rest)} from ${JSON.stringify(restB)}` });
    }
    // MCH: the step is an edge of the declared machine
    if (!MODE_MACHINE.allows(from, action as ModeEvent, modeOf(w.s)))
      v.push({ id: `MCH:modes ${action}`, why: `${from} --${action}--> ${modeOf(w.s)}` });
    // (V11: the edge walked)
    else if (recording) modeEdges.add(edgeKey(from, action, modeOf(w.s)));
  }
  // MODE-4: the state stays one the game can be in — on foot is not spectating, a spectator has a ship flown, the photo knows
  // its base
  const s = w.s;
  if (s.onFoot && s.spectating) v.push({ id: "MODE-4:CONSISTENT", why: "on foot and spectating" });
  if (s.spectating && !(s.ship && s.piloting)) v.push({ id: "MODE-4:CONSISTENT", why: "a spectator with no ship flown" });
  if (s.photo && !s.photoOver) v.push({ id: "MODE-4:CONSISTENT", why: "photo without its base mode" });
  return v;
}

const spec = (start: ModeState, depth: number, hatch = false) => ({
  setup: (): W => ({ s: { ...start }, hatch, last: null }),
  actions: [
    ...MODES.map((m) => ({ id: `to:${m}`, run: (w: W) => change(w, m) })),
    ...Object.entries(ENV).map(([id, f]) => ({ id, run: (w: W) => (w.s = f(w.s)) })),
  ],
  key: (w: W) => JSON.stringify(w.s),
  before: (w: W) => ({ ...w.s }),
  check,
  settle: () => {},
  depth,
});

describe("the game's modes, explored over the real planner", () => {
  test("every change accepted reaches its mode; refused only when it must; photo returns; the states stay possible", () => {
    const depth = Number(process.env.EXPLORE_DEPTH ?? 5);
    const all: string[] = [];
    recording = true;
    for (const [name, start] of Object.entries(STARTS))
      for (const hatch of [false, true]) {
        const r = explore(spec(start, depth, hatch));
        console.log(`  ${name}${hatch ? " (hatch near)" : ""}: ${r.states} states, ${r.transitions} transitions`);
        for (const c of r.counterexamples) all.push(`[${name}] ${c.invariant}: ${c.why} — ${c.path.join(" → ")}`);
        expect(r.thrown).toEqual([]);
      }
    for (const x of all) console.log(`  ✗ ${x}`);
    recording = false;
    expect(all).toEqual([]);
    expect(MODE_MACHINE.problems()).toEqual([]);
    // (V11: the machine's edges walked by the real planner, the holes listed)
    const cov = coverageOf(MODE_MACHINE, modeEdges);
    console.log(`  coverage: ${cov.covered.length}/${cov.total} edges of ${cov.machine} walked; ${cov.holes.length} holes`);
    for (const h of cov.holes) console.log(`    hole ${h}`);
    expect(cov.strays).toEqual([]);
    // (every edge walked at the default depth: one lost fails)
    if (depth >= 5) expect(cov.holes).toEqual([]);
  });

  test("positive witness: a craft left in flight over a ground — F2 until 29 December 2026 — is seen; the free camera there is not", () => {
    const over = (s: ModeState) => ({ ...s, groundBelow: "earth" as const });
    const onFoot: ModeState = { ...base, ship: false, piloting: false, onFoot: true };
    const down = (from: ModeState) => check({ s: onFoot, hatch: false, last: { to: "foot", reached: "foot" } }, "to:foot", from);
    expect(down(over(base)).map((v) => v.id)).toContain("MODE-2:REFUSED-ONLY-WHEN");
    expect(down(over(STARTS.free!)).map((v) => v.id)).not.toContain("MODE-2:REFUSED-ONLY-WHEN");
  });

  test("positive witness (V11): an order taken out of the alphabet — the photo mode — leaves its edges as holes", () => {
    const seen = new Set<string>();
    const was = [...modeEdges];
    modeEdges.clear();
    recording = true;
    try {
      for (const start of Object.values(STARTS)) {
        const s = spec(start, 5);
        explore({ ...s, actions: s.actions.filter((a) => a.id !== "to:photo") });
      }
      for (const e of modeEdges) seen.add(e);
    } finally {
      recording = false;
      modeEdges.clear();
      for (const e of was) modeEdges.add(e);
    }
    const holes = coverageOf(MODE_MACHINE, seen).holes;
    console.log(`  holes without « to:photo »: ${holes.length}`);
    expect(holes.some((h) => h.includes("--to:photo-->"))).toBe(true);
  });

  test("positive witness: a step's effect broken (leaving the walk keeps the walker) is caught", () => {
    const real = MODE_STEP_EFFECTS.stopWalking;
    MODE_STEP_EFFECTS.stopWalking = (s) => ({ ...s });
    try {
      const r = explore(spec(STARTS.walking!, 3));
      expect(r.counterexamples.map((c) => c.invariant)).toContain("MODE-1:REACHES");
    } finally {
      MODE_STEP_EFFECTS.stopWalking = real;
    }
  });
});
