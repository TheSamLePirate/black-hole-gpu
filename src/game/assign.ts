// The targets shared out among a team (docs/PLAN-GUERRE-AAA.md W13e — Sam, 2 Dec 2026: « sélectionner des cibles et les assigner aux
// membres de l'équipe, IA ou réseau »): a target each, the nearest first, the threats (a SAM site, a gun, a fighter) weighed nearer — none
// given twice while one is left. Pure: places in one local frame (east, north, up [m]).

type V3 = readonly [number, number, number] | readonly number[];

export interface AssignMember {
  id: string;
  p: V3;
  /** what it can attack: the air, the ground (a ship counts as ground), both */
  can: "air" | "ground" | "both";
}
export interface AssignTarget {
  id: string;
  p: V3;
  air: boolean;
  /** a threat to the team (a SAM site, a gun, a fighter): weighed as if half as far */
  threat: boolean;
}

/** Each member its target (member id → target id): the closest pair first, each target once while some are left; a member nothing it can
 *  attack gets none. Those in `keep` (already given) are kept and counted as taken. */
export function autoAssign(members: AssignMember[], targets: AssignTarget[], keep: Map<string, string> = new Map()): Map<string, string> {
  const out = new Map(keep);
  const taken = new Map<string, number>();
  for (const t of keep.values()) taken.set(t, (taken.get(t) ?? 0) + 1);
  const free = members.filter((m) => !out.has(m.id));
  const fits = (m: AssignMember, t: AssignTarget) => m.can === "both" || (m.can === "air") === t.air;
  while (free.length) {
    let best: { i: number; t: AssignTarget; cost: number } | null = null;
    free.forEach((m, i) => {
      for (const t of targets) {
        if (!fits(m, t)) continue;
        const d = Math.hypot(t.p[0]! - m.p[0]!, t.p[1]! - m.p[1]!, t.p[2]! - m.p[2]!);
        // (a target already given: only once all are — then the least given)
        const cost = d * (t.threat ? 0.5 : 1) + (taken.get(t.id) ?? 0) * 1e9;
        if (!best || cost < best.cost) best = { i, t, cost };
      }
    });
    if (!best) break;
    const b = best as { i: number; t: AssignTarget };
    out.set(free[b.i]!.id, b.t.id);
    taken.set(b.t.id, (taken.get(b.t.id) ?? 0) + 1);
    free.splice(b.i, 1);
  }
  return out;
}
