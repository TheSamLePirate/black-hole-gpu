import type { CameraController } from "../../src/controls";
import type { AarCtl } from "../../src/controller/aar";
import { AAR, gapOf } from "../../src/game/aar";
import { JET } from "../../src/game/jet";
import { fleet } from "../../src/fleet";
import { VESSELS } from "../../src/vessels";

// The refuelling's law judged at each of its steps (31 Dec 2026). The explorer of aar-law judged how the flight ends — safe, bounded,
// done —: 97 defects of 153 written into aarJet got through (mutation bench, 28 Dec), the law robust enough to finish without its
// clamps, its waits, its displays, or with the pilot's stick ignored. Here what each step owes, read before and after the real law:
//   AARL-5 HANDS    in auto the stick over half its travel gives manual, the throttle assisted, at once and said — an obligation:
//                   AARL-3 only forbade the other changes —; under it, nothing changes; manual: the law asks nothing, no air brake left
//   AARL-6 FUEL     what the hose gives goes into the tanks, to the kilogram, never over the full; a practice's into none
//   AARL-7 PROBE    out while refuelling, in once cleared to leave, at its own pace, between 0 and 1
//   AARL-8 WAITS    after a miss 4 s, after a breakaway its time and 2 s before another try; the end 4 s after the probe is in, said
//   AARL-9 AIM      the aim moves at a walking pace, never dead ahead of the tip; after a breakaway it backs out
//   AARL-10 BOUNDS  the nudge, the trim and the throttle's integral within theirs; the nudge follows the stick, dies away let go;
//                   the attitude and the speed read are eased
//   AARL-11 SHOWN   the annunciator, the gap, the holds' figures are those of this step
//   AARL-12 TURNS   the tanker held straight behind its hose; its turn told once, the way it goes, and its end
//   AARL-13 JOINED  the hose's stage begun clean: its clock, its aim, its integrals, the intercept let go, said
//   AARL-14 ENDS    the tanker lost or another craft taken: over at once; over for no other reason
//   AARL-15 COMMAND (aar-steps-explore.test.ts, one step asked from a frozen state) the last metres' climb, bank and throttle: past a
//                   bound, a reading twice as far asks no more; within it, the right way; a number, whatever the speeds read
const D = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
type Law = CameraController["aarJet"];
export type Asked = ReturnType<Law>;
export type Defect = (w: { c: CameraController; A: AarCtl | null; was: Was; out: Asked; said: string[] }) => Asked | undefined;
type Was = ReturnType<typeof snapshot>;

const target = (c: CameraController, id: number) => c.combat?.world.targets.find((x) => x.id === id);

function snapshot(c: CameraController, inp: { pitch: number; roll: number; throttle: number }) {
  const A = c.aar!;
  return {
    mode: A.mode,
    stage: A.stage,
    phase: A.s.phase,
    t: A.t,
    d: A.d,
    nudge: [...A.nudge],
    probe: A.probe,
    leftAt: A.leftAt,
    given: A.s.given,
    practice: A.practice,
    arrived: A.arrived,
    turning: !!A.turning,
    pitch: A.pitch,
    vel: A.vel ? [...A.vel] : null,
    lastP: A.lastP ? [...A.lastP] : null,
    lastDt: A.lastDt,
    fuel: fleet.fuel.f35 ?? VESSELS.f35.fuelKg!,
    tanker: A.tanker,
    inp: { ...inp },
  };
}

/** The HUD's word for a state, from the docs (docs/F35.md « Air refuelling »). */
const word = (A: AarCtl) =>
  A.s.phase === "breakaway"
    ? "BREAKAWAY"
    : A.s.phase === "done" || A.leftAt !== null
      ? "DEPART"
      : A.s.phase === "contact"
        ? A.s.flowing
          ? "FUEL FLOW"
          : A.s.full
            ? "FULL"
            : "CONTACT"
        : A.s.cleared
          ? "CLEARED"
          : "PRE-CONTACT";

/** The real law wrapped: each step judged, `bad` told; `defect` puts one in after the law, before the judgement (the witnesses). */
export function judgeLaw(c: CameraController, said: string[], bad: (id: string, why: string) => void, defect?: Defect) {
  const law = c.aarJet.bind(c);
  const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) <= e;
  c.aarJet = (inp, f, dt) => {
    if (!c.aar) return law(inp, f, dt);
    const was = snapshot(c, inp);
    const from = said.length;
    let out = law(inp, f, dt);
    const told = said.slice(from);
    if (defect) {
      const o = defect({ c, A: c.aar ?? null, was, out, said: told });
      if (o !== undefined) out = o;
    }
    const A = c.aar;
    const says = (r: RegExp) => told.some((s) => r.test(s));
    const q = target(c, was.tanker);
    const over = was.leftAt !== null && was.t + dt - was.leftAt > AAR.probeTime + 4;
    // AARL-14, and the end of AARL-8
    if (!q?.alive) {
      if (A || out || !says(/lost/)) bad("AARL-14:ENDS", "the tanker lost, the refuelling goes on, or unsaid");
      return out;
    }
    if (fleet.active !== "f35") {
      if (A || out) bad("AARL-14:ENDS", "another craft taken, the refuelling goes on");
      return out;
    }
    if (over !== !A) bad(over ? "AARL-8:WAITS" : "AARL-14:ENDS", over ? "the probe in, not over" : "over for no reason");
    if (!A) {
      if (over && !says(/Refuelling done/)) bad("AARL-8:WAITS", "over, unsaid");
      if (q.ai?.straight) bad("AARL-12:TURNS", "over, the tanker still held straight");
      return out;
    }
    // AARL-7
    if (!near(A.probe, clamp(was.probe + ((was.leftAt === null ? 1 : -1) * dt) / AAR.probeTime, 0, 1)))
      bad("AARL-7:PROBE", `${was.probe.toFixed(3)} → ${A.probe.toFixed(3)}`);
    // AARL-10, the speed read: over the time it was moved by, eased over 0.3 s
    if (A.lastDt !== dt) bad("AARL-10:BOUNDS", "the step's time not kept");
    const P = c.combatPlayer();
    if (P && !A.lastP?.every((x, k) => near(x, P.p[k]!))) bad("AARL-10:BOUNDS", "the place read not kept: no speed of its own");
    if (P && was.vel && was.lastP && was.lastDt)
      for (let k = 0; k < 3; k++) {
        const raw = (P.p[k]! - was.lastP[k]!) / was.lastDt;
        if (Math.abs(A.vel![k]! - was.vel[k]!) > (Math.abs(raw - was.vel[k]!) * was.lastDt) / 0.3 + 1e-6)
          bad("AARL-10:BOUNDS", "the speed read, not eased");
      }
    if (A.stage === "join") {
      if (out) bad("AARL-13:JOINED", "the rendezvous still flies, yet the law asks");
      return out;
    }
    const gap = gapOf(A.s.tip, A.s.basket);
    // AARL-13
    if (was.stage === "join") {
      if (A.t !== 0) bad("AARL-13:JOINED", `its clock at ${A.t.toFixed(1)} s`);
      if (Math.abs(A.d - Math.max(gap.along, AAR.astern)) > 0.5 && A.mode !== "assisted")
        bad("AARL-13:JOINED", `the aim at ${A.d.toFixed(1)} m, the tip at ${gap.along.toFixed(1)}`);
      if (Math.abs(A.mem.iA) > 1 || Math.abs(A.mem.iU) > 1) bad("AARL-13:JOINED", "the rendezvous' integrals kept");
      if (c.icpt) bad("AARL-13:JOINED", "the intercept still engaged");
      if (!says(/behind .* hose/)) bad("AARL-13:JOINED", "unsaid");
    } else if (!near(A.t, was.t + dt)) bad("AARL-8:WAITS", "its clock stopped");
    // AARL-8
    if (says(/too fast|missed/) && !near(A.retryAt, A.t + 4)) bad("AARL-8:WAITS", "a miss, another try at once");
    if (says(/breakaway, /) && !near(A.retryAt, A.t + AAR.backTime + 2)) bad("AARL-8:WAITS", "a breakaway, another try at once");
    if (says(/cleared to depart/) !== (was.leftAt === null && A.leftAt !== null) || (A.leftAt !== was.leftAt && A.leftAt !== A.t))
      bad("AARL-8:WAITS", "cleared to depart, not noted then");
    // AARL-12
    if (q.ai && q.ai.straight !== true) bad("AARL-12:TURNS", "behind its hose, not held straight");
    const [fx, fy, fz] = q.fwd as number[];
    const [ux, uy, uz] = q.up as number[];
    // (its right wing's height: right = nose × up; down, it turns right)
    const wing = Math.asin(clamp((fx! * uy! - fy! * ux!) / Math.hypot(fx!, fy!, fz!) / Math.hypot(ux!, uy!, uz!), -1, 1)) / D;
    if (Math.abs(wing) > 2.1 && !A.turning) bad("AARL-12:TURNS", `banked ${wing.toFixed(0)}°, not in a turn`);
    if (Math.abs(wing) < 0.9 && A.turning) bad("AARL-12:TURNS", "level, still in a turn");
    if (A.turning && !was.turning && !says(wing < 0 ? /turning right/ : /turning left/))
      bad("AARL-12:TURNS", "its turn, unsaid or the other way");
    if (!A.turning && was.turning && !says(/rolling out/)) bad("AARL-12:TURNS", "rolled out, unsaid");
    if (!!A.turning === was.turning && says(/turning|rolling out/)) bad("AARL-12:TURNS", "told again");
    // AARL-6
    const full = VESSELS.f35.fuelKg!;
    const now = fleet.fuel.f35 ?? full;
    const want = was.practice ? was.fuel : Math.max(was.fuel, Math.min(full, was.fuel + A.s.given - was.given));
    if (!near(now, want, 1e-4)) bad("AARL-6:FUEL", `${(A.s.given - was.given).toFixed(2)} kg given, ${(now - was.fuel).toFixed(2)} taken`);
    // AARL-11
    const m = c.jetModes;
    if (m.icpt !== `AAR ${word(A)}`) bad("AARL-11:SHOWN", `« ${m.icpt} » for ${word(A)}`);
    if (!near(m.formDist ?? Number.NaN, Math.max(0, gap.along)))
      bad("AARL-11:SHOWN", `the gap shown ${m.formDist}, ${gap.along.toFixed(2)} m`);
    if (!near(A.along, gap.along) || !near(A.offLine, gap.off)) bad("AARL-11:SHOWN", "the gap kept is not this step's");
    // AARL-5
    const hard = Math.abs(was.inp.pitch) > 0.5 || Math.abs(was.inp.roll) > 0.5;
    const due = was.mode !== "auto" ? was.mode : hard ? "manual" : was.inp.throttle !== 0 ? "assisted" : "auto";
    if (A.mode !== due) bad("AARL-5:HANDS", `${was.mode}, the hands ask ${due}, it is ${A.mode}`);
    if (A.mode !== was.mode && !says(A.mode === "manual" ? /manual — the stick/ : /assisted — the throttle/))
      bad("AARL-5:HANDS", "taken, unsaid");
    if (A.mode === "manual") {
      if (out) bad("AARL-5:HANDS", "manual, yet the law flies");
      if (was.mode === "manual" && c.airBrake > 0 && A.s.phase !== "breakaway") bad("AARL-5:HANDS", "manual, the law's air brake left out");
      return out;
    }
    if (!out) {
      bad("AARL-5:HANDS", `${A.mode}, yet the law asks nothing`);
      return out;
    }
    if (inp.pitch || inp.roll || inp.yaw || inp.throttle) bad("AARL-5:HANDS", "the stick flown twice");
    // AARL-9
    const free = A.s.phase !== "contact";
    // (assisted, the aim is 60 m behind at most: joined from 70, it leads the tip by more until there)
    if (free && A.d < Math.min(gap.along - 3, A.mode === "assisted" ? 60 : Infinity) - 1e-6)
      bad("AARL-9:AIM", `the aim ${(gap.along - A.d).toFixed(1)} m ahead of the tip`);
    // (free, dragged by the tip — along − 3 — it may jump back; it never comes nearer faster than a walk)
    const least = Math.max(was.d, free ? gap.along - 3 : -Infinity);
    if (A.mode === "auto" && was.stage === "hose") {
      if (was.d - A.d > (Math.abs(was.d) < 8 ? 1.1 : 3.3) * dt + 1e-6 || (A.d - least > 3.3 * dt + 1e-6 && A.d > was.d))
        bad("AARL-9:AIM", `the aim jumped ${(A.d - was.d).toFixed(2)} m`);
    }
    if (A.mode === "assisted") {
      if (A.s.phase === "breakaway" && A.d < AAR.backOff + 3 - 1e-6) bad("AARL-9:AIM", "a breakaway, not backing out");
      // AARL-10, the nudge: with the stick, 2 m at most; let go, back on the line
      for (const [k, s] of [was.inp.roll, was.inp.pitch].entries()) {
        const [a, b] = [was.nudge[k]!, A.nudge[k]!];
        if (Math.abs(b) > 2 + 1e-9) bad("AARL-10:BOUNDS", `nudged ${b.toFixed(2)} m`);
        else if (s !== 0 && Math.abs(a) < 1.9 && !((b - a) * s > 0)) bad("AARL-10:BOUNDS", "the stick, the line not nudged its way");
        else if (s === 0 && Math.abs(a) > 1e-6 && !(Math.abs(b) < Math.abs(a))) bad("AARL-10:BOUNDS", "the stick let go, the nudge stays");
      }
    }
    if (Math.max(...A.trim.map(Math.abs)) > 0.8 + 1e-9) bad("AARL-10:BOUNDS", `trimmed ${A.trim}`);
    if (P && was.pitch !== undefined) {
      const dt3 = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
      const th = Math.atan2(dt3(P.fwd, q.up as number[]), dt3(P.fwd, q.fwd as number[]));
      if (Math.abs(A.pitch! - was.pitch) > (Math.abs(th - was.pitch) * dt) / 4 + 1e-6) bad("AARL-10:BOUNDS", "the nose's angle, not eased");
    }
    const close = Math.abs(A.d) < 15;
    if (close !== (out.thr !== undefined) || close !== (A.thrI !== undefined))
      bad("AARL-9:AIM", "the last metres' throttle, not where it is due");
    if (close && (A.thrI! < 0.05 || A.thrI! > 0.98 || out.thr! < 0 || out.thr! > 1))
      bad("AARL-10:BOUNDS", `the throttle's integral ${A.thrI}`);
    if (close && (out.acc !== 0 || out.spd !== f.V || c.airBrake !== 0)) bad("AARL-9:AIM", "the last metres on the throttle alone");
    if (!Number.isFinite(out.gamma) || Math.abs(out.gamma) > JET.gammaMax + 1e-9) bad("AARL-2:BOUNDED", `gamma ${out.gamma}`);
    if (m.alt !== Math.round(f.h) || m.spd !== out.spd || m.hdg !== (Number.isFinite(f.hdg) ? f.hdg : null))
      bad("AARL-11:SHOWN", "the holds' figures are not this step's");
    return out;
  };
  return () => {
    c.aarJet = law;
  };
}
