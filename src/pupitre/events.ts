// What just happened, for a second on top of the page (docs/PLAN-PUPITRE-CPX.md §4): read from two figures in a row, never told by the game —
// so nothing new is asked of it, and a craft or a mode added has its own at once. A line each: when, how long, how it looks. Pure.
import type { Text } from "../i18n";
import { beat, C, LED_ORDER, type Paint, type Rgb } from "./draw";
import type { View } from "./view";

export type EventId =
  | ("touchdown" | "liftoff" | "gearDown" | "gearUp" | "docked" | "undocked" | "boosters" | "cutoff")
  | ("step" | "won" | "lost" | "contact" | "lock" | "hit" | "joined" | "left" | "aboard" | "loaded" | "released" | "armed" | "disarmed")
  | ("ejected" | "world");

interface EventLine {
  name: Text;
  /** how long [s] */
  s: number;
  /** `k`: 0 at its start, 1 at its end */
  draw: (p: Paint, k: number) => void;
  when: (a: View, b: View) => boolean;
}

/** a wave from the bottom to the top (or back), the page behind it */
const rise =
  (c: Rgb, up = true) =>
  (p: Paint, k: number) => {
    const at = up ? k : 1 - k;
    p.each(c, (i) => Math.max(0, 1 - Math.abs(LED_ORDER.height[i]! - (at * 3.4 - 1.7)) * 1.6));
  };
/** the ring closing from its two bottom lights to the top, held, then letting the page back */
const close = (c: Rgb) => (p: Paint, k: number) => p.each(c, (i) => (LED_ORDER.height[i]! <= k * 3.2 - 1 ? Math.min(1, (1 - k) * 3) : 0));
/** the ring opening from the top down */
const open = (c: Rgb) => (p: Paint, k: number) => p.each(c, (i) => (LED_ORDER.height[i]! <= 1 - k * 2.4 ? Math.min(1, (1 - k) * 3) : 0));
/** once round */
const round = (c: Rgb) => (p: Paint, k: number) => p.toward(k * 360, c, Math.min(1, (1 - k) * 3), 60);
/** one soft flash of the whole ring */
const glow = (c: Rgb) => (p: Paint, k: number) => p.all(c, 0.85 * Math.sin(Math.PI * k));

const line = (fr: string, en: string, s: number, draw: EventLine["draw"], when: EventLine["when"]): EventLine => ({
  name: { fr, en },
  s,
  draw,
  when,
});
const low = (v: View) => v.t.position.height_over_ground_m < 200;
const phase = (v: View) => v.t.shuttle?.phase;

/** in their rank: the later line covers the earlier one */
export const EVENTS: Record<EventId, EventLine> = {
  gearDown: line(
    "Train sorti",
    "Gear down",
    0.7,
    (p, k) => {
      for (const i of [4, 5, 0]) p.mix(i, C.green, 1 - k);
    },
    (a, b) => a.t.systems.gear < 1 && b.t.systems.gear >= 1,
  ),
  gearUp: line("Train rentré", "Gear up", 0.7, rise(C.white), (a, b) => a.t.systems.gear > 0 && b.t.systems.gear <= 0),
  lock: line("Verrouillé", "Locked", 0.8, close(C.green), (a, b) => !a.t.jet?.lock && !!b.t.jet?.lock),
  armed: line("Armé", "Armed", 0.8, close(C.white), (a, b) => a.t.drone?.armed === false && b.t.drone?.armed === true),
  disarmed: line("Désarmé", "Disarmed", 0.8, open(C.white), (a, b) => a.t.drone?.armed === true && b.t.drone?.armed === false),
  joined: line("Un joueur arrive", "A player joins", 1, round(C.green), (a, b) => a.x.players > 0 && b.x.players > a.x.players),
  left: line("Un joueur part", "A player leaves", 1, round(C.blue), (a, b) => b.x.players > 0 && b.x.players < a.x.players),
  liftoff: line("Décollage", "Lift-off", 1.1, rise(C.white), (a, b) => a.t.flight.on_ground && !b.t.flight.on_ground && low(b)),
  touchdown: line("Posé", "Touchdown", 1.1, rise(C.white, false), (a, b) => !a.t.flight.on_ground && b.t.flight.on_ground && low(a)),
  loaded: line(
    "Charge prise",
    "Load taken",
    0.9,
    close(C.blue),
    (a, b) => !!a.t.helicopter && !a.t.helicopter.load && !!b.t.helicopter?.load,
  ),
  released: line(
    "Charge lâchée",
    "Load let go",
    0.9,
    open(C.blue),
    (a, b) => !!a.t.helicopter?.load && !!b.t.helicopter && !b.t.helicopter.load,
  ),
  aboard: line("À bord", "Aboard", 0.9, close(C.blue), (a, b) => a.mode === "foot" && b.t.activity === "flight"),
  boosters: line(
    "Étage largué",
    "Stage let go",
    1.2,
    open(C.amber),
    (a, b) => phase(a) === "climb" && phase(b) === "climb" && !!a.t.shuttle?.stage && a.t.shuttle.stage !== b.t.shuttle?.stage,
  ),
  cutoff: line(
    "Moteurs coupés",
    "Main engines cut off",
    1.2,
    open(C.white),
    (a, b) => (a.t.shuttle?.engine_power_pct ?? 0) > 50 && (b.t.shuttle?.engine_power_pct ?? 100) < 5,
  ),
  contact: line("Au panier", "Contact", 1, close(C.green), (a, b) => a.x.basket?.contact === false && b.x.basket?.contact === true),
  undocked: line("Désarrimé", "Undocked", 1.2, open(C.green), (a, b) => !!a.t.space?.docked_to && !!b.t.space && !b.t.space.docked_to),
  docked: line("Arrimé", "Docked", 1.4, close(C.green), (a, b) => !!a.t.space && !a.t.space.docked_to && !!b.t.space?.docked_to),
  world: line("Un autre monde", "Another world", 1.4, round(C.violet), (a, b) => a.t.body !== b.t.body),
  step: line(
    "Étape franchie",
    "Step done",
    0.8,
    round(C.white),
    (a, b) => !!a.x.goal && !!b.x.goal && a.x.goal.steps === b.x.goal.steps && b.x.goal.step > a.x.goal.step,
  ),
  hit: line("Touché", "Hit", 0.8, glow(C.amber), (a, b) => (b.t.jet?.damage ?? 0) > (a.t.jet?.damage ?? 1) + 0.001),
  ejected: line("Éjection", "Ejection", 1.4, rise(C.amber), (a, b) => a.mode !== "ejected" && b.mode === "ejected"),
  lost: line(
    "Manqué",
    "Missed",
    1.4,
    (p, k) => p.all(C.amber, (1 - k) * beat(k * 1.4, 1.5)),
    (a, b) => a.x.goal?.state === "on" && b.x.goal?.state === "lost",
  ),
  won: line(
    "Réussi",
    "Done",
    1.8,
    (p, k) => {
      close(C.green)(p, k);
      p.toward(k * 720, C.white, 1 - k);
    },
    (a, b) => a.x.goal?.state === "on" && b.x.goal?.state === "won",
  ),
};
const IDS = Object.keys(EVENTS) as EventId[];
export const rank = (id: EventId) => IDS.indexOf(id);

/** What happened from one reading to the next, the least first. Another craft, another player followed: nothing — it is a cut, not a flight. */
export function eventsBetween(a: View, b: View): EventId[] {
  if (a.t.vessel_id !== b.t.vessel_id || (a.t.activity === "passenger") !== (b.t.activity === "passenger")) return [];
  return IDS.filter((id) => EVENTS[id].when(a, b));
}
