// The game's four modes as a declared machine, and what each step of a change of mode does (docs/PLAN-VERIFICATION-REELLE.md,
// V5b). The planner is the game's own (game/modes.ts planMode — pure, executed by main.ts setGameMode, read by the top bar's
// tabs through syncMode); the steps are carried out by main.ts runModeStep, which only a page can run. So:
//   - MODE_STEP_EFFECTS declares what each step does to the state the mode is read from — the spec of runModeStep;
//   - tests/verify/modes-explore.test.ts checks, over every state reachable, that each plan planMode accepts leads, by these
//     effects, to the mode asked for (and that the refusals are the declared ones), and that the steps refine MODE_MACHINE;
//   - the Chrome explorer (V5c) checks the real runModeStep has these effects.
import { baseMode, type GameMode, type ModeState, type ModeStep } from "../../game/modes";
import { defineMachine, type Transition } from "../machine";

/** The context a step is carried out in: the mode asked for (stopWalking leaves the walker's view as the spectator unless the
 *  ship is asked — main.ts leaveWalk). */
export interface StepContext {
  to: GameMode;
}

/** What each step does to the state (main.ts runModeStep, leaveWalk, the btn-ship action) — null: the step fails there, with
 *  the reason runModeStep gives. */
export const MODE_STEP_EFFECTS: Record<ModeStep, (s: ModeState, c: StepContext) => ModeState | null> = {
  openPhoto: (s) => ({ ...s, photo: true, photoOver: baseMode(s) }),
  closePhoto: (s) => ({ ...s, photo: false, photoOver: null }),
  // (setSpectator(true): only out of a ship flown — "The spectator leaves a ship flown: fly one first (K)")
  startSpectator: (s) => (s.ship && s.piloting ? { ...s, spectating: true } : null),
  stopSpectator: (s) => ({ ...s, spectating: false }),
  // (character.board: back in the craft flown)
  board: (s) => ({ ...s, onFoot: false, spectating: false }),
  // (leaveWalk: a ship flown — the walker's view stays out as the spectator, carried back onto the ship for the Ship mode;
  //  without one, the free camera where it stood)
  stopWalking: (s, c) => ({ ...s, onFoot: false, spectating: s.piloting && c.to !== "ship" }),
  // (character.disembark: out of the landed craft; the spectator, if out, put back first)
  disembark: (s) => (s.landedStill ? { ...s, onFoot: true, spectating: false } : null),
  // (character.start on the ground below the camera)
  walkHere: (s) => (s.groundBelow ? { ...s, onFoot: true, spectating: false } : null),
  // (the btn-ship action: settings.ship toggled — the ship in the scene, flown)
  shipOn: (s) => ({ ...s, ship: true, piloting: true, spectating: false }),
  shipOff: (s) => ({ ...s, ship: false, piloting: false, spectating: false }),
};

export type ModeEvent = `to:${GameMode}` | "env";

const MODES: GameMode[] = ["ship", "foot", "free", "photo"];
const T: Transition<GameMode, ModeEvent>[] = [];
for (const from of MODES)
  for (const to of MODES) {
    if (from === to) {
      T.push({ from, event: `to:${to}`, to: ["="], note: "already there: no step" });
      continue;
    }
    // (every change may be refused: an offline render running; on foot, no landed craft nor ground near)
    T.push({ from, event: `to:${to}`, to: [to, "="] });
  }
// (the world changing under the mode — landed, a ground near, a render started — changes no mode by itself)
T.push({ from: "*", event: "env", to: ["="] });

export const MODE_MACHINE = defineMachine<GameMode, ModeEvent>({
  id: "modes",
  text: "the game's four modes (game/modes.ts) — a change goes where asked, or is refused and nothing changes",
  initial: "ship",
  states: MODES,
  events: [...MODES.map((m) => `to:${m}` as const), "env"],
  transitions: T,
});
