// The lighthouses about the view each frame (docs/PLAN-PHARES-AAA.md PH3): their tiles asked for about the eye
// (world/lighthouses/tiles.ts), their lamps computed (world/lighthouses/lamps.ts) and handed to the renderer
// (renderer.lighthouseLamps). Their clock: the UTC wall clock (Sam, 19 Dec 2026: the same phase for every player — two players
// of a room see the same flash), held while the game's time is stopped.

import type { CameraController } from "../controls";
import type { Settings } from "../settings";
import { geoidDeg } from "../system/geoid-grid";
import { type Lamp, lighthouseLamps } from "../world/lighthouses/lamps";
import { lighthousesAbout } from "../world/lighthouses/tiles";
import type { Vec3 } from "../math/vec3";
import { earthView } from "./netcraft";

/** the lighthouses looked at within this of the eye [m] (a 32 nmi light: 59 km; its geographic range from 2 m: ~40 km) */
export const LIGHTHOUSE_REACH = 80_000;
/** the visibility taken when no weather is known [m] (a clear day's) */
export const DEFAULT_VISIBILITY = 20_000;

/** What the frame did (the debugger, `__bh.lighthouses.state()`): the lighthouses about, the lamps drawn and lit now. */
export const lighthouseStats = { about: 0, lamps: 0, lit: 0, t: 0, visibility: DEFAULT_VISIBILITY, eyeMsl: 0 };

let held: number | null = null;

/** The lamps this frame — none off the Earth, with the setting off, or the title screen's. `running`: the game's time runs. */
export function lighthouseFrame(view: CameraController, s: Settings, running: boolean): Lamp[] {
  const t = running || held === null ? Date.now() / 1000 : held;
  held = running ? null : t;
  if (!s.lighthouses) return none();
  const E = earthView(view);
  const g = view.geoNow();
  if (!E || !g) return none();
  const about = lighthousesAbout(g.lat, g.lon, LIGHTHOUSE_REACH);
  const visibility = view.weatherNow?.visibility ?? DEFAULT_VISIBILITY;
  const lamps = lighthouseLamps(
    about,
    {
      lat: g.lat,
      lon: g.lon,
      eyeMsl: g.alt,
      p0: E.p0 as Vec3 as [number, number, number],
      toCam: (v) => E.toCam(E.toHome(v as Vec3)) as [number, number, number],
      geoid: (la, lo) => geoidDeg(la, lo),
    },
    { visibility, t, reach: LIGHTHOUSE_REACH },
  );
  Object.assign(lighthouseStats, {
    about: about.length,
    lamps: lamps.length,
    lit: lamps.filter((l) => l.lux > 0).length,
    t,
    visibility,
    eyeMsl: g.alt,
  });
  return lamps;
}

function none(): Lamp[] {
  Object.assign(lighthouseStats, { about: 0, lamps: 0, lit: 0 });
  return [];
}
