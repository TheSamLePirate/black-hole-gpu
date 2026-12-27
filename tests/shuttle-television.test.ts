import { describe, expect, test } from "bun:test";
import { newArm, readyArm } from "../src/shuttle/armdrive";
import { PLACES } from "../src/shuttle/arm";
import { tvUniform } from "../src/shuttle/cctv-view";
import { CCTV, type CctvCam, cctvCam, cctvLine, cctvPose, type CctvScene, SLEW, slew, ZOOM } from "../src/shuttle/cctv";
import { armTexts, quantityTexts, radarTexts, sevenSegments, textWidth } from "../src/shuttle/du/counters";
import { fullTanks, gaugeOf, TANKS } from "../src/shuttle/propulsion";
import { EventTimer, eventText, missionText } from "../src/shuttle/timers";
import { shipToCamera } from "../src/mounts";
import { parseA320 } from "../src/a320/rig";
import { TriBVH } from "../src/system/collide";

type V3 = [number, number, number];

// The Space Shuttle's clocks, counters and television (docs/PLAN-NAVETTE-HELICOPTERES.md, N21).

describe("the event timer", () => {
  test("the launch runs it, down to lift-off then up; the crew's hand on it, no longer", () => {
    const T = new EventTimer();
    T.follow(-65, 1000);
    expect(eventText(T, 1000)).toBe("01:05");
    expect(eventText(T, 1064.5)).toBe("00:01");
    T.follow(12.2, 1077.2);
    expect(eventText(T, 1080)).toBe("00:15");
    T.turn("control", 0, 1080);
    T.follow(40, 1105);
    expect(eventText(T, 1200)).toBe("00:15");
  });
  test("from its thumbwheels down to nothing, held there; its test; up past 99:59 from nothing again", () => {
    const T = new EventTimer();
    for (let i = 0; i < 2; i++) T.wheel(1, true);
    T.wheel(2, false);
    expect([...T.wheels]).toEqual([0, 2, 5, 0]);
    T.turn("mode", 1, 0);
    T.turn("timer", 2, 0);
    expect(eventText(T, 9)).toBe("02:50");
    T.turn("control", 2, 10);
    expect(eventText(T, 40)).toBe("02:20");
    expect(eventText(T, 500)).toBe("00:00");
    T.turn("mode", 0, 500);
    expect(eventText(T, 500)).toBe("88:88");
    T.turn("mode", 2, 500);
    T.turn("timer", 0, 500);
    expect(eventText(T, 500 + 5999)).toBe("99:59");
    expect(eventText(T, 500 + 6001)).toBe("00:01");
  });
});

test("the mission's clock: since lift-off, else Greenwich's day of the year", () => {
  expect(missionText(new Date("2026-12-26T09:08:07Z"), null)).toBe("360:09:08:07");
  expect(missionText(new Date("2028-12-31T23:59:59Z"), null)).toBe("366:23:59:59");
  expect(missionText(new Date(0), 2 * 86400 + 3 * 3600 + 4 * 60 + 5.9)).toBe("002:03:04:05");
});

describe("the counters", () => {
  test("the radar: thousands of feet, feet a second; dark with nothing to follow", () => {
    expect(radarTexts(600.3, -0.42)).toEqual(["0.600", "-0.4"]);
    expect(radarTexts(45_678, -123.4)).toEqual(["45.68", "-123"]);
    expect(radarTexts(null, 0)).toEqual(["", ""]);
  });
  test("the arm: its hand's place as the crew's checklists have it over its cradles, its joints, dark without power", () => {
    const A = { ...readyArm("none"), q: [...PLACES.cradle] as typeof PLACES.cradle };
    const [x, y, z] = armTexts(A, 1, 0).map(Number);
    // (STS-125's « PRE-CRADLE »: −1 278, −108, −445 or so, the arm straight aft along its sill)
    expect(x).toBeWithin(-1290, -1265);
    expect(y).toBeWithin(-110, -105);
    expect(z).toBeWithin(-450, -440);
    A.q[2] = -37.42;
    expect(armTexts(A, 3, 2)).toEqual(["", "-37.4", ""]);
    expect(armTexts(newArm(), 1, 0)).toEqual(["", "", ""]);
    for (let p = 0; p < 8; p++) for (const s of armTexts(A, p, 7)) expect(s).toMatch(/^[-\d. ]*$/);
    // (pointing aft: no pitch, no yaw, no roll)
    expect(
      armTexts({ ...A, q: [0, 0, 0, 0, 0, 0] }, 2, 0)
        .map(Number)
        .map(Math.abs),
    ).toEqual([0, 0, 0]);
  });
  test("the quantities, by the selector", () => {
    const T = Object.fromEntries(TANKS.map((k) => [k, gaugeOf(fullTanks(), {}, k)])) as Parameters<typeof quantityTexts>[0];
    expect(quantityTexts(T, 0)).toEqual(["100", "100", "100"]);
    expect(quantityTexts(T, 3)).toEqual(["100", "", "100"]);
    // (« LOWEST »: the lower of a side's two)
    const low = { ...T, omsL: { ...T.omsL, share: 0.3 }, rcsR: { ...T.rcsR, share: 0.7 } };
    expect(quantityTexts(low, 2)).toEqual(["30", "100", "70"]);
  });
  test("seven segments: within their window, right-hand; the lit ones a figure's own", () => {
    let xs: number[] = [];
    let ys: number[] = [];
    let lit = 0;
    const pen = {
      globalAlpha: 1,
      fillStyle: "",
      beginPath() {},
      closePath() {},
      moveTo: (x: number, y: number) => void (xs.push(x), ys.push(y)),
      lineTo: (x: number, y: number) => void (xs.push(x), ys.push(y)),
      fill: () => void (pen.globalAlpha === 1 && lit++),
      fillRect: (x: number, y: number, w: number, h: number) => void (xs.push(x, x + w), ys.push(y, y + h)),
    };
    const count: Record<string, number> = { "0": 6, "1": 2, "2": 5, "3": 5, "4": 4, "5": 5, "6": 6, "7": 3, "8": 7, "9": 6, "-": 1 };
    for (const [c, n] of Object.entries(count)) {
      lit = 0;
      sevenSegments(pen as never, c, 10, 20, 200, 60, 4);
      expect([c, lit]).toEqual([c, n]);
    }
    for (const s of ["88:88", "360:09:08:07", "-1278", "0.600"]) {
      xs = [];
      ys = [];
      sevenSegments(pen as never, s, 10, 20, 200, 60, textWidth(s));
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(10);
      expect(Math.max(...xs)).toBeLessThanOrEqual(210);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(20);
      expect(Math.max(...ys)).toBeLessThanOrEqual(80);
    }
  });
});

describe("the television", () => {
  const own = { eye: [2.7, 5, 0] as [number, number, number], aim: [2, 4, -8] as [number, number, number], fov: 50 };
  const S: CctvScene = { port: null, docked: false, load: null, hand: null, elbow: own, wrist: { ...own, up: [0, 1, 0] } };
  test("« AUTO »: the arm's two while it works, the hatch and the bay before the station, else the bay's front corners", () => {
    const pair = (s: CctvScene) => [cctvCam("auto", 0, s), cctvCam("auto", 1, s)];
    expect(pair(S)).toEqual(["A", "D"]);
    expect(pair({ ...S, port: [0, 60, 9] })).toEqual(["centre", "B"]);
    expect(pair({ ...S, port: [0, 4.7, 8.9], docked: true })).toEqual(["A", "D"]);
    expect(pair({ ...S, port: [0, 60, 9], hand: [2, 7, 0] })).toEqual(["wrist", "elbow"]);
    for (const c of CCTV.slice(1)) expect(cctvCam(c, 0, S)).toBe(c as never);
  });
  test("what they follow is in the middle of their picture, whole; every camera's axes a frame", () => {
    for (const cam of ["A", "B", "C", "D"] as const)
      for (const p of [
        [0, 12, 2],
        [2, 6, -4],
        [0, 90, 9],
      ] as [number, number, number][]) {
        const P = cctvPose(cam, { ...S, load: p });
        const { S: A, t } = shipToCamera(P);
        const v = A.map((r, k) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + t[k]!);
        expect(Math.hypot(v[0]!, v[1]!)).toBeLessThan(1e-6);
        expect(v[2]).toBeGreaterThan(0);
        expect(P.fov).toBeWithin(ZOOM.long, ZOOM.wide + 1);
      }
    // (the hatch's: up, the nose at the top of the picture)
    const { S: C } = shipToCamera(cctvPose("centre", S));
    expect(C[2].map((x) => Math.round(x))).toEqual([0, 1, 0]);
    expect(C[1].map((x) => Math.round(x))).toEqual([0, 0, 1]);
  });
  test("nothing before the bay's cameras: three metres clear ahead of each, the bay under it — the wall it was put in, seen", async () => {
    const b = Bun.gunzipSync(new Uint8Array(await Bun.file(`${import.meta.dir}/../assets/shuttle/orbiter.bin`).arrayBuffer()));
    const m = parseA320(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, "SHTL");
    const n = m.verts.length / 10;
    const P = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) P.set(m.verts.subarray(10 * i, 10 * i + 3), 3 * i);
    const hull = new TriBVH(P, new Uint32Array(m.idx));
    const clear = (p: { eye: V3; aim: V3 }, far = 3) => {
      const d = p.aim.map((x, k) => x - p.eye[k]!);
      const l = Math.hypot(...d);
      return !hull.segment(p.eye, p.eye.map((x, k) => x + (d[k]! / l) * far) as V3);
    };
    for (const cam of ["A", "B", "C", "D"] as const) expect([cam, clear(cctvPose(cam, S))]).toEqual([cam, true]);
    const B = cctvPose("B", S);
    expect(clear({ eye: [B.eye[0], B.eye[1], -7.7], aim: B.aim })).toBe(false);
  });
  test("a head turns at its own pace, by the shortest way, and stops on what it is asked", () => {
    const from = cctvPose("A", S);
    const to = cctvPose("A", { ...S, load: [0, 60, 9] });
    let P = from;
    let n = 0;
    const way = (a: typeof P) => {
      const d = a.aim.map((x, k) => x - a.eye[k]!);
      const l = Math.hypot(...d);
      return d.map((x) => x / l);
    };
    const off = (a: number[], b: number[]) => (Math.acos(Math.min(1, a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!)) * 180) / Math.PI;
    const all = off(way(from), way(to));
    while (off(way(P), way(to)) > 0.01 && n < 1000) {
      const Q = slew(P, to, 0.1);
      expect(off(way(P), way(Q))).toBeLessThan(SLEW * 0.1 + 0.01);
      P = Q;
      n++;
    }
    expect(n * 0.1).toBeWithin(all / SLEW - 0.2, all / SLEW + 0.3);
    for (let i = 0; i < 200; i++) P = slew(P, to, 0.1);
    expect(P.fov).toBeCloseTo(to.fov, 3);
  });
  test("its uniform: a point of the ship, brought through the main camera, where the television's own pose puts it", () => {
    // (the main camera anywhere, looking anywhere)
    const main = shipToCamera({ eye: [0.32, 5.2, 11.35], aim: [2, 8, 3] }, 23, -11);
    const eye = [0, 1, 2].map((k) => -main.S.reduce((a, r, i) => a + r[k]! * main.t[i]!, 0)) as V3;
    for (const cam of CCTV.slice(1) as CctvCam[]) {
      const pose = cctvPose(cam, { ...S, load: [0, 12, 2] });
      const u = tvUniform(pose, main.S, eye);
      const own = shipToCamera(pose);
      for (const p of [[0, 12, 2], [1, 3, -2], pose.eye] as V3[]) {
        const c = main.S.map((r, i) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + main.t[i]!);
        for (let r = 0; r < 3; r++) {
          const seen = u[4 * r]! * c[0]! + u[4 * r + 1]! * c[1]! + u[4 * r + 2]! * c[2]! + u[4 * r + 3]!;
          expect(seen).toBeCloseTo(own.S[r]![0] * p[0] + own.S[r]![1] * p[1] + own.S[r]![2] * p[2] + own.t[r]!, 4);
        }
      }
      const e = main.S.map((r, i) => r[0] * pose.eye[0] + r[1] * pose.eye[1] + r[2] * pose.eye[2] + main.t[i]!);
      for (let r = 0; r < 3; r++) expect(u[12 + r]).toBeCloseTo(e[r]!, 4);
      expect(u[17]).toBeCloseTo(Math.tan((pose.fov * Math.PI) / 360), 5);
    }
  });
  test("its line: the camera, its pan and its tilt from the bay's axis", () => {
    expect(cctvLine("wrist", S.wrist)).toBe("RMS WRIST");
    expect(cctvLine("A", { eye: [2, 4, 10], aim: [2, 4, 0], fov: 50 })).toBe("A   P +000  T +000");
    // (from the front bulkhead looking aft, starboard — x < 0 — is to its left)
    expect(cctvLine("A", { eye: [2, 4, 10], aim: [-8, 4, 0], fov: 50 })).toBe("A   P -045  T +000");
    expect(cctvLine("B", { eye: [2, 4, -8], aim: [-8, 4, 2], fov: 50 })).toBe("B   P +045  T +000");
  });
});
