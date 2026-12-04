// The others drawn between two kept frames (u: 0 … 1) — the replay's tape (S3) and the Studio's recordings (PLAN-RENDU-VIDEO-AAA RV7):
// each paired with its own in the second — the traffic by its feed's id, the rest (a fight's aircraft, the wingmen, the missiles: no id of
// their own) with the nearest of the same mesh within 1 km —, their places and axes interpolated (the axes' lengths kept: the traffic's
// carry its size); one without its pair as the first frame has it. It took the first frame whole when the list changed at all — a missile
// fired, an airliner come into range —: every other stood still a frame, a step in the film's others (Sam, 4 Dec 2026: « assure-toi que
// ça marche avec le jeu en réseau, les avions de ligne réels, les combats »). Moved out of main.ts with that change.

import type { Renderer } from "../renderer";

type Others = Renderer["combatOthers"];
type V3 = [number, number, number];

/** the farthest an other moves between two kept frames and is still taken as the same [m] */
export const OTHERS_PAIR_M = 1000;

const lerp3 = (a: readonly number[], b: readonly number[], u: number): V3 => [
  a[0]! + (b[0]! - a[0]!) * u,
  a[1]! + (b[1]! - a[1]!) * u,
  a[2]! + (b[2]! - a[2]!) * u,
];
const unit3 = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!);

export function othersBetween(a: Others, b: Others, u: number): Others {
  if (u <= 0 || !b.length) return a;
  // (the pairs: the traffic by its id; the rest the nearest first over all — not in the list's order, nor by the same place in the list:
  // a missile fired comes first in the second frame, and the one in flight, taken by the first near enough, was drawn half-way to the
  // rail on the film frame between — 120 to 320 m off, studio-rv7-world, 4 Dec 2026)
  const pairOf = new Map<number, number>();
  const byUid = new Map<string, number>();
  b.forEach((y, k) => y.uid && byUid.set(y.uid, k));
  const near: { i: number; j: number; d: number }[] = [];
  a.forEach((x, i) => {
    if (x.uid) {
      const j = byUid.get(x.uid);
      if (j !== undefined && b[j]!.id === x.id && dist(x.rel, b[j]!.rel) < OTHERS_PAIR_M) pairOf.set(i, j);
      return;
    }
    b.forEach((y, j) => {
      if (y.uid || y.id !== x.id) return;
      const d = dist(x.rel, y.rel);
      if (d < OTHERS_PAIR_M) near.push({ i, j, d });
    });
  });
  near.sort((p, q) => p.d - q.d);
  const used = new Set<number>();
  for (const { i, j } of near)
    if (!pairOf.has(i) && !used.has(j)) {
      pairOf.set(i, j);
      used.add(j);
    }
  return a.map((x, k) => {
    const j = pairOf.get(k) ?? -1;
    if (j < 0) return x;
    const y = b[j]!;
    return {
      ...x,
      rel: lerp3(x.rel, y.rel, u),
      axes: [0, 1, 2].map((n) => {
        const v = unit3(lerp3(x.axes[n]!, y.axes[n]!, u)),
          l = Math.hypot(...x.axes[n]!);
        return [v[0] * l, v[1] * l, v[2] * l];
      }) as [V3, V3, V3],
    };
  });
}

/** The room's others between two frames (ui/netsession.ts's, kept by a recording): each by its slot — its places interpolated (rel, and X
 *  in the home frame), its axes the short way; one in a frame only as the first has it. */
export function netBetween(a: Renderer["netOthers"], b: Renderer["netOthers"] | undefined, u: number): Renderer["netOthers"] {
  if (u <= 0 || !b?.length) return a;
  const by = new Map(b.map((o) => [o.slot, o]));
  const ax = (p: readonly (readonly number[])[], q: readonly (readonly number[])[]) =>
    [0, 1, 2].map((k) => unit3(lerp3(p[k]!, q[k]!, u))) as [V3, V3, V3];
  return a.map((x) => {
    const y = by.get(x.slot);
    if (!y || y.side !== x.side || y.id !== x.id) return x;
    return { ...x, rel: lerp3(x.rel, y.rel, u), X: lerp3(x.X, y.X, u), axes: ax(x.axes, y.axes), axesHome: ax(x.axesHome, y.axesHome) };
  });
}

/** The real traffic's lights between two frames: the same lights in the same order — their places interpolated; else the first frame's. */
export function lampsBetween(a: Renderer["trafficLamps"], b: Renderer["trafficLamps"] | undefined, u: number): Renderer["trafficLamps"] {
  if (u <= 0 || !b || a.length !== b.length) return a;
  return a.map((l, k) => ({ ...l, at: lerp3(l.at, b[k]!.at, u) }));
}

/** What the scene drew of the others at the last frame (a measuring lever's: Studio.trace, __bh.studio.scene): the room's craft as the
 *  renderer placed them from the camera [m], the others (their mesh, the traffic's id, their place from the craft on the camera's axes),
 *  the traffic's lights drawn; the F-35 PCD's pages and the altitude it shows [m], the A320's slats, flaps and nose gear (0 … 1) as posed;
 *  the clouds' drift with the wind [m] and the ground's wetness; the runway's aid as the HUD reads it (its distance along the axis, across
 *  it, the height over it [m]). */
export function sceneOthers(
  r: Pick<Renderer, "netShipsCam" | "combatOthers" | "trafficLamps" | "a320Pose" | "weatherClocks">,
  pcd?: { pages: readonly string[]; pcdData: { alt?: number } | null } | null,
  runway?: { name: string; along: number; across: number; agl: number } | null,
) {
  const round = (v: readonly number[]) => v.map((x) => Math.round(x * 100) / 100);
  const P = r.a320Pose?.props;
  return {
    net: r.netShipsCam.map((s) => ({ slot: s.slot, at: round(s.at) })),
    others: r.combatOthers.map((o) => ({ id: o.id, ...(o.uid ? { uid: o.uid } : {}), rel: round(o.rel) })),
    lamps: r.trafficLamps.length,
    wx: (({ drift, wet }) => ({ drift: round(drift), wet: Math.round(wet * 1e4) / 1e4 }))(r.weatherClocks()),
    pcd: pcd ? { pages: pcd.pages.join(","), alt: pcd.pcdData?.alt ?? null } : null,
    a320: P
      ? {
          slats: Number(P["sim/multiplay/generic/float[11]"] ?? 0),
          flaps: Number(P["sim/multiplay/generic/float[12]"] ?? 0),
          gear: Number(P["gear/gear[0]/position-norm"] ?? 0),
        }
      : null,
    runway: runway
      ? {
          name: runway.name,
          along: Math.round(runway.along * 10) / 10,
          across: Math.round(runway.across * 10) / 10,
          agl: Math.round(runway.agl * 10) / 10,
        }
      : null,
  };
}
