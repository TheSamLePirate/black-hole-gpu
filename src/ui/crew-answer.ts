// An answer of the game's read for the crew (out of ui/crew-exec.ts as it was): its words, whether it says no, its figures.

import { type Lang, translateTo } from "../i18n";

/** the answers' own words the dictionaries do not have, or have for something else (« Arm » there: to arm) */
const OURS: readonly { fr: string; en: string }[] = [
  { fr: "Déjà fait", en: "Already so" },
  { fr: "Bras", en: "Arm" },
  { fr: "Refusé par le jeu", en: "Refused by the game" },
  { fr: "La navette n’est pas sur un pas de tir", en: "The Shuttle is not on a launch pad" },
  { fr: "Tout automatique", en: "By itself" },
  { fr: "Commandes relâchées", en: "controls released" },
];
const one = (s: string, to: Lang) => {
  const o = OURS.find((x) => x.en === s || x.fr === s);
  return o ? o[to] : translateTo(s, to);
};

/** an answer of the game's in a console's language: a phrase it knows, else its parts — « Attitude held — the stick asks… » is two */
export function saidIn(msg: string, to: Lang): string {
  const whole = one(msg, to);
  if (whole !== msg) return whole;
  for (const by of [" — ", ". ", " · ", ": "])
    if (msg.includes(by))
      return msg
        .split(by)
        .map((x) => one(x, to))
        .join(by);
  return msg;
}

/** a tool's result, unwrapped from what the game said meanwhile: its value, the game's lines */
function unwrap(r: unknown): { v: unknown; said: string[] } {
  if (r && typeof r === "object" && "result" in r && "game" in r) {
    const o = r as { result: unknown; game: unknown };
    return { v: o.result, said: Array.isArray(o.game) ? o.game.filter((x): x is string => typeof x === "string") : [] };
  }
  return { v: r, said: [] };
}
/** a result as a short line (its own words when it says something), whether it says no (ok: false), its figures */
export function readResult(r: unknown): { line: string; refused: boolean; data: Record<string, string | number | boolean> } {
  const { v, said } = unwrap(r);
  const data: Record<string, string | number | boolean> = {};
  let line = "",
    refused = false;
  if (typeof v === "string") line = v;
  else if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    if (o.ok === false) refused = true;
    // (« { error } »: how the game's tools refuse what they cannot do)
    if (typeof o.error === "string" && o.error) (line = o.error), (refused = true);
    for (const k of ["note", "said", "result", "message", "msg", "status"]) if (!line && typeof o[k] === "string") line = o[k] as string;
    for (const [k, x] of Object.entries(o)) {
      if (Object.keys(data).length >= 10) break;
      if (typeof x === "number" || typeof x === "boolean" || (typeof x === "string" && x.length <= 120)) data[k] = x;
      else if (Array.isArray(x)) {
        data[`${k}N`] = x.length;
        // (a manoeuvre's first burn: when and how much)
        const f = x[0] as Record<string, unknown> | undefined;
        if (f && typeof f.dvMs === "number")
          data[`${k}1`] = `${Math.round(f.dvMs)} m/s${typeof f.inS === "number" ? ` dans ${Math.round(f.inS)} s` : ""}`;
      }
    }
  }
  if (!line && said.length) line = said.at(-1)!;
  return { line: line.slice(0, 160), refused, data };
}
/** the tools' refusals come back as words, not throws: the usual ones read as a refusal */
export const REFUSED =
  /^(no |not |orders to the fleet|nothing to fix|the checklist first|cannot|can't|unknown|only |the jet's systems: in|the autopilot's holds: in|in the air|nav: (no|in the air)|out of|nothing |the radar: in|stt: no)/i;
