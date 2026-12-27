// What the Space Shuttle's own machinery sounds like (docs/PLAN-NAVETTE-HELICOPTERES.md, N13): the arm's joints, the motors of the payload bay
// doors, of the arm's pedestals and of the docking ring, its three auxiliary power units (their turbines at 72 000 rpm: 1 200 turns a second, their
// gas generators pulsing), the oxygen boiling off its tank on the pad, the pad's own arms, its purge, its sparklers (N22); and what knocks once — a snare, a latch, the gear, the drag chute's
// mortar. Read off the parts as they are drawn, frame by frame; places on the ship's frame. Pure: audio/engine.ts plays it.
import type { V3 } from "../audio/space";
import { ARM } from "./arm";

/** the continuous ones; how loud (0 … 1), how fast its motor turns (1: its rated speed), where */
export type WorkId = "arm" | "drive" | "apu" | "vent" | "pad" | "sparks";
export interface Work {
  id: WorkId;
  level: number;
  pitch: number;
  at: V3;
}
export type Knock = "snare" | "latch" | "latches" | "gear" | "locked" | "mortar";
export interface ShuttleSound {
  works: Work[];
  knocks: { kind: Knock; at: V3 }[];
}

/** The parts as they stand. */
export interface ShuttleParts {
  /** the arm's joints [°], its pedestals, its cradles' latches, its snare, Hubble's berth's (0 … 1) */
  q: readonly number[];
  out: number;
  cradle: number;
  snare: number;
  latch: number;
  /** the payload bay doors, the docking ring, the landing gear, as drawn (0 … 1) */
  bay: number;
  ring: number;
  gear: number;
  chute: string;
  /** the auxiliary power units' speeds (1: rated) */
  apu: readonly number[];
  /** on the pad, its engines not lit yet: its tank boiling off */
  venting: boolean;
  /** on its pad: the moving parts (src/launch/parts.ts: 0 against it … 1 clear); the ground still feeding it — its umbilicals' purge —; the
   *  sparklers under its engines burning. null: off it */
  pad: { rss: number; oaa: number; hood: number; gox: number; fed: boolean; sparks: boolean } | null;
}

/** where they are on the ship [m]: the bay's middle, the arm's shoulder, the berth, the docking system, the units' exhausts by the fin's foot, the
 *  gear, the chute, the tank's vent (the stack's nose) */
export const PLACE = {
  bay: [0, 4.2, 0],
  arm: [2.6, 4.2, 8.6],
  berth: [0, 5.2, -2],
  ring: [0, 4.6, 8.9],
  apu: [0, 7.6, -13.5],
  gear: [0, 0.3, -6],
  chute: [0, 6.5, -17.7],
  vent: [0, -8, 30],
  // (the pad's, off the plan — src/launch/layout.ts, about VEHICLE —: the crew's arm, the oxygen vent's, the rotating structure's far end,
  // the platform's two tail masts, the sparklers' foot)
  oaa: [15, 0, 14],
  gox: [12, -5, 38],
  rss: [30, 10, 0],
  masts: [0, 2, -17],
  sparks: [0, 1, -19],
} as const satisfies Record<string, V3>;

const moved = (a: number, b: number) => Math.abs(a - b) > 1e-6;
/** A part come to an end of its travel, or leaving it, this frame. */
const ended = (was: number, now: number, end: number) => moved(was, end) && !moved(now, end);

export class ShuttleEar {
  private was: ShuttleParts | null = null;

  /** This frame's, `dt` [s] after the last (the scene's time: the parts moved in it). */
  step(p: ShuttleParts, dt: number): ShuttleSound {
    const w = this.was;
    this.was = { ...p, q: [...p.q], apu: [...p.apu] };
    const works: Work[] = [];
    const knocks: ShuttleSound["knocks"] = [];
    const apus = p.apu.filter((x) => x > 0.05);
    if (apus.length)
      works.push({
        id: "apu",
        level: Math.min(apus.reduce((a, x) => a + Math.min(x, 1), 0) / 3, 1),
        pitch: apus.reduce((a, x) => a + x, 0) / apus.length,
        at: [...PLACE.apu],
      });
    if (p.venting) works.push({ id: "vent", level: 1, pitch: 1, at: [...PLACE.vent] });
    if (p.pad?.fed) works.push({ id: "pad", level: 1, pitch: 1, at: [...PLACE.masts] });
    if (p.pad?.sparks) works.push({ id: "sparks", level: 1, pitch: 1, at: [...PLACE.sparks] });
    // (a flight begun, a save opened, a jump: what stands elsewhere has not moved there)
    if (!w || !(dt > 0) || dt > 5) return { works, knocks };
    const turn = Math.max(...p.q.map((x, i) => Math.abs(x - w.q[i]!) / (ARM.rate[i]! * dt)));
    if (turn > 1e-4 && turn < 2)
      works.push({
        id: "arm",
        level: Math.min(0.35 + 0.65 * Math.sqrt(turn), 1),
        pitch: 0.5 + 0.5 * Math.min(turn, 1),
        at: [...PLACE.arm],
      });
    // (the slow drives: whichever moves)
    const drive = (["bay", "out", "cradle", "latch", "ring"] as const).find((k) => moved(p[k], w[k]));
    if (drive)
      works.push({
        id: "drive",
        level: drive === "bay" ? 1 : 0.6,
        pitch: drive === "bay" ? 0.8 : 1,
        at: [...PLACE[drive === "bay" ? "bay" : drive === "ring" ? "ring" : drive === "latch" ? "berth" : "arm"]],
      });
    const knock = (kind: Knock, at: V3) => knocks.push({ kind, at: [...at] });
    // (the pad's motors: the rotating structure's bogies on their rails, low; the arms' — their ends against their stops)
    const [P, Q] = [w.pad, p.pad];
    if (P && Q) {
      const k = (["rss", "gox", "hood", "oaa"] as const).find((k) => moved(P[k], Q[k]));
      if (k && !drive)
        works.push({
          id: "drive",
          level: k === "rss" ? 1 : 0.8,
          pitch: k === "rss" ? 0.45 : 0.7,
          at: [...PLACE[k === "hood" ? "gox" : k]],
        });
      for (const [k, at] of [
        ["rss", PLACE.rss],
        ["oaa", PLACE.oaa],
        ["hood", PLACE.gox],
        ["gox", PLACE.gox],
      ] as const)
        if (ended(P[k], Q[k], 0) || ended(P[k], Q[k], 1)) knock(k === "rss" ? "locked" : "latch", at);
    }
    // (its oxygen vents shut)
    if (w.venting && !p.venting && Q) knock("latch", PLACE.vent);
    // (the snare's three wires shut on the pin at a fifth of its travel, then drawn rigid; open)
    if ((w.snare < 0.2 && p.snare >= 0.2) || ended(w.snare, p.snare, 1) || ended(w.snare, p.snare, 0)) knock("snare", PLACE.arm);
    if (ended(w.out, p.out, 1) || ended(w.out, p.out, 0) || ended(w.cradle, p.cradle, 1) || ended(w.cradle, p.cradle, 0))
      knock("latch", PLACE.arm);
    if (ended(w.latch, p.latch, 1) || ended(w.latch, p.latch, 0)) knock("latches", PLACE.berth);
    // (the doors: their sixteen bulkhead latches and sixteen on the centreline, gang after gang)
    if (ended(w.bay, p.bay, 0) || (w.bay === 0 && p.bay > 0)) knock("latches", PLACE.bay);
    if (ended(w.ring, p.ring, 1)) knock("latch", PLACE.ring);
    if (w.gear === 0 && p.gear > 0) knock("gear", PLACE.gear);
    if (ended(w.gear, p.gear, 1)) knock("locked", PLACE.gear);
    if (w.chute === "stowed" && p.chute === "mortar") knock("mortar", PLACE.chute);
    return { works, knocks };
  }
}
