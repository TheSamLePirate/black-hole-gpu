// The board's few sounds (docs/PLAN-PUPITRE-CPX.md §2): short, soft, off by default; one at a time, never two within a fifth of a second. The
// game's own alarms are the game's: the board only knocks once when a new one comes. Pure.
import type { EventId } from "./events";

export type Sound = readonly [hz: number, ms: number];
export const TAKEN: Sound = [880, 40];
export const REFUSED: Sound = [196, 140];
export const ALARM: Sound = [1320, 180];
/** what is worth hearing, of what happens */
export const EVENT_SOUNDS: Partial<Record<EventId, Sound>> = {
  ...{ touchdown: [330, 120], liftoff: [523, 120], docked: [659, 220], contact: [659, 120], lock: [988, 60] },
  ...{ step: [784, 70], won: [1047, 320], lost: [247, 300], hit: [147, 200], joined: [587, 90] },
};
export const GAP_MS = 200;
