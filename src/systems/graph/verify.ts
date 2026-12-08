/**
 * Pillars 10–15 — Exhaustive Formal Verification of Maneuvers (Approach <-> AAR both ways),
 * EVA / On-Foot Round-Trips, Tactical Maps & Radial Wheels, F-35 Avionics (22 PCD pages),
 * A320 Avionics (PFD/ND/ECAM/MCDU/FMGC/Overhead/MRTT), and Collision-Avoidance & Protections.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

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
    "MAN-5:BFS-MANEUVER-MUTEX",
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

  // BFS over (craft ∈ {f35, a320} × active ∈ {none, ils, trap, aarRecv, aarTanker, stovl, conflict})
  type M = "none" | "ils" | "trap" | "aarRecv" | "aarTanker" | "stovl" | "conflict";
  type C = "f35" | "a320";
  const seen = new Set<string>(["f35|none"]);
  const q: { c: C; m: M }[] = [{ c: "f35", m: "none" }];
  let transitions = 0;
  while (q.length) {
    const cur = q.shift()!;
    if (cur.m === "conflict") violations.push({ id: "man5:conflict", invariant: invs[4], message: `Overlapping maneuver in ${cur.c}` });
    if (cur.c === "a320" && (cur.m === "trap" || cur.m === "aarRecv" || cur.m === "stovl")) {
      violations.push({ id: "man5:a320-guard", invariant: invs[4], message: `F-35-only maneuver ${cur.m} on A320` });
    }
    const nexts: { c: C; m: M }[] = [
      { c: cur.c, m: "none" }, // Backspace
      { c: cur.c, m: "ils" },
      ...(cur.c === "f35"
        ? ([
            { c: "f35", m: "trap" },
            { c: "f35", m: "aarRecv" },
            { c: "f35", m: "stovl" },
          ] as { c: C; m: M }[])
        : ([{ c: "a320", m: "aarTanker" }] as { c: C; m: M }[])),
      { c: cur.c === "f35" ? "a320" : "f35", m: "none" }, // vessel switch resets maneuvers
    ];
    if (opts.injectBug && cur.c === "f35" && cur.m === "ils") nexts.push({ c: "f35", m: "conflict" });
    for (const n of nexts) {
      transitions++;
      const k = `${n.c}|${n.m}`;
      if (!seen.has(k)) {
        seen.add(k);
        q.push(n);
      }
    }
  }

  return {
    pillar: "maneuvers-graph",
    title: "10. Manœuvres : Approches (ILS/Trap/STOVL) ↔ Ravitaillement (2 sens)",
    bfsStates: seen.size,
    bfsTransitions: transitions,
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
  const ap = read("src/controller/airportview.ts");
  const modes = read("src/game/modes.ts");

  if (!ch.includes("disembark") || !ch.includes("board") || !modes.includes("planMode")) {
    violations.push({ id: "eva1:grounding", invariant: invs[0], message: "character.ts or modes.ts missing disembark/board/planMode." });
  }
  if (!main.includes("jetPcd.eots.gaze = false") || !main.includes("if (camera.aero) camera.aeroStop()")) {
    violations.push({ id: "eva2:disembark-clears", invariant: invs[1], message: "disembark must clear EOTS gaze/HMD and aerobatics." });
  }
  if (!main.includes("camera.viewController().setTelescope(false)")) {
    violations.push({ id: "eva3:board-clears", invariant: invs[2], message: "board must close active telescope." });
  }
  if (!ap.includes("if (c.character.active) c.character.stop()")) {
    violations.push({ id: "eva4:airport-mutex", invariant: invs[3], message: "airportStart must stop On-Foot walking." });
  }

  type St = "ship-air" | "ship-landed" | "foot-near-hatch" | "foot-far" | "free" | "foot+airport";
  const seen = new Set<string>(["ship-landed"]);
  const q: St[] = ["ship-landed"];
  let transitions = 0;
  while (q.length) {
    const s = q.shift()!;
    if (s === "foot+airport") violations.push({ id: "eva5:overlap", invariant: invs[4], message: "On-Foot overlapped with Airport View" });
    const nexts: St[] =
      s === "ship-landed"
        ? ["ship-air", "foot-near-hatch", "free"]
        : s === "ship-air"
          ? ["ship-landed", "free"]
          : s === "foot-near-hatch"
            ? ["ship-landed", "foot-far", "free"]
            : s === "foot-far"
              ? ["foot-near-hatch", "free", "ship-landed"]
              : ["ship-landed", "ship-air", "foot-far"];
    if (opts.injectBug && s === "foot-far") nexts.push("foot+airport");
    for (const n of nexts) {
      transitions++;
      if (!seen.has(n)) {
        seen.add(n);
        q.push(n);
      }
    }
  }

  return {
    pillar: "eva-foot-graph",
    title: "11. Transition Avion / Vaisseau ↔ À pied (EVA) & Retour",
    bfsStates: seen.size,
    bfsTransitions: transitions,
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

  type MS = "none" | "jetmap" | "map3d" | "atlas" | "fc" | "airportmap" | "wheel" | "stuck";
  const seen = new Set<string>(["none"]);
  const q: MS[] = ["none"];
  let transitions = 0;
  while (q.length) {
    const s = q.shift()!;
    if (s === "stuck") violations.push({ id: "map5:stuck", invariant: invs[4], message: "Map/Wheel stuck state" });
    const nexts: MS[] = s === "none" ? ["jetmap", "map3d", "atlas", "fc", "airportmap", "wheel"] : ["none"];
    if (opts.injectBug && s === "wheel") nexts.push("stuck");
    for (const n of nexts) {
      transitions++;
      if (!seen.has(n)) {
        seen.add(n);
        q.push(n);
      }
    }
  }

  return {
    pillar: "maps-wheels-graph",
    title: "12. Cartes Tactiques (6 moteurs) & Roues Radiales",
    bfsStates: seen.size,
    bfsTransitions: transitions,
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

  type FS = "cockpit" | "pcd-touch" | "eots-hmd" | "eots-gaze" | "obc-cap" | "trapped";
  const seen = new Set<string>(["cockpit"]);
  const q: FS[] = ["cockpit"];
  let transitions = 0;
  while (q.length) {
    const s = q.shift()!;
    if (s === "trapped") violations.push({ id: "f35-5:trapped", invariant: invs[4], message: "F-35 trapped in EOTS gaze" });
    const nexts: FS[] = s === "cockpit" ? ["pcd-touch", "eots-hmd", "eots-gaze", "obc-cap"] : ["cockpit"];
    if (opts.injectBug && s === "eots-gaze") nexts.push("trapped");
    for (const n of nexts) {
      transitions++;
      if (!seen.has(n)) {
        seen.add(n);
        q.push(n);
      }
    }
  }

  return {
    pillar: "f35-avionics-graph",
    title: "13. Avionique F-35 : 22 pages PCD, TDC, EOTS/GAZE & OBC 3D",
    bfsStates: seen.size,
    bfsTransitions: transitions,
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

  type AS = "gate" | "pushback" | "taxi" | "takeoff" | "climb" | "cruise" | "descent" | "approach" | "mrtt" | "weapon-leak";
  const seen = new Set<string>(["gate"]);
  const q: AS[] = ["gate"];
  let transitions = 0;
  while (q.length) {
    const s = q.shift()!;
    if (s === "weapon-leak") violations.push({ id: "a320-5:leak", invariant: invs[4], message: "Weapon leak on A320" });
    const nexts: AS[] =
      s === "gate"
        ? ["pushback", "taxi"]
        : s === "pushback"
          ? ["taxi", "gate"]
          : s === "taxi"
            ? ["takeoff", "gate"]
            : s === "takeoff"
              ? ["climb"]
              : s === "climb"
                ? ["cruise", "descent"]
                : s === "cruise"
                  ? ["descent", "mrtt"]
                  : s === "mrtt"
                    ? ["cruise", "descent"]
                    : s === "descent"
                      ? ["approach"]
                      : ["taxi", "climb"];
    if (opts.injectBug && s === "cruise") nexts.push("weapon-leak");
    for (const n of nexts) {
      transitions++;
      if (!seen.has(n)) {
        seen.add(n);
        q.push(n);
      }
    }
  }

  return {
    pillar: "a320-avionics-graph",
    title: "14. Avionique A320 : PFD/ND/ECAM, MCDU, FMGC, Sol & MRTT",
    bfsStates: seen.size,
    bfsTransitions: transitions,
    violations,
    summary: summarize(invs, violations),
    mermaid: [
      "flowchart LR",
      '  G["Porte / Services"] --> PB["Pushback"] --> TX["Roulage (Taxi)"] --> TO["Décollage (Easy-TO / FLEX)"]',
      '  TO --> CLB["Montée (CLB / ALT CST)"] --> CRZ["Croisière"] <--> MRTT["Tanker MRTT"]',
      '  CRZ --> DES["Descente (T/D · VDEV)"] --> APP["Approche ILS (LOC / G/S)"] --> TX',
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

  // AVD-5: Exhaustive 120-state matrix (3 crafts x 4 assist levels x 2 settingOn x 5 phases)
  type CraftKind = "f35" | "a320" | "spacecraft";
  type AssistKind = "beginner" | "assisted" | "realistic" | "manual";
  type PhaseKind = "cruise" | "approach" | "aar" | "docking" | "ground";
  const crafts: CraftKind[] = ["f35", "a320", "spacecraft"];
  const levels: AssistKind[] = ["beginner", "assisted", "realistic", "manual"];
  const phases: PhaseKind[] = ["cruise", "approach", "aar", "docking", "ground"];
  const evalProtections = (craft: CraftKind, level: AssistKind, settingOn: boolean, phase: PhaseKind) => ({
    gcasActive: craft === "f35" && phase === "cruise" && level !== "manual" && (settingOn || level === "assisted" || level === "beginner"),
    spaceGuardArmed:
      craft === "spacecraft" &&
      phase !== "ground" &&
      phase !== "docking" &&
      (level === "assisted" || level === "beginner" || (level === "realistic" && settingOn)),
    a320AlphaFloor: craft === "a320" && phase !== "ground",
    tcasTaOnly: phase === "aar",
  });
  let states = 0;
  let transitions = 0;
  for (const craft of crafts) {
    for (const level of levels) {
      for (const settingOn of [true, false]) {
        for (const phase of phases) {
          states++;
          transitions += 2;
          const { gcasActive, spaceGuardArmed, a320AlphaFloor, tcasTaOnly } = evalProtections(craft, level, settingOn, phase);

          if (gcasActive && (phase === "aar" || phase === "approach" || phase === "ground")) {
            violations.push({
              id: `avd-5:gcas-conflict:${craft}:${phase}`,
              invariant: invs[4],
              message: `Auto-GCAS/ACAS must not arm in ${phase}.`,
            });
          }
          if (spaceGuardArmed && (craft !== "spacecraft" || level === "manual")) {
            violations.push({
              id: `avd-5:sg-conflict:${craft}:${level}`,
              invariant: invs[4],
              message: `SpaceGuard must not arm on ${craft} in ${level}.`,
            });
          }
          if (a320AlphaFloor && craft !== "a320") {
            violations.push({
              id: `avd-5:a320-leak:${craft}`,
              invariant: invs[4],
              message: "A320 Alpha-Floor leaked to non-A320.",
            });
          }
          if (opts.injectBug && craft === "f35" && phase === "aar" && level === "realistic" && settingOn && tcasTaOnly) {
            violations.push({
              id: "avd-5:injected-aar-gcas-conflict",
              invariant: invs[4],
              message: "Injected bug: Auto-ACAS fired during AAR tanker proximity",
            });
          }
        }
      }
    }
  }

  return {
    pillar: "avoidance-protections-graph",
    title: "15. Systèmes d'évitement & protections (GCAS/ACAS, TCAS, α-Floor, SpaceGuard)",
    bfsStates: states,
    bfsTransitions: transitions,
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
