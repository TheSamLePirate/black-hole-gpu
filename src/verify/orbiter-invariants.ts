// The Space Shuttle's systems' invariants (docs/PLAN-NAVETTE-HELICOPTERES.md N10), read on the live state, not on the intentions of the code
// that made it; the explorer (tests/verify/orbiter-explore.test.ts) judges every sequence of switches, failures, phases and time by them.
//
//   ORB-1  every figure finite and within what it can be: tanks between empty and full, volts under a cell's own, pressures and speeds not
//          negative, doors 0…1, the cabin under the regulators' pressure;
//   ORB-2  the electricity comes from somewhere: a main bus alive has a cell running on it or on a bus tied to it; an alternating one, its
//          main bus and its inverter; what the cells give is what the living buses take;
//   ORB-3  a hydraulic system under pressure has its unit turning (or just stopped); as many as the flight is told of; the surfaces' share
//          grows with them;
//   ORB-4  what is burnt does not come back: hydrazine, boiler's water, ammonia, reactants, nitrogen, helium;
//   ORB-5  the lights are the state's own; the alarm sounds for a light not yet acknowledged, and only for one;
//   ORB-6  what is lost stays lost: a cell, a unit, a pump, a burnt bay;
//   ORB-7  the flight engineer's switches alone, nothing failed: no light;
//   ORB-8  a save read back is the same state;
//   ORB-10 the computers: a string flies with one computer that runs, and only that one speaks — the backup alone once engaged, never before —;
//          the flight is told so; one lost stays lost; no lamp for one switched off, the GPC light with a yellow one; a display fed by a
//          computer that runs, or crossed out;
//   ORB-9  the state reaches the crew the same: the figures __bh, TARS and the tablet read.
import type { Orbiter } from "../controller/orbiter";
import { feeds, statusMatrix } from "../shuttle/computers";
import {
  alarm,
  APU,
  at,
  CABIN,
  CELL,
  checkOrbiter,
  COOL,
  CRYO,
  dpsWorld,
  HYD,
  lights,
  type OrbiterState,
  surfacesOf,
} from "../shuttle/systems";

const U = [0, 1, 2] as const;
const n = (base: string, i: number, rest: string) => `${base}${i ? `[${i}]` : ""}/${rest}`;

export interface OrbiterSeen {
  before: OrbiterState | null;
  /** nothing failed, no switch moved but by the engineer, the bay as the phase has it */
  nominal: boolean;
}

export function orbiterViolations(O: Orbiter, seen: OrbiterSeen): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  const say = (id: string, why: string) => out.push({ id, why });
  const S = O.state,
    P = O.power,
    E = O.effects;
  const within = (id: string, name: string, x: number, lo: number, hi: number) => {
    if (!(x >= lo - 1e-9 && x <= hi + 1e-9)) say(id, `${name} ${x} out of ${lo}…${hi}`);
  };
  // ---- ORB-1
  S.o2.forEach((x, k) => within("ORB-1", `oxygen ${k + 1}`, x, 0, CRYO.o2));
  S.h2.forEach((x, k) => within("ORB-1", `hydrogen ${k + 1}`, x, 0, CRYO.h2));
  within("ORB-1", "supply water", S.supply, 0, COOL.supply);
  S.nh3.forEach((x) => within("ORB-1", "ammonia", x, 0, COOL.nh3Kg / 2));
  for (const i of U) {
    const a = S.apus[i]!;
    within("ORB-1", `unit ${i + 1}'s fuel`, a.fuel, 0, APU.fuel);
    within("ORB-1", `unit ${i + 1}'s water`, a.water, 0, APU.water);
    within("ORB-1", `unit ${i + 1}'s speed`, a.speed, 0, Number.POSITIVE_INFINITY);
    within("ORB-1", `unit ${i + 1}'s oil`, a.oil, -100, 460);
    within("ORB-1", `system ${i + 1}'s pressure`, S.hyd[i]!.psi, 0, 3200);
    within("ORB-1", `cell ${i + 1}'s stack`, S.cells[i]!.stack, -100, 400);
    within("ORB-1", `cell ${i + 1}'s volts`, P.volts[i]!, 0, CELL.open);
    within("ORB-1", `bay ${i + 1}'s heat`, S.bays[i]!.temp, -100, 300);
    within("ORB-1", `bay ${i + 1}'s smoke`, S.bays[i]!.smoke, 0, 1);
  }
  within("ORB-1", "the cabin's oxygen", S.cabin.o2, 0, CABIN.o2 + 0.05);
  within("ORB-1", "the cabin's pressure", S.cabin.o2 + S.cabin.n2, 0, CABIN.total + 0.05);
  within("ORB-1", "the cabin's heat", S.cabin.temp, -100, 200);
  S.freon.forEach((f) => within("ORB-1", "a Freon loop's outlet", f.out, 0, 190));
  S.he.forEach((x) => within("ORB-1", "helium", x, 0, 5000));
  for (const [k, x] of Object.entries(S.doors)) within("ORB-1", `the door ${k}`, x, 0, 1);
  for (const [k, v] of Object.entries(S.warm)) for (const x of v) within("ORB-1", `${k}'s heat`, x, -100, 100);
  // ---- ORB-2 (the switches as they stood when the power was figured: judged right after a step)
  const source = (i: number) => S.cells[i]!.on && at(S, n("electrical/fc", i, "bus-connector-status")) !== 0;
  const tied = U.filter((i) => at(S, n("electrical/bus", i, "tie-switch")) !== 0);
  for (const i of U) {
    const fed = source(i) || (tied.length > 1 && tied.includes(i) && tied.some(source));
    if (P.main[i]! > 1 !== fed) say("ORB-2", `main bus ${i + 1} at ${P.main[i]!.toFixed(1)} V, ${fed ? "fed" : "fed by nothing"}`);
    if (P.ac[i]! > 0 && P.main[i]! <= 24) say("ORB-2", `alternating bus ${i + 1} alive on a dead main bus`);
    if (P.kW[i]! > 0 && !source(i)) say("ORB-2", `cell ${i + 1} gives ${P.kW[i]!.toFixed(1)} kW, off`);
  }
  if (E.dark !== P.main.every((v) => v < 20)) say("ORB-2", `dark ${E.dark}, the buses at ${P.main.map((v) => v.toFixed(0))}`);
  // ---- ORB-3
  const up = U.filter((i) => S.hyd[i]!.psi > HYD.ok);
  for (const i of up)
    if (S.apus[i]!.speed < 10 && !S.apus[i]!.dead) say("ORB-3", `system ${i + 1} at ${S.hyd[i]!.psi.toFixed(0)} psi, its unit at rest`);
  if (E.hyd !== up.length) say("ORB-3", `${E.hyd} systems told, ${up.length} under pressure`);
  if (E.surfaces !== (E.fly ? surfacesOf(up.length) : 0)) say("ORB-3", `the surfaces at ${E.surfaces} on ${up.length} systems`);
  // ---- ORB-4, ORB-6
  const B = seen.before;
  if (B) {
    const less = (name: string, was: number, now: number) => {
      if (now > was + 1e-6) say("ORB-4", `${name} from ${was.toFixed(2)} back to ${now.toFixed(2)}`);
    };
    S.o2.forEach((x, k) => less("oxygen", B.o2[k]!, x));
    S.h2.forEach((x, k) => less("hydrogen", B.h2[k]!, x));
    S.nh3.forEach((x, k) => less("ammonia", B.nh3[k]!, x));
    S.n2.forEach((x, k) => less("nitrogen", B.n2[k]!, x));
    S.he.forEach((x, k) => less("helium", B.he[k]!, x));
    for (const i of U) {
      less(`unit ${i + 1}'s fuel`, B.apus[i]!.fuel, S.apus[i]!.fuel);
      less(`unit ${i + 1}'s water`, B.apus[i]!.water, S.apus[i]!.water);
      if (B.cells[i]!.dead && !S.cells[i]!.dead) say("ORB-6", `cell ${i + 1} back`);
      if (B.apus[i]!.dead && !S.apus[i]!.dead) say("ORB-6", `unit ${i + 1} back`);
      if (B.bays[i]!.lost && !S.bays[i]!.lost) say("ORB-6", `bay ${i + 1} back`);
      if (B.bays[i]!.halon && !S.bays[i]!.halon) say("ORB-6", `bay ${i + 1}'s bottle full again`);
    }
    for (const k of [0, 1]) if (B.freon[k]!.dead && !S.freon[k]!.dead) say("ORB-6", `loop ${k + 1}'s pump A back`);
  }
  for (const i of U) {
    if (S.cells[i]!.dead && S.cells[i]!.on) say("ORB-6", `cell ${i + 1} dead and running`);
    const was = B ? B.apus[i]! : null;
    if (S.apus[i]!.dead && was?.dead && S.apus[i]!.speed > was.speed + 1e-6) say("ORB-6", `unit ${i + 1} dead and speeding up`);
  }
  // ---- ORB-5
  const now = lights(S, P, O.phase);
  if (now.join() !== S.lit.join()) say("ORB-5", `lit ${S.lit.join()}; the state's: ${now.join()}`);
  if (S.heard.some((k) => !S.lit.includes(k))) say("ORB-5", `${S.heard.join()} acknowledged, ${S.lit.join()} lit`);
  if (alarm(S) !== S.lit.some((k) => !S.heard.includes(k))) say("ORB-5", "the alarm's own");
  // ---- ORB-7
  if (seen.nominal && S.lit.length) say("ORB-7", `${O.phase}, set by the engineer, nothing failed: ${S.lit.join()}`);
  // ---- ORB-10 (from the switches and the five themselves, not by computers.ts's own words)
  const D = S.dps;
  const alive = P.main.some((v) => v > 24);
  const runs = [1, 2, 3, 4, 5].map((g) => {
    const G = D.gpcs[g - 1]!;
    const bay = [0, 1, 2, 0, 1][g - 1]!;
    const mode = at(S, `dps/gpc${g}-mode-switch`);
    return (
      alive &&
      at(S, `dps/gpc${g}-power-switch`) !== 0 &&
      !G.dead &&
      !G.halt &&
      !G.load &&
      !S.bays[bay]!.lost &&
      (g === 5 ? mode >= 0 : mode === 1)
    );
  });
  const speaks = runs.map((r, k) => r && (k === 4 ? D.engaged : !D.engaged && at(S, `dps/gpc${k + 1}-bus-switch`) === 0));
  const strings = D.strings.map((g) => (D.engaged ? speaks[4]! : speaks[g - 1]!));
  if (strings.join() !== E.strings.join()) say("ORB-10", `strings ${E.strings.join()}, with a computer: ${strings.join()}`);
  if (E.fly !== strings.includes(true)) say("ORB-10", `told ${E.fly ? "flown" : "not flown"}, strings ${strings.join()}`);
  if (!E.fly && (E.surfaces > 0 || E.steer)) say("ORB-10", "no computer, and the surfaces or the nose wheel answer");
  if (D.engaged && runs.slice(0, 4).includes(true) && D.gpcs.slice(0, 4).every((G) => G.halt)) say("ORB-10", "a stopped primary runs");
  const M = statusMatrix(D, dpsWorld(S, P));
  M.forEach((row, i) =>
    row.forEach((x, j) => {
      const off = (g: number) => !alive || at(S, `dps/gpc${g}-power-switch`) === 0;
      if (x && (off(i + 1) || off(j + 1))) say("ORB-10", `lamp ${i + 1}-${j + 1} for a computer switched off`);
      if (x && i !== j && !runs[i]) say("ORB-10", `computer ${i + 1} votes and does not run`);
    }),
  );
  for (const g of [1, 2, 3, 4, 5]) {
    const G = D.gpcs[g - 1]!;
    if (G.dead && alive && at(S, `dps/gpc${g}-power-switch`) !== 0 && !M[g - 1]![g - 1]) say("ORB-10", `computer ${g} lost, its lamp out`);
    if (B && B.dps.gpcs[g - 1]!.dead && !G.dead) say("ORB-10", `computer ${g} back`);
  }
  if (S.lit.includes("gpc-hardware-fault") !== M.some((r, i) => r[i]))
    say("ORB-10", "the GPC light without its yellow lamp, or that without it");
  for (const crt of [1, 2, 3, 4])
    for (const sm of [false, true]) {
      const g = feeds(D, dpsWorld(S, P), crt, sm, S.phase === "orbit");
      if (g !== null && !runs[g - 1]) say("ORB-10", `display ${crt} fed by computer ${g}, which does not run`);
    }
  // ---- ORB-8
  const back = JSON.parse(JSON.stringify(S));
  if (!checkOrbiter(back)) say("ORB-8", "its save refused");
  return out;
}
