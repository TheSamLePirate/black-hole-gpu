import { describe, expect, test } from "bun:test";
import { CURRENT_UI_GRAPH } from "../src/ui/graph/current.ts";
import { groundUiGraph } from "../src/ui/graph/grounding.ts";
import type { UiGraph } from "../src/ui/graph/schema.ts";
import { diffAgainstBaseline, toMermaid, verifyUiGraph } from "../src/ui/graph/verify.ts";

// Ratchet: known current-state violations captured on 2026-12-06.
// - Adding a NEW violation fails tests immediately.
// - Fixing a violation requires removing its ID here, driving the count down to 0.
const BASELINE_VIOLATION_IDS = [
  // INV-2: Reachability & return
  "inv2:wheel-only-orphan:views-exception",
  "inv2:asymmetric-return:t-settings-pads",
  // INV-3: Mode taxonomy
  "inv3:pause-missing-mode:airport",
  "inv3:topbar-missing-mode:plane",
  "inv3:topbar-missing-mode:airport",
  "inv3:implicit-body-modes",
  // INV-4: Z-index monotonicity
  "inv4:z-out-of-tier:obc-console",
  "inv4:z-out-of-tier:tars-panel",
  "inv4:z-out-of-tier:gametools",
  "inv4:z-out-of-tier:music-panel",
  "inv4:z-out-of-tier:render-dialog",
  "inv4:z-out-of-tier:studio-bar",
  "inv4:z-out-of-tier:bench-screen",
  "inv4:z-out-of-tier:mission-editor-back",
  "inv4:z-out-of-tier:cockpit-tip",
  // INV-5: Windowing uniformity
  "inv5:raw-localstorage:gis-panel",
  "inv5:no-bring-to-front:gis-panel",
  "inv5:no-bring-to-front:obc-console",
  "inv5:no-reclamp:tars-panel",
  "inv5:no-bring-to-front:tars-panel",
  "inv5:no-bring-to-front:flight-hud",
  "inv5:multiple-window-impls",
  // INV-6: Escape stack safety (L0 resolved controls-screen, tars-panel, transport-menu, atlas, mission-editor, net-panel)
  "inv6:escape-missing:live-capture",
  "inv6:escape-missing:airport-ui",
  "inv6:escape-missing:telescope-ui",
  "inv6:escape-missing:bench-screen",
  // INV-7: Keyboard isolation (L0 resolved telescope-13, flighthud-del-node, missioneditor-esc, controls-rebind-esc, photo-hide)
  "inv7:shortcut-collision:key-shift-y-collision",
  // INV-8: Topbar mode consistency
  "inv8:topbar-overexposed:tb-gis-flight",
  "inv8:topbar-overexposed:tb-atlas",
  "inv8:topbar-overexposed:tb-skyevents",
  "inv8:topbar-overexposed:tb-place",
  "inv8:topbar-overexposed:tb-scenes",
  "inv8:topbar-overexposed:tb-weather",
  "inv8:topbar-overexposed:tb-eclipses",
  "inv8:topbar-overexposed:tb-sky",
  "inv8:topbar-overexposed:tb-info",
  "inv8:topbar-overexposed:tb-tools",
  "inv8:topbar-overexposed:tb-obc",
  // INV-9: Screen zone collisions
  "inv9:collision:col-top-center-compile-topbar",
  "inv9:collision:col-top-left-hud-open",
  "inv9:collision:col-top-right-tel-msn-gis",
  "inv9:collision:col-bottom-left-landed",
  "inv9:collision:col-bottom-center-tars-caption",
  // INV-10: Automation coverage — RESOLVED TO 0 BY LOT L0 (__bh.ui + TARS)!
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
});
