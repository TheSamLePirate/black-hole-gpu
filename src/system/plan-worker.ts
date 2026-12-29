// The flight planner's worker (our universe): the transfers' aims take seconds of n-body paths —
// off the frame loop. Built on its own (server.ts, scripts/build-pages.ts) as plan-worker.js.

import { planOurOrbit, planOurTransfer, refineOurNode, type PlanNode, type OurGoal, type OurMission, type PlanOptions } from "./our-plan";
import type { Vec3 } from "../physics";
import { predictOurs } from "./our-predict";
import { loadEphemerides } from "./de440";
import { loadSohoOrbit } from "./soho";
import { extendFrom } from "./our-extend";
import { predict, type Massive } from "../geodesic";
import { lensesOf } from "../lenses";
import { predictWormhole } from "./wormhole-predict";
import type { Settings } from "../settings";
import { type Lang, setLang } from "../i18n";
import { EntryGuidance, planDeorbit, type EntryCraft, type EntryState } from "../entry";
import { envOf, type EnvDesc } from "../entry-env";
import type { V3 } from "../aero";
import { forecast, type LawFields, planShuttleDeorbit } from "../shuttle/entry-law";
import { eclipseLocal, searchEclipses, type EclipseQuery } from "../eclipse/search";
import { eclipseDetail, moonsView } from "../eclipse/details";
import { moonsOf } from "../eclipse/moons";
import type { LunarEclipse, SolarEclipse } from "../eclipse/earth-moon";
import type { Transit } from "../eclipse/moons";

export type PlanRequest =
  | { id: number; kind: "eclipses"; q: EclipseQuery }
  | { id: number; kind: "eclipseLocal"; what: "solar" | "lunar"; t: number; lat: number; lon: number; h: number }
  | { id: number; kind: "eclipseDetail"; e: SolarEclipse | LunarEclipse | Transit; place: { lat: number; lon: number } | null }
  | { id: number; kind: "moonsView"; planet: string; t: number }
  | { id: number; kind: "wormholePath"; s: Settings; t: number; entry: "ours" | "gargantua" }
  | { id: number; kind: "transfer"; X: Vec3; V: Vec3; t: number; goal: OurGoal; o: PlanOptions }
  | { id: number; kind: "orbit"; X: Vec3; V: Vec3; t: number; altM: number; o: PlanOptions }
  | { id: number; kind: "refine"; X: Vec3; V: Vec3; t: number; mission: OurMission; node: PlanNode; o: PlanOptions }
  | { id: number; kind: "predict"; X: Vec3; V: Vec3; t: number; mouthR: number; drag?: number }
  | { id: number; kind: "extend"; X: Vec3; V: Vec3; t: number; ref: string; horizon: number }
  | {
      id: number;
      kind: "predictPlan";
      X: Vec3;
      V: Vec3;
      t: number;
      nodes: { t: number; dv: Vec3 }[];
      mouthR: number;
      accel: number;
      drag?: number;
    }
  | { id: number; kind: "kerrPath"; s: Settings; st: Massive; tMax: number }
  | {
      id: number;
      kind: "deorbit";
      env: EnvDesc;
      craft: EntryCraft;
      s: EntryState;
      place: V3;
      o: Omit<Parameters<typeof planDeorbit>[4], "own">;
      /** the Shuttle's: a point down its runway, its own entry's guidance planned with (src/shuttle/entry-law.ts) */
      ahead?: V3;
    }
  | {
      id: number;
      kind: "forecast";
      env: EnvDesc;
      craft: EntryCraft;
      s: EntryState;
      place: V3;
      ahead: V3;
      law: LawFields;
      clock: number;
    }
  | {
      id: number;
      kind: "guide";
      env: EnvDesc;
      craft: EntryCraft;
      s: EntryState;
      place: V3;
      g: { bank: number; sign: number; sided?: boolean; prev: { b: number; e: number } | null; o: { handoverMach: number; short: number } };
    };

export function runPlan(q: PlanRequest) {
  // (the eclipse calculator — PLAN-CIEL C5: seconds of searching for a year of Jupiter's moons)
  if (q.kind === "eclipses") return searchEclipses(q.q);
  if (q.kind === "eclipseLocal") return eclipseLocal(q.what, q.t, q.lat, q.lon, q.h);
  if (q.kind === "eclipseDetail") return eclipseDetail(q.e, q.place);
  if (q.kind === "moonsView") return moonsView(q.planet, q.t, moonsOf(q.planet));
  if (q.kind === "wormholePath") return predictWormhole(q.s, q.t, q.entry);
  if (q.kind === "transfer") return planOurTransfer(q.X, q.V, q.t, q.goal, q.o);
  if (q.kind === "orbit") return planOurOrbit(q.X, q.V, q.t, q.altM, q.o);
  // (the ship's free fall for the map and the telemetry: off the frame loop too)
  if (q.kind === "predict") return predictOurs(q.X, q.V, q.t, [], { mouthR: q.mouthR, drag: q.drag });
  // (the map's preview beyond the predictions: patched conics)
  if (q.kind === "extend") return extendFrom(q.X, q.V, q.t, q.ref, q.horizon);
  // (hand-made nodes: the path through them, far — a turn of the orbit after the last burn)
  // (the camera's free fall around the hole, for the overlay's lensed tube: 480 points)
  if (q.kind === "kerrPath") return predict(q.st, q.s.spin, q.tMax, 480, lensesOf(q.s), 1e-7);
  if (q.kind === "predictPlan")
    return predictOurs(q.X, q.V, q.t, q.nodes, { mouthR: q.mouthR, accel: q.accel, maxSteps: 12000, drag: q.drag });
  // the entry: the deorbit's burn for a site, the guidance's next bank (entry.ts — seconds of
  // predicted falls, and a tenth of a second each second of an entry)
  if (q.kind === "deorbit") {
    const env = envOf(q.env);
    const p = !env
      ? null
      : q.ahead
        ? planShuttleDeorbit(env, q.craft, q.s, { p: q.place, ahead: q.ahead }, q.o)
        : planDeorbit(env, q.craft, q.s, q.place, q.o);
    return p
      ? { t: p.t, dv: p.dv, trim: p.trim, miss: p.miss, heat: p.result.heatPeak, shield: p.result.shieldPeak, g: p.result.gPeak }
      : null;
  }
  if (q.kind === "forecast") {
    const env = envOf(q.env);
    return env && forecast(env, q.craft, q.s, { p: q.place, ahead: q.ahead }, q.law, q.clock);
  }
  if (q.kind === "guide") {
    const env = envOf(q.env);
    if (!env) return null;
    const g = new EntryGuidance(q.g.o);
    Object.assign(g, { bank: q.g.bank, sign: q.g.sign, sided: !!q.g.sided, prev: q.g.prev });
    const bank = g.update(env, q.craft, q.s, q.place);
    return {
      out: bank,
      bank: g.bank,
      sign: g.sign,
      sided: g.sided,
      prev: g.prev,
      miss: g.lastMiss,
      path: g.last?.path ?? null,
      track: g.last?.track ?? null,
    };
  }
  return { node: refineOurNode(q.X, q.V, q.t, q.mission, q.node, q.o) };
}

// (in a worker: answer the page's requests)
const g = globalThis as unknown as { document?: unknown; onmessage: unknown; postMessage: (m: unknown) => void };
if (typeof g.document === "undefined" && typeof (globalThis as { WorkerGlobalScope?: unknown }).WorkerGlobalScope !== "undefined") {
  // (the page's ephemerides here too — the requests wait for them: a path predicted around a planet
  // where the models put it, thousands of km from where DE440 does, would not be the page's)
  // (the page sends the files' URLs first: this bundle's own would not be served)
  let ready: Promise<void> = new Promise(() => {});
  g.onmessage = (e: MessageEvent<(PlanRequest & { lang?: Lang }) | { kind: "ephemeris"; urls: string[]; soho?: string }>) => {
    if (e.data.kind === "ephemeris") {
      const { urls, soho } = e.data;
      ready = Promise.all([loadEphemerides(urls), soho ? loadSohoOrbit(soho) : undefined]).then(() => undefined);
      return;
    }
    const q = e.data;
    void ready.then(() => {
      // (its words in the page's language: a worker has no storage to read it from)
      if (q.lang) setLang(q.lang);
      try {
        g.postMessage({ id: q.id, result: runPlan(q) });
      } catch (err) {
        g.postMessage({ id: q.id, result: { error: `Planner: ${String(err)}` } });
      }
    });
  };
}
