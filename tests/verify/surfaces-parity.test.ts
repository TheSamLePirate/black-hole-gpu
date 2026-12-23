import { describe, expect, test } from "bun:test";
import { PANELS } from "../../src/ai/game-tools";
import { SCHEMA_BY_KEY } from "../../src/ui/schema";

// The interface's surfaces against TARS's ways to them (docs/PLAN-VERIFICATION-REELLE.md V9; CLAUDE.md: every action reachable
// consistently through the UI, `__bh` and TARS). The surfaces are those MEASURED in the real page (`ui-explore`'s probes,
// docs/progress/verification/ui-explore.json: each opened by `__bh.ui`, closed by Escape and by its action); TARS's ways are its
// tools' own declarations: `interface.open`'s PANELS, the camera tool's `telescope` and `replay`, a setting of the schema.
//   SURF-1  every surface measured is reachable by TARS — by a panel it opens, a camera order, or the setting that shows it — or
//           is declared out of its reach with the reason;
//   SURF-2  each declared way exists in TARS's tools (a panel in PANELS, a setting in the schema);
//   SURF-3  every panel TARS opens is a surface measured, or declared as what it is (a screen, a mode, a map's tab).
// (The keys: TARS's `press_key` catalogue and the keyboard's bindings are both KEYMAP — ai/game-tools.ts keyCatalog,
// input/keymap.ts BINDINGS —, and the keyboard, the pads and TARS's `key` run one table, main.ts `keyActions:
// Record<KeyAction, …>`: equal by construction, which the type checker holds — nothing for a test to learn.)

type Way =
  | { panel: (typeof PANELS)[number] }
  | { camera: "telescope" | "replay" }
  | { setting: string }
  /** the interface tool's own parameter (its `map`: the full-screen map and its tabs) */
  | { interface: "map" }
  | { out: string };

/** Each measured surface's way for TARS. */
export const TARS_WAY: Record<string, Way> = {
  atlas: { panel: "atlas" },
  "camera-panel": { panel: "camera" },
  "challenge-panel": { panel: "challenges" },
  "controls-screen": { panel: "controls" },
  eclipses: { panel: "eclipses" },
  "fleet-panel": { panel: "fleet" },
  "flight-hub": { panel: "flighthub" },
  "flight-school": { panel: "school" },
  gametools: { panel: "gametools" },
  "gis-panel": { panel: "gis" },
  "help-shortcuts": { panel: "help" },
  "hud-details": { panel: "hud" },
  "map-view": { interface: "map" },
  "loads-debug": { panel: "loads" },
  "lab-panel": {
    out: "the Lab, an expert's panel: TARS sets each of its settings by set_settings (tests/verify/settings-parity.test.ts) without opening it",
  },
  "mission-editor": { panel: "missioneditor" },
  "mission-select": { panel: "missions" },
  "multi-exposure": { panel: "multiexposure" },
  "music-panel": { panel: "music" },
  "sound-panel": { panel: "sound" },
  "net-panel": { panel: "net" },
  "obc-console": { panel: "obc" },
  "observe-panel": { panel: "observe" },
  "pads-screen": { panel: "pads" },
  pause: { panel: "pause" },
  "photo-mode": { panel: "photo" },
  "place-panel": { panel: "place" },
  "player-settings": { panel: "settings" },
  "radial-wheel": { panel: "wheel" },
  "render-dialog": { panel: "render" },
  "replay-bar": { camera: "replay" },
  "route-panel": { panel: "route" },
  scenes: { panel: "scenes" },
  "sky-events": { panel: "skyevents" },
  "sky-panel": { panel: "sky" },
  "space-challenges": { panel: "spacechallenges" },
  "space-missions": { panel: "spacemissions" },
  "tars-panel": { panel: "tars" },
  "telescope-ui": { camera: "telescope" },
  "time-panel": { panel: "time" },
  "views-exception": { panel: "views" },
  "visual-assist": { setting: "visualAssist" },
  "weather-panel": { panel: "weather" },
};

/** TARS's panels that are not one of the measured surfaces: what each is. */
const NOT_A_SURFACE: Record<string, string> = {
  planner: "the flight computer's MISSION tab over the map (the map's own, not a registered surface)",
  title: "the title screen (the game's front, not an in-game surface)",
};

const measured: string[] = (await Bun.file(`${import.meta.dir}/../../docs/progress/verification/ui-explore.json`).json()).probes.map(
  (p: { id: string }) => p.id,
);
// (the camera tool's own parameters, read from its declaration — not assumed)
const gameTools = await Bun.file(`${import.meta.dir}/../../src/ai/game-tools.ts`).text();
const cameraParams = new Set([...gameTools.matchAll(/^\s{8}(telescope|replay):\s*\{/gm)].map((m) => m[1]!));
// (the interface tool's map and its tabs — the four the page has, the tactical one among them since V10 lot 11)
const interfaceMap = /^\s{8}map:\s*\{\s*type:\s*"boolean"/m.test(gameTools) && /mapTab:[^\n]*"tac"/.test(gameTools);

function judge(ways: Record<string, Way>, panels: readonly string[]) {
  const v: string[] = [];
  for (const id of measured) {
    const w = ways[id];
    if (!w) {
      v.push(`SURF-1 ${id}: measured in the page, no way for TARS declared`);
      continue;
    }
    if ("panel" in w && !panels.includes(w.panel)) v.push(`SURF-2 ${id}: panel « ${w.panel} » not in TARS's interface.open`);
    if ("camera" in w && !cameraParams.has(w.camera)) v.push(`SURF-2 ${id}: the camera tool has no « ${w.camera} »`);
    if ("setting" in w && !SCHEMA_BY_KEY.has(w.setting as never)) v.push(`SURF-2 ${id}: setting « ${w.setting} » not in the schema`);
    if ("interface" in w && !interfaceMap) v.push(`SURF-2 ${id}: the interface tool has no map with its four tabs`);
  }
  const reached = new Set(Object.values(ways).flatMap((w) => ("panel" in w ? [w.panel] : [])));
  for (const p of panels) if (!reached.has(p as never) && !NOT_A_SURFACE[p]) v.push(`SURF-3 « ${p} »: TARS opens it, no surface measured`);
  for (const id of Object.keys(ways)) if (!measured.includes(id)) v.push(`SURF-1 ${id}: declared, not measured (renamed?)`);
  return v;
}

describe("the interface's surfaces, each reachable by TARS (V9)", () => {
  test("every surface measured in the real page has its way for TARS, and every TARS panel is a surface (SURF-1..3)", () => {
    console.log(`  ${measured.length} surfaces measured, ${PANELS.length} TARS panels, camera ways ${[...cameraParams].join(", ")}`);
    expect(judge(TARS_WAY, PANELS)).toEqual([]);
  });

  test("positive witness: a surface with no way, a way to a panel TARS lacks, are caught", () => {
    const { "fleet-panel": _, ...missing } = TARS_WAY;
    expect(judge(missing, PANELS).some((x) => x.startsWith("SURF-1 fleet-panel"))).toBe(true);
    expect(
      judge(
        TARS_WAY,
        PANELS.filter((p) => p !== "gis"),
      ).some((x) => x.startsWith("SURF-2 gis-panel")),
    ).toBe(true);
  });
});
