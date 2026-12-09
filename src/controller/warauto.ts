// The war autopilot (docs/PLAN-GUERRE-AAA.md W11c — Sam, 2 Dec 2026: « les missions peuvent, en option, être suivies en spectateur, chaque
// avion étant en "pilote automatique war" ; dans l'éditeur de mission, on doit pouvoir "simuler la mission" »). The player's own craft
// flown on its real flight model by its own autopilot (apSet: heading, height, speed) toward what the mission asks now — its first active
// objective —, its weapons used as a pilot uses them (the fight's own triggers: the target locked, the weapon chosen by its range, fired
// in its launch zone; a JDAM in its fall's reach; a JSM at a ship; flares when a missile comes):
//   destroy  — an aircraft: lead pursuit at its height, AIM-120 beyond the AIM-9X's reach, AIM-9X within; a ship: a JSM in its reach (else
//              a JDAM); a ground unit: a run at 3 000 m over the ground, the JDAM at its reach
//   escort, protect — beside the unit (3 km), the hostile aircraft near it engaged
//   identify — onto it within 600 m;  reach — to the zone's centre;  land — the field's or the carrier's approach (controller/ils.ts)
// Its wingmen sent to engage (the flight's « engage » order) while bandits fly. It decides twice a second; it says what it does
// (`warAutoInfo`). Off: the pilot's hands back (the autopilot as it was left).
import type { CameraController } from "../controls";
import { launchZone, type Target, type V3 } from "../game/combat";
import { t } from "../i18n";

const D = Math.PI / 180;
const R_EARTH = 6_371_008.8;

export interface WarAuto {
  on: boolean;
  /** what it does now (said), the objective it works on, the target it goes after */
  task: string;
  obj: string | null;
  target: number | null;
  /** the next decision's time [s of the fight], the last shot's, the last flare's, the approach begun */
  next: number;
  shotAt: number;
  cmAt: number;
  landing: boolean;
  /** the landing's approach asked again from this time [s of the fight] (refused: asked again 5 s later) */
  landAt?: number;
  /** shots fired and bombs released (the simulation's tally) */
  shots: number;
  /** followed as a spectator (the in-game director's cuts — main.ts) */
  spectate?: boolean;
}

declare module "../controls" {
  interface CameraController {
    warAuto?: WarAuto | null;
    warAutoSet: typeof warAutoSet;
    warAutoStep: typeof warAutoStep;
    warAutoInfo: typeof warAutoInfo;
  }
}

/** The war autopilot on or off (else toggled). What to say. */
function warAutoSet(this: CameraController, on?: boolean, o: { spectate?: boolean } = {}): string {
  const want = on ?? !this.warAuto?.on;
  if (!want) {
    this.warAuto = null;
    this.apSet({ ap: false, athr: false });
    return t("War autopilot off");
  }
  // (the craft: the arbiter's table — controller/guidance.ts)
  const no = this.guidanceRefusal("warAuto");
  if (no) return no;
  if (!this.mission || !this.combat) return t("War autopilot: in a mission");
  // (every other automation let go — controller/guidance.ts, the last order wins)
  const took = this.takeGuidance("warAuto");
  if (took) return took;
  this.warAuto = {
    on: true,
    task: "",
    obj: null,
    target: null,
    next: 0,
    shotAt: -1e9,
    cmAt: -1e9,
    landing: false,
    shots: 0,
    spectate: o.spectate,
  };
  // (the wingmen to the fight with it)
  this.flightOrder?.("engage");
  return t("War autopilot on: the mission flown for you");
}

/** what it does now (the HUD's, the spectator's, the tests') */
function warAutoInfo(this: CameraController) {
  const A = this.warAuto;
  return A ? { on: A.on, task: A.task, obj: A.obj, target: A.target, shots: A.shots, landing: A.landing } : null;
}

/** Each frame after the mission's: a decision twice a second, the weapons each frame. */
function warAutoStep(this: CameraController, _dt: number) {
  const A = this.warAuto;
  const C = this.combat;
  const M = this.mission;
  const P = C?.last;
  if (!A?.on || !C || !M || !P || M.ended) return;
  const W = C.world;
  // (a missile at us: flares and chaff once a second)
  if (
    W.t - A.cmAt > 1 &&
    W.missiles.some(
      (m) => m.alive && m.owner === "red" && m.target === -1 && Math.hypot(m.p[0] - P.p[0], m.p[1] - P.p[1], m.p[2] - P.p[2]) < 6000,
    )
  ) {
    A.cmAt = W.t;
    this.combatTrigger("cm");
  }
  if (W.t < A.next) return;
  A.next = W.t + 0.5;
  const g = this.geoNow();
  if (!g) return;
  const S = M.run.spec;
  // (its work: the first active objective — the needed ones first)
  const active = S.objectives.filter((o) => M.run.state[o.id] === "active");
  const o = active.find((x) => !x.optional) ?? active[0];
  A.obj = o?.id ?? null;
  const unitT = (id: string): Target | undefined => {
    const L = M.units.get(id);
    return L?.target !== undefined ? W.target(L.target) : undefined;
  };
  const fly = (to: V3, alt: number, spd: number) => {
    const hdg = Math.atan2(to[0] - P.p[0], to[1] - P.p[1]);
    this.apSet({ ap: true, athr: true, hdg: (hdg + 2 * Math.PI) % (2 * Math.PI), alt, spd });
  };
  const seaAlt = (zFight: number) => g.alt + (zFight - P.p[2]);
  const enOf = (z: { lat: number; lon: number }): V3 => [
    (z.lon - M.anchor.lon) * D * R_EARTH * Math.cos(M.anchor.lat * D),
    (z.lat - M.anchor.lat) * D * R_EARTH,
    P.p[2],
  ];
  const dist = (q: { p: V3 }) => Math.hypot(q.p[0] - P.p[0], q.p[1] - P.p[1], q.p[2] - P.p[2]);
  // (the hostile aircraft near a point, the nearest)
  const bandits = (near: V3, within: number) =>
    W.targets
      .filter(
        (q) =>
          q.alive && q.ai && !q.friendly && !q.neutral && q.peer === undefined && Math.hypot(q.p[0] - near[0], q.p[1] - near[1]) < within,
      )
      .sort((a, b) => dist(a) - dist(b));
  if (!o) {
    A.task = t("no objective left");
    return;
  }
  if (o.kind === "destroy") {
    const q = o.units
      .map(unitT)
      .filter((x): x is Target => !!x?.alive)
      .sort((a, b) => dist(a) - dist(b))[0];
    if (!q) {
      A.task = t("waiting for its targets");
      return;
    }
    return attack.call(this, A, q, fly, seaAlt);
  }
  if (o.kind === "escort" || o.kind === "protect") {
    const u = unitT(o.unit);
    if (!u) return;
    const b = bandits(u.p, 30_000)[0];
    if (b) return attack.call(this, A, b, fly, seaAlt);
    // (beside it, 3 km to its right, at its height)
    const sp = Math.hypot(u.v[0], u.v[1]) || 1;
    const right: V3 = [u.v[1] / sp, -u.v[0] / sp, 0];
    const slot: V3 = [u.p[0] + right[0] * 3000 + (u.v[0] / sp) * 1500, u.p[1] + right[1] * 3000 + (u.v[1] / sp) * 1500, u.p[2]];
    const gap = Math.hypot(slot[0] - P.p[0], slot[1] - P.p[1]);
    A.task = `${t("escort")} — ${u.name}`;
    A.target = u.id;
    return fly(slot, seaAlt(u.p[2]), Math.max(140, Math.min(300, sp + gap / 60)));
  }
  if (o.kind === "identify") {
    const u = unitT(o.unit);
    if (!u) return;
    A.task = `${t("identify")} — ${u.name}`;
    A.target = u.id;
    return fly(u.p, seaAlt(u.p[2]), dist(u) > 3000 ? 300 : Math.hypot(...u.v) + 10);
  }
  if (o.kind === "reach") {
    A.task = t("to the zone");
    return fly(enOf(o.at), Math.max(g.alt, 1500), 250);
  }
  if (o.kind === "land") {
    // (the approach: the carrier's recovery or the field's ILS — controller/ils.ts. Refused — the B too heavy to hover over the
    //  deck, the field's data coming… —, asked again every 5 s: V11 lot 5's probes found it asked once, the refusal leaving the
    //  war autopilot flying on for ever, its landing never begun. Not asked again while an approach flies, nor while the carrier's
    //  transit — far: flown to it first — does, nor on the ground)
    const flying = !!this.ilsRun || !!this.trapRun || !!this.deckRun || !!this.cvTransit;
    if (!flying && !this.rolling && !this.ourLanded && W.t >= (A.landAt ?? 0)) {
      A.landing = true;
      A.landAt = W.t + 5;
      const cv = o.carrier ? M.units.get(o.carrier)?.carrier : undefined;
      const said = this.ilsStart(cv ?? undefined);
      A.task = `${t("landing")} — ${said}`;
    }
    return;
  }
  A.task = o.text;
}

/** A target attacked: an aircraft in pursuit and by missile, a ship by JSM, a ground unit by a JDAM run. */
function attack(
  this: CameraController,
  A: WarAuto,
  q: Target,
  fly: (to: V3, alt: number, spd: number) => void,
  seaAlt: (z: number) => number,
) {
  const C = this.combat!;
  const W = C.world;
  const P = C.last!;
  A.target = q.id;
  const range = Math.hypot(q.p[0] - P.p[0], q.p[1] - P.p[1], q.p[2] - P.p[2]);
  const busy = W.missiles.some((m) => m.alive && m.owner === "blue" && m.target === q.id) || W.bombs.some((b) => b.alive);
  const fire = (kind: "aim9x" | "aim120" | "jsm" | "jdam") => {
    if (busy || W.t - A.shotAt < 4) return;
    W.lock = q.id;
    C.weapon = kind;
    const said = this.combatTrigger("fire");
    if (said && !/^No |no |lock a|first/i.test(said)) {
      A.shotAt = W.t;
      A.shots++;
    }
  };
  if (q.ai) {
    // (an aircraft: lead pursuit at its height; AIM-120 in its zone beyond the AIM-9X's, AIM-9X within)
    const tof = Math.min(range / 900, 3);
    fly([q.p[0] + q.v[0] * tof, q.p[1] + q.v[1] * tof, q.p[2]], seaAlt(q.p[2]), 300);
    A.task = `${t("engaging")} ${q.name} · ${(range / 1000).toFixed(1)} km`;
    const nose = Math.acos(
      Math.max(
        -1,
        Math.min(1, ((q.p[0] - P.p[0]) * P.fwd[0] + (q.p[1] - P.p[1]) * P.fwd[1] + (q.p[2] - P.p[2]) * P.fwd[2]) / (range || 1)),
      ),
    );
    if (nose > 30 * D) return;
    const z9 = launchZone("aim9x", P, q);
    const z120 = launchZone("aim120", P, q);
    if (z9.inRange && W.stores.aim9x > 0) fire("aim9x");
    else if (z120.inRange && W.stores.aim120 > 0) fire("aim120");
    return;
  }
  if (q.kind === "ship" && W.stores.jsm > 0) {
    // (a ship: a JSM in its reach, from 5 000 m)
    fly(q.p, 5000, 260);
    A.task = `JSM — ${q.name} · ${(range / 1000).toFixed(1)} km`;
    if (launchZone("jsm", P, q).inRange) fire("jsm");
    return;
  }
  // (a ground unit, a ship without a JSM: a run at 3 000 m over the ground, the JDAM let go within its fall's reach, the target ahead)
  const agl = 3000;
  const h = Math.max(500, P.p[2] - q.p[2]);
  const vh = Math.hypot(P.v[0], P.v[1]);
  const dh = Math.hypot(q.p[0] - P.p[0], q.p[1] - P.p[1]);
  const reach = vh * Math.sqrt((2 * h) / 9.81);
  fly(q.p, seaAlt(q.p[2] + agl), 230);
  A.task = `JDAM — ${q.name} · ${(dh / 1000).toFixed(1)} km`;
  const ahead = ((q.p[0] - P.p[0]) * P.v[0] + (q.p[1] - P.p[1]) * P.v[1]) / ((dh || 1) * (vh || 1)) > 0.85;
  if (W.stores.jdam > 0 && dh < reach && ahead) fire("jdam");
}

export function installWarAuto(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { warAutoSet, warAutoStep, warAutoInfo });
}
