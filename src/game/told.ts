// What a pilot's message tells — docked, undocked, a crash, an arrival —, whatever language it was said in. The sound, the vibrations and
// the camera's jolts listen to the messages: read in English alone, a docking, an undocking and a crash were silent in French (found on
// 26 Dec 2026, docs/PLAN-NAVETTE-HELICOPTERES.md N13). The templates are the very ones the game says them with. Pure.
import { t } from "../i18n";

export type Told = "docked" | "undocked" | "crashed" | "arrived";

/** each one's messages, as the code writes them (tests/told.test.ts: each still said somewhere) */
export const TOLD: Record<Told, readonly string[]> = {
  docked: ["Docked to {0} · {1} · {2} m/s", "Docked to the {0} · {1} · {2} m/s"],
  undocked: ["Undocked from {0}", "Undocked from the {0}"],
  crashed: [
    "{0}: crashed into {1} at {2}, off its gear",
    "{0}: the gear collapsed on {1} at {2}",
    "{0}: broke up under {1} g (its limit {2} g)",
    "The aircraft broke up in the air",
    "The aircraft crashed",
  ],
  arrived: ["In orbit around {0}", "Arrived: {0}", "Manoeuvre done"],
};

/** A template's words in their order, whatever fills its places; what follows is free (a figure added after it). */
const asRegExp = (template: string) =>
  new RegExp(
    `^${template
      .split(/\{\d\}/)
      .map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join(".+?")}`,
    "i",
  );
const made = new Map<string, RegExp>();
const pattern = (template: string) => {
  let r = made.get(template);
  if (!r) made.set(template, (r = asRegExp(template)));
  return r;
};

/** What this message tells, in English or as translated now; null: none of them. */
export function told(text: string): Told | null {
  for (const [what, list] of Object.entries(TOLD) as [Told, readonly string[]][])
    if (list.some((k) => pattern(k).test(text) || pattern(t(k)).test(text))) return what;
  return null;
}
