// The Space Shuttle's longitudinal aerodynamics (docs/PLAN-NAVETTE-HELICOPTERES.md, N2), from NASA's wind-tunnel listings (public domain:
// scripts/shuttle/wind-tunnel.txt, each run with its page) to the regular tables the game reads:
//
//   bun scripts/build-shuttle-aero.ts        → src/shuttle/aero-data.ts
//
// Body axes throughout: CN (normal force, up), CA (axial, backwards), Cm (nose up > 0, about 65 % of the body's length). Three tables by Mach
// and incidence: the orbiter bare (elevons, body flap neutral, speed brake shut), what the elevons add, what the body flap adds.
//
// What the runs do not cover is filled here, and only here:
//   - past the tunnel's last incidence (22° under Mach 1.2, 29° to Mach 3.5): CN grows as a power of sin α that goes from a stalled plate's
//     to Newton's, Cm follows Mach 6's; under 15° at Mach 6 and 10: Mach 8's sweep, brought to meet theirs;
//   - the elevons 30° up above Mach 1.6, 10° up between Mach 1.6 and 3.5: shares of the 20° runs; at Mach 3.5: Mach 3's; at Mach 10: Mach 8's;
//   - the body flap between Mach 2.5 and 3.5: between Mach 2's and Mach 6's; down at Mach 10: 1.5 times Mach 6's, midway between its effect
//     with the elevons neutral (Mach 8) and 5° down (Mach 10, page 646).
import { resolve } from "node:path";

type P = [cn: number, ca: number, cm: number];
interface Run {
  mach: number;
  el: number;
  bf: number;
  a: number[];
  v: P[];
}
const D = Math.PI / 180;
const ROOT = resolve(import.meta.dir, "..");
const runs: Run[] = [];
for (const line of (await Bun.file(`${ROOT}/scripts/shuttle/wind-tunnel.txt`).text()).split("\n")) {
  if (!line.trim() || line.startsWith("#")) continue;
  const w = line.trim().split(/\s+/);
  if (w[0] === "run") {
    runs.push({ mach: +w[1]!, el: +w[2]!, bf: +w[3]!, a: [], v: [], form: w[5]! } as Run & { form: string });
    continue;
  }
  const r = runs.at(-1) as Run & { form: string };
  const x = w.map(Number);
  if (x.some((n) => !Number.isFinite(n))) throw new Error(`not a number: ${line}`);
  const [a, p, q, m] = x as [number, number, number, number];
  const s = Math.sin(a * D),
    c = Math.cos(a * D);
  r.a.push(a);
  r.v.push(r.form === "M" ? [0, 0, p] : r.form === "LD" ? [p * c + q * s, q * c - p * s, m] : [p, q, m]);
}
const run = (mach: number, el: number, bf: number) => {
  const r = runs.find((x) => x.mach === mach && x.el === el && x.bf === bf);
  if (!r) throw new Error(`no run at Mach ${mach}, elevons ${el}, flap ${bf}`);
  return r;
};
const has = (mach: number, el: number, bf: number) => runs.some((x) => x.mach === mach && x.el === el && x.bf === bf);
const lerp = (a: P, b: P, t: number) => a.map((x, i) => x + (b[i]! - x) * t) as P;
/** A run at an incidence: straight between its points; before the first, on along its slope or held; past the last, held. */
function at(r: Run, a: number, slope = false): P {
  const n = r.a.length;
  let i = 0;
  while (i < n - 2 && a > r.a[i + 1]!) i++;
  let t = (a - r.a[i]!) / (r.a[i + 1]! - r.a[i]!);
  if (!slope || a > r.a[n - 1]!) t = Math.min(Math.max(t, 0), 1);
  return lerp(r.v[i]!, r.v[i + 1]!, t);
}
const add = (a: P, b: P, k = 1) => a.map((x, i) => x + k * b[i]!) as P;
/** what one run adds to another at an incidence, read where both were measured */
function diff(r: Run, from: Run, a: number): P {
  const x = Math.min(Math.max(a, r.a[0]!, from.a[0]!), r.a.at(-1)!, from.a.at(-1)!);
  return add(at(r, x), at(from, x), -1);
}

export const MACH = [0.35, 0.6, 0.8, 0.9, 0.98, 1.2, 1.6, 2, 2.5, 3, 3.5, 6, 8, 10];
/** the incidences: −5° to 50°, every 2.5° for the bare craft, every 5° for the surfaces */
const A_BASE = Array.from({ length: 23 }, (_, i) => -5 + 2.5 * i);
const A_SURF = Array.from({ length: 12 }, (_, i) => -5 + 5 * i);
const EL = [-30, -20, -10, 0, 15];
const BF = [-11.7, 16.3];

/** What 55° of speed brake adds (CN, CA, Cm) — OA25 pages 561–569 against 0° and 25°, OA53B page 619; the wake hides it as Mach grows. */
const SB55: P[] = [
  [-0.029, 0.0332, 0.03],
  [-0.025, 0.0341, 0.032],
  [-0.03, 0.0335, 0.035],
  [-0.029, 0.0329, 0.036],
  [-0.01, 0.03, 0.025],
  [-0.018, 0.0278, 0.034],
  [-0.006, 0.0177, 0.03],
  [0, 0.0133, 0.023],
  [0, 0.01, 0.017],
  [0, 0.0075, 0.012],
  [0, 0.0055, 0.009],
  [0, 0.002, 0.003],
  [0, 0.001, 0.001],
  [0, 0, 0],
];
/** a speed brake's share of its 55° effect: its plates' frontal width to the power the runs at 25° and 55° give */
const share = (deg: number) => (Math.sin((deg * D) / 2) / Math.sin(27.5 * D)) ** 1.66;

const POWER = [0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.9, 1.1, 1.3, 1.5, 1.6, 1.7, 1.7, 1.7];
const m6 = run(6, 0, 0),
  m8 = run(8, 0, 0);
const base = MACH.map((M, k) => {
  const r = run(M, 0, 0);
  const sb = add([0, 0, 0], SB55[k]!, share(M <= 1.2 ? 24.92 : 55));
  const first = r.a[0]!,
    last = r.a.at(-1)!;
  return A_BASE.map((a): P => {
    let p: P;
    if (a > last) {
      const e = r.v.at(-1)!;
      const cm = M < 6 ? at(m6, Math.max(a, 15.8))[2] - at(m6, Math.max(last, 15.8))[2] : (e[2] - at(r, last - 5)[2]) * ((a - last) / 5);
      p = [e[0] * (Math.sin(a * D) / Math.sin(last * D)) ** POWER[k]!, e[1], e[2] + cm];
    } else if (M >= 6 && M !== 8 && a < first) {
      const l = at(m8, a, true),
        j = at(m8, first),
        e = r.v[0]!;
      p = [(l[0] * e[0]) / j[0], l[1] + e[1] - j[1], l[2] + e[2] - j[2]];
    } else p = at(r, a, true);
    return add(p, sb, -1);
  });
});

/** the body flap's effect at one of BF's two angles */
function flap(M: number, k: number, j: number, a: number): P {
  if (M <= 1.2) {
    const [bf, scale] = j === 0 ? [-20.7, 11.7 / 20.7] : [10.3, 16.3 / 10.3];
    return diff(run(M, 0, bf), run(M, 0, 0), a).map((x) => x * scale) as P;
  }
  // (known by its moment alone: its lift from its arm, 0.95 chord behind the reference)
  const byMoment = (cm: number): P => [-cm / 0.95, (-0.1 * cm) / 0.95, cm];
  if (M >= 6) {
    if (j === 1 && M === 10) return flap(6, MACH.indexOf(6), 1, a).map((x) => 1.5 * x) as P;
    return diff(run(M, 0, BF[j]!), run(M, 0, 0), a);
  }
  if (j === 0) return byMoment(M <= 2 ? 0.007 : 0.005);
  if (M <= 2) return byMoment(diff(run(M, 0, 16.3), run(M, 0, 0), a)[2]);
  return lerp(flap(2, MACH.indexOf(2), 1, a), flap(6, MACH.indexOf(6), 1, a), (M - 2) / 4);
}
const flaps = MACH.map((M, k) => BF.map((_, j) => A_SURF.map((a) => flap(M, k, j, a))));

/** what the elevons add at one of EL's angles */
function elevon(M: number, k: number, e: number, a: number): P {
  if (e === 0) return [0, 0, 0];
  const d = (el: number, bf: number) => diff(run(M, el, bf), run(M, 0, bf), a);
  if (M <= 1.2) return d(e, e > 0 ? 10.3 : -20.7);
  if (M === 10) return elevon(8, MACH.indexOf(8), e, a);
  if (M >= 6) {
    if (e > 0) return d(10, 0).map((x) => 1.6 * x) as P;
    return d(Math.max(e, -20), -11.7);
  }
  if (!has(M, -20, -11.7)) return elevon(3, MACH.indexOf(3), e, a);
  // (their body flap was 11.7° up, the craft's own run had it neutral)
  const s = (el: number) => add(diff(run(M, el, -11.7), run(M, 0, 0), a), flap(M, k, 0, a), -1);
  if (e > 0) return s(15);
  const w = M <= 2 ? 1.35 : 1.2;
  return s(-20).map((x) => x * (e === -30 ? w : e === -20 ? 1 : 0.55)) as P;
}
const elevons = MACH.map((M, k) => EL.map((e) => A_SURF.map((a) => elevon(M, k, e, a))));

const ints = (v: P[]) => v.flatMap((p) => p.map((x) => Math.round(x * 1e4)));
const rows = (v: P[][]) => v.map((p) => `  ${ints(p).join(",")},`).join("\n");
const out = `// GENERATED by scripts/build-shuttle-aero.ts from NASA's wind-tunnel listings of the orbiter 140A/B (public domain:
// scripts/shuttle/wind-tunnel.txt) — do not edit. (CN, CA, Cm) × 10⁴ in body axes, Cm about 65 % of the body's length.
export const MACH = [${MACH.join(", ")}];
/** the first incidence [deg] and its steps: the bare craft's, the surfaces' */
export const A0 = ${A_BASE[0]};
export const DA_BASE = 2.5;
export const DA_SURF = 5;
export const N_BASE = ${A_BASE.length};
export const N_SURF = ${A_SURF.length};
/** the elevons' and the body flap's angles [deg, trailing edge down > 0] */
export const EL = [${EL.join(", ")}];
export const BF = [${BF.join(", ")}];
/** what 55° of speed brake adds, by Mach */
// biome-ignore format: a table
export const SB55 = [${SB55.map((p) => ints([p]).join(",")).join(", ")}];
/** by Mach, incidence: the craft bare */
// biome-ignore format: a table
export const BASE = [
${rows(base)}
];
/** by Mach, elevons' angle, incidence: what they add */
// biome-ignore format: a table
export const ELEVONS = [
${elevons.map(rows).join("\n")}
];
/** by Mach, body flap's angle, incidence: what it adds */
// biome-ignore format: a table
export const FLAP = [
${flaps.map(rows).join("\n")}
];
`;
await Bun.write(`${ROOT}/src/shuttle/aero-data.ts`, out);
if (process.argv.includes("--print")) {
  const s = (p: P) => p.map((x) => x.toFixed(3).padStart(7)).join("");
  for (const [k, M] of MACH.entries()) {
    console.log(`Mach ${M}`);
    for (let i = 0; i < A_SURF.length; i++)
      console.log(
        String(A_SURF[i]).padStart(4),
        s(base[k]![2 * i]!),
        "| el",
        EL.map((_, e) => s(elevons[k]![e]![i]!).slice(14) + s(elevons[k]![e]![i]!).slice(0, 7)).join(" "),
        "| bf",
        BF.map((_, j) => s(flaps[k]![j]![i]!)).join(" "),
      );
  }
}
