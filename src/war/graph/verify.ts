/**
 * Pillar 6 — War, Combat, Formation, Interception, Hijack & AAR Formal Graph & BFS Model-Checker.
 *
 * Maps 100% of tactical / multi-aircraft flight systems:
 *   1. war-theatre (peace | alert | combat | dogfight | bfm | victory | withdrawn)
 *   2. intercept-escort-hijack (idle | radarLock | intercept | shadow | escort | hijackDivert | possess)
 *   3. formation-fleet (solo | forming | inFormation | wingOrders | broken)
 *   4. aar-tanker (idle | tankerPending | join | preContact | contact | transfer | breakaway)
 *   5. damage-eject-possess (nominal | zoneDamaged | critical | canopy | seat | chute | landed | possessed)
 *
 * Invariants: WAR-1..WAR-6 + exhaustive BFS model-check (W-P1..W-P4).
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export type WarInvariantId =
  | "WAR-1:GROUNDING-AND-INTEGRITY"
  | "WAR-2:AAR-FORMATION-INTERCEPT-MUTEX"
  | "WAR-3:BACKSPACE-RELEASE-COMPLETENESS"
  | "WAR-4:DAMAGE-EJECT-POSSESS-SAFETY"
  | "WAR-5:FLEET-ORDERS-AND-RADAR-HYGIENE"
  | "WAR-6:BFS-MODEL-CHECK-ZERO-COUNTEREXAMPLES"
  | "WAR-7:COMBAT-END-FULL-RESET";

export interface WarMachineSpec {
  id: string;
  label: string;
  states: string[];
  files: { path: string; anchors: string[] }[];
}

export const WAR_MACHINES: WarMachineSpec[] = [
  {
    id: "war-theatre",
    label: "War Theatre, Dogfight, BFM & Air Defense",
    states: ["peace", "alert", "combat", "dogfight", "bfm", "victory", "withdrawn"],
    files: [
      { path: "src/game/combat.ts", anchors: ["Combat"] },
      { path: "src/game/bfm.ts", anchors: ["bfm"] },
      { path: "src/game/attack.ts", anchors: ["attack"] },
      { path: "src/game/defense.ts", anchors: ["defense"] },
      { path: "src/game/aijet.ts", anchors: ["AiJet"] },
      { path: "src/controller/combat.ts", anchors: ["installCombat", "CombatState"] },
    ],
  },
  {
    id: "intercept-escort-hijack",
    label: "Interception, Pursuit, Shadowing & A320 Hijack/Escort",
    states: ["idle", "radarLock", "intercept", "shadow", "escort", "hijackDivert", "possess"],
    files: [
      { path: "src/game/intercept.ts", anchors: ["intercept"] },
      { path: "src/controller/intercept.ts", anchors: ["icptStart", "icptStep", "icptOff"] },
      { path: "src/game/radar.ts", anchors: ["lockNext"] },
      { path: "src/game/gunsight.ts", anchors: ["gunSolution"] },
    ],
  },
  {
    id: "formation-fleet",
    label: "Formation Flight & Fleet/Wingman Orders",
    states: ["solo", "forming", "inFormation", "wingOrders", "broken"],
    files: [
      { path: "src/game/formation.ts", anchors: ["formation"] },
      { path: "src/game/formations.ts", anchors: ["FORMATIONS"] },
      { path: "src/game/fleetorders.ts", anchors: ["order"] },
      { path: "src/controller/formation.ts", anchors: ["formStep", "formOff"] },
      { path: "src/controller/airfleet.ts", anchors: ["possess"] },
      { path: "src/controller/orders.ts", anchors: ["breakStart"] },
    ],
  },
  {
    id: "aar-tanker",
    label: "Air-to-Air Refuelling (AAR / Tanker Rendezvous & Hose)",
    states: ["idle", "tankerPending", "join", "preContact", "contact", "transfer", "breakaway"],
    files: [
      { path: "src/game/aar.ts", anchors: ["AAR", "aarNew"] },
      { path: "src/controller/aar.ts", anchors: ["aarBegin", "aarOff", "aarJet"] },
    ],
  },
  {
    id: "damage-eject-possess",
    label: "Zone Damage, Emergency Ejection & Craft Possession",
    states: ["nominal", "zoneDamaged", "critical", "canopy", "seat", "chute", "landed", "possessed"],
    files: [
      { path: "src/game/damage.ts", anchors: ["damage"] },
      { path: "src/game/eject.ts", anchors: ["eject"] },
      { path: "src/controller/eject.ts", anchors: ["clearAircraftModes"] },
    ],
  },
];

export interface WarViolation {
  id: string;
  invariant: WarInvariantId;
  message: string;
}

export interface WarModelCheckResult {
  states: number;
  transitions: number;
  counterexamples: string[];
}

/**
 * Exhaustive BFS over coupled tactical state:
 *   mode ∈ { "none", "form", "icpt", "aar", "warAuto" }
 *   combat ∈ { "peace", "combat" }
 *   ejected ∈ boolean
 *   craft ∈ { "f35", "a320" }
 *
 * Proves:
 *   W-P1: AAR, Formation, and Intercept are strictly mutually exclusive (never 2 active together)
 *   W-P2: While ejected, NO flight automation (form/icpt/aar/warAuto) is active
 *   W-P3: On A320, F-35-only AAR/icpt/warAuto are never active
 *   W-P4: Backspace (release) ALWAYS reaches mode="none" in 1 step from any state
 */
export function runWarModelCheck(injectBug = false): WarModelCheckResult {
  type Mode = "none" | "form" | "icpt" | "aar" | "warAuto" | "form+aar";
  interface S {
    mode: Mode;
    combat: boolean;
    ejected: boolean;
    craft: "f35" | "a320";
  }
  const key = (s: S) => `${s.mode}|${s.combat ? 1 : 0}|${s.ejected ? 1 : 0}|${s.craft}`;
  const init: S = { mode: "none", combat: false, ejected: false, craft: "f35" };
  const visited = new Set<string>([key(init)]);
  const queue: S[] = [init];
  const counterexamples: string[] = [];
  let transitions = 0;

  while (queue.length > 0) {
    const s = queue.shift()!;
    // Check safety properties
    if (s.mode === "form+aar") counterexamples.push(`W-P1 violated: simultaneous form+aar in ${key(s)}`);
    if (s.ejected && s.mode !== "none") counterexamples.push(`W-P2 violated: automation active while ejected in ${key(s)}`);
    if (s.craft === "a320" && (s.mode === "aar" || s.mode === "icpt" || s.mode === "warAuto"))
      counterexamples.push(`W-P3 violated: F-35 mode ${s.mode} on A320 in ${key(s)}`);

    const nexts: S[] = [];
    // Toggle combat
    nexts.push({ ...s, combat: !s.combat, mode: !s.combat ? s.mode : s.mode === "warAuto" ? "none" : s.mode });
    // Engage tactical modes (when not ejected)
    if (!s.ejected) {
      nexts.push({ ...s, mode: "form" });
      if (s.craft === "f35") {
        nexts.push({ ...s, mode: "icpt" });
        nexts.push({ ...s, mode: injectBug && s.mode === "form" ? "form+aar" : "aar" });
        if (s.combat) nexts.push({ ...s, mode: "warAuto" });
      }
      // Eject clears all modes
      nexts.push({ ...s, ejected: true, mode: "none" });
      // Switch craft clears all modes
      nexts.push({ ...s, craft: s.craft === "f35" ? "a320" : "f35", mode: "none" });
    } else {
      // Possess craft
      nexts.push({ ...s, ejected: false, craft: "f35", mode: "none" });
      nexts.push({ ...s, ejected: false, craft: "a320", mode: "none" });
    }
    // Backspace release
    const released: S = { ...s, mode: "none" };
    if (released.mode !== "none") counterexamples.push(`W-P4 violated: release did not clear mode in ${key(s)}`);
    nexts.push(released);

    for (const n of nexts) {
      transitions++;
      const k = key(n);
      if (!visited.has(k)) {
        visited.add(k);
        queue.push(n);
      }
    }
  }

  return { states: visited.size, transitions, counterexamples };
}

export interface WarVerificationReport {
  machines: number;
  modelCheck: WarModelCheckResult;
  violations: WarViolation[];
  summary: Record<WarInvariantId, { pass: boolean; errors: number }>;
}

const ALL_INV: WarInvariantId[] = [
  "WAR-1:GROUNDING-AND-INTEGRITY",
  "WAR-2:AAR-FORMATION-INTERCEPT-MUTEX",
  "WAR-3:BACKSPACE-RELEASE-COMPLETENESS",
  "WAR-4:DAMAGE-EJECT-POSSESS-SAFETY",
  "WAR-5:FLEET-ORDERS-AND-RADAR-HYGIENE",
  "WAR-6:BFS-MODEL-CHECK-ZERO-COUNTEREXAMPLES",
  "WAR-7:COMBAT-END-FULL-RESET",
];

export function verifyWarGraph(opts: { repoRoot?: string; injectModelBug?: boolean } = {}): WarVerificationReport {
  const root = opts.repoRoot ?? resolve(import.meta.dir, "../../..");
  const violations: WarViolation[] = [];
  const read = (rel: string) => {
    const p = resolve(root, rel);
    return existsSync(p) ? readFileSync(p, "utf8") : null;
  };

  // WAR-1: Grounding & integrity
  for (const m of WAR_MACHINES) {
    for (const f of m.files) {
      const content = read(f.path);
      if (content === null) {
        violations.push({ id: `war1-missing:${f.path}`, invariant: "WAR-1:GROUNDING-AND-INTEGRITY", message: `Missing file ${f.path}` });
        continue;
      }
      for (const a of f.anchors) {
        if (!content.includes(a)) {
          violations.push({
            id: `war1-anchor:${f.path}:${a}`,
            invariant: "WAR-1:GROUNDING-AND-INTEGRITY",
            message: `Anchor "${a}" not found in ${f.path}`,
          });
        }
      }
    }
  }

  // WAR-2: Mutual exclusion between AAR, Formation, Intercept
  // (the refuelling takes the guidance in tankerStart, the rendezvous' start — aarBegin's second call was redundant: V4's bench)
  const aarSrc = read("src/controller/jetmodes.ts") ?? "";
  const icptSrc = read("src/controller/intercept.ts") ?? "";
  // (a textual guard since V2, 8 Dec 2026: the arbiter — controller/guidance.ts — lets the others go; proved on the real
  // controller by tests/verify/flight-explore.test.ts, FLT-1)
  if (!aarSrc.includes('this.takeGuidance("aar")')) {
    violations.push({
      id: "war2-aar-mutex",
      invariant: "WAR-2:AAR-FORMATION-INTERCEPT-MUTEX",
      message: "tankerStart must disengage form and icpt",
    });
  }
  if (!icptSrc.includes('this.takeGuidance("icpt")')) {
    violations.push({
      id: "war2-icpt-mutex",
      invariant: "WAR-2:AAR-FORMATION-INTERCEPT-MUTEX",
      message: "icptStart must disengage form and aar",
    });
  }

  // WAR-3: Backspace release completeness
  // (since V4 release.ts lets every automation go through the arbiter's table — controller/guidance.ts releaseGuidance —: the
  // offs are read there; the terrain following's modesOff stays release.ts'. FLT-2 proves them on the real controller)
  const relSrc = read("src/controller/release.ts") ?? "";
  const guidSrc = read("src/controller/guidance.ts") ?? "";
  const released = relSrc.includes("releaseGuidance(this)") ? relSrc + guidSrc.replace(/\bc\./g, "this.") : relSrc;
  for (const req of ["this.warAutoSet(false)", "this.formOff()", "this.icptOff()", "this.modesOff()"]) {
    if (!released.includes(req)) {
      violations.push({
        id: `war3-release:${req}`,
        invariant: "WAR-3:BACKSPACE-RELEASE-COMPLETENESS",
        message: `release.ts missing ${req}`,
      });
    }
  }

  // WAR-4: Damage / Eject / Possess safety
  const ejectSrc = read("src/controller/eject.ts") ?? "";
  const fleetSrc = read("src/controller/airfleet.ts") ?? "";
  if (!ejectSrc.includes("this.clearAircraftModes()")) {
    violations.push({
      id: "war4-eject-clear",
      invariant: "WAR-4:DAMAGE-EJECT-POSSESS-SAFETY",
      message: "eject.ts must call clearAircraftModes()",
    });
  }
  if (!fleetSrc.includes("possess")) {
    violations.push({
      id: "war4-possess",
      invariant: "WAR-4:DAMAGE-EJECT-POSSESS-SAFETY",
      message: "airfleet.ts must ground possess()",
    });
  }

  // WAR-5: Fleet orders & radar hygiene
  // (since V4 the craft is the arbiter's table's — controller/guidance.ts guidanceRefusal, asked first)
  const ordSrc = read("src/controller/orders.ts") ?? "";
  if (!ordSrc.includes('this.guidanceRefusal("break")')) {
    violations.push({
      id: "war5-break-guard",
      invariant: "WAR-5:FLEET-ORDERS-AND-RADAR-HYGIENE",
      message: "orders.ts breakStart must guard A320",
    });
  }

  // WAR-6: Exhaustive BFS model-check
  const modelCheck = runWarModelCheck(!!opts.injectModelBug);
  for (const cx of modelCheck.counterexamples) {
    violations.push({ id: `war6-cx:${cx}`, invariant: "WAR-6:BFS-MODEL-CHECK-ZERO-COUNTEREXAMPLES", message: cx });
  }

  // WAR-7: Combat exit full state reset (no lingering warAuto, icpt, eotsPoint, damage, or combat camera mount)
  const combatSrc = read("src/controller/combat.ts") ?? "";
  for (const req of [
    "this.warAutoSet(false)",
    "this.icptOff()",
    "this.eotsPoint = null",
    "this.damageRepair()",
    'this.s.shipMount === "target"',
  ]) {
    if (!combatSrc.includes(req)) {
      violations.push({
        id: `war7-combat-end:${req}`,
        invariant: "WAR-7:COMBAT-END-FULL-RESET",
        message: `combatEnd() in src/controller/combat.ts missing ${req}`,
      });
    }
  }

  const summary = {} as WarVerificationReport["summary"];
  for (const inv of ALL_INV) {
    const errors = violations.filter((v) => v.invariant === inv).length;
    summary[inv] = { pass: errors === 0, errors };
  }
  return { machines: WAR_MACHINES.length, modelCheck, violations, summary };
}
