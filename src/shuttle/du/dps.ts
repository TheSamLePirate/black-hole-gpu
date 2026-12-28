// The Shuttle's General Purpose Computers' pages (docs/PLAN-NAVETTE-HELICOPTERES.md, N9 — the Shuttle Crew Operations Manual, 2.6): 51
// columns by 26 rows of green characters, the page of the flight's phase as the crew had it up — the universal pointing on orbit, the
// deorbit's manoeuvre, the entry's trajectory in five pages, the vertical situation of the terminal area —, the systems' summary and the
// horizontal situation beside them. Figures from data.ts alone.

import type { Ctx } from "../../a320/du/set";
import type { MedsData } from "./data";
import { FONT } from "./meds";
import { climbPage, climbTitle } from "./climb";
import { imuPage, starPage } from "./align";
import { relNavPage } from "./relnav";
import { pdrsPage, statusPage } from "./rms";
import { SM_TITLE, type SmPage, smPage } from "./sm";

const COLS = 51,
  W = 19.2,
  H = 35,
  X0 = 22,
  Y0 = 30;
const GREEN = "#3dff7a",
  BRIGHT = "#d8ffe4";
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const pad = (v: number, n: number, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : "").padStart(n);
const two = (v: number) => String(Math.floor(v)).padStart(2, "0");
const clock = (s: number) => `${two(s / 3600)}:${two((s / 60) % 60)}:${two(s % 60)}`;

/** the big X of a display nobody feeds */
export function crossed(x: Ctx) {
  x.strokeStyle = GREEN;
  x.lineWidth = 5;
  for (const [a, b] of [
    [40, 984],
    [984, 40],
  ] as const) {
    x.beginPath();
    x.moveTo(a, 40);
    x.lineTo(b, 850);
    x.stroke();
  }
}

export class Dps {
  private gpc = 1;
  /** characters at a column and a row (0…50, 0…25) */
  private x!: Ctx;
  private put(c: number, r: number, s: string, bright = false) {
    this.x.fillStyle = bright ? BRIGHT : GREEN;
    // (each on its own cell: a grid, whatever the font's advance)
    for (let i = 0; i < s.length; i++) if (s[i] !== " ") this.x.fillText(s[i]!, X0 + (c + i + 0.5) * W, Y0 + (r + 0.5) * H);
  }
  private seg(...p: number[]) {
    const x = this.x;
    x.strokeStyle = GREEN;
    x.lineWidth = 2.5;
    x.beginPath();
    for (let i = 0; i < p.length; i += 2) x.lineTo(X0 + p[i]! * W, Y0 + p[i + 1]! * H);
    x.stroke();
  }
  private head(ops: string, name: string, d: MedsData) {
    this.put(1, 0, ops);
    this.put(Math.max(16, Math.round((COLS - name.length) / 2) - 2), 0, name);
    this.put(37, 0, String(this.gpc));
    const day = Math.floor((d.date.getTime() - Date.UTC(d.date.getUTCFullYear(), 0, 1)) / 864e5) + 1;
    this.put(39, 0, `${String(day).padStart(3, "0")}/${clock((d.date.getTime() / 1000) % 86400)}`);
  }

  /** the page of a display processor (1…4) */
  draw(x: Ctx, d: MedsData, idp: number) {
    this.x = x;
    const D = d.pages.dps[idp - 1]!;
    const sm = D.page in SM_TITLE ? (D.page as SmPage) : null;
    const fed = (sm ? d.gpc.sm : d.gpc.flight)[idp - 1] ?? null;
    this.gpc = fed ?? 0;
    x.font = `bold 29px ${FONT}`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    if (fed === null) {
      // (no computer has written to it for three seconds)
      crossed(x);
      this.put(COLS - 10, 22, "POLL FAIL", true);
    } else if (sm) {
      this.head(...SM_TITLE[sm], d);
      const put = (c: number, r: number, s: string, b?: boolean) => this.put(c, r, s, b);
      const bus = d.power.main.some((v) => v > 24);
      if (sm === "pdrs") pdrsPage(d.arm, bus, put);
      else if (sm === "rms") statusPage(d.arm, bus, put);
      else smPage(sm, d.systems, d.power, put);
    } else if (D.page === "imu" || D.page === "trk") {
      const imu = D.page === "imu";
      this.head(`${d.mode >= 301 ? "3" : "2"}011/02${imu ? 1 : 2}/`, imu ? "IMU ALIGN" : "S TRK/COAS CNTL", d);
      (imu ? imuPage : starPage)(d.align, (c, r, s, b) => this.put(c, r, s, b));
    } else if (D.page === "rcs") this.rcs(d);
    else if (d.climb) this.climb(d);
    // (near the station, on its own; far from any, asked: its figures not there)
    else if (D.page === "rel" || (d.rel && D.page === "main" && d.mode === 201)) this.relative(d);
    else if (D.page === "horiz") d.mode >= 301 ? this.horizontal(d) : this.pointing(d);
    else if (d.mode >= 305) this.vertical(d);
    else if (d.mode === 304) this.entry(d);
    else if (d.mode >= 301) this.deorbit(d);
    else this.pointing(d);
    // (the scratch pad)
    this.seg(0, 23.9, COLS, 23.9);
    this.put(0, 24, D.message || (fed === null ? "" : d.gpc.fault), true);
    this.put(0, 25, D.pad, true);
    this.put(47, 25, `(${String(idp).padStart(2, "0")})`);
  }

  /** the climb's trajectory, or the return's to the launch site */
  private climb(d: MedsData) {
    this.head(`${d.mode}1/   /`, climbTitle(d.climb!), d);
    const at = (c: number, r: number) => [X0 + c * W, Y0 + r * H] as const;
    climbPage(d.climb!, d.accel, {
      put: (c, r, s, b) => this.put(c, r, s, b),
      seg: (...p) => this.seg(...p),
      dashed: (on) => this.x.setLineDash(on ? [9, 9] : []),
      craft: (c, r) => {
        const [px, py] = at(c, r);
        this.x.fillStyle = BRIGHT;
        this.x.beginPath();
        this.x.moveTo(px, py - 14);
        this.x.lineTo(px - 11, py + 10);
        this.x.lineTo(px + 11, py + 10);
        this.x.fill();
      },
      ring: (c, r) => {
        const [px, py] = at(c, r);
        this.x.strokeStyle = BRIGHT;
        this.x.lineWidth = 3;
        this.x.beginPath();
        this.x.arc(px, py, 8, 0, 7);
        this.x.stroke();
      },
    });
  }

  /** the station from the orbiter, near it */
  private relative(d: MedsData) {
    this.head(`${d.mode}1/033/`, "REL NAV", d);
    if (!d.rel) return this.put(1, 3, "NO TARGET WITHIN 5 KM", true);
    relNavPage(d.rel, {
      put: (c, r, s, b) => this.put(c, r, s, b),
      seg: (...p) => this.seg(...p),
      dashed: (on) => this.x.setLineDash(on ? [7, 9] : []),
    });
  }

  private pointing(d: MedsData) {
    this.head("2011/   /", "UNIV PTG", d);
    this.put(1, 2, "CUR MNVR COMPL");
    this.put(1, 4, "1 START TIME ___/__:__:__");
    this.put(1, 6, "MNVR OPTION");
    ["5 R", "6 P", "7 Y"].forEach((k, i) =>
      this.put(
        2,
        7 + i,
        `${k} ${pad([d.roll, d.pitch, d.heading][i]! + (([d.roll, d.pitch, d.heading][i]! as number) < 0 ? 360 : 0), 6, 2)}`,
      ),
    );
    this.put(1, 11, "TRK/ROT OPTIONS");
    this.put(2, 12, "8 TGT ID   2");
    this.put(2, 14, "9  RA");
    this.put(2, 15, "10 DEC");
    this.put(2, 16, `11 LAT ${pad(d.lat, 8, 3)}`);
    this.put(2, 17, `12 LON ${pad(d.lon, 8, 3)}`);
    this.put(2, 18, `13 ALT ${pad(d.h / 6076.1, 7, 1)}`);
    this.put(24, 2, "START MNVR 18");
    this.put(24, 3, "      TRK  19");
    this.put(24, 4, "      ROT  20");
    this.put(24, 5, `   CNCL    21${d.auto ? "" : "*"}`);
    this.put(24, 7, "ATT MON");
    this.put(25, 8, "22 MON AXIS 1 +X");
    this.put(25, 9, "ERR TOT 23*");
    this.put(25, 10, "ERR DAP 24");
    this.put(24, 13, "        ROLL   PITCH     YAW");
    const a3 = [d.roll, d.pitch, d.heading].map((v) => pad((v + 360) % 360, 7, 2)).join(" ");
    this.put(24, 14, `CUR  ${a3}`);
    this.put(24, 15, `REQD ${a3}`);
    this.put(24, 16, `ERR  ${["+0.00", "+0.00", "+0.00"].map((s) => s.padStart(7)).join(" ")}`);
    this.put(24, 17, `RATE ${d.rates.map((v) => `${v < 0 ? "-" : "+"}${Math.min(Math.abs(v), 9.999).toFixed(3)}`.padStart(7)).join(" ")}`);
    if (d.orbit) this.put(24, 20, `HA ${pad(d.orbit.ha, 5)}  HP ${pad(d.orbit.hp, 5)} NM`);
    this.put(24, 21, `VI ${pad(d.vi, 7)} FPS`);
  }

  private deorbit(d: MedsData) {
    this.head(`${d.mode}1/   /`, "DEORB MNVR", d);
    const on = (e: MedsData["engines"]) => (d.engines === e ? "*" : "");
    this.put(1, 2, `OMS BOTH 1${on("both")}`);
    this.put(1, 3, `      L  2${on("left")}`);
    this.put(1, 4, `      R  3${on("right")}`);
    this.put(1, 5, `RCS SEL  4${on("rcs")}`);
    this.put(1, 7, "5 TV ROLL 180");
    this.put(1, 8, "TRIM LOAD");
    this.put(2, 9, "6 P   +0.4");
    this.put(2, 10, "7 LY  -5.7");
    this.put(2, 11, "8 RY  +5.7");
    this.put(1, 12, `9 WT ${pad(d.weight, 7)}`);
    this.put(1, 13, `10 TIG`);
    const b = d.burn;
    if (b) this.put(2, 14, `T-${clock(Math.max(b.tgo, 0))}`, b.tgo < 60);
    this.put(1, 16, "TGT PEG 7");
    this.put(2, 17, `19 ΔVX ${b ? pad(-b.dv, 7, 1) : ""}`);
    this.put(2, 18, "20 ΔVY     0.0");
    this.put(2, 19, "21 ΔVZ     0.0");
    this.put(22, 2, "BURN ATT");
    ["24 R", "25 P", "26 Y"].forEach((k, i) => this.put(22, 3 + i, `${k} ${pad(([d.roll, d.pitch, d.heading][i]! + 360) % 360, 4)}`));
    this.put(22, 6, "MNVR 27");
    this.put(22, 8, "REI");
    this.put(22, 9, "TFF");
    this.put(22, 11, "GMBL   L     R");
    this.put(23, 12, "P  +0.4  +0.4");
    this.put(23, 13, "Y  -5.7  +5.7");
    this.put(22, 16, `SITE ${d.site ? d.site.name.slice(0, 12).toUpperCase() : "----"}`);
    this.put(37, 2, "EXEC", d.mode === 302);
    this.put(37, 4, `ΔVTOT ${b ? pad(b.dv, 6, 1) : ""}`);
    this.put(37, 5, `TGO   ${b ? pad(b.left, 6) : ""}`);
    this.put(37, 7, `VGO X ${b ? pad(b.dv - b.done, 6, 1) : ""}`);
    this.put(41, 8, "Y    0.0");
    this.put(41, 9, "Z    0.0");
    this.put(38, 12, "    HA    HP");
    this.put(36, 13, `CUR ${d.orbit ? `${pad(d.orbit.ha, 5)} ${pad(d.orbit.hp, 5)}` : ""}`);
    this.put(36, 14, "TGT         11");
    const f = d.fwd;
    this.put(36, 17, `FWD RCS ARM 35${f.arm ? "*" : ""}`);
    this.put(40, 18, `DUMP  36${f.dump ? "*" : ""}`);
    this.put(40, 19, `OFF   37${f.arm || f.dump ? "" : "*"}`);
  }

  /** the entry's trajectory: the relative speed against the way left (its five pages by the speed), the craft's mark on the drag's lines */
  private entry(d: MedsData) {
    const v = d.vrel;
    const pages = [27000, 17000, 14000, 10400, 5000, 2500];
    let p = 0;
    while (p < 4 && v < pages[p + 1]!) p++;
    this.head("3041/   /", `ENTRY TRAJ ${p + 1}`, d);
    const [v0, v1] = [pages[p]!, pages[p + 1]!];
    // (the box: the speed down, the way left across — a line for each drag [ft/s²]: R ≈ (v₀² − v₁²)/2D from the page's end)
    const bx = 1,
      by = 2,
      bw = 31,
      bh = 19;
    this.seg(bx, by, bx + bw, by, bx + bw, by + bh, bx, by + bh, bx, by);
    const nmFor = (sp: number, drag: number) => (sp * sp - 2500 * 2500) / (2 * drag) / 6076.1;
    const drags = [10, 15, 20, 25, 33, 40];
    const rMax = nmFor(v0, 11) + 60;
    const pt = (sp: number, r: number) => [bx + clamp(1 - r / rMax, 0, 1) * bw, by + ((v0 - sp) / (v0 - v1)) * bh] as const;
    this.x.save();
    this.x.beginPath();
    this.x.rect(X0 + bx * W, Y0 + by * H, bw * W, bh * H);
    this.x.clip();
    for (const g of drags) {
      const q: number[] = [];
      for (let i = 0; i <= 12; i++) q.push(...pt(v0 - ((v0 - v1) * i) / 12, nmFor(v0 - ((v0 - v1) * i) / 12, g)));
      this.x.setLineDash(g === 25 ? [] : [9, 9]);
      this.seg(...q);
    }
    this.x.setLineDash([]);
    if (d.range !== null) {
      const [cx, cy] = pt(clamp(v, v1, v0), d.range);
      const [px, py] = [X0 + cx * W, Y0 + cy * H];
      this.x.fillStyle = BRIGHT;
      this.x.beginPath();
      this.x.moveTo(px, py + 15);
      this.x.lineTo(px - 12, py - 11);
      this.x.lineTo(px + 12, py - 11);
      this.x.fill();
    }
    this.x.restore();
    drags.forEach((g, i) => this.put(4 + i * 4.6, by - 0.95, String(g)));
    const row = (r: number, k: string, s: string, b = false) => {
      this.put(33, r, k);
      this.put(50 - s.length, r, s, b);
    };
    row(2, "V REL", pad(v, 6));
    row(3, "D", pad(d.drag, 5, 1));
    row(4, "D REF", d.dref === null ? "" : pad(d.dref, 5, 1));
    row(5, "Ḣ", pad(d.hdot, 5));
    row(6, "H K", pad(d.h / 1000, 5, 1));
    row(8, "α", pad(d.alpha, 5, 1));
    row(9, "ROLL CMD", d.bankCmd === null ? "" : `${Math.round(Math.abs(d.bankCmd))}${d.bankCmd > 0 ? "R" : "L"}`, true);
    row(10, "    ACT", `${Math.round(Math.abs(d.roll))}${d.roll > 0 ? "R" : "L"}`);
    row(12, "ΔAZ", d.delaz === null ? "" : `${Math.abs(d.delaz).toFixed(1)}${d.delaz > 0 ? "R" : "L"}`);
    row(13, "RANGE", d.range === null ? "" : pad(d.range, 5));
    row(15, "NY", "0.00");
    row(16, "NZ", d.nz.toFixed(2));
    row(17, "Q", pad(d.q, 5));
    row(19, "PHASE", d.phase.slice(0, 8).toUpperCase());
    this.put(1, 22, `ELVN  L ${pad(d.elevon[0], 4, 1)}  R ${pad(d.elevon[1], 4, 1)}   BF ${pad(d.flap, 3)}`);
    this.put(1, 23, `SPDBK ${pad(d.brake, 3)}%  CMD ${pad(d.brakeCmd, 3)}%`);
  }

  /** the vertical situation: the height and the energy against the way left */
  private vertical(d: MedsData) {
    const near = d.h < 30e3;
    this.head(`${d.mode}1/   /`, `VERT SIT ${near ? 2 : 1}`, d);
    const R = near ? 30 : 70,
      H1 = near ? 30e3 : 100e3;
    const bx = 1,
      by = 2,
      bw = 31,
      bh = 19;
    this.seg(bx, by, bx + bw, by, bx + bw, by + bh, bx, by + bh, bx, by);
    const pt = (r: number, h: number) => [bx + clamp(1 - r / R, 0, 1) * bw, by + bh * (1 - clamp(h / H1, 0, 1))] as const;
    // (the nominal, what is too high and too low: the final's 19°, then the cone's glide)
    const nom = (r: number) => (r < 7 ? r * 6076.1 * 0.344 : 7 * 6076.1 * 0.344 + (r - 7) * 1560);
    for (const [k, dash] of [
      [1, false],
      [1.32, true],
      [0.74, true],
    ] as const) {
      const q: number[] = [];
      for (let i = 0; i <= 24; i++) {
        const r = (R * i) / 24;
        q.push(...pt(r, nom(r) * k));
      }
      this.x.setLineDash(dash ? [9, 9] : []);
      this.seg(...q);
    }
    this.x.setLineDash([]);
    if (d.range !== null) {
      const [cx, cy] = pt(d.range, d.h);
      const [px, py] = [X0 + cx * W, Y0 + cy * H];
      this.x.strokeStyle = BRIGHT;
      this.x.lineWidth = 3;
      this.x.beginPath();
      this.x.arc(px, py, 11, 0, 7);
      this.x.stroke();
      this.x.beginPath();
      this.x.moveTo(px - 20, py);
      this.x.lineTo(px + 20, py);
      this.x.stroke();
    }
    const row = (r: number, k: string, s: string, b = false) => {
      this.put(33, r, k);
      this.put(50 - s.length, r, s, b);
    };
    row(2, "H", pad(Math.round(d.h / 10) * 10, 6));
    row(3, "Ḣ", pad(d.hdot, 5));
    row(4, "EAS", pad(d.keas, 4));
    row(5, "M", d.mach.toFixed(2));
    row(7, "RWY NM", d.range === null ? "" : pad(d.range, 5, 1));
    row(8, "ΔY FT", d.across === null ? "" : pad(d.across, 6));
    row(9, "E-E REF", d.energy === null ? "" : pad(d.energy, 6));
    row(11, "α", pad(d.alpha, 5, 1));
    row(12, "NZ", d.nz.toFixed(2));
    row(13, "SPDBK", `${pad(d.brake, 3)}%`);
    row(14, "  CMD", `${pad(d.brakeCmd, 3)}%`);
    row(16, "BF", pad(d.flap, 4));
    row(17, "ELVN", pad((d.elevon[0] + d.elevon[1]) / 2, 5, 1));
    row(19, d.onGround ? "WOWLON" : "LEG", d.onGround ? "" : d.leg.toUpperCase(), true);
    this.put(1, 22, `SITE ${d.site ? d.site.name.toUpperCase().slice(0, 22) : "----"}`);
    this.put(1, 23, `GEAR ${d.gear > 0.99 ? "DN" : d.gear > 0.01 ? "--" : "UP"}   ATT INRTL   TAEM GDNC AUTO`);
  }

  /** the horizontal situation: the runway, the way in, seen from above */
  private horizontal(d: MedsData) {
    this.head(`${d.mode}1/050/`, "HORIZ SIT", d);
    this.put(1, 2, "PTI   1 INH*");
    this.put(1, 4, `41 ${d.site ? d.site.name.toUpperCase().slice(0, 14) : "----"}`);
    this.put(1, 5, `40 TAEM TGT`);
    this.put(1, 6, `   ${d.leg ? (d.leg === "acquire" ? "ACQ" : d.leg.toUpperCase()) : "NOM"}`);
    this.put(1, 8, "NAV   STAT DELTA");
    // (what corrects it now; how far off it is, in nautical miles, in thousands of feet)
    const N = d.systems.nav;
    const on = (a: readonly boolean[]) => a.map((x, k) => (x ? String(k + 1) : "-")).join("");
    const off = Math.hypot(N.err[0], N.err[1]) / 1852;
    this.put(1, 9, `TACAN  ${on(N.tacan)} ${pad(off, 5, 2)}`, !N.tacan.some((x) => x) && d.mach < 5);
    this.put(1, 10, `GPS    ${N.gps ? "AUT" : "INH"} ${pad(off, 5, 2)}`, !N.gps);
    this.put(1, 11, `MLS    ${on(N.mls)}`);
    this.put(1, 12, `ADTA H ${d.air === "left" || d.air === "right" ? "AUT" : "INH"} ${pad((N.err[2] * 3.28084) / 1000, 5, 1)}`);
    this.put(1, 14, `ALTM 9   ${d.site ? "29.92" : ""}`);
    this.put(1, 16, `WINDS HD 33 NOM`);
    this.put(1, 22, `RWY NM ${d.range === null ? "" : pad(d.range, 6, 1)}   ΔY ${d.across === null ? "" : pad(d.across, 7)}`);
    const cx = 36,
      cy = 14,
      R = 12;
    if (d.along === null || d.across === null || !d.site) {
      this.put(29, 13, "NO TAEM GUIDANCE");
      return;
    }
    // (the craft fixed low in the middle, its nose up: the runway and its axis turn about it)
    const k = clamp(Math.hypot(d.along, d.across) / 6076.1, 6, 60) / R;
    const psi = ((d.heading - d.site.hdg) * Math.PI) / 180;
    const map = (al: number, ac: number) => {
      const u = (al - d.along!) / 6076.1 / k,
        r = (ac - d.across!) / 6076.1 / k;
      const f = u * Math.cos(psi) + r * Math.sin(psi),
        s = -u * Math.sin(psi) + r * Math.cos(psi);
      return [cx + s * (H / W), cy + 6 - f] as const;
    };
    this.x.save();
    this.x.beginPath();
    this.x.rect(X0 + 20 * W, Y0 + 1.6 * H, 31 * W, 22 * H);
    this.x.clip();
    this.x.lineWidth = 6;
    this.seg(...map(0, 0), ...map(15000, 0));
    this.x.setLineDash([10, 9]);
    this.seg(...map(0, 0), ...map(-42650, 0));
    this.x.setLineDash([]);
    for (const side of d.leg === "final" || d.onGround ? [] : d.across > 0 ? [1] : [-1]) {
      const q: number[] = [];
      for (let a = 0; a <= 360; a += 15) {
        const t = (a * Math.PI) / 180;
        q.push(...map(-42650 + 16400 * Math.sin(t), side * 16400 * (1 - Math.cos(t))));
      }
      this.seg(...q);
    }
    this.x.restore();
    this.seg(cx, cy + 5.2, cx, cy + 7.2);
    this.seg(cx - 1.2, cy + 6.3, cx + 1.2, cy + 6.3);
    this.seg(cx - 0.5, cy + 7.1, cx + 0.5, cy + 7.1);
  }

  /** SPEC 23, the thrusters: each module's tank — helium, propellant's pressure, quantity —, its manifolds, those of its jets that fire */
  private rcs(d: MedsData) {
    this.head(`${d.mode}1/023/`, "RCS", d);
    (
      [
        ["FWD", "fwd", "rcsF", "F"],
        ["L", "left", "rcsL", "L"],
        ["R", "right", "rcsR", "R"],
      ] as const
    ).forEach(([name, side, tank, id], i) => {
      const c = 1 + i * 17;
      const q = d.tanks[tank];
      this.put(c + 3, 2, `${name} RCS`, true);
      this.put(c, 4, `He P  ${pad(q.he, 6)}`);
      this.put(c, 5, `TK P  ${pad(q.psi, 6)}`, q.psi < 200);
      this.put(c, 6, `QTY % ${pad(q.share * 100, 6)}`, q.share < 0.1);
      this.put(c, 8, "MANF  VLV");
      d.manifolds[side].forEach((o, k) => this.put(c, 9 + k, `  ${k + 1}   ${o ? "OP" : "CL"}`, !o));
      this.put(c, 15, "JETS");
      const lit = d.firing.filter((j) => j[0] === id);
      for (let k = 0; k < Math.min(lit.length, 9); k++) this.put(c + (k % 3) * 5, 16 + Math.floor(k / 3), lit[k]!, true);
    });
    this.seg(17, 1.6, 17, 19);
    this.seg(34, 1.6, 34, 19);
    this.put(1, 20, `OMS QTY %   L ${pad(d.tanks.omsL.share * 100, 4)}   R ${pad(d.tanks.omsR.share * 100, 4)}`);
  }
}
