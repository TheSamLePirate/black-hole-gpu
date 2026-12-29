// The intro's light paths (src/intro/hole.ts): every ray about a black hole that does not turn (Schwarzschild's; the game's own
// tracer has Kerr's, compiled meanwhile), solved once on the processor and kept in two small tables the shader reads — so a pixel
// costs a few texture reads, not a march of hundreds of steps. Units of the hole's mass (G = c = M = 1): the horizon at r = 2, the
// photon sphere at r = 3, seen at the impact parameter 3√3. A ray in its own plane: u = 1/r against the angle φ swept since it left
// infinity, u″ = 3u² − u (exact), u(0) = 0, u′(0) = 1/b. No DOM, no WebGL here: unit-tested (tests/intro-hole.test.ts).

/** the impact parameter of the rays that wind round the photon sphere: past it they come out again, under it they fall in */
export const B_CRIT = 3 * Math.sqrt(3);

/** columns: the impact parameters; rows: the share of the angle swept */
export const NB = 512;
export const NV = 256;

/** The impact parameter over the critical one, for a column's place 0…1: finer and finer towards the critical one (½), where the
 *  angle swept grows without bound. Under ½ the ray falls in, over it it comes out. */
export function betaOf(x: number): number {
  const s = 2 * x - 1;
  return x < 0.5 ? 1 - (-s) ** 3 : 1 / Math.max(1 - s ** 3, 1e-9);
}
/** …and back (the shader's own line). */
export function columnOf(beta: number): number {
  return beta < 1 ? 0.5 - 0.5 * Math.cbrt(1 - beta) : 0.5 + 0.5 * Math.cbrt(1 - 1 / beta);
}

export interface BendTable {
  /** NB × NV: u = 1/r at that share of the angle swept (a row), for that impact parameter (a column) */
  u: Float32Array;
  /** NB: the whole angle swept [rad] — to infinity again, or to the horizon */
  end: Float32Array;
}

/** One ray from infinity: its u at equal steps of φ, and the angle where it ends. */
export function ray(b: number, h = 0.008): { u: number[]; end: number } {
  const us = [0];
  let u = 0;
  let v = 1 / b;
  const acc = (x: number) => 3 * x * x - x;
  for (let n = 0; n < 8000; n++) {
    // (RK4 on u″ = 3u² − u)
    const k1u = v;
    const k1v = acc(u);
    const k2u = v + 0.5 * h * k1v;
    const k2v = acc(u + 0.5 * h * k1u);
    const k3u = v + 0.5 * h * k2v;
    const k3v = acc(u + 0.5 * h * k2u);
    const k4u = v + h * k3v;
    const k4v = acc(u + h * k3u);
    const u1 = u + (h / 6) * (k1u + 2 * k2u + 2 * k3u + k4u);
    v += (h / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
    // (out again: u back to 0; in: the horizon, u = ½ — the crossing within the step, by its chord)
    if (u1 <= 0) {
      const f = u / (u - u1);
      us.push(0);
      return { u: us, end: (n + f) * h };
    }
    if (u1 >= 0.5) {
      const f = (0.5 - u) / (u1 - u);
      us.push(0.5);
      return { u: us, end: (n + f) * h };
    }
    us.push(u1);
    u = u1;
  }
  return { u: us, end: us.length * h };
}

/** Every column's ray (≈ 15 ms, once). */
export function bendTable(): BendTable {
  const u = new Float32Array(NB * NV);
  const end = new Float32Array(NB);
  const h = 0.008;
  for (let i = 0; i < NB; i++) {
    const r = ray(betaOf((i + 0.5) / NB) * B_CRIT, h);
    end[i] = r.end;
    const last = r.u.length - 1;
    for (let j = 0; j < NV; j++) {
      const at = (j / (NV - 1)) * r.end;
      const k = Math.min(Math.floor(at / h), last - 1);
      // (the last step is shorter: it ends at the crossing)
      const len = k === last - 1 ? r.end - k * h : h;
      const f = len > 1e-9 ? Math.min((at - k * h) / len, 1) : 1;
      u[j * NB + i] = r.u[k]! + (r.u[k + 1]! - r.u[k]!) * f;
    }
  }
  return { u, end };
}

/** Where on each ray a camera at radius `rc` stands: the angle already swept there, on its way in. A ray that never comes that
 *  close: its closest approach (seen from there at 90° from the hole). */
export function cameraPhase(t: BendTable, rc: number, out = new Float32Array(NB)): Float32Array {
  const uc = 1 / rc;
  for (let i = 0; i < NB; i++) {
    // (a ray that comes out: symmetric about its closest approach, half-way)
    const captured = i < NB / 2;
    let lo = 0;
    let hi = captured ? NV - 1 : (NV - 1) / 2;
    const at = (row: number) => {
      const j = Math.min(Math.floor(row), NV - 2);
      const a = t.u[j * NB + i]!;
      return a + (t.u[(j + 1) * NB + i]! - a) * (row - j);
    };
    if (at(hi) <= uc) lo = hi;
    else
      for (let k = 0; k < 18; k++) {
        const m = (lo + hi) / 2;
        if (at(m) < uc) lo = m;
        else hi = m;
      }
    out[i] = (lo / (NV - 1)) * t.end[i]!;
  }
  return out;
}
