// SOHO's rocket as it is drawn (assets/soho/atlas.bin, scripts/build-atlas-model.ts): which of its parts are there at an instant, and where —
// held together, or let go and falling (system/soho-launch.ts) —, for the probe's renderer. Pure.

import { dot, sub } from "../math/vec3";
import type { Vec3 } from "../physics";
import { M_METRES, utcOf } from "../system/solar";
import { dropAt, engineLevels, launchEvents, LAUNCH_MS, PAD_FROM_MS, type Piece, PIECES, pieceState } from "../system/soho-launch";
import { srbAngle } from "./atlas";

/** The meshes: one Castor and one half of the fairing, drawn four times and twice */
export const LAUNCHER_GROUPS = ["atlas", "package", "castor", "fairing"] as const;
export type LauncherGroup = (typeof LAUNCHER_GROUPS)[number];
/** Its parts, after the probe's in the shader's table */
export const LAUNCHER_PARTS = PIECES;
export const LAUNCHER_SLOTS = LAUNCHER_PARTS.length;

type M = [Vec3, Vec3, Vec3, Vec3];
export interface LauncherPart {
  piece: Piece;
  group: LauncherGroup;
  /** its place in the probe's frame (columns, then the translation [m]) */
  m: M;
  /** still held by the rocket */
  held: boolean;
}
const groupOf = (p: Piece): LauncherGroup => (p === "atlas" || p === "package" ? p : p.startsWith("castor") ? "castor" : "fairing");
/** the turn about x that takes the mesh to its own place on the rocket: a Castor is built on +z, the fairing's half on +y */
const turnOf = (p: Piece) => (p.startsWith("castor") ? srbAngle(Number(p[6])) - Math.PI / 2 : p === "fairingM" ? Math.PI : 0);

/** The rocket's parts at the scene's time, the probe at X with its axes A; empty once all are gone. */
export function launcherParts(X: Vec3, A: readonly [Vec3, Vec3, Vec3], time: number, ms: number): LauncherPart[] {
  if (ms < PAD_FROM_MS) return [];
  const t = (ms - LAUNCH_MS) / 1e3;
  const out: LauncherPart[] = [];
  for (const piece of LAUNCHER_PARTS) {
    const a = turnOf(piece);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const own: [Vec3, Vec3, Vec3] = [
      [1, 0, 0],
      [0, c, s],
      [0, -s, c],
    ];
    const group = groupOf(piece);
    if (t < dropAt(piece)) {
      out.push({ piece, group, held: true, m: [...own, [0, 0, 0]] });
      continue;
    }
    const P = pieceState(piece, time);
    if (!P) continue;
    // (from the piece's own axes to the home frame, then on the probe's)
    const col = (v: Vec3): Vec3 => {
      const h: Vec3 = [0, 1, 2].map((k) => P.axes[0][k]! * v[0] + P.axes[1][k]! * v[1] + P.axes[2][k]! * v[2]) as Vec3;
      return [dot(h, A[0]), dot(h, A[1]), dot(h, A[2])];
    };
    const d = sub(P.X, X);
    out.push({
      piece,
      group,
      held: false,
      m: [col(own[0]), col(own[1]), col(own[2]), [dot(d, A[0]) * M_METRES, dot(d, A[1]) * M_METRES, dot(d, A[2]) * M_METRES]],
    });
  }
  return out;
}

/** What the renderer is told of the rocket at the scene's time; undefined: it is not there, or no more. */
export function launcherNow(X: Vec3, A: readonly [Vec3, Vec3, Vec3], time: number) {
  const ms = utcOf(time);
  const e = launchEvents();
  // (the empty Atlas is followed a minute)
  if (!e || ms < PAD_FROM_MS || ms > LAUNCH_MS + (e.part + 61) * 1e3) return undefined;
  const t = (ms - LAUNCH_MS) / 1e3;
  const parts = launcherParts(X, A, time, ms);
  if (!parts.length) return undefined;
  const L = engineLevels(t);
  // (frost: the oxygen aboard for an hour before the lift-off; the air's heat takes it off in a minute's climb)
  const frost = Math.min(1, Math.max(0, (t + 5400) / 1800)) * (1 - 0.75 * Math.min(1, Math.max(0, (t - 25) / 60)));
  return { parts, frost, burn: Math.max(L.booster, L.sustainer, ...L.castors) };
}
