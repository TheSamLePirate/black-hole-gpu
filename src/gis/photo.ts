// A drone's photo in the GIS (docs/PLAN-DRONE-AAA.md D3): where it was taken from and how — its pose —, and its frame: the picture
// standing ahead of the camera at a distance, its corners where its field's edges meet that plane. Pure.
//
// The pose comes from the drone package's manifest when the photo is one of its (exact heights over the ellipsoid, the gimbal's
// attitude), else from the KML PhotoOverlay: its Camera's height as its altitude mode says (absolute: over the sea, + N EGM2008;
// relative: over the ground), heading, tilt − 90 as the pitch, roll; its field from the ViewVolume (made symmetric: an off-centre
// field drawn centred, said).

import { geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import type { DronePhoto } from "./drone-package";
import type { GisPhoto } from "./model";
import { attitudeAxes, enuAxes } from "./track";

type V3 = [number, number, number];
const D = Math.PI / 180;

export interface PhotoPose {
  name: string;
  href: string;
  /** where from [°, m over the ellipsoid] and its place (ECEF [m]) */
  lat: number;
  lon: number;
  h: number;
  p: V3;
  /** its attitude [°]: heading clockwise from north, pitch up positive, roll right positive; its axes (left, up, nose, ECEF) */
  yaw: number;
  pitch: number;
  roll: number;
  ax: [V3, V3, V3];
  /** its vertical field [°], its picture's width / height */
  vfov: number;
  aspect: number;
  /** where its frame stands ahead by default [m] */
  near: number;
  time?: string;
  source: "package" | "kml";
  /** what was made of it (an off-centre field drawn centred) */
  notes: string[];
}

/** An attitude on the local level at a place → its axes (left, up, nose) body-fixed. */
export function axesAt(lat: number, lon: number, yaw: number, pitch: number, roll: number): [V3, V3, V3] {
  const [E, N, U] = enuAxes(lat, lon);
  const on = (v: V3): V3 => [0, 1, 2].map((k) => E[k]! * v[0] + N[k]! * v[1] + U[k]! * v[2]) as V3;
  const [l, u, f] = attitudeAxes(yaw, pitch, roll);
  return [on(l), on(u), on(f)];
}

/** A pose from its parts. */
export function makePose(o: Omit<PhotoPose, "p" | "ax">): PhotoPose {
  const p = geodeticToCart(WGS84_A, WGS84_F, o.lat * D, o.lon * D, o.h) as V3;
  return { ...o, p, ax: axesAt(o.lat, o.lon, o.yaw, o.pitch, o.roll) };
}

/** A package's photo's pose (its manifest's: exact). */
export function poseOfDronePhoto(m: DronePhoto, href: string): PhotoPose {
  return makePose({
    name: m.name,
    href,
    lat: m.lat,
    lon: m.lon,
    h: m.h,
    yaw: m.yaw,
    pitch: m.pitch,
    roll: m.roll,
    vfov: m.vfov,
    aspect: m.aspect,
    near: 20,
    time: m.time,
    source: "package",
    notes: [],
  });
}

/** A KML PhotoOverlay's pose, its camera at `h` over the ellipsoid (the caller's: absolute + N, or the ground + its altitude). */
export function poseOfKmlPhoto(ph: GisPhoto, name: string, h: number): PhotoPose {
  const t = (deg: number) => Math.tan(deg * D);
  const vfov = ph.top - ph.bottom;
  const aspect = (t(ph.right) - t(ph.left)) / Math.max(1e-6, t(ph.top) - t(ph.bottom));
  const notes: string[] = [];
  if (Math.abs(ph.left + ph.right) > 0.01 || Math.abs(ph.top + ph.bottom) > 0.01) notes.push("an off-centre field drawn centred");
  return makePose({
    name,
    href: ph.href,
    lat: ph.lat,
    lon: ph.lon,
    h,
    yaw: ph.heading,
    pitch: ph.tilt - 90,
    roll: ph.roll,
    vfov,
    aspect,
    near: ph.near,
    time: ph.when,
    source: "kml",
    notes,
  });
}

/** Its frame `dist` [m] ahead: the corners top-left, top-right, bottom-right, bottom-left (ECEF [m]) — the picture's own corners. */
export function photoFrame(P: PhotoPose, dist = P.near): [V3, V3, V3, V3] {
  const ty = Math.tan((P.vfov * D) / 2) * dist,
    tx = ty * P.aspect;
  const [l, u, f] = P.ax;
  const at = (x: number, y: number): V3 => [0, 1, 2].map((k) => P.p[k]! + f[k]! * dist - l[k]! * x + u[k]! * y) as V3;
  return [at(-tx, ty), at(tx, ty), at(tx, -ty), at(-tx, -ty)];
}
