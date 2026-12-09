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
  };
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
  if (act === "end" && b?.fight) {
    const c = r.c;
    const left = [
      c.combat && "combat",
      c.radarSources.has("cmb") && "radar source",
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

describe("V7 — a fight, explored on the real controller", () => {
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
