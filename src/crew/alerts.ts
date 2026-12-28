// The alerts the console shows (docs/PLAN-CREW-TOUS-APPAREILS.md L1): the pilot's own (net/instruments.ts `alerts`: what his HUD lights, in
// both languages) after an aeroplane's words (`warn`), the gravest first, in the console's language. Pure.
import type { InstrumentSnapshot } from "../net/instruments";
import { Lp } from "./lang";

export interface AlertShown {
  /** the pilot's alert (null: a word of `warn`, nothing more to say of it) */
  id: string | null;
  text: string;
  red: boolean;
}

/** the aeroplane's words that are warnings: red, blinking */
export const RED = /PULL|FLY|STALL|G-LOC|MISSILE|OVER|IMPACT|FAIL|BREAKAWAY/;

export const alertsShown = (s: Pick<InstrumentSnapshot, "warn" | "alerts"> | null | undefined): AlertShown[] => {
  const all = [
    ...(s?.warn ?? []).map((w) => ({ id: null, text: w, red: RED.test(w) })),
    ...(s?.alerts ?? []).map((a) => ({ id: a.id, text: Lp(a), red: a.lv === "warning" })),
  ];
  return [...all.filter((a) => a.red), ...all.filter((a) => !a.red)];
};
