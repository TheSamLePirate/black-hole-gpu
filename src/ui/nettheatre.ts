// The war theatre shared in a room (docs/PLAN-GUERRE-AAA.md W10: « tous les appareils du théâtre d'opérations sur le réseau et dans
// Crew »). A mission flown together had each page simulate its own units — the bandits after a different pilot on each, a convoy halted
// here and driving there, a kill seen by one only. Now the mission's leader (the page that began it — controller/mission.ts `lead`) is
// its theatre's authority: its targets — ground units, ships, fighters, airliners, stand-ins of its fleet's cargo and tanker, those set
// later by a trigger or a mode — are sent to the room (`thr`: who they are, once a second; `thw`: where they are, ten times a second);
// each joiner's are their mirrors (remote: placed from the leader, not stepped — game/combat.ts setRemoteTargets), a mission's unit
// matched by its id, any other made here; a hit dealt here on a mirror is sent to the leader (`thh`), who applies it — its kill then
// reaches every page with the next poses. The picture (and Crew, which shows it) then holds the same theatre everywhere.
// A match (ui/netmatch.ts) keeps its own sharing: none of this while one runs.
import type { CameraController } from "../controls";
import { missionUnitSet } from "../controller/mission";
import type { MissileKind, TargetKind, V3 } from "../game/combat";
import type { NetEvent } from "../net/proto";

type Net = { room: { slot: number } | null; event(ev: NetEvent): boolean } | null | undefined;

/** a target as the leader tells who it is: [its id, kind, name, mesh ("" none), flags (1 friendly, 2 neutral, 4 hidden — a stand-in his
 *  fleet draws —, 8 transponder off), its mission unit's id ("" none)] */
type RosterRow = [number, TargetKind, string, string, number, string];
/** where it is: [id, e, n, u, ve, vn, vu, fe, fn, fu, ue, un, uu, alive] */
type PoseRow = number[];

const KINDS = new Set<TargetKind>(["drone", "fighter", "sam", "tank", "truck", "bunker", "airliner", "ship", "aaa"]);
const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const ok3 = (a: number[], i: number) => [a[i]!, a[i + 1]!, a[i + 2]!] as V3;

export class NetTheatre {
  /** (tests, the curious) the leader's slot followed, the mirrors here (his id → ours), hits sent and applied */
  leader: number | null = null;
  map = new Map<number, number>();
  sent = { roster: 0, poses: 0, hits: 0 };
  got = { roster: 0, poses: 0, hits: 0 };
  private posesAt = Number.NEGATIVE_INFINITY;
  private rosterAt = Number.NEGATIVE_INFINITY;
  private spec = "";

  constructor(private d: { camera: CameraController; net: () => Net }) {}

  /** the mission shared now (its id), we its leader or not — none: no room, no mission, a match running */
  private shared(): { id: string; lead: boolean } | null {
    const c = this.d.camera;
    const M = c.mission;
    if (!this.d.net()?.room || !M || M.ended || !c.combat || c.combat.net) return null;
    return { id: M.run.spec.id, lead: M.lead };
  }

  frame() {
    const S = this.shared();
    if (!S) {
      if (this.spec) this.reset();
      return;
    }
    if (S.id !== this.spec) this.reset(S.id);
    const net = this.d.net()!;
    const C = this.d.camera.combat!;
    const W = C.world;
    const now = performance.now() / 1000;
    if (S.lead) {
      const ours = W.targets.filter((q) => q.peer === undefined && !q.proxy && q.mirror === undefined);
      if (now - this.rosterAt > 1) {
        this.rosterAt = now;
        const unitOf = new Map([...(this.d.camera.mission?.units ?? [])].map(([id, L]) => [L.target, id]));
        const u: RosterRow[] = ours
          .filter((q) => q.alive || W.t - q.diedAt < 20)
          .map((q) => [
            q.id,
            q.kind,
            q.name.slice(0, 24),
            q.mesh ?? "",
            (q.friendly ? 1 : 0) | (q.neutral ? 2 : 0) | (q.fleetK !== undefined && !q.fleetDrawn ? 4 : 0) | (q.squawkOff ? 8 : 0),
            unitOf.get(q.id) ?? "",
          ]);
        if (net.event({ kind: "thr", id: S.id, u })) this.sent.roster++;
      }
      if (now - this.posesAt > 0.1) {
        this.posesAt = now;
        const a: PoseRow[] = ours
          .filter((q) => q.alive || W.t - q.diedAt < 20)
          .map((q) => [q.id, ...q.p.map(r1), ...q.v.map(r1), ...q.fwd.map(r3), ...q.up.map(r3), q.alive ? 1 : 0]);
        if (net.event({ kind: "thw", id: S.id, a })) this.sent.poses++;
      }
      return;
    }
    // (a joiner: our hits on the leader's mirrors sent to him; the others' — our wingmen's — kept for their own readers)
    if (this.leader === null || !W.netHits.length) return;
    const keep: typeof W.netHits = [];
    for (const h of W.netHits) {
      const q = h.target !== undefined && h.peer === undefined ? W.target(h.target) : undefined;
      if (q?.mirror === undefined) {
        keep.push(h);
        continue;
      }
      if (net.event({ kind: "thh", to: this.leader, id: S.id, t: q.mirror, dmg: r1(h.damage), by: h.by })) this.sent.hits++;
    }
    W.netHits = keep;
  }

  /** a room event: ours to read when it is one of these */
  event(from: number, ev: NetEvent): boolean {
    if (ev.kind !== "thr" && ev.kind !== "thw" && ev.kind !== "thh") return false;
    const S = this.shared();
    if (!S || ev.id !== S.id) return true;
    const W = this.d.camera.combat!.world;
    if (ev.kind === "thh") {
      // (a joiner's hit on one of ours — we lead —: applied; bounded)
      const me = this.d.net()?.room?.slot;
      const dmg = Number(ev.dmg);
      if (!S.lead || ev.to !== me || !Number.isFinite(dmg)) return true;
      W.hitFromNet(Number(ev.t), Math.min(Math.max(dmg, 0), 400), String(ev.by ?? "gun") as MissileKind);
      this.got.hits++;
      return true;
    }
    if (S.lead) return true;
    // (the leader: the one who tells the mission's theatre — the first heard, kept)
    if (this.leader === null) this.leader = from;
    if (from !== this.leader) return true;
    if (ev.kind === "thr") this.roster(ev.u);
    else this.poses(ev.a);
    return true;
  }

  private roster(list: unknown) {
    if (!Array.isArray(list)) return;
    this.got.roster++;
    const c = this.d.camera;
    const W = c.combat!.world;
    const seen = new Set<number>();
    for (const row of list.slice(0, 200) as RosterRow[]) {
      if (!Array.isArray(row) || !Number.isFinite(row[0]) || !KINDS.has(row[1])) continue;
      const [id, kind, name, mesh, flags, unit] = row;
      seen.add(id);
      let mine = this.map.get(id);
      let q = mine !== undefined ? W.target(mine) : undefined;
      if (!q) {
        // (a unit of the mission: ours of the same id — set now if a trigger has not yet set it here —; anything else made here)
        mine = typeof unit === "string" && unit ? missionUnitSet(c, unit) : undefined;
        q = mine !== undefined ? W.target(mine) : undefined;
        if (!q) {
          mine = W.addTarget({ kind, at: [0, 0, 0], name: String(name).slice(0, 24) });
          q = W.target(mine);
        }
        if (!q) continue;
        this.map.set(id, q.id);
      }
      q.remote = true;
      q.mirror = id;
      q.friendly = !!(flags & 1) || undefined;
      q.neutral = !!(flags & 2) || undefined;
      q.hidden = !!(flags & 4) || undefined;
      q.squawkOff = !!(flags & 8) || undefined;
      if (typeof mesh === "string" && mesh) q.mesh = mesh.slice(0, 16);
    }
    // (made here and no longer told — gone there, a stand-in whose member was taken —: gone here; a mission's unit stays, dead or alive as told)
    for (const [his, mine] of this.map) {
      if (seen.has(his)) continue;
      const q = W.target(mine);
      const unitIds = new Set([...(c.mission?.units.values() ?? [])].map((L) => L.target));
      if (q && !unitIds.has(q.id)) W.targets = W.targets.filter((x) => x !== q);
      this.map.delete(his);
    }
  }

  private poses(list: unknown) {
    if (!Array.isArray(list)) return;
    this.got.poses++;
    const W = this.d.camera.combat!.world;
    const out: { id: number; p: V3; v: V3; fwd: V3; up: V3; alive: boolean }[] = [];
    for (const a of list.slice(0, 200) as PoseRow[]) {
      if (!Array.isArray(a) || a.length !== 14 || !a.every((x) => Number.isFinite(x))) continue;
      const mine = this.map.get(a[0]!);
      if (mine === undefined) continue;
      out.push({ id: mine, p: ok3(a, 1), v: ok3(a, 4), fwd: ok3(a, 7), up: ok3(a, 10), alive: a[13] === 1 });
    }
    W.setRemoteTargets(out);
  }

  private reset(spec = "") {
    this.spec = spec;
    this.leader = null;
    this.posesAt = this.rosterAt = Number.NEGATIVE_INFINITY;
    this.map.clear();
    this.sent = { roster: 0, poses: 0, hits: 0 };
    this.got = { roster: 0, poses: 0, hits: 0 };
  }
}
