import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { ourGroundPose } from "../src/game/place";
import { ACTS, readCrewCmd, sayOf } from "../src/net/crewcmd";
import { A320_ACTS } from "../src/net/crewcmd-a320";
import { setGroundRelief } from "../src/system/our-surface";
import { A320_RUN } from "../src/ui/crew-a320";
import { RUN } from "../src/ui/crew-exec";
import { console_, sent } from "./helpers/crew-console";
import { flight, resetFlights } from "./helpers/flight";

// The A320's pedestal from the crew's console (docs/PLAN-CREW-TOUS-APPAREILS.md L5): each lever set on the real controller, read back as the
// console reads it; the cockpit's own refusals; another craft's never.
setDefaultTimeout(60_000);
afterEach(() => {
  setGroundRelief("earth", null);
  resetFlights();
});
function onRunway(vessel: "a320" | "f35") {
  setGroundRelief("earth", () => 702);
  const run = flight(ourGroundPose("earth", 34.905, -117.884, 0), false, vessel);
  run.c.s.wind = 0;
  run.c.onJetStart = () => {};
  run.fly(1);
  return { ...run, ...console_(run.c, { setFlaps: (f: number) => void (run.c.airFlight.cfg.flaps = f) }) };
}

test("the catalogue: each lever's words both ways, its notches alone", () => {
  for (const k of Object.keys(A320_ACTS)) {
    expect(ACTS[k as keyof typeof ACTS].fam).toBe("a320");
    expect(RUN[k as keyof typeof RUN]).toBe(A320_RUN[k as keyof typeof A320_RUN]);
  }
  expect(sayOf("a32.flaps", { lever: 4 })).toEqual({ fr: "volets FULL", en: "flaps FULL" });
  for (const lever of [5, 1.5, -1]) expect(readCrewCmd({ v: 1, id: "a", to: 0, act: "a32.flaps", args: { lever } }).ok).toBeFalse();
});

test("on the ground: every lever set, then read on the console", async () => {
  const { c, fly, yes } = onRunway("a320");
  // (read half a second later: held by the game, not only written)
  const at = () => (fly(0.5), sent(c).a32!);
  for (const lever of [0, 1, 2, 3, 4]) {
    await yes("a32.flaps", { lever });
    expect(at().flaps).toBe(lever);
  }
  for (const pos of [0.5, 1, 0]) {
    await yes("a32.speedBrake", { pos });
    expect(at().brake).toBe(pos);
  }
  for (const arm of [true, false]) {
    await yes("a32.spoilers", { arm });
    expect(at().armed).toBe(arm);
  }
  for (const n of [1, 2, 3, 0]) {
    await yes("a32.autobrake", { at: n });
    expect(at().auto).toBe(n);
  }
  for (const on of [true, false]) {
    await yes("a32.park", { on });
    expect(at().park).toBe(on);
  }
  await yes("a32.reverse", { on: true });
  expect(at().reverse).toBeTrue();
  // (asked again: already so, not stowed — the pilot's key would)
  await yes("a32.reverse", { on: true });
  expect(at().reverse).toBeTrue();
  await yes("a32.reverse", { on: false });
  expect(at()).toMatchObject({ reverse: false, ground: true });
  fly(0.1);
});

test("in the air: no reversers, no MAX autobrake; another craft: none of them", async () => {
  const { c, no } = onRunway("a320");
  c.rolling = null as never;
  const was = c.ourLanded;
  c.ourLanded = null as never;
  expect(await no("a32.reverse", { on: true })).toContain("ground only");
  expect(await no("a32.autobrake", { at: 3 })).toContain("ground only");
  c.ourLanded = was;
  resetFlights();
  const jet = onRunway("f35");
  await jet.no("a32.park", { on: true });
  expect(sent(jet.c).a32).toBeUndefined();
});
