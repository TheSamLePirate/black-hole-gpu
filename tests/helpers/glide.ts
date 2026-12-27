// A glide from the entry's hand-over to Edwards's runway, flown frame by frame by the controller (tests/entry-glide.test.ts: the Ranger's;
// tests/shuttle-glide.test.ts: the Shuttle's).
import { APPROACH } from "../../src/controller/computer";
import { entryRecordStart } from "../../src/controller/entry-record";
import { spinAxis } from "../../src/controller/util";
import { ourGroundPose } from "../../src/game/place";
import { SITES } from "../../src/game/sites";
import { add, scale } from "../../src/math/vec3";
import { groundVelocity } from "../../src/system/our-surface";
import { M_METRES } from "../../src/units";
import type { VesselId } from "../../src/vessels";
import { flight } from "./flight";

const C = 299792458;

/**
 * A craft (the Ranger) handed over to its glide at a place in Edwards's runway frame [km: along its landing direction from the threshold,
 * across to its right], `hKm` over the ground, `speed` [m/s] along a heading `psiDeg` from the runway's [° right], falling `vs`.
 */
export function glideFrom(
  o: { alongKm: number; acrossKm: number; hKm: number; speed: number; vs: number; psiDeg: number },
  vessel: VesselId = "ranger",
  field = "Edwards",
) {
  const site = SITES.find((s) => s.name.startsWith(field))!;
  const D = Math.PI / 180;
  const g = ourGroundPose("earth", site.lat, site.lon, 0);
  const up = g.up;
  // (the site's north and east on its ground)
  const z = spinAxis("earth", 0) as [number, number, number];
  const k = z[0] * up[0] + z[1] * up[1] + z[2] * up[2];
  const nRaw = [z[0] - k * up[0], z[1] - k * up[1], z[2] - k * up[2]] as [number, number, number];
  const north = scale(nRaw, 1 / Math.hypot(...nRaw)) as [number, number, number];
  const east: [number, number, number] = [
    north[1] * up[2] - north[2] * up[1],
    north[2] * up[0] - north[0] * up[2],
    north[0] * up[1] - north[1] * up[0],
  ];
  const hd = (site.rwy ?? 0) * D;
  const along = add(scale(north, Math.cos(hd)), scale(east, Math.sin(hd))) as [number, number, number];
  const right: [number, number, number] = [
    along[1] * up[2] - along[2] * up[1],
    along[2] * up[0] - along[0] * up[2],
    along[0] * up[1] - along[1] * up[0],
  ];
  const X = add(
    add(add(g.X, scale(along, (o.alongKm * 1e3) / M_METRES)), scale(right, (o.acrossKm * 1e3) / M_METRES)),
    scale(up, (o.hKm * 1e3) / M_METRES),
  );
  const ps = o.psiDeg * D;
  const hdir = add(scale(along, Math.cos(ps)), scale(right, Math.sin(ps))) as [number, number, number];
  const vel = add(add(groundVelocity("earth", X, 0), scale(hdir, o.speed / C)), scale(up, o.vs / C));
  // (APPROACH_OFF=1: the approach as before its energy management — the A/B's other side)
  APPROACH.energy = process.env.APPROACH_OFF !== "1";
  // (APPROACH_NO=far,lead,…: those parts of it off)
  for (const k of ["brake", "far", "lead", "low", "high", "spiral"] as const)
    APPROACH[k] = !(process.env.APPROACH_NO ?? "").split(",").includes(k);
  const run = flight({ ...g, X, fwd: hdir, up, vel, landed: undefined }, false, vessel);
  const { c } = run;
  c.entrySite = site;
  c.pilot.auto = "none";
  c.pilot.setAuto("entry");
  c.entryRun = {
    phase: "glide",
    site,
    tBurn: 0,
    dv: 0,
    done: 0,
    guid: null,
    bank: 0,
    next: Infinity,
    alpha: 0.35,
    gPrev: null,
    short: 90e3,
    handover: 2.5,
  };
  entryRecordStart(c, site, { mach: 2.5, short: 90e3 });
  return run;
}

/** (TRACE=1) the flight's summary and a sample every 15 */
export function trace(c: ReturnType<typeof glideFrom>["c"]) {
  console.log(JSON.stringify(c.entryLog!.summary()));
  for (const q of c.entryLog!.samples.filter((_, i) => i % 15 === 0))
    console.log(
      `t ${q.t.toFixed(0)} ${q.leg} h ${((q.agl ?? 0) / 1e3).toFixed(1)} v ${q.v.toFixed(0)} M ${q.mach?.toFixed(2)} | along ${((q.app?.along ?? 0) / 1e3).toFixed(1)} across ${((q.app?.across ?? 0) / 1e3).toFixed(1)} | E ${((q.energy?.e ?? 0) / 1e3).toFixed(1)} need ${((q.energy?.need ?? 0) / 1e3).toFixed(1)} toGo ${((q.energy?.toGo ?? 0) / 1e3).toFixed(0)}${q.energy?.low ? " LOW" : ""} | brake ${q.airBrake.toFixed(2)} α ${q.alpha} γ ${q.gamma} γref ${q.gRef} bank ${q.bank}`,
    );
}
