// The exercise under way as the crew's console reads it (docs/PLAN-CREW-TOUS-APPAREILS.md L5): whatever it is — a lesson, a challenge, a
// fight, a mission, a rescue, a race —, one block: its name, who flies, its step, what is asked, its objectives and their state, its clock,
// its result. Filled by ui/crew-school.ts, drawn by crew/craft/school.ts.
import { flag, int, list, maybe, obj, type Of, one, opt, str } from "./instruments-shape";

const both = (n: number) => obj({ fr: str(n), en: str(n) });
export const EXO_KINDS = ["lesson", "challenge", "fight", "figure", "qual", "mission", "rescue", "race"] as const;

export const readExo = maybe({
  kind: one(...EXO_KINDS),
  id: str(40),
  title: both(80),
  /** who flies this step (none: the pilot, as always) */
  by: one("", "you", "tars"),
  /** how a lesson was begun (none: another exercise, or a lesson with one way) */
  how: one("", "guided", "demo", "try"),
  step: int(0, 99),
  steps: int(0, 99),
  /** what is asked now */
  say: both(200),
  /** its clock, its limit [s] */
  t: opt(0, 1e6),
  limit: opt(0, 1e6),
  /** its objectives, its steps, its gates: their words, their state */
  goals: list(obj({ l: both(80), s: one("todo", "now", "done", "failed"), more: flag }), 12),
  /** its figures — the Δv spent, the gates missed */
  rows: list(obj({ l: both(32), v: str(40) }), 6),
  /** its end: its words, its marks out of 100 */
  over: flag,
  result: both(140),
  marks: opt(0, 100),
});
export type InstrumentExo = NonNullable<Of<typeof readExo>>;
