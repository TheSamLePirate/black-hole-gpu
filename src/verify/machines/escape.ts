// The Escape key and the surfaces it closes, as a declared machine (docs/PLAN-VERIFICATION-REELLE.md, V5). Built from the game's
// own decision table (ui/keys.ts ESCAPE_RULES — the code the key executes): its states are what the screen shows above the game —
// nothing, the pause, surfaces (windows, modals, screens; the pause may be under them), an inner tool active in one —; its events
// the player's: open a surface, bring a window to the front, close one by its button, start or end an inner tool, Escape. The
// real-code explorer (tests/verify/ui-escape.test.ts) drives the real keys.ts and the real WindowManager and checks every step is
// one of its edges, and that Escape closes the surface in FRONT — the one the player sees on top.
import { ESCAPE_RULES, type EscapeOutcome } from "../../ui/keys";
import { defineMachine, type Transition } from "../machine";

export type EscapeState = "game" | "pause" | "surfaces" | "tool";
export type EscapeEvent = "open" | "front" | "close" | "tool" | "esc";

/** What each outcome of the table does to the screen — the only place the machine reads keys.ts's decisions. */
const AFTER: Record<EscapeOutcome, (from: EscapeState) => readonly (EscapeState | "=")[]> = {
  // (the inner tool cancelled: its surface stays)
  intercepted: () => ["surfaces"],
  // (nothing open: the keymap opens the pause)
  "pass-to-pause": () => ["pause"],
  // (the field keeps the key, or is cleared: nothing closes)
  "pass-to-field": () => ["="],
  "clear-field": () => ["="],
  // (the front surface closed: others may remain, or the pause under them, or nothing)
  "blur-and-close": () => ["surfaces", "pause", "game"],
  "close-front": (from) => (from === "pause" ? ["game"] : ["surfaces", "pause", "game"]),
};

/** The outcomes Escape may have in a state — which rules can fire there. */
const OUTCOMES: Record<EscapeState, readonly EscapeOutcome[]> = {
  game: ["pass-to-pause"],
  // (the pause is a surface on the stack — its menu's router —: Escape closes it, the game resumes)
  pause: ["close-front"],
  surfaces: ["pass-to-field", "clear-field", "blur-and-close", "close-front"],
  tool: ["intercepted"],
};

const states: EscapeState[] = ["game", "pause", "surfaces", "tool"];
const events: EscapeEvent[] = ["open", "front", "close", "tool", "esc"];
const known = new Set(ESCAPE_RULES.map((r) => r.outcome));

const T: Transition<EscapeState, EscapeEvent>[] = [];
for (const s of states) {
  const outs = OUTCOMES[s].filter((o) => known.has(o));
  T.push({
    from: s,
    event: "esc",
    to: [...new Set(outs.flatMap((o) => AFTER[o](s)))],
    note: `Escape: ${outs.join(" | ")} (ui/keys.ts ESCAPE_RULES)`,
  });
}
T.push(
  { from: "game", event: "open", to: ["surfaces"] },
  { from: "pause", event: "open", to: ["surfaces"], note: "a drawer, a screen over the pause" },
  { from: "surfaces", event: "open", to: ["="] },
  { from: "tool", event: "open", to: ["="] },
  // (bringing a window to the front changes the order, not what is open)
  { from: "*", event: "front", to: ["="] },
  { from: "game", event: "close", to: ["="] },
  { from: "pause", event: "close", to: ["="] },
  { from: "surfaces", event: "close", to: ["surfaces", "pause", "game"] },
  { from: "tool", event: "close", to: ["tool", "surfaces", "pause", "game"], note: "closing the tool's own surface ends it" },
  { from: "surfaces", event: "tool", to: ["tool", "="], note: "an inner tool where its surface is open" },
  { from: "game", event: "tool", to: ["="] },
  { from: "pause", event: "tool", to: ["="] },
  { from: "tool", event: "tool", to: ["="] },
);

export const ESCAPE_MACHINE = defineMachine<EscapeState, EscapeEvent>({
  id: "escape",
  text: "the Escape key and what it closes — built from ui/keys.ts ESCAPE_RULES; the WindowManager's front decides which",
  initial: "game",
  states,
  events,
  transitions: T,
});
