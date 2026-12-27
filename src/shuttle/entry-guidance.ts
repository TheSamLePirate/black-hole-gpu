// The Space Shuttle's entry guidance (docs/PLAN-NAVETTE-HELICOPTERES.md, N3), from its own equations: « MCC Level C formulation requirements:
// Entry guidance and entry autopilot » (NASA TM-81093, JSC 76-FM-98 rev. 2, January 1980; public domain), its flow charts (appendix A) and
// its constants (table 3.3-1), names and units (feet, seconds, nautical miles) kept. From 122 km to Mach 2.5, no engine: a drag-against-speed
// profile — two quadratics that hold the tiles' temperature, an equilibrium glide, a constant drag, a line in energy — whose integral is the
// range left to the runway; the bank flies the drag, its side changed when the heading leaves a deadband (the S-turns), the angle of attack
// follows the speed: 40° to Mach 14, 14° at Mach 2.5. Pure: a state in, an angle of attack and a bank out, each 1.92 s of flight.

const FT = 0.3048;
const D = Math.PI / 180;
const mid = (a: number, b: number, c: number) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
const sign = (x: number) => (x < 0 ? -1 : 1);

/** the course's error past which the side changes [rad], at a speed over the ground [ft/s] */
const deadbandAt = (VE: number) => mid(K.CY0 + K.CY1 * VE, K.Y1, K.Y2);

/** Table 3.3-1 (b). EEF4 is printed 2.0E−6: 2.0E6, the range beside it (0 to 1.E7) and the energies about it say. */
const K = {
  AK: -3.4573,
  AK1: -4.76,
  ALFM: 33,
  ALIM: 70.84,
  ALMN1: 0.7986355,
  ALMN2: 0.9659258,
  ALMN3: 0.93969,
  ALMN4: 1,
  ASTART: 5.66,
  ACN1: 50,
  CNMFS: 1.645788e-4,
  CT16: [0.1354, -0.1, 0.006],
  CT17: [1.537e-2, -0.58146],
  CT16MN: 0.025,
  CT16MX: 0.35,
  CT17MN: 0.0025,
  CT17MX: 0.014,
  CY0: -0.1309,
  CY1: 1.0908e-4,
  DDLIM: 2,
  DELV: 2300,
  DF: 21,
  D230: 19.8,
  DRDDL: -1.5,
  DT2MIN: 0.008,
  EEF4: 2.0e6,
  ETRAN: 6.002262e7,
  E1: 0.01,
  GS: 32.174,
  GS1: 0.02,
  GS2: 0.02,
  GS3: 0.03767,
  GS4: 0.03,
  LODMIN: 0.5,
  RPT1: 22.4,
  VA: 27637,
  VA1: 22000,
  VA2: 27637,
  VB1: 19000,
  VC16: 23000,
  VELMN: 8000,
  VEROLC: 8000,
  VQ: 5000,
  VRDT: 23000,
  VSAT: 25766.2,
  VS1: 23283.5,
  VTRAN: 10500,
  VYLMAX: 23000,
  YLMIN: 0.03,
  YLMN2: 0.07,
  Y1: 0.3054326,
  Y2: 0.1745329,
  ZK1: 1,
  RLM: 70,
} as const;
/** the CD model of the drag's own drift (CDDOT1…9) */
const CDD = [1500, 2000, 0.15, 0.0783, -8.165e-3, 6.833e-4, 7.5e-5, 13.666e-4, -8.165e-3] as const;
/** the angle of attack by the speed [ft/s]: up to VALP, CALP0 + V (CALP1 + CALP2 V) */
const ALP = [
  [2850, 19.455, -0.776388e-2, 0.2152776e-5],
  [3200, -4.074, 8.747711e-3, -7.44e-7],
  [4500, -4.2778, 0.8875002e-2, -0.7638891e-6],
  [6609, 16.398, -0.3143109e-3, 0.2571456e-6],
  [7789.4, 4.476, 3.1875e-3, 0],
  [14500, -9.9339, 6.887436e-3, -2.374978e-7],
  [Number.POSITIVE_INFINITY, 40, 0, 0],
] as const;

/** The guidance's cycle [s]; the speed over the ground where the terminal guidance takes over [m/s] (2 500 ft/s, Mach 2.5). */
export const ENTRY_CYCLE = 1.92;
export const V_TAEM = 2500 * FT;

/** The angle of attack its entry flies at a speed over the ground [m/s → rad] (EGALPCMD). */
export function entryAlpha(speed: number): number {
  const v = speed / FT;
  const a = ALP.find((s) => v < s[0])!;
  return (a[1] + v * (a[2] + a[3] * v)) * D;
}

/** The course's error at which the bank changes side [rad], at a speed over the ground [m/s]: 17.5° fast, 10° under Mach 4. */
export const entryDeadband = (speed: number): number => deadbandAt(speed / FT);

export interface EntryIn {
  /** the speeds over the ground and in space [m/s]; the height over the runway [m], its rate [m/s] */
  ve: number;
  vi: number;
  h: number;
  hdot: number;
  /** the drag's and the whole air load's accelerations [m/s²], the lift-to-drag ratio */
  drag: number;
  load: number;
  lod: number;
  /** the way left to the threshold by the alignment cone [m]; the course's error [rad]: the craft's less the cone's (> 0: the cone to the left) */
  range: number;
  delaz: number;
  /** the bank flown now [rad, > 0 right] */
  roll: number;
}

export type EntryPhase = "preentry" | "temperature" | "equilibrium" | "constant" | "transition";
const PHASES: EntryPhase[] = ["preentry", "temperature", "equilibrium", "constant", "transition"];

export interface EntryOut {
  phase: EntryPhase;
  /** the angle of attack and the bank asked [rad, > 0 right] */
  alpha: number;
  bank: number;
  /** the drag followed and the drag asked [m/s²], the height rate asked [m/s] */
  dref: number;
  hdotRef: number;
}

/**
 * The guidance's state from one cycle to the next. `canned`: the reference profile flown as it is, no range asked (the deorbit's planning:
 * where its nominal ends, the runway is put — the report's EGFLG 2, carried here to the terminal area).
 */
export class ShuttleEntry {
  phase = 1;
  t2 = 0;
  d23: number = K.D230;
  vcg: number = K.VQ;
  vb2 = K.VB1 ** 2;
  rk = 0;
  rkp = 0;
  dlrdot = 0;
  lm = false;
  vtrb = 60000;
  ddp = 0;
  dzold = 0;
  drefp = 0;
  rdtref = 0;
  c2 = 0;
  itran = false;
  alp = 40;
  rf: [number, number] = [0, 0];
  started = false;
  /** the side banked to last; how many times it has changed */
  side = 0;
  reversals = 0;
  constructor(public canned = false) {}

  step(i: EntryIn, dt = ENTRY_CYCLE): EntryOut {
    const VE = Math.max(i.ve / FT, 100);
    const VI = i.vi / FT;
    const HLS = i.h / FT;
    const RDOT = i.hdot / FT;
    const DRAG = Math.max(i.drag / FT, 1e-3);
    const XLFAC = Math.max(i.load / FT, 1e-3);
    const VE2 = VE * VE;
    const VQ2 = K.VQ ** 2,
      VSIT2 = K.VS1 ** 2,
      VSAT2 = K.VSAT ** 2;
    // EGSCALEHT
    let HS = VE < 12310 ? 18075 + 0.725 * VE : VE < 19675.5 ? 27000 : 45583.5 - 0.9445 * VE;
    HS = Math.max(HS, 20500);
    // EGINIT
    if (!this.started) {
      this.started = true;
      this.rk = -sign(i.delaz);
      this.rkp = this.rk;
      this.dzold = i.delaz;
      this.alp = entryAlpha(i.ve) / D;
      this.rf = [quadRange(0, K.VA1), 0];
    }
    const RPT =
      -(((K.ETRAN - K.EEF4) * Math.log(K.DF / K.ALFM)) / (K.ALFM - K.DF) + (K.VTRAN ** 2 - VQ2) / (2 * K.ALFM)) * K.CNMFS + K.RPT1;
    const TRANGE = (i.range / FT) * K.CNMFS;
    // EGCOMN
    const XLOD = Math.max(i.lod, K.LODMIN);
    let T1 = K.GS * ((VI * VI) / VSAT2 - 1);
    const t2old = this.t2;
    const EEF = K.GS * HLS + VE2 / 2;
    const CAG = 2 * K.GS * HS + VE2;
    let dref5 = 0;
    if (this.phase < 5) {
      const left = TRANGE - RPT;
      this.t2 = this.canned ? K.ALFM : left > 0 ? (K.CNMFS * (VE2 - VQ2)) / (2 * left) : 1e3;
      if (VE < K.VTRAN + K.DELV) {
        const C1 = (this.t2 - K.DF) / (K.ETRAN - K.EEF4);
        const rdt = (-(C1 * (K.GS * HLS - K.EEF4) + K.DF) * 2 * VE * HS) / CAG;
        dref5 = K.DF + (EEF - K.EEF4) * C1 + K.GS4 * (this.rdtref - rdt);
      }
    }
    const t2dot = (this.t2 - t2old) / dt;
    // EGEXEC: the first transition tests
    if (this.phase === 1 && XLFAC >= K.ASTART) this.phase = VE < K.VTRAN ? 5 : 2;
    if (this.phase === 2 && VE < K.VB1) this.phase = 3;
    if ((this.phase === 2 || this.phase === 3) && this.t2 > K.ALFM && !this.canned) this.phase = 4;
    let dref3 = 0,
      dref4 = 0;
    if (this.phase === 2 || this.phase === 3) {
      if (!this.canned) this.predict(VE, TRANGE, RPT, t2dot);
      else this.cannedGlide(VE);
      // EGREF
      let n = VE > K.VA1 ? 1 : 0;
      if (VE > K.VB1) {
        const d = [0, 1].map((k) => quad(k, VE));
        const hd = [0, 1].map((k) => -HS * ((2 * d[k]!) / VE - Q[k]![1] - 2 * Q[k]![2] * VE));
        if (n === 1) {
          const f = d[1]! - d[0]!;
          if (f * (f + (hd[0]! - hd[1]!) * K.GS1) < 0) n = 0;
        }
        this.drefp = this.d23 * d[n]!;
        this.rdtref = this.d23 * hd[n]!;
        this.c2 = Q[n]![1] * this.d23;
      }
      if (VE < K.VA) {
        const aldco = (1 - this.vb2 / VSIT2) / this.d23;
        const d1 = (1 - VE2 / VSIT2) / aldco;
        const r1 = (-2 * HS) / (VE * aldco);
        dref3 = d1 + K.GS2 * (this.rdtref - r1);
        if (dref3 > this.drefp || VE < K.VB1) {
          this.drefp = d1;
          this.rdtref = r1;
          this.c2 = 0;
        }
      }
      dref4 = K.GS3 * (this.rdtref + (2 * HS * this.t2) / VE) + this.t2;
      this.itran = true;
    } else if (this.phase === 4) {
      // EGREF4
      this.drefp = this.t2;
      this.rdtref = (-2 * HS * this.t2) / VE;
      this.c2 = 0;
      this.itran = true;
    } else if (this.phase === 5) this.transition(VE2, VE, EEF, HS, CAG, TRANGE, (K.ALIM * DRAG) / XLFAC);
    // EGALPCMD
    const alpcmd = this.phase === 1 ? 40 : entryAlpha(i.ve) / D;
    const alpdot = (alpcmd - this.alp) / dt;
    this.alp = alpcmd;
    if (this.phase === 1) return this.out(alpcmd, 0);
    // EGGNSLCT
    let C16 = K.CT16[0] * DRAG ** K.CT16[1];
    if (VE < K.VC16) C16 += K.CT16[2] * (DRAG - this.drefp);
    C16 = mid(C16, K.CT16MN, K.CT16MX);
    const C17 = mid(K.CT17[0] * DRAG ** K.CT17[1], K.CT17MN, K.CT17MX);
    // EGLODVCMD
    const a44 = Math.exp(-(VE - CDD[0]) / CDD[1]);
    const cd = CDD[3] + alpcmd * (CDD[4] + CDD[5] * alpcmd) + CDD[2] * a44;
    const cddot = CDD[6] * (DRAG + (K.GS * RDOT) / VE) * a44 + alpdot * (CDD[7] * alpcmd + CDD[8]);
    const C4 = (HS * cddot) / cd;
    if (this.phase === 5) T1 = K.GS * (VE2 / VSAT2 - 1);
    // (the scan's flow chart shows no sign before T1: the lift holds up what the orbit's curve does not — (g − V²/r) / D —, the other term
    // being the reference's own ḧ / D + ḣ / V, term for term)
    const aldref = -T1 / this.drefp + (2 * this.rdtref + this.c2 * HS) / VE;
    const rdtrf = this.rdtref + C4;
    const DD = DRAG - this.drefp;
    if (VE < K.VRDT) {
      if (this.rkp * this.rk < 0) this.vtrb = VE - K.ACN1 * this.drefp;
      const zk = Math.abs(DD) <= Math.abs(this.ddp) || VE > this.vtrb || this.lm ? 0 : K.ZK1;
      this.dlrdot += zk * mid(DD, -K.DDLIM, K.DDLIM);
    }
    this.ddp = DD;
    this.rkp = this.rk;
    let lodv = aldref + C16 * DD + C17 * (rdtrf + this.dlrdot - RDOT);
    const YL = deadbandAt(VE);
    const grows = Math.abs(i.delaz) - Math.abs(this.dzold) > 0;
    this.dzold = i.delaz;
    let lmn: number = K.ALMN2;
    if (YL - (grows ? K.YLMIN : K.YLMN2) < Math.abs(i.delaz)) lmn = K.ALMN1;
    if (VE > K.VYLMAX) lmn = K.ALMN4;
    if (VE < K.VELMN) lmn = K.ALMN3;
    // (under 23 000 ft/s the side is the bank's own: a reversal asked again each cycle until it has passed through the level)
    if (VE < K.VYLMAX && Math.abs(i.roll) > 1e-3) this.rk = sign(i.roll);
    if (this.side && this.rk !== this.side && Math.abs(i.roll) > 1e-3 && sign(i.roll) === this.rk) this.reversals++;
    if (Math.abs(i.roll) > 1e-3) this.side = sign(i.roll);
    lmn *= XLOD;
    const dlzrl = i.delaz * this.rk;
    if (Math.abs(lodv) >= lmn && dlzrl <= 0) {
      this.lm = true;
      lodv = lmn * sign(lodv);
    } else {
      this.lm = false;
      if (dlzrl >= YL) this.rk = -this.rk;
    }
    // EGROLCMD
    let roll = Math.acos(mid(lodv / XLOD, -1, 1)) / D;
    if (VE < K.VEROLC) roll = Math.min(roll, K.RLM);
    // the last transition tests
    if (this.phase === 2 && VE < K.VA && this.drefp < dref3) this.phase = 3;
    if ((this.phase === 2 || this.phase === 3) && VE < this.vcg + K.DELV && this.drefp > dref4) this.phase = 4;
    else if (this.phase === 3 && VE < K.VTRAN + K.DELV && this.drefp > dref5 && this.vcg < K.VTRAN) this.phase = 5;
    else if (this.phase === 4 && VE < K.VTRAN + K.DELV && this.drefp > dref5) this.phase = 5;
    return this.out(alpcmd, this.rk * roll);
  }

  private out(alpha: number, bank: number): EntryOut {
    return {
      phase: PHASES[this.phase - 1]!,
      alpha: alpha * D,
      bank: bank * D,
      dref: this.drefp * FT,
      hdotRef: this.rdtref * FT,
    };
  }

  /** EGRP: the drag level D23 at 19 000 ft/s whose whole profile covers the range left. */
  private predict(VE: number, TRANGE: number, RPT: number, t2dot: number) {
    const VQ2 = K.VQ ** 2,
      VSIT2 = K.VS1 ** 2;
    if (VE > K.VA1) this.rf[1] = quadRange(1, VE);
    else this.rf = [VE < K.VB1 ? 0 : quadRange(0, VE), 0];
    const RFF1 = K.CNMFS * (this.rf[0] + this.rf[1]);
    if (!(t2dot > K.DT2MIN || VE > this.vcg + K.DELV)) return;
    if (VE < K.VB1) this.vb2 = VE * VE;
    this.vcg = K.VQ;
    const d23l = (K.ALFM * (VSIT2 - this.vb2)) / (VSIT2 - VQ2);
    if (this.d23 > d23l) this.vcg = Math.sqrt(VSIT2 - (d23l * (VSIT2 - VQ2)) / this.d23);
    else this.d23 = d23l;
    const A2 = (K.CNMFS * (VSIT2 - this.vb2)) / 2;
    const REQ1 = A2 * Math.log(K.ALFM / this.d23);
    const RCG = (K.CNMFS * (VSIT2 - VQ2)) / (2 * K.ALFM) - A2 / this.d23;
    const R23 = Math.max(TRANGE - RCG - RPT, 1);
    const D231 = (RFF1 + REQ1) / R23;
    this.d23 = D231 >= d23l ? D231 + (A2 * (1 - this.d23 / D231) ** 2) / (2 * R23) : Math.max(D231, K.E1);
  }

  /** the canned profile's glide: where it meets the constant drag */
  private cannedGlide(VE: number) {
    const VSIT2 = K.VS1 ** 2;
    if (VE < K.VB1) return;
    this.vcg = Math.sqrt(Math.max(VSIT2 - (K.ALFM * (VSIT2 - this.vb2)) / this.d23, K.VQ ** 2));
  }

  /** EGTRAN: a drag linear in the energy, down to 21 ft/s² at the terminal area, its level set by the range left. */
  private transition(VE2: number, VE: number, EEF: number, HS: number, CAG: number, TRANGE: number, DLIM: number) {
    if (!this.itran) {
      this.drefp = K.ALFM;
      this.itran = true;
    }
    if (this.canned) this.drefp = K.DF + ((K.ALFM - K.DF) * (EEF - K.EEF4)) / (K.ETRAN - K.EEF4);
    let pt = this.drefp - K.DF;
    if (Math.abs(pt) < K.E1) this.drefp = K.DF + K.E1 * sign(pt);
    if (this.drefp < K.E1) this.drefp = K.E1;
    pt = this.drefp - K.DF;
    let C1 = pt / Math.max(EEF - K.EEF4, 1);
    if (!this.canned) {
      const RER1 = (K.CNMFS * Math.log(this.drefp / K.DF)) / C1;
      const DRDD = Math.min(K.CNMFS / (C1 * this.drefp) - RER1 / pt, K.DRDDL);
      this.drefp += (TRANGE - RER1 - K.RPT1) / DRDD;
      if (this.drefp > DLIM) {
        this.drefp = DLIM;
        C1 = 0;
      }
      if (this.drefp < K.E1) this.drefp = K.E1;
    }
    this.rdtref = (-HS * VE * (2 * this.drefp - C1 * VE2)) / CAG;
    this.c2 = (4 * VE * this.drefp * (1 - (VE2 / CAG) ** 2)) / CAG;
  }
}

/** the temperature phase's two quadratics, D = CQ1 + CQ2 V + CQ3 V² (per unit of D23): the lower from VB1 to VA1, the upper to VA2 */
const Q: [number, number, number][] = (() => {
  const make = (A: number, DX: number, VX: number, VO: number): [number, number, number] => {
    const c3 = (-A * DX) / (2 * (VX - VO) * VO);
    const c2 = -2 * VX * c3;
    return [DX - VO * (c2 + c3 * VO), c2, c3];
  };
  const lo = make(K.AK, 1, K.VA, K.VB1);
  return [lo, make(K.AK1, lo[0] + K.VA1 * (lo[1] + lo[2] * K.VA1), K.VA2, K.VA1)];
})();
const quad = (k: number, v: number) => Q[k]![0] + v * (Q[k]![1] + Q[k]![2] * v);
/** the way flown on a quadratic from the speed `vf` to its low end [ft, per 1/D23] (EGRP's three-point quadrature) */
function quadRange(k: number, vf: number): number {
  const vo = k ? K.VA1 : K.VB1;
  const v1 = (8 * vo + vf) / 9,
    v2 = (vo + vf) / 2,
    v3 = vo + vf - v1;
  const q = (v: number) => Q[k]![0] / v + Q[k]![1] + Q[k]![2] * v;
  return ((27 / q(v1) + 44 / q(v2) + 27 / q(v3)) * (vf - vo)) / 98;
}
