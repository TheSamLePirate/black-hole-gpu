import { expect, test } from "bun:test";
import { HOLD_MS, LeverGuard, PILOT_MS } from "../src/net/lever-guard";
import { NEVER, readCrewCmd } from "../src/net/crewcmd";

// The thrust lever from the crew's tablets (docs/PLAN-CREW-COCKPIT.md CK5 — Sam: « tout sauf le manche »; « un seul poste sur un levier,
// reprise par le pilote prioritaire »): one post at a time, the pilot's hand first; the stick and the pedals still never.

test("one post on the lever at a time; free again after HOLD_MS", () => {
  const G = new LeverGuard();
  expect(G.check(3, 0, 0.5).ok).toBeTrue();
  G.done(3, "NAV", 0, 0.6);
  // (the same post: again)
  expect(G.check(3, 1000, 0.6).ok).toBeTrue();
  // (another: refused, told who and how long)
  const v = G.check(4, 2000, 0.6);
  expect(v).toEqual({ ok: false, why: "held", by: "NAV", left: HOLD_MS - 2000 });
  expect(G.check(4, HOLD_MS + 1, 0.6).ok).toBeTrue();
});

test("the pilot's hand first: the lever moved since the crew set it — the crew refused PILOT_MS, the hold let go", () => {
  const G = new LeverGuard();
  G.done(3, "NAV", 0, 0.6);
  // (the pilot pulled it to idle)
  const v = G.check(3, 500, 0.1);
  expect(v.ok).toBeFalse();
  expect(v.ok === false && v.why).toBe("pilot");
  expect(G.owner).toBeNull();
  expect(G.check(4, 500 + PILOT_MS - 1, 0.1).ok).toBeFalse();
  expect(G.check(4, 500 + PILOT_MS + 1, 0.1).ok).toBeTrue();
  // (a crew's lever within a hundredth: not the pilot's)
  G.done(4, "WSO", 10_000, 0.4);
  expect(G.check(4, 10_100, 0.41).ok).toBeTrue();
});

test("the lever an order; the stick, the pedals never", () => {
  expect(readCrewCmd({ v: 1, id: "a", to: 1, act: "fly.lever", args: { pos: 0.8 } }).ok).toBeTrue();
  expect(readCrewCmd({ v: 1, id: "a", to: 1, act: "fly.lever", args: { pos: 1.2 } }).ok).toBeFalse();
  expect(readCrewCmd({ v: 1, id: "a", to: 1, act: "fly.lever", args: { pos: 0.5, pitch: 1 } }).ok).toBeFalse();
  for (const k of ["stick", "pitch", "roll", "yaw"]) expect(NEVER).toContain(k);
  expect(NEVER).not.toContain("throttle");
});
