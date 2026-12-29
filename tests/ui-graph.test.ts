import { describe, expect, test } from "bun:test";
import { CURRENT_UI_GRAPH } from "../src/ui/graph/current.ts";
import { groundUiGraph } from "../src/ui/graph/grounding.ts";
import type { UiGraph } from "../src/ui/graph/schema.ts";
import { diffAgainstBaseline, toMermaid, verifyUiGraph } from "../src/ui/graph/verify.ts";

// Ratchet: the formal UI/UX invariants (INV-1..INV-15) at zero violations, but the one below.
// Any regression on layout collisions, topbar budget, user control, or stateDeps fails immediately.
// (9 Dec 2026, V10 lot 5: the top bar measured in the real page — tests/e2e/topbar-map.e2e.test.ts — declared whole: its ship
//  groups, the flight HUD's 13 pieces, were not in the graph, which counted the ship's bar without them. Measured, the bar
//  exceeds INV-13's budget of 14 in the ship mode (26 declared, 21 shown at 1440 px) and the free camera (15). Not hidden: open
//  findings for the top bar's reorganisation, Sam's questions — docs/PLAN-VERIFICATION-REELLE.md §5 terdecies lot 5.)
// (9 Dec 2026, PLAN-MENU-HAUT MH3, Sam's M2: the world's and the picture's entries in Monde ▾ and Image ▾ — the free camera's
//  bar down to 8, its baseline entry gone. The ship's, 20 with the flight HUD's pieces, waits for MH4: its group by craft.)
// (9 Dec 2026, MH4, Sam's M1: one group per craft, INV-13 counted per craft — the clocks are readings, the time's group its
//  elements —: 15/14 for the Ranger, the F-35 and the A320 alike. One over: the future path (⇧Y) and the HUD's density have
//  no place in M2's skeleton yet — Sam's question, not hidden.)
const BASELINE_VIOLATION_IDS = ["inv13:topbar-overloaded:ship"] as const;

describe("UI Reference Graph — current baseline", () => {
  test("100% grounded in real source files, DOM anchors, __bh & TARS", async () => {
    const issues = await groundUiGraph(CURRENT_UI_GRAPH);
    expect(issues).toEqual([]);
  });

  // (EW4, 16 Dec 2026 — R1c: the Labo's ⋯ menu as panel.ts draws it, its machine sheet's __bh and TARS ways. Negative witness: the
  //  graph as it is, grounded above; positive: each defect injected is seen)
  // Each witness grounds the whole graph again (≈ 1 s apiece on a quiet Mac): a loaded machine passes the default 5 s.
  test("R1c witnesses: the Labo's ⋯ item dropped, its __bh path or TARS tool renamed — each seen", async () => {
    const withMore = (f: (m: UiGraph["menus"][number]) => UiGraph["menus"][number]): UiGraph => ({
      ...CURRENT_UI_GRAPH,
      menus: CURRENT_UI_GRAPH.menus.map((m) => (m.id === "lab:more" ? f(m) : m)),
    });
    const kinds = async (g: UiGraph) => (await groundUiGraph(g)).map((i) => `${i.kind} ${i.subject}`);
    expect(await kinds(withMore((m) => ({ ...m, items: m.items.filter((i) => i !== "machine-sheet") })))).toContain(
      "lab-menu-mismatch lab:more",
    );
    expect(
      await kinds(
        withMore((m) => ({ ...m, automation: { "machine-sheet": { bh: "__bh.machine.measureSheetX", tars: "machine_sheet" } } })),
      ),
    ).toContain("missing-bh-root lab:more:machine-sheet");
    expect(
      await kinds(
        withMore((m) => ({ ...m, automation: { "machine-sheet": { bh: "__bh.machine.measureSheet", tars: "machine_sheets" } } })),
      ),
    ).toContain("missing-tars-tool lab:more:machine-sheet");
  }, 30_000);

  // (B4/C1, 16 Dec 2026 — R1d: a surface's own actions — the calibration's Stop in the compile meter, the Labo's « Loads » reading —,
  //  each with its control in its file, its __bh path and its TARS tool. Negative witness: the graph as is, grounded above; positive:
  //  each defect injected is seen)
  test("R1d witnesses: the calibration's Stop control, its __bh path, its TARS tool or action word renamed — each seen", async () => {
    const withNotice = (actions: Record<string, { bh: string | null; tars: string | null }>): UiGraph => ({
      ...CURRENT_UI_GRAPH,
      surfaces: CURRENT_UI_GRAPH.surfaces.map((s) => (s.id === "calibration-notice" ? { ...s, actions } : s)),
    });
    const kinds = async (g: UiGraph) => (await groundUiGraph(g)).map((i) => `${i.kind} ${i.subject}`);
    const ok = { bh: "__bh.loads.calibrationStop", tars: "loads stop_calibration" };
    expect(CURRENT_UI_GRAPH.surfaces.find((s) => s.id === "calibration-notice")?.actions).toEqual({ stop: ok });
    expect(await kinds(withNotice({ halt: ok }))).toContain("missing-anchor calibration-notice:halt");
    expect(await kinds(withNotice({ stop: { ...ok, bh: "__bh.loads.calibrationStopX" } }))).toContain(
      "missing-bh-root calibration-notice:stop",
    );
    expect(await kinds(withNotice({ stop: { ...ok, tars: "loading stop_calibration" } }))).toContain(
      "missing-tars-tool calibration-notice:stop",
    );
    expect(await kinds(withNotice({ stop: { ...ok, tars: "loads stop_calibrationX" } }))).toContain(
      "missing-tars-tool calibration-notice:stop",
    );
  }, 30_000);

  test("INV-1: zero dangling references or duplicate IDs", () => {
    const report = verifyUiGraph(CURRENT_UI_GRAPH);
    expect(report.byInvariant["INV-1:GRAPH-INTEGRITY"]).toEqual([]);
  });

  test("ratchet: zero new violations beyond documented 2026-12-06 baseline", () => {
    const report = verifyUiGraph(CURRENT_UI_GRAPH);
    const diff = diffAgainstBaseline(report, BASELINE_VIOLATION_IDS);
    expect(diff.newViolations).toEqual([]);
    expect(diff.resolvedBaselineIds).toEqual([]);
    expect(diff.stillOpenCount).toBe(BASELINE_VIOLATION_IDS.length);
  });

  test("exports valid Mermaid flowchart", () => {
    const mmd = toMermaid(CURRENT_UI_GRAPH);
    expect(mmd.startsWith("flowchart LR\n")).toBe(true);
    expect(mmd).toContain("title <-->");
  });
});

// Negative witness (règle 3): a clean minimal UI graph passes all 10 invariants with 0 violations.
function cleanGraph(): UiGraph {
  return {
    version: "clean-witness",
    capturedAt: "2026-12-06",
    taxonomies: {
      title: ["foot", "ship", "free"],
      pause: ["foot", "ship", "free"],
      topbar: ["foot", "ship", "free"],
      implicit: [],
    },
    bodyFlags: [],
    menus: [],
    surfaces: [
      {
        id: "title",
        label: "Title",
        file: "src/ui/title/title.ts",
        domAnchor: "tt-root",
        kind: "fullscreen",
        screenZone: "fullscreen",
        zIndex: 50,
        expectedTier: "modal",
        windowing: {
          draggable: false,
          resizable: "none",
          implementation: "none",
          persistence: "none",
          reclampOnResize: false,
          bringToFront: false,
        },
        escape: "stack",
        modesAllowed: "all",
        userFacing: true,
        automation: { bh: "__bh.menu.title", tars: "interface.open:title" },
      },
      {
        id: "tool-a",
        label: "Tool A",
        file: "src/ui/gis-panel.ts",
        domAnchor: "gis-panel",
        kind: "window",
        screenZone: "top-right",
        zIndex: 40,
        expectedTier: "popover",
        windowing: {
          draggable: true,
          resizable: "8-edge",
          implementation: "obc",
          persistence: "store",
          reclampOnResize: true,
          bringToFront: true,
        },
        escape: "stack",
        modesAllowed: ["free"],
        userFacing: true,
        automation: { bh: "__bh.gis", tars: "gis" },
      },
    ],
    topbar: [
      {
        id: "tb-tool-a",
        domId: "btn-gis",
        label: "Tool A",
        slot: "free",
        shownInModes: ["free"],
        semanticModes: ["free"],
        opensSurface: "tool-a",
        automation: { bh: "__bh.gis", tars: "gis" },
      },
    ],
    transitions: [
      { id: "t1", from: "title", to: "game", trigger: "play", triggerKind: "button", reversible: true, returnTo: "title" },
      { id: "t2", from: "game", to: "tool-a", trigger: "btn-gis", triggerKind: "button", reversible: true, returnTo: "game" },
    ],
    keyRules: [
      { id: "k1", key: "G", file: "src/main.ts", phase: "bubble", stopsPropagation: true, hasTypingGuard: true, documentedInKeymap: true },
    ],
    screenCollisions: [],
    mapEngines: [],
    wheels: [],
  };
}

describe("UI Graph Verifier — negative & positive witnesses (règle 3)", () => {
  test("negative witness: clean graph has 0 violations across all 10 invariants", () => {
    const report = verifyUiGraph(cleanGraph());
    expect(report.violations).toEqual([]);
  });

  test("positive witness: detects injected defects across invariants", () => {
    const g = cleanGraph();
    const mutated: UiGraph = {
      ...g,
      taxonomies: { ...g.taxonomies, pause: ["foot", "ship"] }, // INV-3: free missing from pause
      surfaces: [
        ...g.surfaces,
        {
          id: "bad-win",
          label: "Bad Window",
          file: "src/ui/musicpanel.ts",
          domAnchor: "music-pop",
          kind: "popover",
          screenZone: "top-right",
          zIndex: 60, // INV-4: above modal tier
          expectedTier: "popover",
          windowing: {
            draggable: true,
            resizable: "toggle",
            implementation: "tars",
            persistence: "raw-localStorage",
            reclampOnResize: false,
            bringToFront: false,
          }, // INV-5
          escape: "shadowed", // INV-6
          modesAllowed: "all",
          userFacing: true,
          automation: { bh: null, tars: null }, // INV-10
        },
      ],
      topbar: [
        ...g.topbar,
        {
          id: "tb-bad",
          domId: "btn-bad",
          label: "Bad",
          slot: "acts",
          shownInModes: ["ship", "foot", "free", "photo"],
          semanticModes: ["ship"], // INV-8
          opensSurface: "does-not-exist", // INV-1
          automation: { bh: null, tars: null },
        },
      ],
      keyRules: [
        ...g.keyRules,
        {
          id: "k-leak",
          key: "M",
          file: "src/telescope/telescope-ui.ts",
          phase: "bubble",
          stopsPropagation: false,
          hasTypingGuard: true,
          documentedInKeymap: false,
          conflict: { kind: "leaks-to-lower-layer", withId: "main", detail: "injected leak" }, // INV-7
        },
      ],
      screenCollisions: [
        { id: "col-1", zone: "top-center", mode: "all", surfaces: ["title", "tool-a"], detail: "injected collision" }, // INV-9
      ],
    };

    const report = verifyUiGraph(mutated);
    expect(report.byInvariant["INV-1:GRAPH-INTEGRITY"].length).toBeGreaterThan(0);
    expect(report.byInvariant["INV-2:REACHABILITY-AND-RETURN"].length).toBeGreaterThan(0);
    expect(report.byInvariant["INV-3:MODE-TAXONOMY"].length).toBeGreaterThan(0);
    expect(report.byInvariant["INV-4:Z-INDEX-MONOTONICITY"].length).toBeGreaterThan(0);
    expect(report.byInvariant["INV-5:WINDOWING-UNIFORMITY"].length).toBeGreaterThan(0);
    expect(report.byInvariant["INV-6:ESCAPE-STACK-SAFETY"].length).toBeGreaterThan(0);
    expect(report.byInvariant["INV-7:KEYBOARD-ISOLATION"].length).toBeGreaterThan(0);
    expect(report.byInvariant["INV-8:TOPBAR-MODE-CONSISTENCY"].length).toBeGreaterThan(0);
    expect(report.byInvariant["INV-9:SCREEN-ZONE-COLLISIONS"].length).toBeGreaterThan(0);
    expect(report.byInvariant["INV-10:AUTOMATION-COVERAGE"].length).toBeGreaterThan(0);
  });

  test("positive witness: INV-8 catches topbar/surface mode mismatch and underexposure", () => {
    const g = cleanGraph();
    const mutated: UiGraph = {
      ...g,
      topbar: [
        {
          id: "tb-tool-a",
          domId: "btn-gis",
          label: "Tool A",
          slot: "free",
          shownInModes: ["free", "ship"], // tool-a is restricted to ["free"]!
          semanticModes: ["free", "ship", "foot"], // missing "foot" -> underexposed
          opensSurface: "tool-a",
          automation: { bh: "__bh.gis", tars: "gis" },
        },
      ],
    };
    const report = verifyUiGraph(mutated);
    const ids = report.byInvariant["INV-8:TOPBAR-MODE-CONSISTENCY"].map((v) => v.id);
    expect(ids).toContain("inv8:topbar-surface-mode-mismatch:tb-tool-a");
    expect(ids).toContain("inv8:topbar-underexposed:tb-tool-a");
  });

  test("positive witness: INV-12 catches empty appearCondition and draggable surface outside wm-grid", () => {
    const g = cleanGraph();
    const mutated: UiGraph = {
      ...g,
      surfaces: g.surfaces.map((s) =>
        s.id === "tool-a"
          ? {
              ...s,
              layout: {
                sizePolicy: "resizable",
                appearCondition: "   ", // INV-12 empty
                windowGrid: "safe-hud", // INV-12 draggable outside wm-grid
              },
            }
          : s,
      ),
    };
    const report = verifyUiGraph(mutated);
    const ids = report.byInvariant["INV-12:SCREEN-LAYOUT-AND-GRID"].map((v) => v.id);
    expect(ids).toContain("inv12:empty-appear-condition:tool-a");
    expect(ids).toContain("inv12:draggable-outside-wm-grid:tool-a");
  });

  test("positive witness: computed INV-9 automatically detects fixed-zone overlap without manual screenCollisions", () => {
    const g = cleanGraph();
    const fixed = {
      draggable: false,
      resizable: "none" as const,
      implementation: "none" as const,
      persistence: "none" as const,
      reclampOnResize: false,
      bringToFront: false,
    };
    const mutated: UiGraph = {
      ...g,
      surfaces: [
        ...g.surfaces,
        {
          id: "hud-a",
          label: "HUD A",
          file: "src/main.ts",
          domAnchor: "hud-a",
          kind: "hud",
          screenZone: "top-left",
          zIndex: 10,
          expectedTier: "chrome",
          windowing: fixed,
          escape: "n/a",
          modesAllowed: "all",
          userFacing: false,
          passiveChrome: true,
          automation: { bh: null, tars: null },
        },
        {
          id: "hud-b",
          label: "HUD B",
          file: "src/main.ts",
          domAnchor: "hud-b",
          kind: "hud",
          screenZone: "top-left",
          zIndex: 12,
          expectedTier: "chrome",
          windowing: fixed,
          escape: "n/a",
          modesAllowed: "all",
          userFacing: false,
          passiveChrome: true,
          automation: { bh: null, tars: null },
        },
      ],
    };
    const report = verifyUiGraph(mutated);
    expect(report.byInvariant["INV-9:SCREEN-ZONE-COLLISIONS"].map((v) => v.id)).toContain("inv9:zone-overlap:top-left");
    expect(report.byInvariant["INV-14:USER-CONTROL-AND-COLLAPSIBILITY"].map((v) => v.id)).toContain("inv14:no-user-control:hud-a");
  });
});
