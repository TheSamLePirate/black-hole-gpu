import { expect, test } from "bun:test";
import { groundSpoilersOf, SPLR_KT, type SplrArm, type SplrIn } from "../src/a320/spoilers";

// The A320's ground spoilers (src/a320/spoilers.ts): the rule, in every state, then the sequences a landing makes.

const ARMS: SplrArm[] = ["off", "armed", "auto"];
const at = (o: Partial<SplrIn> = {}): SplrIn => ({ wheels: true, lever: 0, reverse: false, kt: 130, agl: 0, ...o });

/** what must hold after any frame, whatever the state before it (null: it does) */
function broken(rule: typeof groundSpoilersOf, arm: SplrArm, was: boolean, i: SplrIn): string | null {
  const r = rule(arm, was, i);
  if (r.out && i.lever > 0.05) return "out with thrust";
  if (r.out && arm === "off" && !i.reverse) return "out, neither armed nor reversed";
  if (r.out && !was && !i.wheels) return "comes out in the air";
  if (r.out && !i.wheels && i.agl > 30) return "out on a go-around";
  if (!r.out && i.wheels && i.lever <= 0.05 && i.kt > SPLR_KT && (arm !== "off" || i.reverse)) return "asked, not out";
  if (arm === "armed" && r.arm !== "armed") return "the crew's arming taken off";
  if (arm === "off" && r.arm !== "off") return "armed by itself";
  return null;
}
function every(rule: typeof groundSpoilersOf) {
  const bad = new Set<string>();
  for (const arm of ARMS)
    for (const was of [false, true])
      for (const wheels of [false, true])
        for (const lever of [0, 0.05, 0.06, 0.6, 1])
          for (const reverse of [false, true])
            for (const kt of [0, 29, 31, 71, 73, 140])
              for (const agl of [0, 29, 31, 500]) {
                const b = broken(rule, arm, was, at({ wheels, lever, reverse, kt, agl }));
                if (b) bad.add(b);
              }
  return [...bad];
}

test("in every state: only armed or reversed, never in the air, never with thrust (0 broken); a wrong rule is seen", () => {
  expect(every(groundSpoilersOf)).toEqual([]);
  // (witness: the rule until 28 Dec 2026 — out at any touch, the levers at idle, armed or not)
  const before: typeof groundSpoilersOf = (arm, out, i) => ({ arm, out: i.lever <= 0.05 && (i.wheels || (out && i.agl <= 30)) });
  expect(every(before)).toEqual(["out, neither armed nor reversed"]);
});

test("a landing: out at the touch, kept through a bounce, in when taken off; a slow taxi brings none out", () => {
  let s: { arm: SplrArm; out: boolean } = { arm: "armed", out: false };
  const go = (o: Partial<SplrIn>) => {
    s = groundSpoilersOf(s.arm, s.out, at(o));
    return s.out;
  };
  expect(go({ wheels: false, agl: 400 })).toBeFalse();
  expect(go({})).toBeTrue();
  expect(go({ wheels: false, agl: 2 })).toBeTrue();
  expect(go({ kt: 20 })).toBeTrue();
  expect(s.arm).toBe("armed");
  // (thrust to taxi: in; at idle again, slow: they stay in)
  expect(go({ kt: 15, lever: 0.2 })).toBeFalse();
  expect(go({ kt: 15 })).toBeFalse();
});

test("armed by the approach itself: its arming goes with the end of the roll", () => {
  const out = groundSpoilersOf("auto", false, at());
  expect(out).toEqual({ arm: "auto", out: true });
  expect(groundSpoilersOf("auto", true, at({ kt: 25 }))).toEqual({ arm: "off", out: false });
  // (lined up for a take-off, not rolling yet: kept)
  expect(groundSpoilersOf("auto", false, at({ kt: 0 }))).toEqual({ arm: "auto", out: false });
});
