// Another player's Space Shuttle as it is drawn (docs/PLAN-RESEAU-APPAREILS.md A1): from what its page sends — its block in the samples
// (net/proto.ts ShuttleVisual), its arm said now and then (`sts`: ArmShown) — its rig's properties (pose.ts), its flames' levels, what
// stands on it or hangs under it. What is said as in or out moves at its actuator's own pace here. Pure.

import { STACK } from "../launch/parts";
import { type ShuttleVisual, SHUTTLE_ELEVON, SHUTTLE_FLAP } from "../net/proto";
import type { ShipMeshId } from "../ship";
import { ARM, type Joints, type M3, type V3 } from "./arm";
import type { LoadAt } from "./armdrive";
import { BERTH } from "./payload";
import { restShuttle, RING_S, type ShuttlePose } from "./pose";

/** A part of a craft: its mesh, its place [m] and its axes' images on the craft's own axes. */
export interface CraftPart {
  id: ShipMeshId;
  p: V3;
  x: V3;
  y: V3;
  z: V3;
}

/** Its arm and what its bay carries, said four times a second while they move (the room's event `sts`). */
export interface ArmShown {
  /** its pedestals out 0–1, its joints [deg] */
  out: number;
  q: Joints;
  /** Hubble: not aboard, on its berth, held, or let go — then where, on the ship's axes [m] */
  load: LoadAt;
  at?: V3;
  axes?: M3;
}

const fin = (x: unknown, most: number): x is number => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= most;
const list = (x: unknown, n: number, most: number): x is number[] => Array.isArray(x) && x.length === n && x.every((v) => fin(v, most));
const LOADS: readonly LoadAt[] = ["none", "berth", "arm", "free"];
/** What a page said of its arm read (null: not that — its joints past their ends are brought back to them). */
export function readArmShown(x: unknown): ArmShown | null {
  const o = x as Partial<ArmShown> | null;
  if (!o || typeof o !== "object" || !fin(o.out, 1) || !list(o.q, 6, 1e3) || !LOADS.includes(o.load as LoadAt)) return null;
  const out: ArmShown = {
    out: Math.max(o.out, 0),
    q: o.q.map((v, k) => Math.min(Math.max(v, ARM.lo[k]!), ARM.hi[k]!)) as Joints,
    load: o.load as LoadAt,
  };
  if (o.at === undefined && o.axes === undefined) return out;
  if (!list(o.at, 3, 1e5) || !Array.isArray(o.axes) || o.axes.length !== 3 || !o.axes.every((a) => list(a, 3, 1.01))) return null;
  return { ...out, at: o.at as V3, axes: o.axes as M3 };
}

const toward = (x: number, to: number, step: number) => x + Math.min(Math.max(to - x, -step), step);
/** the antenna's boom, the air data probes: from one end to the other [s] */
const KU_S = 23,
  PROBE_S = 15;
/** a joint said four times a second goes to where it was last said to be in about that time [s] */
const JOINT_S = 0.25;

export class RemoteShuttle {
  private ku: number | null = null;
  private ring = 0;
  private probes: [number, number] = [0, 0];
  private wheel = 0;
  private q: Joints | null = null;
  private out = 0;

  /** A frame of it, `dt` seconds: `gear` 0–1, `brake` its speed brake 0–1, `v` its speed on the ground [m/s] (0 in the air); `S` its block
   *  (none: an older page's — what is not known stays at rest), `arm` its arm as last said. */
  step(i: { dt: number; gear: number; brake: number; v: number; S?: ShuttleVisual; arm?: ArmShown | null }): ShuttlePose {
    const { S, arm, dt } = i;
    // (first seen: as it is, not seen moving there)
    const first = this.ku === null;
    const go = (x: number, to: boolean, sec: number) => (first ? Number(to) : toward(x, Number(to), dt / sec));
    this.ku = go(this.ku ?? 0, !!S?.ku, KU_S);
    this.ring = go(this.ring, !!S?.ring, RING_S);
    this.probes = this.probes.map((x, k) => go(x, !!S?.probes[k], PROBE_S)) as [number, number];
    this.wheel = (this.wheel + (i.v * dt) / 0.56) % (2 * Math.PI);
    const P = restShuttle(i.gear, S?.bay ?? 0);
    P.bay = S?.bay ?? 0;
    P.chute = S?.chute ?? null;
    const [l, r] = (S?.elevon ?? [0, 0]).map((x) => x * SHUTTLE_ELEVON) as [number, number];
    Object.assign(P.props, {
      "fdm/jsbsim/fcs/inboard-elevon-left-pos-deg": l,
      "fdm/jsbsim/fcs/outboard-elevon-left-pos-deg": l,
      "fdm/jsbsim/fcs/inboard-elevon-right-pos-deg": r,
      "fdm/jsbsim/fcs/outboard-elevon-right-pos-deg": r,
      "fdm/jsbsim/fcs/bodyflap-pos-rad": (S?.flap ?? 0) * SHUTTLE_FLAP,
      "fdm/jsbsim/fcs/speedbrake-pos-norm": i.brake,
      "fdm/jsbsim/systems/mechanical/ku-antenna-pos": this.ku,
      "fdm/jsbsim/systems/navigation/air-data-left-pos": this.probes[0],
      "fdm/jsbsim/systems/navigation/air-data-right-pos": this.probes[1],
      "shuttle/arm-fitted": S?.gone.arm ? 0 : 1,
      "shuttle/ku-fitted": S?.gone.ku ? 0 : 1,
      "shuttle/ods-ring": this.ring,
    });
    if (arm) {
      const k = this.q ? 1 - Math.exp(-dt / JOINT_S) : 1;
      this.q = arm.q.map((x, n) => (this.q?.[n] ?? x) + (x - (this.q?.[n] ?? x)) * k) as Joints;
      this.out += (arm.out - this.out) * k;
      Object.assign(P.props, armRig(this.q, this.out));
    } else this.q = null;
    for (const n of [0, 1, 2]) P.spins[`gear/gear[${n}]/rollspeed-ms`] = n === 0 ? (this.wheel * 0.56) / 0.4 : this.wheel;
    return P;
  }
}
/** the arm's joints for the orbiter's rig: the model's pitches are down */
export function armRig(q: Joints, out: number): Record<string, number> {
  const R = "fdm/jsbsim/systems/rms/ang-";
  return {
    "shuttle/arm-out": out,
    [`${R}shoulder-yaw-deg`]: q[0],
    [`${R}shoulder-pitch-deg`]: -q[1],
    [`${R}ellbow-pitch-deg`]: -q[2],
    [`${R}wrist-pitch-deg`]: -q[3],
    [`${R}wrist-yaw-deg`]: q[4],
    [`${R}wrist-roll-deg`]: q[5],
  };
}

const ONES: M3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
/** What stands on it or hangs under it: its tank, its boosters, Hubble and its berth. */
export function shuttleParts(S: ShuttleVisual | undefined, arm?: ArmShown | null): CraftPart[] {
  const out: CraftPart[] = [];
  const put = (id: ShipMeshId, p: V3, [x, y, z]: M3) => void out.push({ id, p: [...p], x, y, z });
  for (const q of STACK) if (q.id === "shuttle-srb" ? S?.boosters : S?.tank) put(q.id, q.at, q.axes);
  if (arm && arm.load !== "none") {
    put("hubble-berth", [0, 0, BERTH.z], ONES);
    if (arm.at && arm.axes) put("hubble", arm.at, arm.axes);
  }
  return out;
}

/** Its flames' levels in its jets' order (vessels.ts: two orbital engines, the thrusters, then the climb's five): `n` of them, the orbital
 *  engines at `throttle` once its tank is gone. An older page's: the orbital engines' alone — they are what its throttle was, but in a climb. */
export function shuttleLevels(n: number, throttle: number, S?: ShuttleVisual): number[] {
  const L = new Array<number>(n).fill(0);
  if (!S?.tank) L[0] = L[1] = throttle;
  if (S) L.splice(n - 5, 5, ...S.main, S.srb, S.srb);
  return L;
}
