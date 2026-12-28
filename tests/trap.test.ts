import { afterEach, describe, expect, test } from "bun:test";
import { CARRIER, carrierPose, fromDeck, LANDING, readDeck, toDeck } from "../src/game/carrier";
import { putDeck } from "../src/controller/carriers";
import { axisOf, gradePass, HOOK, newTrapRun, trapStep, wireCaught } from "../src/game/trap";
import { applyF35Variant } from "../src/f35/variant";
import { fleet } from "../src/fleet";
import { VESSELS } from "../src/vessels";
import { setPlatforms } from "../src/system/our-surface";
import { cruise } from "./helpers/envelope";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { resetFlights } from "./helpers/flight";

// The F-35C on the Ford (docs/PLAN-AVIATION-AAA.md, M3; game/trap.ts, controller/trap.ts): its hook catching a wire
// as it crosses it on the deck, the LSO's grade of a pass; launched by the bow catapult, off at 72 m/s over the deck
// and climbing; from 9 km off, the autopilot onto the angled deck's axis, down the glide path, the hook catching a
// wire, stopped within the arresting gear's run, graded; with its hook up, a bolter — round again, trapped.

afterEach(() => {
  resetFlights();
  setPlatforms("earth", []);
  applyF35Variant("B");
  delete (fleet.fuel as Record<string, number>).f35;
});

const D = Math.PI / 180;
const L = LANDING.ford!;
const L0 = L;
const A = axisOf(L);
const deckY = CARRIER.ford.deck;
/** A deck point s along the landing axis from the aim [m], e across it to port, h over the deck. */
const onAxis = (s: number, e = 0, h = 0.3): [number, number, number] => [
  L.aim[0] + A.ax[0] * s + A.across[0] * e,
  deckY + h,
  L.aim[1] + A.ax[1] * s + A.across[1] * e,
];

describe("the wires and the grade", () => {
  test("a wire caught crossing it on the deck, within the landing area; none in the air, none off its width", () => {
    const [w1, w2, w3] = A.wires;
    console.log(`  the wires ${A.wires.map((w) => w.toFixed(1)).join(", ")} m along the axis from the hook's aim`);
    expect(wireCaught("ford", onAxis(w1! - 1), onAxis(w1! + 1))).toBe(1);
    expect(wireCaught("ford", onAxis(w2! - 1), onAxis(w2! + 1))).toBe(2);
    expect(wireCaught("ford", onAxis(w3! - 1), onAxis(w3! + 1))).toBe(3);
    expect(wireCaught("ford", onAxis(w2! - 1, 0, HOOK.reach + 1), onAxis(w2! + 1, 0, HOOK.reach + 1))).toBe(0);
    expect(wireCaught("ford", onAxis(w2! - 1, L.half + 2), onAxis(w2! + 1, L.half + 2))).toBe(0);
    expect(wireCaught("ford", onAxis(w2! + 1), onAxis(w2! - 1))).toBe(0);
  });

  test("a wire caught with the wheels still over the deck: the nose put down onto it, not a level flight path at full power", () => {
    // (promo-mission runs 2 and 6, 2 Dec 2026: caught 3 m over the deck, a level path asked — the jet climbed 2 m, pitched
    // up 30° and tipped over)
    const sp = { kind: "ford" as const, lat: 43, lon: 6, heading: 90, speed: 12, t0: 0, seed: 1 };
    const P = carrierPose(sp, 0, 0);
    const at = onAxis(A.wires[1]! + 1, 0, 3);
    const own = (wheels: boolean) => ({
      p: fromDeck(P, wheels ? onAxis(A.wires[1]! + 1, 0, 0.3) : at),
      v: P.v,
      V: 70,
      hook: onAxis(A.wires[1]! + 1, 0, 0.5),
      down: true,
      caught: true,
    });
    const D_ = 180 / Math.PI;
    const air = trapStep({ ...newTrapRun("ford"), phase: "final" }, own(false), sp, P, 65, 0.05)!;
    const deck = trapStep({ ...newTrapRun("ford"), phase: "final" }, own(true), sp, P, 65, 0.05)!;
    // (on the wheels, not yet caught: level, the bolter's insurance)
    const rolling = trapStep({ ...newTrapRun("ford"), phase: "final" }, { ...own(true), caught: false }, sp, P, 65, 0.05)!;
    console.log(
      `  caught in the air: ${(air.gamma * D_).toFixed(1)}°; caught on the wheels: ${(deck.gamma * D_).toFixed(1)}°; rolling, not caught: ${(rolling.gamma * D_).toFixed(1)}°`,
    );
    // (caught: the nose down in the air and on the wheels — run 8, 3 Dec 2026: a level path on the wheels rotated it off the deck)
    expect(air.gamma * D_).toBeLessThan(-5);
    expect(deck.gamma * D_).toBeLessThan(-5);
    expect(rolling.gamma).toBe(0);
  });

  test("the LSO's grades: on the ball, a little off, low in close, low at the ramp; a bolter, a wave-off", () => {
    const pass = (w: ReturnType<typeof newTrapRun>["worst"], wire: number) => ({ ...newTrapRun("ford"), worst: w, wire });
    expect(gradePass(pass({ X: [0.1, 0.5], IM: [0.2, 0.8], IC: [0.1, 1], AR: [0.15, 0.5] }, 2))).toBe("_OK_");
    expect(gradePass(pass({ X: [0.4, 1], IM: [0.4, 1], IC: [0.3, 2], AR: [-0.3, 1] }, 1))).toBe("OK");
    expect(gradePass(pass({ X: [0.7, 2], IM: [0.6, 2], IC: [0.4, 2], AR: [0.3, 2] }, 3))).toBe("Fair");
    expect(gradePass(pass({ X: [0, 0], IM: [0, 0], IC: [-0.9, 2], AR: [-0.5, 2] }, 1))).toBe("No grade");
    expect(gradePass(pass({ X: [0, 0], IM: [0, 0], IC: [-0.6, 2], AR: [-1.2, 2] }, 1))).toBe("Cut");
    expect(gradePass(pass({ X: [0, 0], IM: [0, 0], IC: [0, 0], AR: [0, 0] }, 0))).toBe("B");
    expect(gradePass({ ...pass({ X: [0, 0], IM: [0, 0], IC: [0, 0], AR: [0, 0] }, 0), phase: "waveoff" })).toBe("WO");
  });
});

/** The F-35C over the sea off the Ford (put 9 km ahead of it, crossing its track) or near it. */
async function setUp(hs: number, fuel: number, ahead = 9000, turn = 40) {
  putDeck("ford", readDeck(await Bun.file("assets/carriers/ford.deck.bin").arrayBuffer()));
  applyF35Variant("C");
  const run = cruise(300, 140, 0.4);
  const { c } = run;
  c.jetToggle("ap");
  c.jetToggle("athr");
  fleet.fuel.f35 = fuel;
  c.seaHs = hs;
  const g = c.geoNow()!;
  c.carrierSpawn("ford", {
    lat: g.lat + (ahead * Math.cos(g.track)) / 111_195,
    lon: g.lon + (ahead * Math.sin(g.track)) / (111_195 * Math.cos(g.lat * D)),
    heading: g.track / D + turn,
    speed: 14.4,
  });
  c.carrierStep();
  const radio: string[] = [];
  c.onRadio = (s) => radio.push(s);
  return { ...run, radio };
}

describe("the catapult", () => {
  test("full tanks, the bow cat: run up, fired — off at 72 m/s over the deck —, climbing away", async () => {
    const { c, fly, radio } = await setUp(1.5, 8960, 0);
    expect(VESSELS.f35.name).toBe("F-35C");
    const said = c.catLaunch(0)!;
    let lowest = Infinity;
    let t = 0;
    let off = Number.NaN;
    while (t < 20) {
      fly(0.25);
      t += 0.25;
      if (Number.isNaN(off) && c.catRun?.phase === "airborne") off = t;
      if (!Number.isNaN(off)) lowest = Math.min(lowest, c.geoNow()!.alt);
    }
    const g = c.geoNow()!;
    console.log(
      `  ${said}: off after ${off} s, ${lowest.toFixed(1)} m over the sea at the lowest; ${t} s on, ${g.alt.toFixed(0)} m, climbing ${g.vs.toFixed(1)} m/s at ${(c.airFlight.last?.speed ?? 0).toFixed(0)} m/s\n    ${radio.join("\n    ")}`,
    );
    expect(off).toBeGreaterThan(3);
    expect(off).toBeLessThan(7);
    expect(lowest).toBeGreaterThan(10);
    expect(g.alt).toBeGreaterThan(60);
    expect(g.vs).toBeGreaterThan(3);
  }, 120_000);
});

describe("the recovery on the wires", () => {
  /** Flown until trapped (or `tMax` s): the LSO's grade, the wire, how far the hook ran past it, the radio. */
  function fly(c: Awaited<ReturnType<typeof setUp>>["c"], step: (s: number) => void, tMax: number) {
    let t = 0;
    let at: [number, number, number] | null = null;
    while (t < tMax) {
      step(0.25);
      t += 0.25;
      if (c.trapWire && !at) at = toDeck(c.carrierNow()[0]!.P, c.netOwn()!.p);
      if (c.trapLast?.wire && !c.trapRun && !c.trapWire) break;
    }
    const end = toDeck(c.carrierNow()[0]!.P, c.netOwn()!.p);
    return { t, ran: at ? Math.hypot(end[0] - at[0], end[2] - at[2]) : Number.NaN };
  }

  test("from 9 km off in a 1.5 m sea: onto the axis, down the glide path, a wire caught, stopped within the gear's run, graded", async () => {
    const s = await setUp(1.5, 3000);
    const said = s.c.trapLand("ford", { case: "straight" })!;
    const r = fly(s.c, s.fly, 400);
    const last = s.c.trapLast!;
    console.log(
      `  ${said}: trapped in ${r.t} s — the ${last.wire}-wire, ${r.ran.toFixed(0)} m to a stop — ${last.grade}\n    ${s.radio.join("\n    ")}`,
    );
    expect(last.wire).toBeGreaterThan(0);
    expect(r.ran).toBeLessThan(HOOK.run + 10);
    expect(["_OK_", "OK", "Fair"]).toContain(last.grade);
    expect(s.c.landed).toBe(true);
  }, 120_000);

  test("a wingman along: off to a hold over the ship on the final — no formation landing on a deck —, the leader trapped", async () => {
    // (promo-mission run 7 on kerr-mini, 3 Dec 2026 — Sam: « l'ailier passe à travers le porte-avions » —: Two kept its landing place
    // beside its lead down to the deck, through the island)
    const s = await setUp(1, 3000);
    s.c.s.wingmen = 1;
    s.fly(0.25);
    expect(s.c.wing?.list.length).toBe(1);
    s.c.trapLand("ford", { case: "straight" });
    let lowest = Infinity,
      held = false;
    const r = fly(
      s.c,
      (dt) => {
        s.fly(dt);
        const w = s.c.wing!.list[0]!;
        if (w.mode === "hold" && w.deckHold) held = true;
        // (its height over the ellipsoid once its leader is on the final — under 600 m, gear down)
        if (s.c.trapRun?.phase === "final" || s.c.trapWire)
          lowest = Math.min(lowest, cartToGeodetic(WGS84_A, WGS84_F, w.jet.p as [number, number, number]).h);
      },
      400,
    );
    console.log(
      `  the wingman: held over the ship ${held}, its lowest on the lead's final ${lowest.toFixed(0)} m; the lead trapped in ${r.t} s`,
    );
    expect(held).toBe(true);
    expect(lowest).toBeGreaterThan(150);
    expect(s.c.trapLast?.wire).toBeGreaterThan(0);
  }, 120_000);

  // (left out of the CI — the user's decision, 2026-10-21: on its x86 runners the round again after the bolter, a
  // chaotic flight, misses its pass now and then; it passes on Apple silicon)
  test.skipIf(!!process.env.CI)(
    "its hook up: a bolter — off, round again —; down, trapped on the next pass",
    async () => {
      const s = await setUp(1, 3000);
      s.c.hookUp = true;
      s.c.trapLand("ford", { case: "straight" });
      let t = 0;
      while (t < 300 && s.c.trapRun?.phase !== "bolter") s.fly(0.25), (t += 0.25);
      const bolter = s.c.trapRun?.phase === "bolter";
      s.c.hookUp = false;
      const r = fly(s.c, s.fly, 500);
      const last = s.c.trapLast!;
      console.log(
        `  a bolter after ${t} s; round again, trapped ${r.t} s later — the ${last.wire}-wire, ${last.grade}\n    ${s.radio.join("\n    ")}`,
      );
      expect(bolter).toBe(true);
      expect(s.radio.some((x) => /bolter/i.test(x))).toBe(true);
      expect(last.wire).toBeGreaterThan(0);
    },
    180_000,
  );

  /** A recovery by its case from `ahead` m off: the legs flown in order, trapped. */
  async function byCase(cs: "I" | "II" | "III", ahead: number, tMax: number, turn = 40) {
    const s = await setUp(1, 3000, ahead, turn);
    const said = s.c.trapLand("ford", { case: cs })!;
    const legs: string[] = s.c.trapRun?.leg ? [s.c.trapRun.leg] : [];
    const r = fly(
      s.c,
      (dt) => {
        s.fly(dt);
        const L = s.c.trapRun?.leg;
        if (L && legs.at(-1) !== L) legs.push(L);
        const R = s.c.trapRun;
        if (process.env.TRACE && R && Math.round(R.t * 4) % 40 === 0) {
          const P = s.c.carrierNow()[0]!.P;
          const l = toDeck(P, s.c.netOwn()!.p);
          const h = axisOf(L0).at(l[0], l[2]);
          console.log(
            R.phase,
            R.leg,
            R.loc ? "LOC" : "",
            h.s.toFixed(0),
            h.e.toFixed(0),
            l[1].toFixed(0),
            (s.c.airFlight.last?.speed ?? 0).toFixed(0),
          );
        }
      },
      tMax,
    );
    const last = s.c.trapLast;
    console.log(
      `  ${said}: ${legs.join(" → ")}; trapped in ${r.t} s — the ${last?.wire}-wire, ${last?.grade}\n    ${s.radio.join("\n    ")}`,
    );
    return { legs, last, radio: s.radio };
  }

  test("Case I: the initial 3 NM astern, up the ship's course, the break past the bow, the downwind, the 180, the groove — trapped", async () => {
    // (astern of the ship on its course, 7 km: the initial ahead)
    const r = await byCase("I", 7000, 900, 0);
    expect(r.legs).toEqual(["initial", "upwind", "break", "downwind", "the180", "groove"]);
    expect(r.last?.wire).toBeGreaterThan(0);
    expect(r.radio.join(" ")).toMatch(/Initial.*break.*Abeam.*180.*roger ball/is);
  }, 240_000);

  test("Case I demonstrated as the flight school's lesson: the pattern, the groove, the wire — none of its steps late", async () => {
    const s = await setUp(1, 3000, 7000, 0);
    s.c.trapLand("ford", { case: "I" });
    s.c.courseStart("case1", "demo");
    const said: string[] = [];
    s.c.onCourseSay = (x) => said.push(x);
    const steps: string[] = [];
    let t = 0;
    let at = "";
    while (t < 600 && (s.c.course || t < 1)) {
      s.fly(0.25);
      t += 0.25;
      const st = `${s.c.course?.run?.steps[s.c.course.run.i]?.name} ${s.c.trapRun?.phase}/${s.c.trapRun?.leg}`;
      if (st !== at) steps.push(`${(at = st)} @${t}s`);
    }
    console.log(`  ${steps.join(" → ")}; ${said.at(-1)}; ${JSON.stringify(s.c.courseLast)} — ${s.c.trapLast?.wire}-wire`);
    expect(s.c.trapLast?.wire).toBeGreaterThan(0);
    expect(s.c.courseLast?.late).toEqual([]);
  }, 300_000);

  test("Case III: out of the marshal, down the final bearing to the platform, dirty at ten miles, the glide path — trapped", async () => {
    const r = await byCase("III", 30_000, 900);
    expect(r.legs).toEqual(["marshal", "penetration", "groove"]);
    expect(r.last?.wire).toBeGreaterThan(0);
  }, 240_000);

  test("Case II: the descent to ten miles, then the initial and the break — trapped", async () => {
    const r = await byCase("II", 30_000, 1200);
    expect(r.legs).toEqual(["penetration", "initial", "upwind", "break", "downwind", "the180", "groove"]);
    expect(r.last?.wire).toBeGreaterThan(0);
  }, 300_000);
});

describe("on the Charles de Gaulle", () => {
  test("from a short final (900 m, 72 m/s — promo-mission's): touched, a bounce, the wire — the nose on the deck, not on its tail", async () => {
    // (promo-mission run 9 on kerr-mini, 3 Dec 2026: a bounce after the touchdown read as « low in close » by the approach's guidance, a
    // wave-off at full afterburner over the wires, the wire caught all the same — the jet stood on its tail, then at rest at 48° on the
    // deck. Without the fix this test saw the nose at 81°)
    putDeck("cdg", readDeck(await Bun.file("assets/carriers/cdg.deck.bin").arrayBuffer()));
    const s = await setUp(1, 3000);
    const g = s.c.geoNow()!;
    s.c.carrierClear();
    s.c.carrierSpawn("cdg", { lat: g.lat + 0.1, lon: g.lon, heading: 270, speed: 12 });
    s.c.carrierStep();
    s.c.carrierFinal("cdg", 900, 72);
    s.c.trapLand("cdg");
    let t = 0,
      stopAt = -1,
      touched = false,
      noseMax = -Infinity,
      noseEnd = Number.NaN,
      waveoff = false;
    while (t < 60) {
      s.fly(0.05);
      t += 0.05;
      const c = s.c;
      if (c.trapRun?.phase === "waveoff") waveoff = true;
      if (c.trapRun?.phase === "touch" || c.trapWire) touched = true;
      if (!touched) continue;
      const P = c.carrierNow().find((x) => x.sp.kind === "cdg")!.P;
      const f = c.netOwn()!.fwd;
      noseEnd = Math.asin(f[0]! * P.up[0]! + f[1]! * P.up[1]! + f[2]! * P.up[2]!) / D;
      noseMax = Math.max(noseMax, noseEnd);
      if (stopAt < 0 && c.trapLast?.wire && !c.trapRun && !c.trapWire) stopAt = t;
      if (stopAt > 0 && t > stopAt + 4) break;
    }
    console.log(
      `  the ${s.c.trapLast?.wire}-wire, ${s.c.trapLast?.grade}: the nose at most ${noseMax.toFixed(1)}° over the deck, ${noseEnd.toFixed(1)}° at rest; a wave-off ${waveoff}`,
    );
    // (this short pass is low in close — graded Cut —: by the order of the suites run before it the LSO waves it off before the touch now and
    // then, the hook catching a wire all the same; either way the nose stays near the deck — 10–17° at most — and at rest on it)
    expect(s.c.trapLast?.wire).toBeGreaterThan(0);
    expect(noseMax).toBeLessThan(20);
    expect(Math.abs(noseEnd)).toBeLessThan(5);
  }, 120_000);
});
