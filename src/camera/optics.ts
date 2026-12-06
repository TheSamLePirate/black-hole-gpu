/**
 * Unified Camera Optics & Memento primitives (CAM-1 — cartographie-camera-100pct.md).
 *
 * Single source of truth for:
 *   - 35 mm focal length <-> vertical FOV [deg] conversion (35 mm frame half-height = 12 mm)
 *   - Canonical FOV bounds for normal lens vs telescope eyepiece
 *   - Strict telescope optical lock (no pose driver / speed-FOV kick may override FOV while telescope is active)
 *   - Exposure EV clamping
 *   - Extended CameraMemento fields (including sidereal star tracking & pre-telescope saved FOV)
 */

export const FRAME_HALF_HEIGHT_MM = 12;

export const FOV_MIN_NORMAL = 1;
export const FOV_MAX_NORMAL = 150;
export const FOV_MIN_TELE = 0.02;
export const FOV_MAX_TELE = 20;

export const EXPOSURE_EV_MIN = -6;
export const EXPOSURE_EV_MAX = 6;

export type OpticsMode = "normal" | "gopro" | "telescope";

/** Equivalent 35 mm focal length [mm] for a vertical field of view [°]. */
export function fovToFocalMm(fovDeg: number): number {
  const clamped = Math.min(FOV_MAX_NORMAL, Math.max(FOV_MIN_TELE, fovDeg));
  return FRAME_HALF_HEIGHT_MM / Math.tan((clamped * Math.PI) / 360);
}

/** Vertical field of view [°] for a 35 mm equivalent focal length [mm]. */
export function focalMmToFov(focalMm: number): number {
  const safeMm = Math.max(0.5, focalMm);
  return (360 / Math.PI) * Math.atan(FRAME_HALF_HEIGHT_MM / safeMm);
}

/** Clamps a vertical FOV [°] to the valid range for the active optics mode. */
export function clampFovForOptics(fovDeg: number, telescope: boolean): number {
  const lo = telescope ? FOV_MIN_TELE : FOV_MIN_NORMAL;
  const hi = telescope ? FOV_MAX_TELE : FOV_MAX_NORMAL;
  return Math.min(hi, Math.max(lo, fovDeg));
}

/**
 * Optical lock predicate (CAM-2): while the telescope eyepiece is active,
 * automatic pose-driver FOV overrides (Director dynamic FOV, padlock, target zoom,
 * Cinemachine speed-FOV kick, gamepad R3 zoom) MUST NOT overwrite the telescope FOV.
 */
export function canDriverOverrideFov(telescope: boolean): boolean {
  return !telescope;
}

/** Canonical exposure EV clamp shared by Photo Mode, CameraPanel, and Telescope. */
export function clampExposureEv(ev: number): number {
  return Math.min(EXPOSURE_EV_MAX, Math.max(EXPOSURE_EV_MIN, ev));
}

/** Current high-level optics mode derived from settings. */
export function opticsModeOf(s: { telescope: boolean; cameraLens?: string }): OpticsMode {
  if (s.telescope) return "telescope";
  if (s.cameraLens === "gopro") return "gopro";
  return "normal";
}
