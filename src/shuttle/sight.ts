// The Space Shuttle's crew optical alignment sight (COAS — docs/PLAN-NAVETTE-HELICOPTERES.md, N26; Shuttle Crew Operations Manual, 2.13): one
// instrument on one of two mounts, by the commander's window along the nose or under the aft overhead window along the docking axis; its
// reticle, ten degrees across with a mark each degree, focused at infinity (ship.wgsl coasSight) — the station's docking target, a star,
// Hubble are read in degrees off the axis whatever the eye does behind the glass. Its state, where its eye stands. Pure.

type V3 = [number, number, number];
export type SightMount = "fwd" | "aft";

/** where the eye stands behind it (ship frame [m]), and which way it then looks (yaw, pitch [°]: the look goes no higher than 85) */
export const SIGHT_EYE: Record<SightMount, { eye: V3; look: [number, number] }> = {
  fwd: { eye: [0.7927, 5.146, 12.154], look: [0, 0] },
  aft: { eye: [-0.269, 5.528, 10.86], look: [180, 85] },
};

export class Sight {
  mount: SightMount = "fwd";
  on = false;
  /** the reticle's light 0…1, its daylight filter in */
  bright = 1;
  filter = false;

  /** A mount's switch: on, it is brought there; off, dark where it is. */
  set(mount: SightMount, on: boolean) {
    if (on) this.mount = mount;
    if (on || this.mount === mount) this.on = on;
  }
  dim(by: number) {
    this.bright = Math.min(Math.max(Math.round((this.bright + by) * 10) / 10, 0), 1);
  }
  /** How bright each mount's reticle is drawn, forward, aft (its power given) */
  lit(power: boolean): [number, number] {
    const l = this.on && power ? 0.25 + 0.75 * this.bright : 0;
    return this.mount === "fwd" ? [l, 0] : [0, l];
  }
}
