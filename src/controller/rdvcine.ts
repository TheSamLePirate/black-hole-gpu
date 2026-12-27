// The CameraController — the Shuttle's docking filmed (docs/PLAN-NAVETTE-HELICOPTERES.md, N12): the « director » view cut by the docking's
// own cameras (src/shuttle/rdv-cameras.ts) from the station's neighbourhood to the latches, and after. Nothing here acts on the flight.
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { t } from "../i18n";
import { dot as dot3, lin, sub as sub3 } from "../math/vec3";
import type { Vec3 } from "../physics";
import { SIGHT_EYE, type SightMount } from "../shuttle/sight";
import { type RdvCamId, rdvCut, rdvPose, type RdvScene, type V3 } from "../shuttle/rdv-cameras";
import { M_METRES } from "../units";

/** its clock: the phase filmed, since when (the view's clock [s]) */
export class RdvCine {
  phase: RdvScene["phase"] | null = null;
  since = 0;
  /** (__bh.rdvCam) one camera held, its own time from there; null: cut by the docking */
  held: RdvCamId | null = null;
}

export const RDV_CAM_NAMES: Record<RdvCamId, () => string> = {
  arrival: () => t("behind the orbiter, the station ahead"),
  window: () => t("the station's window"),
  beside: () => t("beside the orbiter"),
  below: () => t("under the orbiter"),
  truss: () => t("the station's truss"),
  profile: () => t("both from aside"),
  bay: () => t("the payload bay"),
  port: () => t("beside the port"),
  ring: () => t("the docking ring"),
  round: () => t("round the two docked"),
};

/** The docking as its director reads it; null: another craft, no station near. */
export function rdvScene(c: CameraController): RdvScene | null {
  if (fleet.active !== "shuttle") return null;
  const g = c.docked ? c.dockedView : c.dockInfo;
  if (!g?.A || ("kind" in g && g.kind !== "iss")) return null;
  const on = (v: Vec3): V3 => [dot3(v, g.A![0]), dot3(v, g.A![1]), dot3(v, g.A![2])];
  const at = on(lin(sub3(g.X, g.c), M_METRES, g.X, 0));
  const D = c.dockAuto;
  const phase: RdvScene["phase"] = c.docked ? "docked" : D?.rdv && D.rdv.phase !== "axis" ? D.rdv.phase : "axis";
  const R = c.rdvCine;
  if (R.phase !== phase || c.cineClock < R.since) {
    R.phase = phase;
    R.since = c.cineClock;
  }
  return {
    phase,
    age: c.cineClock - R.since,
    turned: D?.rdv?.turned ?? 0,
    along: c.docked ? 0 : (c.dockInfo?.along ?? 0),
    at,
    ax: [on(g.sh[0]), on(g.sh[1]), on(g.sh[2])],
  };
}

/** Whether the docking has cameras of its own now: the Shuttle by the station, or docked to it. */
export const canFilm = (c: CameraController): boolean => fleet.active === "shuttle" && (c.docked || c.dockInfo?.kind === "iss");
/** Filmed by its cameras, or no more (the docking panel's button, the craft's wheel): what to say. */
export function dockFilm(c: CameraController): string {
  if (!canFilm(c)) return t("Docking cameras: the Shuttle by the station only");
  const on = !dockFilmed(c);
  if (on) c.s.cineShot = "auto";
  c.s.shipMount = on ? "director" : "cabin";
  c.viewReset();
  return on ? t("The docking's cameras: cut on the approach") : t("The docking's cameras off: at the aft station");
}
/** The optical alignment sight: brought to a mount and lit, the eye behind it (or already there: put out, the eye left where it is); « off »: put
 *  out. What to say. */
export function sightLook(c: CameraController, at: SightMount | "off" = "aft"): string {
  if (fleet.active !== "shuttle") return t("Optical sight: the Space Shuttle's");
  const S = c.arm.sight;
  if (at === "off") {
    S.on = false;
    return t("Optical sight: off");
  }
  S.set(at, true);
  const { eye, look } = SIGHT_EYE[at];
  c.s.shipMount = "cabin";
  c.s.lookAt = false;
  c.viewReset();
  c.cabinCam = { eye: [...eye], vel: [0, 0, 0] };
  c.setLook(...look);
  return at === "aft" ? t("Optical sight: overhead, along the docking axis") : t("Optical sight: by the window, along the nose");
}
/** The eye behind the sight, lit. */
export const sighting = (c: CameraController): boolean =>
  fleet.active === "shuttle" &&
  c.s.shipMount === "cabin" &&
  c.arm.sight.on &&
  !!c.cabinCam.eye?.every((x, k) => Math.abs(x - SIGHT_EYE[c.arm.sight.mount].eye[k]!) < 0.05);

export const dockFilmed = (c: CameraController): boolean =>
  canFilm(c) && c.s.shipMount === "director" && (c.s.cineShot ?? "auto") === "auto";

/** The director's view, cut by the docking: placed (cineOut, cineFov) and which camera; null: none near, or a shot of the flight's held. */
export function rdvDirect(c: CameraController): RdvCamId | null {
  if ((c.s.cineShot ?? "auto") !== "auto") return null;
  const s = rdvScene(c);
  if (!s) return null;
  const held = c.rdvCine.held;
  const { id, age } = held ? { id: held, age: s.age % 13 } : rdvCut(s);
  const p = rdvPose(id, s, age);
  const ship = (v: V3): V3 => [dot3(v, s.ax[0]), dot3(v, s.ax[1]), dot3(v, s.ax[2])];
  const rel = (q: V3): V3 => ship([q[0] - s.at[0], q[1] - s.at[1], q[2] - s.at[2]]);
  c.cineOut = { eye: rel(p.eye), aim: rel(p.aim), up: ship(p.up) };
  c.cineFov = Math.min(Math.max(p.fov / c.cineZoom, 0.3), 120);
  return id;
}
