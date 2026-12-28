// The systems computer's pages of the robot arm (docs/PLAN-NAVETTE-HELICOPTERES.md, N34 — the Shuttle Crew Operations Manual, 2.22: SPEC 94
// « PDRS CONTROL », DISP 169 « PDRS STATUS »), laid out as printed there; the place and the attitude of the arm's end as its crew read them
// (the PDRS Operations Checklist: inches in the orbiter's axes — 1 282 behind, 108 to the left, 445 up with the joints at zero —, pitch
// then yaw then roll: arm.ts porOf). Figures from armdrive.ts. Pure.

import { ARM, jointsRead, porOf } from "../arm";
import { type ArmState, endOf } from "../armdrive";

type Put = (c: number, r: number, s: string, bright?: boolean) => void;
const IN = 0.0254;

const signed = (v: number, n: number, d = 1) => `${v < 0 ? "-" : "+"}${Math.abs(v).toFixed(d)}`.padStart(n);
/** the automatic sequences on the panel's AUTO 1 to 4 (controller/arm.ts) */
export const AUTO_SEQ = ["grapple", "raise", "berth", "stow"] as const;

/** SPEC 94 */
export function pdrsPage(A: ArmState, bus: boolean, put: Put) {
  const star = (on: boolean) => (on ? "*" : " ");
  const gone = !!A.gone;
  put(1, 2, "RMS SEL:");
  put(4, 3, `PORT  1${star(!gone)}`);
  put(4, 4, "STBD  2");
  put(1, 5, `3 PL ID ${A.load === "arm" ? "1" : "0"}`);
  put(1, 6, "4 END EFF 1");
  put(17, 2, `RMS PWR ${A.power && bus && !gone ? "ON" : "OFF"}`, !bus && A.power);
  put(18, 4, `I/O ON  5${star(A.power)}`);
  put(18, 5, `    OFF 6${star(!A.power)}`);
  put(43, 1, "ENA INH");
  put(31, 2, "SOFT STOP   7* 8");
  put(31, 3, "AUTO BRAKE  9* 10");
  put(31, 4, "POS ENC CK 11* 12");
  put(31, 5, "POHS NTL   28  29*");
  // ---- the automatic sequences: the panel's four, the one flown
  put(18, 7, "AUTO MODES");
  AUTO_SEQ.forEach((id, k) => {
    const on = A.task?.id === id;
    put(3 + k * 8, 8, String(k + 1));
    put(1 + k * 8, 9, `${13 + k} 0${k + 1}${on ? "*" : " "}`, on);
  });
  put(35, 8, "17 START PT 1");
  put(35, 9, `   LAST PT ${A.task ? String(A.task.leg + 1) : " "}`);
  // ---- the crew's own end point
  put(12, 11, "OPR CMD MODES / POR REF");
  put(2, 12, "END POS     END ATT");
  const V = A.opr?.end ?? null;
  ["18 X", "19 Y", "20 Z"].forEach((n, i) => put(1, 13 + i, `${n} [${V ? signed(V[i]!, 7) : " ______"}]`));
  ["21 P", "22 Y", "23 R"].forEach((n, i) => put(17, 13 + i, `${n} [${V ? signed(V[3 + i]!, 6) : " _____"}]`));
  put(33, 12, "24 PL INIT ID  0");
  const ck = A.opr?.check ?? "";
  put(33, 13, `CMD CK 25 ${ck}`, ck === "FAIL");
  put(33, 15, "POR DISPLAY 30 ORB");
  if (A.task?.id === "opr") put(33, 14, "SEQ IN PROGRESS", true);
  // ---- its pedestals, its three cradles
  const b = (x: boolean) => (x ? "1" : "0");
  put(1, 17, "RMS     STO/DPLY");
  put(2, 18, `SHLD   ${b(A.out === 0)} ${b(A.out === 0)} ${b(A.out === 1)} ${b(A.out === 1)}`);
  put(1, 19, "RMS     LAT/REL/RDY");
  const ready = A.q.every((x) => Math.abs(x) < 0.01);
  ["AFT", "MID", "FWD"].forEach((n, i) =>
    put(2, 20 + i, `${n}    ${[A.cradle === 0, A.cradle === 0, A.cradle === 1, A.cradle === 1, ready, ready].map(b).join(" ")}`),
  );
  put(33, 17, "ORB LD CMD REF");
  put(28, 18, "NORM  FLY-CAMR  FLY-PL");
  put(28, 19, " 31*     32       33");
  put(28, 21, "26 WR RANGE 4");
  put(28, 22, "AUTO BRAKE CK 27");
}

/** DISP 169 */
export function statusPage(A: ArmState, bus: boolean, put: Put) {
  const live = A.power && bus && !A.gone;
  put(1, 2, `RMS SEL: ${A.gone ? "OFF" : "PORT"}`);
  put(19, 3, "X/P       Y/Y       Z/R");
  const row = (r: number, n: string, v: readonly number[], d: number) => {
    put(1, r, n);
    v.forEach((x, i) => put(14 + i * 10, r, live ? signed(x, 8, d) : "       M"));
  };
  const P = porOf(endOf(A));
  row(4, "POSITION", P.slice(0, 3), 1);
  row(5, "ATTITUDE", P.slice(3), 1);
  row(8, "TRANS RATES", [A.v[2] / IN / 12, -A.v[0] / IN / 12, -A.v[1] / IN / 12], 2);
  row(10, "ROT RATES", [A.w[0], A.w[1], A.w[2]], 2);
  put(8, 13, "JOINT ANGLES");
  const J = jointsRead(A.q);
  ["SY", "SP", "EP", "WP", "WY", "WR"].forEach((n, i) => {
    const c = 2 + (i % 3) * 9,
      r = 14 + Math.floor(i / 3) * 3;
    put(c + 3, r, n);
    const near = J[i]! - (i === 0 || i === 4 ? -ARM.hi[i]! : ARM.lo[i]!) < 5 || (i === 0 || i === 4 ? -ARM.lo[i]! : ARM.hi[i]!) - J[i]! < 5;
    put(c, r + 1, live ? signed(J[i]!, 7) : "      M", live && near);
  });
  put(32, 13, "END EFFECTOR");
  const b = (x: boolean) => (x ? "1" : "0");
  const shut = 3 / 15;
  put(30, 14, "RIGID CLOSE CAPTURE");
  put(30, 15, `  ${b(A.snare === 1)}     ${b(A.snare >= shut)}      ${b(A.load === "arm")}`);
  put(30, 17, "DERIG OPEN  EXTEND");
  put(30, 18, `  ${b(A.snare < shut)}     ${b(A.snare === 0)}      ${b(A.snare === 0)}`);
  put(1, 21, "MODE");
  put(
    6,
    21,
    A.task
      ? A.task.id === "opr"
        ? "OPR CMD"
        : `AUTO ${AUTO_SEQ.indexOf(A.task.id as "stow") + 1 || "-"}`
      : A.mode === "ship"
        ? "ORB UNL"
        : A.mode === "end"
          ? "END EFF"
          : "SINGLE",
  );
  put(16, 21, `BRAKES ${A.brakes ? "ON" : "OFF"}`);
  if (A.stop) put(30, 21, "SOFTWARE STOP", true);
}
