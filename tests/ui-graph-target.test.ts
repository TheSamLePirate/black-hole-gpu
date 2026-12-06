import { describe, expect, test } from "bun:test";
import { modelCheckTargetUi } from "../src/ui/graph/model-check.ts";
import { TARGET_UI_GRAPH } from "../src/ui/graph/target.ts";
import { verifyUiGraph } from "../src/ui/graph/verify.ts";

describe("Étape 3 — Preuve formelle de la réorganisation UI (TARGET_UI_GRAPH)", () => {
  test("passes ALL 11 invariants (INV-1..INV-11) with ZERO violations", () => {
    const report = verifyUiGraph(TARGET_UI_GRAPH, {
      zScale: "target",
      requireInvariantAnchors: ["tb-time", "tb-camera"],
    });
    expect(report.violations).toEqual([]);
  });

  test("exhaustive finite state-space model check proves P1..P5 with ZERO counterexamples", () => {
    const mc = modelCheckTargetUi(TARGET_UI_GRAPH);
    expect(mc.statesExplored).toBeGreaterThan(500);
    expect(mc.transitionsExplored).toBeGreaterThan(2000);
    expect(mc.properties).toEqual({
      safetySingleScreen: true,
      safetyZOrder: true,
      safetyInvariantBar: true,
      symmetryEscapeBack: true,
      livenessNoDeadEnd: true,
    });
    expect(mc.counterexamples).toEqual([]);
  });

  test("positive witness (règle 3): hiding Camera in one mode fails INV-11 and P3", () => {
    const broken = {
      ...TARGET_UI_GRAPH,
      topbar: TARGET_UI_GRAPH.topbar.map((t) =>
        t.id === "tb-camera" ? { ...t, shownInModes: t.shownInModes.filter((m) => m !== "studio") } : t,
      ),
    };
    const report = verifyUiGraph(broken, {
      zScale: "target",
      requireInvariantAnchors: ["tb-time", "tb-camera"],
    });
    expect(report.byInvariant["INV-11:TOPBAR-INVARIANT-ANCHORS"].length).toBe(1);
    const mc = modelCheckTargetUi(broken);
    expect(mc.properties.safetyInvariantBar).toBe(false);
    expect(mc.counterexamples.length).toBeGreaterThan(0);
  });
});
