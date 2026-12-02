// The A320's ECAM procedures as actions (docs/PLAN-CREW-COCKPIT.md CK3 — « actions des checklists »): a procedure's line on the E/WD
// (« -ENG 1 FIRE P/B....PUSH », « -AGENT 1..........DISCH », « -ENG MASTER 1.......OFF ») read with the warning it belongs to (the
// title above it — ENG 1 FIRE, ENG 2 FIRE, APU FIRE, SMOKE FWD CARGO SMOKE), and the cockpit's switch it asks for: the overhead's
// properties as the deck sets them (src/a320/systems — the fire's pushbuttons, the agents', the engines' masters, the cargo's DISCH).
// The thrust levers stay the pilot's (« tout sauf le manche » keeps them until CK5); a cyan line only (an action due — white is a wait,
// as AGENT 1 AFT 10 S). Pure: the lines in, the actions out — the crew console reads them to draw its buttons, the pilot's game to do them.

/** An E/WD line as the snapshot carries it: its text, its colour (r red, a amber, g green, c cyan, w white, m magenta). */
export interface EcamRow {
  t: string;
  c: string;
}
/** What a procedure line asks: switches set (a pulse: pressed then let go — a pushbutton whose press is its edge), or the pilot's hand. */
export type EcamDo =
  | { kind: "set"; set: { prop: string; value: number; pulse?: boolean }[]; what: string }
  | { kind: "pilot"; what: string };

const ENG = (n: number) => (n === 1 ? "controls/engines/engine" : "controls/engines/engine[1]");

/** The warning a line belongs to: the last title above it — not an item (« -»), nor a condition (« •IF FIRE AFTER 23 S: », « .IF NO
 *  FUEL LEAK : »): AGENT 2 under ENG 1 FIRE's « •IF FIRE AFTER 23 S: » is engine 1's. */
function titleOf(rows: EcamRow[], i: number): string {
  for (let k = i; k >= 0; k--) {
    const t = rows[k]!.t.trim();
    if (!/^[-•.]/.test(t)) return t;
  }
  return "";
}

/** The action of the E/WD's line `i` (null: none the cockpit's switches do — a check, ATC, a line in white). */
export function ecamAction(rows: EcamRow[], i: number): EcamDo | null {
  const row = rows[i];
  if (!row || row.c !== "c") return null;
  const s = row.t.trim().replace(/^-\s*/, "");
  if (!/\.{2,}|\s{2,}/.test(s)) return null;
  const [item, verb] = s.split(/\.{2,}|\s{2,}/).map((x) => x.trim()) as [string, string];
  const title = titleOf(rows, i);
  const engOf = /ENG ([12])/.exec(title);
  let m: RegExpExecArray | null;
  if (/^THR LEVERS?\b/.test(item)) return { kind: "pilot", what: `${item} ${verb}` };
  if ((m = /^ENG MASTER ([12])$/.exec(item)) && verb === "OFF")
    return { kind: "set", set: [{ prop: `${ENG(Number(m[1]))}/cutoff-switch`, value: 1 }], what: `ENG MASTER ${m[1]} OFF` };
  if ((m = /^ENG ([12]) FIRE P\/B$/.exec(item)) && verb === "PUSH")
    return { kind: "set", set: [{ prop: `${ENG(Number(m[1]))}/fire-btn`, value: 1 }], what: `ENG ${m[1]} FIRE P/B PUSH` };
  if (/^APU FIRE P\/B$/.test(item) && verb === "PUSH")
    return { kind: "set", set: [{ prop: "controls/apu/fire-btn", value: 1 }], what: "APU FIRE P/B PUSH" };
  // (an agent: its engine's or the APU's — the warning above says which; the fire's pushbutton out with it, as the system needs)
  if ((m = /^AGENT\s?([12])?$/.exec(item)) && verb === "DISCH") {
    if (/^APU FIRE/.test(title))
      return {
        kind: "set",
        set: [
          { prop: "controls/apu/fire-btn", value: 1 },
          { prop: "controls/apu/agent-btn", value: 1, pulse: true },
        ],
        what: "APU AGENT DISCH",
      };
    if (/CARGO SMOKE/.test(title)) {
      const aft = /AFT/.test(title);
      return {
        kind: "set",
        set: [{ prop: `controls/fire/cargo/${aft ? "aftdisch" : "fwddisch"}`, value: 1, pulse: true }],
        what: `CARGO ${aft ? "AFT" : "FWD"} AGENT DISCH`,
      };
    }
    if (engOf) {
      const n = Number(engOf[1]),
        a = m[1] ?? "1";
      return {
        kind: "set",
        set: [
          { prop: `${ENG(n)}/fire-btn`, value: 1 },
          { prop: `${ENG(n)}/agent${a}-btn`, value: 1, pulse: true },
        ],
        what: `ENG ${n} AGENT ${a} DISCH`,
      };
    }
  }
  return null;
}

/** Every switch an ECAM action may set (the pilot's game refuses any other). */
export const ECAM_PROPS = new Set<string>([
  ...[1, 2].flatMap((n) => ["cutoff-switch", "fire-btn", "agent1-btn", "agent2-btn"].map((k) => `${ENG(n)}/${k}`)),
  "controls/apu/fire-btn",
  "controls/apu/agent-btn",
  "controls/fire/cargo/aftdisch",
  "controls/fire/cargo/fwddisch",
]);
