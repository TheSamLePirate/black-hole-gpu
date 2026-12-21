import { describe, expect, test } from "bun:test";
import { cameraFrame, setHolePose } from "../src/camera";
import { BRANDS_CAMP_H, BRANDS_CAMP_Q } from "../src/camp";
import { GEAR, groundR, type LocalState, localToZamo, planetFrame, stepLocal, toGlobal, weightUp, zamoToLocal } from "../src/landing";
import type { Vec3 } from "../src/physics";
import { TUNING } from "../src/game/tuning";
import { defaultSettings } from "../src/settings";
import { localPatch } from "../src/system/local-patch";
import { edmundsSample } from "../src/terrain";

const C_MPS = 299_792_458;
const DTAU_60 = 1 / 60 / (4.925490947e-6 * 1e8);

describe("Ranger flight, terrain collision & landing stability on Edmunds", () => {
  test("groundR matches edmundsSample across Brand's Camp, canyon, coast & alpine slopes", () => {
    const F = planetFrame("edmunds", 0, 0.999, 1e8);
    const mR = F.R * F.mPerM;
    const spots: [string, Vec3][] = [
      ["Brand's Camp", BRANDS_CAMP_Q],
      [
        "Canyon Oasis",
        [
          Math.cos((-54 * Math.PI) / 180) * Math.cos((174 * Math.PI) / 180),
          Math.cos((-54 * Math.PI) / 180) * Math.sin((174 * Math.PI) / 180),
          Math.sin((-54 * Math.PI) / 180),
        ],
      ],
      ["Turquoise Coast", [Math.cos((195.7 * Math.PI) / 180), Math.sin((195.7 * Math.PI) / 180), 0]],
      ["Alpine Ridge", [0.4, 0.5, Math.sqrt(1 - 0.16 - 0.25)]],
    ];
    for (const [name, q] of spots) {
      const gr = groundR(F, [q[0] * F.R, q[1] * F.R, q[2] * F.R]);
      const hPhys = (gr - F.R) * F.mPerM;
      const s = edmundsSample(q, mR, 0.05);
      expect(Math.abs(hPhys - s.h), `${name} groundR vs edmundsSample`).toBeLessThan(0.01);
    }
    expect((groundR(F, BRANDS_CAMP_Q) - F.R) * F.mPerM).toBeCloseTo(BRANDS_CAMP_H, 2);
  });

  test("landed Ranger stays 0.000 m rock-steady, lifts off cleanly, flies and lands gently without clipping", () => {
    const F = planetFrame("edmunds", 0, 0.999, 1e8);
    const q = BRANDS_CAMP_Q;
    const r0 = groundR(F, q);
    const gear = GEAR / F.mPerM;
    const L: LocalState = {
      xi: [q[0] * (r0 + gear), q[1] * (r0 + gear), q[2] * (r0 + gear)],
      w: [0, 0, 0],
      landed: true,
    };
    const xiStart: Vec3 = [...L.xi];

    // 1. Landed at rest for 3 seconds: zero drift, stays landed
    for (let i = 0; i < 180; i++) {
      const res = stepLocal(F, L, DTAU_60, [0, 0, 0]);
      expect(res.impact).toBeNull();
    }
    expect(L.landed).toBe(true);
    expect(Math.hypot(L.xi[0] - xiStart[0], L.xi[1] - xiStart[1], L.xi[2] - xiStart[2]) * F.mPerM).toBe(0);

    // 2. Takeoff & forward cruise over Edmunds terrain
    const wUp = weightUp(F, L.xi);
    const east: Vec3 = [-q[1], q[0], 0];
    const el = Math.hypot(...east) || 1;
    const eUnit: Vec3 = [east[0] / el, east[1] / el, 0];
    let maxAlt = 0;
    for (let i = 0; i < 240; i++) {
      const d = Math.hypot(...L.xi);
      const up: Vec3 = [L.xi[0] / d, L.xi[1] / d, L.xi[2] / d];
      const thr: Vec3 = [
        up[0] * wUp * 1.9 + eUnit[0] * wUp * 0.6,
        up[1] * wUp * 1.9 + eUnit[1] * wUp * 0.6,
        up[2] * wUp * 1.9 + eUnit[2] * wUp * 0.6,
      ];
      const res = stepLocal(F, L, DTAU_60, thr);
      expect(res.impact).toBeNull();
      const alt = (Math.hypot(...L.xi) - groundR(F, L.xi)) * F.mPerM - GEAR;
      expect(alt).toBeGreaterThanOrEqual(-0.01);
      if (alt > maxAlt) maxAlt = alt;
    }
    expect(L.landed).toBe(false);
    expect(maxAlt).toBeGreaterThan(60);
    // Moved > 75 m over Edmunds
    expect(Math.hypot(L.xi[0] - xiStart[0], L.xi[1] - xiStart[1], L.xi[2] - xiStart[2]) * F.mPerM).toBeGreaterThan(75);

    // 3. Controlled descent & gentle touchdown on Edmunds terrain
    let impactSpeed: number | null = null;
    for (let i = 0; i < 2400 && !L.landed; i++) {
      const d = Math.hypot(...L.xi);
      const up: Vec3 = [L.xi[0] / d, L.xi[1] / d, L.xi[2] / d];
      const vv = (L.w[0] * up[0] + L.w[1] * up[1] + L.w[2] * up[2]) * C_MPS;
      const vh: Vec3 = [
        (L.w[0] - (vv / C_MPS) * up[0]) * C_MPS,
        (L.w[1] - (vv / C_MPS) * up[1]) * C_MPS,
        (L.w[2] - (vv / C_MPS) * up[2]) * C_MPS,
      ];
      // Brake horizontal speed + descend smoothly at -4 m/s
      const kUp = Math.max(0, Math.min(2.2, 1.0 + (-4.0 - vv) * 0.25));
      const thr: Vec3 = [
        up[0] * wUp * kUp - vh[0] * 0.08 * wUp,
        up[1] * wUp * kUp - vh[1] * 0.08 * wUp,
        up[2] * wUp * kUp - vh[2] * 0.08 * wUp,
      ];
      const res = stepLocal(F, L, DTAU_60, thr);
      if (res.impact !== null) impactSpeed = res.impact;
      const alt = (Math.hypot(...L.xi) - groundR(F, L.xi)) * F.mPerM - GEAR;
      expect(alt).toBeGreaterThanOrEqual(-0.01);
    }
    expect(L.landed).toBe(true);
    expect(impactSpeed).not.toBeNull();
    expect(impactSpeed!).toBeLessThan(TUNING.crashSpeed);
    const finalAlt = (Math.hypot(...L.xi) - groundR(F, L.xi)) * F.mPerM - GEAR;
    expect(Math.abs(finalAlt)).toBeLessThan(0.01);
  });

  test("high-speed terrain collision on Edmunds reports accurate impact > crashSpeed and stops at surface", () => {
    const F = planetFrame("edmunds", 0, 0.999, 1e8);
    const q = BRANDS_CAMP_Q;
    const r0 = groundR(F, q);
    const gear = GEAR / F.mPerM;
    const L: LocalState = {
      xi: [q[0] * (r0 + gear + 40 / F.mPerM), q[1] * (r0 + gear + 40 / F.mPerM), q[2] * (r0 + gear + 40 / F.mPerM)],
      w: [(-q[0] * 120) / C_MPS, (-q[1] * 120) / C_MPS, (-q[2] * 120) / C_MPS],
      landed: false,
    };
    let impact: number | null = null;
    for (let i = 0; i < 60 && !L.landed; i++) {
      const res = stepLocal(F, L, DTAU_60, [0, 0, 0]);
      if (res.impact !== null) impact = res.impact;
    }
    expect(L.landed).toBe(true);
    expect(impact!).toBeGreaterThan(TUNING.crashSpeed);
    const alt = (Math.hypot(...L.xi) - groundR(F, L.xi)) * F.mPerM - GEAR;
    expect(Math.abs(alt)).toBeLessThan(0.01);
  });

  test("camBody bypass eliminates 2026 M float64 jitter across orbiting frames for landed ship & free camera", () => {
    const s = defaultSettings();
    s.system = "gargantua";
    const q = BRANDS_CAMP_Q;
    const heights: number[] = [];
    for (let frame = 0; frame < 10; frame++) {
      const time = frame * 0.25;
      const F = planetFrame("edmunds", time, s.spin, s.massSolar);
      const r0 = groundR(F, q) + GEAR / F.mPerM;
      const xi: Vec3 = [q[0] * r0, q[1] * r0, q[2] * r0];
      const qM: Vec3 = [xi[0] * F.mPerM, xi[1] * F.mPerM, xi[2] * F.mPerM];
      const g = toGlobal(F, { xi, w: [0, 0, 0], landed: true });
      const east: Vec3 = [-q[1], q[0], 0];
      setHolePose(s, g.X, east, q, g.V);
      const cam = cameraFrame(s);
      const bodies = [{ id: "edmunds", pos: F.C, radius: F.R, parent: -1, kind: 1, where: 0, light: -1 }] as Parameters<
        typeof localPatch
      >[1];
      const patch = localPatch(cam, bodies, () => [0, 0, 0], 1, {
        time,
        spin: s.spin,
        massSolar: s.massSolar,
        camBody: { body: "edmunds", qM },
      });
      expect(patch).not.toBeNull();
      const dM = Math.hypot(...patch!.centre) * patch!.radius * F.mPerM;
      heights.push(dM - F.R * F.mPerM);
    }
    const spread = Math.max(...heights) - Math.min(...heights);
    expect(spread).toBeLessThan(1e-6); // 0.000001 m spread across 2.5 s of 2026 M orbit!
  });

  test("localToZamo & zamoToLocal align Edmunds local axes with true ZAMO (fixes sideways flight)", () => {
    const F = planetFrame("edmunds", 0, 0.999, 1e8);
    // Positive witness: roundtrip zamoToLocal(localToZamo(v, F), F) === v to machine precision
    const v: Vec3 = [0.6, -0.5, 0.6244998];
    const z = localToZamo(v, F);
    const back = zamoToLocal(z, F);
    expect(Math.hypot(back[0] - v[0], back[1] - v[1], back[2] - v[2])).toBeLessThan(1e-12);
    // Negative witness: Edmunds orbits K2 (not Gargantua directly), so naive localToZamo(v) without F is rotated away!
    const naive = localToZamo(v);
    const errDeg = (Math.acos(Math.min(1, Math.max(-1, z[0] * naive[0] + z[1] * naive[1] + z[2] * naive[2]))) * 180) / Math.PI;
    expect(errDeg).toBeGreaterThan(20);
  });
});
