/**
 * Camera System Formal Graph & Finite-State Verifier (Pilier 9 — CAM-1..CAM-8).
 *
 * Formally verifies the Unified Camera architecture across all 7 pose drivers,
 * 3 optics modes, 19 ship mounts, 6 Director shots, 20 Airport modes, 5 free views,
 * and codebase grounding for the optical lock and memento conservation.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AIRPORT_MODES } from "../../cine/airport";
import { SHOTS } from "../../cine/brain";
import { MOUNT_KEYS } from "../../mounts";
import { type ProofRef, proofRefIssues } from "../../verify/proof-ref";
import { canDriverOverrideFov, clampFovForOptics, FOV_MIN_TELE, focalMmToFov, fovToFocalMm, type OpticsMode } from "../optics";

export type PoseDriverId =
  | "free-rig"
  | "ship-mount"
  | "director"
  | "airport-director"
  | "subject-cam"
  | "iss-feed"
  | "voyage-cinematic"
  | "promo-script";

export interface PoseDriverSpec {
  id: PoseDriverId;
  label: string;
  file: string;
  anchor: string;
  allowsTelescope: boolean;
  allowsSoftRig: boolean;
  reversibleToNominal: boolean;
}

export const CAMERA_POSE_DRIVERS: readonly PoseDriverSpec[] = [
  {
    id: "free-rig",
    label: "Free Rig & Spectator (orbit/follow/free/tripod/fall)",
    file: "src/controller/rig.ts",
    anchor: "rigPlace",
    allowsTelescope: true,
    allowsSoftRig: false,
    reversibleToNominal: true,
  },
  {
    id: "ship-mount",
    label: "Ship Mounts (12 hull + 7 outside)",
    file: "src/mounts.ts",
    anchor: "MOUNTS",
    allowsTelescope: true,
    allowsSoftRig: true,
    reversibleToNominal: true,
  },
  {
    id: "director",
    label: "Flight Director (6 virtual shots + auto)",
    file: "src/cine/brain.ts",
    anchor: "SHOTS",
    allowsTelescope: false,
    allowsSoftRig: true,
    reversibleToNominal: true,
  },
  {
    id: "airport-director",
    label: "Airport Broadcast Director (20 modes)",
    file: "src/controller/airportview.ts",
    anchor: "airportLaunch",
    allowsTelescope: false,
    allowsSoftRig: false,
    reversibleToNominal: true,
  },
  {
    id: "subject-cam",
    label: "Subject Camera (around/chase/aboard/tower)",
    file: "src/camera/subjectcam.ts",
    anchor: "subjectView",
    allowsTelescope: true,
    allowsSoftRig: false,
    reversibleToNominal: true,
  },
  {
    id: "iss-feed",
    label: "ISS Live Feeds (4 native cameras)",
    file: "src/camera/iss-view.ts",
    anchor: "issCameraList",
    allowsTelescope: false,
    allowsSoftRig: false,
    reversibleToNominal: true,
  },
  {
    id: "voyage-cinematic",
    label: "Voyages & Cinematics (orbit/dive/journey/voyage)",
    file: "src/camera/voyager.ts",
    anchor: "voyage",
    allowsTelescope: false,
    allowsSoftRig: false,
    reversibleToNominal: true,
  },
  {
    id: "promo-script",
    label: "Promo-Video Director (__bh.film.eye)",
    file: "tests/e2e/lib/director.ts",
    anchor: "recordPromo",
    allowsTelescope: false,
    allowsSoftRig: false,
    reversibleToNominal: true,
  },
];

export const OPTICS_MODES: readonly OpticsMode[] = ["normal", "gopro", "telescope"];

export type CameraInvariantId =
  | "CAM-1:DRIVER-EXCLUSIVITY"
  | "CAM-2:OPTICS-TELESCOPE-LOCK"
  | "CAM-3:SINGLE-OPTICS-FORMULA"
  | "CAM-4:MEMENTO-CONSERVATION"
  | "CAM-5:MOUNT-AND-MODE-GROUNDING"
  | "CAM-6:BFS-REACHABILITY-AND-RETURN"
  | "CAM-7:CAMERA-PANEL-COHERENCE"
  | "CAM-8:AUTOMATION-PARITY"
  | "CAM-9:AIRPORT-MODE-ISOLATION-AND-ESCAPE"
  | "CAM-10:HEAD-DISPLAY-EXIT-AND-WHEEL-ISOLATION";

export interface CameraViolation {
  id: string;
  invariant: CameraInvariantId;
  severity: "error" | "warn";
  subject: string;
  message: string;
}

export interface CameraVerificationReport {
  driversCount: number;
  mountsCount: number;
  directorShotsCount: number;
  airportModesCount: number;
  bfsStates: number;
  bfsTransitions: number;
  /** CAM-6's proofs on the real code (V10 lot 12) */
  proofs: { claim: string; ref: ProofRef; issues: string[] }[];
  violations: CameraViolation[];
  summary: Record<CameraInvariantId, { pass: boolean; errors: number; warns: number }>;
}

const ALL_CAM_INVARIANTS: readonly CameraInvariantId[] = [
  "CAM-1:DRIVER-EXCLUSIVITY",
  "CAM-2:OPTICS-TELESCOPE-LOCK",
  "CAM-3:SINGLE-OPTICS-FORMULA",
  "CAM-4:MEMENTO-CONSERVATION",
  "CAM-5:MOUNT-AND-MODE-GROUNDING",
  "CAM-6:BFS-REACHABILITY-AND-RETURN",
  "CAM-7:CAMERA-PANEL-COHERENCE",
  "CAM-8:AUTOMATION-PARITY",
  "CAM-9:AIRPORT-MODE-ISOLATION-AND-ESCAPE",
  "CAM-10:HEAD-DISPLAY-EXIT-AND-WHEEL-ISOLATION",
];

export interface VerifyCameraInput {
  repoRoot?: string;
  drivers?: readonly PoseDriverSpec[];
  skipFileGrounding?: boolean;
  /** CAM-6's proofs (the witness: one nobody writes) */
  returnProofs?: readonly { claim: string; proof: ProofRef }[];
}

/** CAM-6, the camera's states reachable and each back to the nominal one: the hand-written BFS over (driver × optics × memento)
 *  retired at V10 lot 12, 9 Dec 2026 — its transitions were its own. Each part proved where the code runs: the craft's mounts
 *  explored on the real controller (mount-explore), every camera automation let go by Backspace (camera-release-explore), the
 *  game's four modes there and back on the real planner and in the page (modes-explore, ui-explore), the telescope lowered on
 *  boarding (eva-explore). */
export const CAMERA_RETURN_PROOFS: readonly { claim: string; proof: ProofRef }[] = [
  {
    claim: "the craft's views (19 mounts) known, finite, the craft's own",
    proof: { test: "tests/verify/mount-explore.test.ts", invariant: "MNT-1:THE-CRAFT" },
  },
  {
    claim: "every camera automation let go by Backspace",
    proof: { test: "tests/verify/camera-release-explore.test.ts", invariant: "CAM-RELEASE" },
  },
  { claim: "the four modes there and back, as declared", proof: { test: "tests/verify/modes-explore.test.ts", invariant: "MODE-1" } },
  { claim: "the telescope lowered when the walker boards", proof: { test: "tests/verify/eva-explore.test.ts", invariant: "EVA-IN" } },
];

export function verifyCameraGraph(input: VerifyCameraInput = {}): CameraVerificationReport {
  const repoRoot = input.repoRoot ?? resolve(import.meta.dir, "../../..");
  const drivers = input.drivers ?? CAMERA_POSE_DRIVERS;
  const violations: CameraViolation[] = [];

  const read = (rel: string): string | null => {
    const abs = resolve(repoRoot, rel);
    return existsSync(abs) ? readFileSync(abs, "utf8") : null;
  };

  // CAM-1: DRIVER-EXCLUSIVITY (unique IDs, valid non-empty set)
  const seenDrivers = new Set<string>();
  for (const d of drivers) {
    if (seenDrivers.has(d.id)) {
      violations.push({
        id: `cam1:dup-driver:${d.id}`,
        invariant: "CAM-1:DRIVER-EXCLUSIVITY",
        severity: "error",
        subject: d.id,
        message: `Duplicate PoseDriver id "${d.id}".`,
      });
    }
    seenDrivers.add(d.id);
    if (!d.reversibleToNominal) {
      violations.push({
        id: `cam1:non-reversible:${d.id}`,
        invariant: "CAM-1:DRIVER-EXCLUSIVITY",
        severity: "error",
        subject: d.id,
        message: `PoseDriver "${d.id}" is not marked reversibleToNominal.`,
      });
    }
  }

  // CAM-2: OPTICS-TELESCOPE-LOCK (pure predicate + codebase grounding in camrig.ts & lens.ts)
  if (canDriverOverrideFov(true) !== false || canDriverOverrideFov(false) !== true) {
    violations.push({
      id: "cam2:predicate-broken",
      invariant: "CAM-2:OPTICS-TELESCOPE-LOCK",
      severity: "error",
      subject: "src/camera/optics.ts",
      message: "canDriverOverrideFov(true) must return false to protect telescope FOV.",
    });
  }
  if (!input.skipFileGrounding) {
    const camrig = read("src/controller/camrig.ts") ?? "";
    const lens = read("src/controller/lens.ts") ?? "";
    if (!camrig.includes("canDriverOverrideFov")) {
      violations.push({
        id: "cam2:camrig-missing-lock",
        invariant: "CAM-2:OPTICS-TELESCOPE-LOCK",
        severity: "error",
        subject: "src/controller/camrig.ts",
        message: "lensApply() in src/controller/camrig.ts does not guard against active telescope via canDriverOverrideFov().",
      });
    }
    if (!lens.includes("canDriverOverrideFov")) {
      violations.push({
        id: "cam2:lens-missing-lock",
        invariant: "CAM-2:OPTICS-TELESCOPE-LOCK",
        severity: "error",
        subject: "src/controller/lens.ts",
        message: "jetPadOut.zoom in src/controller/lens.ts does not guard against active telescope via canDriverOverrideFov().",
      });
    }
  }

  // CAM-3: SINGLE-OPTICS-FORMULA (round-trip bijection & telescope min bound)
  for (const testFov of [FOV_MIN_TELE, 0.5, 2, 20, 45, 90, 120]) {
    const rt = focalMmToFov(fovToFocalMm(testFov));
    if (Math.abs(rt - testFov) > 1e-6) {
      violations.push({
        id: `cam3:bijection:${testFov}`,
        invariant: "CAM-3:SINGLE-OPTICS-FORMULA",
        severity: "error",
        subject: "src/camera/optics.ts",
        message: `fovToFocalMm/focalMmToFov round-trip drifted for ${testFov}° (got ${rt}°).`,
      });
    }
  }
  if (clampFovForOptics(0.01, true) !== FOV_MIN_TELE || clampFovForOptics(0.5, false) !== 1) {
    violations.push({
      id: "cam3:clamp-bounds",
      invariant: "CAM-3:SINGLE-OPTICS-FORMULA",
      severity: "error",
      subject: "src/camera/optics.ts",
      message: "clampFovForOptics bounds do not match [0.02°,20°] (telescope) and [1°,150°] (normal).",
    });
  }

  // CAM-4: MEMENTO-CONSERVATION (viewHold/viewBack preserves sidereal tracking & teleSaved)
  if (!input.skipFileGrounding) {
    const mainTs = read("src/main.ts") ?? "";
    const hasStarSave = mainTs.includes("star: vc.rig.star") && mainTs.includes("northUp: vc.rig.northUp");
    if (!hasStarSave) {
      violations.push({
        id: "cam4:memento-missing-sidereal",
        invariant: "CAM-4:MEMENTO-CONSERVATION",
        severity: "error",
        subject: "src/main.ts:viewHold",
        message: "viewHold()/viewBack() in src/main.ts must save and restore rig.star and rig.northUp.",
      });
    }
  }

  // CAM-5: MOUNT-AND-MODE-GROUNDING
  if (!input.skipFileGrounding) {
    for (const d of drivers) {
      const txt = read(d.file);
      if (txt === null) {
        violations.push({
          id: `cam5:missing-file:${d.id}`,
          invariant: "CAM-5:MOUNT-AND-MODE-GROUNDING",
          severity: "error",
          subject: d.file,
          message: `PoseDriver "${d.id}" references missing file ${d.file}.`,
        });
      } else if (!txt.includes(d.anchor)) {
        violations.push({
          id: `cam5:missing-anchor:${d.id}`,
          invariant: "CAM-5:MOUNT-AND-MODE-GROUNDING",
          severity: "error",
          subject: `${d.file}#${d.anchor}`,
          message: `PoseDriver "${d.id}" anchor "${d.anchor}" not found in ${d.file}.`,
        });
      }
    }
  }
  if (MOUNT_KEYS.length < 16 || SHOTS.length !== 6 || AIRPORT_MODES.length !== 20) {
    violations.push({
      id: "cam5:taxonomy-count",
      invariant: "CAM-5:MOUNT-AND-MODE-GROUNDING",
      severity: "error",
      subject: "mounts/shots/airport",
      message: `Unexpected camera taxonomy counts: mounts=${MOUNT_KEYS.length}, shots=${SHOTS.length}, airport=${AIRPORT_MODES.length}.`,
    });
  }

  // CAM-6: REACHABILITY-AND-RETURN — named proofs on the real code (V10 lot 12), the BFS model retired
  const proofs = (input.returnProofs ?? CAMERA_RETURN_PROOFS).map(({ claim, proof }) => ({
    claim,
    ref: proof,
    issues: proofRefIssues(proof, read),
  }));
  for (const p of proofs)
    for (const i of p.issues)
      violations.push({
        id: `cam6:proof:${p.ref.invariant}`,
        invariant: "CAM-6:BFS-REACHABILITY-AND-RETURN",
        severity: "error",
        subject: p.ref.test,
        message: `${p.claim}: ${i}`,
      });

  // CAM-7: CAMERA-PANEL-COHERENCE (tabbed layout + toggleTelescope hook + Director shot control)
  if (!input.skipFileGrounding) {
    const cp = read("src/ui/camerapanel.ts") ?? "";
    if (!cp.includes("toggleTelescope")) {
      violations.push({
        id: "cam7:panel-missing-toggle-telescope",
        invariant: "CAM-7:CAMERA-PANEL-COHERENCE",
        severity: "error",
        subject: "src/ui/camerapanel.ts",
        message: "CameraPanel must route telescope toggle through deps.toggleTelescope() for tripod/star consistency.",
      });
    }
    if (!cp.includes("cineShot")) {
      violations.push({
        id: "cam7:panel-missing-director-shot",
        invariant: "CAM-7:CAMERA-PANEL-COHERENCE",
        severity: "error",
        subject: "src/ui/camerapanel.ts",
        message: "CameraPanel must expose Director shot selection (cineShot) alongside the Director view.",
      });
    }
  }

  // CAM-8: AUTOMATION-PARITY (__bh.camera / __bh.film / __bh.telescope & TARS camera tool)
  if (!input.skipFileGrounding) {
    const autoTs = read("src/automation.ts") ?? "";
    const tarsCmds = read("src/ai/game-commands.ts") ?? "";
    if (!autoTs.includes("viewPose") || !autoTs.includes("telescope")) {
      violations.push({
        id: "cam8:missing-bh-camera",
        invariant: "CAM-8:AUTOMATION-PARITY",
        severity: "error",
        subject: "src/automation.ts",
        message: "__bh must expose viewPose and telescope handles.",
      });
    }
    if (!tarsCmds.includes('tool: "camera"')) {
      violations.push({
        id: "cam8:missing-tars-camera",
        invariant: "CAM-8:AUTOMATION-PARITY",
        severity: "error",
        subject: "src/ai/game-commands.ts",
        message: 'TARS game-commands must expose tool: "camera".',
      });
    }

    // CAM-9: AIRPORT-MODE-ISOLATION-AND-ESCAPE
    // Airport View is a full gameplay mode: Esc must open Pause (never destroy Airport View),
    // and entering Airport View must always stop On-Foot walking so the two never overlap.
    const airportUiTs = read("src/ui/airportui.ts") ?? "";
    const airportViewTs = read("src/controller/airportview.ts") ?? "";
    const mainTs = read("src/main.ts") ?? "";
    if (/onEscape\s*\(\s*\(\)\s*=>\s*airportStop\s*\(\)\s*\)/.test(airportUiTs)) {
      violations.push({
        id: "cam9:airport-escape-destroys-mode",
        invariant: "CAM-9:AIRPORT-MODE-ISOLATION-AND-ESCAPE",
        severity: "error",
        subject: "src/ui/airportui.ts",
        message: "AirportUi must NOT call onEscape(() => airportStop()); Esc in Airport mode must open Pause.",
      });
    }
    if (!airportViewTs.includes("c.character.active") || !airportViewTs.includes("c.character.stop()")) {
      violations.push({
        id: "cam9:airport-missing-stop-walking",
        invariant: "CAM-9:AIRPORT-MODE-ISOLATION-AND-ESCAPE",
        severity: "error",
        subject: "src/controller/airportview.ts",
        message: "airportStart() must stop c.character if active so Airport View never overlaps On-Foot mode.",
      });
    }
    if (!mainTs.includes('if (camera.character.active) leaveWalk("free")')) {
      violations.push({
        id: "cam9:title-airport-missing-leave-walk",
        invariant: "CAM-9:AIRPORT-MODE-ISOLATION-AND-ESCAPE",
        severity: "error",
        subject: "src/main.ts",
        message: "Title airport launcher must leave On-Foot mode before starting Airport View.",
      });
    }

    // CAM-10: HEAD-DISPLAY-EXIT-AND-WHEEL-ISOLATION
    // F-35 EOTS Head Display (GAZE/HMD) hides the 3D cockpit in GAZE mode, so it MUST:
    //   1. Intercept scroll wheel exclusively (never zooming both view and EOTS)
    //   2. Provide a guaranteed Escape + clickable exit control (eots-head-exit)
    //   3. Auto-clear when leaving the F-35 cockpit mount
    if (!mainTs.includes("if (jetPcd.eots.gaze || jetPcd.eots.hmd)")) {
      violations.push({
        id: "cam10:eots-wheel-not-isolated",
        invariant: "CAM-10:HEAD-DISPLAY-EXIT-AND-WHEEL-ISOLATION",
        severity: "error",
        subject: "src/main.ts:onRadarWheel",
        message: "onRadarWheel must exclusively capture scroll wheel when EOTS GAZE/HMD is active.",
      });
    }
    if (!mainTs.includes("onEscape(leaveEotsHead)") || !mainTs.includes("eots-head-exit")) {
      violations.push({
        id: "cam10:eots-missing-guaranteed-exit",
        invariant: "CAM-10:HEAD-DISPLAY-EXIT-AND-WHEEL-ISOLATION",
        severity: "error",
        subject: "src/main.ts:syncEotsHeadExit",
        message: "EOTS Head Display must register onEscape(leaveEotsHead) and a visible eots-head-exit button.",
      });
    }
  }

  const summary = Object.fromEntries(
    ALL_CAM_INVARIANTS.map((inv) => {
      const list = violations.filter((v) => v.invariant === inv);
      const errors = list.filter((v) => v.severity === "error").length;
      const warns = list.filter((v) => v.severity === "warn").length;
      return [inv, { pass: errors === 0, errors, warns }];
    }),
  ) as Record<CameraInvariantId, { pass: boolean; errors: number; warns: number }>;

  return {
    driversCount: drivers.length,
    mountsCount: MOUNT_KEYS.length,
    directorShotsCount: SHOTS.length,
    airportModesCount: AIRPORT_MODES.length,
    bfsStates: 0,
    bfsTransitions: 0,
    proofs,
    violations,
    summary,
  };
}

export function cameraGraphToMermaid(): string {
  return [
    "flowchart LR",
    '  subgraph Drivers["1. PoseDriver (1 actif à la fois)"]',
    '    FR["FreeRig / Spectator (5 vues)"]',
    '    SM["ShipMount (19 mounts)"]',
    '    DR["Réalisateur Vol (6 plans)"]',
    '    AP["Réalisateur Aéroport (20 modes)"]',
    '    SC["SubjectCam (4) / ISS (4)"]',
    '    VC["Voyages & Cinématiques (3)"]',
    '    PR["Promo Director (__bh.film.eye)"]',
    "  end",
    '  subgraph Mod["2. RigModifiers"]',
    '    CM["Cinemachine Soft-Rig (17 clés Labo)<br/>+ Shake (off si Télescope)"]',
    "  end",
    '  subgraph Opt["3. CameraOptics (verrou CAM-2)"]',
    '    OP["Normal (1°–150°) | GoPro (2.39:1) | Télescope (0.02°–20°)<br/>fovToFocalMm unique · EV [-6,+6]"]',
    "  end",
    '  subgraph Mem["4. CameraMemento (CAM-4)"]',
    '    MM["capture / restore<br/>pose + fov + rig.star + northUp + teleSaved"]',
    "  end",
    '  Drivers --> Mod --> Opt --> VP["ViewPose immuable → WebGPU"]',
    "  Opt -.-> Mem",
  ].join("\n");
}
