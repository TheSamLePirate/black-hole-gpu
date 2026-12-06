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
}

/** Finite-state BFS over (PoseDriver × OpticsMode × MementoActive). */
function bfsCameraStates(drivers: readonly PoseDriverSpec[]): {
  states: number;
  transitions: number;
  reachableDrivers: Set<PoseDriverId>;
  deadEnds: string[];
} {
  type State = { driver: PoseDriverId; optics: OpticsMode; memento: boolean };
  const keyOf = (s: State) => `${s.driver}|${s.optics}|${s.memento ? 1 : 0}`;
  const driverMap = new Map(drivers.map((d) => [d.id, d]));

  const init: State = { driver: "free-rig", optics: "normal", memento: false };
  const seen = new Set<string>([keyOf(init)]);
  const queue: State[] = [init];
  const reachableDrivers = new Set<PoseDriverId>([init.driver]);
  const adj = new Map<string, string[]>();
  let transitions = 0;

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const ck = keyOf(cur);
    const nexts: State[] = [];

    // Transition 1: Switch active PoseDriver (mutual exclusion: replaces cur.driver, never stacks)
    for (const d of drivers) {
      if (d.id === cur.driver) continue;
      // Entering a driver that disallows telescope cleanly resets optics to normal
      const nextOptics: OpticsMode = cur.optics === "telescope" && !d.allowsTelescope ? "normal" : cur.optics;
      nexts.push({ driver: d.id, optics: nextOptics, memento: cur.memento });
    }

    // Transition 2: Switch optics mode (only telescope if active driver allows it)
    const spec = driverMap.get(cur.driver);
    for (const o of OPTICS_MODES) {
      if (o === cur.optics) continue;
      if (o === "telescope" && spec && !spec.allowsTelescope) continue;
      nexts.push({ driver: cur.driver, optics: o, memento: cur.memento });
    }

    // Transition 3: Capture / restore CameraMemento (Photo, Multi-Exposure, Studio, ISS)
    nexts.push({ driver: cur.driver, optics: cur.optics, memento: !cur.memento });

    const targets: string[] = [];
    for (const n of nexts) {
      const nk = keyOf(n);
      targets.push(nk);
      transitions++;
      if (!seen.has(nk)) {
        seen.add(nk);
        reachableDrivers.add(n.driver);
        queue.push(n);
      }
    }
    adj.set(ck, targets);
  }

  // Reverse BFS from nominal state to guarantee every state can return to nominal
  const rev = new Map<string, string[]>();
  for (const [u, vs] of adj) {
    for (const v of vs) {
      const list = rev.get(v) ?? [];
      list.push(u);
      rev.set(v, list);
    }
  }
  const nominalKey = keyOf(init);
  const canReturn = new Set<string>([nominalKey]);
  const rq = [nominalKey];
  while (rq.length > 0) {
    const u = rq.shift()!;
    for (const prev of rev.get(u) ?? []) {
      if (!canReturn.has(prev)) {
        canReturn.add(prev);
        rq.push(prev);
      }
    }
  }
  const deadEnds = [...seen].filter((k) => !canReturn.has(k));

  return { states: seen.size, transitions, reachableDrivers, deadEnds };
}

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

  // CAM-6: BFS-REACHABILITY-AND-RETURN
  const bfs = bfsCameraStates(drivers);
  for (const d of drivers) {
    if (!bfs.reachableDrivers.has(d.id)) {
      violations.push({
        id: `cam6:unreachable-driver:${d.id}`,
        invariant: "CAM-6:BFS-REACHABILITY-AND-RETURN",
        severity: "error",
        subject: d.id,
        message: `PoseDriver "${d.id}" is unreachable in camera BFS.`,
      });
    }
  }
  for (const dead of bfs.deadEnds) {
    violations.push({
      id: `cam6:dead-end:${dead}`,
      invariant: "CAM-6:BFS-REACHABILITY-AND-RETURN",
      severity: "error",
      subject: dead,
      message: `Camera state "${dead}" cannot return to nominal (free-rig, normal, memento=false).`,
    });
  }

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
    bfsStates: bfs.states,
    bfsTransitions: bfs.transitions,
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
