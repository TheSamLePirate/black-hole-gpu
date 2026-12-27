// A launch window to a station (docs/PLAN-NAVETTE-HELICOPTERES.md N15): the instants when the Earth's turn carries a pad through the plane of
// the station's orbit on the way north-east — once a day, a few minutes wide —, how far ahead of the pad the station is then, and the one
// worth waiting for: soon, the station not so far ahead that days go by before it is caught.
// Pure: the pad's and the station's places are handed in, about the Earth's centre, inertial.

export type V3 = [number, number, number];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export interface WindowWorld {
  /** the pad, `s` seconds from now */
  pad(s: number): V3;
  /** the station's place and velocity then; null: not known */
  station(s: number): { x: V3; v: V3 } | null;
  /** the Earth's axis */
  pole: V3;
}
export interface LaunchWindow {
  /** the lift-off, seconds from now */
  in: number;
  /** the station ahead of the pad along its orbit then [°, 0…360] */
  ahead: number;
}

/** the window stays open this long either side of its instant [s]: the plane steered back into by the engines */
export const WINDOW_OPEN = 300;
/** how far it looks [s]; the station ahead by this much at most is caught within the rendezvous' day [°], and by this much at least */
export const LOOK = 6 * 86_400;
export const AHEAD: readonly [number, number] = [5, 150];

/** The pad's height over the orbit's plane (sine), and whether an orbit flown that way goes north there; the station ahead [°]. */
function seen(w: WindowWorld, s: number): { off: number; north: boolean; ahead: number } | null {
  const st = w.station(s);
  if (!st) return null;
  const N = unit(cross(st.x, st.v)),
    up = unit(w.pad(s)),
    way = cross(N, up);
  const a = (Math.atan2(dot(st.x, way), dot(st.x, up)) * 180) / Math.PI;
  return { off: dot(up, N), north: dot(way, w.pole) > 0, ahead: (a + 360) % 360 };
}

/** Every passage of the pad through the plane, north-east, from `from` seconds on, to the second. */
export function launchWindows(w: WindowWorld, from: number, look = LOOK): LaunchWindow[] {
  const out: LaunchWindow[] = [];
  const step = 600;
  let a = seen(w, from);
  for (let s = from; s < from + look; s += step) {
    const b = seen(w, s + step);
    if (a && b && a.north && b.north && a.off * b.off <= 0) {
      let [lo, hi] = [s, s + step];
      for (let k = 0; k < 12; k++) {
        const mid = (lo + hi) / 2;
        const m = seen(w, mid);
        if (!m) break;
        if (m.off * a.off > 0) lo = mid;
        else hi = mid;
      }
      out.push({ in: hi, ahead: seen(w, hi)!.ahead });
    }
    a = b;
  }
  return out;
}

/** The window worth waiting for: the first with the station within reach ahead; none so placed, the least far ahead. Null: the plane never
 *  passes over the pad (an orbit less tilted than its latitude), or nothing known of the station. */
export function launchWindow(w: WindowWorld, from: number): LaunchWindow | null {
  const all = launchWindows(w, from);
  return all.find((q) => q.ahead >= AHEAD[0] && q.ahead <= AHEAD[1]) ?? all.sort((a, b) => a.ahead - b.ahead)[0] ?? null;
}

/** The time's rate while the count waits [× real time]: what is left gone in some seconds, slower as it nears, a day in ten at the fastest. */
export const waitRate = (left: number) => Math.min(Math.max(left / 3, 1), 8_640);
