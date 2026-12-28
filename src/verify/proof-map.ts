// The proofs' map (CLAUDE.md « 100 % des systèmes du jeu cartographiés et prouvés » — 9 Dec 2026): every source file of src/ says
// what proves it, so that « not proved » is a list, dated and held to a ratchet, not a silence. A file is, in this order:
//   explorer — one of the explorers' guards takes it (src/verify/explorers.ts): its behaviour explored on the real code;
//   unit     — a unit test imports it directly (tests/**/*.test.ts, not the e2e's);
//   then the first entry below whose prefix it starts with (the longest prefix wins):
//   e2e       — the real page drives it (rendering passes, workers, the consoles' drawings, the page's own plumbing): the e2e named;
//   data      — tables and strings, loaded whole by the unit test named (the French texts);
//   inventory — the proofs' own inventories, run by check:proofs;
//   debt      — logic no test exercises on its own: dated, the reason said, the explorer or test that will take it named. The
//               files in debt may only decrease (DEBT_FILES, a ratchet: tests/verify-proof-map.test.ts).
// Measured beside it: the lines the explorers execute (scripts/explore.ts --coverage → docs/progress/verification/
// explore-coverage.json), shown by the dashboard's Proofs view.

export type ProofKind = "explorer" | "unit" | "e2e" | "data" | "inventory" | "debt";

export interface ProofEntry {
  prefix: string;
  kind: Exclude<ProofKind, "explorer" | "unit">;
  /** the files that prove it: e2e test names (tests/e2e/<name>.e2e.test.ts), unit tests or scripts (paths) */
  by: string[];
  why: string;
  /** a debt's date (UTC day) */
  since?: string;
  /** a debt's way out: the explorer or test to write */
  next?: string;
}

const RENDER_E2E = [
  "terrain-raster",
  "earth-surface",
  "cloud-layers-air",
  "mirage-tables",
  "refraction-wgs84",
  "forest-aaa",
  "giant-lightning",
];

export const PROOF_MAP: ProofEntry[] = [
  // ---- the real page: rendering, workers, consoles' drawings, plumbing
  {
    prefix: "src/load/trace-boot.ts",
    kind: "e2e",
    by: ["loads-debug"],
    why: "the loads' trace wired at the page's start (fetch, workers): the debugger e2e reads every lane filled by the boot's works",
  },
  {
    prefix: "src/system/",
    kind: "e2e",
    by: [...RENDER_E2E, "scripts/check-wgsl.ts"],
    why: "the renderer's passes, layouts and workers: their shaders compiled in Chrome (check-wgsl), their pictures by the render e2e",
  },
  {
    prefix: "src/gis/",
    kind: "e2e",
    by: ["gis-viewer", "gis-formats", "gis-models", "gis-import"],
    why: "the GIS viewer and its imports, in the page",
  },
  {
    prefix: "src/crew/",
    kind: "e2e",
    by: ["crew", "crew-3d", "crew-stations", "crew-tablets", "crew-lvlh"],
    why: "the crew's console drawn and driven in the page (its executor's side: the crew explorer)",
  },
  {
    prefix: "src/telescope/",
    kind: "e2e",
    by: ["telescope-aaa-ui", "telescope-deepsky", "telescope-all-services"],
    why: "the telescope's eyepiece, its deep sky and services",
  },
  {
    prefix: "src/studio/",
    kind: "e2e",
    by: ["studio-rv0", "studio-rv2", "studio-rv7", "studio-rv8", "studio-free-camera"],
    why: "the Studio's films rendered in the page",
  },
  {
    prefix: "src/traffic/",
    kind: "e2e",
    by: ["traffic-lamps", "traffic-trails", "airport-experience"],
    why: "the real traffic's drawing and its airport experience",
  },
  { prefix: "src/vegetation/", kind: "e2e", by: ["forest-aaa", "tree-impostors"], why: "the trees' assets loaded and drawn" },
  { prefix: "src/intro/", kind: "e2e", by: ["intro"], why: "the cold start's intro" },
  { prefix: "src/eclipse/", kind: "e2e", by: ["eclipses", "lunar-eclipse-ring"], why: "the eclipses found and shown" },
  { prefix: "src/world/", kind: "e2e", by: ["airport-lights", "j7-approach-ground"], why: "the runways and fields drawn" },
  { prefix: "src/obc/", kind: "e2e", by: ["obc"], why: "the on-board computer's console" },
  {
    prefix: "src/obc/isolation",
    kind: "e2e",
    by: ["coi-workers", "tests/obc-isolation.test.ts"],
    why: "the page isolated by its Service Worker alone, its workers with it; the headers as the cookie says, on every server",
  },
  {
    prefix: "src/obc/disk",
    kind: "e2e",
    by: ["obc-disk", "tests/obc-disk-plan.test.ts"],
    why: "a real player's 0.2.0 disk found whole, moved to OPFS, its old copy cleared at the second start; one tab; a cut-off copy",
  },
  {
    prefix: "src/obc/kernel-module.ts",
    kind: "e2e",
    by: ["obc-disk"],
    why: "the kernel's module fetched when the computer opens, and as the worker that moves the disk",
  },
  { prefix: "src/ai/", kind: "e2e", by: ["tars", "tars-agent"], why: "TARS's commands and tool groups, in the page" },
  {
    prefix: "src/bench/",
    kind: "e2e",
    by: ["kerr-bench", "gpu-startup"],
    why: "the Kerr Bench run in the page (its screen, the environments placed and played, the costs, Apply); the machine's figures read at start",
  },
  { prefix: "src/pwa", kind: "e2e", by: ["pwa", "pwa-update"], why: "the installed app and its updates" },
  { prefix: "src/sw.ts", kind: "e2e", by: ["pwa", "earth-cache-sw-witness"], why: "the service worker" },
  { prefix: "src/net-install.ts", kind: "e2e", by: ["pwa"], why: "the network install" },
  { prefix: "src/jitter/", kind: "e2e", by: ["gpu-startup"], why: "the frame pacing probe" },
  { prefix: "src/automation.ts", kind: "e2e", by: ["bh-api"], why: "__bh: every member exercised by bh-api (docs/BH-API.md)" },
  { prefix: "src/boot-timeline.ts", kind: "e2e", by: ["gpu-startup"], why: "the boot's timeline" },
  { prefix: "src/urlstate.ts", kind: "e2e", by: ["title"], why: "the scene in the address" },
  { prefix: "src/debug.ts", kind: "e2e", by: ["bh-api"], why: "the debug hooks" },
  { prefix: "src/take.ts", kind: "e2e", by: ["studio-rv0"], why: "a take recorded" },
  { prefix: "src/perf.ts", kind: "e2e", by: ["gpu-startup"], why: "the frame figures" },
  { prefix: "src/frame-probes.ts", kind: "e2e", by: ["gpu-startup"], why: "the frame probes" },
  { prefix: "src/util/now.ts", kind: "e2e", by: ["gpu-startup"], why: "the page's clock source" },
  { prefix: "src/sky.ts", kind: "e2e", by: ["sky-open", "twilight-sky"], why: "the sky drawn" },
  { prefix: "src/jwst.ts", kind: "e2e", by: ["lagrange-jwst"], why: "the JWST at L2" },
  {
    prefix: "src/soho/renderer.ts",
    kind: "e2e",
    by: ["soho", "scripts/check-wgsl.ts"],
    why: "SOHO drawn: its mesh, its shadow, its parts",
  },
  { prefix: "src/edmunds-clouds.ts", kind: "e2e", by: ["edmunds"], why: "AAA volumetric 3D weather clouds, rain shafts & fog on Edmunds" },
  { prefix: "src/station.ts", kind: "e2e", by: ["dock-undock", "iss-cameras"], why: "the station drawn and docked to" },
  { prefix: "src/endurance.ts", kind: "e2e", by: ["dock-undock"], why: "the Endurance drawn and docked to" },
  { prefix: "src/holefleet.ts", kind: "e2e", by: ["gargantua-ground"], why: "the fleet around Gargantua" },
  { prefix: "src/forest-shader.ts", kind: "e2e", by: ["forest-aaa", "scripts/check-wgsl.ts"], why: "the forest's shader" },
  { prefix: "src/readouts.ts", kind: "e2e", by: ["title-plane"], why: "the HUD's readouts" },
  // ---- tables and strings
  {
    prefix: "src/i18n/",
    kind: "data",
    by: ["tests/i18n.test.ts"],
    why: "the French texts: every key present, loaded whole by the i18n test",
  },
  {
    prefix: "src/shuttle/ascent-data.ts",
    kind: "data",
    by: ["tests/shuttle-ascent.test.ts"],
    why: "the boosters' thrust, the stack's drag and the first stage's path, generated: flown against NASA's reference ascent, instant by instant",
  },
  {
    prefix: "src/shuttle/aero-data.ts",
    kind: "data",
    by: ["tests/shuttle-aero.test.ts"],
    why: "the orbiter's aerodynamic tables, generated: read back at NASA's measured points, then its figures (Mach 0.3 to 25)",
  },
  // ---- the proofs' own inventories
  { prefix: "src/sim/graph/", kind: "inventory", by: ["scripts/check-proofs.ts"], why: "the simulation graph's schema" },
  { prefix: "src/systems/graph/", kind: "inventory", by: ["scripts/check-proofs.ts"], why: "the pillars' manifests" },
  {
    prefix: "src/load/graph/",
    kind: "inventory",
    by: ["scripts/load-graph.ts", "tests/load-graph.test.ts"],
    why: "the loadings' graph (docs/lore/PLAN-VERIFICATION-CHARGEMENTS.md VC3): its rules' witnesses in the test, the live code by the script",
  },
  // ---- debts: logic without a test of its own (9 Dec 2026)
  {
    prefix: "src/crew/commands.ts",
    kind: "debt",
    by: [],
    since: "2026-12-09",
    why: "the console builds each tool's form from its schema: never checked that every value a form offers is one the executor accepts",
    next: "a console ↔ executor parity explorer (a DOM stand-in, as ui-escape's): every field, every value, against net/crewcmd.ts checkArgs",
  },
  {
    prefix: "src/crew/command.ts",
    kind: "debt",
    by: [],
    since: "2026-12-09",
    why: "the Commande view's pages (wheel, settings, fleet) run the crew's acts: only seen through the crew e2e",
    next: "the same parity explorer, its wheel and settings pages",
  },
  {
    prefix: "src/studio/rec-session.ts",
    kind: "debt",
    by: [],
    since: "2026-12-09",
    why: "a recording begun, stopped, filmed: its states only through the Studio e2e",
    next: "a recording explorer: rec, stop, play, a film over it, in every order",
  },
  {
    prefix: "src/studio/film-clock.ts",
    kind: "debt",
    by: [],
    since: "2026-12-09",
    why: "the film's clock (the game held, stepped by 1/fps): only through the Studio e2e",
    next: "the recording explorer's film steps",
  },

  {
    prefix: "src/sim.ts",
    kind: "debt",
    by: [],
    since: "2026-12-09",
    why: "the simulation's step: through the explorers' worlds only indirectly",
    next: "a unit test of its step",
  },
];

/** The files in debt, at most (a ratchet: it may go down, never up — tests/verify-proof-map.test.ts). 9 Dec 2026: 8, then 6
 *  (clock.ts and capsule-triangle.ts given their unit tests the same day); 13 Dec 2026: 5 (telescope/controller.ts covered by
 *  tests/telescope-deepsky.test.ts). */
export const DEBT_FILES = 5;

/** The entry a file falls in: the longest prefix it starts with. */
export function entryOf(file: string, map: readonly ProofEntry[] = PROOF_MAP): ProofEntry | null {
  let best: ProofEntry | null = null;
  for (const e of map) if (file.startsWith(e.prefix) && (!best || e.prefix.length > best.prefix.length)) best = e;
  return best;
}

export interface Classified {
  file: string;
  kind: ProofKind;
  /** what proves it: the explorers, the unit tests, or the entry's files */
  by: string[];
  entry?: ProofEntry;
}

/** Every file classified: an explorer's guard, a unit test's import, else its entry (null: not in the map — a test fails). */
export function classify(
  files: readonly string[],
  explorersOf: (file: string) => string[],
  unitTestsOf: (file: string) => string[],
  map: readonly ProofEntry[] = PROOF_MAP,
): (Classified | { file: string; kind: null })[] {
  return files.map((file) => {
    const ex = explorersOf(file);
    if (ex.length) return { file, kind: "explorer" as const, by: ex };
    const ut = unitTestsOf(file);
    if (ut.length) return { file, kind: "unit" as const, by: ut };
    const e = entryOf(file, map);
    return e ? { file, kind: e.kind, by: e.by, entry: e } : { file, kind: null };
  });
}
