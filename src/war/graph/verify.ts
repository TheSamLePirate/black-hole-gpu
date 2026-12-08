/**
 * Pillar 6 — War, Combat, Formation, Interception, Hijack & AAR graph (declared) and its textual guards.
 *
 * Maps 100% of tactical / multi-aircraft flight systems:
 *   1. war-theatre (peace | alert | combat | dogfight | bfm | victory | withdrawn)
 *   2. intercept-escort-hijack (idle | radarLock | intercept | shadow | escort | hijackDivert | possess)
 *   3. formation-fleet (solo | forming | inFormation | wingOrders | broken)
 *   4. aar-tanker (idle | tankerPending | join | preContact | contact | transfer | breakaway)
 *   5. damage-eject-possess (nominal | zoneDamaged | critical | canopy | seat | chute | landed | possessed)
 *
 * Invariants: WAR-1..WAR-7. WAR-2/3/4/5/7 are TEXTUAL guards (a call present in the source, not a behaviour); WAR-6 checks
 * that the explorers proving the old BFS’s W-P1..W-P4 on the real controller are there (V10, 8 Dec 2026).
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type ProofRef, proofRefIssues } from "../../verify/proof-ref";

const FLIGHT_EXPLORE = "tests/verify/flight-explore.test.ts";
const COMBAT_EXPLORE = "tests/verify/combat-explore.test.ts";
const FLIGHT_INVARIANTS = "src/verify/flight-invariants.ts";

export type WarInvariantId =
  | "WAR-1:GROUNDING-AND-INTEGRITY"
  | "WAR-2:AAR-FORMATION-INTERCEPT-MUTEX"
  | "WAR-3:BACKSPACE-RELEASE-COMPLETENESS"
  | "WAR-4:DAMAGE-EJECT-POSSESS-SAFETY"
  | "WAR-5:FLEET-ORDERS-AND-RADAR-HYGIENE"
  | "WAR-6:PROVED-BY-EXPLORERS"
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

/**
 * What the hand-written BFS (W-P1..W-P4, retired at V10 — PLAN-VERIFICATION-REELLE §5 terdecies) claimed, and the explorer
 * that proves it on the real controller instead. The model fixed the answer itself (its release set mode "none", so W-P4
 * could not fail); these run the game’s own code at every step of tests/verify/flight-explore.test.ts.
 */
export const WAR_PROOFS: readonly { claim: string; proof: ProofRef }[] = [
  {
    claim: "W-P1 refuelling, formation and intercept never fly together",
    proof: { test: FLIGHT_EXPLORE, invariant: "FLT-1:ONE-GUIDANCE", definedIn: FLIGHT_INVARIANTS },
  },
  {
    claim: "W-P2 nothing flies an ejected jet",
    proof: { test: FLIGHT_EXPLORE, invariant: "FLT-5:EJECTED-NOTHING", definedIn: FLIGHT_INVARIANTS },
  },
  {
    claim: "W-P3 the A320 never carries the refuelling, the intercept nor the war autopilot",
    proof: { test: FLIGHT_EXPLORE, invariant: "FLT-3:CRAFT-GUARD", definedIn: FLIGHT_INVARIANTS },
  },
  {
    claim: "W-P4 Backspace lets every automation go",
    proof: { test: FLIGHT_EXPLORE, invariant: "FLT-2:RELEASE-ALL", definedIn: FLIGHT_INVARIANTS },
  },
  {
    claim: "taking a wingman over carries nothing of the craft left",
    proof: { test: "tests/verify/fleet-explore.test.ts", invariant: "FLEET-3:TAKEN" },
  },
  // (V7, the fight: controller/combat.ts on the real controller, its triggers mixed with the ejection and a change of craft)
  {
    claim: "only the F-35 flown fights: not the A320, not the abandoned jet",
    proof: { test: COMBAT_EXPLORE, invariant: "CMB-2:ONLY-THE-JET-FIGHTS" },
  },
  { claim: "the stores stay within the loadout", proof: { test: COMBAT_EXPLORE, invariant: "CMB-1:STORES-BOUNDED" } },
];

/** WAR-7: the fight's end leaves nothing — explored on the real controller (a textual guard of five lines before, 8 Dec) */
export const WAR_END_PROOF: ProofRef = { test: COMBAT_EXPLORE, invariant: "CMB-3:END-RESETS" };

export interface WarVerificationReport {
  machines: number;
  proofs: { claim: string; ref: ProofRef; issues: string[] }[];
  violations: WarViolation[];
  summary: Record<WarInvariantId, { pass: boolean; errors: number }>;
}

const ALL_INV: WarInvariantId[] = [
  "WAR-1:GROUNDING-AND-INTEGRITY",
  "WAR-2:AAR-FORMATION-INTERCEPT-MUTEX",
  "WAR-3:BACKSPACE-RELEASE-COMPLETENESS",
  "WAR-4:DAMAGE-EJECT-POSSESS-SAFETY",
  "WAR-5:FLEET-ORDERS-AND-RADAR-HYGIENE",
  "WAR-6:PROVED-BY-EXPLORERS",
  "WAR-7:COMBAT-END-FULL-RESET",
];

export function verifyWarGraph(
  opts: { repoRoot?: string; proofs?: readonly { claim: string; proof: ProofRef }[]; endProof?: ProofRef } = {},
): WarVerificationReport {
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

  // WAR-6: the old BFS’s claims, each proved by an explorer on the real controller — the reference checked real
  const proofs = (opts.proofs ?? WAR_PROOFS).map(({ claim, proof }) => ({ claim, ref: proof, issues: proofRefIssues(proof, read) }));
  for (const p of proofs)
    for (const i of p.issues)
      violations.push({ id: `war6-proof:${p.ref.invariant}`, invariant: "WAR-6:PROVED-BY-EXPLORERS", message: `${p.claim}: ${i}` });

  // WAR-7: the fight's end leaves nothing (no fight, radar source, stores' mass, war autopilot, intercept, EOTS point, damage nor
  // fight's mount) — renvoie to the combat explorer (V7); before, five lines looked for in combat.ts
  for (const i of proofRefIssues(opts.endProof ?? WAR_END_PROOF, read))
    violations.push({ id: "war7-proof", invariant: "WAR-7:COMBAT-END-FULL-RESET", message: `the fight's end: ${i}` });

  const summary = {} as WarVerificationReport["summary"];
  for (const inv of ALL_INV) {
    const errors = violations.filter((v) => v.invariant === inv).length;
    summary[inv] = { pass: errors === 0, errors };
  }
  return { machines: WAR_MACHINES.length, proofs, violations, summary };
}
