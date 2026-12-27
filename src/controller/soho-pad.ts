// Pad 36B about the view during SOHO's launch (docs/PLAN-SOHO-AAA.md SO9): what sim.ts gives the renderer in the Shuttle's pads' stead — its parts,
// its floodlights, its flames and smoke (soho/pad36.ts, soho/launch.ts: pure functions of the date) — and the ground cleared for it: levelled to
// what it was, today's buildings left out, for as long as the view is there. Nothing here acts on the game.
import type { CameraController } from "../controls";
import { setVisitGround } from "../game/sites";
import { FLOOD_LUX } from "../launch/fx";
import type { LaunchFxFrame } from "../launch/fx-renderer";
import type { V3 } from "../launch/layout";
import { dirToEarth, PAD_FLAG, toEarth, toPad } from "../launch/sites";
import type { Vec3 } from "../math/vec3";
import type { Renderer } from "../renderer";
import { PAD_36B } from "../soho/atlas";
import { FX_TO, SohoEar, SohoLaunchFx } from "../soho/launch";
import { FLOODS_36, GROUND_36, pad36Now, pad36Parts } from "../soho/pad36";
import { LAUNCH_MS, PAD_FROM_MS } from "../system/soho-launch";
import { utcOf } from "../system/solar";
import type { LaunchSound } from "./launchcine";
import { earthView } from "./netcraft";

/** the pad drawn within this of the view, its smoke within that [m] */
const REACH = 40_000,
  SEEN = 160_000;
/** after the lift-off, how long the pad stays [s] */
const STAYS = 1800;

type Shown = Renderer["combatOthers"][number];
export interface SohoPadView {
  ships: Shown[];
  flood: Renderer["padFlood"];
  fx: LaunchFxFrame | null;
}

let made: { fx: SohoLaunchFx; ear: SohoEar } | null = null;
/** (made again with its frame: the geoid's map come in) */
export function sohoPadFx() {
  const F = pad36Now();
  if (made?.fx.F !== F) made = { fx: new SohoLaunchFx(F), ear: new SohoEar(F) };
  return made!;
}
/** What the launch gives the sound this frame, on the camera's axes; null: nothing heard, the clock held or hurried. */
let heard: LaunchSound | null = null;
export function sohoSound(): LaunchSound | null {
  const h = heard;
  heard = null;
  return h;
}

/** The ground it stood on: levelled a little under its own mesh's, along its ramp's axis. */
const strip = () => {
  const a = (PAD_36B.axis * Math.PI) / 180;
  const back = 190;
  return {
    name: "Launch Complex 36B",
    lat: PAD_36B.lat - (back * Math.cos(a)) / 110_840,
    lon: PAD_36B.lon - (back * Math.sin(a)) / (111_320 * Math.cos((PAD_36B.lat * Math.PI) / 180)),
    heading: PAD_36B.axis,
    elev: PAD_36B.ground - 0.15,
    length: 2 * back,
    halfWidth: 110,
    flags: 16 | PAD_FLAG,
  };
};
let cleared = false;
function clearGround(on: boolean) {
  if (on === cleared) return;
  cleared = on;
  setVisitGround(on ? strip() : null);
}
/** Today's buildings about the pad left out (system/building-masks.ts): their outline [lon, lat] [°], while it stands. */
export function sohoMaskRings(): [number, number][][] {
  if (!cleared) return [];
  const k = 111_320 * Math.cos((PAD_36B.lat * Math.PI) / 180);
  return [
    [
      [-420, -420],
      [420, -420],
      [420, 420],
      [-420, 420],
    ].map(([e, n]): [number, number] => [PAD_36B.lon + e! / k, PAD_36B.lat + n! / 110_840]),
  ];
}

/** The pad about the view at the scene's time; null: another day, or the view away from it — or no visit (`on`). */
export function sohoPad(c: CameraController, on: boolean, time: number, live = false): SohoPadView | null {
  heard = null;
  const ms = on ? utcOf(time) : 0;
  const t = (ms - LAUNCH_MS) / 1e3;
  const E = on && ms >= PAD_FROM_MS && t < STAYS ? earthView(c) : null;
  if (!E) {
    clearGround(false);
    return null;
  }
  const { fx: S, ear } = sohoPadFx();
  const { F } = S;
  const at = toPad(F, E.p0);
  const d = Math.hypot(...at);
  clearGround(d < REACH);
  if (d > SEEN) return null;
  const cam = (b: readonly number[]) => E.toCam(E.toHome(b as Vec3));
  const rel = (p: readonly number[]) => {
    const q = toEarth(F, p);
    return cam([q[0] - E.p0[0], q[1] - E.p0[1], q[2] - E.p0[2]]);
  };
  const dir = (v: readonly number[]) => cam(dirToEarth(F, v));
  const near = d < REACH;
  const pad = { id: 36, rel: rel([0, -6, 24]), r: 48 };
  const ships = near
    ? pad36Parts(t).map(
        (p): Shown => ({
          id: p.id as Shown["id"],
          rel: rel(p.at),
          axes: [dir(p.axes[0]), dir(p.axes[1]), dir(p.axes[2])],
          hidden: false,
          far: true,
          pad,
        }),
      )
    : [];
  const flood: SohoPadView["flood"] = near
    ? {
        level: 1,
        lux: FLOOD_LUX,
        rel: FLOODS_36.map((p) => rel(p)),
        about: { at: rel([0, 0, 0]), east: dir([1, 0, 0]), north: dir([0, 1, 0]), up: dir([0, 0, 1]), land: GROUND_36 },
      }
    : null;
  const fx = t < FX_TO ? S.at(t) : null;
  const [e, n, u] = [dir([1, 0, 0]), dir([0, 1, 0]), dir([0, 0, 1])];
  const H = live ? ear.at(t, at) : null;
  if (H) heard = { ...H, dir: [0, 1, 2].map((k) => e[k]! * H.dir[0] + n[k]! * H.dir[1] + u[k]! * H.dir[2]) as V3 };
  return {
    ships,
    flood,
    fx: fx && {
      fx,
      at: at as V3,
      sea: -PAD_36B.deck,
      right: [e[0], n[0], u[0]],
      up: [e[1], n[1], u[1]],
      fwd: [e[2], n[2], u[2]],
    },
  };
}
