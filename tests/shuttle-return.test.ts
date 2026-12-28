// The Space Shuttle back from orbit (docs/PLAN-NAVETTE-HELICOPTERES.md, N3), flown frame by frame by the controller: the deorbit planned with
// its own entry, the burn, the entry by its guidance (src/shuttle/entry-law.ts), the hand-over to the terminal guidance at Mach 2.5, the
// alignment cone, the landing, the stop. No page, no engine.
import { afterEach, expect, test } from "bun:test";
import { fleet } from "../src/fleet";
import { spinAxis } from "../src/controller/util";
import { advanceFrameClock } from "../src/frameclock";
import { ourGroundPose } from "../src/game/place";
import { SITES } from "../src/game/sites";
import { add, cross, scale } from "../src/math/vec3";
import { ourState } from "../src/system/our-side";
import { M_METRES } from "../src/units";
import { type MedsData, medsData } from "../src/shuttle/du/data";
import { MedsPages } from "../src/shuttle/du/pages";
import { flight, resetFlights, touchdown } from "./helpers/flight";
import { follow, stick } from "./helpers/hand";

afterEach(resetFlights);

type V3 = [number, number, number];
const D = Math.PI / 180;
const unit = (a: V3): V3 => scale(a, 1 / Math.hypot(...a)) as V3;

/** A circular orbit `km` up, `inc`° to the equator, northbound `lead`° of its turn before a field's latitude, its plane `off`° of longitude
 *  east of the field now. */
function orbit(field: string, km: number, inc: number, lead: number, off: number) {
  const site = SITES.find((s) => s.name.startsWith(field))!;
  const B = ourState("earth", 0);
  const c = B.pos as V3;
  const z = unit(spinAxis("earth", 0) as V3);
  const g = ourGroundPose("earth", 0, site.lon + off, 0);
  // (the node: on the equator, so far west that the climb to the field's latitude ends on its meridian)
  const u = unit(add(g.X as V3, c, -1) as V3);
  const east = cross(z, u) as V3;
  const wLat = Math.asin(Math.min(Math.sin(site.lat * D) / Math.sin(inc * D), 1));
  const dLon = Math.atan2(Math.cos(inc * D) * Math.sin(wLat), Math.cos(wLat));
  const node = add(scale(u, Math.cos(dLon)), scale(east, -Math.sin(dLon))) as V3;
  const q = add(scale(cross(z, node) as V3, Math.cos(inc * D)), scale(z, Math.sin(inc * D))) as V3;
  const w = wLat - lead * D;
  const up = add(scale(node, Math.cos(w)), scale(q, Math.sin(w))) as V3;
  const fwd = add(scale(node, -Math.sin(w)), scale(q, Math.cos(w))) as V3;
  const r = 6378137 + km * 1e3;
  const v = Math.sqrt(3.986004418e14 / r) / 299792458;
  const X = add(c, scale(up, r / M_METRES)) as V3;
  return { site, pose: { X, fwd, up, vel: add(B.vel as V3, scale(fwd, v)) as V3 } };
}

/** Its displays' data, every figure a number: those that are not, said. */
const pages = new MedsPages();
function displays(f: Pick<ReturnType<typeof flight>, "c" | "s">, mode: number): { d: MedsData; bad: string[] } {
  const d = medsData(f.c, f.s, {}, pages, new Date(0), { mode, elevon: [0, 0], flap: 34, rudder: 0, brakeCmd: 0, orbit: null })!;
  const bad = Object.entries(d).filter(
    ([, v]) =>
      (typeof v === "number" && !Number.isFinite(v)) || (Array.isArray(v) && v.some((x) => typeof x === "number" && !Number.isFinite(x))),
  );
  return { d, bad: bad.map(([k, v]) => `${k} ${v}`) };
}

for (const [name, field, km, inc, lead, off, hand] of [
  ["Edwards from the station's orbit", "Edwards", 420, 51.6, 230, 25, false],
  ["Kennedy from 300 km, a low inclination", "Kennedy", 300, 28.6, 230, 28, false],
  ["Kennedy, by hand from the entry on", "Kennedy", 300, 28.6, 230, 28, true],
] as const)
  test(`${name}: the deorbit, the entry, the landing${hand ? "" : ", all by itself"}`, async () => {
    const o = orbit(field, km, inc, lead, off);
    const F = flight({ ...o.pose, landed: undefined } as never, false, "shuttle");
    const { c, msgs } = F;
    c.entrySite = o.site;
    c.pilot.auto = "none";
    c.pilot.setAuto("entry");
    const seen: string[] = [];
    let g = 0,
      peak = 0,
      over: { mach: number; h: number; range: number } | null = null,
      bankMax = 0;
    const trace: string[] = [];
    const shown: { entry?: MedsData; final?: MedsData } = {};
    for (let i = 0; i < 30 * 1500; i++) {
      advanceFrameClock(1000 / 30);
      if (hand && c.entryRun && (c.entryRun.phase === "entry" || c.entryRun.phase === "glide")) {
        c.pilot.assist = true;
        c.pilot.throttle = 0;
        follow(c);
      } else if (hand) stick(c, 0, 0);
      c.flyShip(1 / 30, null as never);
      if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
      const R = c.entryRun;
      const LA = c.airFlight.last;
      if (R && seen.at(-1) !== R.phase) {
        seen.push(R.phase);
        if (R.phase === "glide" && LA) over = { mach: LA.out.mach, h: LA.h, range: R.law!.range };
      }
      if (R?.phase === "entry" && LA) {
        g = Math.max(g, c.airFlight.g);
        peak = Math.max(peak, LA.out.heat);

        bankMax = Math.max(bankMax, Math.abs(R.bankFlown ?? 0));
        if (process.env.TRACE && i % 300 === 0)
          trace.push(
            `${i} M ${LA.out.mach.toFixed(1)} h ${(LA.h / 1e3).toFixed(1)} α ${(LA.out.alpha / D).toFixed(1)} bank ${((R.bankFlown ?? 0) / D).toFixed(0)} D ${(LA.out.D / 98.5e3).toFixed(2)}/${R.law!.cmd?.dref.toFixed(2)} range ${(R.law!.range / 1e3).toFixed(0)} az ${(R.law!.delaz / D).toFixed(1)} el ${LA.out.trim?.elevon.toFixed(1)} fl ${((LA.out.trim?.flap ?? 0) / D).toFixed(1)} sb ${c.airBrake.toFixed(2)}`,
          );
      }
      // (what its displays say, once a second: the flight's own figures)
      if (i % 30 === 0 && R && LA) {
        const { d, bad } = displays(F, 304);
        expect(bad).toEqual([]);
        // (the height over the sea against the one over the ground, the relief and the geoid between them; the Mach number, the airspeed)
        expect(Math.abs(d.h / 3.28084 - LA.h)).toBeLessThan(3000);
        expect(d.mach).toBeCloseTo(LA.out.mach, 1);
        expect(d.pitch).toBeWithin(-90, 91);
        expect(d.heading).toBeWithin(0, 360.001);
        if (R.phase === "entry" && R.law?.cmd) shown.entry = d;
        if (R.taem?.leg === "final" && d.hRwy !== null && d.hRwy > 3000) shown.final = d;
      }
      if (c.ourLanded || c.airFlight.failure) break;
      await Promise.resolve();
    }
    if (process.env.TRACE) console.log(trace.join("\n"), "\n", seen.join(" "), over, { g, peak }, JSON.stringify(c.entryLog?.summary()));
    const td = touchdown(msgs);
    // (on the entry the way left and the drag asked; on the final about 295 kt, nose down, the runway ahead, the ladder's horizon over it)
    expect(shown.entry!.range!).toBeWithin(40, 70);
    expect(shown.entry!.dref!).toBeGreaterThan(5);
    expect(shown.final!.keas).toBeWithin(250, 330);
    expect(shown.final!.hdot).toBeLessThan(-100);
    expect(shown.final!.along!).toBeLessThan(0);
    expect(c.airFlight.failure).toBeNull();
    expect(seen).toEqual(["plan", "wait", "burn", "entry", "glide"]);
    expect(over!.h).toBeWithin(20e3, 28e3);
    expect(over!.range).toBeWithin(80e3, 115e3);
    expect(g).toBeLessThan(hand ? 2.5 : 2);
    // (W/m²: 50 to 60 W/cm² at the nose)
    expect(peak).toBeWithin(4.5e5, 6.5e5);
    // (its guidance asks a little lift down, now and then, in a reversal)
    expect(bankMax / D).toBeWithin(55, 100);
    // (what its thrusters drew, deorbit to touchdown: some still there, each side — they hold the yaw down to Mach 1)
    for (const k of ["rcsL", "rcsR"] as const) expect(fleet.shuttle.kg[k]).toBeWithin(50, 800);
    expect(td.said).toMatch(/Touchdown on Earth/);
    expect(td.sink!).toBeLessThanOrEqual(hand ? 2.5 : 1.5);
    const s = c.entryLog!.summary();
    expect(s.touchdown!.along).toBeWithin(100, 1500);
    expect(Math.abs(s.touchdown!.across)).toBeLessThan(15);
    expect(c.ourLanded).toBeTruthy();
  }, 840_000);
