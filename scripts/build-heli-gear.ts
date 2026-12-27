// What hangs under the helicopters (docs/PLAN-NAVETTE-HELICOPTERES.md, H5; src/heli/line.ts), in the craft's mesh format for ship.ts ("TRFC", as
// the ejection's — scripts/build-eject.ts): procedural, metres, x the left, y up, z ahead; the origin of each load is its line's end, its foot
// LOADS[kind].foot under it; of the hoist's arm, the craft's own.
//   bun scripts/build-heli-gear.ts
//   heli-hoist    the arm over the right sliding door, its drum, its motor, its pulley
//   heli-cable    a cable one metre long, one metre of radius (heli/hung.ts stretches it), down from its origin
//   heli-hook     the hoist's hook, its ball
//   heli-crate    a crate on its pallet in a net, its four slings
//   heli-bucket   an orange water bucket, its lines
//   heli-rescuer  the rescuer in his strop; heli-survivor him and the one he brings up
//   heli-float    one of its four emergency floats, full, about its middle, along the craft
//   heli-victim   the one waiting on the ground: sitting on a red blanket, an arm raised, a pack by them; heli-castaway in the raft
//   heli-raft     a round orange life raft, its tent half open; heli-pad a landing pad 12 m across: its ring, its H (y 0 the ground)
// Material 92 (ship.wgsl: a flat paint, its sRGB colour in the UV — trfc.flat).

import { HOIST, LOADS } from "../src/heli/line";
import { VESSELS } from "../src/vessels";
import { BLACK, limb, line, type Look, PAINT, pilot, upright } from "./lib/figure";
import { box, flat, lathe, mark, type Mesh, mesh, quad, transform, type V3, write } from "./lib/trfc";

const SKIN = flat(206, 156, 122);
const STEEL = flat(150, 154, 160);
const GREY = flat(92, 96, 102);
const YELLOW = flat(236, 190, 36);
const ORANGE = flat(236, 92, 26);
const WOOD = flat(176, 138, 92);
const PALLET = flat(140, 106, 68);
const NET = flat(52, 58, 54);
const STRAP = flat(222, 182, 40);
const RESCUER: Look = { suit: flat(196, 34, 30), vest: flat(240, 200, 30), helmet: flat(236, 236, 232) };
const SURVIVOR: Look = { suit: flat(52, 74, 108), vest: flat(240, 120, 30), helmet: flat(74, 52, 38) };

// ---- the arm: from the cabin's roof out over the door to where the cable leaves it
{
  const m = mesh();
  const com = VESSELS.h145.com;
  const [ahead, left, up] = HOIST.at;
  const E: V3 = [com[0] + left, com[1] + up, com[2] + ahead];
  // (its foot on the roof's side, two struts to it)
  const root: V3 = [E[0] + 0.86, E[1] + 0.02, E[2] - 0.1];
  limb(m, root, [E[0] + 0.12, E[1] + 0.16, E[2]], 0.055, STEEL, 12);
  limb(m, [root[0], root[1] - 0.05, root[2] + 0.45], [E[0] + 0.3, E[1] + 0.13, E[2]], 0.035, STEEL, 10);
  limb(m, [root[0], root[1] - 0.05, root[2] - 0.45], [E[0] + 0.3, E[1] + 0.13, E[2]], 0.035, STEEL, 10);
  // (the drum in its housing along the craft, its motor behind, its cooling ribs)
  const drum = (z0: number, z1: number, r: number, c: [number, number]) => {
    const from = mark(m);
    lathe(m, z0, z1, [[0, r * 0.86], [0.06, r], [0.94, r], [1, r * 0.86]], 20, PAINT, c); // biome-ignore format: its profile
    transform(
      m,
      from,
      (p) => [p[0] + E[0] + 0.06, p[1] + E[1] + 0.2, p[2] + E[2]],
      (n) => n,
    );
  };
  drum(-0.24, 0.24, 0.13, GREY);
  drum(-0.46, -0.24, 0.085, BLACK);
  for (let k = 0; k < 5; k++) drum(-0.44 + k * 0.04, -0.425 + k * 0.04, 0.1, GREY);
  drum(0.24, 0.3, 0.09, STEEL);
  // (the cable's guide under it)
  box(m, [E[0] - 0.05, E[1] - 0.02, E[2] - 0.05], [E[0] + 0.05, E[1] + 0.09, E[2] + 0.05], PAINT, YELLOW);
  await write("heli-hoist", m, "assets/h145", true);
}

// ---- a metre of cable, its radius one: stretched where it hangs
{
  const m = mesh();
  const from = mark(m);
  lathe(m, 0, 1, [[0, 1], [1, 1]], 8, PAINT, flat(120, 122, 126)); // biome-ignore format: its profile
  transform(
    m,
    from,
    (p) => [p[0], -p[2], p[1]],
    (n) => [n[0], -n[2], n[1]],
  );
  await write("heli-cable", m, "assets/h145", true);
}

// ---- a float: a bag 1.85 m long, its seams, the straps that hold it to the skid
{
  const m = mesh();
  const BAG = flat(238, 142, 32);
  const R = 0.37,
    L = 0.925;
  lathe(m, -L, L, [[0, 0.02], [0.012, 0.13], [0.045, 0.25], [0.1, 0.335], [0.17, R], [0.83, R], [0.9, 0.335], [0.955, 0.25], [0.988, 0.13], [1, 0.02]], 32, PAINT, BAG); // biome-ignore format: its profile
  for (const z of [-0.61, -0.2, 0.2, 0.61]) lathe(m, z - 0.012, z + 0.012, [[0, R + 0.001], [0.5, R + 0.008], [1, R + 0.001]], 32, PAINT, flat(196, 108, 20)); // biome-ignore format: its profile
  for (const z of [-0.42, 0.42]) lathe(m, z - 0.035, z + 0.035, [[0, R + 0.002], [0.1, R + 0.012], [0.9, R + 0.012], [1, R + 0.002]], 32, PAINT, BLACK); // biome-ignore format: its profile
  // (its filling valve, its hose)
  limb(m, [0, R - 0.02, 0], [0, R + 0.05, 0], 0.03, STEEL, 10);
  await write("heli-float", m, "assets/h145", true);
}

/** someone sitting at `at`, their legs ahead (+z), the left arm raised, waving, the right hand on the ground */
function sitting(m: Mesh, at: V3, L: Look) {
  const [x, y, z] = at;
  const P = (a: number, b: number, c: number): V3 => [x + a, y + b, z + c];
  for (const s of [1, -1]) {
    limb(m, P(0.1 * s, 0.13, 0.02), P(0.15 * s, 0.36, 0.42), 0.085, L.suit, 12);
    limb(m, P(0.15 * s, 0.36, 0.42), P(0.14 * s, 0.08, 0.74), 0.065, L.suit, 12);
    box(m, P(0.14 * s - 0.055, 0, 0.7), P(0.14 * s + 0.055, 0.12, 0.94), PAINT, BLACK);
  }
  upright(m, 0.02, 0.66, [[0, 0.16], [0.35, 0.18], [0.85, 0.2], [1, 0.1]], 14, L.suit, P(0, 0, 0)); // biome-ignore format: its profile
  upright(m, 0.2, 0.6, [[0, 0.19], [0.8, 0.212], [1, 0.16]], 14, L.vest, P(0, 0, 0)); // biome-ignore format: its profile
  upright(m, 0.64, 0.74, [[0, 0.05], [1, 0.05]], 10, SKIN, P(0, 0, 0)); // biome-ignore format: its profile
  upright(m, 0.7, 0.94, [[0, 0.055], [0.3, 0.095], [0.7, 0.1], [1, 0.03]], 14, SKIN, P(0, 0, 0.02)); // biome-ignore format: its profile
  upright(m, 0.8, 0.98, [[0, 0.112], [0.5, 0.118], [1, 0.03]], 14, L.helmet, P(0, 0, 0)); // biome-ignore format: its profile
  limb(m, P(0.2, 0.58, 0), P(0.42, 0.82, 0.05), 0.052, L.suit, 10);
  limb(m, P(0.42, 0.82, 0.05), P(0.46, 1.12, 0.06), 0.042, L.suit, 10);
  limb(m, P(0.46, 1.12, 0.06), P(0.47, 1.22, 0.06), 0.04, SKIN, 8);
  limb(m, P(-0.2, 0.58, 0), P(-0.34, 0.3, -0.1), 0.052, L.suit, 10);
  limb(m, P(-0.34, 0.3, -0.1), P(-0.38, 0.05, -0.16), 0.042, L.suit, 10);
}
{
  const m = mesh();
  // (the blanket, a pack, a coil of rope)
  box(m, [-0.95, 0.01, -0.7], [0.95, 0.035, 1.25], PAINT, flat(196, 36, 32));
  sitting(m, [0, 0.035, 0], { suit: flat(36, 74, 130), vest: flat(238, 120, 28), helmet: flat(232, 196, 40) });
  box(m, [-0.92, 0.03, -0.55], [-0.52, 0.55, -0.2], PAINT, flat(40, 96, 72));
  for (let k = 0; k < 14; k++) {
    const a = (k * Math.PI) / 7,
      b = a + Math.PI / 7;
    limb(
      m,
      [0.66 + 0.2 * Math.cos(a), 0.07, -0.35 + 0.2 * Math.sin(a)],
      [0.66 + 0.2 * Math.cos(b), 0.07, -0.35 + 0.2 * Math.sin(b)],
      0.04,
      STRAP,
      8,
    );
  }
  await write("heli-victim", m, "assets/h145", true);
}
{
  const m = mesh();
  sitting(m, [0, 0.12, -0.5], { suit: flat(40, 60, 84), vest: flat(240, 110, 24), helmet: flat(54, 40, 30) });
  await write("heli-castaway", m, "assets/h145", true);
}
{
  const m = mesh();
  const R = 1.15;
  const ring = (y: number, r: number, c: [number, number]) => {
    for (let k = 0; k < 28; k++) {
      const [a, b] = [(k * 2 * Math.PI) / 28, ((k + 1) * 2 * Math.PI) / 28];
      limb(m, [R * Math.cos(a), y, R * Math.sin(a)], [R * Math.cos(b), y, R * Math.sin(b)], r, c, 12);
    }
  };
  ring(0.08, 0.2, ORANGE);
  ring(0.4, 0.18, flat(24, 26, 30));
  upright(m, 0.02, 0.1, [[0, R], [1, R]], 28, flat(30, 32, 36)); // biome-ignore format: its floor
  // (its tent: over half of it, on an arch)
  const n = 14;
  const at = (i: number, j: number): V3 => {
    const a = (i / n) * Math.PI,
      b = (j / 8) * 0.5 * Math.PI;
    return [1.2 * Math.cos(a) * Math.cos(b * 0.55), 0.45 + 0.85 * Math.sin(b), -1.2 * Math.sin(a) * Math.cos(b)];
  };
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 8; j++) {
      const q: [V3, V3, V3, V3] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      const c: V3 = [q[0][0], q[0][1] - 0.4, q[0][2]];
      quad(m, q, c, PAINT, ORANGE);
      quad(m, [q[3], q[2], q[1], q[0]], [-c[0], -c[1], -c[2]], PAINT, flat(150, 62, 22));
    }
  await write("heli-raft", m, "assets/h145", true);
}
{
  // (paint laid a hand over the ground: drawn on any near level floor)
  const m = mesh();
  const Y = 0.05;
  const N: V3 = [0, 1, 0];
  const white = flat(226, 228, 226),
    green = flat(28, 88, 62);
  const disc = (r0: number, r1: number, y: number, c: [number, number]) => {
    const n = 64;
    for (let k = 0; k < n; k++) {
      const [a, b] = [(k * 2 * Math.PI) / n, ((k + 1) * 2 * Math.PI) / n];
      const p = (r: number, t: number): V3 => [r * Math.cos(t), y, r * Math.sin(t)];
      quad(m, [p(r0, a), p(r0, b), p(r1, b), p(r1, a)], N, PAINT, c);
    }
  };
  disc(0, 6, Y, green);
  disc(5.3, 5.75, Y + 0.01, white);
  const bar = (x0: number, x1: number, z0: number, z1: number) =>
    quad(m, [[x0, Y + 0.012, z0], [x0, Y + 0.012, z1], [x1, Y + 0.012, z1], [x1, Y + 0.012, z0]], N, PAINT, white); // biome-ignore format: a bar
  bar(-1.55, -0.95, -2, 2);
  bar(0.95, 1.55, -2, 2);
  bar(-0.95, 0.95, -0.3, 0.3);
  // (its rim, so that it is no sheet of paper seen from aside)
  upright(m, -0.4, Y, [[0, 6], [1, 6]], 64, flat(120, 120, 116)); // biome-ignore format: its profile
  await write("heli-pad", m, "assets/h145", true);
}

/** the hook under its ball */
function hook(m: Mesh, y = 0) {
  upright(m, -0.16, 0.0, [[0, 0.02], [0.25, 0.052], [0.6, 0.06], [1, 0.012]], 14, YELLOW, [0, y, 0]); // biome-ignore format: its profile
  const R = 0.05;
  const at = (a: number): V3 => [R * Math.sin(a), y - 0.24 - R * Math.cos(a), 0];
  limb(m, [0, y - 0.15, 0], [0, y - 0.2, 0], 0.014, STEEL);
  for (let k = 0; k < 9; k++) limb(m, at(Math.PI - (k * Math.PI * 1.5) / 9), at(Math.PI - ((k + 1) * Math.PI * 1.5) / 9), 0.013, STEEL, 8);
}
{
  const m = mesh();
  hook(m);
  await write("heli-hook", m, "assets/h145", true);
}

// ---- the crate: planks, its pallet, a net over it, four slings to the ring
{
  const m = mesh();
  const foot = -LOADS.crate.foot;
  const [w, h] = [0.6, 0.86];
  const y0 = foot + 0.14,
    y1 = y0 + h;
  for (const x of [-0.52, 0, 0.52]) box(m, [x - 0.06, foot, -w], [x + 0.06, foot + 0.1, w], PAINT, PALLET);
  box(m, [-w, foot + 0.1, -w], [w, y0, w], PAINT, PALLET);
  box(m, [-w + 0.02, y0, -w + 0.02], [w - 0.02, y1, w - 0.02], PAINT, WOOD);
  // (its boards' edges, its corner posts)
  for (let k = 1; k < 5; k++) {
    const y = y0 + (h * k) / 5;
    box(m, [-w + 0.012, y - 0.006, -w + 0.012], [w - 0.012, y + 0.006, w - 0.012], PAINT, PALLET);
  }
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const c: V3 = [x * (w - 0.03), 0, z * (w - 0.03)];
      box(m, [c[0] - 0.04, y0, c[2] - 0.04], [c[0] + 0.04, y1 + 0.015, c[2] + 0.04], PAINT, PALLET);
      limb(m, [x * w, y1, z * w], [0, -0.06, 0], 0.012, STRAP, 6);
      limb(m, [x * w, foot + 0.12, z * w], [x * w, y1, z * w], 0.012, STRAP, 6);
    }
  // (the net)
  const n = 6;
  for (let k = 0; k <= n; k++) {
    const s = -w + (2 * w * k) / n;
    for (const e of [-1, 1]) {
      line(m, [s, y0, e * (w + 0.005)], [s, y1, e * (w + 0.005)], 0.007, NET);
      line(m, [e * (w + 0.005), y0, s], [e * (w + 0.005), y1, s], 0.007, NET);
      const y = y0 + (h * k) / n;
      line(m, [-w, y, e * (w + 0.006)], [w, y, e * (w + 0.006)], 0.007, NET);
      line(m, [e * (w + 0.006), y, -w], [e * (w + 0.006), y, w], 0.007, NET);
    }
    line(m, [s, y1 + 0.006, -w], [s, y1 + 0.006, w], 0.007, NET);
    line(m, [-w, y1 + 0.006, s], [w, y1 + 0.006, s], 0.007, NET);
  }
  upright(m, -0.07, 0.0, [[0, 0.02], [0.5, 0.045], [1, 0.02]], 12, STEEL); // biome-ignore format: its profile
  await write("heli-crate", m, "assets/h145", true);
}

// ---- the water bucket: its soft cone, its rim, the water in it, its lines, its valve
{
  const m = mesh();
  const y0 = -LOADS.bucket.foot,
    y1 = y0 + 1.05;
  upright(m, y0, y1, [[0, 0.16], [0.05, 0.4], [0.35, 0.58], [0.8, 0.66], [1, 0.67]], 28, ORANGE); // biome-ignore format: its profile
  upright(m, y1 - 0.02, y1 + 0.05, [[0, 0.68], [0.5, 0.7], [1, 0.68]], 28, BLACK); // biome-ignore format: its rim
  upright(m, y1 + 0.045, y1 + 0.052, [[0, 0.64], [1, 0.64]], 28, flat(54, 92, 112)); // biome-ignore format: the water
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const rim: V3 = [0.68 * Math.cos(a), y1 + 0.03, 0.68 * Math.sin(a)];
    limb(m, rim, [0, -0.05, 0], 0.008, NET, 5);
    limb(m, [0.4 * Math.cos(a), y0 + 0.06, 0.4 * Math.sin(a)], [0.67 * Math.cos(a), y1 - 0.2, 0.67 * Math.sin(a)], 0.014, BLACK, 5);
  }
  limb(m, [0, y1, 0], [0, -0.05, 0], 0.012, NET, 6);
  upright(m, -0.08, 0.0, [[0, 0.03], [0.5, 0.06], [1, 0.02]], 12, STEEL); // biome-ignore format: its head
  await write("heli-bucket", m, "assets/h145", true);
}

// ---- the rescuer in his strop, the hook at his chest; with the one he brings up, face to face
for (const [name, two] of [
  ["heli-rescuer", false],
  ["heli-survivor", true],
] as const) {
  const m = mesh();
  const y = -LOADS[two ? "survivor" : "rescuer"].foot;
  hook(m);
  const at: V3 = [0, y, -0.18];
  pilot(m, at, "up", RESCUER);
  // (his harness: from the hook to his chest and his thighs)
  for (const s of [1, -1]) {
    limb(m, [0, -0.26, 0], [0.14 * s, y + 1.36, -0.02], 0.014, STRAP, 6);
    limb(m, [0.14 * s, y + 1.36, -0.02], [0.13 * s, y + 0.9, -0.08], 0.018, BLACK, 6);
  }
  box(m, [-0.13, y + 1.02, -0.44], [0.13, y + 1.4, -0.36], PAINT, BLACK);
  if (two) {
    const from = mark(m);
    pilot(m, [0, y, -0.24], "down", SURVIVOR);
    // (turned about: facing him)
    transform(
      m,
      from,
      (p) => [-p[0], p[1], -p[2]],
      (n) => [-n[0], n[1], -n[2]],
    );
    for (const s of [1, -1]) limb(m, [0, -0.26, 0], [0.2 * s, y + 1.3, 0.24], 0.022, ORANGE, 6);
    quad(m, [[-0.2, y + 1.24, 0.46], [0.2, y + 1.24, 0.46], [0.2, y + 1.36, 0.46], [-0.2, y + 1.36, 0.46]], [0, 0, 1], PAINT, ORANGE); // biome-ignore format: his strop
  }
  await write(name, m, "assets/h145", true);
}
