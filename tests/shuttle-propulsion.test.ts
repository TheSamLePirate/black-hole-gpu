import { describe, expect, test } from "bun:test";
import { SELECT_LOWZ, SELECT_P, SELECT_V } from "../src/shuttle/rcs-data";
import {
  type Body,
  BLOWDOWN,
  bodyToShip,
  burnOf,
  type Cmd,
  CMDS,
  draw,
  dvLeft,
  entryJets,
  feedOf,
  fullTanks,
  jetIndex,
  OMS_ISP,
  RCS,
  responses,
  shipToBody,
  toShip,
  type V3,
  valveOpen,
  VALVES,
} from "../src/shuttle/propulsion";

// The Space Shuttle's propulsion (docs/PLAN-NAVETTE-HELICOPTERES.md, N4), judged by NASA's own figures: the accelerations its program
// gives for a 200 017 lb orbiter (NTRS 19790003966, tables 8 and 11, the mass properties of table 15), the on-orbit handbook's (JSC-10588,
// table 4-II).

const SLUGFT2 = 1.3558179;
const W = 200017;
const kg = W * 0.45359237;
/** table 15, on the ship's axes (x left = −BL, y up = WL, z nose = −STA): Ixx about the nose, Iyy the pitch's, Izz the yaw's (its Iyy half
 *  erased on the scan, 63?6877: the one with which its own table 8 agrees) */
const typical: Body = (() => {
  const [xx, yy, zz, yz, zx, xy] = [887302, 6386877, 6694367, -971, 247376, 5622].map((v) => v * SLUGFT2) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  // (body → ship: x_s = −y_b, y_s = −z_b, z_s = x_b; the tensor's products −I_ab)
  const Ib = [
    [xx, -xy, -zx],
    [-xy, yy, -yz],
    [-zx, -yz, zz],
  ];
  const R = [
    [0, -1, 0],
    [0, 0, -1],
    [1, 0, 0],
  ];
  const I = R.map((r) => R.map((c) => r.reduce((s, a, i) => s + a * c.reduce((q, b, j) => q + Ib[i]![j]! * b, 0), 0))) as [V3, V3, V3];
  return { com: toShip([1095.3, 0.3, 377.4]), I };
})();
/** a response in NASA's units: ft/s² (forward, right, down), rad/s² (roll, pitch, yaw) */
const nasa = (r: { F: V3; alpha: V3 }) => {
  const f = shipToBody(r.F).map((x) => x / kg / 0.3048);
  return [...f, r.alpha[2], r.alpha[0], r.alpha[1]];
};
const all = () => true;

// table 11: the primaries, the turning compensated — ax ay az, roll pitch yaw
const TABLE_11: Record<Cmd, number[]> = {
  "+X": [0.2757, 0.00001, 0.04973, 0, 0, 0],
  "-X": [-0.28274, 0.00003, 0.04572, 0, 0, 0],
  "+Y": [0.02797, 0.25772, 0.02775, 0, 0, 0],
  "-Y": [0.02811, -0.25769, 0.0278, 0, 0, 0],
  "+Z": [0.01172, 0.00021, 0.41798, 0, 0, 0],
  "-Z": [0.19652, -0.00029, -0.55801, 0, 0, 0],
  "+R": [0.06689, 0.04422, 0.04777, 0.01576, 0, 0],
  "-R": [0.0667, -0.04422, 0.04783, -0.01578, 0, 0],
  "+P": [0.00077, -0.00036, 0.07458, 0, 0.02226, 0],
  "-P": [0.09567, 0.00024, -0.03477, 0, -0.01436, 0],
  "+W": [0.00768, 0.01009, 0.01258, 0, 0, 0.01227],
  "-W": [0.00767, -0.01008, 0.01256, 0, 0, -0.01227],
};
// table 8: as selected, nothing compensated (the columns the scan reads surely)
const TABLE_8: Partial<Record<Cmd, (number | null)[]>> = {
  "+X": [0.27564, 0, 0.04861, null, -0.00033, null],
  "+Y": [-0.00423, 0.28055, 0.00158, 0.00707, -0.0003, 0.00365],
  "+Z": [0.0042, 0, 0.4204, -0.00007, 0.00109, null],
  "-Z": [0.192, 0, -0.55685, 0.0001, 0.00061, null],
  "+R": [0.05492, 0.0442, 0.05217, 0.01591, 0.00184, -0.0005],
  "+P": [0.00032, 0, 0.07415, 0.00013, 0.02225, 0],
  "-P": [0.09537, 0, -0.03505, null, -0.01437, 0],
  "+W": [-0.00423, 0.0005, 0.00158, -0.00345, -0.00031, 0.01238],
};

describe("the thrusters against NASA's tables", () => {
  test("44 of them: 38 primaries, 6 verniers, 16 in the nose, 14 in each pod, each its own name", () => {
    expect(RCS.length).toBe(44);
    expect(new Set(RCS.map((j) => j.id)).size).toBe(44);
    expect(RCS.filter((j) => j.vernier).length).toBe(6);
    for (const [m, n] of [
      ["F", 16],
      ["L", 14],
      ["R", 14],
    ] as const)
      expect(RCS.filter((j) => j.module === m).length).toBe(n);
    // (left and right: mirrored, their exhaust away from the hull)
    for (const j of RCS) {
      expect(Math.hypot(...j.F)).toBeWithin(j.vernier ? 100 : 3100, j.vernier ? 112 : 4000);
      expect(Math.hypot(...j.out)).toBeCloseTo(1, 9);
      expect(j.out[0] * j.F[0] + j.out[1] * j.F[1] + j.out[2] * j.F[2]).toBeLessThan(-0.8 * Math.hypot(...j.F));
    }
    expect(bodyToShip(shipToBody([1, 2, 3]))).toEqual([1, 2, 3]);
  });

  test("table 8, as selected; table 11, the turning compensated: within 0.5 % of the command's own", () => {
    for (const [T, comp] of [
      [TABLE_8, false],
      [TABLE_11, true],
    ] as const) {
      const R = responses(SELECT_P, all, typical, comp);
      for (const [c, want] of Object.entries(T) as [Cmd, (number | null)[]][]) {
        const got = nasa(R[c]!);
        want.forEach((w, i) => {
          if (w === null) return;
          // (the pushes of table 11: NASA stops the turning axis by axis, here all three at once)
          const tol = i < 3 ? (comp ? 0.0021 : 0.0009) : 0.00004;
          if (Math.abs(got[i]! - w) > tol) throw new Error(`${comp ? "11" : "8"} ${c}[${i}]: ${got[i]!.toFixed(5)} for ${w}`);
        });
      }
    }
  });
});
test("the verniers turn it and do not push it; « low Z » fires nothing upwards; a failed jet's place taken by the next of its group", () => {
  const V = responses(SELECT_V, all, typical);
  for (const c of CMDS) expect(!!V[c]).toBe(/[RPW]/.test(c));
  // (table 7: 0.00035 rad/s² of pitch up before compensation)
  expect(V["+P"]!.alpha[0]).toBeWithin(0.0003, 0.0004);
  const Z = responses(SELECT_LOWZ, all, typical);
  for (const c of CMDS)
    Z[c]!.duty.forEach((d, i) => {
      if (d > 0) expect(RCS[i]!.out[1]).toBeLessThan(0.2);
    });
  expect(shipToBody(Z["+Z"]!.F)[2]).toBeGreaterThan(0);
  const dead = jetIndex("L4D");
  const R = responses(SELECT_P, (i) => i !== dead, typical);
  expect(R["+R"]!.duty[dead]).toBe(0);
  expect(R["+R"]!.duty[jetIndex("L2D")]).toBeGreaterThan(0.9);
  // (no jet of a command's left: it cannot be done)
  const none = responses(SELECT_P, (i) => RCS[i]!.module !== "F", typical);
  expect(none["-X"]).toBeNull();
  expect(none["+X"]).not.toBeNull();
});

describe("the tanks and the valves", () => {
  const J = (id: string) => RCS[jetIndex(id)]!;
  test("every valve as the flight sets it feeds every jet from its own tank; each shut stops what it feeds, and only that", () => {
    const T = fullTanks();
    const fed = (V: Record<string, number>) => RCS.filter((j) => feedOf(T, V, j)).length;
    for (const j of RCS) expect(feedOf(T, {}, j)).toBe(({ F: "rcsF", L: "rcsL", R: "rcsR" } as const)[j.module]);
    for (const v of VALVES) {
      const n = fed({ [v]: valveOpen({}, v) ? 0 : 1 });
      const m = /mfold-(fwd|left|right)-rcs-valve-(\d)/.exec(v);
      const lost = m
        ? RCS.filter((j) => j.module === { fwd: "F", left: "L", right: "R" }[m[1]!] && j.manifold === Number(m[2])).length
        : /tank-fwd.*-12/.test(v)
          ? 8
          : /tank-fwd.*-345/.test(v)
            ? 8
            : /tank-(left|right)-rcs-valve-12/.test(v)
              ? 6
              : 0;
      if (44 - n !== lost) throw new Error(`${v}: ${44 - n} jets lost, ${lost} expected`);
    }
  });

  test("the interconnect: the pods' thrusters on the orbital engines' tanks; the crossfeed: one pod's on the other's", () => {
    const T = fullTanks();
    const V: Record<string, number> = {
      "rcs/tank-left-rcs-valve-12": 0,
      "rcs/tank-left-rcs-valve-345A": 0,
      "rcs/tank-left-rcs-valve-345B": 0,
      "rcs/crossfeed-left-rcs-valve-12": 1,
      "rcs/crossfeed-left-rcs-valve-345": 1,
    };
    expect(feedOf(T, V, J("L4L"))).toBeNull();
    expect(feedOf(T, { ...V, "rcs/crossfeed-right-rcs-valve-345": 1 }, J("L4L"))).toBe("rcsR");
    expect(feedOf(T, { ...V, "rcs/crossfeed-right-rcs-valve-345": 1 }, J("L1L"))).toBeNull();
    expect(feedOf(T, { ...V, "oms/crossfeed-right-oms-valve-A": 1 }, J("L4L"))).toBe("omsR");
  });

  test("a tank dry: its jets out; its helium shut: what its own gas pushes, then nothing", () => {
    const T = fullTanks();
    T.kg.rcsF = 0;
    expect(feedOf(T, {}, J("F1L"))).toBeNull();
    const V = { "rcs/helium-left-rcs-valve-A": 0 };
    const full = T.kg.rcsL;
    draw(T, V, "rcsL", 0.2 * full);
    expect(feedOf(T, V, J("L1L"))).toBe("rcsL");
    draw(T, V, "rcsL", 0.03 * full);
    expect(T.kg.rcsL / full).toBeCloseTo(1 - 0.23, 6);
    expect(BLOWDOWN).toBeLessThan(0.23);
    expect(feedOf(T, V, J("L1L"))).toBeNull();
    // (opened again: pushed again)
    expect(feedOf(T, {}, J("L1L"))).toBe("rcsL");
  });
});

describe("the burns", () => {
  const com: V3 = [0, 2.6, -2.7];
  const armed = { left: true, right: true };
  test("both engines, one, none armed, the four aft jets: their thrust, their way, their flows", () => {
    const T = fullTanks();
    const b = burnOf(T, {}, "both", armed, com);
    expect(b.thrust).toBeCloseTo(53379, -1);
    expect(b.flow.omsL).toBeCloseTo(8.691, 3);
    // (through the centre of mass: 15° under the nose, from the pods over the tail)
    expect((Math.atan2(-b.dir[1], b.dir[2]) * 180) / Math.PI).toBeWithin(13, 17);
    expect(b.dir[0]).toBeCloseTo(0, 9);
    expect(OMS_ISP).toBeWithin(313, 313.3);
    const l = burnOf(T, {}, "left", armed, com);
    expect(l.thrust).toBeCloseTo(b.thrust / 2, 6);
    // (the left engine, to the left of the centre of mass, pushes to the right)
    expect(l.dir[0]).toBeWithin(-0.22, -0.15);
    expect(burnOf(T, {}, "both", { left: true, right: false }, com).lit).toEqual({ left: true, right: false, jets: [] });
    expect(burnOf(T, {}, "both", { left: false, right: false }, com).thrust).toBe(0);
    const r = burnOf(T, {}, "rcs", armed, com);
    expect(r.lit.jets.map((i) => RCS[i]!.id).sort()).toEqual(["L1A", "L3A", "R1A", "R3A"]);
    expect(r.thrust).toBeWithin(15_000, 15_800);
    // (a pod dry: the other's engine alone; its crossfeeds open: both on it)
    T.kg.omsL = 0;
    expect(burnOf(T, {}, "both", armed, com).lit.left).toBe(false);
    const X = { "oms/crossfeed-left-oms-valve-A": 1, "oms/crossfeed-right-oms-valve-B": 1 };
    expect(burnOf(T, X, "both", armed, com).flow.omsR).toBeCloseTo(2 * 8.691, 2);
  });

  test("the Δv aboard: about 370 m/s in the pods; burnt to the end, the rocket equation's", () => {
    const T = fullTanks();
    let m = 98.5e3,
      dv = 0;
    const want = dvLeft(T, "both", m);
    expect(want.dv).toBeWithin(355, 385);
    expect(want.share).toBe(1);
    for (let i = 0; i < 1e5; i++) {
      const b = burnOf(T, {}, "both", armed, com);
      if (!b.thrust) break;
      dv += (b.thrust / m) * 0.1;
      for (const [k, f] of Object.entries(b.flow)) {
        draw(T, {}, k as "omsL", f * 0.1);
        m -= f * 0.1;
      }
    }
    expect(dv).toBeWithin(want.dv - 1, want.dv + 1);
    expect(dvLeft(T, "both", m).dv).toBeCloseTo(0, 6);
  });
});

test("in the air: the roll's jets until 10 lb/ft², the pitch's until 40, the yaw's until Mach 1", () => {
  const q = (psf: number) => psf * 47.88;
  expect(entryJets(q(1), 24)).toEqual([true, true, true]);
  expect(entryJets(q(12), 20)).toEqual([true, true, false]);
  expect(entryJets(q(60), 8)).toEqual([false, true, false]);
  expect(entryJets(q(200), 0.9)).toEqual([false, false, false]);
});
