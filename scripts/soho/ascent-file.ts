// The ascent as the game reads it (layout: src/system/soho-launch.ts): its states on the Earth's own axes, and the pieces it lets go,
// each followed a minute in its own fall through the air.

import type { Vec3 } from "../../src/physics";
import { air, MASS, PAD_36B } from "../../src/soho/atlas";
import { sceneOf } from "../../src/system/soho";
import { ASCENT_LAYOUT, PIECES, type Piece, rocketAxes, TUMBLE } from "../../src/system/soho-launch";
import { bodyAxes, solarBody } from "../../src/system/solar";
import { add, cross, dot, type Flight, type Knot, MU, mul, norm, OMEGA, type Start, unit } from "./ascent";

const LASTS = 60;
const STEP = 0.5;
/** Each piece's mass [kg], its drag's area [m²], the push that parts it [m/s, on the rocket's axes] */
const FALL: Record<Piece, { m: number; area: number; push: Vec3 }> = {
  castor0: { m: MASS.srb - MASS.srbPropellant, area: 5, push: [-1, 1.6, 6] },
  castor1: { m: MASS.srb - MASS.srbPropellant, area: 5, push: [-1, -1.6, 6] },
  castor2: { m: MASS.srb - MASS.srbPropellant, area: 5, push: [-1, -1.6, -6] },
  castor3: { m: MASS.srb - MASS.srbPropellant, area: 5, push: [-1, 1.6, -6] },
  package: { m: MASS.boosterPackage, area: 14, push: [-1.2, 0, 0] },
  fairingP: { m: MASS.fairing / 2, area: 25, push: [-0.6, 4.5, 0] },
  fairingM: { m: MASS.fairing / 2, area: 25, push: [-0.6, -4.5, 0] },
  atlas: { m: MASS.atlas + MASS.interstage, area: 10, push: [-3.5, 0, 0] },
};

export function ascentFile(f: Flight, S: Start, launchMs: number, burn: { up: number; aside: number }): ArrayBuffer {
  const { HEAD, KNOT, PSTATE, EVENTS } = ASCENT_LAYOUT;
  const E = f.events;
  const earth = (t: number) => bodyAxes(solarBody("earth")!, sceneOf(launchMs + t * 1e3));
  const fixed = (v: Vec3, t: number): Vec3 => {
    const A = earth(t);
    return [dot(v, A[0]), dot(v, A[1]), dot(v, A[2])];
  };
  const ground = (r: Vec3, v: Vec3) => add(v, cross(mul(S.pole, OMEGA), r), -1);
  // the knots kept: every half second to 40 s, every second then, and the engines' own instants
  const kept: Knot[] = [];
  const marks = [0, ...Object.values(E), 75.1, 121.8, 61.6];
  let next = 0;
  for (const k of f.knots) {
    const on = marks.some((m) => Math.abs(m - k.t) < 1e-6);
    if (on || k.t >= next - 1e-6 || k === f.knots.at(-1)) {
      if (kept.length && k.t - kept.at(-1)!.t < 1e-6) continue;
      kept.push(k);
      if (k.t >= next - 1e-6) next = k.t + (k.t < 40 ? 0.5 : 1);
    }
  }
  const last = f.knots.at(-1)!;
  const plane = unit(cross(last.r, last.v));
  // its roll on the pad: z toward the umbilical tower, down the ramp
  const north = unit(add(S.pole, S.up, -dot(S.pole, S.up)));
  const east = cross(north, S.up);
  const az = ((PAD_36B.axis + 180) * Math.PI) / 180;
  const want = add(mul(north, Math.cos(az)), east, Math.sin(az));
  const [, y0, z0] = rocketAxes(S.up, plane, 0, 99);
  const roll = Math.atan2(dot(want, y0), dot(want, z0));

  const count = LASTS / STEP + 1;
  const buf = new ArrayBuffer(HEAD + kept.length * KNOT + PIECES.length * (24 + count * PSTATE));
  const d = new DataView(buf);
  new Uint8Array(buf).set(new TextEncoder().encode("SOHA"));
  d.setUint32(4, 1, true);
  d.setUint32(8, kept.length, true);
  d.setUint32(12, PIECES.length, true);
  [...EVENTS.map((k) => E[k]), ...plane, roll, burn.up, burn.aside].forEach((x, i) => d.setFloat64(16 + 8 * i, x, true));
  kept.forEach((k, i) => {
    const o = HEAD + i * KNOT;
    d.setFloat64(o, k.t, true);
    fixed(k.r, k.t).forEach((x, j) => d.setFloat64(o + 8 + 8 * j, x, true));
    fixed(ground(k.r, k.v), k.t).forEach((x, j) => d.setFloat32(o + 32 + 4 * j, x, true));
    fixed(k.n, k.t).forEach((x, j) => d.setFloat32(o + 44 + 4 * j, x, true));
    [k.m, k.g, k.q, k.h].forEach((x, j) => d.setFloat32(o + 56 + 4 * j, x, true));
  });
  let o = HEAD + kept.length * KNOT;
  for (const p of PIECES) {
    const t0 =
      p === "package"
        ? E.package
        : p === "atlas"
          ? E.part
          : p.startsWith("fairing")
            ? E.fairing
            : p === "castor0" || p === "castor2"
              ? 75.1
              : 121.8;
    const k = f.knots.find((q) => Math.abs(q.t - t0) < 1e-6);
    if (!k) throw new Error(`no state at ${p}'s fall (${t0} s)`);
    const A = rocketAxes(k.n, plane, roll, t0);
    const out = (v: Vec3) => add(add(mul(A[0], v[0]), A[1], v[1]), A[2], v[2]);
    const F = FALL[p];
    let r = add(k.r, out(TUMBLE[p].at));
    let v = add(k.v, out(F.push));
    d.setUint32(o, PIECES.indexOf(p), true);
    d.setUint32(o + 4, count, true);
    d.setFloat64(o + 8, t0, true);
    d.setFloat64(o + 16, STEP, true);
    o += 24;
    const acc = (r: Vec3, v: Vec3) => {
      const u = ground(r, v);
      const s = norm(u);
      const h = k.h + norm(r) - norm(k.r);
      return add(mul(r, -MU / norm(r) ** 3), u, (-0.5 * air(Math.max(0, h)).rho * s * F.area) / F.m);
    };
    for (let i = 0; i < count; i++) {
      const t = t0 + i * STEP;
      fixed(r, t).forEach((x, j) => d.setFloat64(o + 8 * j, x, true));
      fixed(ground(r, v), t).forEach((x, j) => d.setFloat32(o + 24 + 4 * j, x, true));
      o += PSTATE;
      const n = 50;
      const h = STEP / n;
      for (let q = 0; q < n; q++) {
        const a = acc(r, v);
        const vm = add(v, a, h / 2);
        r = add(r, vm, h);
        v = add(vm, acc(r, vm), h / 2);
      }
    }
  }
  return buf;
}
