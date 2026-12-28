import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { ECAM_PROPS, ecamAction } from "../src/a320/ecam-acts";
import { ecamDo, ecamRows, jsysState } from "../src/controller/jsys-acts";
import { ourGroundPose } from "../src/game/place";
import { add, scale } from "../src/math/vec3";
import { readCrewCmd } from "../src/net/crewcmd";
import { readJsys } from "../src/net/instruments";
import { C_MPS, M_METRES } from "../src/units";
import { flight, resetFlights } from "./helpers/flight";

// An aircraft's systems from a crew tablet (docs/PLAN-CREW-COCKPIT.md CK3): an ECAM procedure's line read with its warning and turned
// into the overhead's switch (a320/ecam-acts.ts); the A320's engine fire handled line by line on its real systems (the fire's module,
// the ECAM) through the crew's path (controller/jsys-acts.ts); the snapshot's block checked; the order read as untrusted.

// (its real A320 flown for seconds: 1 to 2 s alone, over bun's 5 s when three sessions share the machine — 28 Dec 2026)
setDefaultTimeout(60_000);
afterEach(resetFlights);

const R = (t: string, c = "c") => ({ t, c });

test("a procedure's line: its warning above says which engine, which agent; the levers the pilot's; white lines and checks none", () => {
  const rows = [
    R("ENG 1 FIRE", "r"),
    R(" -THR LEVER 1.......IDLE"),
    R(" -ENG MASTER 1.......OFF"),
    R(" -ENG 1 FIRE P/B....PUSH"),
    R(" -AGENT 1 AFT 10 S.DISCH", "w"),
    R(" -AGENT 1..........DISCH"),
    R(" -ATC.............NOTIFY"),
    R("APU FIRE", "r"),
    R(" -AGENT............DISCH"),
    R("SMOKE AFT CARGO SMOKE", "r"),
    R(" -AGENT............DISCH"),
  ];
  expect(ecamAction(rows, 0)).toBeNull();
  expect(ecamAction(rows, 1)).toEqual({ kind: "pilot", what: "THR LEVER 1 IDLE" });
  expect(ecamAction(rows, 2)).toEqual({
    kind: "set",
    set: [{ prop: "controls/engines/engine/cutoff-switch", value: 1 }],
    what: "ENG MASTER 1 OFF",
  });
  expect(ecamAction(rows, 3)?.kind).toBe("set");
  expect(ecamAction(rows, 4)).toBeNull();
  const ag = ecamAction(rows, 5);
  expect(ag?.kind === "set" && ag.set.map((s) => s.prop)).toEqual([
    "controls/engines/engine/fire-btn",
    "controls/engines/engine/agent1-btn",
  ]);
  expect(ecamAction(rows, 6)).toBeNull();
  const apu = ecamAction(rows, 8);
  expect(apu?.kind === "set" && apu.set.at(-1)?.prop).toBe("controls/apu/agent-btn");
  const cargo = ecamAction(rows, 10);
  expect(cargo?.kind === "set" && cargo.set[0]?.prop).toBe("controls/fire/cargo/aftdisch");
  // (every switch an action names is one the pilot's game accepts)
  for (let i = 0; i < rows.length; i++) {
    const D = ecamAction(rows, i);
    if (D?.kind === "set") for (const s of D.set) expect(ECAM_PROPS.has(s.prop)).toBeTrue();
  }
  // (an agent under a condition — « •IF FIRE AFTER 23 S: »: still its engine's; before 2 Dec 2026 the condition was taken for the title)
  expect(
    ecamAction([R("ENG 1 FIRE", "r"), R(" -ATC.............NOTIFY"), R("•IF FIRE AFTER 23 S:", "w"), R(" -AGENT 2..........DISCH")], 3),
  ).toMatchObject({ what: "ENG 1 AGENT 2 DISCH" });
  // (engine 2's)
  expect(ecamAction([R("ENG 2 FIRE", "r"), R(" -AGENT 2..........DISCH")], 1)).toMatchObject({ what: "ENG 2 AGENT 2 DISCH" });
});

function cruise() {
  const g = ourGroundPose("earth", 40, -35, 0);
  const X = add(g.X, scale(g.up, 3048 / M_METRES));
  const run = flight({ ...g, X, vel: add(g.vel, scale(g.fwd, 128 / C_MPS)), landed: undefined }, false, "a320");
  run.c.s.flightMode = "plane";
  run.c.gearDown = false;
  run.c.gearExt = 0;
  run.c.gearInit = true;
  run.c.pilot.throttle = 0.62;
  run.fly(8);
  return run;
}

test("the A320's engine 1 fire done from the crew's path: master off, fire P/B, agent 1 after 10 s — the fire out, the warning gone", async () => {
  const { c, fly } = cruise();
  c.a320Fail!.fail(c.a320Props, "eng1-fire");
  const at = (s: string) => ecamRows(c).findIndex((r) => r.t.includes(s));
  // (the detection loops warm: the warning within seconds)
  for (let k = 0; k < 30 && at("ENG 1 FIRE") < 0; k++) fly(1);
  expect(at("ENG 1 FIRE")).toBe(0);
  console.log(
    `  the E/WD: ${ecamRows(c)
      .map((r) => `${r.c}:${r.t.trim()}`)
      .join(" | ")}`,
  );
  const J = jsysState(c)!;
  expect(J.ecam?.mw).toBeTrue();
  expect(J.ecam?.fails.map((f) => f.id)).toContain("eng1-fire");
  // the levers: the pilot's — refused from the tablet, done by his hand
  const lever = at("THR LEVER 1");
  const r0 = ecamDo(c, { line: lever, text: ecamRows(c)[lever]!.t });
  expect(typeof r0 === "object" && !r0.ok && r0.note).toContain("pilot's hand");
  c.pilot.throttle = 0;
  fly(1);
  const doLine = (s: string) => {
    const i = at(s);
    expect(i).toBeGreaterThan(0);
    return ecamDo(c, { line: i, text: ecamRows(c)[i]!.t });
  };
  expect(doLine("ENG MASTER 1")).toBe("ENG MASTER 1 OFF");
  fly(1);
  expect(doLine("ENG 1 FIRE P/B")).toBe("ENG 1 FIRE P/B PUSH");
  // (AGENT 1 AFT 10 S — white, a wait —; then cyan: discharged)
  fly(11);
  expect(doLine("AGENT 1..")).toBe("ENG 1 AGENT 1 DISCH");
  fly(5);
  const after = ecamRows(c).map((r) => r.t.trim());
  console.log(`  after: ${after.join(" | ")}; failures ${[...c.a320Fail!.active].join(",")}`);
  // (the fire out nine times in ten — agent 2 at a second, as the ECAM asks)
  if (c.a320Fail!.active.has("eng1-fire")) {
    fly(1);
    const i2 = at("AGENT 2");
    if (i2 >= 0) ecamDo(c, { line: i2, text: ecamRows(c)[i2]!.t });
    fly(5);
  }
  expect(c.a320Fail!.active.has("eng1-fire")).toBeFalse();
  expect(ecamRows(c).some((r) => r.t.trim() === "ENG 1 FIRE")).toBeFalse();
  // a line no longer there: refused, said so
  const gone = ecamDo(c, { line: 3, text: " -ENG 1 FIRE P/B....PUSH" });
  expect(typeof gone === "object" && !gone.ok).toBeTrue();
});

test("the order read as untrusted; the snapshot's block checked", () => {
  expect(readCrewCmd({ v: 1, id: "a", to: 1, act: "sys.ecam", args: { button: "clr" } }).ok).toBeTrue();
  expect(readCrewCmd({ v: 1, id: "a", to: 1, act: "sys.ecam", args: { line: 2, text: "x" } }).ok).toBeTrue();
  expect(readCrewCmd({ v: 1, id: "a", to: 1, act: "sys.ecam", args: { button: "throttle" } }).ok).toBeFalse();
  expect(readCrewCmd({ v: 1, id: "a", to: 1, act: "sys.ecam", args: { line: 99 } }).ok).toBeFalse();
  expect(readCrewCmd({ v: 1, id: "a", to: 1, act: "sys.extinguish", args: {} }).ok).toBeTrue();
  const J = readJsys({
    ecam: { ew: [{ t: "x".repeat(80), c: "red" }], memo: [], sts: { left: [], right: [] }, mw: true, mc: 1, page: null, fails: [] },
    dmg: { hp: { eng1: 0.5, wingL: "x" }, fire: [true, 1], out: [], bottles: 1.6, leak: -3, gearJammed: true },
  })!;
  expect(J.ecam!.ew[0]!.t.length).toBe(32);
  expect(J.ecam!.ew[0]!.c).toBe("r");
  expect(J.ecam!.mc).toBeFalse();
  expect(J.dmg!.hp).toEqual({ eng1: 0.5 });
  expect(J.dmg!.fire).toEqual([true, false]);
  expect(J.dmg!.bottles).toBe(2);
  expect(J.dmg!.leak).toBe(0);
  expect(readJsys(null)).toBeNull();
});
