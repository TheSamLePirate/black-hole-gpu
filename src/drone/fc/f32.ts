// Float32 arithmetic and Betaflight's fast trigonometry, for the flown drone's flight controller (PLAN-DRONE-SIM-AAA DS1).
//
// Betaflight computes in IEEE float32 and, with FAST_MATH (always defined, common/maths.h), its sin/cos/atan2/acos are
// polynomial approximations (common/maths.c, master e1187fde5). To fly as it flies, the controller rounds every operation with
// `f` in C's order and uses these same polynomials — written from the source, not copied (DS-S2); tests/dronesim-fc.test.ts
// compares them bit for bit with the source's own output. Rounding a float64 result of +, −, ×, ÷ or √ of two float32 values to
// float32 equals the float32 operation (53 ≥ 2·24 + 2: double rounding is innocuous), so `f(a * b)` is C's `a * b`.

export const f = Math.fround;

/** M_PIf */
export const PI_F = f(Math.PI);
/** INV_PIO2 = 2.0f / M_PIf */
const INV_PIO2 = f(2 / PI_F);
/** RAD = M_PIf / 180.0f */
export const RAD_F = f(PI_F / 180);

/** C's roundf: half away from zero. */
export const roundf = (x: number) => (x < 0 ? -Math.floor(-x + 0.5) : Math.floor(x + 0.5));

export const clampf = (a: number, lo: number, hi: number) => (a < lo ? lo : a > hi ? hi : a);

// sin_poly5_r / cos_poly6_r: pre-scaled for u = r·π/2 (maths.c)
const C0 = f(1.5707871913909912109375);
const C1 = f(-0.6456851959228515625);
const C2 = f(7.756288349628448486328125e-2);
const D1 = f(-1.2336976528167724609375);
const D2 = f(0.25360107421875);
const D3 = f(-2.04083733260631561279296875e-2);

const sinPoly = (r: number, s: number) => f(r * f(f(f(f(C2 * s) + C1) * s) + C0));
const cosPoly = (s: number) => f(f(f(f(f(f(D3 * s) + D2) * s) + D1) * s) + 1);

let rr = 0;
let rq = 0;
function rangeReduce(x: number): void {
  const t = f(f(x) * INV_PIO2);
  const qf = roundf(t);
  rq = qf | 0;
  rr = f(t - qf);
}

/** sin_approx */
export function sinApprox(x: number): number {
  rangeReduce(x);
  const s = f(rr * rr);
  const q = rq & 3;
  const v = q & 1 ? cosPoly(s) : sinPoly(rr, s);
  return q & 2 ? -v : v;
}

/** cos_approx */
export function cosApprox(x: number): number {
  rangeReduce(x);
  const s = f(rr * rr);
  const q = rq & 3;
  const v = q & 1 ? -sinPoly(rr, s) : cosPoly(s);
  return q & 2 ? -v : v;
}

const A1 = f(3.14551665884836e-7);
const A2 = f(0.99997356613987);
const A3 = f(0.14744007058297684);
const A4 = f(0.3099814292351353);
const A5 = f(0.05030176425872175);
const A6 = f(0.1471039133652469);
const A7 = f(0.6444640676891548);
const HALF_PI_F = f(PI_F / 2);

/** atan2_approx */
export function atan2Approx(y: number, x: number): number {
  const ax = Math.abs(f(x));
  const ay = Math.abs(f(y));
  let res = Math.max(ax, ay);
  res = res ? f(Math.min(ax, ay) / res) : 0;
  const num = f(f(f(f(f(f(f(f(A5 * res) - A4) * res) - A3) * res) - A2) * res) - A1);
  const den = f(f(f(f(A7 * res) + A6) * res) + 1);
  res = f(-num / den);
  if (ay > ax) res = f(HALF_PI_F - res);
  if (x < 0) res = f(PI_F - res);
  if (y < 0) res = -res;
  return res;
}

const B0 = f(1.5707288);
const B1 = f(-0.2121144);
const B2 = f(0.074261);
const B3 = f(-0.0187293);

/** acos_approx */
export function acosApprox(x: number): number {
  const xa = Math.abs(f(x));
  const poly = f(B0 + f(xa * f(B1 + f(xa * f(B2 + f(B3 * xa))))));
  const result = f(f(Math.sqrt(f(1 - xa))) * poly);
  return x < 0 ? f(PI_F - result) : result;
}
