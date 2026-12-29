import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { fcuAct, fcuState } from "../src/controller/fcu-acts";
import { ourGroundPose } from "../src/game/place";
import { add, scale } from "../src/math/vec3";
import { readCrewCmd } from "../src/net/crewcmd";
import { readFcu, readInstruments } from "../src/net/instruments";
import { A320_FCU, type A320FcuKey, type VisualAssistSnapshot } from "../src/ui/visual-assist-pure";
import { C_MPS, M_METRES } from "../src/units";
import { flight, resetFlights } from "./helpers/flight";

// The A320's FCU from a crew tablet (docs/PLAN-CREW-COCKPIT.md CK2 — controller/fcu-acts.ts): each knob turned, set, pushed (managed),
// pulled (selected), each button, its windows and the FMA read back — the same FMGC calls as its cockpit's FCU; the order read as
// untrusted; the snapshot's block checked.

// (its real A320 flown for seconds: 1 to 2 s alone, over bun's 5 s when three sessions share the machine — 28 Dec 2026)
setDefaultTimeout(60_000);
afterEach(resetFlights);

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

test("the FCU's buttons: AP1, A/THR, LOC then APPR, EXPED, the switches — each lit as the FMGC says", () => {
  const { c, fly } = cruise();
  expect(fcuAct(c, { button: "ap1" })).toBe("AP1 on");
  expect(fcuAct(c, { button: "athr" })).toBe("A/THR on");
  fly(1);
  let S = fcuState(c)!;
  expect(S.ap1 && S.athr).toBeTrue();
  // (engaged with no mode: HDG and V/S at what is flown)
  expect(S.lat).toBe("HDG");
  expect(S.vert).toBe("V/S");
  expect(fcuAct(c, { button: "loc" })).toBe("LOC armed");
  expect(fcuAct(c, { button: "appr" })).toBe("APPR armed");
  S = fcuState(c)!;
  expect(S.appr && S.loc).toBeTrue();
  expect(fcuAct(c, { button: "appr" })).toBe("APPR off");
  expect(fcuAct(c, { button: "exped" })).toBe("EXPED on");
  expect(fcuAct(c, { button: "trkFpa" })).toBe("TRK-FPA");
  expect(fcuState(c)!.lat).toBe("TRK");
  expect(fcuAct(c, { button: "trkFpa" })).toBe("HDG-V/S");
  expect(fcuAct(c, { button: "altStep" })).toBe("ALT step 1000 ft");
  expect(String(fcuAct(c, { button: "spdMach" }))).toMatch(/^MACH 0\.\d\d$/);
  fcuAct(c, { button: "spdMach" });
  expect(fcuAct(c, { button: "fd2" })).toBe("FD2 off");
});

test("the FCU's knobs: turned and set preselect, pulled selects, pushed manages; V/S pushed levels off", () => {
  const { c, fly } = cruise();
  fcuAct(c, { button: "ap1" });
  fcuAct(c, { button: "athr" });
  fly(1);
  // the altitude: set (100 ft steps), pulled — OP CLB
  expect(fcuAct(c, { knob: "alt", op: "set", value: 15_040 })).toBe("FCU ALT 15000 ft");
  expect(String(fcuAct(c, { knob: "alt", op: "pull" }))).toContain("OP CLB");
  // the heading: set, then pulled — the preselection kept (45 s), HDG
  fcuAct(c, { knob: "hdg", op: "set", value: 275 });
  fcuAct(c, { knob: "hdg", op: "pull" });
  let S = fcuState(c)!;
  expect(S.hdg).toBe(275);
  expect(S.hdgManaged).toBeFalse();
  expect(S.lat).toBe("HDG");
  // turned: 10 notches, one degree each
  expect(fcuAct(c, { knob: "hdg", op: "turn", n: -10 })).toBe("FCU HDG 265°");
  // the speed: pulled — selected —, then set, then pushed back to managed
  fcuAct(c, { knob: "spd", op: "pull" });
  expect(fcuAct(c, { knob: "spd", op: "set", value: 250 })).toBe("FCU SPD 250 kt");
  expect(fcuState(c)!.spdManaged).toBeFalse();
  fcuAct(c, { knob: "spd", op: "push" });
  expect(fcuState(c)!.spdManaged).toBeTrue();
  // V/S: set then pulled — V/S at the window's —; pushed: a level-off (0)
  fcuAct(c, { knob: "vs", op: "pull" });
  expect(fcuAct(c, { knob: "vs", op: "set", value: 1200 })).toBe("FCU VS 1200 ft/min");
  S = fcuState(c)!;
  expect(S.vert).toBe("V/S");
  fcuAct(c, { knob: "vs", op: "push" });
  expect(fcuState(c)!.vs).toBe(0);
  // HDG pushed with no plan: refused, said so
  const r = fcuAct(c, { knob: "hdg", op: "push" });
  expect(typeof r === "object" && !r.ok).toBeTrue();
});

test("another craft: the FCU refused; the order read as untrusted; the snapshot's block checked", () => {
  // (the order: its knob, op and button against the catalogue's enums)
  expect(readCrewCmd({ v: 1, id: "a", to: 1, act: "ap.fcu", args: { knob: "alt", op: "pull" } }).ok).toBeTrue();
  expect(readCrewCmd({ v: 1, id: "a", to: 1, act: "ap.fcu", args: { button: "ap1" } }).ok).toBeTrue();
  expect(readCrewCmd({ v: 1, id: "a", to: 1, act: "ap.fcu", args: { button: "throttle" } }).ok).toBeFalse();
  expect(readCrewCmd({ v: 1, id: "a", to: 1, act: "ap.fcu", args: { knob: "alt", value: 1e6 } }).ok).toBeFalse();
  // (the block: every figure finite, or none)
  expect(readFcu({ spd: 250 })).toBeNull();
  const full = { spd: 250, mach: 0.7, hdg: 90, alt: 15000, altStep: 100, vs: 0, fpa: 0, ap1: true, lat: "NAV", vert: "x".repeat(99) };
  const F = readFcu(full)!;
  expect(F.ap1).toBeTrue();
  expect(F.ap2).toBeFalse();
  expect(F.vert.length).toBe(24);
  const snap = readInstruments({ v: 1, t: 1, body: "earth", metrics: {}, geo: null, radar: null, route: [], ahead: [], fcu: full });
  expect(snap?.fcu?.lat).toBe("NAV");
});

test("the visual copilot's deck: every button of its FCU does what it says (FD, LOC and APPR did nothing before 29 Dec 2026)", () => {
  const { c, fly } = cruise();
  type Snap = NonNullable<VisualAssistSnapshot["a320"]>;
  const press = (k: A320FcuKey) => {
    const S = fcuState(c)!;
    const a = { ...S, mach: S.machMode ? S.mach : null, fpa: S.trkFpa ? S.fpa : null } as unknown as Snap;
    for (const ask of A320_FCU[k](a)) expect([k, typeof fcuAct(c, ask)]).toEqual([k, "string"]);
    return fcuState(c)!;
  };
  const S0 = fcuState(c)!;
  expect([S0.fd1, S0.fd2]).toEqual([true, true]);
  // (one lamp for the two directors: out together, on together — and out when one alone is lit)
  let S = press("fd");
  expect([S.fd1, S.fd2]).toEqual([false, false]);
  S = press("fd");
  expect([S.fd1, S.fd2]).toEqual([true, true]);
  fcuAct(c, { button: "fd2" });
  S = press("fd");
  expect([S.fd1, S.fd2]).toEqual([false, false]);
  expect(press("ap1").ap1).toBeTrue();
  expect(press("athr").athr).toBeTrue();
  fly(1);
  expect(press("loc").loc).toBeTrue();
  expect(press("loc").loc).toBeFalse();
  expect(press("appr").appr).toBeTrue();
  press("appr");
  expect(press("exped").exped).toBeTrue();
  press("exped");
  // the knobs: ten knots, ten degrees, a thousand feet whatever the knob's step (it moved a hundred), five hundred feet a minute
  for (const [up, down, w, d] of [
    ["spdUp", "spdDown", "spd", 10],
    ["hdgUp", "hdgDown", "hdg", 10],
    ["altUp", "altDown", "alt", 1000],
    ["vsUp", "vsDown", "vs", 500],
  ] as const) {
    const from = fcuState(c)![w];
    const turned = press(up)[w] - from;
    expect([w, w === "hdg" ? (turned + 360) % 360 : turned]).toEqual([w, d]);
    expect(press(down)[w]).toBe(from);
  }
  expect(press("altUp").alt - S.alt).toBe(1000);
  // selected, then managed
  expect(press("spdPull").spdManaged).toBeFalse();
  expect(press("spdPush").spdManaged).toBeTrue();
  expect(press("hdgPull").lat).toBe("HDG");
  expect(press("altPull").vert).toMatch(/OP (CLB|DES)/);
  expect(press("vsPull").vert).toBe("V/S");
  expect(press("vsPush").vs).toBe(0);
  // (in Mach the knob turns hundredths, in path tenths of a degree)
  fcuAct(c, { button: "spdMach" });
  const m = fcuState(c)!.mach;
  expect(press("spdUp").mach - m).toBeCloseTo(0.01, 6);
  fcuAct(c, { button: "trkFpa" });
  const f = fcuState(c)!.fpa;
  expect(press("vsUp").fpa - f).toBeCloseTo(0.5, 6);
});
