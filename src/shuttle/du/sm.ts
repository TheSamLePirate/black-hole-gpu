// The systems management computer's pages (docs/PLAN-NAVETTE-HELICOPTERES.md, N10 — the Shuttle Crew Operations Manual, 2.6 and the systems'
// chapters): the systems' summaries 78 and 79, the environment (66), the electricity (67), the cryogenics (68), the auxiliary power units and
// the hydraulics (86), the thermal control (88). Each a list of characters at a column and a row, the figures from the systems (systems.ts);
// `bright`: out of its limits, an arrow beside it. Pure.

import { APU, at, COOL, CRYO, cryoPress, freonFlow, HYD, type OrbiterState, type Power, smokeLights, waterFlow } from "../systems";

export type SmPage = "sm" | "sm2" | "env" | "elec" | "cryo" | "apu" | "therm" | "pdrs" | "rms";
export type Put = (c: number, r: number, s: string, bright?: boolean) => void;
export const SM_TITLE: Record<SmPage, [string, string]> = {
  sm: ["2011/   /078", "SM SYS SUMM 1"],
  sm2: ["2011/   /079", "SM SYS SUMM 2"],
  env: ["2011/066/", "ENVIRONMENT"],
  elec: ["2011/067/", "ELECTRIC"],
  cryo: ["2011/068/", "CRYO SYSTEM"],
  apu: ["2011/086/", "APU/HYD"],
  therm: ["2011/088/", "APU/ENVIRON THERM"],
  // (the robot arm's: rms.ts)
  pdrs: ["2011/094/", "PDRS CONTROL"],
  rms: ["2011/   /169", "PDRS STATUS"],
};

const U = [0, 1, 2] as const;
const pad = (v: number, n: number, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : "").padStart(n);
const nth = (base: string, i: number, rest: string) => `${base}${i ? `[${i}]` : ""}/${rest}`;

/** a page's characters */
export function smPage(page: SmPage, X: OrbiterState, W: Power, put: Put) {
  /** a row of figures under columns `w` wide, those out of their limits marked by an arrow */
  const row = (
    c: number,
    r: number,
    name: string,
    v: number[],
    w: number,
    d: number,
    bad: (x: number, i: number) => "" | "↑" | "↓",
    at0 = 9,
  ) => {
    put(c, r, name);
    v.forEach((x, i) => {
      const m = bad(x, i);
      put(c + at0 + i * w, r, pad(x, w - 1, d) + (m || ""), !!m);
    });
  };
  const ok = () => "" as const;
  const range = (lo: number, hi: number) => (x: number) => (x < lo ? "↓" : x > hi ? "↑" : "");
  const C = X.cabin;
  const press = C.o2 + C.n2;
  const smoke = (l: string) => (smokeLights(X).includes(l) ? 2.4 : 0);

  if (page === "sm") {
    put(1, 2, "SMOKE    1/A   2/B");
    put(1, 3, "CABIN    0.0");
    put(1, 4, "L/R FD   0.0   0.0");
    U.forEach((k) => {
      const [a, b] = [smoke(`sd-avbay${k + 1}-light-l`), smoke(`sd-avbay${k + 1}-light-r`)];
      put(1, 5 + k, `${k ? "      " : "AV BAY"} ${k + 1}${pad(a, 4, 1)}${pad(b, 6, 1)}`, a + b > 0);
    });
    put(1, 9, `CABIN  PRESS ${pad(press, 5, 1)}`, press < 14 || press > 15.4);
    put(1, 10, `   dP/dT-EQ  ${C.rate < 0 ? "-" : "+"}${Math.abs(C.rate).toFixed(2).replace(/^0/, "")}`, C.rate < -0.02);
    put(1, 11, `   O2 FLO  1 ${pad(C.inO2, 4, 1)}`);
    put(1, 12, "           2  0.0");
    const fan = (at(X, "eclss/cabin/fan-A-switch") && W.ac[2] > 0) || (at(X, "eclss/cabin/fan-B-switch") && W.ac[1] > 0);
    put(1, 13, `   FAN ΔP   ${fan ? "5.55" : "0.00"}`, !fan);
    put(1, 14, `   HX OUT T  ${pad(Math.min(...X.freon.map((f) => f.out)) + 7, 3)}`);
    put(1, 16, `PPO2 ${pad(C.o2, 5, 2)}  CO2 ${pad(C.co2, 4, 1)}`, C.o2 < 2.8 || C.co2 > 7.6);
    put(25, 2, "DC VOLTS  1/A   2/B   3/C");
    row(25, 3, "FC", W.volts as number[], 6, 1, range(26.4, 32.9), 8);
    row(25, 4, "MAIN", W.main as number[], 6, 1, range(26.4, 32), 8);
    row(25, 5, "ESS", W.ess as number[], 6, 1, range(25, 32), 8);
    ["øA", "øB", "øC"].forEach((p, k) => {
      if (!k) put(25, 7, "AC VOLT");
      put(33, 7 + k, p);
      W.ac.forEach((v, i) => put(35 + i * 5, 7 + k, pad(v ? v - ((i + k) % 3 === 2 ? 1 : 0) : 0, 5), v < 110));
    });
    put(25, 11, "FUEL CELL");
    row(26, 12, "AMPS", W.amps as number[], 5, 0, (x) => (x > 436 ? "↑" : ""), 6);
    put(26, 13, `REAC VLV ${U.map((i) => (at(X, nth("electrical/fc", i, "reactant-valve-status")) ? "  OP " : "  CL ")).join("")}`);
    row(
      26,
      14,
      "STACK T",
      X.cells.map((q) => q.stack),
      5,
      0,
      (x, i) => (X.cells[i]!.on ? range(172.5, 243.7)(x) : ""),
      7,
    );
    row(
      26,
      15,
      "EXIT T",
      X.cells.map((q) => q.stack - 51),
      5,
      0,
      ok,
      7,
    );
    put(26, 17, `TOTAL AMPS ${pad(W.amps[0] + W.amps[1] + W.amps[2], 5)}`);
    put(29, 18, `KW ${pad(W.total, 9, 1)}`);
    put(1, 18, `IMU FAN ΔP  ${["A", "B", "C"].some((k) => at(X, `eclss/avbay/imu-fan-${k}-switch`)) ? "4.10" : "0.00"}`);
    const f = [freonFlow(X, W, 0), freonFlow(X, W, 1)];
    put(1, 20, `FREON FLOW ${pad(f[0]!, 5)} ${pad(f[1]!, 5)}`, Math.min(...f) < 1200);
    return;
  }
  if (page === "sm2") {
    put(1, 2, "CRYO TK     1    2    3    4    5");
    row(
      1,
      3,
      "H2 PRESS",
      U5((k) => cryoPress(X, "h2", k)),
      5,
      0,
      range(150, 290),
    );
    row(
      1,
      4,
      "O2 PRESS",
      U5((k) => cryoPress(X, "o2", k)),
      5,
      0,
      range(540, 1000),
    );
    put(1, 6, "APU         1    2    3");
    row(
      1,
      7,
      "TEMP EGT",
      X.apus.map((a) => (a.speed > 50 ? 960 : a.oil + 12)),
      5,
      0,
      ok,
    );
    row(
      1,
      8,
      "OIL IN",
      X.apus.map((a) => a.oil),
      5,
      0,
      (x) => (x > 290 ? "↑" : ""),
    );
    row(
      1,
      9,
      "SPEED %",
      X.apus.map((a) => a.speed),
      5,
      0,
      (x) => (x > APU.over ? "↑" : ""),
    );
    row(
      1,
      10,
      "FUEL QTY",
      X.apus.map((a) => (100 * a.fuel) / APU.fuel),
      5,
      0,
      (x) => (x < 20 ? "↓" : ""),
    );
    put(1, 12, "HYD         1    2    3");
    row(
      1,
      13,
      "PRESS",
      X.hyd.map((h) => h.psi),
      5,
      0,
      (x, i) => (X.apus[i]!.speed > APU.low && x < HYD.ok ? "↓" : ""),
    );
    row(
      1,
      14,
      "RSVR T",
      X.hyd.map((h) => h.oil),
      5,
      0,
      ok,
    );
    row(
      1,
      15,
      "H2O QTY",
      X.apus.map((a) => (100 * a.water) / APU.water),
      5,
      0,
      (x) => (x < 20 ? "↓" : ""),
    );
    put(1, 17, "THERM CNTL  1    2");
    row(
      1,
      18,
      "H2O FLOW",
      [0, 1].map((k) => waterFlow(X, W, k)),
      6,
      0,
      ok,
    );
    row(
      1,
      19,
      "FREON FL",
      [0, 1].map((k) => freonFlow(X, W, k)),
      6,
      0,
      (x) => (x < 1200 ? "↓" : ""),
    );
    row(
      1,
      20,
      "EVAP OUT",
      X.freon.map((f) => f.out),
      6,
      0,
      range(32, 60),
    );
    put(27, 6, "AV BAY      1    2    3");
    row(
      27,
      7,
      "TEMP",
      X.bays.map((b) => b.temp),
      5,
      0,
      (x) => (x > 130 ? "↑" : ""),
    );
    return;
  }
  if (page === "env") {
    put(1, 2, "CABIN");
    put(1, 3, ` dP/dT  ${pad(C.rate, 6, 3)}`, C.rate < -0.02);
    put(1, 4, ` PPO2   ${pad(C.o2, 6, 2)}`, C.o2 < 2.8 || C.o2 > 3.6);
    put(1, 5, ` PRESS  ${pad(press, 6, 1)}`, press < 14);
    put(1, 6, ` TEMP   ${pad(C.temp, 6)}`, C.temp > 95);
    put(1, 7, ` PPCO2  ${pad(C.co2, 6, 1)}`, C.co2 > 7.6);
    put(1, 9, "O2/N2 CNTL  SYS1  SYS2");
    put(1, 10, ` O2 FLOW   ${pad(C.inO2, 5, 1)}   0.0`);
    put(1, 11, ` N2 FLOW   ${pad(C.inN2, 5, 1)}   0.0`);
    put(1, 12, ` N2 QTY    ${pad(X.n2[0] * 2.205, 5)} ${pad(X.n2[1] * 2.205, 5)}`, X.n2[0] < 10);
    put(1, 14, "SUPPLY H2O");
    const w = X.supply / COOL.supply;
    ["A", "B", "C", "D"].forEach((k, i) => put(1, 15 + i, ` QTY ${k}   ${pad(100 * Math.min(Math.max(w * 4 - i, 0), 1), 5)}`));
    put(27, 2, "AV BAY      1    2    3");
    row(
      27,
      3,
      "TEMP",
      X.bays.map((b) => b.temp),
      5,
      0,
      (x) => (x > 130 ? "↑" : ""),
    );
    row(
      27,
      4,
      "SMOKE",
      X.bays.map((b) => b.smoke * 2.4),
      5,
      1,
      (x) => (x > 0.7 ? "↑" : ""),
    );
    put(27, 5, `HALON  ${X.bays.map((b) => (b.halon ? "   DC" : "   OK")).join("")}`);
    put(27, 8, "CABIN FAN");
    put(27, 9, ` A ${at(X, "eclss/cabin/fan-A-switch") ? "ON " : "OFF"}   B ${at(X, "eclss/cabin/fan-B-switch") ? "ON" : "OFF"}`);
    return;
  }
  if (page === "elec") {
    put(1, 2, "DC          1/A   2/B   3/C");
    row(1, 3, "FC VOLTS", W.volts as number[], 6, 1, range(26.4, 32.9));
    row(1, 4, "AMPS", W.amps as number[], 6, 0, (x) => (x > 436 ? "↑" : ""));
    row(1, 5, "KW", W.kW as number[], 6, 1, (x) => (x > 12 ? "↑" : ""));
    row(1, 7, "MAIN", W.main as number[], 6, 1, range(26.4, 32));
    row(1, 8, "ESS", W.ess as number[], 6, 1, range(25, 32));
    put(1, 9, `TIE      ${U.map((i) => (at(X, nth("electrical/bus", i, "tie-switch")) ? "  ON  " : "  OFF ")).join("")}`);
    put(1, 11, "AC          1     2     3");
    row(1, 12, "VOLT øA", W.ac as number[], 6, 0, range(110, 123));
    row(1, 13, "     øB", W.ac as number[], 6, 0, range(110, 123));
    row(1, 14, "     øC", W.ac as number[], 6, 0, range(110, 123));
    row(
      1,
      15,
      "AMPS",
      W.ac.map((v) => (v ? 4.3 : 0)),
      6,
      1,
      ok,
    );
    put(1, 18, `TOTAL AMPS ${pad(W.amps[0] + W.amps[1] + W.amps[2], 6)}   KW ${pad(W.total, 5, 1)}`);
    return;
  }
  if (page === "cryo") {
    put(1, 2, "O2 TK       1    2    3    4    5");
    row(
      1,
      3,
      "PRESS",
      U5((k) => cryoPress(X, "o2", k)),
      5,
      0,
      range(540, 1000),
    );
    row(
      1,
      4,
      "QTY LB",
      U5((k) => X.o2[k]! * 2.205),
      5,
      0,
      (x) => (x < 40 ? "↓" : ""),
    );
    row(
      1,
      5,
      "QTY %",
      U5((k) => (100 * X.o2[k]!) / CRYO.o2),
      5,
      0,
      ok,
    );
    put(1, 8, "H2 TK       1    2    3    4    5");
    row(
      1,
      9,
      "PRESS",
      U5((k) => cryoPress(X, "h2", k)),
      5,
      0,
      range(150, 290),
    );
    row(
      1,
      10,
      "QTY LB",
      U5((k) => X.h2[k]! * 2.205),
      5,
      0,
      (x) => (x < 5 ? "↓" : ""),
    );
    row(
      1,
      11,
      "QTY %",
      U5((k) => (100 * X.h2[k]!) / CRYO.h2),
      5,
      0,
      ok,
    );
    const kwh = X.h2.reduce((a, b) => a + b, 0) / 0.0425;
    put(1, 14, `ENERGY LEFT ${pad(kwh, 6)} KWH`);
    put(1, 15, `AT ${pad(W.total, 4, 1)} KW   ${pad(kwh / Math.max(W.total, 0.1) / 24, 5, 1)} DAYS`);
    return;
  }
  if (page === "apu") {
    put(1, 2, "APU            1     2     3");
    const r3 = (r: number, name: string, f: (i: number) => number, d = 0, bad: (x: number, i: number) => "" | "↑" | "↓" = ok) =>
      row(1, r, name, U.map(f), 6, d, bad, 12);
    r3(
      3,
      "SPEED %",
      (i) => X.apus[i]!.speed,
      0,
      (x) => (x > APU.over ? "↑" : ""),
    );
    r3(
      4,
      "FUEL QTY %",
      (i) => (100 * X.apus[i]!.fuel) / APU.fuel,
      0,
      (x) => (x < 20 ? "↓" : ""),
    );
    r3(
      5,
      "FUEL TK T",
      (i) => X.warm.apuTank[i]!,
      0,
      (x) => (x < 35 ? "↓" : ""),
    );
    r3(6, "GG BED T", (i) => (X.apus[i]!.speed > 50 ? 500 : X.warm.apuBed[i]! + 200));
    r3(7, "EGT", (i) => (X.apus[i]!.speed > 50 ? 960 : X.apus[i]!.oil + 12));
    r3(
      8,
      "OIL IN T",
      (i) => X.apus[i]!.oil,
      0,
      (x) => (x > 290 ? "↑" : ""),
    );
    r3(9, "OIL OUT P", (i) => (X.apus[i]!.speed > 50 ? 58 : 16));
    put(1, 11, "HYD            1     2     3");
    r3(
      12,
      "PRESS",
      (i) => X.hyd[i]!.psi,
      0,
      (x, i) => (X.apus[i]!.speed > APU.low && x < HYD.ok ? "↓" : ""),
    );
    r3(13, "RSVR T", (i) => X.hyd[i]!.oil);
    r3(14, "QTY %", (i) => 68 + 3 * (X.hyd[i]!.psi < 500 ? 1 : 0));
    put(1, 16, "W/B            1     2     3");
    r3(
      17,
      "H2O QTY %",
      (i) => (100 * X.apus[i]!.water) / APU.water,
      0,
      (x) => (x < 20 ? "↓" : ""),
    );
    put(1, 18, `CNTLR PWR   ${U.map((i) => (at(X, nth("apu/apu", i, "boiler-power-status")) ? "   ON " : "  OFF ")).join("")}`);
    return;
  }
  // ---- the thermal control
  put(1, 2, "FREON LOOP     1     2");
  const two = (r: number, name: string, f: (k: number) => number, bad: (x: number) => "" | "↑" | "↓" = ok) =>
    row(1, r, name, [0, 1].map(f), 6, 0, bad, 12);
  two(
    3,
    "FLOW",
    (k) => freonFlow(X, W, k),
    (x) => (x < 1200 ? "↓" : ""),
  );
  two(4, "RAD OUT T", (k) => X.freon[k]!.rad);
  two(5, "EVAP OUT T", (k) => X.freon[k]!.out, range(32, 60));
  two(6, "RAD BYPASS", (k) => (at(X, `atcs/flow-bypass-${k + 1}-status`) ? 100 : 0));
  put(1, 8, "H2O LOOP       1     2");
  two(9, "FLOW", (k) => waterFlow(X, W, k));
  two(10, "PUMP OUT P", (k) => (waterFlow(X, W, k) ? 62 : 22));
  put(1, 12, `SUPPLY H2O ${pad((100 * X.supply) / COOL.supply, 5)} %`);
  put(1, 13, `NH3 TK A ${pad((200 * X.nh3[0]) / COOL.nh3Kg, 4)} %  B ${pad((200 * X.nh3[1]) / COOL.nh3Kg, 4)} %`);
  put(1, 15, "HEATED AT °F");
  (
    [
      ["OMS POD L", X.warm.omsLeft],
      ["OMS POD R", X.warm.omsRight],
      ["OMS XFEED", X.warm.omsCross],
      ["FWD RCS", X.warm.rcsFwd],
      ["ELEVON", X.warm.elevon],
      ["BODY FLAP", X.warm.flap],
      ["RUDDER SB", X.warm.rudder],
      ["AFT FUS", X.warm.aft],
    ] as const
  ).forEach(([name, v], i) => {
    const x = Math.min(...v);
    put(1 + (i % 2) * 24, 16 + Math.floor(i / 2), `${name.padEnd(10)}${pad(x, 5)}`, x < 35);
  });
}
const U5 = (f: (k: number) => number) => [0, 1, 2, 3, 4].map(f);
