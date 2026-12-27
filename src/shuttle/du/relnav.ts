// The computers' page of a rendezvous (docs/PLAN-NAVETTE-HELICOPTERES.md, N12 — the Shuttle Crew Operations Manual, 2.6, « REL NAV », SPEC
// 33): the range to the station and how fast it closes, where the orbiter is from it, the docking's own figures; beside them what the crew
// had on its laptop: both seen from aside, the station at the cross, the orbiter's way to come if it coasts. Pure.

/** From data.ts: the station's axes (ahead of it, to its right, under it), from its port [ft, ft/s]; the ports [ft, °]. */
export interface RelData {
  range: number;
  rdot: number;
  at: [number, number, number];
  v: [number, number, number];
  along: number;
  lateral: number;
  angle: number;
  /** the autopilot's phase (docking.ts), "" by hand; what is turned of its pitch manoeuvre [°] */
  phase: string;
  turned: number;
  docked: boolean;
  z: "norm" | "low" | "high";
  /** the orbiter's nose in the picture's plane: ahead, up */
  nose: [number, number];
}
export interface RelPen {
  put(c: number, r: number, s: string, bright?: boolean): void;
  seg(...p: number[]): void;
  dashed(on: boolean): void;
}

/** the station's turn round the Earth [rad/s] */
const N = 0.001131;
/** Where it coasts to in `t` seconds (Clohessy and Wiltshire's equations, x ahead, z down), its ring from the port [ft]. */
export function coast([x, , z]: readonly number[], [vx, , vz]: readonly number[], t: number): [number, number] {
  const s = Math.sin(N * t),
    c = Math.cos(N * t);
  return [
    x! + 6 * (N * t - s) * z! + ((4 * s) / N - 3 * t) * vx! + ((2 * (1 - c)) / N) * vz!,
    (4 - 3 * c) * z! + ((2 * (c - 1)) / N) * vx! + (s / N) * vz!,
  ];
}

const pad = (v: number, n: number, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : "").padStart(n);
const BOX = { x: 21, y: 2.4, w: 29, h: 17.6 } as const;
/** the picture's half-width [ft]: a round figure over the distance */
export const relScale = (range: number) => [30, 60, 150, 300, 600, 1500, 3000, 6000, 15000, 30000].find((s) => s > 1.15 * range) ?? 60000;

export function relNavPage(d: RelData, p: RelPen) {
  const row = (r: number, k: string, s: string, bright = false) => {
    p.put(1, r, k);
    p.put(19 - s.length, r, s, bright);
  };
  const far = d.range >= 1000;
  row(2, "RNG", far ? `${(d.range / 1000).toFixed(3)} K` : `${d.range.toFixed(1)} F`);
  row(3, "RDOT", pad(d.rdot, 7, 2), !d.docked && d.range < 30 && d.rdot < -0.15);
  row(5, "V BAR", pad(d.at[0], 7, d.range < 1000 ? 1 : 0));
  row(6, "R BAR", pad(d.at[2], 7, d.range < 1000 ? 1 : 0));
  row(7, "H BAR", pad(d.at[1], 7, d.range < 1000 ? 1 : 0));
  row(8, "VDOT", pad(d.v[0], 7, 2));
  row(9, "RADOT", pad(d.v[2], 7, 2));
  row(10, "HDOT", pad(d.v[1], 7, 2));
  row(12, "PORT", pad(d.along, 7, 1));
  row(13, "  OFF", pad(d.lateral, 7, 2), d.along < 30 && d.lateral > 0.25);
  row(14, "  ANG", pad(d.angle, 7, 1), d.along < 30 && d.angle > 2);
  row(16, "DAP Z", d.z === "low" ? "LOW" : d.z === "high" ? "HIGH" : "NORM");
  row(17, "GDNC", d.docked ? "DOCKED" : d.phase ? "AUTO" : "MAN", d.docked);
  p.put(1, 19, (d.docked ? "" : d.phase).slice(0, 18), true);
  if (d.phase === "PITCH MANEUVER") row(20, "  RPM", `${pad(d.turned, 5)}°`, true);
  // ---- the picture: ahead to the right, the Earth down
  const { x, y, w, h } = BOX;
  const R = relScale(d.range);
  p.seg(x, y, x + w, y, x + w, y + h, x, y + h, x, y);
  // (a column is 19.2 dots wide, a row 35 high: the same feet both ways)
  const kx = w / 2 / R,
    ky = kx * (19.2 / 35);
  const X = (v: number) => x + w / 2 + v * kx,
    Y = (v: number) => y + h / 2 + v * ky;
  const inside = ([a, b]: readonly [number, number]) => X(a) > x && X(a) < x + w && Y(b) > y && Y(b) < y + h;
  p.dashed(true);
  p.seg(x, Y(0), x + w, Y(0));
  p.seg(X(0), y, X(0), y + h);
  // (five minutes on, coasting)
  if (!d.docked) {
    const way: number[] = [];
    for (let t = 0; t <= 300; t += 15) {
      const q = coast(d.at, d.v, t);
      if (!inside(q)) break;
      way.push(X(q[0]), Y(q[1]));
    }
    if (way.length > 2) p.seg(...way);
  }
  p.dashed(false);
  // the station: its truss' end on, its modules along
  p.seg(X(0) - 1.6, Y(0), X(0), Y(0));
  p.seg(X(0) - 0.8, Y(0) - 0.5, X(0) - 0.8, Y(0) + 0.5);
  // the orbiter: its nose's way
  const at = [d.at[0], d.at[2]] as [number, number];
  if (inside(at)) {
    const [cx, cy] = [X(at[0]), Y(at[1])];
    const [nx, ny] = [d.nose[0], -d.nose[1] * (19.2 / 35)];
    const [sx, sy] = [d.nose[1], d.nose[0] * (19.2 / 35)];
    p.seg(
      cx + 1.1 * nx,
      cy + 1.1 * ny,
      cx - 0.9 * nx + 0.6 * sx,
      cy - 0.9 * ny + 0.6 * sy,
      cx - 0.9 * nx - 0.6 * sx,
      cy - 0.9 * ny - 0.6 * sy,
      cx + 1.1 * nx,
      cy + 1.1 * ny,
    );
  }
  p.put(x + 0.3, y + h + 0.4, "V BAR →");
  p.put(x + w - 9, y + h + 0.4, `± ${R >= 1000 ? `${R / 1000} K` : R} FT`);
  p.put(x + 0.4, y + h - 1.2, "R BAR ↓");
}
