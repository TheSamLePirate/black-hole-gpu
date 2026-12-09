import { describe, expect, test } from "bun:test";
import { bankAccel, FORM, type FormSlot, formationBank, formationStep } from "../../src/game/formation";
import { FORMATION_IDS, formationSlot, SPACINGS } from "../../src/game/formations";
import { JET } from "../../src/game/jet";

// The formation law over the REAL code (docs/PLAN-VERIFICATION-REELLE.md V7): game/formation.ts formationStep — what the wingmen,
// the interception (game/intercept.ts) and the refuelling's approach (controller/aar.ts) fly — in a closed loop on a plane of
// points (tests/formation.test.ts's: its bank reached over half a second, its flight path over a second, its speed by an
// autothrottle's ±3 m/s², in a wind). Not one case: every place of every formation at every spacing (8 shapes × 3 places × 3
// spacings), joined from eight bearings, near and far, above and below, behind a leader flying straight or turning at 25°. The
// invariants a pilot flying beside them relies on:
//   FORM-1  the law's orders stay within the airframe's: bank ≤ 45°, flight path ≤ the jet's, speed ≥ 60 m/s, the brake 0…1,
//           the integrators wound no farther than their limit; nothing non-finite;
//   FORM-2  never touching the leader: the two airframes' boxes (an F-35's span, length and height, a metre's margin) never
//           overlap once clear of the start;
//   FORM-3  the slot reached: within 5 m once there was time (two minutes, more for a far slot), a close one's within 0.5 m;
//           a close formation's slot held
//           within 25 m (+10 % of its distance) through his 180° turn; every slot back within 5 m after it.
// (FORM-2 has a dated baseline: KNOWN_CROSSINGS below — a defect of the law found here, held as a ratchet.)

const R = 1e10;
const D = Math.PI / 180;
const G = 9.81;
const DT = 1 / 30;

interface Plane {
  x: number;
  y: number;
  z: number;
  psi: number;
  V: number;
  phi: number;
  gam: number;
  acc: number;
}
const wind = [6, -4];
const vel = (P: Plane) => [
  P.V * Math.cos(P.gam) * Math.sin(P.psi) + wind[0]!,
  P.V * Math.cos(P.gam) * Math.cos(P.psi) + wind[1]!,
  P.V * Math.sin(P.gam),
];
const pos = (P: Plane) => [P.x, P.y, R + P.z];
/** A craft's own steady errors (the wingman's: heavier, its engine a little weaker, its trim off — what the game's AiJet has
 *  and the integrators are for; 9 Dec 2026: without them the law's integrators were never needed here, two mutants survived) */
interface Bias {
  acc: number;
  gam: number;
}
const WING_BIAS: Bias = { acc: -0.15, gam: 0 };
function fly(P: Plane, bank: number, gamma: number, spd: number, dt: number, bias?: Bias) {
  P.phi += (bank - P.phi) * Math.min(1, dt / 0.5);
  P.gam += (gamma + (bias?.gam ?? 0) - P.gam) * Math.min(1, dt / 1);
  const want = Math.min(3, Math.max(-3, 0.25 * (spd - P.V))) + (bias?.acc ?? 0);
  P.acc += (want - P.acc) * Math.min(1, dt / 0.6);
  P.V += P.acc * dt;
  P.psi += ((G * Math.tan(P.phi)) / P.V) * dt;
  const v = vel(P);
  P.x += v[0]! * dt;
  P.y += v[1]! * dt;
  P.z += v[2]! * dt;
}

type Plan = "straight" | "turn" | "cross" | "drift" | "stack";
interface Case {
  slot: FormSlot;
  name: string;
  bearing: number;
  dist: number;
  dz: number;
  plan: Plan;
}

let STEP: typeof formationStep = formationStep;

/** One flight: the violations it shows (FORM-1..3). */
function flyCase(c: Case): { id: string; why: string }[] {
  const v: { id: string; why: string }[] = [];
  const L: Plane = { x: 0, y: 0, z: 3000, psi: 90 * D, V: 220, phi: 0, gam: 0, acc: 0 };
  // (the start: `dist` m from the leader on a bearing from his tail, `dz` above or below, heading his way give or take 10°)
  const b = (90 + 180 + c.bearing) * D;
  const W: Plane = {
    x: c.dist * Math.sin(b),
    y: c.dist * Math.cos(b),
    z: 3000 + c.dz,
    // (a drift: 0.5° toward him — 1.9 m/s; on his right, a heading north of east —; a crossing: level and parallel; else 10° his way)
    psi:
      (90 + (c.plan === "drift" ? (c.bearing < 0 ? -0.5 : 0.5) : c.plan === "cross" || c.plan === "stack" ? 0 : c.bearing > 0 ? -10 : 10)) *
      D,
    V: 220,
    phi: 0,
    gam: 0,
    acc: 0,
  };
  const mem = { iA: 0, iU: 0 };
  // (a tactical slot — a line abreast, a spread, a trail: hundreds of metres to 1.5 km off — takes longer to reach, and swings
  // farther in his turn: the time and the turn's tolerance grow with the slot's distance)
  const far = Math.hypot(c.slot.right, c.slot.back, c.slot.up);
  const T = (c.plan === "straight" ? 120 : 160) + (c.dist + far) / 15;
  const turnTol = 25 + 0.1 * far;
  const turn = (t: number) => (c.plan === "turn" && t > 60 && t < 60 + 36.6 ? 25 * D : 0); // (180° at 25°)
  let vPrev = vel(L);
  let worstTurn = 0;
  let nearest = Number.POSITIVE_INFINITY;
  let nearestCentre = Number.POSITIVE_INFINITY;
  let last = Number.POSITIVE_INFINITY;
  const axis = Math.abs(c.slot.right) < FORM.keepOut;
  let side0 = 0;
  for (let k = 0; k * DT < T; k++) {
    const t = k * DT;
    fly(L, turn(t), 0, 220, DT);
    const vL = vel(L);
    const aL = [0, 1, 2].map((i) => (vL[i]! - vPrev[i]!) / DT);
    vPrev = vL;
    const rf = [Math.cos(L.psi), -Math.sin(L.psi), 0];
    const top = [Math.sin(L.phi) * rf[0]!, Math.sin(L.phi) * rf[1]!, Math.cos(L.phi)];
    const wing = [Math.cos(L.phi) * rf[0]!, Math.cos(L.phi) * rf[1]!, -Math.sin(L.phi)];
    const aLat = bankAccel(formationBank(pos(L), top, wing));
    const o = STEP({ p: pos(W), v: vel(W) }, W.V, { p: pos(L), v: vL, a: aL, aLat }, c.slot, mem, DT);
    // FORM-1
    const bad =
      ![o.bank, o.gamma, o.spd, o.brake, o.dist, mem.iA, mem.iU].every(Number.isFinite) ||
      Math.abs(o.bank) > FORM.bankMax + 1e-9 ||
      Math.abs(o.gamma) > JET.gammaMax + 1e-9 ||
      o.spd < 60 ||
      // (the speed asked within what the engine gives in a second — the autothrottle's target, JET.accMax over its gain)
      Math.abs(o.spd - Math.max(60, W.V)) > JET.accMax / JET.spdGain + 1e-6 ||
      o.brake < 0 ||
      o.brake > 1 ||
      Math.abs(mem.iA) > FORM.iMax + 1e-9 ||
      Math.abs(mem.iU) > FORM.iMax + 1e-9;
    if (bad && !v.some((x) => x.id === "FORM-1:BOUNDED"))
      v.push({
        id: "FORM-1:BOUNDED",
        why: `t ${t.toFixed(1)} s: bank ${(o.bank / D).toFixed(1)}°, γ ${(o.gamma / D).toFixed(1)}°, spd ${o.spd.toFixed(0)}, brake ${o.brake.toFixed(2)}, i ${mem.iA.toFixed(1)}/${mem.iU.toFixed(1)}`,
      });
    fly(W, o.bank, o.gamma, o.spd, DT, WING_BIAS);
    // (the two airframes' boxes, in the leader's frame — an F-35's span 10.7 m, length 15.7 m, height 4.4 m —: how far from
    // touching, the largest of the three gaps; < 0 the boxes cross)
    const dx = W.x - L.x;
    const dy = W.y - L.y;
    const along = dx * Math.sin(L.psi) + dy * Math.cos(L.psi);
    const across = dx * Math.cos(L.psi) - dy * Math.sin(L.psi);
    const gap = Math.max(Math.abs(across) - 10.7, Math.abs(along) - 15.7, Math.abs(W.z - L.z) - 4.4);
    if (t > 2) nearest = Math.min(nearest, gap);
    // (within his wings' reach as the law itself bounds it — FORM.keepOut across, keepAlong along, keepUp up)
    if (t > 2 && Math.abs(across) < FORM.keepOut && Math.abs(along) < FORM.keepAlong && Math.abs(W.z - L.z) < FORM.keepUp)
      nearestCentre = Math.min(nearestCentre, Math.abs(across));
    // FORM-4 (a slot on his axis joined from ahead of it: slid out on the side we are, never across his track while ahead of it)
    if (axis && along > -c.slot.back + 10 && Math.abs(along) < FORM.keepAlong && Math.abs(across) > 2) {
      const sd = Math.sign(across);
      if (side0 === 0) side0 = sd;
      else if (sd !== side0 && !v.some((x) => x.id === "FORM-4:SIDE"))
        v.push({
          id: "FORM-4:SIDE",
          why: `t ${t.toFixed(1)} s: across his track to ${across.toFixed(1)} m, ${(along + c.slot.back).toFixed(0)} m ahead of the slot`,
        });
    }
    if (turn(t)) worstTurn = Math.max(worstTurn, o.dist);
    if (t >= T - 1) last = Math.min(last, o.dist);
  }
  // FORM-2
  if (nearest < 0) v.push({ id: "FORM-2:CLEAR", why: `the airframes overlap by ${(-nearest).toFixed(1)} m` });
  // FORM-3
  // (a crossing — abreast on his other side, 30 m off —: across behind him, never within his wings' reach, the law's own box)
  if (c.plan === "cross" && Number.isFinite(nearestCentre))
    v.push({ id: "FORM-2:CLEAR", why: `crossing within his wings' reach, ${nearestCentre.toFixed(1)} m across` });
  // (a close formation's slot held to half a metre — its steady errors integrated away —; any slot within 5 m)
  // (measured 8 Dec 2026: every close slot held under 0.2 m — its integrators take the wind's and the loops' steady errors away)
  // (9 Dec 2026: half a metre let the law without its integrators pass — two mutants survived; 0.25 m, the measure still under it)
  const tol = far <= 150 && c.plan !== "turn" ? 0.25 : 5;
  if (last > tol) v.push({ id: "FORM-3:REACHED", why: `${last.toFixed(1)} m from the slot at the end (tolerance ${tol} m)` });
  // (held through the turn: the close formations' places only — a tactical one 300 m to 3 km off cannot keep up through a 25°
  // turn, its outside place needing 25 to 60 m/s more; a real flight re-forms after it, which the end's « reached » judges)
  if (c.plan === "turn" && far <= 150 && worstTurn > turnTol)
    v.push({ id: "FORM-3:REACHED", why: `${worstTurn.toFixed(1)} m off in the turn (tolerance ${turnTol.toFixed(0)} m)` });
  return v;
}

function cases(): Case[] {
  const out: Case[] = [];
  for (const id of FORMATION_IDS)
    for (const place of [2, 3, 4])
      for (const sp of SPACINGS) {
        const slot = formationSlot(id, place, sp);
        for (const bearing of [-135, -90, -45, 0, 45, 90, 135, 180])
          for (const dist of [300, 1500])
            for (const dz of [-300, 300])
              out.push({
                slot,
                name: `${id}/${place}/${sp}`,
                bearing,
                dist,
                dz,
                plan: bearing % 90 === 0 && dist === 300 ? "turn" : "straight",
              });
        // (a crossing: abreast 30 m off on the other side of a slot clear of his wings — bearing +90 his left, −90 his right)
        if (Math.abs(slot.right) >= FORM.keepOut)
          out.push({ slot, name: `${id}/${place}/${sp}`, bearing: slot.right > 0 ? 90 : -90, dist: 30, dz: 0, plan: "cross" });
        // (a drift: 11.5 m abreast on his slot's side — just outside his wingtip — drifting toward him: pushed out of his reach)
        if (Math.abs(slot.right) >= FORM.keepOut)
          out.push({ slot, name: `${id}/${place}/${sp}`, bearing: slot.right > 0 ? -90 : 90, dist: 11.5, dz: 0, plan: "drift" });
        // (a stack: a slot on his axis joined from right over or under him, 40 m, level and parallel — 9 Dec 2026: the rejoin
        // slides out to the side while ahead of the slot, never back down through his airframe)
        if (Math.abs(slot.right) < FORM.keepOut)
          for (const dz of [-40, 40]) out.push({ slot, name: `${id}/${place}/${sp}`, bearing: 0, dist: 0, dz, plan: "stack" });
      }
  return out;
}

/** The law's edges, once each: a craft nearly stopped, a leader climbing fast, both still — every output bounded, finite. */
function edges(): { id: string; why: string }[] {
  const v: { id: string; why: string }[] = [];
  const slot = formationSlot("fingertip", 2, "normal");
  const L = { p: [0, 0, R + 3000], v: [220, 0, 0] };
  for (const V of [0, 5, 29])
    for (const climb of [0, 40, -40])
      for (const off of [0, 50, 2000]) {
        const o = STEP(
          { p: [-off, off / 2, R + 3000 - off / 4], v: [V, 0, 0] },
          V,
          { ...L, v: [220, 0, climb] },
          slot,
          { iA: 0, iU: 0 },
          DT,
        );
        const bad =
          ![o.bank, o.gamma, o.spd, o.brake].every(Number.isFinite) ||
          Math.abs(o.gamma) > JET.gammaMax + 1e-9 ||
          Math.abs(o.bank) > FORM.bankMax + 1e-9;
        if (bad) v.push({ id: "FORM-1:BOUNDED", why: `V ${V}, climb ${climb}, off ${off}: bank ${o.bank}, γ ${o.gamma}, spd ${o.spd}` });
      }
  return v;
}

/** Known, dated (8 Dec 2026, V7): the fourth place of the vic and the diamond — right behind and a few metres under him —,
 *  rejoined from ahead or above, or through his turn: the boxes crossed by up to 2.4 m, 11 cases. 9 Dec 2026 (V7, fifth lot): a
 *  slot on his axis joined from ahead of it is slid back on the side we are, in on his axis only once behind it — 8 cases gone,
 *  none new. Left: the diamond's tight slot (24 m back, 4.5 m under) overshot by ~8 m from behind, and the lateral loop too slow
 *  to clear it (an approach from below and a predicted overshoot tried: both worse). Held as a ratchet: these cases may stop
 *  crossing, none other may start. */
const KNOWN_CROSSINGS = new Set([
  "diamond/4/tight 0 300 below turn",
  "diamond/4/tight 0 300 above turn",
  "diamond/4/tight 45 300 below straight",
]);
const caseKey = (c: Case) => `${c.name} ${c.bearing} ${c.dist} ${c.dz > 0 ? "above" : "below"} ${c.plan}`;

const run = (all: Case[], baseline = false) => {
  const v: string[] = [];
  const by = new Map<string, number>();
  const groups = new Map<string, number>();
  for (const c of all)
    for (const x of flyCase(c)) {
      if (baseline && x.id === "FORM-2:CLEAR" && KNOWN_CROSSINGS.has(caseKey(c))) continue;
      by.set(x.id, (by.get(x.id) ?? 0) + 1);
      if (v.length < 12) v.push(`${x.id} ${c.name} from ${c.bearing}° ${c.dist} m ${c.dz > 0 ? "above" : "below"}, ${c.plan}: ${x.why}`);
      // (grouped too: which invariant, which formation's place, from where)
      const g = `${x.id} ${c.name.replace(/\/(tight|normal|wide)$/, "")} from ${c.bearing}°`;
      groups.set(g, (groups.get(g) ?? 0) + 1);
    }
  return { v, by, groups };
};

describe("the formation law, explored in a closed loop on the real formationStep", () => {
  test("every place of every formation, joined from every side: bounded, clear of the leader, reached", () => {
    const all = cases();
    const t0 = performance.now();
    const { v, by, groups } = run(all, true);
    for (const x of edges()) v.push(`${x.id} (an edge) ${x.why}`);
    for (const [g, n] of [...groups].sort()) console.log(`  · ${g} ×${n}`);
    console.log(
      `  ${all.length} flights, ${Math.round(performance.now() - t0)} ms; ${[...by].map(([k, n]) => `${k} ×${n}`).join(", ") || "0 violation"}`,
    );
    for (const x of v) console.log(`  ✗ ${x}`);
    expect(v).toEqual([]);
  }, 300_000);

  test("every place on his axis, from 40 m over him ahead of it: the rejoin keeps its height, the refuelling's approach does not (keepHeight)", () => {
    // (the refuelling flies formationStep to the basket — controller/aar.ts, keepHeight off —: its slot's height asked as is; 9 Dec
    // 2026, the rejoin's height kept there too left the jet short of the hose, check:explore's AARL-4)
    const slot = formationSlot("vic", 4, "normal");
    const L = { p: [0, 0, R + 3000], v: [220, 0, 0] };
    const o = { p: [10, 0, R + 3040], v: [220, 0, 0] };
    const kept = formationStep(o, 220, L, slot, { iA: 0, iU: 0 }, DT);
    const flown = formationStep(o, 220, L, slot, { iA: 0, iU: 0 }, DT, { keepHeight: false });
    expect(Math.abs(kept.gamma)).toBeLessThan(0.2 * D);
    expect(flown.gamma).toBeLessThan(-1 * D);
  });

  test("positive witness: the keep-out taken away, or the bank unbounded, is caught (FORM-2, FORM-1)", () => {
    const some = cases().filter((c) => c.name.startsWith("fingertip/2/") || c.name.startsWith("echelonL/2/tight"));
    try {
      // (no keep-out: the formation law cut in across his wings — the leader read as if 1 km behind him for the push)
      STEP = (o, V, L, slot, mem, dt, k) => formationStep(o, V, L, { ...slot, right: slot.right > 0 ? 2 : -2, back: 0 }, mem, dt, k);
      expect(run(some).by.get("FORM-2:CLEAR") ?? 0).toBeGreaterThan(0);
      STEP = (o, V, L, slot, mem, dt, k) => {
        const r = formationStep(o, V, L, slot, mem, dt, k);
        return { ...r, bank: r.bank * 1.5 };
      };
      expect(run(some.slice(0, 8)).by.get("FORM-1:BOUNDED") ?? 0).toBeGreaterThan(0);
    } finally {
      STEP = formationStep;
    }
  }, 300_000);
});
