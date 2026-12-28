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
