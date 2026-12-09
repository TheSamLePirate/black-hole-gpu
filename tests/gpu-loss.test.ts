import { describe, expect, test } from "bun:test";
import { classifyLoss, type LossKind, lossKind, markReleased, markSimulated, recovers } from "../src/gpu-loss";

// Who lost the GPU device (src/gpu-loss.ts, PLAN-REGLAGES-MACHINES §0 ter): the page's marks decide, never the
// browser's reason. Safari (iOS 27.2) reports a real loss as "destroyed" with no message; the old rule read that as
// the page's own release and never recovered — the iPad's frozen image of 9 Dec 2026.

/** The rule before 9 Dec 2026 (renderer.ts), kept here as the witness the new one must beat. */
const oldRule = (simulated: boolean, reason: string): LossKind => (simulated ? "simulated" : reason === "destroyed" ? "released" : "lost");

describe("a GPU device's loss", () => {
  test("a loss the page did not ask for is recovered, whatever the browser's reason (positive witness: Safari)", () => {
    for (const reason of ["destroyed", "unknown", ""]) {
      expect(classifyLoss(undefined, reason)).toBe("lost");
      expect(recovers(classifyLoss(undefined, reason))).toBe(true);
    }
    // (the old rule fails exactly the iPad's case: it would leave the game on the dead device)
    expect(recovers(oldRule(false, "destroyed"))).toBe(false);
  });

  test("the page's own release is never recovered (negative witness: the page going away)", () => {
    for (const reason of ["destroyed", "unknown"]) {
      expect(classifyLoss("released", reason)).toBe("released");
      expect(recovers(classifyLoss("released", reason))).toBe(false);
    }
  });

  test("a simulated loss is told and recovered as a real one", () => {
    expect(classifyLoss("simulated", "destroyed")).toBe("simulated");
    expect(recovers("simulated")).toBe(true);
  });

  test("the marks are per device: one released, another lost by the browser", () => {
    const page = {};
    const other = {};
    const test = {};
    markReleased(page);
    markSimulated(test);
    expect(lossKind(page, "destroyed")).toBe("released");
    expect(lossKind(other, "destroyed")).toBe("lost");
    expect(lossKind(test, "destroyed")).toBe("simulated");
  });

  test("a simulated loss stays simulated when the page releases it afterwards", () => {
    const d = {};
    markSimulated(d);
    markReleased(d);
    expect(lossKind(d, "destroyed")).toBe("simulated");
  });
});
