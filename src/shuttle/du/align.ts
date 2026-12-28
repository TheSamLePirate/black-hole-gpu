// The computers' pages of its inertial units and its star trackers (docs/PLAN-NAVETTE-HELICOPTERES.md, N34 — the Shuttle Crew Operations
// Manual, 2.13: SPEC 21 « IMU ALIGN », SPEC 22 « S TRK/COAS CNTL »), laid out as printed there. Figures from alignment.ts. Pure.

import { ALIGN, type AlignState, between, pairOf, type Star, type V3 } from "../alignment";

type Put = (c: number, r: number, s: string, bright?: boolean) => void;
export interface AlignData {
  state: AlignState;
  /** the units at work; their gimbals' angles, the accelerations they read [°, ft/s²] */
  imus: readonly [boolean, boolean, boolean];
  angles: readonly [V3, V3, V3];
  acc: V3;
  stars: readonly Star[];
  /** each tracker's door open; the crew's sight: where it is */
  doors: readonly [boolean, boolean];
  sight: "fwd" | "aft" | "off";
}
const pad = (v: number, n: number, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : "").padStart(n);
const signed = (v: number, d = 2) => `${v < 0 ? "-" : "+"}${Math.abs(v).toFixed(d)}`;
const U = [0, 1, 2] as const;

/** SPEC 21 */
export function imuPage(d: AlignData, put: Put) {
  const A = d.state;
  const star = (on: boolean) => (on ? "*" : " ");
  put(1, 1, "IMU     1     2     3");
  put(1, 3, "STAT");
  put(1, 4, "TEMP");
  put(1, 5, "STBY");
  put(1, 6, "OPER");
  put(1, 7, "DES");
  U.forEach((k) => {
    const c = 7 + k * 6;
    put(c, 3, d.imus[k] ? "   " : "OFF", !d.imus[k]);
    put(c, 4, d.imus[k] ? " OK" : "  M");
    put(c, 5, `${21 + k}${star(!d.imus[k])}`);
    put(c + 1, 6, `${4 + k}${star(d.imus[k])}`);
    put(c + 1, 7, String(7 + k));
  });
  put(29, 2, "ALIGN");
  U.forEach((k) => put(24, 3 + k, `${k ? "   " : "IMU"} ${k + 1} ${10 + k}${star(A.units[k])}`));
  put(37, 3, "STAR ALIGN 13*");
  put(37, 4, "14 IMU/IMU");
  put(37, 5, "MATRIX     15");
  put(42, 7, `EXEC 16${star(A.turning > 0)}`);
  put(42, 8, "TERM 17");
  if (A.turning > 0) put(33, 9, `TORQUING ${pad(A.turning, 3)} S`, true);
  put(1, 9, "ACC");
  ["X", "Y", "Z"].forEach((a, i) => {
    put(1, 10 + i, a);
    U.forEach((k) => put(5 + k * 7, 10 + i, d.imus[k] ? signed(d.acc[i]!).padStart(6) : ""));
  });
  put(1, 14, "ANG");
  ["X", "Y", "Z"].forEach((a, i) => {
    put(1, 15 + i, a);
    put(1, 18 + i, `Δ${a}`);
    U.forEach((k) => {
      if (!d.imus[k]) return;
      put(5 + k * 7, 15 + i, pad((d.angles[k][i]! + 360) % 360, 6, 2));
      const off = A.off[k][i]!;
      put(5 + k * 7, 18 + i, signed(off).padStart(6), Math.abs(off) > ALIGN.asks);
    });
  });
  put(33, 11, "IMU BITE MASK");
  U.forEach((k) => put(33, 12 + k, `  ${k + 1}  0000  ${24 + k}`));
  put(33, 17, "NAV ΔV THRESH");
  put(33, 18, "18      3840");
  put(33, 20, "MM READ 19");
  // (the game's: how long ago they were set right)
  if (A.since !== null) put(1, 22, `LAST ALIGN ${pad(A.since / 60, 5)} MIN`);
}

/** SPEC 22 */
export function starPage(d: AlignData, put: Put) {
  const A = d.state;
  const T = A.trackers;
  const mark = (k: 0 | 1, m: string) => (T[k].mode === m ? "*" : " ");
  put(1, 2, "S TRK CNTL  -Y  -Z");
  (
    [
      ["SELF-TEST", "test"],
      ["STAR TRK", "star"],
      ["TGT TRK", "target"],
      ["BREAK TRK", "break"],
      ["TERM/IDLE", "idle"],
    ] as const
  ).forEach(([n, m], i) => put(1, 3 + i, `${n.padEnd(11)}${pad(1 + 2 * i, 2)}${mark(0, m)} ${pad(2 + 2 * i, 2)}${mark(1, m)}`));
  // ---- the table: the stars kept, the angle between them, how far it is from the catalogue's
  const at = [30, 37, 44];
  put(23, 2, "S TABLE");
  put(23, 3, "TRK ID");
  put(23, 4, "Δ MIN");
  put(23, 5, "ANG DIF");
  put(23, 6, "   ERR");
  put(23, 7, "SEL");
  const P = pairOf(A, d.stars);
  const of = (id: number) => d.stars.find((s) => s.id === id)?.u;
  U.forEach((k) => {
    const s = A.table[k];
    put(at[k]! + 3, 2, String(k + 1));
    put(at[k]!, 3, pad(s?.id ?? 0, 4));
    put(at[k]!, 4, pad(s ? s.age / 60 : 0, 4));
    const n = A.table[(k + 1) % Math.max(A.table.length, 1)];
    const [a, b] = [s && of(s.id), n && of(n.id)];
    const two = !!a && !!b && s !== n && !(A.table.length === 2 && k === 1);
    put(at[k]!, 5, pad(two ? between(a, b) : 0, 5, 1));
    put(at[k]!, 6, pad(two ? Math.abs(s!.err - n!.err) : 0, 4, 2));
    put(at[k]! + 1, 7, `${17 + k}${P && (P.a === k || P.b === k) ? "*" : ""}`);
  });
  put(23, 8, "S TABLE CLR 20");
  if (P) put(39, 8, "ALIGN ENA", true);
  // ---- the two trackers
  put(1, 10, "S TRK      -Y      -Z");
  const row = (r: number, n: string, v: (k: 0 | 1) => string, hot: (k: 0 | 1) => boolean = () => false) => {
    put(1, r, n);
    for (const k of [0, 1] as const) put(9 + k * 8, r, v(k).padStart(7), hot(k));
  };
  row(11, "REQD ID", (k) => `${11 + k} ${pad(T[k].want, 3)}`);
  row(12, "TRK ID", (k) => String(T[k].id));
  row(13, "S PRES", (k) => (T[k].id ? "*" : ""));
  row(14, "ΔANG", (k) => signed(T[k].id ? (A.table.find((s) => s.id === T[k].id)?.err ?? 0) : 0));
  row(15, "THOLD", (k) => `${13 + k}   0`);
  row(16, "SHUTTER", (k) => (d.doors[k] && T[k].mode !== "idle" && T[k].status !== "BRITE" ? "OP" : "CL"));
  row(17, "  MAN OP", (k) => `${15 + k}${T[k].open ? "*" : " "}`);
  row(
    18,
    "STATUS",
    (k) => T[k].status,
    (k) => T[k].status !== "" && T[k].status !== "TEST" && T[k].status !== "PASS",
  );
  // ---- the crew's own sight
  put(27, 10, "COAS");
  put(27, 11, "REQD ID       21   0");
  put(27, 12, "ΔDEG X          +0.0");
  put(27, 13, "     Y          +0.0");
  put(27, 14, "SIGHT MODE 22");
  put(27, 15, "ACCEPT     23");
  put(27, 16, "CAL MODE   24");
  put(27, 17, "DES        25");
  put(27, 18, `POS   +X 26${d.sight === "fwd" ? "*" : " "}  -Z 27${d.sight === "aft" ? "*" : " "}`);
  put(27, 19, "ΔBIAS   0.00    0.00");
  put(27, 20, "UPDATE 28      29");
}
