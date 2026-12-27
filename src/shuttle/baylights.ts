// The lamps of a night's docking (docs/PLAN-NAVETTE-HELICOPTERES.md, N12): the payload bay's seven floodlights and the docking system's, on
// their switches (panel A7), and the station's own by Harmony's forward port. Seen by night: a lit bay under a dark station, and each
// lighting the other. Places in the ship's frame and in the station's [m]. Pure.

export type V3 = [number, number, number];
export interface Lamp {
  p: V3;
  /** its share: 1 a floodlight's */
  w: number;
}

/** each floodlight's switch, its place low on the bay's walls, over its floor, on its bulkhead (its nose end) */
export const BAY_FLOODS: { sw: string; lamp: Lamp }[] = [
  { sw: "light/pb-flood-port-fwd-switch", lamp: { p: [2.1, 2.0, 6.3], w: 0.55 } },
  { sw: "light/pb-flood-star-fwd-switch", lamp: { p: [-2.1, 2.0, 6.3], w: 0.55 } },
  { sw: "light/pb-flood-port-mid-switch", lamp: { p: [2.1, 2.0, 0.2], w: 0.55 } },
  { sw: "light/pb-flood-star-mid-switch", lamp: { p: [-2.1, 2.0, 0.2], w: 0.55 } },
  { sw: "light/pb-flood-port-aft-switch", lamp: { p: [2.1, 2.0, -5.9], w: 0.55 } },
  { sw: "light/pb-flood-star-aft-switch", lamp: { p: [-2.1, 2.0, -5.9], w: 0.55 } },
  { sw: "light/pb-flood-port-fwd-bhd-switch", lamp: { p: [-0.9, 4.6, 10.2], w: 0.6 } },
  { sw: "light/pb-flood-docking-bright-switch", lamp: { p: [0.9, 4.6, 10.2], w: 1.6 } },
];
export const FLOOD_SWITCHES = BAY_FLOODS.map((q) => q.sw);

/** the station's, about its forward port (x its way, y starboard, z the Earth) */
export const STATION_LAMPS: Lamp[] = [
  { p: [13.6, 2.6, 3.2], w: 1.1 },
  { p: [13.6, -2.6, 3.2], w: 1.1 },
];

/** At most this many on the craft and the station (ship.wgsl S.flood, station.wgsl u.flood). */
export const LAMPS_MAX = 6;
/** The lamps lit, each pair of the bay's one lamp in its middle: the light of two, four places left for the others. */
export function bayLamps(lit: (sw: string) => boolean): Lamp[] {
  const out: Lamp[] = [];
  for (let k = 0; k < 6; k += 2) {
    const on = BAY_FLOODS.slice(k, k + 2).filter((q) => lit(q.sw));
    if (!on.length) continue;
    const x = on.reduce((a, q) => a + q.lamp.p[0], 0) / on.length;
    out.push({ p: [x, on[0]!.lamp.p[1], on[0]!.lamp.p[2]], w: on.reduce((a, q) => a + q.lamp.w, 0) });
  }
  for (const q of BAY_FLOODS.slice(6)) if (lit(q.sw)) out.push(q.lamp);
  return out;
}

/** How lit they show, by the Sun's disc in sight (0 … 1): whole in the Earth's shadow, gone in the light of day. */
export const lampLevel = (sun: number) => (1 - Math.min(Math.max(sun, 0), 1)) ** 3;
