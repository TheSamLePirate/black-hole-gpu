import { describe, expect, test } from "bun:test";
import { CURRENT_SIM_GRAPH } from "../src/sim/graph/current";
import { groundSimGraph } from "../src/sim/graph/grounding";
import { runSimModelCheck } from "../src/sim/graph/model-check";
import { diffSimBaseline, verifySimGraph } from "../src/sim/graph/verify";

// Ratchet: known simulation system violations captured on 2026-12-06 (Step S0).
// - Adding a NEW violation fails tests immediately.
// - Fixing a violation in S1..S5 requires removing its ID here, driving the count down to 0.
const SIM_BASELINE_VIOLATION_IDS = [
  // SYS-2: Release completeness
  "sys2:release-missed:ac-f35-modes",
  "sys2:release-missed:ac-f35-stovl",
  "sys2:release-missed:ac-f35-carrier",
  "sys2:release-missed:ac-a320-fmgc",
  "sys2:release-missed:ac-a320-easy-to",
  "sys2:release-missed:sc-recover-rcs",
  "sys2:release-missed:cam-spectator-free",
  "sys2:release-missed:cam-airport-iss",
  "sys2:release-missed:cc-combat-war-eject",
  "s1:a320-release-skips-ap-athr",
  "s1:a320-app-manual-hijack",
  // SYS-3: Vessel isolation
  "sys3:vessel-switch-leak:ac-f35-modes",
  "sys3:missing-craft-guard:ac-f35-modes",
  "sys3:vessel-switch-leak:ac-f35-stovl",
  "sys3:vessel-switch-leak:ac-f35-carrier",
  "sys3:vessel-switch-leak:ac-f35-ils-rwy",
  "sys3:vessel-switch-leak:ac-a320-easy-to",
  "sys3:vessel-switch-leak:sc-pilot-holds",
  "sys3:missing-craft-guard:sc-pilot-holds",
  "sys3:vessel-switch-leak:sc-pilot-autos",
  "sys3:missing-craft-guard:sc-pilot-autos",
  "sys3:vessel-switch-leak:sc-recover-rcs",
  "s1:a320-jetstep-hijack",
  "s1:a320-recover-break-unguarded",
  "s2:keep-key-no-aircraft-guard",
  // SYS-4: Docking & physics safety
  "s2:pilot-nan-flat-battery",
  "s2:assist-zeroes-throttle-and-lpd",
  "s2:docked-excludes-craft-links",
  "s2:rcs-translate-breaks-undock-recover",
  // SYS-5: Spectator view authority
  "s3:spectator-split-brain-tars-keys-photo",
  "s3:camerapanel-spectator-svg-title",
  "s3:spectator-missing-scripted-bullettime",
  // SYS-6: Airport & ISS lifecycle
  "s3:airport-never-stops-on-exit",
  "s3:iss-camera-leak-and-follow",
  // SYS-7: Combat, eject, possess safety
  "s4:eject-possess-warauto-bugs",
  // SYS-8: Character / EVA safety
  "s4:character-prepare-normal-pointer-room",
  // SYS-9: Session & room clock
  "s4:session-paused-non-atomic-and-room",
  // SYS-10: OBC & audio integrity
  "s4:obc-adapter-and-speech-catch",
  // SYS-11: Wheel & hub parity
  "s1:a320-prepareflight-final-stand",
  "s1:a320-wheel-missing-items",
  "s1:a320-u-key-easy-takeoff",
  "s2:spacewheel-hides-lander-endurance",
  // SYS-12: TARS 100% coverage
  "sys12:tars-missing:ac-a320-easy-to",
  "sys12:tars-missing:ac-a320-ground",
  "sys12:tars-missing:sc-recover-rcs",
  "sys12:tars-missing:sc-docking-ring",
  "s5:tars-missing-a320-and-space-tools",
] as const;

describe("Unified Simulation Systems Graph (Step S0)", () => {
  test("100% grounded in real source files and code anchors", async () => {
    const issues = await groundSimGraph(CURRENT_SIM_GRAPH);
    expect(issues).toEqual([]);
  });

  test("SYS-1: zero dangling references or duplicate IDs", () => {
    const report = verifySimGraph(CURRENT_SIM_GRAPH);
    expect(report.byInvariant["SYS-1:GRAPH-INTEGRITY"]).toEqual([]);
  });

  test("ratchet: zero new violations beyond 2026-12-06 baseline", () => {
    const report = verifySimGraph(CURRENT_SIM_GRAPH);
    const diff = diffSimBaseline(report, SIM_BASELINE_VIOLATION_IDS);
    expect(diff.newViolations).toEqual([]);
    expect(diff.resolvedBaselineIds).toEqual([]);
    expect(diff.stillOpenCount).toBe(SIM_BASELINE_VIOLATION_IDS.length);
  });

  test("exhaustive cross-domain model-checker proves S-P1..S-P6 with 0 counterexamples", () => {
    const mc = runSimModelCheck();
    expect(mc.statesExplored).toBeGreaterThan(200);
    expect(mc.counterexamples).toEqual([]);
    expect(mc.properties).toEqual({
      "S-P1": true,
      "S-P2": true,
      "S-P3": true,
      "S-P4": true,
      "S-P5": true,
      "S-P6": true,
    });
  });

  test("positive witnesses (règle 3): injected A320 release bug & room-pause bug are caught", () => {
    const b1 = runSimModelCheck({ injectReleaseBug: true });
    expect(b1.properties["S-P1"]).toBe(false);
    expect(b1.counterexamples.length).toBeGreaterThan(0);

    const b2 = runSimModelCheck({ injectRoomPauseBug: true });
    expect(b2.properties["S-P5"]).toBe(false);
    expect(b2.counterexamples.length).toBeGreaterThan(0);
  });
});
