// Attach points of the camera on the spaceship (the craft flown: vessels.ts — the Ranger's here).
import { VESSELS, type VesselId } from "./vessels";
import { cross, dot, sub } from "./math/vec3";
import { t } from "./i18n";

export type V3 = [number, number, number];

/**
 * Attach points: eye and aim in the ship's frame (x to its left, y up, z towards the nose; ≈ metres),
 * a short name for the flight displays.
 */
export const MOUNTS = {
  // (inside: the pilot's seat — the Ranger's cabin drawn instead of its hull)
  cockpit: { label: t("Cockpit, the pilot's seat"), short: t("Cockpit"), eye: [1.0, 1.45, 3.1], aim: [1.0, 1.22, 13] },
  // (inside, free: the keys move the camera about the cabin — the ship flies on —, the drag turns the look)
  cabin: { label: t("Cabin, free — the keys move about it"), short: t("Cabin"), eye: [1.0, 1.45, 3.1], aim: [1.0, 1.45, 13] },
  quarter: { label: t("Hull quarter (film)"), short: t("Film"), eye: [6.2, 3.9, -10.5], aim: [-3.5, 2.6, 14] },
  chase: { label: t("Chase, above the tail"), short: t("Chase"), eye: [0, 4.4, -13.5], aim: [0, 1.3, 12] },
  dorsal: { label: t("Dorsal, behind the cockpit"), short: t("Dorsal"), eye: [0, 3.7, -3.0], aim: [0, 2.4, 20] },
  wing: { label: t("Wingtip"), short: t("Wing"), eye: [-6.2, 2.3, -6.5], aim: [-0.5, 1.0, 14] },
  belly: { label: t("Belly"), short: t("Belly"), eye: [0.6, -0.55, -4.5], aim: [0.2, -0.1, 20] },
  rear: { label: t("Nose, looking back"), short: t("Rear"), eye: [0, 2.0, 11.2], aim: [0, 1.5, -6] },
  // (an airliner's own — the A320's, PLAN-A320 A13: a passenger at a window over the wing, the main gear from under the
  // belly, the top of the fin looking forward)
  passenger: {
    label: t("Passenger, at a window over the wing"),
    short: t("Window seat"),
    eye: [2.2, 3.14, 1.69],
    aim: [20.9, 0.5, -5.5],
    only: ["a320"],
  },
  gear: { label: t("Main gear, from under the belly"), short: t("Gear"), eye: [0.6, -0.4, 6], aim: [4.3, -1.1, 0.5], only: ["a320"] },
  tail: { label: t("Fin top, looking forward"), short: t("Fin top"), eye: [0, 12.3, -17.5], aim: [0, 3.5, 25], only: ["a320"] },
  // (the Shuttle's arm's: on its hand, on its elbow — their poses move with it: controller/arm.ts armCamera)
  armEnd: { label: t("Arm's camera, on its hand"), short: t("Arm: hand"), eye: [2.7, 4.6, -5], aim: [2.7, 4.6, -15], only: ["shuttle"] },
  armElbow: { label: t("Arm's camera, on its elbow"), short: t("Arm: elbow"), eye: [2.7, 4.8, 2], aim: [2.7, 4.6, -5], only: ["shuttle"] },
  // (the docking camera: in the rear hatch, on its axis, looking out — the port to back onto)
  dock: { label: t("Docking camera, rear hatch"), short: t("Dock"), eye: [0.04, 1.11, -5.5], aim: [0.04, 1.11, -40] },
  // outside the ship (controls.ts: their poses move — around it: drag turns about it, the wheel its
  // distance; free: the keys move the camera, the drag turns it; it follows the ship's motion)
  around: { label: t("Outside, around the ship"), short: t("Around"), eye: [0, 9, -42], aim: [0, 1.5, 0], outside: "around" },
  free: { label: t("Outside, free"), short: t("Free"), eye: [18, 6, -36], aim: [0, 1.5, 0], outside: "free" },
  // (a fly-by: the camera stands still where the ship will pass — in the frame of the body it flies by —,
  // turns to follow it, and waits for it further on once it is gone)
  flyby: { label: t("Fly-by, the ship passing"), short: t("Fly-by"), eye: [22, 6, 40], aim: [0, 1.5, 0], outside: "flyby" },
  // (the docking camera of what the ship docks to — the space station, another craft: on the nearest
  // port's axis, looking out at the ship coming in, moving with it; elsewhere, around the ship)
  // (the film's cameras — cine/brain.ts: a chase that lags the turns, a fly-by, a launch tracked from the
  // ground, the planet's limb behind the craft, the destination behind it, a slow orbit — the director
  // choosing among them by the flight's phase, or one held: settings.cineShot)
  director: {
    label: t("Director: the film's cameras — chase, fly-by, launch tracking, the planet, the destination"),
    short: t("Director"),
    eye: [0, 9, -42],
    aim: [0, 1.5, 0],
    outside: "director",
  },
  // (a fight's lens: from behind the craft, on what it shoots at — its missile's target, what it shot down falling,
  // crashing, a ship sinking —, zoomed to it; nothing to look at: as the chase — controller/piloting.ts)
  target: {
    label: t("On the target: the lens on the shot, the fall, the crash"),
    short: t("On the target"),
    eye: [0, 6, -22],
    aim: [0, 1.5, 40],
    outside: "target",
  },
  // (the missile's view: behind our last missile in flight, a few metres off its tail, looking along its nose — its fins
  // working, its plume, the target growing ahead —; held where it ended a moment; none fired: on the target, as above —
  // controller/piloting.ts, controller/combat.ts missileShip)
  missile: {
    label: t("On the missile: behind our last missile, its fins and its plume, the target ahead"),
    short: t("Missile"),
    eye: [0, 6, -22],
    aim: [0, 1.5, 40],
    outside: "missile",
  },
  station: {
    label: t("Docking camera, on the target's port (the ISS, a craft)"),
    short: t("Port cam"),
    eye: [0, 9, -42],
    aim: [0, 1.5, 0],
    outside: "station",
  },
} satisfies Record<string, { label: string; short: string; eye: V3; aim: V3; outside?: OutsideView; only?: VesselId[] }>;
/** The views from outside the ship: around it, free, a fly-by. */
export type OutsideView = "around" | "free" | "flyby" | "station" | "director" | "target" | "missile";
export type Mount = keyof typeof MOUNTS;
export const MOUNT_KEYS = Object.keys(MOUNTS) as Mount[];

/** A camera placement on the ship (an attach point, or between two while the view moves). */
export interface MountPose {
  eye: V3;
  aim: V3;
  /** the camera's up (ship frame; none: the ship's own — the director's shots keep the horizon) */
  up?: V3;
}

/** The craft flown (vessels.ts): its own places for the attach points on the hull. */
let mountVessel: VesselId = "ranger";
export const mountVesselNow = () => mountVessel;
export function setMountVessel(id: VesselId) {
  mountVessel = id;
}
/** The attach points of the craft flown (some are one craft's own: the A320's window, gear and tail). */
export function mountKeys(): Mount[] {
  return MOUNT_KEYS.filter((m) => {
    const only = (MOUNTS[m] as { only?: VesselId[] }).only;
    return !only || only.includes(mountVessel);
  });
}
/** An attach point on the craft flown: its eye and aim (the outside views: the table's defaults). */
export function mountPose(m: Mount): MountPose {
  // (another craft's own view kept from it — the A320's window on the Ranger —: the chase)
  const only = (MOUNTS[m] as { only?: VesselId[] }).only;
  if (only && !only.includes(mountVessel)) m = "chase";
  const own = (VESSELS[mountVessel].mounts as Record<string, MountPose | undefined>)[m];
  return own ?? (MOUNTS[m] as MountPose);
}

export type M3 = [V3, V3, V3]; // rows

const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * Ship → camera frame C (x right, y up, z forward): rows = the camera's axes in the ship's frame,
 * and the translation. `lookYaw` / `lookPitch` [deg]: the camera turned on its mount (free look;
 * positive: to the right / up).
 */
export function shipToCamera(m: Mount | MountPose, lookYaw = 0, lookPitch = 0): { S: M3; t: V3 } {
  const { eye, aim, up: upWant } = typeof m === "string" ? mountPose(m) : m;
  const fwd = norm(sub(aim, eye));
  // the ship's right (−x) on the screen's right: like the tracer's camera basis, (right, up, forward)
  // is left-handed in a right-handed frame (the screen's x right, y up, z into it); looking straight up
  // or down the ship (the Lander's hatch camera), its nose at the image's top
  const wu = upWant && Math.hypot(...cross(fwd, upWant)) > 0.05 ? upWant : null;
  const right = norm(cross(fwd, wu ?? (Math.abs(fwd[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0])));
  const up = cross(right, fwd);
  let S: M3 = [right, up, fwd];
  if (lookYaw || lookPitch) {
    const y = (lookYaw * Math.PI) / 180;
    const p = (lookPitch * Math.PI) / 180;
    // the turned camera's axes in the mount's frame
    const f: V3 = [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)];
    const r: V3 = [Math.cos(y), 0, -Math.sin(y)];
    const L: M3 = [r, cross(f, r), f];
    S = L.map((row) => [0, 1, 2].map((k) => row[0] * S[0][k]! + row[1] * S[1][k]! + row[2] * S[2][k]!) as V3) as M3;
  }
  return { S, t: S.map((row) => -dot(row, eye)) as V3 };
}

/** A ship axis (ship frame, e.g. [0, 0, 1]: the nose) in camera coordinates. */
export function shipAxis(S: M3, e: V3): V3 {
  return [dot(S[0], e), dot(S[1], e), dot(S[2], e)];
}
