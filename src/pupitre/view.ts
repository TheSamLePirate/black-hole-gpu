// What a page of the panel reads and what it may ask (docs/PLAN-PUPITRE-CPX.md §3-4). The figures are the on-board computer's own telemetry
// (src/obc/types.ts: one reading for the Linux programs, TARS and the panel), with the few states of the game it does not say. Pure types.
import type { Text } from "../i18n";
import type { KeyAction } from "../input/keymap";
import type { ObcTelemetry } from "../obc/types";
import type { Paint } from "./draw";

/** where the player is, one line each in modes.ts: a mode added here does not compile without its line */
export type PupitreMode =
  | ("title" | "menu" | "pause" | "photo" | "crash" | "ejected")
  | ("foot" | "free" | "follow" | "room")
  | ("ground" | "takeoff" | "cruise" | "approach" | "combat" | "refuel" | "aerobatics")
  | ("docking" | "launch" | "entry" | "rescue" | "race" | "school" | "challenge" | "blackhole");

/** What a mode alone knows, read only in it (sense.ts): directions clockwise from the nose or the way the view looks [°], places right and up of
 *  where the craft should be [m]. */
export interface Extras {
  /** a mission, a lesson, a challenge, a rescue, a race: its steps done, how it ended */
  goal: { step: number; steps: number; state: "on" | "won" | "lost" } | null;
  /** the race's lap against the best [s]: behind is more */
  delta: number | null;
  /** the radars and the missiles on us */
  threats: readonly { deg: number; mode: "launch" | "track" | "search" }[];
  /** the basket seen from the probe */
  basket: { right: number; up: number; ahead: number; contact: boolean; given: number } | null;
  /** the port seen from our own ring */
  port: { right: number; up: number; range: number; closing: number; angle: number; docked: boolean } | null;
  /** on foot: the way to the craft, its door within reach */
  craft: { deg: number; m: number; reach: boolean } | null;
  /** the figure flown, its marks out of twenty once done */
  figure: { on: boolean; mark: number | null } | null;
  /** the players of the room, us included */
  players: number;
}
export const NO_EXTRAS: Extras = {
  ...{ goal: null, delta: null, threats: [], basket: null, port: null, craft: null, figure: null, players: 0 },
};

export interface View {
  /** the time of the drawing [s], a clock of the wall's */
  now: number;
  t: ObcTelemetry;
  mode: PupitreMode;
  /** the worst alarm on, and whether the player has not acknowledged one */
  alarm: { level: "warning" | "caution" | null; fresh: boolean };
  /** the landing lights */
  lights: boolean;
  /** the air brake 0…1, the view (`settings.shipMount`), a spacecraft's flight law (`settings.flightMode`) */
  airBrake: number;
  mount: string;
  law: string;
  x: Extras;
}

/** What a contact asks for: a key's action, one of the game's tools (TARS's, checked alike), a cockpit's switch — nothing of its own. */
export type Do =
  | { key: KeyAction; arg?: string }
  | { tool: string; args: (v: View) => Record<string, string | number | boolean> | null }
  | { cockpit: "landingLights" }
  /** a key of the menus, as a controller gives it (ui/padnav.ts) */
  | { menu: "ok" | "next" | "back" };

export interface Act {
  name: Text;
  do: Do;
  /** what changes when the game took it: compared a moment later, so that a refusal is seen as one */
  seen: (v: View) => unknown;
  /** it does not command the craft: also with the switch on « I watch » */
  safe?: true;
}

export interface Page {
  id: string;
  name: Text;
  draw: (p: Paint, v: View) => void;
  a: Act;
  /** A5 and A6: less and more of what the page shows; without them, the board's brightness */
  /** B, where there is one page: what it does there */
  b?: Act;
  less?: Act;
  more?: Act;
}
