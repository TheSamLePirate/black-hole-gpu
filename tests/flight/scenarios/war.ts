// The war mode's flights (docs/PLAN-GUERRE-AAA.md): the air fleet first (W1 — controller/airfleet.ts). An F-35 off Toulon with two AI
// wingmen and an A320 added, the members taken over in turn (Two, the A320, the F-35 left), the formation flown at fixed steps between;
// an A320 leading three F-35s for five minutes. Judged on the poses taken (the pilot put at the member's, at its speed), the craft
// left (an AI member of its type where the pilot was), the formation's places held, every member alive. The telemetry carries the
// fleet (`fleet`: each member's type, distance from its place, mode) and the craft flown (`vessel`); the report draws the fleet's
// distances, the take-overs marked as `vessel` moments.
import { HELD_JS } from "../../e2e/lib/held";
import type { Lab } from "../lib/lab";
import type { Scenario, Verdict } from "./helpers";

type V = number[];
const gap = (a: V, b: V) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const speed = (v: V) => Math.hypot(v[0]!, v[1]!, v[2]!);
const r1 = (x: number) => Math.round(x * 10) / 10;

/** Over the sea south of Toulon, 3 000 m, east at 170 m/s (≈ 285 kt indicated: an A320 in the formation is held under its VMO of 350 kt — at 220 m/s its high-speed protection pitched it up into a climb its AP then held in V/S, 1 Dec 2026), in `craft`; its holds engaged where it flies (e2e/lib/held.ts: a few steps
 *  first — the A320's AP1 refused 5 s after a placing, the F-35's holds before its first step); calm, noon. */
async function place(lab: Lab, craft: "f35" | "a320", wingmen: number) {
  await lab.js(`(() => {
    Object.assign(__bh.settings, { vessel: "${craft}", flightMode: "plane", traffic: false, damage: false, weather: "fair", wind: 0,
      sound: false, wingmen: 0, formShape: "diamond", formSpacing: "normal" });
    return true;
  })()`);
  await lab.app.waitProgress(`__bh.fleet.active === "${craft}"`, `the ${craft}`);
  await lab.js(`(__bh.game.setDate("2026-07-10T10:30:00Z"), true)`);
  await lab.js(`(() => { __bh.freeze(true); __bh.game.flyAt(42.85, 5.95, 3000, 90, 170); return true; })()`);
  await held(lab);
  await lab.js(`(__bh.settings.wingmen = ${wingmen}, true)`);
  await lab.ready("Toulon's sea and coast");
}

/** The holds engaged where the flown craft is (its altitude, track, ground speed) — checked: the autopilot and the autothrottle on. */
async function held(lab: Lab) {
  await lab.js(HELD_JS);
  const on = await lab.js<{ ap: boolean; athr: boolean }>(`(() => { const c = __bh.camera, F = c.a320Fmgc, M = c.jetModes;
    return __bh.fleet.active === "a320" ? { ap: !!F?.ap, athr: !!F?.athr } : { ap: M.alt !== null, athr: M.spd !== null }; })()`);
  lab.note("note", `${on.ap && on.athr ? "✓" : "✗"} holds engaged: AP ${on.ap}, A/THR ${on.athr}`);
  return on.ap && on.athr;
}

type Pose = { own: { type: string; p: V; v: V }; m: { type: string; p: V; v: V; alive: boolean } | null };

/** Member k taken over in one page call — the poses read just before and just after it, no frame between (exact in real time as
 *  in fixed steps): its answer, the pilot's and the member's poses before and after (fixed to the Earth [m, m/s]). */
async function takeOver(lab: Lab, k: number) {
  return lab.js<{ why: string | null; before: Pose; after: Pose }>(`(() => {
    const read = () => { const o = __bh.camera.netOwn(), w = __bh.camera.wing?.list.find((x) => x.k === ${k});
      return { own: { type: __bh.fleet.active, p: [...o.p], v: [...o.v] },
        m: w ? { type: w.jet.prof.id, p: [...w.jet.p], v: [...w.jet.v], alive: w.alive } : null }; };
    const before = read(); const why = __bh.camera.possess(${k}); const after = read();
    return { why, before, after };
  })()`);
}

/** The whole fleet in its places: every member alive within `m` [m] (fixed steps, 3 simulated minutes at most). */
function formed(lab: Lab, m: number) {
  return lab.fixed({ until: `!!T.fleet && T.fleet.every((w) => w.alive && w.dist < ${m})`, maxSim: 180, maxWall: 240, every: 15 });
}

export const WAR: Scenario[] = [
  {
    id: "war-fleet-possess",
    title: "Air fleet — F-35, two wingmen and an A320 off Toulon; Two, the A320, then the F-35 left taken over",
    tags: ["war", "fleet", "f35", "a320", "formation"],
    minutes: 4,
    tiles: true,
    async run(lab): Promise<Verdict> {
      const m: Record<string, unknown> = {};
      const fails: string[] = [];
      const check = (ok: boolean, what: string) => {
        if (!ok) fails.push(what);
        lab.note("note", `${ok ? "✓" : "✗"} ${what}`);
      };
      await place(lab, "f35", 2);
      // (real time, filmed: the flight's opening shots, then the director's own between events)
      await lab.cast(["wing:2", "wing:3"]);
      await lab.cue({ kind: "start" });
      await lab.hold(8);
      const added = await lab.js<string | null>(`__bh.camera.fleetAdd("a320")`);
      check(added === null, `the A320 added${added ? `: ${added}` : ""}`);
      await lab.cast(["wing:2", "wing:3", "wing:5"]);
      await lab.cue({ kind: "join", target: "wing:5" });
      let e = await formed(lab, 80);
      check(e.end === "until", `the formation with the A320 (${e.why})`);
      await lab.cue({ kind: "formed" });
      await lab.hold(10);
      await lab.shot("formation-f35-lead", true);
      // the take-overs, each followed by the formation held again
      for (const [k, want, hold] of [
        [2, "f35", 80],
        [5, "a320", 120],
        [5, "f35", 100],
      ] as const) {
        // (filmed: the member about to be taken, then the pilot's own view back before he moves)
        await lab.cue({ kind: "before-takeover", target: `wing:${k}` });
        await lab.hold(3);
        await lab.aboard();
        const { why, before, after } = await takeOver(lab, k);
        await lab.cue({ kind: "takeover", left: `wing:${k}` });
        const off = before.m ? gap(after.own.p, before.m.p) : Number.NaN;
        const dV = before.m ? Math.abs(speed(after.own.v) - speed(before.m.v)) : Number.NaN;
        const left = after.m ? gap(after.m.p, before.own.p) : Number.NaN;
        const tag = `take-over ${k} → ${want}`;
        lab.note(
          "note",
          `${tag}: ${r1(off)} m from its pose, ΔV ${r1(dV)} m/s; the ${after.m?.type} left ${r1(left)} m from the pilot's place`,
        );
        check(why === null && after.own.type === want, `${tag}${why ? `: ${why}` : ""}`);
        check(off < 5 && dV < 1, `${tag}: put at its pose (${r1(off)} m, ΔV ${r1(dV)} m/s)`);
        check(after.m?.type === before.own.type && left < 5, `${tag}: the craft left an AI ${after.m?.type} where he was (${r1(left)} m)`);
        m[`${k}-${want}`] = { offM: r1(off), dVms: r1(dV), leftM: r1(left) };
        check(await held(lab), `${tag}: the new craft's holds engaged`);
        e = await formed(lab, hold);
        check(e.end === "until", `${tag}: the formation held again (${e.why})`);
        await lab.hold(12);
        await lab.shot(`after-${k}-${want}`, true);
      }
      const name = await lab.js<string | null>(`__bh.camera.wing.list.find((w) => w.k === 5)?.cs ?? null`);
      check(name === "AFR105", `the A320 keeps its callsign (${name})`);
      m.fleet = lab.T.fleet;
      return { ok: !fails.length, why: fails.length ? fails.join("; ") : "every take-over at its pose, the formation held", metrics: m };
    },
  },
  {
    id: "war-fleet-orders",
    title: "Air fleet orders — off Hyères: an A320 lands at the nearest field on its own, an F-35 orbits, another flies a plan",
    tags: ["war", "fleet", "a320", "f35", "orders", "landing"],
    minutes: 6,
    tiles: true,
    async run(lab): Promise<Verdict> {
      const m: Record<string, unknown> = {};
      const fails: string[] = [];
      const check = (ok: boolean, what: string) => {
        if (!ok) fails.push(what);
        lab.note("note", `${ok ? "✓" : "✗"} ${what}`);
      };
      // (south-east of Hyères, 25 km out, at 3 000 m: the field nearest Toulon-Hyères — LFTH)
      await place(lab, "f35", 0);
      await lab.js(`(() => { const c = __bh.camera; c.fleetAdd("a320"); c.fleetAdd("f35"); c.fleetAdd("f35"); return true; })()`);
      await lab.cast(["wing:5", "wing:6", "wing:7"]);
      await lab.cue({ kind: "start" });
      const land = await lab.js<string | null>(`__bh.camera.fleetLand(5)`);
      const field = await lab.js<string>(`__bh.camera.fleetMembers().find((x) => x.k === 5).order`);
      check(land === null, `Five sent to land: ${land ?? field}`);
      check(
        (await lab.js<string | null>(
          `__bh.camera.fleetOrder(6, { kind: "orbit", fix: { lat: 43.0, lon: 6.3 }, radius: 4000, alt: 3500, spd: 200, dir: 1 })`,
        )) === null,
        "Six orbiting",
      );
      check(
        (await lab.js<
          string | null
        >(`__bh.camera.fleetOrder(7, { kind: "route", plan: { cruiseAlt: 4000, cruiseSpd: 220, reserveKg: 900, wps: [
          { name: "A", lat: 43.15, lon: 6.5, alt: 4000 }, { name: "B", lat: 43.35, lon: 6.7, alt: 5000 }, { name: "C", lat: 43.2, lon: 6.95 } ] }, loop: true })`)) ===
          null,
        "Seven on a looped plan",
      );
      // (the A320 flown to its stop on the runway — ten simulated minutes at most)
      const e = await lab.fixed({
        until: `(() => { const w = c.wing.list.find((x) => x.k === 5); return !!w && !!w.jet.gnd && w.jet.V < 3; })()`,
        maxSim: 900,
        maxWall: 420,
        every: 30,
        fail: "!T.fleet || T.fleet.some((w) => !w.alive)",
      });
      const r = await lab.js<{
        lat: number;
        lon: number;
        gear: number;
        phase: string;
        mode: string;
        field: string;
        across: number;
        along: number;
      }>(`(() => {
        const w = __bh.camera.wing.list.find((x) => x.k === 5), f = w.order?.field ?? {};
        const g = __bh.camera.fleetMembers().find((x) => x.k === 5);
        const k = Math.PI / 180, h = (f.hdg ?? 0) * k;
        const e = (g.lon - f.lon) * 111195 * Math.cos(f.lat * k), n = (g.lat - f.lat) * 111195;
        return { lat: g.lat, lon: g.lon, gear: w.vis?.gear ?? -1, phase: w.ord?.phase ?? "", mode: w.mode, field: f.name ?? "?",
          along: Math.round(e * Math.sin(h) + n * Math.cos(h)), across: Math.round(e * Math.cos(h) - n * Math.sin(h)) }; })()`);
      lab.note(
        "note",
        `Five: ${r.mode} at ${r.field}, ${r.along} m along its runway from the threshold, ${r.across} m off its axis, gear ${r.gear}`,
      );
      await lab.cue({ kind: "landed" });
      await lab.hold(8);
      await lab.shot("five-landed", true);
      check(e.end === "until", `Five stopped on the ground (${e.why})`);
      check(
        Math.abs(r.across) < 30 && r.along > -100 && r.along < 3500,
        `Five on its runway: ${r.along} m along, ${r.across} m off the axis`,
      );
      check(r.gear === 1, "Five's gear down");
      const s = await lab.js<{ k: number; phase: string; alive: boolean }[]>(
        `__bh.camera.fleetMembers().map((x) => ({ k: x.k, phase: x.phase, alive: x.alive }))`,
      );
      check(s.find((x) => x.k === 6)?.phase === "orbit", `Six still orbiting (${s.find((x) => x.k === 6)?.phase})`);
      check(/^wp /.test(s.find((x) => x.k === 7)?.phase ?? ""), `Seven on its plan (${s.find((x) => x.k === 7)?.phase})`);
      check(
        s.every((x) => x.alive),
        "every craft alive",
      );
      m.five = r;
      return {
        ok: !fails.length,
        why: fails.length ? fails.join("; ") : `Five landed at ${r.field} on its axis (${r.across} m), the others on their orders`,
        metrics: m,
      };
    },
  },
  {
    id: "war-intercept-divert",
    title: "Interception — an AI F-35 intercepts an airliner of the fleet off Nice, diverts it; it lands at the nearest field",
    tags: ["war", "fleet", "intercept", "a320", "f35", "landing"],
    minutes: 6,
    tiles: true,
    async run(lab): Promise<Verdict> {
      const fails: string[] = [];
      const check = (ok: boolean, what: string) => {
        if (!ok) fails.push(what);
        lab.note("note", `${ok ? "✓" : "✗"} ${what}`);
      };
      // (the pilot's F-35 off Nice at 3 000 m; an A320 of the fleet 12 km ahead flying west on its own; an F-35 sent to intercept it)
      await lab.js(
        `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, damage: false, weather: "fair", wind: 0, sound: false, wingmen: 0 }); return true; })()`,
      );
      await lab.app.waitProgress(`__bh.fleet.active === "f35"`, "the f35");
      await lab.js(`(__bh.game.setDate("2026-07-10T10:30:00Z"), __bh.freeze(true), __bh.game.flyAt(43.35, 7.6, 3000, 270, 170), true)`);
      await held(lab);
      await lab.js(`(() => { const c = __bh.camera; c.fleetAdd("a320"); c.fleetAdd("f35");
        const A = c.wing.list.find((w) => w.k === 5), o = c.netOwn();
        A.jet.p = A.jet.p.map((x, i) => x + o.fwd[i] * 12000);
        c.fleetOrder(5, { kind: "goto", to: { lat: 43.35, lon: 6.4 }, alt: 3000, spd: 170 });
        c.fleetOrder(6, { kind: "intercept", target: 5, outcome: "divert" }); return true; })()`);
      await lab.ready("Nice's sea and coast");
      await lab.cast(["wing:5", "wing:6"]);
      await lab.cue({ kind: "start" });
      const e1 = await lab.fixed({
        until: `(() => { const w = c.wing.list.find((x) => x.k === 5); return w?.order?.kind === "land"; })()`,
        maxSim: 600,
        maxWall: 300,
        every: 30,
      });
      const field = await lab.js<string | null>(
        `(() => { const w = __bh.camera.wing.list.find((x) => x.k === 5); return w?.order?.field?.name ?? null; })()`,
      );
      const ph = await lab.js<string>(`__bh.camera.wing.list.find((x) => x.k === 6)?.ord?.phase ?? ""`);
      check(e1.end === "until" && !!field, `the airliner intercepted and diverted (${field ?? e1.why}); the interceptor ${ph}`);
      const e2 = await lab.fixed({
        until: `(() => { const w = c.wing.list.find((x) => x.k === 5); return !!w && !!w.jet.gnd && w.jet.V < 3; })()`,
        maxSim: 1200,
        maxWall: 420,
        every: 30,
        fail: "!T.fleet || T.fleet.some((w) => !w.alive)",
      });
      const r = await lab.js<{ along: number; across: number }>(`(() => {
        const w = __bh.camera.wing.list.find((x) => x.k === 5), f = w.order?.field ?? {}, g = __bh.camera.fleetMembers().find((x) => x.k === 5);
        const k = Math.PI / 180, h = (f.hdg ?? 0) * k, e = (g.lon - f.lon) * 111195 * Math.cos(f.lat * k), n = (g.lat - f.lat) * 111195;
        return { along: Math.round(e * Math.sin(h) + n * Math.cos(h)), across: Math.round(e * Math.cos(h) - n * Math.sin(h)) }; })()`);
      lab.note("note", `landed at ${field}: ${r.along} m along, ${r.across} m off the axis`);
      await lab.cue({ kind: "landed" });
      await lab.hold(8);
      await lab.shot("diverted-landed", true);
      check(e2.end === "until", `the airliner stopped on the ground (${e2.why})`);
      check(Math.abs(r.across) < 30 && r.along > -100 && r.along < 3500, `on its runway: ${r.along} m along, ${r.across} m off`);
      return {
        ok: !fails.length,
        why: fails.length ? fails.join("; ") : `intercepted, diverted and landed at ${field} (${r.across} m off the axis)`,
        metrics: { field, ...r },
      };
    },
  },
  {
    id: "war-fleet-a320-lead",
    title: "Air fleet — an A320 leading three F-35s for 5 min off Toulon (its AP holding), their places held",
    tags: ["war", "fleet", "a320", "formation"],
    minutes: 4,
    tiles: true,
    async run(lab): Promise<Verdict> {
      await place(lab, "a320", 3);
      await lab.cast(["wing:2", "wing:3", "wing:4"]);
      await lab.cue({ kind: "start" });
      const ap = await lab.js<boolean>(`!!__bh.camera.a320Fmgc?.ap && !!__bh.camera.a320Fmgc?.athr`);
      if (!ap) return { ok: false, why: "the A320's AP1 and A/THR not engaged" };
      const e0 = await formed(lab, 120);
      if (e0.end !== "until") return { ok: false, why: `not formed: ${e0.why}` };
      await lab.cue({ kind: "formed" });
      // (five minutes held: the worst distance of each member from its place, sampled)
      let worst = 0;
      const e = await lab.fixed({
        until: "false",
        maxSim: 300,
        maxWall: 400,
        every: 30,
        fail: "!T.fleet || T.fleet.some((w) => !w.alive)",
      });
      const tel = (await Bun.file(`${lab.o.dir}/telemetry.jsonl`).text())
        .trim()
        .split("\n")
        .map(
          (l) =>
            JSON.parse(l) as {
              fleet?: { dist: number; alive: boolean }[] | null;
              air?: { aspeed?: number } | null;
              alt?: number | null;
              fmgc?: { ap?: boolean } | null;
            },
        );
      let slow = Number.POSITIVE_INFINITY,
        apLost = 0,
        lo = Number.POSITIVE_INFINITY,
        hi = Number.NEGATIVE_INFINITY;
      for (const T of tel.slice(-300)) {
        for (const w of T.fleet ?? []) if (w.alive) worst = Math.max(worst, w.dist);
        if (typeof T.air?.aspeed === "number") slow = Math.min(slow, T.air.aspeed);
        if (T.fmgc && !T.fmgc.ap) apLost++;
        if (typeof T.alt === "number") (lo = Math.min(lo, T.alt * 1000)), (hi = Math.max(hi, T.alt * 1000));
      }
      await lab.shot("a320-lead-5min", true);
      // (the leader flown as asked: its AP held throughout, its speed kept — not a slow drift the escort happens to follow)
      // (its level held: 3 000 m within 150 m — the first runs climbed to 9 km in V/S, the escort following)
      const ok = e.end === "cap" && worst < 150 && apLost === 0 && slow > 150 && lo > 2850 && hi < 3150;
      return {
        ok,
        why: ok
          ? `three F-35s within ${r1(worst)} m of their places for 5 min; the A320's AP held, ${Math.round(lo)}–${Math.round(hi)} m, airspeed ≥ ${r1(slow)} m/s`
          : `${e.why}; worst ${r1(worst)} m; AP off in ${apLost} samples; least airspeed ${r1(slow)} m/s; ${Math.round(lo)}–${Math.round(hi)} m`,
        metrics: {
          worstM: r1(worst),
          leastAirspeed: r1(slow),
          altLo: Math.round(lo),
          altHi: Math.round(hi),
          apLostSamples: apLost,
          fleet: lab.T.fleet,
        },
      };
    },
  },
];
