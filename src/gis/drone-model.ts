// A drone's outside model (docs/PLAN-DRONE-AAA.md D2, Sam's S10: « un modèle simple mais réaliste et peu coûteux en perf »): a generic
// folding quadcopter of the 0.25 m class, made in the code — no brand, no file to fetch —: its body, four arms out to four motors, four
// rotors' blur discs faded by the GIS objects' dither (their alpha word), the gimbal and its camera under the nose, two landing feet
// at the front. Its vertices in the craft pass's common layout (10 floats: place, normal, material 90's flat colour — its sRGB in its
// UV —, its alpha word in the ao slot) on the drone's own axes: x its left, y its up, z its nose [m]. A few hundred triangles: drawn as
// a GIS object (gis:drone-model) at the playback's pose, lit and shadowed with the scene.

// (its primitives the drones' common kit — drone/mesh-kit.ts, PLAN-DRONE-SIM-AAA DS2c —, its triangles unchanged by the move)

import { add, col, cross, MeshKit, scale, unit, type V3 } from "../drone/mesh-kit";

/** the model's length [m] (its diagonal span between rotor tips is ≈ 0.42 m) */
export const DRONE_MODEL_LENGTH = 0.35;

const BODY = col(58, 61, 66);
const ARM = col(46, 48, 52);
const MOTOR = col(24, 24, 26);
const ROTOR = col(30, 31, 33);
const GIMBAL = col(36, 37, 40);
const LENS = col(8, 9, 14);
const LIGHT = col(200, 40, 30);
/** the rotors' blur over their blades: 25 % of their pixels kept by the dither (ship.wgsl gisKeep: word 4 + coverage) */
const ROTOR_WORD = 4.25;
/** a blade's colour: a matt dark grey, lighter than the motors (Sam, 10 Dec: « pas d'hélices » — the dithered discs alone read as none) */
const BLADE = col(52, 54, 58);

export function droneModel(): { verts: Float32Array; idx: Uint32Array; tris: number } {
  const K = new MeshKit();
  const box = K.box.bind(K),
    cylinder = K.cylinder.bind(K),
    disc = K.disc.bind(K);

  // the body: a long box, its top a little narrower (a second, flatter box over it), a rounded-ish nose
  box([0, 0, 0], [0.045, 0, 0], [0, 0.026, 0], [0, 0, 0.095], BODY);
  box([0, 0.03, -0.01], [0.036, 0, 0], [0, 0.008, 0], [0, 0, 0.07], BODY);
  box([0, -0.004, 0.103], [0.034, 0, 0], [0, 0.02, 0], [0, 0, 0.01], BODY);
  // the battery's back, a tail light
  box([0, 0.002, -0.1], [0.032, 0, 0], [0, 0.018, 0], [0, 0, 0.008], ARM);
  box([0, 0.012, -0.109], [0.01, 0, 0], [0, 0.003, 0], [0, 0, 0.002], LIGHT);
  // four arms out to four motors (the front ones swept forward, the rear ones lower — a folding quad's)
  const motors: V3[] = [
    [0.125, 0.012, 0.1],
    [-0.125, 0.012, 0.1],
    [0.13, -0.004, -0.105],
    [-0.13, -0.004, -0.105],
  ];
  motors.forEach((m, k) => {
    const root: V3 = [Math.sign(m[0]) * 0.035, m[1] * 0.5, m[2] * 0.45];
    const d: V3 = [m[0] - root[0], m[1] - root[1], m[2] - root[2]];
    const L = Math.hypot(...d);
    const along = unit(d);
    const side = unit(cross([0, 1, 0], along));
    const upA = cross(along, side);
    box(add(root, scale(d, 0.5)), scale(along, L / 2), scale(side, 0.009), scale(upA, 0.007), ARM);
    // the motor's bell, its rotor's hub, the rotor's blur disc
    cylinder(add(m, [0, -0.008, 0]), [0, 1, 0], 0.016, 0.026, 12, MOTOR);
    cylinder(add(m, [0, 0.018, 0]), [0, 1, 0], 0.006, 0.006, 8, MOTOR);
    // its two blades — seen, at an angle of their own on each rotor (not four propellers in step) —: thin, tapered in two parts
    const a = ((20 + 47 * k) * Math.PI) / 180;
    for (const sg of [1, -1]) {
      const dir: V3 = [sg * Math.cos(a), 0, sg * Math.sin(a)];
      const across: V3 = [-dir[2], 0, dir[0]];
      const hub = add(m, [0, 0.021, 0]);
      box(add(hub, scale(dir, 0.028)), scale(dir, 0.021), scale(across, 0.009), [0, 0.0016, 0], BLADE);
      box(add(hub, scale(dir, 0.062)), scale(dir, 0.0135), scale(across, 0.0055), [0, 0.0012, 0], BLADE);
    }
    // the blur of their turning over them
    disc(add(m, [0, 0.024, 0]), 0.078, 24, ROTOR, ROTOR_WORD);
    // the front ones' feet
    if (m[2] > 0) box(add(m, [0, -0.032, 0]), [0.004, 0, 0], [0, 0.018, 0], [0, 0, 0.005], ARM);
  });
  // the gimbal under the nose: its yoke, its camera, its lens looking ahead
  box([0, -0.035, 0.094], [0.022, 0, 0], [0, 0.006, 0], [0, 0, 0.014], GIMBAL);
  box([0, -0.056, 0.1], [0.018, 0, 0], [0, 0.016, 0], [0, 0, 0.016], GIMBAL);
  cylinder([0, -0.056, 0.115], [0, 0, 1], 0.009, 0.004, 14, LENS);
  // the rear feet
  for (const sx of [1, -1]) box([sx * 0.03, -0.038, -0.07], [0.004, 0, 0], [0, 0.012, 0], [0, 0, 0.004], ARM);
  return K.done();
}
