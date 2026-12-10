// A drone's outside model (docs/PLAN-DRONE-AAA.md D2, Sam's S10: « un modèle simple mais réaliste et peu coûteux en perf »): a generic
// folding quadcopter of the 0.25 m class, made in the code — no brand, no file to fetch —: its body, four arms out to four motors, four
// rotors' blur discs faded by the GIS objects' dither (their alpha word), the gimbal and its camera under the nose, two landing feet
// at the front. Its vertices in the craft pass's common layout (10 floats: place, normal, material 90's flat colour — its sRGB in its
// UV —, its alpha word in the ao slot) on the drone's own axes: x its left, y its up, z its nose [m]. A few hundred triangles: drawn as
// a GIS object (gis:drone-model) at the playback's pose, lit and shadowed with the scene.

type V3 = [number, number, number];

/** the model's length [m] (its diagonal span between rotor tips is ≈ 0.42 m) */
export const DRONE_MODEL_LENGTH = 0.35;

/** an sRGB colour as material 90 reads it: (r + 256 g, b / 255) */
const col = (r: number, g: number, b: number): [number, number] => [r + 256 * g, b / 255];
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

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => scale(a, 1 / (Math.hypot(...a) || 1));

export function droneModel(): { verts: Float32Array; idx: Uint32Array; tris: number } {
  const v: number[] = [];
  const ix: number[] = [];
  /** a quad (its four corners in order), its normal, its colour, its alpha word (1: opaque) — wound to face its normal */
  const quad = (q: V3[], n: V3, c: [number, number], word = 1) => {
    const b = v.length / 10;
    for (const p of q) v.push(p[0], p[1], p[2], n[0], n[1], n[2], 90, word, c[0], c[1]);
    const ok =
      dot(
        cross(
          [q[1]![0] - q[0]![0], q[1]![1] - q[0]![1], q[1]![2] - q[0]![2]],
          [q[2]![0] - q[0]![0], q[2]![1] - q[0]![1], q[2]![2] - q[0]![2]],
        ),
        n,
      ) > 0;
    if (ok) ix.push(b, b + 1, b + 2, b, b + 2, b + 3);
    else ix.push(b, b + 2, b + 1, b, b + 3, b + 2);
  };
  /** a box: its centre and its three half-axes (any orientation) */
  const box = (c: V3, a: V3, b: V3, d: V3, colour: [number, number]) => {
    for (const [u, s, t] of [
      [a, b, d],
      [b, d, a],
      [d, a, b],
    ] as [V3, V3, V3][])
      for (const sg of [1, -1]) {
        const f = add(c, scale(u, sg));
        quad(
          [add(add(f, s), t), add(add(f, s), scale(t, -1)), add(add(f, scale(s, -1)), scale(t, -1)), add(add(f, scale(s, -1)), t)],
          unit(scale(u, sg)),
          colour,
        );
      }
  };
  /** a cylinder along `ax` (unit): its base's centre, radius, height, sides; its top capped (the bottom too when asked) */
  const cylinder = (base: V3, ax: V3, r: number, h: number, n: number, colour: [number, number], bottom = true) => {
    const e1 = unit(cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const e2 = cross(ax, e1);
    const ring = (k: number): V3 => {
      const a = (2 * Math.PI * k) / n;
      return add(scale(e1, r * Math.cos(a)), scale(e2, r * Math.sin(a)));
    };
    const top = add(base, scale(ax, h));
    for (let k = 0; k < n; k++) {
      const p = ring(k),
        q = ring(k + 1);
      quad([add(base, p), add(base, q), add(top, q), add(top, p)], unit(add(p, q)), colour);
    }
    for (const [c0, nn] of bottom
      ? ([
          [top, ax],
          [base, scale(ax, -1)],
        ] as [V3, V3][])
      : ([[top, ax]] as [V3, V3][])) {
      const b = v.length / 10;
      v.push(c0[0], c0[1], c0[2], nn[0], nn[1], nn[2], 90, 1, colour[0], colour[1]);
      for (let k = 0; k < n; k++) {
        const p = add(c0, ring(k));
        v.push(p[0], p[1], p[2], nn[0], nn[1], nn[2], 90, 1, colour[0], colour[1]);
      }
      for (let k = 0; k < n; k++) {
        const i0 = b + 1 + k,
          i1 = b + 1 + ((k + 1) % n);
        const d = dot(cross(scale(ring(k), 1), ring(k + 1)), nn) > 0;
        if (d) ix.push(b, i0, i1);
        else ix.push(b, i1, i0);
      }
    }
  };
  /** a flat disc (both faces) at `c`, normal up, its alpha word */
  const disc = (c: V3, r: number, n: number, colour: [number, number], word: number) => {
    for (const nn of [
      [0, 1, 0],
      [0, -1, 0],
    ] as V3[]) {
      const b = v.length / 10;
      v.push(c[0], c[1], c[2], nn[0], nn[1], nn[2], 90, word, colour[0], colour[1]);
      for (let k = 0; k < n; k++) {
        const a = (2 * Math.PI * k) / n;
        v.push(c[0] + r * Math.cos(a), c[1], c[2] + r * Math.sin(a), nn[0], nn[1], nn[2], 90, word, colour[0], colour[1]);
      }
      for (let k = 0; k < n; k++) {
        const i0 = b + 1 + k,
          i1 = b + 1 + ((k + 1) % n);
        if (nn[1] > 0) ix.push(b, i1, i0);
        else ix.push(b, i0, i1);
      }
    }
  };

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
  return { verts: new Float32Array(v), idx: new Uint32Array(ix), tris: ix.length / 3 };
}
