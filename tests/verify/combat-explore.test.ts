import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { CameraController } from "../../src/controls";
import { CombatWorld, LOADOUTS } from "../../src/game/combat";
import { SCENARIOS } from "../../src/game/scenarios";
import { fleet } from "../../src/fleet";
import { flightViolations } from "../../src/verify/flight-invariants";
import { flightKey } from "../../src/verify/flight-state";
import type { Run } from "../helpers/flight";
import { type ExploreAction, type ExploreSpec, explore } from "./explorer";
import { FLIGHT_ACTIONS, teardownWorld, WORLDS } from "./flight-world";

// A fight, explored on the REAL controller (docs/PLAN-VERIFICATION-REELLE.md, lot V7 — the war's combat): the F-35B over Edwards
// in the « drones » scenario (game/scenarios.ts, its five target drones; the air-to-air loadout), anchored where it flies; the
// pilot's triggers as the keys, the wheel, TARS and the crew call them (controller/combat.ts combatTrigger: fire, lock, the next
// weapon, the countermeasures; the gun's burst, game-tools' « gun »), mixed with the ejection, Backspace, a change of craft and the
// fight's end, in every order up to the depth. Judged:
//   CMB-1:STORES-BOUNDED — every store between none and the loadout's (its settings' infinite ammunition off);
//   CMB-2:ONLY-THE-JET-FIGHTS — out of the F-35 (the A320 flown, the pilot under his canopy) a trigger launches, drops, spends
//     nothing and the gun stays silent;
//   CMB-3:END-RESETS — the fight ended: no fight, no radar source of it, no stores' mass, no war autopilot, intercept, EOTS point,
//     damage nor fight's camera mount left (the war graph's WAR-7, a textual guard before);
//   and the flight's FLT-1…7.
// And what each trigger does (9 Dec 2026, the mutation bench's combat domain: 11 of 46 mutants seen — the triggers' own effects
// never judged, the states the end resets never reached), from the fight's coupled states — the war autopilot, an intercept, an
// EOTS point, the target's camera, a hit taken —, depth 2:
//   CMB-5:TRIGGERS — « weapon » selects the next carried weapon in the order AIM-9X, AIM-120, JDAM, JSM; a missile away spends
//     exactly one of its kind and says so (a launch event), never an AIM-120 without a lock; a countermeasure spends one flare
//     and is drawn (cmOut); and CMB-3 then sees each coupled state reset, the gun and the radar's sweep too.
// (An AIM-120 without a lock is refused twice — combatTrigger's message, CombatWorld.launch's « no target for the seeker » —:
//  game/combat's own tests, no invariant here.)

setDefaultTimeout(600_000);
// (depth 3: a lock on a drone takes two — the world's airliner is the radar's first track)
const DEPTH = Math.max(3, Number(process.env.EXPLORE_DEPTH ?? 3));
const DRONES = SCENARIOS.find((s) => s.id === "drones")!;
const AA = LOADOUTS[DRONES.loadout];

function setup(): Run {
  const run = WORLDS[0]!.setup();
  const g = run.c.geoNow()!;
  run.c.combatStart({ ...DRONES, anchor: { lat: g.lat, lon: g.lon } });
  // (the radar's sweeps: its tracks there to lock — controller/radar.ts)
  run.fly(3);
  return run;
}

const pilot = (id: string) => FLIGHT_ACTIONS.find((a) => a.id === id)!;
const ACTIONS: ExploreAction<Run>[] = [
  { id: "fire", run: ({ c }) => c.combatTrigger("fire") },
  { id: "lock", run: ({ c }) => c.combatTrigger("lock") },
  { id: "weapon", run: ({ c }) => c.combatTrigger("weapon") },
  { id: "cm", run: ({ c }) => c.combatTrigger("cm") },
  // (the weapons tool's burst: held for that much flight time — game-tools « gun »)
  { id: "gun", run: ({ c }) => void (c.combat && (c.gunBurst = 1)) },
  pilot("eject"),
  pilot("release"),
  pilot("switch:a320"),
  pilot("switch:f35"),
  // (a spacecraft taken in the fight — V10 lot 12, the simulation graph's « nothing explores combat or ejection with a spacecraft
  //  flown »: its triggers spend nothing, its ejection none — CMB-2, CMB-4)
  { id: "switch:ranger", run: ({ c }) => c.switchVessel("ranger") },
  { id: "end", run: ({ c }) => c.combat && c.combatEnd() },
];

/** the fight's things the triggers spend or make */
function fight(r: Run) {
  const C = r.c.combat;
  if (!C) return null;
  const W = C.world;
  return {
    stores: { ...W.stores },
    missiles: W.missiles.length,
    bombs: W.bombs.length,
    firing: W.firing,
    lock: W.lock,
    weapon: C.weapon,
    gunBurst: r.c.gunBurst,
    events: C.events.filter((e) => e.kind === "launch").length,
    cm: C.cmOut.length,
    run: C.status === "run",
  };
}
/** the next carried weapon after `w` in combatTrigger's order (none carried: `w`) */
const ORDER = ["aim9x", "aim120", "jdam", "jsm"] as const;
const nextCarried = (w: string, stores: Record<string, number>) => {
  for (let k = 1; k <= ORDER.length; k++) {
    const x = ORDER[(ORDER.indexOf(w as never) + k) % ORDER.length]!;
    if (stores[x]! > 0) return x;
  }
  return w;
};
/** CMB-5, right after a trigger pulled from the F-35 flying in a running fight */
function triggers(r: Run, act: string, b: Before): string[] {
  const F = fight(r);
  const B = b.fight;
  if (!F || !B || !B.run || !b.flies || !flies(r) || r.c.weaponsRefusal()) return [];
  const why: string[] = [];
  if (act === "weapon" && F.weapon !== nextCarried(B.weapon, B.stores as never))
    why.push(`weapon ${B.weapon} → ${F.weapon}, not ${nextCarried(B.weapon, B.stores as never)}`);
  if (act === "fire" && B.weapon !== "jdam") {
    const k = B.weapon as "aim9x" | "aim120" | "jsm";
    const away = F.missiles - B.missiles;
    const spent = B.stores[k] - F.stores[k];
    if (away !== spent || F.events - B.events !== away) why.push(`fire ${k}: ${away} away, ${spent} spent, ${F.events - B.events} said`);
    if (k === "aim120" && B.lock === null && away) why.push("an AIM-120 away without a lock");
    if (B.stores[k] <= 0 && away) why.push(`a ${k} away with none left`);
  }
  if (act === "cm") {
    const spent = B.stores.flares - F.stores.flares;
    if (spent !== F.cm - B.cm || spent > 1) why.push(`countermeasure: ${spent} spent, ${F.cm - B.cm} drawn`);
  }
  return why;
}
type Fight = NonNullable<ReturnType<typeof fight>>;
const flies = (r: Run) => fleet.active === "f35" && !r.c.ejection;

interface Before {
  craft: string;
  flies: boolean;
  ejected: boolean;
  fight: Fight | null;
  broken: string[];
}

function check(r: Run, action: string, b?: Before): { id: string; why: string }[] {
  const act = action.replace(/:settled$/, "");
  const settled = action.endsWith(":settled");
  const out = flightViolations(r.c, { action: act, craftBefore: b?.craft }).filter((x) => !b?.broken.includes(x.id));
  const fail = (id: string, why: string) => out.push({ id, why: `${act}${settled ? " (settled)" : ""}: ${why}` });
  const F = fight(r);
  if (F && !r.c.s.f35InfiniteAmmo)
    for (const [k, n] of Object.entries(F.stores) as [keyof typeof AA, number][]) {
      if (k === "id") continue;
      if (!(n >= 0 && n <= (AA[k] as number))) fail("CMB-1:STORES-BOUNDED", `${k} ${n} (loadout ${AA[k]})`);
    }
  if (b?.fight && F && !b.flies && !flies(r)) {
    const B = b.fight;
    const spent = (Object.keys(F.stores) as (keyof Fight["stores"])[]).filter((k) => k !== "id" && F.stores[k] !== B.stores[k]);
    if (spent.length) fail("CMB-2:ONLY-THE-JET-FIGHTS", `${b.craft}${r.c.ejection ? " (ejected)" : ""}: spent ${spent.join(", ")}`);
    if (F.missiles > B.missiles || F.bombs > B.bombs) fail("CMB-2:ONLY-THE-JET-FIGHTS", `a weapon away from the ${fleet.active}`);
    if (settled && F.firing) fail("CMB-2:ONLY-THE-JET-FIGHTS", `the gun firing from the ${fleet.active}`);
  }
  // CMB-4: only the F-35 has an ejection seat — out of anything else, the key ejects nobody
  if (act === "eject" && b && b.craft !== "f35" && !b.ejected && r.c.ejection) fail("CMB-4:NO-SEAT", `ejected from the ${b.craft}`);
  if (b && !settled) for (const w of triggers(r, act, b)) fail("CMB-5:TRIGGERS", w);
  if (act === "end" && b?.fight) {
    const c = r.c;
    const left = [
      c.combat && "combat",
      c.radarSources.has("cmb") && "radar source",
      c.radarSweep && "radar sweep",
      c.gunBurst && `gun burst ${c.gunBurst}`,
      c.craftDamage && "damage",
      fleet.payload.f35 && `payload ${fleet.payload.f35}`,
      c.warAuto && "warAuto",
      c.icpt && "intercept",
      c.eotsPoint && "EOTS point",
      (c.s.shipMount === "target" || c.s.shipMount === "missile") && `mount ${c.s.shipMount}`,
    ].filter(Boolean);
    if (left.length) fail("CMB-3:END-RESETS", `left: ${left.join(", ")}`);
  }
  return out;
}

const spec = (causes: Map<string, string[]>, depth = DEPTH): ExploreSpec<Run> => {
  let path: string[] = [];
  return {
    setup: () => {
      path = [];
      return setup();
    },
    teardown: (r) => {
      if (r.c.combat) r.c.combatEnd();
      teardownWorld(r);
    },
    actions: ACTIONS.map((a) => ({ id: a.id, run: (r: Run) => (path.push(a.id), a.run(r)) })),
    key: (r) => {
      const F = fight(r);
      return `${flightKey(r.c)}|${F ? `${F.weapon}|${F.lock === null ? "free" : "lock"}|${F.stores.aim120}${F.stores.aim9x}` : "peace"}`;
    },
    before: (r): Before => ({
      craft: fleet.active,
      flies: flies(r),
      ejected: !!r.c.ejection,
      fight: fight(r),
      broken: flightViolations(r.c, { action: "-" }).map((x) => x.id),
    }),
    check: (r, action, before) => {
      const v = check(r, action, before as Before | undefined);
      for (const x of v) {
        const k = `${x.id} ${action.replace(/:settled$/, "")}`;
        if (!causes.has(k)) causes.set(k, [...path]);
      }
      return v;
    },
    settle: (r) => void r.fly(1 / 3),
    depth,
  };
};

/** the fight's coupled states, set as their own keys and tools set them (CMB-3's « end » from each) */
const COUPLED: ExploreAction<Run>[] = [
  { id: "war", run: ({ c }) => c.warAutoSet() },
  { id: "icpt", run: ({ c }) => c.icptStart() },
  {
    id: "eots-point",
    run: ({ c }) => {
      const g = c.geoNow();
      if (g) c.eotsPoint = { lat: g.lat + 0.01, lon: g.lon, h: 0 };
    },
  },
  { id: "view:target", run: ({ c }) => void (c.s.shipMount = "target") },
  { id: "hit", run: ({ c }) => c.damageHit("wingL", 0.3) },
];

describe("V7 — a fight, explored on the real controller", () => {
  test("the triggers' effects, and the end from each of the fight's coupled states, depth 2 (CMB-5, CMB-3)", () => {
    const causes = new Map<string, string[]>();
    const s = spec(causes, 2);
    const keep = new Set(["fire", "lock", "weapon", "cm", "gun", "end"]);
    // (the coupled states in the key: « end » tried from each)
    const key = (x: Run) =>
      `${s.key(x)}|${[x.c.icpt, x.c.eotsPoint, x.c.s.shipMount === "target", x.c.craftDamage].map((v) => (v ? 1 : 0)).join("")}`;
    const r = explore({ ...s, key, actions: [...s.actions.filter((a) => keep.has(a.id)), ...COUPLED] });
    // (each coupled state reached — the intercept, the EOTS point, the target's view, a hit: the key's last four digits —, so
    //  that « end » is tried from it; the war autopilot is a mission's, refused in a fight alone: « War autopilot: in a mission »)
    const flags = [...r.reached.keys()].map((k) => k.slice(-4));
    for (let i = 0; i < 4; i++) expect(flags.some((f) => f[i] === "1")).toBe(true);
    console.log(
      `  ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms; ${causes.size} cause(s)` +
        r.counterexamples.map((x) => `\n    [${x.when}] ${x.invariant}: ${x.why}  ← ${x.path.join(" › ")}`).join(""),
    );
    expect(r.thrown).toEqual([]);
    expect([...causes.keys()]).toEqual([]);
  });

  test("witness CMB-5: the weapon key that keeps the weapon — and a countermeasure not drawn — are seen", () => {
    const P = CameraController.prototype;
    const real = P.combatTrigger;
    P.combatTrigger = function (this: CameraController, what) {
      if (what === "weapon") return "kept";
      if (what === "cm" && this.combat) {
        const said = real.call(this, what);
        this.combat.cmOut.pop();
        return said;
      }
      return real.call(this, what);
    };
    const causes = new Map<string, string[]>();
    try {
      const s = spec(causes, 1);
      explore({ ...s, actions: s.actions.filter((a) => a.id === "weapon" || a.id === "cm") });
    } finally {
      P.combatTrigger = real;
    }
    const seen = [...causes.keys()].filter((k) => k.startsWith("CMB-5"));
    expect(seen.some((k) => k.endsWith(" weapon"))).toBe(true);
    expect(seen.some((k) => k.endsWith(" cm"))).toBe(true);
  });

  test(`the triggers, the ejection, Backspace, a change of craft and the end, up to depth ${DEPTH}`, () => {
    const causes = new Map<string, string[]>();
    const r = explore(spec(causes));
    console.log(
      `  ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms; ${causes.size} cause(s)` +
        r.counterexamples.map((x) => `\n    [${x.when}] ${x.invariant}: ${x.why}  ← ${x.path.join(" › ")}`).join(""),
    );
    expect(r.thrown).toEqual([]);
    expect([...causes.keys()]).toEqual([]);
  });

  // (rule 3's positive witnesses: a mutant of the real code each, put back after)
  const witness = (mutate: () => () => void, id: string) => {
    const causes = new Map<string, string[]>();
    const undo = mutate();
    try {
      explore(spec(causes));
    } finally {
      undo();
    }
    console.log(`  ${id}: ${[...causes.keys()].filter((k) => k.startsWith(id)).join(" · ") || "nothing seen"}`);
    expect([...causes.keys()].some((k) => k.startsWith(`${id} `))).toBe(true);
  };
  const swap =
    <T extends object, K extends keyof T>(o: T, k: K, v: T[K]) =>
    () => {
      const was = o[k];
      o[k] = v;
      return () => void (o[k] = was);
    };
  test("witness CMB-1: the countermeasures' count turned — more flares than carried", () =>
    witness(
      swap(CombatWorld.prototype, "countermeasure", function (this: CombatWorld) {
        this.stores.flares++;
        return true;
      }),
      "CMB-1:STORES-BOUNDED",
    ));
  test("witness CMB-2: the weapons' rule let go — the A320 and the abandoned jet fire again (before V7)", () =>
    witness(
      swap(CameraController.prototype, "weaponsRefusal", () => null),
      "CMB-2:ONLY-THE-JET-FIGHTS",
    ));
  test("witness CMB-4: the seat's craft check let go — the Ranger's pilot ejected", () => {
    const was = CameraController.prototype.eject;
    witness(
      swap(CameraController.prototype, "eject", function (this: CameraController) {
        const craft = fleet.active;
        fleet.active = "f35";
        try {
          return was.call(this);
        } finally {
          fleet.active = craft;
        }
      }),
      "CMB-4:NO-SEAT",
    );
  });
  test("witness CMB-3: the fight's end leaving its radar source", () => {
    const was = CameraController.prototype.combatEnd;
    witness(
      swap(CameraController.prototype, "combatEnd", function (this: CameraController) {
        const src = this.radarSources.get("cmb");
        was.call(this);
        if (src) this.radarSources.set("cmb", src);
      }),
      "CMB-3:END-RESETS",
    );
  });

  test("the triggers reach: a lock taken, an AIM-120 away on it, a flare out, the gun firing — on the F-35", () => {
    const r = setup();
    try {
      const W = r.c.combat!.world;
      // (the radar's next track each time: the world's airliner first, then a drone of the fight)
      for (let k = 0; k < 8 && W.lock === null; k++) r.c.combatTrigger("lock");
      expect(W.lock).not.toBeNull();
      const before = W.stores.aim120;
      r.c.combat!.weapon = "aim120";
      r.c.combatTrigger("fire");
      expect(W.stores.aim120).toBe(before - 1);
      const flares = W.stores.flares;
      r.c.combatTrigger("cm");
      expect(W.stores.flares).toBeLessThan(flares);
      r.c.gunBurst = 1;
      r.fly(1 / 3);
      expect(W.firing).toBe(true);
    } finally {
      r.c.combatEnd();
      teardownWorld(r);
    }
  });
});
