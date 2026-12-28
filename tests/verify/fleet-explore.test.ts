import { afterAll, describe, expect, test } from "bun:test";
import type { CameraController } from "../../src/controls";
import { releaseAirborne } from "../../src/controller/guidance";
import { fleet } from "../../src/fleet";
import { damaged, effectsOf } from "../../src/game/damage";
import { M_METRES } from "../../src/units";
import { FLIGHT_INVARIANTS } from "../../src/verify/flight-invariants";
import { guidanceOn, holdsOn } from "../../src/verify/flight-state";
import { resetFlights, type Run } from "../helpers/flight";
import { type ExploreAction, explore } from "./explorer";
import { FLIGHT_ACTIONS, teardownWorld, WORLDS } from "./flight-world";

// The air fleet over the REAL controller (docs/PLAN-VERIFICATION-REELLE.md V7; PLAN-GUERRE-AAA W1–W2): the pilot's F-35B with two
// craft added to the fleet — Five, an F-35, Six, an A320 — and the actions the fleet's wheel, `__bh.camera` and TARS call:
// `fleetAdd`, `fleetOrder` (form, orbit, follow, rtb), `fleetRemove`, `possess` (the pilot taken into a member, the craft he
// leaves flown on by the AI in its place), a member shot down (`wingHurt`), the pilot's own automations (ILS, orbit, the tanker,
// the autopilot), a second flown. The invariants:
//   FLEET-1  the fleet's book: each place once; a wingman has no order, a member on its own flies one (role ⇔ order — or is the
//            tanker, TEXACO, on its own racetrack);
//   FLEET-2  an order refused changes nothing; an order accepted is the member's (its kind, its role);
//   FLEET-3  a craft taken over: as many craft as before, the pilot in the member's type, the craft left in its place (the pilot's
//            former type), and NOTHING of the craft left flies the one taken (no automation, no hold — FLT-4's rule);
//   FLEET-4  a member lost takes no order and cannot be taken over;
//   FLEET-5  the fleet as shown (`fleetMembers`): the pilot first (k 1, the type flown), each member once, its place finite;
// and the aircraft's own invariants (FLT-1, FLT-3, FLT-5) after each step.

/** The page's part of a craft taken over (main.ts `camera.onPossess`), minus the page's own: the wheel closed, the setting saved,
 *  the craft placed by the tools (here it stays where the pilot was, tens of metres off — the automations are what is judged). */
function onPossess(c: CameraController) {
  c.onPossess = (q) => {
    if (q.type !== fleet.active) {
      const old = fleet.active;
      const start = c.onJetStart;
      c.onJetStart = () => {};
      fleet.fuel[q.type] = q.fuel;
      if (q.type === "a320") c.a320 = null;
      c.s.vessel = q.type;
      const why = c.switchVessel(q.type, { takenOver: true });
      c.onJetStart = start;
      delete fleet.free[old];
      if (why) return why;
    } else fleet.fuel[q.type] = q.fuel;
    if (!c.netPlaceEarth(q.p, q.v, q.fwd, q.up)) return "Near the Earth only";
    if (c.pilot.auto !== "none") c.pilot.setAuto(c.pilot.auto);
    c.pilot.auto = "none";
    c.gearInit = true;
    c.gearDown = q.gearDown;
    c.gearExt = q.gearDown ? 1 : 0;
    c.pilot.throttle = q.throttle;
    return null;
  };
}

interface W {
  run: Run;
  /** the last action's answer (null: accepted; a text: refused), what it was */
  why: string | null | undefined;
}

type Book = {
  k: number;
  type: string;
  role: string;
  order: string | null;
  alive: boolean;
  tanker: boolean;
  /** what the panel shows: its mode, its order's progress; its damage, its callsign; its plan (a route) */
  mode: string;
  phase: string;
  dmg: string;
  cs: string | null;
  plan: string | null;
  /** its racetrack and the height it holds there; the damage its AI flies with (AiJet.damage) */
  hold: boolean;
  holdAlt: number | null;
  fx: boolean;
  /** its run and formation memory afresh (the interception's phase « run », the formation's integrators at zero) */
  fresh: boolean;
}[];
const dmgOf = (d: unknown) => (d && damaged(d as never) ? JSON.stringify(d) : "");
const book = (c: CameraController): Book =>
  (c.wing?.list ?? []).map((w) => ({
    k: w.k,
    type: w.jet.prof.id,
    role: w.role ?? "wing",
    order: w.order?.kind ?? null,
    alive: w.alive,
    tanker: !!w.texaco,
    mode: w.mode,
    phase: w.ord?.phase ?? "",
    dmg: dmgOf(w.dmg),
    cs: w.cs ?? null,
    plan: w.order?.kind === "route" ? JSON.stringify(w.order.plan) : null,
    hold: !!w.hold,
    holdAlt: w.mode === "hold" ? w.alt : null,
    fx: JSON.stringify(w.jet.damage ?? null) === JSON.stringify(w.dmg ? effectsOf(w.dmg) : (w.jet.damage ?? null)),
    fresh: w.phase === "run" && w.mem.iA === 0 && w.mem.iU === 0,
  }));

function setup(): W {
  const run = WORLDS[0]!.setup();
  onPossess(run.c);
  // (two of the setting's wingmen — places 2 and 3 —, then the fleet's own: Five an F-35, Six an A320; the damage on)
  run.c.s.wingmen = 2;
  run.c.s.damage = true;
  run.fly(0.5);
  run.c.fleetAdd("f35");
  run.c.fleetAdd("a320");
  run.fly(1);
  return { run, why: undefined };
}

const act = (id: string, f: (c: CameraController) => string | null | undefined | void): ExploreAction<W> => ({
  id,
  run: (w) => {
    w.why = (f(w.run.c) as string | null | undefined) ?? null;
  },
});
const pilotAct = (id: string) => {
  const a = FLIGHT_ACTIONS.find((x) => x.id === id)!;
  return act(id, (c) => void a.run({ c } as Run));
};

const ACTIONS: ExploreAction<W>[] = [
  pilotAct("ils"),
  pilotAct("orbit"),
  pilotAct("tanker"),
  pilotAct("ap"),
  act("possess:2", (c) => c.possess(2)),
  act("possess:5", (c) => c.possess(5)),
  act("possess:6", (c) => c.possess(6)),
  act("possess:tanker", (c) => c.possess(c.wing?.list.find((x) => x.texaco)?.k ?? 99)),
  act("order:5:hold", (c) => {
    const g = c.geoNow()!;
    return c.fleetOrder(5, { kind: "hold", fix: { lat: g.lat, lon: g.lon }, alt: 3000, spd: 200 });
  }),
  act("order:6:route", (c) => {
    const g = c.geoNow()!;
    const wps = [
      { name: "WP01", lat: g.lat + 0.1, lon: g.lon },
      { name: "WP02", lat: g.lat + 0.1, lon: g.lon + 0.1 },
    ];
    return c.fleetOrder(6, { kind: "route", plan: { wps, cruiseAlt: 3000, cruiseSpd: 180, reserveKg: 900 } });
  }),
  act("order:6:route-empty", (c) => c.fleetOrder(6, { kind: "route", plan: { wps: [], cruiseAlt: 3000, cruiseSpd: 180, reserveKg: 900 } })),
  act("order:6:route1", (c) => {
    const g = c.geoNow()!;
    const wps = [{ name: "WP01", lat: g.lat + 0.1, lon: g.lon }];
    return c.fleetOrder(6, { kind: "route", plan: { wps, cruiseAlt: 3000, cruiseSpd: 180, reserveKg: 900 } });
  }),
  // (Five on the ground — where a member sent to land ends —; the pilot in the Ranger parked 3 km off: the Earth's air fleet flown
  // from a spacecraft)
  // (the jet's next step on a real roll lets the air's automations go — controller/jet.ts, releaseAirborne —: the same done here,
  //  the state set by hand being no step; V11's FLT-8 found an orbit flying on on the ground before the game did it)
  act("pilot:ground", (c) => {
    c.rolling = { body: "earth" };
    releaseAirborne(c);
  }),
  act("member5:landed", (c) => {
    const w = c.wing?.list.find((x) => x.k === 5);
    if (w) w.jet.gnd = { hdg: 0 };
  }),
  act("ranger", (c) => {
    const me = c.activePoseNow()!;
    const X = me.X.map((x, i) => x + me.ax[0]![i]! * (3000 / M_METRES)) as typeof me.X;
    fleet.setFree("ranger", { ...me, X }, c.nowTime());
    return c.switchVessel("ranger");
  }),
  act("remove:2", (c) => c.fleetRemove(2)),
  act("damage:me", (c) => void c.damageHit("wingL", 0.6, "VFY")),
  act("damage:5", (c) => void c.damageMember(5, "wingR", 0.6, "VFY")),
  act("eject", (c) => c.eject()),
  // (no page to put the pilot in a craft — a Crew console —; a page that refuses. A spacecraft flown is not in this world: the
  // Earth's air fleet has none to switch to)
  act("page:none", (c) => void (c.onPossess = undefined)),
  act("page:refuses", (c) => void (c.onPossess = () => "VFY: the page refuses")),
  act("order:5:orbit", (c) => {
    const g = c.geoNow()!;
    return c.fleetOrder(5, { kind: "orbit", fix: { lat: g.lat, lon: g.lon }, radius: 4000, alt: 3000, spd: 200, dir: 1 });
  }),
  act("order:5:form", (c) => c.fleetOrder(5, { kind: "form" })),
  act("order:6:follow5", (c) => c.fleetOrder(6, { kind: "follow", target: 5, dist: 800 })),
  act("order:6:follow6", (c) => c.fleetOrder(6, { kind: "follow", target: 6, dist: 800 })),
  act("order:6:rtb", (c) => c.fleetOrder(6, { kind: "rtb" })),
  act("remove:5", (c) => c.fleetRemove(5)),
  act("kill:5", (c) => void c.wingHurt(5, 1000, "VFY")),
  act("add:f35", (c) => c.fleetAdd("f35")),
  { id: "fly", run: (w) => ((w.why = null), w.run.fly(1)) },
];

interface Before {
  book: Book;
  type: string;
  on: string[];
  /** the pilot's: his craft's damage, the airliner's callsign he flies, the setting's wingmen, ejected */
  dmg: string;
  cs: string | null;
  wingmen: number;
  ejected: boolean;
}
const snap = (c: CameraController): Before => ({
  book: book(c),
  type: fleet.active,
  on: [...guidanceOn(c), ...holdsOn(c)],
  dmg: dmgOf(c.craftDamage),
  cs: c.possessCs ?? null,
  wingmen: c.s.wingmen ?? 0,
  ejected: !!c.ejection,
});

function check(w: W, step: string, b?: unknown): { id: string; why: string }[] {
  const c = w.run.c;
  const v: { id: string; why: string }[] = [];
  const bk = book(c);
  const bf = b as Before | undefined;
  // FLEET-1
  if (new Set(bk.map((m) => m.k)).size !== bk.length) v.push({ id: "FLEET-1:BOOK", why: `places ${bk.map((m) => m.k)}` });
  // (TEXACO — controller/texaco.ts — is on its own with no order of the fleet: its racetrack is its own, mode « tanker »)
  for (const m of bk) {
    if ((m.role === "auto") !== ((m.order !== null && m.order !== "form") || m.tanker))
      v.push({ id: "FLEET-1:BOOK", why: `${m.k}: role ${m.role}, order ${m.order}` });
    // (a wingman flies no racetrack of its own; a member holding has one; a damaged member's AI flies with its damage)
    if ((m.role === "wing" && m.hold) || (m.mode === "hold" && !m.hold))
      v.push({ id: "FLEET-1:BOOK", why: `${m.k}: ${m.role}, mode ${m.mode}, racetrack ${m.hold}` });
    if (!m.fx) v.push({ id: "FLEET-1:BOOK", why: `${m.k}: its AI flies another damage than its own (« ${m.dmg} »)` });
  }
  const settled = step.endsWith(":settled");
  const a = step.replace(/:settled$/, "");
  if (bf && !settled) {
    const k = Number(a.split(":")[1]);
    const was = bf.book.find((m) => m.k === k);
    const now = bk.find((m) => m.k === k);
    // FLEET-2
    if (a.startsWith("order:")) {
      if (w.why && JSON.stringify(bk) !== JSON.stringify(bf.book))
        v.push({ id: "FLEET-2:ORDER", why: `${a} refused (${w.why}), the fleet changed` });
      const kind = a.split(":")[2]!.replace(/\d+$/, "");
      const want = kind === "rtb" ? "land" : kind;
      if (!w.why && (!now || (want === "form" ? now.role !== "wing" : now.order !== want || now.role !== "auto")))
        v.push({ id: "FLEET-2:ORDER", why: `${a} accepted, the member ${JSON.stringify(now)}` });
      if ((a === "order:6:follow6" || a === "order:6:route-empty") && !w.why) v.push({ id: "FLEET-2:ORDER", why: `${a}, accepted` });
      // (accepted: its mode — in formation, a racetrack, or its order — and its progress afresh, as the panel shows them)
      const mode = want === "form" ? "form" : want === "hold" ? "hold" : "order";
      if (!w.why && now && (now.mode !== mode || now.phase !== ""))
        v.push({ id: "FLEET-2:ORDER", why: `${a}: mode ${now.mode}, phase « ${now.phase} »` });
      if (!w.why && want === "hold" && now?.holdAlt !== 3000)
        v.push({ id: "FLEET-2:ORDER", why: `${a}: holding at ${now?.holdAlt} m, told 3 000` });
      // (a new order starts afresh: nothing of the last one's run or formation-keeping carried into it)
      if (!w.why && now && !now.fresh) v.push({ id: "FLEET-2:ORDER", why: `${a}: the member's run or formation memory carried over` });
    }
    // (removed: gone, the others as they were; one of the setting's wingmen, the setting one less)
    if (a.startsWith("remove:") && !w.why) {
      if (now || JSON.stringify(bk) !== JSON.stringify(bf.book.filter((m) => m.k !== k)))
        v.push({ id: "FLEET-2:ORDER", why: `${a}: ${bk.map((m) => m.k)} from ${bf.book.map((m) => m.k)}` });
      const want = k <= 4 ? Math.max(0, bf.wingmen - 1) : bf.wingmen;
      if ((c.s.wingmen ?? 0) !== want) v.push({ id: "FLEET-2:ORDER", why: `${a}: the setting's wingmen ${bf.wingmen} → ${c.s.wingmen}` });
    }
    // FLEET-3
    const tk = a === "possess:tanker" ? bf.book.find((m) => m.tanker)?.k : Number.isFinite(k) ? k : undefined;
    const taken = bf.book.find((m) => m.k === tk);
    const nowK = bk.find((m) => m.k === tk);
    if (a.startsWith("possess:") && w.why) {
      const same = JSON.stringify(bk) === JSON.stringify(bf.book) && fleet.active === bf.type && !!c.ejection === bf.ejected;
      if (!same) v.push({ id: "FLEET-3:TAKEN", why: `${a} refused (${w.why}), yet the fleet or the craft changed` });
    }
    if (a.startsWith("possess:") && !w.why && taken) {
      if (fleet.active !== taken.type) v.push({ id: "FLEET-3:TAKEN", why: `flying ${fleet.active}, took a ${taken.type}` });
      const left = [...guidanceOn(c), ...holdsOn(c)];
      if (left.length) v.push({ id: "FLEET-3:TAKEN", why: `carried into ${a} (${taken.type} from ${bf.type}): ${left.join(", ")}` });
      // (the damage goes with each craft — W4 —, the airliner's callsign with the pilot, a route's plan becomes his)
      if (dmgOf(c.craftDamage) !== taken.dmg)
        v.push({ id: "FLEET-3:TAKEN", why: `the pilot's damage « ${dmgOf(c.craftDamage)} », the member's was « ${taken.dmg} »` });
      if ((c.possessCs ?? null) !== taken.cs) v.push({ id: "FLEET-3:TAKEN", why: `callsign ${c.possessCs}, the member's ${taken.cs}` });
      if (taken.plan && (JSON.stringify(c.nav.route) !== taken.plan || !c.nav.lnav))
        v.push({
          id: "FLEET-3:TAKEN",
          why: `the member's route not the pilot's (its guidance ${c.nav.lnav ? "built" : "not built"}: NAV cannot fly it)`,
        });
      if (taken.tanker && c.texacoTakenK !== tk)
        v.push({ id: "FLEET-3:TAKEN", why: `TEXACO taken, its captain not pending (${c.texacoTakenK})` });
      if (bf.ejected) {
        // (from the ejection: the pilot in it, no craft left behind)
        if (nowK || bk.length !== bf.book.length - 1 || c.ejection)
          v.push({ id: "FLEET-3:TAKEN", why: `ejected: ${bk.map((m) => m.k)}, ejection ${!!c.ejection}` });
      } else {
        if (bk.length !== bf.book.length) v.push({ id: "FLEET-3:TAKEN", why: `${bf.book.length} members → ${bk.length}` });
        if (nowK?.type !== bf.type) v.push({ id: "FLEET-3:TAKEN", why: `place ${tk} holds a ${nowK?.type}, the pilot left a ${bf.type}` });
        if (nowK && nowK.dmg !== bf.dmg)
          v.push({ id: "FLEET-3:TAKEN", why: `the craft left « ${nowK.dmg} », the pilot's was « ${bf.dmg} »` });
        if (nowK && nowK.cs !== (bf.type === "a320" ? (bf.cs ?? "AFR001") : null))
          v.push({ id: "FLEET-3:TAKEN", why: `the craft left called ${nowK.cs}, the pilot flew ${bf.cs}` });
      }
    }
    // FLEET-4 (a spacecraft flown, no page: nobody taken)
    if (a.startsWith("possess:") && !w.why && bf.type !== "f35" && bf.type !== "a320")
      v.push({ id: "FLEET-4:LOST", why: `${a} from a ${bf.type}` });
    // FLEET-4
    if (was && !was.alive && (a.startsWith("order:") || a.startsWith("possess:")) && !w.why)
      v.push({ id: "FLEET-4:LOST", why: `${a} accepted on a member lost` });
  }
  // FLEET-5
  const shown = c.fleetMembers();
  // (the pilot's row says an aircraft's type — FleetMember.type is "f35" | "a320": from a spacecraft it says « f35 », observed and
  // noted in the plan, V7)
  const aircraft = fleet.active === "f35" || fleet.active === "a320";
  if (shown[0]?.k !== 1 || !shown[0].you || (aircraft && shown[0].type !== fleet.active))
    v.push({ id: "FLEET-5:SHOWN", why: `first shown ${JSON.stringify(shown[0])}, flying ${fleet.active}` });
  if (shown.length !== bk.length + 1 || shown.slice(1).some((m, i) => m.k !== bk[i]!.k))
    v.push({ id: "FLEET-5:SHOWN", why: `shown ${shown.map((m) => m.k)}, the fleet ${bk.map((m) => m.k)}` });
  for (const m of shown.slice(1))
    if (m.alive && ![m.lat, m.lon, m.alt].every(Number.isFinite))
      v.push({ id: "FLEET-5:SHOWN", why: `${m.k} at ${m.lat}, ${m.lon}, ${m.alt}` });
  // the aircraft's own
  for (const inv of FLIGHT_INVARIANTS) {
    if (inv.id.startsWith("FLT-2") || inv.id.startsWith("FLT-4") || inv.id.startsWith("FLT-6")) continue;
    const why = inv.check(c, { action: a });
    if (why) v.push({ id: inv.id, why });
  }
  return v;
}

const spec = (depth: number) => ({
  setup,
  teardown: (w: W) => teardownWorld(w.run),
  actions: ACTIONS,
  key: (w: W) => JSON.stringify([fleet.active, book(w.run.c), guidanceOn(w.run.c), holdsOn(w.run.c)]),
  before: (w: W): Before => snap(w.run.c),
  check,
  settle: (w: W) => w.run.fly(0.3),
  depth,
});

afterAll(() => resetFlights());

describe("the air fleet, explored on the real controller", () => {
  test("the fleet's book, orders, members lost, craft taken over: nothing carried, nothing lost (depth 2)", () => {
    const depth = Number(process.env.EXPLORE_DEPTH ?? 2);
    const r = explore(spec(depth));
    console.log(`  depth ${depth}: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms`);
    const seen = new Map<string, string>();
    for (const c of r.counterexamples) if (!seen.has(c.invariant)) seen.set(c.invariant, `${c.why} — ${c.path.join(" → ")}`);
    for (const [k, x] of seen) console.log(`  ✗ ${k}: ${x}`);
    expect(r.thrown).toEqual([]);
    expect([...seen.keys()]).toEqual([]);
    // (~40 s on the M1 Max, 125 s on the CI's runner: it timed out there at 120 s — run 48169343735, 8 Dec)
  }, 600_000);

  // (what must be accepted, and what must be refused: a guard turned too strict is caught as surely as one turned too lax —
  // flight-world's `live`; each path from the world's start, its last action judged)
  const LIVE: [string[], boolean][] = [
    [["possess:2"], true],
    [["possess:5"], true],
    [["possess:6"], true],
    [["tanker", "possess:tanker"], true],
    [["eject", "possess:5"], true],
    [["damage:me", "possess:5"], true],
    [["damage:5", "possess:5"], true],
    [["order:6:route", "possess:6"], true],
    [["order:5:hold"], true],
    [["order:6:rtb"], true],
    [["remove:2"], true],
    [["page:none", "possess:5"], false],
    [["page:refuses", "possess:5"], false],

    [["kill:5", "possess:5"], false],
    [["kill:5", "order:5:orbit"], false],
    [["order:6:route-empty"], false],
    [["order:6:route1"], true],
    [["member5:landed", "possess:5"], false],
    [["pilot:ground", "possess:5"], false],
    [["ranger", "possess:5"], false],
    [["order:6:follow6"], false],
  ];
  test("accepted where they must be, refused where they must be — and judged clean there", () => {
    const bad: string[] = [];
    for (const [path, ok] of LIVE) {
      const w = setup();
      try {
        let v: { id: string; why: string }[] = [];
        for (const id of path) {
          const before = snap(w.run.c);
          ACTIONS.find((x) => x.id === id)!.run(w);
          v = check(w, id, before);
        }
        if ((w.why === null) !== ok) bad.push(`${path.join(" → ")}: ${ok ? "refused" : "accepted"} (${w.why})`);
        if (v.length) bad.push(`${path.join(" → ")}: ${v.map((x) => `${x.id} ${x.why}`).join("; ")}`);
        // (the damage did reach the craft: else « the damage goes with it » judged nothing)
        if (path[0] === "damage:me" && !snap(w.run.c).book.some((m) => m.k === 5 && m.dmg)) bad.push("damage:me: the craft left undamaged");
      } finally {
        teardownWorld(w.run);
      }
    }
    expect(bad).toEqual([]);
  }, 600_000);

  test("negative witness (A/A): two explorations of the real controller agree and find nothing (depth 1)", () => {
    const a = explore(spec(1));
    const b = explore(spec(1));
    expect([a.states, a.transitions, a.counterexamples.length]).toEqual([b.states, b.transitions, 0]);
  }, 540_000);

  test("positive witness: a craft taken over without its automations cleared (as before V7) is caught (FLEET-3)", () => {
    // (the controller's clearing made inert on this one controller, as possess was before V7: switchVessel cleared them only when
    // the type changed — the A320 taken still clears, its switch has its own)
    const w = setup();
    try {
      const c = w.run.c;
      FLIGHT_ACTIONS.find((x) => x.id === "ils")!.run({ c } as Run);
      const before = snap(c);
      expect(before.on).toContain("ils");
      const real = c.clearAircraftModes;
      c.clearAircraftModes = () => {};
      try {
        w.why = c.possess(5);
      } finally {
        c.clearAircraftModes = real;
      }
      expect(w.why).toBeNull();
      expect(check(w, "possess:5", before).map((x) => x.id)).toContain("FLEET-3:TAKEN");
    } finally {
      teardownWorld(w.run);
    }
  }, 540_000);
});
