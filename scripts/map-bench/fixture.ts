import type { JetMapData } from "../../src/ui/jetmap";
export const DEFAULTS = { approachProfile: false, approachPathOnMap: true, trails: true };
const D = Math.PI / 180;
const PLACES: Record<string, { lat: number; lon: number; alt: number; hdg: number; gs: number }> = {
  alps: { lat: 45.9, lon: 6.62, alt: 2600, hdg: 72, gs: 170 },
  marseille: { lat: 43.32, lon: 5.42, alt: 1500, hdg: 305, gs: 140 },
  nice: { lat: 43.62, lon: 7.12, alt: 900, hdg: 214, gs: 90 },
  paris: { lat: 48.9, lon: 2.4, alt: 1200, hdg: 60, gs: 120 },
  moon: { lat: 9.2, lon: -18.4, alt: 40_000, hdg: 268, gs: 1650 },
  mars: { lat: -5.2, lon: 138.2, alt: 9000, hdg: 40, gs: 400 },
  la: { lat: 33.93, lon: -118.3, alt: 800, hdg: 262, gs: 80 },
};
/** A flight's picture, made up: a turn behind, a turn ahead, a plan, some tracks. */
export function fixture(at: string): JetMapData {
  const P = PLACES[at] ?? PLACES.alps!;
  const go = (la: number, lo: number, h: number, m: number) =>
    [la + (Math.cos(h) * m) / 111195, lo + (Math.sin(h) * m) / (111195 * Math.cos(la * D))] as const;
  const trail = [],
    pred = [];
  let la = P.lat,
    lo = P.lon,
    h = P.hdg * D;
  for (let k = 0; k < 60; k++) {
    trail.unshift({ lat: la, lon: lo, alt: Math.max(300, P.alt - k * 28), t: -k * 5 });
    h -= 0.02;
    [la, lo] = go(la, lo, h + Math.PI, P.gs * 5);
  }
  (la = P.lat), (lo = P.lon), (h = P.hdg * D);
  for (let k = 0; k <= 36; k++) {
    pred.push({ lat: la, lon: lo, alt: P.alt, t: k * 5 });
    h += 0.018;
    [la, lo] = go(la, lo, h, P.gs * 5);
  }
  const T = (id: string, name: string, east: number, north: number, up: number, o: object) => {
    const [a, b] = [P.lat + north / 111195, P.lon + east / (111195 * Math.cos(P.lat * D))];
    return {
      id,
      name,
      lat: a,
      lon: b,
      h: P.alt + up,
      rt: [east, north, up],
      r: [east, north, up],
      v: [90, 60, 0],
      sensors: 1,
      state: "firm",
      kind: "air",
      side: "traffic",
      iff: "neutral",
      type: "",
      locked: false,
      selected: false,
      hist: [],
      ...o,
    };
  };
  const wp = (name: string, e: number, n: number, active = false) => ({
    name,
    lat: P.lat + n / 111195,
    lon: P.lon + e / (111195 * Math.cos(P.lat * D)),
    active,
  });
  const world = at === "moon" || at === "mars" ? { body: at, space: true, editable: false, agl: P.alt, tracks: [], route: [] } : {};
  return {
    lat: P.lat,
    lon: P.lon,
    alt: P.alt,
    hdg: P.hdg * D,
    gs: P.gs,
    trail,
    pred,
    trailT: 0,
    appr: null,
    editable: true,
    team: [],
    tracks: [
      T("a", "AFR61BL", 9000, 4000, 1200, {}),
      T("b", "EZY82KP", -7000, 9000, 2200, { v: [-120, 30, 0] }),
      T("c", "BANDIT 1", 14000, -6000, 500, { side: "hostile", iff: "hostile", v: [-150, 40, 0], locked: true, selected: true }),
      T("d", "Ben", -4000, -5000, 100, { side: "player", iff: "friend" }),
      T("e", "SA-8", 5000, -11000, -900, { side: "hostile", iff: "hostile", kind: "ground", v: [0, 0, 0] }),
    ],
    route: [wp("PPOS", -20000, -12000), wp("ALFA", 12000, 9000, true), wp("BRAVO", 38000, 14000), wp("LSGG", -39000, 38000)],
    ...world,
  } as unknown as JetMapData;
}
