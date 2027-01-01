import { NOTABLE_BRIDGES } from "../../../src/system/bridge-catalogue";
import { type NotableFrame, notableParts } from "../../../src/system/bridge-notable";

// Where the Golden Gate's suspenders are in a picture taken from the bay (bridge-cables.e2e.test.ts): under the main cable, from the
// game's own geometry. Until 1 Jan 2027 the window read was a plain box, 90–125 m over the sea: the cable comes down through it on both
// sides, and the sky above was counted as missing suspenders — 10 % of the box at 700 m, 28 % at 1 500 m, 39 % at 3 000 m, the eye still.

/** the middle of the window looked at: 240 m north of the south tower, on the bridge's line; the eye due east of it, looking west */
export const PLACE = { lat: 37.8165, lon: -122.47905 },
  EYE_M = 75,
  LOW_M = 90,
  TOP_M = 125,
  FOV = 50;
export const M_PER_LON = 111_320 * Math.cos((PLACE.lat * Math.PI) / 180);
/** half the window's width [°]; how far north or south of the place the eye may be [m]; the least of the window left under the cable, a
 *  tower's columns out (the geometry's: 52 % at 3 000 m the eye at the place, 42 % over a shot's way, 97 % at 300 m) */
const HALF_DEG = 8,
  ASTRAY_M = 60,
  READ_LEAST = 1 / 3;
/** the eye's pitch to the window's middle [°], `d` metres east */
export const pitchAt = (d: number) => (Math.atan2((LOW_M + TOP_M) / 2 - EYE_M, d) * 180) / Math.PI;

const bridge = NOTABLE_BRIDGES.find((b) => b.id === "golden-gate")!;
/** metres east and north of the place, heights over the sea */
const frame: NotableFrame = {
  local: (lat, lon, h) => [(lon - PLACE.lon) * M_PER_LON, (lat - PLACE.lat) * 111_320, h],
  geoid: () => 0,
  ground: () => 0,
};
/** the two main cables' points (each twice in the ribbon) */
const CABLES = notableParts(bridge, frame)
  .cables.filter((c) => !c.vertical)
  .map((c) => Array.from({ length: c.positions.length / 6 }, (_, i) => c.positions.slice(i * 6, i * 6 + 3) as [number, number, number]));
const TOWERS = bridge.towers.map((t) => frame.local(t.lat, t.lon, 0));

export interface SuspenderWindow {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** the first row of a column [px] under both cables; the window's foot where a tower stands */
  top: (x: number) => number;
  /** how far two suspenders stand at least [px] */
  apart: number;
  /** the share of the window that is suspenders' [0–1] */
  read: number;
}

/** The window in a picture `w` × `h` taken `d` metres east while the eye went from `from` to `to` metres north of the place: what is under
 *  the cable from both ends of the way (the picture's own instant is somewhere between). */
export function suspenderWindow(d: number, from: number, to: number, w: number, h: number): SuspenderWindow {
  const f = h / 2 / Math.tan((FOV * Math.PI) / 360),
    pitch = (pitchAt(d) * Math.PI) / 180;
  const y = (m: number) => h / 2 - f * Math.tan(Math.atan2(m - EYE_M, d) - pitch);
  const half = f * Math.tan((HALF_DEG * Math.PI) / 180);
  const box = { x0: w / 2 - half, x1: w / 2 + half, y0: y(TOP_M), y1: y(LOW_M) };
  const seen = (p: readonly number[], n: number): [number, number] => {
    const away = d - p[0]!,
      up = p[2]! - EYE_M,
      ahead = away * Math.cos(pitch) + up * Math.sin(pitch);
    return [w / 2 + (f * (p[1]! - n)) / ahead, h / 2 - (f * (up * Math.cos(pitch) - away * Math.sin(pitch))) / ahead];
  };
  const ways = [from, to].map((n) => ({
    cables: CABLES.map((c) => c.map((p) => seen(p, n))),
    towers: TOWERS.map((t) => seen(t, n)[0]),
  }));
  const top = (x: number) => {
    // (a tower and 14 m each side of it: no suspender's)
    for (const side of TOWERS.keys()) {
      const a = ways[0]!.towers[side]!,
        b = ways[1]!.towers[side]!,
        m = (14 * f) / d + 2;
      if (x > Math.min(a, b) - m && x < Math.max(a, b) + m) return box.y1;
    }
    let low = box.y0;
    for (const v of ways)
      for (const c of v.cables)
        for (let i = 1; i < c.length; i++) {
          const [ax, ay] = c[i - 1]!,
            [bx, by] = c[i]!;
          if (ax !== bx && (ax - x) * (bx - x) <= 0) low = Math.max(low, ay + ((by - ay) * (x - ax)) / (bx - ax) + 3);
        }
    return Math.min(low, box.y1);
  };
  let sum = 0,
    n = 0;
  for (let x = Math.round(box.x0); x < box.x1; x++, n++) sum += (box.y1 - top(x)) / (box.y1 - box.y0);
  return { ...box, top, apart: Math.max(3, (0.3 * 15.24 * f) / d), read: sum / Math.max(n, 1) };
}

/** Why a picture cannot be read (a machine too slow: the eye glided out of the place), or null */
export function outOfWindow(d: number, from: number, to: number, read: number): string | null {
  const far = Math.max(Math.abs(from), Math.abs(to));
  if (far <= ASTRAY_M && read >= READ_LEAST) return null;
  return `zone de lecture sortie du sujet, pas un défaut des câbles : à ${d} m, l'œil à ${far.toFixed(0)} m de la place (${ASTRAY_M} au plus), ${Math.round(read * 100)} % de la zone sous le câble principal (${Math.round(READ_LEAST * 100)} au moins)`;
}
