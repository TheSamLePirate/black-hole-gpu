// The GIS's timed tracks (docs/PLAN-DRONE-AAA.md D0, D2): attitudes and their axes (the gimbal's nadir included), a track's pose
// between its samples against the true path (1 cm, 0.05°), no kink at a sample, a gap held and never bridged, the missing columns
// made, the refusals; the timed GPX and KML tracks of other tools.

import { describe, expect, test } from "bun:test";
import {
  attitudeAxes,
  axesAttitude,
  enuAxes,
  makeTrack,
  trackBounds,
  trackDuration,
  trackGaps,
  trackPose,
  TrackError,
} from "../src/gis/track";
import { tracksFromGpx, tracksFromKml } from "../src/gis/track-read";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";

const D = Math.PI / 180;
const angDiff = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

/** An orbit about a place: radius R [m], height h [m over the ellipsoid], period P [s], sampled at `hz`; the drone facing its way,
 *  banked `bank`°, its camera looking at the centre from `camPitch`°. */
function orbit(o: {
  lat0: number;
  lon0: number;
  R: number;
  h: number;
  P: number;
  hz: number;
  seconds: number;
  bank: number;
  camPitch: number;
}) {
  const n = Math.round(o.seconds * o.hz) + 1;
  const mPerDegLat = 111_132.954 - 559.822 * Math.cos(2 * o.lat0 * D);
  const mPerDegLon = (Math.PI / 180) * 6_378_137 * Math.cos(o.lat0 * D);
  const w = (2 * Math.PI) / o.P;
  const at = (t: number) => {
    const a = w * t;
    const e = o.R * Math.sin(a),
      nn = o.R * Math.cos(a);
    // (going round clockwise seen from above: east of north at a, its way the tangent)
    const ve = o.R * w * Math.cos(a),
      vn = -o.R * w * Math.sin(a);
    const yaw = (((Math.atan2(ve, vn) / D) % 360) + 360) % 360;
    const camYaw = (((Math.atan2(-e, -nn) / D) % 360) + 360) % 360;
    return { lat: o.lat0 + nn / mPerDegLat, lon: o.lon0 + e / mPerDegLon, ve, vn, yaw, camYaw };
  };
  const cols = { t: [] as number[], lat: [] as number[], lon: [] as number[], h: [] as number[], ve: [] as number[], vn: [] as number[] };
  const att = {
    yaw: [] as number[],
    pitch: [] as number[],
    roll: [] as number[],
    camYaw: [] as number[],
    camPitch: [] as number[],
    camRoll: [] as number[],
  };
  for (let i = 0; i < n; i++) {
    const t = i / o.hz;
    const s = at(t);
    cols.t.push(t);
    cols.lat.push(s.lat);
    cols.lon.push(s.lon);
    cols.h.push(o.h);
    cols.ve.push(s.ve);
    cols.vn.push(s.vn);
    att.yaw.push(s.yaw);
    att.pitch.push(0);
    att.roll.push(o.bank);
    att.camYaw.push(s.camYaw);
    att.camPitch.push(o.camPitch);
    att.camRoll.push(0);
  }
  return { at, cols, att, mPerDegLat, mPerDegLon };
}

describe("attitudes", () => {
  test("axes ↔ attitude, round trip, nadir included", () => {
    for (const [y, p, r] of [
      [0, 0, 0],
      [37, 12, -20],
      [271, -45, 30],
      [123, -90, 0],
      [200, 89.9, 0],
      [10, -30, 175],
    ] as const) {
      const ax = attitudeAxes(y, p, r);
      // (orthonormal, right-handed: left × up = nose)
      const [l, u, f] = ax;
      const c = [l[1] * u[2] - l[2] * u[1], l[2] * u[0] - l[0] * u[2], l[0] * u[1] - l[1] * u[0]];
      expect(Math.hypot(c[0]! - f[0], c[1]! - f[1], c[2]! - f[2])).toBeLessThan(1e-12);
      const a = axesAttitude(ax);
      expect(a.pitch).toBeCloseTo(p, 9);
      expect(angDiff(a.yaw, y)).toBeLessThan(1e-7);
      expect(angDiff(a.roll, r)).toBeLessThan(1e-7);
    }
  });
  test("heading 90 looks east, pitch up looks up, roll right drops the right wing", () => {
    const [left, , nose] = attitudeAxes(90, 0, 0);
    expect(nose[0]).toBeCloseTo(1, 12);
    expect(left[1]).toBeCloseTo(1, 12); // facing east, the left is north
    expect(attitudeAxes(0, 30, 0)[2][2]).toBeCloseTo(Math.sin(30 * D), 12);
    expect(attitudeAxes(0, 0, 20)[0][2]).toBeGreaterThan(0); // the left wing up
  });
});

describe("a track's pose", () => {
  const O = { lat0: 45.9, lon0: 6.87, R: 50, h: 1100, P: 60, hz: 10, seconds: 30, bank: 8, camPitch: -35 };
  const { at, cols, att, mPerDegLat, mPerDegLon } = orbit(O);
  const T = makeTrack({
    id: "o",
    name: "orbit",
    start: Date.UTC(2026, 5, 11, 16, 33, 51),
    source: "kerr-drone",
    heights: "exact",
    ...cols,
    vu: cols.t.map(() => 0),
    ...att,
  });

  test("between samples: the place on the circle within 1 cm, the attitudes within 0.05°", () => {
    expect(T.n).toBe(301);
    expect(trackDuration(T)).toBeCloseTo(30, 12);
    let worst = 0,
      worstA = 0;
    for (let t = 0.03; t < 30; t += 0.137) {
      const P = trackPose(T, t);
      const s = at(t);
      const q = geodeticToCart(WGS84_A, WGS84_F, s.lat * D, s.lon * D, O.h);
      worst = Math.max(worst, Math.hypot(P.p[0] - q[0], P.p[1] - q[1], P.p[2] - q[2]));
      worstA = Math.max(
        worstA,
        angDiff(P.yaw, s.yaw),
        angDiff(P.camYaw, s.camYaw),
        Math.abs(P.camPitch - O.camPitch),
        angDiff(P.roll, O.bank),
      );
      expect(P.gap).toBe(false);
    }
    // (the flat orbit's own error: its local metres per degree — not the interpolation — dominate past a few mm)
    expect(worst).toBeLessThan(0.01);
    expect(worstA).toBeLessThan(0.05);
    void mPerDegLat;
    void mPerDegLon;
  });

  test("the axes on the Earth: the camera looks down at its pitch, the drone's nose along its way", () => {
    const P = trackPose(T, 7.25);
    const [E, N, U] = enuAxes(P.lat, P.lon);
    const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    expect(Math.asin(dot(P.cam[2], U)) / D).toBeCloseTo(O.camPitch, 3);
    const v = Math.hypot(...P.v);
    expect(dot(P.ax[2], P.v) / v).toBeGreaterThan(0.999);
    void E;
    void N;
  });

  test("no kink at a sample: the turn rate just before and just after agree", () => {
    for (const ti of [5, 12.3, 20]) {
      const s = Math.round(ti * 10) / 10;
      const e = 1e-3;
      const before = angDiff(trackPose(T, s - e).yaw, trackPose(T, s - 2 * e).yaw) / e;
      const after = angDiff(trackPose(T, s + 2 * e).yaw, trackPose(T, s + e).yaw) / e;
      expect(Math.abs(before - after)).toBeLessThan(0.05 * (360 / O.P) + 1e-6);
    }
  });

  test("sparse samples (1 Hz, a GPX's): the cubic keeps to the circle where a straight chord would cut it by 7 cm", () => {
    const S = orbit({ ...O, hz: 1 });
    const T1 = makeTrack({ id: "s", name: "s", source: "gpx", heights: "sea", ...S.cols, vu: S.cols.t.map(() => 0), ...S.att });
    let worst = 0;
    for (let t = 0.5; t < 30; t += 1) {
      const P = trackPose(T1, t);
      const s = S.at(t);
      const q = geodeticToCart(WGS84_A, WGS84_F, s.lat * D, s.lon * D, O.h);
      worst = Math.max(worst, Math.hypot(P.p[0] - q[0], P.p[1] - q[1], P.p[2] - q[2]));
    }
    expect(worst).toBeLessThan(0.01);
  });

  test("a turn quickening, sampled at 1 Hz: its rate has no step at a sample (squad, where slerp jumps)", () => {
    const t = Array.from({ length: 21 }, (_, i) => i);
    const yaw = t.map((x) => 0.5 * 4 * x * x); // 4°/s² — the rate 4t °/s
    const T2 = makeTrack({
      id: "q",
      name: "q",
      source: "kerr-drone",
      heights: "exact",
      t,
      lat: t.map(() => 45),
      lon: t.map(() => 6),
      h: t.map(() => 100),
      yaw,
      pitch: t.map(() => 0),
      roll: t.map(() => 0),
    });
    for (const s of [5, 10, 15]) {
      const e = 1e-3;
      const before = angDiff(trackPose(T2, s - e).yaw, trackPose(T2, s - 2 * e).yaw) / e;
      const after = angDiff(trackPose(T2, s + 2 * e).yaw, trackPose(T2, s + e).yaw) / e;
      // (slerp: the rate jumps by 4°/s at each sample; squad: within a fraction of it)
      expect(Math.abs(after - before)).toBeLessThan(0.5);
      expect(Math.abs(0.5 * (after + before) - 4 * s)).toBeLessThan(0.5);
    }
  });

  test("clamped to the track; its bounds", () => {
    expect(trackPose(T, -5).t).toBe(0);
    expect(trackPose(T, 99).t).toBeCloseTo(30, 12);
    const b = trackBounds(T);
    expect(b.hMin).toBe(1100);
    expect(b.n - b.s).toBeGreaterThan(0.0008);
  });
});

describe("gaps, missing columns, refusals", () => {
  const base = { id: "g", name: "g", source: "gpx" as const, heights: "sea" as const };
  test("a gap is held at its last sample, never bridged", () => {
    const t = [0, 1, 2, 3, 30, 31, 32];
    const lat = t.map((x) => 45 + x * 1e-5);
    const T = makeTrack({ ...base, t, lat, lon: t.map(() => 6), h: t.map(() => 500) });
    expect(T.gapS).toBe(3);
    expect(trackGaps(T)).toEqual([[3, 30]]);
    const P = trackPose(T, 15);
    expect(P.gap).toBe(true);
    expect(P.lat).toBeCloseTo(lat[3]!, 10);
    expect(Math.hypot(...P.v)).toBe(0);
    expect(trackPose(T, 30).lat).toBeCloseTo(lat[4]!, 10);
  });
  test("velocities by differences, the heading along the way, the camera the nose", () => {
    const t = [0, 1, 2, 3, 4];
    const T = makeTrack({ ...base, t, lat: t.map(() => 45), lon: t.map((x) => 6 + x * 1e-4), h: t.map((x) => 500 + x) });
    expect(T.quality).toEqual({ heights: "sea", attitude: false, camera: false });
    const P = trackPose(T, 2.5);
    expect(angDiff(P.yaw, 90)).toBeLessThan(0.01);
    expect(P.pitch).toBeCloseTo(Math.atan2(1, 1e-4 * 111_319.49 * Math.cos(45 * D)) / D, 1);
    expect(P.camYaw).toBeCloseTo(P.yaw, 9);
  });
  test("a repeated time dropped; refused: time back, one sample, not a number, off the Earth, columns of other lengths", () => {
    const T = makeTrack({ ...base, t: [0, 1, 1, 2], lat: [45, 45.00001, 45.00001, 45.00002], lon: [6, 6, 6, 6], h: [1, 1, 1, 1] });
    expect(T.n).toBe(3);
    const bad: [string, Partial<Parameters<typeof makeTrack>[0]>][] = [
      ["goes back", { t: [0, 2, 1] }],
      ["needs two", { t: [0], lat: [45], lon: [6], h: [1] }],
      ["not a number", { lat: [45, Number.NaN, 45] }],
      ["not on the Earth", { lat: [45, 95, 45] }],
      ["values for", { h: [1, 1] }],
    ];
    for (const [why, o] of bad) {
      const f = () => makeTrack({ ...base, t: [0, 1, 2], lat: [45, 45, 45], lon: [6, 6, 6], h: [1, 1, 1], ...o });
      expect(f).toThrow(TrackError);
      expect(f).toThrow(why);
    }
  });
});

describe("timed tracks of other tools", () => {
  const N = () => 50;
  test("GPX with time and ele: over the sea, the geoid added; untimed: not played", () => {
    const gpx = `<?xml version="1.0"?><gpx version="1.1"><trk><name>walk</name><trkseg>
      <trkpt lat="45.90" lon="6.87"><ele>1000</ele><time>2026-06-11T16:00:00Z</time></trkpt>
      <trkpt lat="45.9001" lon="6.87"><ele>1002</ele><time>2026-06-11T16:00:05Z</time></trkpt>
      <trkpt lat="45.9002" lon="6.87"><ele>1004</ele><time>2026-06-11T16:00:10Z</time></trkpt>
    </trkseg></trk><trk><name>plan</name><trkseg><trkpt lat="45" lon="6"/><trkpt lat="45.1" lon="6"/></trkseg></trk></gpx>`;
    const r = tracksFromGpx(gpx, N);
    expect(r.tracks.length).toBe(1);
    const T = r.tracks[0]!;
    expect(T.name).toBe("walk");
    expect(T.h[1]).toBe(1052);
    expect(T.quality.heights).toBe("sea");
    expect(T.start).toBe(Date.UTC(2026, 5, 11, 16, 0, 0));
    expect(trackDuration(T)).toBe(10);
    expect(r.notes.some((s) => s.startsWith("plan: its points have no time"))).toBe(true);
  });
  test("KML gx:Track: absolute heights, its angles", () => {
    const kml = `<kml xmlns:gx="http://www.google.com/kml/ext/2.2"><Document><Placemark><name>flight</name><gx:Track>
      <altitudeMode>absolute</altitudeMode>
      <when>2026-06-11T16:00:00Z</when><when>2026-06-11T16:00:01Z</when><when>2026-06-11T16:00:02Z</when>
      <gx:coord>6.87 45.9 1100</gx:coord><gx:coord>6.8701 45.9 1101</gx:coord><gx:coord>6.8702 45.9 1102</gx:coord>
      <gx:angles>90 -5 3</gx:angles><gx:angles>91 -5 3</gx:angles><gx:angles>92 -5 3</gx:angles>
    </gx:Track></Placemark></Document></kml>`;
    const r = tracksFromKml(kml, N);
    expect(r.tracks.length).toBe(1);
    const T = r.tracks[0]!;
    expect(T.name).toBe("flight");
    expect(T.h[0]).toBe(1150);
    expect(T.quality).toEqual({ heights: "sea", attitude: true, camera: false });
    const P = trackPose(T, 1);
    expect(angDiff(P.yaw, 91)).toBeLessThan(1e-6);
    expect(P.pitch).toBeCloseTo(-5, 6);
    expect(P.roll).toBeCloseTo(3, 6);
  });
  test("GPX: a new segment breaks the track; a long step inside one (a sparse recording) is no gap", () => {
    const pt = (lat: number, s: number) =>
      `<trkpt lat="${lat}" lon="6.87"><ele>1000</ele><time>2026-06-11T16:00:${String(s).padStart(2, "0")}Z</time></trkpt>`;
    const gpx = `<gpx><trk><name>w</name><trkseg>${pt(45.9, 0)}${pt(45.9001, 1)}${pt(45.9002, 2)}${pt(45.9012, 30)}</trkseg>
      <trkseg>${pt(45.902, 40)}${pt(45.9021, 41)}</trkseg></trk></gpx>`;
    const T = tracksFromGpx(gpx, N).tracks[0]!;
    expect(trackGaps(T)).toEqual([[30, 40]]);
    expect(trackPose(T, 15).gap).toBe(false);
    expect(trackPose(T, 35).gap).toBe(true);
  });
  test("KML gx:Track with times and places of other counts: not read, said", () => {
    const kml = `<kml><Placemark><name>x</name><gx:Track><when>2026-06-11T16:00:00Z</when><gx:coord>6 45 0</gx:coord><gx:coord>6 45 0</gx:coord></gx:Track></Placemark></kml>`;
    const r = tracksFromKml(kml, N);
    expect(r.tracks.length).toBe(0);
    expect(r.notes[0]).toContain("1 times for 2 places");
  });
});
