import { describe, expect, test } from "bun:test";
import { CURRENT_UI_GRAPH } from "../src/ui/graph/current.ts";
import { groundUiGraph } from "../src/ui/graph/grounding.ts";
import type { UiGraph } from "../src/ui/graph/schema.ts";
import { diffAgainstBaseline, toMermaid, verifyUiGraph } from "../src/ui/graph/verify.ts";

// Ratchet: ALL 79 structural violations (INV-1..8, INV-10..12) are ZERO.
// Computed UX invariants (INV-9, INV-13, INV-14, INV-15) honestly expose the 40 real UX/layout defects
// currently present in the codebase so we can burn them down to 0 without any silent regression.
const BASELINE_VIOLATION_IDS = [
  // INV-9: 6 fixed-zone overlaps (elements without a shared flex rail)
  "inv9:zone-overlap:bottom-center",
  "inv9:zone-overlap:bottom-left",
  "inv9:zone-overlap:bottom-right",
  "inv9:zone-overlap:top-center",
  "inv9:zone-overlap:top-left",
  "inv9:zone-overlap:top-right",
  // INV-13: 3 overloaded topbar modes (> 14 direct actions)
  "inv13:topbar-overloaded:foot",
  "inv13:topbar-overloaded:free",
  "inv13:topbar-overloaded:ship",
  // INV-14: 17 HUDs/overlays without declared userControl (collapsible / hideable / settingKey)
  "inv14:no-user-control:airport-caption",
  "inv14:no-user-control:character-hud",
  "inv14:no-user-control:deck-marker",
  "inv14:no-user-control:hud-details",
  "inv14:no-user-control:instructor-panel",
  "inv14:no-user-control:key-hints",
  "inv14:no-user-control:mission-caption",
  "inv14:no-user-control:mission-editor-back",
  "inv14:no-user-control:mission-hud",
  "inv14:no-user-control:net-ask",
  "inv14:no-user-control:net-badge",
  "inv14:no-user-control:scenery-hitboxes",
  "inv14:no-user-control:subtitles",
  "inv14:no-user-control:tars-display",
  "inv14:no-user-control:taxi-guide",
  "inv14:no-user-control:touch-flight",
  "inv14:no-user-control:voyage-hud",
  // INV-15: 14 surfaces missing structured stateDeps[]
  "inv15:missing-state-deps:airport-caption",
  "inv15:missing-state-deps:airport-ui",
  "inv15:missing-state-deps:cockpit-window-frame",
  "inv15:missing-state-deps:data-meter",
  "inv15:missing-state-deps:deck-marker",
  "inv15:missing-state-deps:eots-head-exit",
  "inv15:missing-state-deps:film-stack-canvas",
  "inv15:missing-state-deps:fps-meter",
  "inv15:missing-state-deps:gopro-hud",
  "inv15:missing-state-deps:licenses-credit-stack",
  "inv15:missing-state-deps:mission-caption",
  "inv15:missing-state-deps:obc-screen-capture",
  "inv15:missing-state-deps:pwa-banner",
  "inv15:missing-state-deps:touch-flight-controls",
] as const;

describe("UI Reference Graph — current baseline", () => {
  test("100% grounded in real source files, DOM anchors, __bh & TARS", async () => {
    const issues = await groundUiGraph(CURRENT_UI_GRAPH);
    expect(issues).toEqual([]);
  });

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
