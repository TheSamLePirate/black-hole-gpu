import { describe, expect, test } from "bun:test";
import { GUIDANCE } from "../../src/controller/guidance";
import { defineMachine } from "../../src/verify/machine";
import { ESCAPE_RULES, escapeOutcome } from "../../src/ui/keys";
import { ESCAPE_MACHINE } from "../../src/verify/machines/escape";
import { GUIDANCE_MACHINE } from "../../src/verify/machines/guidance";

// The declared machines checked for themselves (docs/PLAN-VERIFICATION-REELLE.md, E1/V2b): every state reachable, every event
// used, no edge to an unknown state. Their conformance with the real code is the explorers' (flight-explore.test.ts: refinement).

describe("declared machines", () => {
  test("the guidance machine is well formed and built from the game's arbiter table", () => {
    expect(GUIDANCE_MACHINE.problems()).toEqual([]);
    // (one state per automation on the F-35, the A320's own, idle per craft, the abandoned jet)
    const onA320 = GUIDANCE.filter((g) => !g.f35Only).length;
    expect(GUIDANCE_MACHINE.states.length).toBe(GUIDANCE.length + 1 + onA320 + 1 + 1);
    // (the rules of D1, read on the machine)
    expect(GUIDANCE_MACHINE.next("f35:orbit", "take:ils").sort()).toEqual(["f35:ils", "f35:orbit"]);
    expect(GUIDANCE_MACHINE.next("a320:idle", "take:aar")).toEqual(["a320:idle"]);
    expect(GUIDANCE_MACHINE.next("ejected", "take:ils")).toEqual(["ejected"]);
    expect(GUIDANCE_MACHINE.next("f35:aar", "release")).toEqual(["f35:idle"]);
    expect(GUIDANCE_MACHINE.mermaid()).toContain("f35_idle --> f35_ils");
  });

  test("the Escape machine is well formed and built from the key's decision table (ui/keys.ts ESCAPE_RULES)", () => {
    expect(ESCAPE_MACHINE.problems()).toEqual([]);
    // (the table: the inner tool first, then nothing open → the pause, a field's own Escape, then the front surface)
    expect(ESCAPE_RULES.map((r) => r.outcome)).toEqual([
      "intercepted",
      "pass-to-pause",
      "pass-to-field",
      "clear-field",
      "blur-and-close",
      "close-front",
    ]);
    expect(escapeOutcome({ intercepted: true, depth: 2, typing: "text-full" })).toBe("intercepted");
    expect(escapeOutcome({ intercepted: false, depth: 0, typing: "text-full" })).toBe("pass-to-pause");
    expect(escapeOutcome({ intercepted: false, depth: 1, typing: "console" })).toBe("pass-to-field");
    expect(escapeOutcome({ intercepted: false, depth: 1, typing: "none" })).toBe("close-front");
    expect(ESCAPE_MACHINE.next("game", "esc")).toEqual(["pause"]);
    expect(ESCAPE_MACHINE.next("pause", "esc")).toEqual(["game"]);
    expect(ESCAPE_MACHINE.next("tool", "esc")).toEqual(["surfaces"]);
  });

  test("negative witness: a broken machine is reported (unknown target, unreachable state, unused event)", () => {
    const M = defineMachine<"a" | "b" | "c", "go" | "stay">({
      id: "broken",
      text: "witness",
      initial: "a",
      states: ["a", "b", "c"],
      events: ["go", "stay"],
      transitions: [{ from: "a", event: "go", to: ["b", "z" as "b"] }],
    });
    const p = M.problems();
    expect(p).toContain("broken: transition to unknown state z");
    expect(p).toContain("broken: state c unreachable from a");
    expect(p).toContain("broken: event stay has no transition");
  });
});
