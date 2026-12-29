import { afterEach, expect, test } from "bun:test";
import { activitiesLeft } from "../src/controller/activity";
import { gcasForget } from "../src/controller/gcas";
import { advanceFrameClock } from "../src/frameclock";
import { AAR, aarNew, aarStep, basketFree, gapOf, hoseDir, trailPoint } from "../src/game/aar";
import { fleet } from "../src/fleet";
import { tcasAdvise } from "../src/radar/tcas";
import { VESSELS } from "../src/vessels";
import { cruise } from "./helpers/envelope";
import { resetFlights } from "./helpers/flight";

// The air refuelling (game/aar.ts, controller/aar.ts): the basket's contact — locked at a walking pace, bounced off too
// fast, missed off-centre —, the fuel flowing while the hose is in its range, the breakaway past it; then flown behind
// the tanker by the jet's systems (auto), by them and the throttle (assisted), the HUD's cues alone (manual).

afterEach(() => {
  resetFlights();
  gcasForget();
});

const along = (d: number, from = trailPoint("right")) => {
  const a = hoseDir().map((x) => -x);
  return a.map((x, k) => from[k]! - x * d);
};

test("the basket: locked at a walking pace on its axis, bounced off too fast, missed off-centre; the fuel in its range", () => {
  // (a still basket — the time where its wander is nil enough — approached on its axis at 1 m/s)
  const run = (v: number, off: number[]) => {
    const s = aarNew("right", 600);
    s.cleared = true;
    const ev: string[] = [];
    for (let k = 0; k < 200; k++) {
      // (flown at the basket where it is — its bow wave's push followed)
      const tip = along(3 - (v * k) / 30, s.basket).map((x, i) => x + (off[i] ?? 0));
      ev.push(...aarStep(s, tip, 0, 1 / 30));
      if (s.phase === "contact" || ev.length) break;
    }
    return { s, ev };
  };
  const soft = run(1, [0, 0, 0]);
  expect(soft.ev).toContain("contact");
  expect(soft.s.phase).toBe("contact");
  expect(run(3.5, [0, 0, 0]).ev).toContain("toofast");
  expect(run(1, [0.7, 0, 0]).ev).toContain("rim");
  // locked: pushed 2 m in, the fuel flows — 600 kg in 30 s —, the tanks full
  const s = soft.s;
  const ev: string[] = [];
  for (let k = 0; k < 40 * 30; k++) ev.push(...aarStep(s, along(-2, s.ref), 0, 1 / 30));
  expect(ev).toContain("flow");
  expect(ev).toContain("full");
  expect(s.given).toBeCloseTo(600, 0);
  // (pushed past the hose's whip: a breakaway)
  const b = aarNew("right", 600);
  b.phase = "contact";
  expect(aarStep(b, along(-(AAR.whip + 0.5), b.ref), 0, 1 / 30)).toContain("breakaway");
  // the bow wave: the basket pushed up as the probe comes within its reach
  const free = basketFree("right", 0, null);
  const near = basketFree("right", 0, along(1));
  expect(near[2]! - free[2]!).toBeGreaterThan(0.1);
  expect(gapOf(along(4), trailPoint("right")).along).toBeCloseTo(4, 5);
});

/** A refuelling flown from a tanker set 1.5 km ahead: the stage, the phases met, the fuel taken; `input` the pilot's. */
function refuel(
  mode: "auto" | "assisted" | "manual",
  seconds: number,
  input?: (t: number, c: ReturnType<typeof cruise>["c"]) => { throttle?: number },
  after = 0,
) {
  const { c, fly } = cruise(6000, 215, 0.7);
  c.jetToggle("ap");
  c.jetToggle("athr");
  c.s.f35AarMode = mode;
  const full = VESSELS.f35.fuelKg!;
  fleet.fuel.f35 = full - 800;
  const said: string[] = [];
  c.onRadio = (s) => said.push(s);
  c.onPilotMessage = (s) => said.push(s);
  expect(c.tankerStart({ near: true })).toMatch(/TEXACO 11/);
  const seen = new Set<string>();
  let tMax = 0,
    worst = 0,
    bank = 0,
    hoseT = 0,
    ra = 0;
  const pin = c.pilotInput.bind(c);
  let t = 0;
  c.pilotInput = (pad) => ({ ...pin(pad), ...(input?.(t, c) ?? {}) });
  fly(seconds, () => {
    t += 1 / 30;
    const A = c.aar;
    if (A) {
      seen.add(`${A.stage}:${A.s.phase}`);
      // (the tanker's bank while it refuels us — its roll-out given 10 s, if it was in a turn)
      if (A.stage === "hose" && A.leftAt === null && (hoseT += 1 / 30) > 10) {
        const q = c.combat!.world.targets.find((x) => x.id === A.tanker)!;
        bank = Math.max(bank, Math.acos(Math.min(1, q.up[2])) * (180 / Math.PI));
      }
      // (the TCAS in TA ONLY while it refuels — the rendezvous too —: no "Climb, climb!" for the tanker metres ahead)
      ra += (c.tcas ?? []).filter((a) => a.level === "RA").length;
      if (A.s.phase === "contact") {
        tMax = Math.max(tMax, A.s.takeup);
        worst = Math.max(worst, A.s.closure);
      }
    }
    return !c.aar && seen.size > 1;
  });
  // (then `after` s more, the session over, a few metres behind and below the tanker: the RAs against it — and those
  // its TCAS would give on TA/RA at once, the race the e2e met 1 run in 3 on 24 Nov 2026: "Descend, descend!" just
  // after the departure)
  let raAfter = 0,
    raBare = 0,
    held = 0;
  const tankerId = c.aarTaHold?.id;
  if (after > 0)
    fly(after, () => {
      raAfter += (c.tcas ?? []).filter((a) => a.level === "RA").length;
      if (c.aarTaHold) held += 1 / 30;
      const P = c.combatPlayer();
      const q = c.combat?.world.targets.find((x) => `cmb:${x.id}` === tankerId);
      if (P && q) {
        const r = [0, 1, 2].map((k) => q.p[k]! - P.p[k]!) as [number, number, number];
        raBare +=
          tcasAdvise(P.v as [number, number, number], 6000, [{ id: "tk", r, v: q.v as [number, number, number] }])[0]?.level === "RA"
            ? 1
            : 0;
      }
      return false;
    });
  c.pilotInput = pin;
  return { c, said, seen, tMax, full, bank, ra, raAfter, raBare, held };
}

test("auto: the jet's systems fly it — pre-contact, the contact, the fuel taken, back out, cleared to depart", () => {
  const { c, said, seen, full, bank, ra, raAfter, raBare, held } = refuel("auto", 400, undefined, 40);
  console.log(`  ${[...seen].join(" → ")} · ${said.filter((s) => /TEXACO|Refuel/.test(s)).join(" · ")}`);
  expect(seen.has("hose:contact")).toBe(true);
  expect(said.some((s) => /fuel flowing/.test(s))).toBe(true);
  expect(said.some((s) => /transfer complete/.test(s))).toBe(true);
  expect(said.some((s) => /cleared to depart/.test(s))).toBe(true);
  expect(c.aar ?? null).toBeNull();
  // (the 800 kg taken, less what was burnt flying to it and back)
  expect(fleet.fuel.f35!).toBeGreaterThan(full - 400);
  expect(c.gcas?.escape ?? null).toBeNull();
  // (the tanker held straight and level while it refuels: no turn, no disconnect for it)
  expect(bank).toBeLessThan(1);
  // (no resolution advisory against the tanker — 14 Nov 2026: some 3 000 steps of them through the contact before)
  expect(ra).toBe(0);
  // (nor in the 40 s after the departure: TA ONLY held until clear of it — 24 Nov 2026)
  console.log(
    `  after the departure: ${raAfter} RA steps (TA ONLY held ${held.toFixed(1)} s); on TA/RA at once, ${raBare} steps would have been`,
  );
  expect(raAfter).toBe(0);
}, 300_000);

test("assisted: held on the basket's line, the throttle closes — forward in, back out once full", () => {
  // (the pilot: forward once cleared until locked and the hose some 2 m in; then nothing; back once full)
  const { said, seen, bank } = refuel("assisted", 400, (_t, c) => {
    const A = c.aar as (NonNullable<typeof c.aar> & { backing?: boolean }) | null | undefined;
    if (!A || A.stage !== "hose") return {};
    if (A.s.full || A.leftAt !== null) return { throttle: -1 };
    if (A.s.phase === "contact") return { throttle: A.s.takeup < 2 ? 0.8 : 0 };
    // (missed — the tip past the basket —: back out to pre-contact, then in again)
    const along = gapOf(A.s.tip, A.s.basket).along;
    if (along < 0) A.backing = true;
    if (A.backing && along > AAR.astern) A.backing = false;
    if (A.backing) return { throttle: -1 };
    return { throttle: A.s.cleared ? 0.7 : 0 };
  });
  console.log(`  ${[...seen].join(" → ")} · ${said.filter((s) => /TEXACO/.test(s)).join(" · ")}`);
  expect(seen.has("hose:contact")).toBe(true);
  expect(said.some((s) => /transfer complete/.test(s))).toBe(true);
  expect(said.some((s) => /breakaway/.test(s))).toBe(false);
  expect(bank).toBeLessThan(1);
  expect(said.some((s) => /turning/.test(s))).toBe(false);
}, 300_000);

test("auto on uneven frames — 8, 8 and 25 ms by turns, as the game's —: cleared, the contact, the fuel taken (14 Nov 2026)", () => {
  // (our speed read from our places over the wrong step beat the throttle from cut to full: never cleared in the game, while the
  // even steps above flew it)
  const { c } = cruise(6000, 215, 0.7);
  c.jetModes.alt = Math.round(c.geoNow()!.alt);
  c.jetModes.hdg = c.attitudeNow().heading;
  c.jetToggle("athr");
  c.s.f35AarMode = "auto";
  fleet.fuel.f35 = VESSELS.f35.fuelKg! - 800;
  const said: string[] = [];
  c.onRadio = (s) => said.push(s);
  expect(c.tankerStart({ near: true })).toMatch(/TEXACO 11/);
  const steps = [1 / 120, 1 / 120, 1 / 40];
  const seen = new Set<string>();
  for (let i = 0, t = 0; t < 300; i++) {
    const dt = steps[i % 3]!;
    t += dt;
    advanceFrameClock(dt * 1000);
    c.flyShip(dt, null as never);
    if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
    const A = c.aar;
    if (A) seen.add(`${A.stage}:${A.s.phase}`);
    if (!A && seen.size > 1) break;
  }
  console.log(`  ${[...seen].join(" → ")}`);
  expect(seen.has("hose:contact")).toBe(true);
  expect(said.some((s) => /transfer complete/.test(s))).toBe(true);
}, 300_000);

test("assisted with continuous throttle, high altitude (10 km) and windy auto, and hose-to-pod alignment", () => {
  // (1) assisted holding throttle continuously once cleared: connects cleanly without missing or overshooting 7.5 m past the basket
  const held = refuel("assisted", 250, (_t, c) => {
    const A = c.aar;
    if (!A || A.stage !== "hose") return {};
    if (A.s.full || A.leftAt !== null) return { throttle: -1 };
    if (A.s.phase === "contact") return { throttle: A.s.takeup < 2 ? 0.8 : 0 };
    return { throttle: A.s.cleared ? 1 : 0 };
  });
  expect(held.seen.has("hose:contact")).toBe(true);
  expect(held.said.some((s) => /transfer complete/.test(s))).toBe(true);
  expect(held.said.some((s) => /missed/.test(s))).toBe(false);

  // (2) auto at 10 000 m (lower dynamic pressure, slower pitch/gamma response) and in windy crosswind (crabbed probe)
  for (const [alt, weather] of [
    [10_000, "fair"],
    [6000, "windy"],
  ] as const) {
    resetFlights();
    gcasForget();
    const { c, fly } = cruise(alt, 215, 0.7);
    c.jetToggle("ap");
    c.jetToggle("athr");
    c.s.f35AarMode = "auto";
    c.s.weather = weather;
    fleet.fuel.f35 = VESSELS.f35.fuelKg! - 800;
    const said: string[] = [];
    c.onRadio = (s) => said.push(s);
    expect(c.tankerStart({ near: true })).toMatch(/TEXACO 11/);
    let contacted = false;
    let podErr = Infinity;
    fly(300, () => {
      const A = c.aar;
      if (A?.s.phase === "contact" && !contacted) {
        contacted = true;
        const ships = c.combatShips();
        const mrtt = ships.find((s) => s.id === "mrtt");
        const lamps = ships.filter((s) => s.id.startsWith("lamp-"));
        if (mrtt && lamps[1]) {
          const pod = [-AAR.pod.x, AAR.pod.y, AAR.pod.z - AAR.pod.len / 2];
          const exp = [0, 1, 2].map(
            (k) => mrtt.rel[k]! + mrtt.axes[0][k]! * pod[0]! + mrtt.axes[1][k]! * pod[1]! + mrtt.axes[2][k]! * pod[2]!,
          );
          podErr = Math.hypot(...exp.map((v, k) => v - lamps[1]!.rel[k]!));
        }
      }
      return !A && contacted;
    });
    expect(contacted).toBe(true);
    expect(said.some((s) => /transfer complete/.test(s))).toBe(true);
    expect(podErr).toBeLessThan(0.1);
  }
}, 300_000);

test("another craft taken: the tanker's world goes with the F-35 — its weapons stood over the Lander's HUD on the Moon (29 Dec 2026)", () => {
  const { c } = cruise(6000, 215, 0.7);
  expect(c.tankerStart({ near: true })).toMatch(/TEXACO 11/);
  expect(c.combat?.def.id).toBe("tanker");
  expect(activitiesLeft(c, "lander")).toContain("what was flown in the craft left has ended");
  expect(c.combat).toBeNull();
});
