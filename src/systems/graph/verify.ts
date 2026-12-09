/**
 * Pillars 10–15 — Exhaustive Formal Verification of Maneuvers (Approach <-> AAR both ways),
 * EVA / On-Foot Round-Trips, Tactical Maps & Radial Wheels, F-35 Avionics (22 PCD pages),
 * A320 Avionics (PFD/ND/ECAM/MCDU/FMGC/Overhead/MRTT), and Collision-Avoidance & Protections.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type ProofRef, proofRefIssues } from "../../verify/proof-ref";

export type SystemPillarId =
  | "maneuvers-graph"
  | "eva-foot-graph"
  | "maps-wheels-graph"
  | "f35-avionics-graph"
  | "a320-avionics-graph"
  | "avoidance-protections-graph";

export interface SystemViolation {
  id: string;
  invariant: string;
  message: string;
}

export interface SystemPillarReport {
  pillar: SystemPillarId;
  title: string;
  bfsStates: number;
  bfsTransitions: number;
  /** the claims an explorer proves on the real controller instead of a hand-written BFS (V10) */
  proofs?: { claim: string; ref: ProofRef; issues: string[] }[];
  violations: SystemViolation[];
  summary: Record<string, { pass: boolean; errors: number }>;
  mermaid: string;
}

function makeReader(repoRoot: string) {
  return (rel: string): string => {
    const abs = resolve(repoRoot, rel);
    return existsSync(abs) ? readFileSync(abs, "utf8") : "";
  };
}

function summarize(invs: readonly string[], violations: SystemViolation[]) {
  return Object.fromEntries(
    invs.map((inv) => {
      const errors = violations.filter((v) => v.invariant === inv).length;
      return [inv, { pass: errors === 0, errors }];
    }),
  );
}

// --------------------------------------------------------------------------- Pilier 10: Maneuvers (Approach <-> AAR both ways)
export function verifyManeuversGraph(opts: { repoRoot?: string; injectBug?: boolean } = {}): SystemPillarReport {
  const read = makeReader(opts.repoRoot ?? resolve(import.meta.dir, "../../.."));
  const invs = [
    "MAN-1:APPROACH-AAR-MUTEX",
    "MAN-2:A320-MRTT-BIDIRECTIONAL-AAR",
    "MAN-3:WHEEL-AND-MAP-APPROACH-SYNC",
    "MAN-4:BACKSPACE-RELEASES-ALL-MANEUVERS",
    "MAN-5:PROVED-BY-EXPLORERS",
  ] as const;
  const violations: SystemViolation[] = [];

  const ils = read("src/controller/ils.ts");
  const trap = read("src/controller/trap.ts");
  const aar = read("src/controller/jetmodes.ts");
  const mrtt = read("src/controller/a320tanker.ts");
  const rel = read("src/controller/release.ts");
  const appWheel = read("src/ui/approach-wheel.ts");
  const jetMap = read("src/ui/jetmap.ts");

  // (a textual guard since V2, 8 Dec 2026: each start hands the jet to the arbiter — controller/guidance.ts —; what the arbiter
  // does is proved on the real controller by tests/verify/flight-explore.test.ts, FLT-1)
  if (!ils.includes('this.takeGuidance("ils")')) {
    violations.push({
      id: "man1:ils-missing-clears",
      invariant: invs[0],
      message: 'ilsStart() must take the guidance (takeGuidance("ils")).',
    });
  }
  if (!trap.includes('this.takeGuidance("trap")')) {
    violations.push({
      id: "man1:trap-missing-clears",
      invariant: invs[0],
      message: 'trapLand() must take the guidance (takeGuidance("trap")).',
    });
  }
  if (!aar.includes('this.takeGuidance("aar")')) {
    violations.push({
      id: "man1:aar-missing-clears",
      invariant: invs[0],
      message: 'tankerStart() must take the guidance (takeGuidance("aar")) — its only caller of aarBegin, since V4.',
    });
  }
  if (!mrtt.includes('fleet.active !== "a320"') || !mrtt.includes("this.ilsOff()")) {
    violations.push({ id: "man2:mrtt-guard-clear", invariant: invs[1], message: "tankerRefuel() must guard A320 and clear ILS." });
  }
  if (!appWheel.includes("approachWheel") || !jetMap.includes("approach")) {
    violations.push({
      id: "man3:wheel-map-sync",
      invariant: invs[2],
      message: "approach-wheel.ts and jetmap.ts must ground approach sync.",
    });
  }
  // (since V4 through the arbiter's table — controller/guidance.ts releaseGuidance —; FLT-2 proves it on the real controller)
  if (!rel.includes("releaseGuidance(this)") || !rel.includes("this.modesOff()")) {
    violations.push({ id: "man4:backspace-release", invariant: invs[3], message: "release.ts must clear all maneuvers on Backspace." });
  }

  // MAN-5: the hand-written BFS (an overlap never reached, no F-35-only manoeuvre on the A320) retired at V10, 8 Dec 2026 —
  // its model fixed the answer itself; the explorer proves both on the real controller (FLT-1, FLT-3). Checked: the references.
  const FX = "tests/verify/flight-explore.test.ts";
  const FI = "src/verify/flight-invariants.ts";
  const refs: { claim: string; proof: ProofRef }[] = [
    { claim: "never two manoeuvres flown at once", proof: { test: FX, invariant: "FLT-1:ONE-GUIDANCE", definedIn: FI } },
    { claim: "no F-35-only manoeuvre on the A320", proof: { test: FX, invariant: "FLT-3:CRAFT-GUARD", definedIn: FI } },
  ];
  if (opts.injectBug) refs.push({ claim: "a claim nobody proves", proof: { test: FX, invariant: "FLT-99:NOWHERE" } });
  const proofs = refs.map(({ claim, proof }) => ({ claim, ref: proof, issues: proofRefIssues(proof, (r) => read(r) || null) }));
  for (const p of proofs)
    for (const i of p.issues) violations.push({ id: `man5:${p.ref.invariant}`, invariant: invs[4], message: `${p.claim}: ${i}` });

  return {
    pillar: "maneuvers-graph",
    title: "10. Manœuvres : Approches (ILS/Trap/STOVL) ↔ Ravitaillement (2 sens)",
    bfsStates: 0,
    bfsTransitions: 0,
    proofs,
    violations,
    summary: summarize(invs, violations),
    mermaid: [
      "flowchart LR",
      '  FREE["Vol libre (none)"] <-->|F-35 / A320| ILS["Approche ILS / RNAV"]',
      '  FREE <-->|F-35C| TRAP["Appontage porte-avions (Trap)"]',
      '  FREE <-->|F-35B| STOVL["STOVL / VTOL"]',
      '  FREE <-->|F-35 récepteur| AAR1["AAR Récepteur (tanker)"]',
      '  FREE <-->|A320 MRTT| AAR2["AAR Tanker MRTT (2 perches)"]',
      "  ILS -.->|exclusion mutuelle| AAR1",
      "  TRAP -.->|exclusion mutuelle| AAR1",
      "  ILS -.->|exclusion mutuelle| AAR2",
    ].join("\n"),
  };
}

// --------------------------------------------------------------------------- Pilier 11: EVA / On-Foot Round-Trips
export function verifyEvaFootGraph(opts: { repoRoot?: string; injectBug?: boolean } = {}): SystemPillarReport {
  const read = makeReader(opts.repoRoot ?? resolve(import.meta.dir, "../../.."));
  const invs = [
    "EVA-1:GROUNDING",
    "EVA-2:DISEMBARK-CLEARS-COCKPIT-MODES",
    "EVA-3:BOARD-CLEARS-FOOT-MODES",
    "EVA-4:AIRPORT-FOOT-EXCLUSION",
    "EVA-5:BFS-EVA-ROUNDTRIP",
  ] as const;
  const violations: SystemViolation[] = [];

  const main = read("src/main.ts");
  const ch = read("src/controller/character.ts");
  const modes = read("src/game/modes.ts");

  if (!ch.includes("disembark") || !ch.includes("board") || !modes.includes("planMode")) {
    violations.push({ id: "eva1:grounding", invariant: invs[0], message: "character.ts or modes.ts missing disembark/board/planMode." });
  }
  // (V10, 9 Dec 2026: what EVA-2/3/4 looked for in main.ts — the menu's action alone clearing the cockpit and the telescope; the
  //  pad's Y and the key went out and in without — is done by the character itself, every way, and proved on the real controller
  //  by tests/verify/eva-explore.test.ts. The page's own part — the EOTS on the gaze, the helmet's, the ISS's view — stays in its
  //  hook, camera.onEva, which the explorer proves CALLED at every way out: a textual guard of what the hook does, said as such)
  if (!main.includes("camera.onEva = ") || !main.includes("jetPcd.eots.gaze = false")) {
    violations.push({
      id: "eva2:page-hook",
      invariant: invs[1],
      message: "main.ts must set camera.onEva, letting the EOTS on the gaze go (textual: the page's part of going out).",
    });
  }
  // EVA-2…5: the claims the hand-written BFS and the textual guards made, each proved by the explorer on the real controller
  const EX = "tests/verify/eva-explore.test.ts";
  const refs: { claim: string; inv: (typeof invs)[number]; proof: ProofRef }[] = [
    { claim: "out on foot by any way, the page told and the figures let go", inv: invs[1], proof: { test: EX, invariant: "EVA-OUT" } },
    { claim: "aboard by any way, the page told and the telescope down", inv: invs[2], proof: { test: EX, invariant: "EVA-IN" } },
    { claim: "never on foot in the airport view", inv: invs[3], proof: { test: EX, invariant: "EVA-EXCLUSIVE" } },
    { claim: "the ways out and in, explored in every order", inv: invs[4], proof: { test: EX, invariant: "EVA-OUT" } },
  ];
  if (opts.injectBug) refs.push({ claim: "a claim nobody proves", inv: invs[4], proof: { test: EX, invariant: "EVA-99:NOWHERE" } });
  const proofs = refs.map(({ claim, proof }) => ({ claim, ref: proof, issues: proofRefIssues(proof, (r) => read(r) || null) }));
  refs.forEach((r, k) => {
    for (const i of proofs[k]!.issues) violations.push({ id: `eva:${r.proof.invariant}`, invariant: r.inv, message: `${r.claim}: ${i}` });
  });

  return {
    pillar: "eva-foot-graph",
    title: "11. Transition Avion / Vaisseau ↔ À pied (EVA) & Retour",
    bfsStates: 0,
    bfsTransitions: 0,
    proofs,
    violations,
    summary: summarize(invs, violations),
    mermaid: [
      "flowchart LR",
      '  SA["En vol (Avion/Vaisseau)"] <--> SL["Posé au sol"]',
      '  SL -->|disembark · coupe EOTS/aero/airport| FH["À pied près du sas"]',
      "  FH -->|board · coupe télescope/airport| SL",
      '  FH <--> FF["À pied (exploration)"]',
      '  FREE["Caméra libre (F3)"] <-->|walkHere / leaveWalk| FF',
    ].join("\n"),
  };
}

// --------------------------------------------------------------------------- Pilier 12: Maps & Radial Wheels
export function verifyMapsWheelsGraph(opts: { repoRoot?: string; injectBug?: boolean } = {}): SystemPillarReport {
  const read = makeReader(opts.repoRoot ?? resolve(import.meta.dir, "../../.."));
  const invs = [
    "MAP-1:ALL-6-MAP-ENGINES-GROUNDED",
    "MAP-2:RADIAL-WHEELS-GROUNDED",
    "MAP-3:TACTICAL-MAP-APPROACH-AND-ROUTE",
    "MAP-4:ESCAPE-AND-KEYBOARD-ISOLATION",
    "MAP-5:BFS-MAP-WHEEL-STATES",
  ] as const;
  const violations: SystemViolation[] = [];

  const mapFiles = [
    ["src/ui/jetmap.ts", "JetMap"],
    ["src/ui/map3d/map3d.ts", "Map3D"],
    ["src/ui/atlas.ts", "Atlas"],
    ["src/ui/fc/computer.ts", "FlightComputer"],
    ["src/ui/airportmap.ts", "AirportMap"],
    ["src/ui/missionmap.ts", "MissionMap"],
  ] as const;
  for (const [f, anchor] of mapFiles) {
    if (!read(f).includes(anchor)) {
      violations.push({ id: `map1:${f}`, invariant: invs[0], message: `${f} missing ${anchor}` });
    }
  }
  const wheel = read("src/ui/wheel.ts");
  const appWheel = read("src/ui/approach-wheel.ts");
  if (!wheel.includes("RadialWheel") || !appWheel.includes("approachWheel")) {
    violations.push({ id: "map2:wheels", invariant: invs[1], message: "RadialWheel or approachWheel missing." });
  }
  const jm = read("src/ui/jetmap.ts");
  if (!jm.includes("approach") || !jm.includes("route")) {
    violations.push({ id: "map3:jetmap-features", invariant: invs[2], message: "JetMap missing approach/route hooks." });
  }
  if (!wheel.includes("onEscape") && !read("src/ui/atlas.ts").includes("onEscape")) {
    violations.push({ id: "map4:escape", invariant: invs[3], message: "Map/Wheel missing onEscape registration." });
  }
  // (a textual guard, said as such: the map open does not take Backspace — it cuts every automation, everywhere — V10 lot 11)
  if (/e\.key === "Backspace"[^\n]*this\.mapView/.test(read("src/ui/flighthud.ts")))
    violations.push({ id: "map4:backspace", invariant: invs[3], message: "The map view takes Backspace from the automations' cut." });

  // MAP-5: the hand-written BFS of eight named states (« stuck » reachable only by its own injection) retired at V10 lot 11, 9 Dec
  // 2026: the maps and the wheel held to the real page — the e2e ui-explore (class contract) opens the full-screen map (now a
  // surface of __bh.ui), the wheel and the atlas by their actions, clicks each of the map's four tabs, closes each by the real
  // Escape, two surfaces at a time; its report is committed (docs/progress/verification/ui-explore.json) and read here.
  const UX = "tests/e2e/ui-explore.e2e.test.ts";
  const refs: { claim: string; inv: (typeof invs)[number]; proof: ProofRef }[] = [
    {
      claim: "the map's tab clicked is the one shown (or the 3D one where it is not available)",
      inv: invs[4],
      proof: { test: UX, invariant: "MAP-TABS" },
    },
    { claim: "from every tab, one Escape closes the map, nothing left open", inv: invs[3], proof: { test: UX, invariant: "MAP-ESCAPE" } },
    {
      claim: "the map's tactical tab reachable by TARS as by the UI",
      inv: invs[2],
      proof: { test: "tests/verify/surfaces-parity.test.ts", invariant: "SURF-2" },
    },
  ];
  if (opts.injectBug) refs.push({ claim: "a claim nobody proves", inv: invs[4], proof: { test: UX, invariant: "MAP-99:NOWHERE" } });
  const proofs = refs.map(({ claim, proof }) => ({ claim, ref: proof, issues: proofRefIssues(proof, (r) => read(r) || null) }));
  refs.forEach((r, k) => {
    for (const i of proofs[k]!.issues) violations.push({ id: `map:${r.proof.invariant}`, invariant: r.inv, message: `${r.claim}: ${i}` });
  });
  // (measured: the last run's report — each surface opened, closed by Escape and by its action; each tab)
  type Probe = { id: string; opened: boolean; closedByEscape: boolean; closedByAction: boolean; leak: string[] };
  type MapRun = { tab: string; shown: string | null; closedByEscape: boolean; leak: string[] };
  let report: { probes: Probe[]; maps?: MapRun[] } = { probes: [] };
  try {
    report = JSON.parse(read("docs/progress/verification/ui-explore.json") || "{}");
  } catch {}
  for (const id of ["map-view", "radial-wheel", "atlas"]) {
    const p = report.probes?.find((x) => x.id === id);
    if (!p || !p.opened || !p.closedByEscape || !p.closedByAction || p.leak.length)
      violations.push({
        id: `map4:measured:${id}`,
        invariant: invs[3],
        message: `${id}: not measured opened, closed by Escape and by its action`,
      });
  }
  const tabs = report.maps ?? [];
  for (const tab of ["orbit", "globe", "map", "tac"]) {
    const m = tabs.find((x) => x.tab === tab);
    if (!m || !m.closedByEscape || m.leak.length || !(m.shown === tab || m.shown === "orbit"))
      violations.push({
        id: `map5:measured:${tab}`,
        invariant: invs[4],
        message: `the map's tab ${tab}: not measured shown and closed by Escape`,
      });
  }

  return {
    pillar: "maps-wheels-graph",
    title: "12. Cartes Tactiques (6 moteurs) & Roues Radiales",
    bfsStates: 0,
    bfsTransitions: 0,
    proofs,
    violations,
    summary: summarize(invs, violations),
    mermaid: [
      "flowchart LR",
      '  GAME["Vue Jeu"] <--> JM["Map Tactique (jetmap.ts)"]',
      '  GAME <--> M3D["Map 3D (map3d.ts)"]',
      '  GAME <--> ATL["Atlas 2D (F8)"]',
      '  GAME <--> FC["Flight Computer / Tablette (M)"]',
      '  GAME <--> RW["Roue Radiale (Tab / F13) + Approches"]',
    ].join("\n"),
  };
}

// --------------------------------------------------------------------------- Pilier 13: F-35 Avionics (22 PCD pages)
export function verifyF35AvionicsGraph(opts: { repoRoot?: string; injectBug?: boolean } = {}): SystemPillarReport {
  const read = makeReader(opts.repoRoot ?? resolve(import.meta.dir, "../../.."));
  const invs = [
    "F35-1:ALL-22-PCD-PAGES-GROUNDED",
    "F35-2:WHEEL-HANDLERS-COMPLETE",
    "F35-3:EOTS-HEAD-DISPLAY-SAFETY",
    "F35-4:OBC-SCREEN-CAPTURE-ISOLATION",
    "F35-5:BFS-F35-AVIONICS-STATES",
  ] as const;
  const violations: SystemViolation[] = [];

  const pcd = read("src/f35/pcd.ts");
  const pages =
    pcd
      .match(/export type PcdPage\s*=([\s\S]*?);/)?.[1]
      ?.match(/"([^"]+)"/g)
      ?.map((s) => s.slice(1, -1)) ?? [];
  if (pages.length < 20) {
    violations.push({ id: "f35-1:pages-count", invariant: invs[0], message: `Expected >=20 PCD pages, found ${pages.length}.` });
  }
  for (const p of ["TSD", "FCR", "EOTS", "ATK", "LINK"]) {
    if (!pcd.includes(`page === "${p}"`)) {
      violations.push({ id: `f35-2:wheel:${p}`, invariant: invs[1], message: `PCD wheel() missing handler for ${p}.` });
    }
  }
  const main = read("src/main.ts");
  if (!main.includes("eots-head-exit") || !main.includes("onEscape(leaveEotsHead)")) {
    violations.push({ id: "f35-3:eots-exit", invariant: invs[2], message: "F-35 EOTS Head Display missing guaranteed exit." });
  }
  if (!read("src/obc/screen-capture.ts").includes("obc-screen-capture-badge")) {
    violations.push({ id: "f35-4:obc-capture", invariant: invs[3], message: "OBC 3D screen capture badge missing." });
  }

  // F35-5: the hand-written BFS of six named states (« trapped » reachable only by its own injection) retired at V10 lot 9, 9 Dec
  // 2026: the display explored on its real code (tests/verify/pcd-explore — the pages in every order, their keys pressed, the
  // portals, the wheel); F35-1…F35-3 refer to it too, their textual lists kept and said as such
  const PX = "tests/verify/pcd-explore.test.ts";
  const refs: { claim: string; inv: (typeof invs)[number]; proof: ProofRef }[] = [
    { claim: "every page of PCD_PAGES shown", inv: invs[0], proof: { test: PX, invariant: "PCD-PAGES" } },
    { claim: "every key listed active pressed without a throw", inv: invs[1], proof: { test: PX, invariant: "PCD-KEYS" } },
    { claim: "the EOTS on the head always let go by its page's keys", inv: invs[2], proof: { test: PX, invariant: "PCD-HEAD-EXIT" } },
    { claim: "the display's states in every order, none a trap", inv: invs[4], proof: { test: PX, invariant: "PCD-HEAD-EXIT" } },
  ];
  if (opts.injectBug) refs.push({ claim: "a claim nobody proves", inv: invs[4], proof: { test: PX, invariant: "PCD-99:NOWHERE" } });
  const proofs = refs.map(({ claim, proof }) => ({ claim, ref: proof, issues: proofRefIssues(proof, (r) => read(r) || null) }));
  refs.forEach((r, k) => {
    for (const i of proofs[k]!.issues) violations.push({ id: `f35:${r.proof.invariant}`, invariant: r.inv, message: `${r.claim}: ${i}` });
  });

  return {
    pillar: "f35-avionics-graph",
    title: "13. Avionique F-35 : 22 pages PCD, TDC, EOTS/GAZE & OBC 3D",
    bfsStates: 0,
    bfsTransitions: 0,
    proofs,
    violations,
    summary: summarize(invs, violations),
    mermaid: [
      "flowchart LR",
      '  CK["Cockpit F-35"] <--> PCD["PCD 22 pages (TSD/FCR/EOTS/ATK/RWR/DAS/OBC...)"]',
      '  PCD <-->|Esc / pastille| HMD["EOTS HMD / GAZE (molette isolée)"]',
      '  PCD <-->|Esc / release| OBC["Capture clavier OBC 3D"]',
    ].join("\n"),
  };
}

// --------------------------------------------------------------------------- Pilier 14: A320 Avionics & Cockpit
export function verifyA320AvionicsGraph(opts: { repoRoot?: string; injectBug?: boolean } = {}): SystemPillarReport {
  const read = makeReader(opts.repoRoot ?? resolve(import.meta.dir, "../../.."));
  const invs = [
    "A320-1:COCKPIT-AND-DU-GROUNDING",
    "A320-2:FMGC-MCDU-ECAM-GROUNDING",
    "A320-3:NO-F35-WEAPON-OR-EJECTION-LEAK",
    "A320-4:GROUND-PUSHBACK-AND-SERVICES",
    "A320-5:BFS-A320-FLIGHT-PHASES",
  ] as const;
  const violations: SystemViolation[] = [];

  for (const f of ["src/a320/deck.ts", "src/a320/deckctl.ts", "src/a320/deckpick.ts", "src/a320/fbw.ts", "src/a320/fadec.ts"]) {
    if (!read(f)) violations.push({ id: `a320-1:${f}`, invariant: invs[0], message: `Missing ${f}` });
  }
  for (const f of ["src/a320/mcdu/screen.ts", "src/a320/ecam-acts.ts", "src/controller/a320ap.ts"]) {
    if (!read(f)) violations.push({ id: `a320-2:${f}`, invariant: invs[1], message: `Missing ${f}` });
  }
  const eject = read("src/controller/eject.ts");
  if (!eject.includes('fleet.active !== "f35"')) {
    violations.push({ id: "a320-3:eject-guard", invariant: invs[2], message: "eject() must refuse A320." });
  }
  if (!read("src/a320/pushback.ts") || !read("src/a320/services.ts")) {
    violations.push({ id: "a320-4:ground-ops", invariant: invs[3], message: "Missing A320 pushback/services." });
  }

  // A320-3…A320-5 on the real code (V10 lot 10, 9 Dec 2026): the hand-written BFS of ten named phases (its « weapon-leak » reachable
  // only by its own injection) retired. The FMGC's phases explored frame by frame (tests/verify/a320-phases-explore — it found the
  // go-around re-run every frame with the levers left at TOGA, and a landing out of the approach phase kept on the ground); the
  // ground's tug, services and brakes (a320-ground-explore, V6); no weapon away from the A320 (combat-explore) and its ejection
  // refused (the guidance machine's edge, flight-explore). A320-1/A320-2 stay textual: the files of the deck and the MCDU exist.
  const PH = "tests/verify/a320-phases-explore.test.ts";
  const GR = "tests/verify/a320-ground-explore.test.ts";
  const refs: { claim: string; inv: (typeof invs)[number]; proof: ProofRef }[] = [
    { claim: "no weapon away from the A320", inv: invs[2], proof: { test: "tests/verify/combat-explore.test.ts", invariant: "CMB-2" } },
    {
      claim: "the A320's ejection refused (no seat)",
      inv: invs[2],
      proof: { test: "tests/verify/flight-explore.test.ts", invariant: "MCH:guidance" },
    },
    { claim: "taken back, its tug does not push on", inv: invs[3], proof: { test: GR, invariant: "GRD-1" } },
    { claim: "rolling, no ground service left on", inv: invs[3], proof: { test: GR, invariant: "GRD-2" } },
    { claim: "the parking brake or the chocks hold it", inv: invs[3], proof: { test: GR, invariant: "GRD-3" } },
    { claim: "every phase change an edge of the machine, every edge made", inv: invs[4], proof: { test: PH, invariant: "A320-PHASES" } },
    { claim: "TOGA set in the approach goes around (a touch-and-go too)", inv: invs[4], proof: { test: PH, invariant: "A320-GO-AROUND" } },
    { claim: "held still, the phase settles", inv: invs[4], proof: { test: PH, invariant: "A320-SETTLED" } },
  ];
  if (opts.injectBug) refs.push({ claim: "a claim nobody proves", inv: invs[4], proof: { test: PH, invariant: "A320-99:NOWHERE" } });
  const proofs = refs.map(({ claim, proof }) => ({ claim, ref: proof, issues: proofRefIssues(proof, (r) => read(r) || null) }));
  refs.forEach((r, k) => {
    for (const i of proofs[k]!.issues) violations.push({ id: `a320:${r.proof.invariant}`, invariant: r.inv, message: `${r.claim}: ${i}` });
  });

  return {
    pillar: "a320-avionics-graph",
    title: "14. Avionique A320 : PFD/ND/ECAM, MCDU, FMGC, Sol & MRTT",
    bfsStates: 0,
    bfsTransitions: 0,
    proofs,
    violations,
    summary: summarize(invs, violations),
    mermaid: [
      "flowchart LR",
      '  G["Porte / Services"] --> PB["Pushback"] --> TX["Roulage (Taxi)"] --> TO["Décollage (Easy-TO / FLEX)"]',
      '  TO --> CLB["Montée (CLB / ALT CST)"] --> CRZ["Croisière"] <--> MRTT["Tanker MRTT"]',
      '  CRZ --> DES["Descente (T/D · VDEV)"] --> APP["Approche ILS (LOC / G/S)"] --> TX',
      '  APP -->|TOGA posé| GA["Remise des gaz"] --> CLB',
    ].join("\n"),
  };
}

// --------------------------------------------------------------------------- Pilier 15: Avoidance & Protections
export function verifyAvoidanceProtectionsGraph(opts: { repoRoot?: string; injectBug?: boolean } = {}): SystemPillarReport {
  const read = makeReader(opts.repoRoot ?? resolve(import.meta.dir, "../../.."));
  const invs = [
    "AVD-1:F35-GCAS-ACAS-GATING-AND-INHIBITIONS",
    "AVD-2:TCAS-AAR-TA-ONLY",
    "AVD-3:A320-ALPHA-FLOOR-ENVELOPE",
    "AVD-4:SPACEGUARD-KOS-AND-MANUAL-GATING",
    "AVD-5:EXHAUSTIVE-PROTECTION-MATRIX",
  ] as const;
  const violations: SystemViolation[] = [];

  // AVD-1: F-35 Auto-GCAS / Auto-ACAS gating & inhibitions (incl. AAR & aerobatics)
  const gcas = read("src/controller/gcas.ts");
  for (const token of [
    'fleet.active !== "f35"',
    'level === "manual"',
    'this.s.f35Law === "direct"',
    "this.s.f35AutoProtect",
    "this.gearDown",
    "this.form",
    "this.aar",
    "this.ilsRun",
    "this.trapRun",
    "this.stovl.on",
    "this.aero",
  ]) {
    if (!gcas.includes(token)) {
      violations.push({
        id: `avd-1:gcas:${token}`,
        invariant: invs[0],
        message: `gcasArmed() missing guard/inhibition ${token}`,
      });
    }
  }

  // AVD-2: TCAS TA-ONLY during AAR & post-AAR separation
  const radarCtl = read("src/controller/radar.ts");
  const tcas = read("src/radar/tcas.ts");
  if (!tcas || !radarCtl.includes("aarTaOnly")) {
    violations.push({
      id: "avd-2:tcas-aar-ta-only",
      invariant: invs[1],
      message: "TCAS must switch to TA-ONLY during AAR (aarTaOnly).",
    });
  }

  // AVD-3: A320 Alpha-Floor & High-Speed protections gated to Normal Law + Airborne (> 30 m AGL)
  const fbw = read("src/a320/fbw.ts");
  if (!fbw.includes("const alphaFloor = normal && !P.ground") || !fbw.includes("const highSpeed = normal &&")) {
    violations.push({
      id: "avd-3:a320-fbw-protections",
      invariant: invs[2],
      message: "A320 Normal Law alphaFloor / highSpeed protections missing or unguarded.",
    });
  }

  // AVD-4: Spacecraft SpaceGuard (ground + KOS) refuses aircraft, respects manual & docking/landed/auto
  const sg = read("src/controller/spaceguard.ts");
  for (const token of [
    "isAircraft(fleet.active)",
    'P.auto !== "none"',
    "this.docked",
    "this.landed",
    "this.s.spaceAutoProtect",
    "groundGuard",
    "kosGuard",
  ]) {
    if (!sg.includes(token)) {
      violations.push({
        id: `avd-4:spaceguard:${token}`,
        invariant: invs[3],
        message: `spaceGuardStep() missing guard/call ${token}`,
      });
    }
  }

  // AVD-5: the 120-state matrix written by hand (its answer given by its own formulas) retired at V10 lot 8, 9 Dec 2026: the
  // protections FLOWN on the real controller — the F-35 diving at the ground (level × setting × law × gear, 32 dives), the Lander
  // falling at the Moon (level × setting) — and judged against their arming declared apart (tests/verify/protections-explore).
  // AVD-1 and AVD-4 keep their textual lists of inhibitions (said as such) and refer to the same flights.
  const PX = "tests/verify/protections-explore.test.ts";
  const refs: { claim: string; inv: (typeof invs)[number]; proof: ProofRef }[] = [
    { claim: "the F-35's Auto-GCAS armed exactly as declared", inv: invs[0], proof: { test: PX, invariant: "PROT-GCAS" } },
    { claim: "a spacecraft's ground protection armed exactly as declared", inv: invs[3], proof: { test: PX, invariant: "PROT-GROUND" } },
    { claim: "no protection of one craft on another, none in the manual level", inv: invs[4], proof: { test: PX, invariant: "PROT-GCAS" } },
    { claim: "the spacecraft's protection by level and setting, flown", inv: invs[4], proof: { test: PX, invariant: "PROT-GROUND" } },
  ];
  if (opts.injectBug) refs.push({ claim: "a claim nobody proves", inv: invs[4], proof: { test: PX, invariant: "PROT-99:NOWHERE" } });
  const proofs = refs.map(({ claim, proof }) => ({ claim, ref: proof, issues: proofRefIssues(proof, (r) => read(r) || null) }));
  refs.forEach((r, k) => {
    for (const i of proofs[k]!.issues) violations.push({ id: `avd:${r.proof.invariant}`, invariant: r.inv, message: `${r.claim}: ${i}` });
  });

  return {
    pillar: "avoidance-protections-graph",
    title: "15. Systèmes d'évitement & protections (GCAS/ACAS, TCAS, α-Floor, SpaceGuard)",
    bfsStates: 0,
    bfsTransitions: 0,
    proofs,
    violations,
    summary: summarize(invs, violations),
    mermaid: [
      "flowchart LR",
      '  F35["F-35 (Auto-GCAS / Auto-ACAS)"] -->|inhibited| INH["Train · Formation · AAR · ILS/Trap · STOVL · Voltige · Manual/Direct"]',
      '  TCAS["TCAS TA/RA (settings.tcas)"] -->|AAR / séparation| TAO["TA ONLY (aarTaOnly)"]',
      '  A320["A320 Normal Law"] -->|AGL > 30 m| AFL["α-Prot · α-Floor · High-Speed"]',
      '  SPC["Vaisseaux (SpaceGuard)"] -->|manual: alerte seule| SGI["Inhibé si docké · posé · roulage · AP actif"]',
    ].join("\n"),
  };
}

export function verifySystemPillar(pillar: SystemPillarId, opts: { repoRoot?: string; injectBug?: boolean } = {}): SystemPillarReport {
  switch (pillar) {
    case "maneuvers-graph":
      return verifyManeuversGraph(opts);
    case "eva-foot-graph":
      return verifyEvaFootGraph(opts);
    case "maps-wheels-graph":
      return verifyMapsWheelsGraph(opts);
    case "f35-avionics-graph":
      return verifyF35AvionicsGraph(opts);
    case "a320-avionics-graph":
      return verifyA320AvionicsGraph(opts);
    case "avoidance-protections-graph":
      return verifyAvoidanceProtectionsGraph(opts);
  }
}
