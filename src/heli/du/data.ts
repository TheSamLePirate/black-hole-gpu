// What the H145's displays show (docs/PLAN-NAVETTE-HELICOPTERES.md, H4): the flight's figures gathered once a frame, in the crew's units —
// knots, feet, feet a minute, hectopascals, kilograms, degrees Celsius, bars, as the craft's own displays have them whatever the game's
// units are. The displays (fnd.ts, vms.ts, map.ts, stby.ts, gtn.ts) read nothing else.

import type { CameraController } from "../../controls";
import { type NdExtra, ndExtra } from "../../a320/du/nd-data";
import { geoidN } from "../../system/geoid-grid";
import { LIMITS } from "../h145";
import { avionics, busLive, type HeliSystems, type Lamp, lampsOf } from "../systems";
import type { HeliPages } from "./pages";
import { type Relief, reliefAround } from "./relief";

export const FT = 3.28084;
export const KT = 1.943844;

export interface HeliDuData {
  t: number;
  date: Date;
  /** the displays' power: each bus's avionics */
  power: [boolean, boolean];
  bus: [boolean, boolean];
  pages: HeliPages;
  sys: HeliSystems;
  lamps: Record<Lamp, boolean>;
  // ---- the attitude [°], the heading, the track [°]
  pitch: number;
  roll: number;
  heading: number;
  track: number;
  slip: number;
  // ---- the air's speed, over the ground [kt]; ahead, to the right [kt]
  ias: number;
  gs: number;
  ahead: number;
  right: number;
  /** the altitude with the setting [ft], its rate [ft/min], over the ground [ft] (null past 2 500) */
  alt: number;
  vs: number;
  ra: number | null;
  baro: number;
  wind: { from: number; kt: number } | null;
  // ---- the rotor [%], the torque of each [% of what one may give], the first limit 0 … 10 (10: it), its name
  nr: number;
  torque: [number, number];
  fli: [number, number];
  engines: readonly [boolean, boolean];
  fuel: number;
  mass: number;
  oat: number;
  vne: number;
  // ---- the control system: its way, what it holds
  mode: string;
  holds: { place: boolean; height: boolean; heading: boolean };
  ap: { hdg: number | null; ias: number | null; alt: number | null; vs: number | null; crht: number | null } | null;
  go: { name: string; land: boolean; phase: string; dist: number } | null;
  onGround: boolean;
  doors: number[];
  lat: number;
  lon: number;
  nd: NdExtra | null;
  relief: Relief | null;
  units: "metric" | "aero";
}

/** gathered; null: no helicopter flown */
export function heliDuData(c: CameraController, pages: HeliPages, date: Date, t: number): HeliDuData | null {
  const H = c.heliNow();
  const R = c.heliRun;
  if (!H || !R) return null;
  const S = R.sys;
  const F = R.flight;
  const gs = Math.hypot(H.ahead, H.right);
  const D = 180 / Math.PI;
  const v = F.state.v;
  // (over the sea; the setting moves it: 27 ft a hectopascal)
  const sea = H.h - geoidN(H.lat / D, H.lon / D);
  const w = c.windNow;
  const map = pages.mfd.some((m) => m.on && m.terrain && (m.page === "NAVD" || m.page === "DMAP"));
  const range = Math.max(...pages.mfd.filter((m) => m.page === "NAVD" || m.page === "DMAP").map((m) => m.range), 2);
  const one = H.engines[0] !== H.engines[1];
  const most = one ? LIMITS.oei2min : LIMITS.takeoff;
  return {
    ...{ t, date, pages, sys: S, power: [avionics(S, 0), avionics(S, 1)], bus: [busLive(S, 0), busLive(S, 1)] },
    lamps: lampsOf(S, { engines: H.engines, nr: H.nr, onGround: H.onGround, held: H.mode !== "off" }),
    ...{ pitch: H.pitch, roll: H.bank, heading: H.heading },
    track: gs > 1 ? (Math.atan2(v[0]!, v[1]!) * D + 360) % 360 : H.heading,
    slip: F.sensed().slip,
    ...{ ias: Math.max(H.air * Math.sqrt(F.air(H.h).rho / 1.225), 0) * KT, gs: gs * KT, ahead: H.ahead * KT, right: H.right * KT },
    ...{ alt: sea * FT + (S.sw.baro - 1013.25) * 27.3, vs: H.climb * FT * 60 },
    ra: H.agl * FT < 2500 ? Math.max(H.agl, 0) * FT : null,
    baro: S.sw.baro,
    wind: w ? { from: w.from, kt: w.speed * KT } : null,
    ...{ nr: H.nr * 100, torque: [H.torque[0]! * 100, H.torque[1]! * 100] },
    fli: [0, 1].map((k) => firstLimit(H.torque[k]! / most, S.tot[k as 0], S.n1[k as 0])) as [number, number],
    ...{ engines: H.engines as unknown as [boolean, boolean], fuel: H.fuel, mass: H.mass, oat: oatOf(H.h) },
    vne: (H.engines.every(Boolean) ? LIMITS.vne : H.engines.some(Boolean) ? LIMITS.vneOei : LIMITS.vneOff) * KT,
    ...{ mode: H.mode, holds: H.holds, onGround: H.onGround, doors: H.doors, lat: H.lat, lon: H.lon },
    ap: H.ap && {
      ...{ hdg: H.ap.hdg, ias: H.ap.ias === null ? null : H.ap.ias * KT, alt: H.ap.alt === null ? null : H.ap.alt * FT },
      ...{ vs: H.ap.vs === null ? null : H.ap.vs * FT * 60, crht: H.ap.crht === null ? null : H.ap.crht * FT },
    },
    go: H.go,
    nd: ndExtra(c),
    relief: map ? reliefAround(H.lat, H.lon, range) : null,
    units: "aero",
  };
}
/** the standard air's, by the height [°C] */
export const oatOf = (h: number) => 15 - 6.5 * Math.min(Math.max(h, -400), 11_000) * 1e-3;
/** the nearest of its limits, 10 at it: the torque's share, the gas's heat (it takes off up to 925 °C), its speed (104 %) */
export const firstLimit = (torque: number, tot: number, n1: number) => 10 * Math.max(torque, tot / 925, n1 < 30 ? 0 : (n1 - 30) / 74);
