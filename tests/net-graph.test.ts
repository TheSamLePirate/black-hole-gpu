import { describe, expect, test } from "bun:test";
import { NET_CREW_PROOFS, verifyNetGraph } from "../src/net/graph/verify";

describe("Pillar 8 — Network, Multiplayer, Coop & Crew Graph (NET-1..6)", () => {
  test("negative witness: real Network graph passes ALL 6 invariants with 0 violations, NET-6's proofs real", () => {
    const r = verifyNetGraph();
    expect(r.violations).toEqual([]);
    expect(r.proofs.length).toBeGreaterThanOrEqual(4);
    expect(r.proofs.flatMap((p) => p.issues)).toEqual([]);
    for (const s of Object.values(r.summary)) expect(s.pass).toBe(true);
  });

  test("positive witness (règle 3): NET-6 sees a room claim sent to an invariant no explorer checks", () => {
    const r = verifyNetGraph({
      roomProofs: [{ claim: "nowhere", proof: { test: "tests/verify/room-form-explore.test.ts", invariant: "ROOM-99:NOWHERE" } }],
    });
    expect(r.summary["NET-6:ROOM-LINKS-EXPLORED"].pass).toBe(false);
    expect(r.violations.map((v) => v.id)).toEqual(["net6-proof:ROOM-99:NOWHERE"]);
  });

  test("positive witness (V8): NET-4 sees a crew claim sent to an invariant no explorer checks", () => {
    const r = verifyNetGraph({
      crewProofs: [
        ...NET_CREW_PROOFS,
        { claim: "nowhere", proof: { test: "tests/verify/crew-explore.test.ts", invariant: "CREW-99:NOWHERE" } },
      ],
    });
    expect(r.summary["NET-4:CREW-AUTHORITY-AND-LEVER-GUARD"].pass).toBe(false);
    expect(r.violations.map((v) => v.id)).toEqual(["net4-proof:CREW-99:NOWHERE"]);
  });

  test("positive witness (V8): NET-2 sees its session claim sent to an invariant the session's explorer does not check", () => {
    const r = verifyNetGraph({ sessionProof: { test: "tests/verify/session-explore.test.ts", invariant: "SES-99:NOWHERE" } });
    expect(r.summary["NET-2:ROOM-CLOCK-NEVER-FROZEN"].pass).toBe(false);
    expect(r.violations.map((v) => v.id)).toEqual(["net2-proof"]);
  });
});
