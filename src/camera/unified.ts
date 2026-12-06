/**
 * UnifiedCamera facade (CAM-3 — cartographie-camera-100pct.md).
 *
 * Provides a single, coherent, read/write interface over the underlying camera
 * subsystems (CameraController, AirportDirector, ISS live feeds, Voyages, Cinematics,
 * Telescope & Optics), guaranteeing:
 *   - Exactly one active PoseDriver reported at any instant (CAM-1)
 *   - Unified Optics snapshot (fovDeg, focalMm, mode, exposureEV, autoExposure, dof) (CAM-2/CAM-3)
 *   - Safe, optics-locked mutations shared by UI, __bh, TARS, and Promo scripts
 */

import { airportState } from "../controller/airportview";
import type { CameraController } from "../controls";
import type { Settings } from "../settings";
import type { PoseDriverId } from "./graph/verify";
import { clampExposureEv, clampFovForOptics, focalMmToFov, fovToFocalMm, opticsModeOf, type OpticsMode } from "./optics";

export interface UnifiedOpticsState {
  mode: OpticsMode;
  fovDeg: number;
  focalMm: number;
  telescope: boolean;
  telescopeSpot: boolean;
  cameraLens: Settings["cameraLens"];
  exposureEv: number;
  autoExposure: boolean;
  dof: boolean;
}

export interface UnifiedCameraSnapshot {
  driver: PoseDriverId;
  spectating: boolean;
  piloting: boolean;
  shipMount: Settings["shipMount"];
  directorShot: Settings["cineShot"];
  rotation: Settings["rotation"];
  lookAt: boolean;
  target: Settings["target"];
  optics: UnifiedOpticsState;
}

/** Resolves the single active PoseDriver from live controller + settings state (CAM-1). */
export function resolveActivePoseDriver(camera: CameraController, settings: Settings): PoseDriverId {
  if (camera.scripted) return "promo-script";
  if (airportState()) return "airport-director";
  const vc = camera.viewController();
  const vs = vc.s;
  if (vs.issView && vs.issView !== "off") return "iss-feed";
  if (vc.voyage || vc.cineVoyage || camera.cinematic) return "voyage-cinematic";
  if (settings.ship && !camera.spectating) {
    return settings.shipMount === "director" ? "director" : "ship-mount";
  }
  if (!camera.piloting && vs.subjectView && vs.subjectView !== "around") return "subject-cam";
  return "free-rig";
}

/** Reads the unified optics state from the active view controller (respecting Spectator). */
export function readUnifiedOptics(camera: CameraController, settings: Settings): UnifiedOpticsState {
  const vs = camera.viewController().s;
  return {
    mode: opticsModeOf({ telescope: vs.telescope, cameraLens: settings.cameraLens }),
    fovDeg: vs.fov,
    focalMm: fovToFocalMm(vs.fov),
    telescope: vs.telescope,
    telescopeSpot: vs.telescopeSpot,
    cameraLens: settings.cameraLens,
    exposureEv: clampExposureEv(settings.exposure),
    autoExposure: settings.autoExposure,
    dof: settings.dof,
  };
}

/** Produces a complete, immutable snapshot of the unified camera state. */
export function snapshotUnifiedCamera(camera: CameraController, settings: Settings): UnifiedCameraSnapshot {
  const vs = camera.viewController().s;
  return {
    driver: resolveActivePoseDriver(camera, settings),
    spectating: camera.spectating,
    piloting: camera.piloting,
    shipMount: settings.shipMount,
    directorShot: settings.cineShot,
    rotation: vs.rotation,
    lookAt: vs.lookAt,
    target: vs.target,
    optics: readUnifiedOptics(camera, settings),
  };
}

/** Sets focal length [mm] through the unified optics conversion & active view controller. */
export function setUnifiedFocalMm(camera: CameraController, focalMm: number): number {
  const vc = camera.viewController();
  const fov = clampFovForOptics(focalMmToFov(focalMm), vc.s.telescope);
  vc.setFov(fov);
  return fov;
}
