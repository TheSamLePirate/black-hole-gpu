// The Shuttle's robot arm, its invariants (docs/PLAN-NAVETTE-HELICOPTERES.md N11), read on the live controller; the explorer
// (tests/verify/shuttle-arm-explore.test.ts) judges every sequence of orders with Hubble aboard or beside by them:
//   ARM-1  its joints within their limits, its motors between 0 and 1, all numbers;
//   ARM-2  it touches nothing, nor does what it holds: KEEP (12 cm) from the ship and from a berthed Hubble, but over its own cradles and
//          where Hubble meets its platform; Hubble let go, it never turns into it;
//   ARM-3  Hubble is in one place: on its berth with its latches shut, on the arm with the snare round its pin, or on its own orbit;
//          its mass is on the ship when, and only when, the ship carries it;
//   ARM-4  the payload bay doors never shut on it: shutting, the arm is in its cradles and rolled in, and no Hubble aboard;
//   ARM-5  braked, unpowered or rolled in, its joints stand; a sequence and a hand on it never both; the approach is Hubble's alone, and pushes
//          nothing once the snare is on it;
//   ARM-6  its two cameras are somewhere, near the ship;
//   ARM-7  another craft flown, nothing of it runs;
//   ARM-8  the whole flight by itself: the Shuttle's alone, at a stage it says, no order given more than three times; Backspace ends it.
import { freeOnShip } from "../controller/arm";
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { add, inLimits, len } from "../shuttle/arm";
import { type ArmState, bayFree, KEEP, loadPlace } from "../shuttle/armdrive";
import { BERTHED, clearance, HUBBLE, nearCradle } from "../shuttle/payload";

const bound = (S: ArmState) => S.brakes || !S.power || S.out < 1 || S.cradle < 1;
const latching = (S: ArmState) => S.load === "arm" && S.latch < 1 && S.latch > 0;
/** the frame before: its joints, whether they were free to turn (a frame may end a move and begin what follows it) */
export interface ArmBefore {
  q: number[];
  bound: boolean;
  latching: boolean;
}
export const armBefore = (c: CameraController): ArmBefore => ({
  q: [...c.arm.state.q],
  bound: bound(c.arm.state),
  latching: latching(c.arm.state),
});

export function armViolations(c: CameraController, before?: ArmBefore): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  const say = (id: string, why: string) => out.push({ id, why });
  const A = c.arm;
  const S = A.state;
  const unit = (x: number) => x >= 0 && x <= 1;
  if (!S.q.every(Number.isFinite) || !inLimits(S.q)) say("ARM-1", `its joints at ${S.q.map((x) => x.toFixed(1)).join(" ")}°`);
  if (![S.out, S.cradle, S.snare, S.latch, A.bay ?? 1].every(unit)) say("ARM-1", "a motor past its end");
  // (ARM-8: the whole flight by itself — controller/shuttleauto.ts)
  const R = c.shuttleAuto;
  if (R) {
    if (fleet.active !== "shuttle") say("ARM-8", `« ${R.plan} » still flying itself under the ${fleet.active}`);
    if (!R.stage || !(R.n >= 1 && R.n <= 60)) say("ARM-8", `« ${R.plan} » at the stage « ${R.stage} », ${R.n}`);
    if (R.tries > 3 || !(R.idle >= 0 && R.idle < 9)) say("ARM-8", `« ${R.stage} » asked ${R.tries} times, idle ${R.idle.toFixed(1)} s`);
  }
  const runs = !!S.task || A.approach || A.hands || A.direct !== 0;
  if (fleet.active !== "shuttle") {
    if (runs) say("ARM-7", `still at work under the ${fleet.active}`);
    return out;
  }
  const free = S.load === "free" ? freeOnShip(c) : null;
  const held = S.load === "arm" ? loadPlace(S) : null;
  if (!(nearCradle(S.q) && !held)) {
    const over = !!held && Math.hypot(held.at[0] - BERTHED.at[0], held.at[2] - BERTHED.at[2]) < 0.4;
    const g = clearance(S.q, held, S.load === "berth" ? BERTHED : null, !over);
    if (g.gap < KEEP - 1e-6) say("ARM-2", `${(100 * g.gap).toFixed(0)} cm from the ${g.what}`);
  }
  // (let go, the arm goes round it; the ship flown into it by hand is its pilot's)
  const moves = !!before && S.q.some((x, i) => Math.abs(x - before.q[i]!) > 1e-9);
  if (free && moves && len(free.at) < 60) {
    const g = clearance(S.q, null, free);
    if (g.gap < 0) say("ARM-2", `the arm ${(-100 * g.gap).toFixed(0)} cm into Hubble let go (${g.what})`);
  }
  if (S.load === "berth" && S.latch !== 1) say("ARM-3", `on its berth, its latches at ${S.latch}`);
  if ((S.load === "arm") !== !!S.grip) say("ARM-3", `« ${S.load} » with ${S.grip ? "a" : "no"} grip`);
  if (S.load === "arm" && !(S.snare > 0)) say("ARM-3", "held by an open snare");
  if ((S.load === "free") !== !!A.free) say("ARM-3", `« ${S.load} » with ${A.free ? "an" : "no"} orbit of its own`);
  const kg = fleet.cargo?.m ?? 0;
  if (kg !== (S.load === "berth" || S.load === "arm" ? HUBBLE.kg : 0)) say("ARM-3", `« ${S.load} », ${kg} kg on the ship`);
  if ((!c.shuttleBay || (A.bay ?? 1) < 1) && !bayFree(S) && !c.shuttleBay) say("ARM-4", `the doors shutting on it (Hubble « ${S.load} »)`);
  if (moves && before.bound && bound(S)) say("ARM-5", "its joints turn, braked, unpowered or rolled in");
  if (S.task && A.hands) say("ARM-5", `the sequence « ${S.task.id} » and a hand on it`);
  if (A.approach && S.load !== "free") say("ARM-5", `an approach to a Hubble « ${S.load} »`);
  if (A.leaving && (!A.approach || A.kept)) say("ARM-5", "backing away, and kept there or not flown");
  if (!A.approach && A.pushing.some(Boolean)) say("ARM-5", "its thrusters pushing for no approach");
  if (moves && before.latching && latching(S)) say("ARM-5", `moving what its berth's latches (${S.latch.toFixed(2)}) still hold`);
  for (const [id, m] of Object.entries(c.armCams ?? {}))
    if (![...m.eye, ...m.aim, ...(m.up ?? [])].every(Number.isFinite) || len(add(m.eye as [number, number, number], [0, 4, 0], -1)) > 35)
      say("ARM-6", `its camera « ${id} » nowhere`);
  return out;
}
