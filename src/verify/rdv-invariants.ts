// The Shuttle's docking to the station, its invariants (docs/PLAN-NAVETTE-HELICOPTERES.md N12), read on the live controller; the explorer
// (tests/verify/shuttle-dock-explore.test.ts) judges every sequence of orders near the station by them:
//   DCK-1  it is somewhere, its motion a number; near the station it never closes faster than a rendezvous does (5 m/s);
//   DCK-2  its ring is under its payload bay doors: held by the station, they are open;
//   DCK-3  the docking autopilot's own state lives with it alone; held, no autopilot flies it;
//   DCK-4  the way under the station and round it: the Shuttle's, to the forward port, its turn over between none and one whole;
//   DCK-5  held, it is on the port: its ring within a centimetre, its axis within a tenth of a degree;
//   DCK-6  its cameras are only there with the station, each somewhere, its field a lens's;
//   DCK-7  its tanks between empty and full; the autopilot near the station fires no thruster at it;
//   DCK-9  its forward thrusters emptied (N36): armed first, never docked nor within 300 m of the station, never under another craft;
//   DCK-8  its optical sight: lit on the one mount that holds it, its light between none and full; the eye it is given inside the cabin.
import type { CameraController } from "../controls";
import { canFilm, rdvDirect, sighting } from "../controller/rdvcine";
import { fleet } from "../fleet";
import { LOADS } from "../shuttle/rcs-data";
import { M_METRES } from "../units";
import { VESSELS } from "../vessels";

export function dockViolations(c: CameraController): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  const say = (id: string, why: string) => out.push({ id, why });
  const P = c.activePoseNow();
  if (!P || ![...P.X, ...P.V, ...P.ax.flat()].every(Number.isFinite)) {
    say("DCK-1", "the craft nowhere");
    return out;
  }
  const g = c.dockInfo;
  if (g && !(Math.hypot(...g.vrel) < 5)) say("DCK-1", `${Math.hypot(...g.vrel).toFixed(2)} m/s from the station's port`);
  if (!c.pilot.omega.every(Number.isFinite)) say("DCK-1", "a turn that is no number");
  const D = c.dockAuto;
  const shuttle = fleet.active === "shuttle";
  const link = fleet.links.find((l) => l.a === "iss" && l.b === "shuttle");
  if (link && shuttle && !c.shuttleBay) say("DCK-2", "held by the station through shut doors");
  if (D && c.pilot.auto !== "dock") say("DCK-3", `the docking's state left under « ${c.pilot.auto} »`);
  if (link && shuttle && c.pilot.auto !== "none") say("DCK-3", `held, yet flown by « ${c.pilot.auto} »`);
  const R = D?.rdv;
  if (R) {
    if (!shuttle || D.target !== "iss" || D.port !== 0) say("DCK-4", `${fleet.active} round to the port ${D.port} of ${D.target}`);
    if (!(R.turned >= 0 && R.turned <= 2 * Math.PI + 1e-6)) say("DCK-4", `turned over by ${R.turned} rad`);
    if ((R.phase === "round" || R.phase === "axis") && R.turned < 2 * Math.PI - 1e-3) say("DCK-4", "round to the axis before its turn");
  }
  if (link && shuttle && c.docked && c.dockedView) {
    const V = c.dockedView;
    const p = VESSELS.shuttle.ports[link.pb]!;
    const on = (v: readonly number[]) => [0, 1, 2].map((k) => V.sh[0][k]! * v[0]! + V.sh[1][k]! * v[1]! + V.sh[2][k]! * v[2]!);
    const ring = on(p.centre).map((x, k) => (V.X[k]! - V.c[k]!) * M_METRES + x);
    if (Math.hypot(...ring) > 0.01) say("DCK-5", `the ring ${(100 * Math.hypot(...ring)).toFixed(1)} cm off its port`);
    const face = -on(p.axis).reduce((a, x, k) => a + x * V.a[k]!, 0);
    if (face < Math.cos(0.1 * (Math.PI / 180)))
      say("DCK-5", `the ring ${((Math.acos(face) * 180) / Math.PI).toFixed(2)}° off its port's axis`);
  }
  if (c.s.shipMount === "director" && c.cineOn) {
    const cam = rdvDirect(c);
    if (cam && !canFilm(c)) say("DCK-6", `the camera « ${cam} » with no station`);
    const o = c.cineOut;
    if (cam && (!o || ![...o.eye, ...o.aim, ...(o.up ?? [])].every(Number.isFinite))) say("DCK-6", `the camera « ${cam} » nowhere`);
    if (cam && !(c.cineFov !== null && c.cineFov >= 0.3 && c.cineFov <= 120)) say("DCK-6", `a field of ${c.cineFov}°`);
  }
  const E = c.shuttleProp.fwd;
  if (E.dump) {
    if (!E.arm) say("DCK-9", "its forward thrusters emptied, not armed");
    if (!shuttle || c.docked || link) say("DCK-9", `its forward thrusters emptied, ${shuttle ? "docked" : `the ${fleet.active} flown`}`);
    // (a metre a frame, at the fastest: the next frame stops it)
    if (g && g.range < 295) say("DCK-9", `its forward thrusters emptied ${g.range.toFixed(0)} m from the station`);
  }
  const X = c.arm.sight;
  const lit = X.lit(true);
  if (!(X.bright >= 0 && X.bright <= 1) || lit[X.mount === "fwd" ? 1 : 0] !== 0 || lit[X.mount === "fwd" ? 0 : 1] > 0 !== X.on)
    say("DCK-8", `on « ${X.mount} » (${X.on ? "lit" : "out"}), its reticles at ${lit}`);
  const box = VESSELS.shuttle.cabinBox!;
  if (sighting(c) && !c.cabinCam.eye!.every((x, k) => x >= box.lo[k]! && x <= box.hi[k]!)) say("DCK-8", "the eye out of the cabin");
  for (const [k, full] of Object.entries(LOADS)) {
    const kg = fleet.shuttle.kg[k as keyof typeof LOADS];
    if (!(kg >= 0 && kg <= full + 1e-6)) say("DCK-7", `the tank ${k} at ${kg} kg`);
  }
  if (D && shuttle && g && g.range < 60 && c.shuttleReal() && c.shuttleProp.dap.z !== "low" && !Number.isNaN(D.set))
    say("DCK-7", `${g.range.toFixed(0)} m from the station, thrusters free to fire at it`);
  return out;
}
