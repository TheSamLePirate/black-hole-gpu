// Targets assigned to the team (docs/PLAN-GUERRE-AAA.md W13e — Sam, 2 Dec 2026: « sélectionner des cibles et les assigner aux membres de
// l'équipe, IA ou réseau »): the leader gives a target of his picture to a member — one of his AI F-35s (it goes after it: an aircraft by
// its fight's brain, a ground unit or a ship by a bomb run — controller/wingmen.ts), or another player of the room (sent to him: his
// picture's same target selected, said on his radio, shown on his screens — a player is told, never flown). One owner: this map, read by
// the PCD (TEAM, TSD, ATK), the wheel, TARS and the crew through the same calls.

import type { CameraController } from "../controls";
import { frameNow } from "../frameclock";
import { autoAssign } from "../game/assign";
import { tr } from "../i18n";
import type { PicTrack } from "../radar/picture";
import { unitsOf } from "../ui/unitsys";
import { memberName, typeOf } from "./wingmen";

/** A target given to a member: the member (« wng:2 » an AI wingman, « net:3 » a player), the target's track id, name, kind, place (WGS84,
 *  its height over the ellipsoid), when [ms, the flight's clock — frameclock.ts]. */
export interface Assignment {
  member: string;
  target: string;
  name: string;
  kind: string;
  lat: number;
  lon: number;
  h: number;
  at: number;
  /** (W14e) its time on target [s of the fight's clock]: the team's TOT plus its place in the sequence; none: as soon as it can */
  tot?: number;
}
/** What goes to a player over the room (null: his target let go). */
export interface AssignWire {
  target: string;
  name: string;
  kind: string;
  lat: number;
  lon: number;
  h: number;
}

/** A member of the team: an AI F-35 of the fleet or a player of the room (friends on our picture). */
export interface TeamMember {
  id: string;
  name: string;
  kind: "ai" | "net";
  type: string;
  alive: boolean;
  /** what it does (an AI's mode: form, attack…; a player: «  ») */
  mode: string;
  /** its place from us (east, north, up [m]; null: not on our picture) */
  r: readonly number[] | null;
  target: Assignment | null;
}

declare module "../controls" {
  interface CameraController {
    /** (W13e) the targets given to the team, by member */
    assigns?: Map<string, Assignment>;
    /** (W13e) the target a leader of the room gave us (his name, his slot), null: none */
    assignedToMe?: (Assignment & { by: string; slot: number }) | null;
    /** (W13e) how an assignment reaches a player (the room's — ui/netsession.ts) */
    assignSink?: ((slot: number, a: AssignWire | null) => void) | null;
    teamMembers: typeof teamMembers;
    assignTarget: typeof assignTarget;
    assignAuto: typeof assignAuto;
    assignClear: typeof assignClear;
    assignHeard: typeof assignHeard;
    /** (W14e) the team's time on target [s of the fight's clock], null: none planned */
    tot?: number | null;
    planTot: typeof planTot;
    memberEta: typeof memberEta;
  }
}

const rad = (c: CameraController, text: string) => {
  c.onPilotMessage?.(text);
  c.onRadio?.(text, "wingman");
};

/** A fight's target by its track id (« cmb:12 »), alive; null: none. */
function fightTarget(c: CameraController, id: string) {
  if (!id.startsWith("cmb:")) return null;
  const q = c.combat?.world.target(Number(id.slice(4)));
  return q?.alive ? q : null;
}

/** The team now: the AI F-35s of the fleet (an airliner attacks nothing), the friendly players of the room; each with its target — those
 *  destroyed or gone let go, an AI's moved on to another taken as its new one. */
function teamMembers(this: CameraController): TeamMember[] {
  const A = (this.assigns ??= new Map());
  const P = this.picture;
  const out: TeamMember[] = [];
  for (const w of this.wing?.list ?? []) {
    if (typeOf(w) !== "f35" || w.texaco) continue;
    const id = `wng:${w.k}`;
    let a = A.get(id) ?? null;
    // (its target down, or another taken since — the fight's brain moves on —: the map follows it)
    if (a && (!w.alive || !(w.mode === "attack" || w.mode === "engage") || w.target === null)) {
      A.delete(id);
      a = null;
    } else if (a && w.target !== null && a.target !== `cmb:${w.target}`) {
      const T = P?.byId.get(`cmb:${w.target}`);
      if (T) A.set(id, (a = { ...a, target: T.id, name: T.name, kind: T.kind, lat: T.lat, lon: T.lon, h: T.h, at: frameNow() }));
    }
    out.push({
      id,
      name: memberName(w),
      kind: "ai",
      type: "F-35",
      alive: w.alive,
      mode: w.mode,
      r: P?.byId.get(id)?.rt ?? null,
      target: a,
    });
  }
  for (const T of P?.tracks ?? []) {
    if (!T.id.startsWith("net:") || T.iff !== "friend" || T.side === "dead") continue;
    let a = A.get(T.id) ?? null;
    if (a && !P?.byId.has(a.target) && a.target.startsWith("cmb:")) {
      A.delete(T.id);
      a = null;
    }
    out.push({ id: T.id, name: T.name, kind: "net", type: T.type || "—", alive: true, mode: "", r: T.rt, target: a });
  }
  // (the targets of those gone: let go)
  for (const id of A.keys()) if (!out.some((m) => m.id === id)) A.delete(id);
  return out;
}

/**
 * A target given to a member (`target`: a track's id; undefined: the one selected on the screens, else the lock; null: its target let go).
 * An AI F-35: it goes after it (only a fight's target: an aircraft, a ground unit, a ship). A player: sent to him. What to say.
 */
function assignTarget(this: CameraController, member: string, target?: string | null): string {
  const team = this.teamMembers();
  const M = team.find((m) => m.id === member);
  if (!M) return tr({ fr: `${member} : pas dans l'équipe`, en: `${member}: not in the team` });
  if (target === null) return this.assignClear(member);
  const id = target ?? this.pictureSelected ?? this.radar.lock;
  if (!id) return tr({ fr: "Assigner : sélectionnez ou verrouillez une cible", en: "Assign: select or lock a target first" });
  const T: PicTrack | undefined = this.picture?.byId.get(id);
  if (!T) return tr({ fr: "Assigner : piste inconnue", en: "Assign: no such track" });
  if (T.iff === "friend" || T.side === "friend" || T.side === "player" || T.kind === "missile" || T.kind === "flare" || T.kind === "chaff")
    return tr({ fr: `${T.name} : pas une cible`, en: `${T.name}: not a target` });
  // (its TOT slot kept — W14e: a target changed, the time stays)
  const a: Assignment = {
    member,
    target: T.id,
    name: T.name,
    kind: T.kind,
    lat: T.lat,
    lon: T.lon,
    h: T.h,
    at: frameNow(),
    ...(this.assigns?.get(member)?.tot !== undefined ? { tot: this.assigns.get(member)!.tot } : {}),
  };
  const u = unitsOf(this.s.units);
  if (M.kind === "ai") {
    const k = Number(member.slice(4));
    const w = this.wing?.list.find((x) => x.k === k);
    const q = fightTarget(this, T.id);
    if (!w || !q) return tr({ fr: `${M.name} : seulement une cible du combat`, en: `${M.name}: only a target of the fight` });
    // (taken from its own order — W2 — into the flight's attack: its brain on it; a ground unit by a bomb run, above its reach)
    w.role = "wing";
    w.order = null;
    w.mode = "attack";
    w.phase = "run";
    w.target = q.id;
    w.mem = { iA: 0, iU: 0 };
    const air = T.kind === "air";
    if (!air) w.alt = Math.max(this.geoNow() ? (this.jetFigures()?.h ?? 0) : 0, w.alt, 2500);
    rad(this, tr({ fr: `${M.name}, ${T.name}, engagé`, en: `${M.name}, ${T.name}, engaging` }));
  } else {
    if (!this.assignSink) return tr({ fr: "Assigner à un joueur : dans une salle", en: "Assign to a player: in a room" });
    this.assignSink(Number(member.slice(4)), { target: T.id, name: T.name, kind: T.kind, lat: T.lat, lon: T.lon, h: T.h });
  }
  this.assigns!.set(member, a);
  return tr({
    fr: `${M.name} ← ${T.name} · ${u.fDist(Math.hypot(...T.rt), 1)}`,
    en: `${M.name} ← ${T.name} · ${u.fDist(Math.hypot(...T.rt), 1)}`,
  });
}

/** A member's target let go (undefined: every member's): an AI back in formation, a player told. What to say. */
function assignClear(this: CameraController, member?: string): string {
  const A = (this.assigns ??= new Map());
  const ids = member ? [member] : [...new Set([...A.keys(), ...this.teamMembers().map((m) => m.id)])];
  for (const id of ids) {
    if (id.startsWith("wng:")) {
      const w = this.wing?.list.find((x) => x.k === Number(id.slice(4)));
      if (w) w.tot = undefined;
      if (w && (w.mode === "attack" || w.mode === "engage")) {
        w.mode = "form";
        w.target = null;
        w.phase = "run";
      }
    } else if (id.startsWith("net:") && A.has(id)) this.assignSink?.(Number(id.slice(4)), null);
    A.delete(id);
  }
  return member
    ? tr({ fr: `${member} : cible annulée`, en: `${member}: target cleared` })
    : tr({ fr: "Cibles annulées", en: "Targets cleared" });
}

/** The fight's hostile targets shared out among the team, each its own while some are left (game/assign.ts): the nearest, the threats
 *  first. `keep`: those already given kept. What to say. */
function assignAuto(this: CameraController, keep = true): string {
  const P = this.picture;
  if (!P) return tr({ fr: "Répartir : pas d'image tactique", en: "Share out: no tactical picture" });
  const team = this.teamMembers().filter((m) => m.alive && m.r);
  if (!team.length) return tr({ fr: "Répartir : personne dans l'équipe", en: "Share out: nobody in the team" });
  const targets = P.tracks
    .filter((T) => T.id.startsWith("cmb:") && T.side === "hostile" && fightTarget(this, T.id))
    .map((T) => {
      const q = fightTarget(this, T.id)!;
      return { id: T.id, p: T.rt, air: T.kind === "air", threat: q.kind === "sam" || q.kind === "aaa" || q.kind === "fighter" || !!q.site };
    });
  if (!targets.length) return tr({ fr: "Répartir : aucune cible", en: "Share out: no target" });
  const A = this.assigns!;
  const kept = new Map<string, string>();
  if (keep) for (const m of team) if (m.target) kept.set(m.id, m.target.target);
  const plan = autoAssign(
    team.map((m) => ({ id: m.id, p: m.r!, can: "both" as const })),
    targets,
    kept,
  );
  const said: string[] = [];
  for (const [mid, tid] of plan) {
    if (kept.get(mid) === tid) continue;
    const s = this.assignTarget(mid, tid);
    if (A.get(mid)?.target === tid) said.push(s);
  }
  return said.length ? said.join(" · ") : tr({ fr: "Répartir : rien de nouveau", en: "Share out: nothing new" });
}

/** A target a leader of the room gave us (null: let go): kept, its track selected on our picture (the same target by its id, or the
 *  nearest of its kind within 500 m — a shared theatre's mirrors have their own ids), said. What to say. */
function assignHeard(this: CameraController, a: AssignWire | null, from: { name: string; slot: number }): string {
  if (!a) {
    this.assignedToMe = null;
    return tr({ fr: `${from.name} : cible annulée`, en: `${from.name}: target cleared` });
  }
  this.assignedToMe = { ...a, member: "me", at: frameNow(), by: from.name, slot: from.slot };
  const P = this.picture;
  let T = P?.byId.get(a.target);
  if (!T && P) {
    const D = Math.PI / 180,
      R = 6_371_008.8;
    let bd = 500;
    for (const x of P.tracks) {
      if (x.kind !== a.kind) continue;
      const d = Math.hypot((x.lat - a.lat) * D * R, (x.lon - a.lon) * D * R * Math.cos(a.lat * D));
      if (d < bd) (bd = d), (T = x);
    }
  }
  if (T) {
    this.pictureSelected = T.id;
    this.pictureSelectedSeen = this.radarT;
  }
  const u = unitsOf(this.s.units);
  const dist = T ? ` · ${u.fDist(Math.hypot(...T.rt), 1)}` : "";
  return tr({ fr: `${from.name} : votre cible, ${a.name}${dist}`, en: `${from.name}: your target, ${a.name}${dist}` });
}

/** (W14e) The time a member needs to its target now [s] at its speed (230 m/s at least — a bomb run's), null: not known. */
function memberEta(this: CameraController, m: TeamMember): number | null {
  if (!m.target || !m.r) return null;
  const T = this.picture?.byId.get(m.target.target);
  if (!T) return null;
  const d = Math.hypot(T.rt[0] - m.r[0]!, T.rt[1] - m.r[1]!);
  const sp = m.id.startsWith("wng:") ? Math.max(this.wing?.list.find((w) => `wng:${w.k}` === m.id)?.jet.V ?? 230, 230) : 230;
  return d / sp;
}

/**
 * (W14e) The team's time on target: `inS` seconds from now (undefined: the latest member's time to its target and 30 s more; null: none),
 * each member with a target given its slot — the TOT, then `gap` seconds apart in the order they arrive (their bombs' bursts apart) —; the
 * AI F-35s fly their bomb runs to be over their targets at their slots (controller/wingmen.ts strikeCmd). What to say.
 */
function planTot(this: CameraController, inS?: number | null, gap = 15): string {
  const W = this.combat?.world;
  const A = (this.assigns ??= new Map());
  if (inS === null || !W) {
    this.tot = null;
    for (const a of A.values()) a.tot = undefined;
    for (const w of this.wing?.list ?? []) w.tot = undefined;
    return tr({ fr: "TOT annulé", en: "TOT cleared" });
  }
  const team = this.teamMembers().filter((m) => m.alive && m.target);
  if (!team.length) return tr({ fr: "TOT : aucune cible assignée", en: "TOT: no target assigned" });
  const eta = team.map((m) => ({ m, eta: this.memberEta(m) ?? 120 })).sort((a, b) => a.eta - b.eta);
  const slot = (id: string, at: number) => {
    const a = A.get(id);
    if (a) a.tot = at;
    const w = id.startsWith("wng:") ? this.wing?.list.find((x) => `wng:${x.k}` === id) : undefined;
    if (w) w.tot = at;
  };
  // (a TOT planned already and none asked anew: those slotted keep their slots — their bombs may be falling —, the others after them)
  let tot: number;
  if (inS === undefined && this.tot != null && this.tot > W.t) {
    tot = this.tot;
    let last = Math.max(tot - gap, ...team.map((m) => A.get(m.id)?.tot ?? -Infinity));
    for (const { m, eta: e } of eta)
      if (A.get(m.id)?.tot === undefined) {
        last = Math.max(last + gap, W.t + e + 10);
        slot(m.id, last);
      }
  } else {
    tot = W.t + (inS ?? Math.ceil((Math.max(...eta.map((e) => e.eta)) + 30) / 5) * 5);
    this.tot = tot;
    eta.forEach(({ m }, i) => slot(m.id, tot + i * gap));
  }
  const mm = Math.floor((tot - W.t) / 60),
    ss = Math.round((tot - W.t) % 60);
  rad(this, tr({ fr: `Patrouille, TOT dans ${mm} min ${ss} s`, en: `Flight, time on target in ${mm} min ${ss} s` }));
  return tr({ fr: `TOT +${mm}:${String(ss).padStart(2, "0")}`, en: `TOT +${mm}:${String(ss).padStart(2, "0")}` });
}

export function installAssign(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { teamMembers, assignTarget, assignAuto, assignClear, assignHeard, planTot, memberEta });
}
