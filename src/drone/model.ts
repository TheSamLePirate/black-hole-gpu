// The flown drone's 3D model, one per family (PLAN-DRONE-SIM-AAA DS2c), made from its airframe — no file, no brand —: the same
// numbers the flight reads place its parts, so what is seen is what flies.
//
//  - FPV (5″, 7″ long range, whoop): an X frame. Its four motors at the airframe's rotors, its props of the airframe's diameter
//    (three blades, seen, and the dithered blur of their turning), its bottom plate at the contact depth (`frameBelow`), its arms,
//    its two plates on standoffs, the stack between them, the pack strapped on top (its size from its mass), the camera between
//    the plates at the front, tilted up by the airframe's camera angle, the video antenna out of the back. A whoop's ducts around
//    its props.
//  - Photo: the replayed drone's quad (gis/drone-model.ts), scaled to the airframe's motor diagonal and set on its contact depth.
//
// Axes: the craft's (x its left, y its up, z its nose) [m], origin the centre of mass — the body frame FLU's (x fwd, y left, z up)
// read as (y, z, x). The layout gives the FPV camera's eye and look for the views (vessels.ts mounts). Pure.

import { droneModel } from "../gis/drone-model";
import type { Airframe } from "./airframe";
import { add, type Colour, col, cross, MeshKit, type MeshOut, scale, unit, type V3 } from "./mesh-kit";

/** where the model puts what the views need, on the craft's axes [m] */
export interface DroneLayout {
  /** the FPV camera's lens, its front's centre */
  eye: V3;
  /** the FPV camera's look (unit), tilted up by the airframe's camera angle */
  look: V3;
  /** the lowest point (−frameBelow, the contact depth) and the highest [m] */
  bottom: number;
  top: number;
  /** the rotors' hubs (the prop discs' centres) */
  hubs: V3[];
}

export interface DroneModel extends MeshOut {
  layout: DroneLayout;
}

const CARBON = col(30, 31, 34);
const PLATE_EDGE = col(52, 54, 58);
const MOTOR = col(26, 26, 29);
const MOTOR_TOP = col(170, 172, 178);
const STANDOFF = col(150, 40, 36);
const STACK = col(40, 44, 42);
const PACK = col(34, 52, 104);
const STRAP = col(150, 28, 30);
const TPU = col(222, 96, 28);
const CAMERA = col(20, 20, 23);
const LENS = col(6, 7, 12);
const PROP = col(60, 140, 210);
const DUCT: Colour = col(36, 38, 42);
/** the rotors' blur over their blades: 25 % of their pixels kept by the dither (ship.wgsl gisKeep: word 4 + coverage) */
const ROTOR_WORD = 4.25;

/** a LiPo pack's density [kg/m³] — a 6S 1300 (B1: 209 g in 75 × 35 × 40 mm) — and its proportions (length, width, height) */
const PACK_DENSITY = 0.209 / (0.075 * 0.035 * 0.04);
const PACK_SHAPE: V3 = [0.075, 0.035, 0.04];

/** FLU (x fwd, y left, z up) → the craft's axes (x left, y up, z nose) */
const fromFlu = (x: number, y: number, z: number): V3 => [y, z, x];

/** the motor-to-motor diagonal [m] of an airframe's rotors (their largest hub-to-hub distance) */
export function motorDiagonal(af: Airframe): number {
  let d = 0;
  for (const a of af.rotors) for (const b of af.rotors) d = Math.max(d, Math.hypot(a.x - b.x, a.y - b.y));
  return d;
}

export function droneMesh(af: Airframe): DroneModel {
  return af.family === "photo" ? photoMesh(af) : xFrameMesh(af);
}

/** the replayed drone's quad, scaled to the airframe and set on its contact depth (the photo family, DS8) */
function photoMesh(af: Airframe): DroneModel {
  const m = droneModel();
  // (its motors at (±0.125, 0.1) and (±0.13, −0.105): its diagonal front-left to rear-right)
  const k = motorDiagonal(af) / Math.hypot(0.125 + 0.13, 0.1 + 0.105);
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < m.verts.length; i += 10) {
    lo = Math.min(lo, m.verts[i + 1]! * k);
    hi = Math.max(hi, m.verts[i + 1]! * k);
  }
  const dy = -af.frameBelow - lo;
  for (let i = 0; i < m.verts.length; i += 10) {
    m.verts[i]! *= k;
    m.verts[i + 1] = m.verts[i + 1]! * k + dy;
    m.verts[i + 2]! *= k;
  }
  const tilt = (af.camera.tiltDeg * Math.PI) / 180;
  return {
    ...m,
    layout: {
      eye: [0, -0.056 * k + dy, 0.119 * k],
      look: [0, Math.sin(tilt), Math.cos(tilt)],
      bottom: -af.frameBelow,
      top: hi + dy,
      hubs: af.rotors.map((r) => fromFlu(r.x, r.y, r.z)),
    },
  };
}

function xFrameMesh(af: Airframe): DroneModel {
  const K = new MeshKit();
  const D = af.prop.diameter;
  const diag = motorDiagonal(af);
  // (the frame's own sizes scale with its diagonal — a 225 mm 5″'s: 5 mm arms, plates 110 × 44 mm, 27 mm between them; the motor
  // with its prop — a 2306's 28 mm bell under a 5″ —)
  const s = diag / 0.225;
  const yB = -af.frameBelow;
  const armT = 0.005 * s;
  const yA = yB + armT;
  const gap = 0.027 * s;
  const plateT = 0.002 * s;
  const yT = yA + gap;
  const hubs = af.rotors.map((r) => fromFlu(r.x, r.y, r.z));

  // the bottom plate and the arms out to the motors' pads
  K.box([0, yB + armT / 2, 0], [0.022 * s, 0, 0], [0, armT / 2, 0], [0, 0, 0.055 * s], CARBON);
  for (const h of hubs) {
    const out = unit([h[0], 0, h[2]]);
    const side = unit(cross([0, 1, 0], out));
    const L = Math.hypot(h[0], h[2]);
    const r0 = 0.012 * s;
    K.box(
      add(scale(out, (L + r0) / 2), [0, yB + armT / 2, 0]),
      scale(out, (L - r0) / 2),
      [0, armT / 2, 0],
      scale(side, 0.0075 * s),
      CARBON,
    );
    // (its motor pad, round under the bell)
    K.cylinder([h[0], yB, h[2]], [0, 1, 0], 0.016 * s, armT, 16, CARBON);
  }
  // four standoffs, the top plate, the stack between the plates
  for (const sx of [1, -1])
    for (const sz of [1, -1]) K.cylinder([sx * 0.016 * s, yA, sz * 0.034 * s], [0, 1, 0], 0.0028 * s, gap, 8, STANDOFF, false);
  K.box([0, yT + plateT / 2, -0.004 * s], [0.021 * s, 0, 0], [0, plateT / 2, 0], [0, 0, 0.046 * s], PLATE_EDGE);
  K.box([0, yA + 0.007 * s, -0.012 * s], [0.016 * s, 0, 0], [0, 0.007 * s, 0], [0, 0, 0.016 * s], STACK);
  // (the ESC's capacitor out of the back)
  K.cylinder([0, yA + 0.007 * s, -0.04 * s], [0, 0, -1], 0.005 * s, 0.022 * s, 10, STACK);

  // the pack on the top plate, its size from its mass, strapped across
  const pk = Math.cbrt(af.battery.mass / PACK_DENSITY / (PACK_SHAPE[0] * PACK_SHAPE[1] * PACK_SHAPE[2]));
  const [pl, pw, ph] = [PACK_SHAPE[0] * pk, PACK_SHAPE[1] * pk, PACK_SHAPE[2] * pk];
  const yP = yT + plateT;
  K.box([0, yP + ph / 2, -0.006 * s], [pw / 2, 0, 0], [0, ph / 2, 0], [0, 0, pl / 2], PACK);
  for (const z of [-0.022 * s, 0.012 * s])
    K.box([0, yP + ph / 2 + 0.0006, z], [pw / 2 + 0.0012, 0, 0], [0, ph / 2 + 0.0012, 0], [0, 0, 0.0055 * s], STRAP);

  // the camera between the plates at the front, tilted up; its side plates; the lens
  const tilt = (af.camera.tiltDeg * Math.PI) / 180;
  const look: V3 = [0, Math.sin(tilt), Math.cos(tilt)];
  const upC: V3 = [0, Math.cos(tilt), -Math.sin(tilt)];
  const cam: V3 = [0, (yA + yT) / 2 + 0.002 * s, 0.05 * s];
  const half = 0.0095 * s;
  K.box(cam, [half, 0, 0], scale(upC, half), scale(look, half), CAMERA);
  for (const sx of [1, -1])
    K.box([sx * (half + 0.0025 * s), (yA + yT) / 2, cam[2] - 0.002 * s], [0.002 * s, 0, 0], [0, gap / 2, 0], [0, 0, 0.013 * s], TPU);
  const lensBase = add(cam, scale(look, half));
  const lensLen = 0.007 * s;
  K.cylinder(lensBase, look, 0.0068 * s, lensLen, 14, LENS);
  const eye = add(lensBase, scale(look, lensLen));

  // the video antenna out of the back: its TPU mount, its stalk leaning back, its dome
  const ant: V3 = [0, yT + plateT, -0.05 * s];
  const back = unit([0, 1, -0.75]);
  K.box(add(ant, [0, 0.004 * s, 0]), [0.008 * s, 0, 0], [0, 0.004 * s, 0], [0, 0, 0.006 * s], TPU);
  K.cylinder(ant, back, 0.0016 * s, 0.045 * s, 6, CARBON);
  K.cylinder(add(ant, scale(back, 0.045 * s)), back, 0.0075 * s, 0.009 * s, 12, TPU);

  // the motors (bell and its top), the props: three blades each, at an angle of their own, and their blur

  const motorR = 0.11 * D;
  af.rotors.forEach((r, k) => {
    const h = hubs[k]!;
    const yHub = h[1];
    const bellTop = Math.max(yA + 0.006 * s, yHub - 0.0035);
    K.cylinder([h[0], yA, h[2]], [0, 1, 0], motorR, bellTop - yA - 0.003, 18, MOTOR, false);
    K.cylinder([h[0], bellTop - 0.003, h[2]], [0, 1, 0], motorR * 0.92, 0.003, 18, MOTOR_TOP, false);
    // (the prop's hub and its nut)
    K.cylinder([h[0], bellTop, h[2]], [0, 1, 0], 0.0065 * (D / 0.127), 0.006, 10, PROP, false);
    const a0 = (((15 + 53 * k) * Math.PI) / 180) * r.dir;
    for (let b = 0; b < 3; b++) {
      const a = a0 + (2 * Math.PI * b) / 3;
      const dir: V3 = [Math.cos(a), 0, Math.sin(a)];
      const across: V3 = [-dir[2], 0, dir[0]];
      const y = Math.max(yHub, bellTop + 0.002);
      // (a blade in two parts, wider near its root — its chord a 5″'s 12 mm, 7 mm at its tip —, 1.5 mm thick)
      const R = D / 2;
      K.box(
        add([h[0], y, h[2]], scale(dir, 0.006 + (R - 0.006) * 0.3)),
        scale(dir, (R - 0.006) * 0.3),
        scale(across, 0.006 * (D / 0.127)),
        [0, 0.0008, 0],
        PROP,
      );
      K.box(
        add([h[0], y, h[2]], scale(dir, 0.006 + (R - 0.006) * 0.8)),
        scale(dir, (R - 0.006) * 0.2),
        scale(across, 0.0035 * (D / 0.127)),
        [0, 0.0007, 0],
        PROP,
      );
    }
    K.disc([h[0], Math.max(yHub, bellTop + 0.002) + 0.0012, h[2]], D / 2, 32, PROP, ROTOR_WORD);

    // (a whoop's duct around its prop)
    if (af.family === "whoop") {
      const ductH = 0.35 * D;
      K.tube([h[0], yA, h[2]], [0, 1, 0], D / 2 + 0.004, D / 2 + 0.0015, ductH, 24, DUCT);
    }
  });
  const out = K.done();
  let top = -Infinity;
  for (let i = 1; i < out.verts.length; i += 10) top = Math.max(top, out.verts[i]!);
  return { ...out, layout: { eye, look, bottom: yB, top, hubs } };
}
