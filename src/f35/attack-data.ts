// The PCD's ATK page's data (docs/PLAN-GUERRE-AAA.md W13d): the air-to-ground attack read off the fight — the aim (the
// lock on a ground unit, the EOTS's designated point, else the unguided fall point), the bomb's solution released now and
// its reach along the line to the aim (game/attack.ts), the ground units briefed, the bombs falling and their time to go,
// the craters. Asked only while the page is shown, at most twice a second (its falls cost a millisecond or two).

import type { CameraController } from "../controls";
import { jdamFall, jdamReach } from "../game/attack";
import { AAA, fallPoint, guideBomb, isGround, MISSILES } from "../game/combat";
import type { PcdAttack } from "./pcd";

type V3 = [number, number, number];

const D = Math.PI / 180;
/** the fight's frame's sphere (controller/combat.ts: its east and north from its anchor — the EOTS's point taken there alike) */
const R = 6_371_008.8;
/** the solution asked again after [ms] */
const EVERY = 500;

let kept: { at: number; key: string; v: PcdAttack | null } | null = null;

/** The ATK page's data now (null: no fight — nothing to bomb). */
export function attackData(c: CameraController): PcdAttack | null {
  const C = c.combat;
  const P = C?.last;
  if (!C || !P) return null;
  const now = performance.now();
  const W = C.world;
  const key = `${W.lock}|${c.eotsPoint?.lat}|${c.eotsPoint?.lon}|${C.weapon}`;
  if (kept && kept.key === key && now - kept.at < EVERY) return kept.v;
  const gz = (e: number, n: number) => W.groundZ(e, n);
  const psi = Math.atan2(P.fwd[0], P.fwd[1]);
  const cs = Math.cos(psi),
    sn = Math.sin(psi);
  const A = C.def.anchor;
  // (heading up from the craft, and its place on the Earth — the fight's frame's own mapping, controller/combat.ts groundAt: the page draws
  // it over the relief and the airfields, both WGS84)
  const geo = (e: number, n: number) => ({ lat: A.lat + n / (D * R), lon: A.lon + e / (D * R * Math.cos(A.lat * D)) });
  const hu = (p: readonly number[]) => {
    const e = p[0]! - P.p[0],
      n = p[1]! - P.p[1];
    return { x: e * cs - n * sn, y: e * sn + n * cs, ...geo(p[0]!, p[1]!) };
  };
  // (the aim: the lock if a ground unit or a ship, else the EOTS's point, else where a bomb would fall unguided)
  const q = W.target(W.lock);
  const pt = c.eotsPoint;
  let aim: { src: "lock" | "eots" | "ccip"; name: string; p: V3 } | null = null;
  if (q?.alive && (isGround(q) || q.kind === "ship")) aim = { src: "lock", name: q.name, p: [q.p[0], q.p[1], q.p[2]] };
  else if (pt) {
    const e = (pt.lon - A.lon) * D * R * Math.cos(A.lat * D),
      n = (pt.lat - A.lat) * D * R;
    aim = { src: "eots", name: "EOTS PT", p: [e, n, gz(e, n)] };
  }
  const fall = fallPoint(P, gz);
  const has = W.stores.jdam > 0;
  const sol = aim && has ? jdamFall(P, aim.p, gz) : null;
  const reach = aim && has ? jdamReach(P, aim.p, gz) : null;
  const ar = aim ? Math.hypot(aim.p[0] - P.p[0], aim.p[1] - P.p[1]) : 0;
  const v: PcdAttack = {
    weapon: C.weapon,
    live: C.status === "run",
    stores: { jdam: W.stores.jdam, jsm: W.stores.jsm },
    aim: aim
      ? {
          src: aim.src,
          name: aim.name,
          ...hu(aim.p),
          range: ar,
          brg: (Math.atan2(aim.p[0] - P.p[0], aim.p[1] - P.p[1]) + 2 * Math.PI) % (2 * Math.PI),
          dz: aim.p[2] - P.p[2],
        }
      : null,
    fall: has ? { ...hu(fall), range: Math.hypot(fall[0] - P.p[0], fall[1] - P.p[1]) } : null,
    sol: sol ? { tof: sol.tof, miss: sol.miss, inReach: sol.inReach } : null,
    reach,
    targets: W.targets
      .filter((t) => (isGround(t) || t.kind === "ship") && !t.friendly && !t.hidden && (t.alive || W.t - t.diedAt < 30))
      .map((t) => ({
        id: `cmb:${t.id}`,
        ...hu(t.p),
        name: t.name,
        kind: t.kind,
        alive: t.alive,
        locked: t.id === W.lock,
        // (what it can shoot us from: a site's missile, a gun's rounds)
        reach: !t.alive ? 0 : t.kind === "sam" || (t.kind === "ship" && t.site) ? MISSILES.sam.rMax : t.kind === "aaa" ? AAA.reach : 0,
      }))
      .slice(0, 80),
    // (the convoys' roads: each once, a point each 150 m at most)
    roads: (() => {
      const seen = new Set<unknown>();
      const out: { lat: number; lon: number }[][] = [];
      for (const t of W.targets) {
        const pts = t.drive?.pts;
        if (!pts || seen.has(pts) || out.length >= 8) continue;
        seen.add(pts);
        const k = Math.max(1, Math.ceil(pts.length / 400));
        out.push(pts.filter((_, i) => i % k === 0 || i === pts.length - 1).map(([e, n]) => geo(e, n)));
      }
      return out;
    })(),
    // (the bombs falling: their time to go, flown on from where each is — one fall each)
    bombs: W.bombs
      .filter((b) => b.alive)
      .map((b) => {
        const s = { p: [...b.p] as V3, v: [...b.v] as V3, aim: b.aim };
        let t = 0;
        for (; t < 150 && s.p[2] > Math.max(gz(s.p[0], s.p[1]), b.aim[2]); t += 0.2) guideBomb(s, 0.2);
        const a = hu(b.aim);
        return { ...hu(b.p), tti: t, ax: a.x, ay: a.y };
      }),
    craters: W.craters.slice(-20).map((k) => ({ ...hu(k.p), age: W.t - k.t })),
  };
  kept = { at: now, key, v };
  return v;
}

/** (tests) the solution kept forgotten */
export function attackDataReset() {
  kept = null;
}
