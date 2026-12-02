// A recorded flight made a replay (Sam, 1 Dec 2026: « voir les traces 3D de chaque avion et rejouer le vol — un slider pour voir chaque
// moment et la progression du vol ; un visualisateur avec toutes les données pour vérifier les vols plus facilement, pour un LLM et pour
// moi »): the telemetry of a flight-lab scenario or an e2e test (tests/flight/lib/sampler.ts — `own`, `fleet`: each craft's place fixed to
// the Earth, its nose and top) turned into tracks in a local frame — east, north, up [m] about the first place of the craft flown, the
// WGS84 normal there (the Earth's figure, CLAUDE.md) —, each sample's attitude (heading, pitch, bank [°]), speed and state, and the events.
// The dashboard draws it (scripts/dashboard/ui/app.ts — the report's Replay: 3D tracks, a time slider); `replayText` writes it for a reader
// that has no eyes: the craft, the events in order, a table of every craft at regular moments.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cartToGeodetic, geodeticNormal, geodeticToCart, WGS84_A, WGS84_F } from "../../../src/system/ellipsoid";

type V3 = [number, number, number];
// biome-ignore lint/suspicious/noExplicitAny: the recorded samples, read loosely
type Row = Record<string, any>;

/** A craft's state at a moment: east, north, up [m]; heading, pitch, bank [°]; speed [m/s]; alive. */
export type CraftAt = [e: number, n: number, u: number, hdg: number, pitch: number, bank: number, speed: number, alive: 0 | 1];

export interface ReplayCraft {
  id: string;
  name: string;
  /** its types over the flight (the pilot's changes with each take-over) */
  types: string[];
  /** a fight's (W9 — the dashboard's combat): a craft or a unit of the fight, a missile; its side (friend, hostile, neutral), its
   *  owner's (a missile: blue ours, red theirs) */
  role?: "fight" | "ground" | "missile" | "traffic" | "fit";
  side?: string;
  /** an airliner of the traffic (the airport view's): its callsign, type, length [m]; `fit:<id>` its interpolated path's twin */
  cs?: string;
  type?: string;
}

/** An airliner's report as received (the airport view's raw layer): the replay's moment it was drawn at, its place, on the ground,
 *  barometric (its height then the geoid's added by the feed), its source. */
export interface ReplayRaw {
  id: string;
  t: number;
  p: V3;
  g: boolean;
  baro: boolean;
  src: string | null;
  /** its report's own time [s, the traffic's clock] */
  rt: number;
}

/** An airliner at a moment (the airport view's): its phase, provenance, on the ground, its wheels' height [m], gear, runway, its landing
 *  made up's touchdown [s from the moment drawn]; the gap from its interpolated place to the drawn one [m]; how far its latest report lies ahead of the moment drawn
 *  [s] (`rawAge`: report time − drawn time — the delay's ~120 s while reports come; under 0, none since the moment drawn: carried on). */
export interface ReplayAir {
  ph: string;
  pv: string;
  g: boolean;
  over: number;
  gear: number;
  rw: string | null;
  land: number | null;
  fitGap: number;
  rawAge: number | null;
}

/** A moment's effects of a fight: the decoys burning (flares, chaff), a share of the rounds in the air (red: theirs), the explosions. */
export interface ReplayFx {
  flares: V3[];
  chaff: V3[];
  rounds: { p: V3; red: boolean }[];
  booms: { p: V3; size: number }[];
}

export interface ReplayFrame {
  /** simulated time from the first sample [s]; the wall's [s] */
  t: number;
  wall: number | null;
  /** each craft's state now (absent: not there) */
  at: Record<string, CraftAt>;
  /** what the pilot's craft reads: its type, height over the sea [m], airspeed [m/s], Mach, g, AP, its autopilot's modes… */
  info: Record<string, unknown>;
  /** each member: its type, its distance from its place [m], its mode */
  fleet: {
    k: number;
    type: string;
    name: string | null;
    dist: number;
    mode: string;
    alive: boolean;
    vis?: Record<string, number> | null;
  }[];
  /** what the pilot's craft shows (gear, flaps, brakes, spoilers, thrust, lights) */
  vis?: Record<string, unknown> | null;
  /** the fight's effects now */
  fx?: ReplayFx | null;
  /** the airport view's (its director's shot, the one filmed, the queue) and each airliner's state now */
  apt?: {
    code: string;
    shot: string;
    cur: string | null;
    /** the camera's eye to the one filmed [m], its field [°] */
    eye?: number | null;
    fov?: number | null;
    q: { id: string; eta: number; dep: boolean; rw: string }[];
  } | null;
  air?: Record<string, ReplayAir>;
}

export interface Replay {
  origin: { lat: number; lon: number; h: number } | null;
  crafts: ReplayCraft[];
  frames: ReplayFrame[];
  events: { t: number; kind: string; text: string }[];
  summary: Row | null;
  bounds: { min: V3; max: V3 } | null;
  /** the airliners' reports as received (the airport view's raw layer) */
  raw?: ReplayRaw[];
}

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
];
const unit = (a: readonly number[]): V3 => {
  const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};
const r1 = (x: number) => Math.round(x * 10) / 10;
const D = 180 / Math.PI;

const jsonl = (f: string): Row[] => {
  if (!existsSync(f)) return [];
  const out: Row[] = [];
  for (const l of readFileSync(f, "utf8").split("\n"))
    if (l)
      try {
        out.push(JSON.parse(l));
      } catch {
        /* a line cut */
      }
  return out;
};

/** The replay of a recorded flight's folder (telemetry.jsonl, events.jsonl, summary.json). */
export function buildReplay(dir: string): Replay {
  const T = jsonl(join(dir, "telemetry.jsonl"));
  const ev = jsonl(join(dir, "events.jsonl"));
  const summary = existsSync(join(dir, "summary.json")) ? (JSON.parse(readFileSync(join(dir, "summary.json"), "utf8")) as Row) : null;
  const first = T.find((S) => Array.isArray(S.own?.p));
  if (!first) return { origin: null, crafts: [], frames: [], events: [], summary, bounds: null };
  // (the local frame: the first place of the craft flown, its WGS84 normal up, east and north on its tangent plane — the airport view's
  // airport when it is on (its centre, at the height of the first airliner's interpolated place on the ground, else the ellipsoid): the
  // pilot's first place may be another continent's before the view moved it — a test's start, 2 Dec 2026)
  const apt = T.find((S) => S.traffic && Number.isFinite(S.traffic.lat));
  const gndH = (() => {
    for (const S of T) for (const a of S.traffic?.ac ?? []) if (a.fit?.g && Number.isFinite(a.fit.h)) return a.fit.h as number;
    return 0;
  })();
  // (an older recording without the airport's centre: the pilot's place at the view's first sample — already moved there)
  const onView = T.find((S) => S.traffic && Array.isArray(S.own?.p));
  const p0 = (
    apt ? geodeticToCart(WGS84_A, WGS84_F, apt.traffic.lat / D, apt.traffic.lon / D, gndH) : (onView?.own.p ?? first.own.p)
  ) as V3;
  const U = geodeticNormal(WGS84_A, WGS84_F, p0);
  const E = unit(cross([0, 0, 1], U));
  const N = cross(U, E);
  const g0 = cartToGeodetic(WGS84_A, WGS84_F, p0);
  const t0 = first.t as number;
  const local = (p: readonly number[]): V3 => {
    const d = [p[0]! - p0[0], p[1]! - p0[1], p[2]! - p0[2]];
    return [dot(d, E), dot(d, N), dot(d, U)];
  };
  const att = (fwd: readonly number[], up: readonly number[]) => {
    const f = [dot(fwd, E), dot(fwd, N), dot(fwd, U)];
    const u = [dot(up, E), dot(up, N), dot(up, U)];
    const right = cross(f, u);
    return [
      ((Math.atan2(f[0]!, f[1]!) * D + 360) % 360) as number,
      Math.asin(Math.max(-1, Math.min(1, f[2]!))) * D,
      Math.atan2(-right[2]!, u[2]!) * D,
    ];
  };
  const craft = new Map<string, ReplayCraft>();
  const seen = (id: string, name: string, type: string, role?: ReplayCraft["role"], side?: string) => {
    const c = craft.get(id) ?? { id, name, types: [], ...(role ? { role } : {}), ...(side ? { side } : {}) };
    if (c.types.at(-1) !== type) c.types.push(type);
    craft.set(id, c);
  };
  const min: V3 = [Infinity, Infinity, Infinity],
    max: V3 = [-Infinity, -Infinity, -Infinity];
  const grow = (q: V3) => {
    for (let k = 0; k < 3; k++) (min[k] = Math.min(min[k]!, q[k]!)), (max[k] = Math.max(max[k]!, q[k]!));
  };
  const frames: ReplayFrame[] = [];
  // (the replay's own clock, never going back: each sample's step of simulated time — a date set (a mission's, a scene's) jumps it back
  // or ahead by days: then the wall's step instead; before 2 Dec 2026 such a flight's samples came out of order, its slider unusable)
  let clock = 0,
    lastT: number | null = null,
    lastWall: number | null = null;
  const marks: { sim: number; at: number }[] = [];
  const raws: ReplayRaw[] = [];
  const rawSeen = new Set<string>();
  const lastAir = new Map<string, ReplayAir>();
  const filmedOrQueued = new Set<string>();
  const airEvents: { t: number; kind: string; text: string }[] = [];
  let lastCur: string | null | undefined;
  let lastShot: string | undefined;
  for (const S of T) {
    if (typeof S.t !== "number") continue;
    const dSim = lastT === null ? 0 : S.t - lastT;
    const dWall = lastWall !== null && typeof S.wall === "number" ? (S.wall - lastWall) / 1000 : 0;
    clock += dSim >= 0 && dSim < 120 ? dSim : Math.max(dWall, 0);
    lastT = S.t;
    if (typeof S.wall === "number") lastWall = S.wall;
    marks.push({ sim: S.t, at: clock });
    const at: Record<string, CraftAt> = {};
    // (the airport view: the pilot's places before it — another continent's, perhaps — left out of the tracks and the bounds)
    if (S.own?.p && !(onView && T.indexOf(S) < T.indexOf(onView))) {
      const q = local(S.own.p);
      const [h, pi, b] = att(S.own.fwd, S.own.up);
      at.you = [r1(q[0]), r1(q[1]), r1(q[2]), r1(h!), r1(pi!), r1(b!), r1(Math.hypot(...(S.own.v as V3))), 1];
      grow(q);
      seen("you", "you (the pilot)", String(S.vessel ?? "?"));
    }
    for (const w of S.fleet ?? []) {
      if (!w.p) continue;
      const id = `wing:${w.k}`;
      const q = local(w.p);
      const [h, pi, b] = att(w.fwd, w.up);
      at[id] = [r1(q[0]), r1(q[1]), r1(q[2]), r1(h!), r1(pi!), r1(b!), r1(Math.hypot(...((w.v ?? [0, 0, 0]) as V3))), w.alive ? 1 : 0];
      grow(q);
      seen(id, w.name ?? `place ${w.k}`, String(w.type));
    }
    // (the fight — W9 —: its crafts and units, its missiles as tracks; its decoys, rounds and explosions as the moment's effects)
    const FG = S.fight;
    let fx: ReplayFx | null = null;
    if (FG) {
      for (const q of FG.targets ?? []) {
        if (!q.p) continue;
        const id = `cbt:${q.id}`;
        const L = local(q.p);
        const [h, pi, b] = att(q.fwd ?? [0, 1, 0], q.up ?? [0, 0, 1]);
        at[id] = [r1(L[0]), r1(L[1]), r1(L[2]), r1(h!), r1(pi!), r1(b!), r1(Math.hypot(...((q.v ?? [0, 0, 0]) as V3))), q.alive ? 1 : 0];
        grow(L);
        const ground = q.kind !== "fighter" && q.kind !== "drone" && q.kind !== "airliner";
        seen(id, String(q.name ?? id), String(q.kind), ground ? "ground" : "fight", String(q.side ?? "hostile"));
      }
      for (const m of FG.missiles ?? []) {
        if (!m.p) continue;
        const id = `msl:${m.id}`;
        const L = local(m.p);
        const v = (m.v ?? [0, 1, 0]) as V3;
        const [h, pi] = att(unit(v), [0, 0, 1]);
        at[id] = [r1(L[0]), r1(L[1]), r1(L[2]), r1(h!), r1(pi!), 0, r1(Math.hypot(...v)), 1];
        seen(
          id,
          `${String(m.kind).toUpperCase()} ${m.owner === "blue" ? "(ours)" : "(theirs)"}`,
          String(m.kind),
          "missile",
          m.owner === "blue" ? "friend" : "hostile",
        );
      }
      fx = {
        flares: (FG.decoys ?? []).filter((d: Row) => d.kind === "flare").map((d: Row) => local(d.p).map(r1) as V3),
        chaff: (FG.decoys ?? []).filter((d: Row) => d.kind !== "flare").map((d: Row) => local(d.p).map(r1) as V3),
        rounds: (FG.rounds ?? []).map((x: Row) => ({ p: local(x.p).map(r1) as V3, red: x.owner === "red" })),
        booms: (FG.booms ?? []).map((x: Row) => ({ p: local(x.p).map(r1) as V3, size: Number(x.size) || 1 })),
      };
    }
    // (the airport view's traffic — its three layers: each report as received, the path interpolated at the moment drawn, the pose drawn)
    const TR = S.traffic;
    let air: Record<string, ReplayAir> | undefined;
    if (TR) {
      air = {};
      for (const a of TR.ac ?? []) {
        if (!a.fin?.p) continue;
        const id = `air:${a.id}`;
        const L = local(a.fin.p);
        const [h, pi, b] = att(a.fin.fwd, a.fin.up);
        at[id] = [r1(L[0]), r1(L[1]), r1(L[2]), r1(h!), r1(pi!), r1(b!), r1(Math.hypot(...(a.fin.v as V3))), 1];
        grow(L);
        seen(id, `${a.cs || a.id} · ${a.type || "?"}`, String(a.type || "?"), "traffic");
        const c = craft.get(id)!;
        c.cs = a.cs || a.id;
        c.type = a.type || "?";
        const ecef = (la: number, lo: number, hh: number) => geodeticToCart(WGS84_A, WGS84_F, la / D, lo / D, hh) as V3;
        const fitP = local(ecef(a.fit.lat, a.fit.lon, a.fit.h));
        at[`fit:${a.id}`] = [r1(fitP[0]), r1(fitP[1]), r1(fitP[2]), r1(h!), r1(pi!), r1(b!), 0, 1];
        seen(`fit:${a.id}`, `${a.cs || a.id} (interpolated)`, String(a.type || "?"), "fit");
        let rawAge: number | null = null;
        if (a.raw) {
          rawAge = r1(a.raw.t - a.td);
          const key = `${a.id}@${a.raw.t}`;
          if (!rawSeen.has(key)) {
            rawSeen.add(key);
            // (a report on the ground carries no height: drawn at the interpolated one — said by `g`)
            const P = local(ecef(a.raw.lat, a.raw.lon, a.raw.g ? a.fit.h : a.raw.h));
            raws.push({
              id: a.id,
              t: r1(clock - (a.td - a.raw.t)),
              p: P.map(r1) as V3,
              g: !!a.raw.g,
              baro: !!a.raw.baro,
              src: a.raw.src ?? null,
              rt: a.raw.t,
            });
          }
        }
        air[a.id] = {
          ph: String(a.fin.ph),
          pv: String(a.fin.pv),
          g: !!a.fin.g,
          over: a.fin.over,
          gear: a.fin.gear,
          rw: a.fin.rw ?? null,
          // (its landing made up: its touchdown's seconds from the moment drawn — under 0: past)
          land: a.fin.land !== null && a.fin.land !== undefined ? r1(a.fin.land - a.td) : null,
          fitGap: r1(Math.hypot(L[0] - fitP[0], L[1] - fitP[1], L[2] - fitP[2])),
          rawAge,
        };
        // (its moments: a phase, a provenance, the ground touched or left — for those filmed or queued, said once each)
        const was = lastAir.get(a.id);
        const named = filmedOrQueued.has(a.id) || TR.cur === a.id || (TR.q ?? []).some((q: Row) => q.id === a.id);
        if (named) filmedOrQueued.add(a.id);
        if (was && named) {
          const who = `${a.cs || a.id}`;
          if (was.ph !== air[a.id]!.ph) airEvents.push({ t: clock, kind: "air-phase", text: `${who}: ${was.ph} → ${air[a.id]!.ph}` });
          if (was.pv !== air[a.id]!.pv) airEvents.push({ t: clock, kind: "air-provenance", text: `${who}: ${was.pv} → ${air[a.id]!.pv}` });
          if (was.g !== air[a.id]!.g)
            airEvents.push({
              t: clock,
              kind: air[a.id]!.g ? "air-touchdown" : "air-liftoff",
              text: `${who}: ${air[a.id]!.g ? "on the ground" : "airborne"}`,
            });
        }
        lastAir.set(a.id, air[a.id]!);
      }
      if (TR.cur !== lastCur) airEvents.push({ t: clock, kind: "director", text: `filming ${TR.cur ?? "nothing"}` });
      if (TR.shot !== lastShot) airEvents.push({ t: clock, kind: "shot", text: `shot ${TR.shot}` });
      lastCur = TR.cur;
      lastShot = TR.shot;
    }
    const F = S.fmgc;
    frames.push({
      t: r1(clock),
      wall: typeof S.wall === "number" ? S.wall : null,
      at,
      info: {
        vessel: S.vessel,
        altM: S.geo?.altM ?? (typeof S.alt === "number" ? Math.round(S.alt * 1000) : null),
        lat: S.geo?.lat ?? null,
        lon: S.geo?.lon ?? null,
        airspeed: S.air?.aspeed ?? null,
        mach: S.air?.mach ?? null,
        g: S.air?.g ?? null,
        alpha: S.air?.alpha ?? null,
        throttle: S.thr ?? null,
        auto: S.auto ?? null,
        ap: F ? { ap: F.ap, athr: F.athr, lat: F.lat, vert: F.vert, alt: F.alt, hdg: F.hdg } : null,
        gear: S.cfg?.gear ?? null,
        flaps: S.cfg?.flaps ?? null,
        landed: S.landed ?? null,
        fps: S.perf?.renderFps ?? null,
        gpuMs: S.perf?.gpuFrameMs ?? null,
      },
      fleet: (S.fleet ?? []).map((w: Row) => ({
        k: w.k,
        type: w.type,
        name: w.name ?? null,
        dist: w.dist,
        mode: w.mode,
        alive: !!w.alive,
        vis: w.vis ?? null,
      })),
      vis: S.own?.vis ?? null,
      fx,
      ...(TR ? { apt: { code: TR.code, shot: TR.shot, cur: TR.cur, eye: TR.eye ?? null, fov: TR.fov ?? null, q: TR.q ?? [] }, air } : {}),
    });
  }
  // (an airliner sampled every other frame — the audit's 2 Hz against the sampler's —: its single holes filled between its neighbours, the
  // tracks drawn unbroken)
  for (const c of craft.values()) {
    if (c.role !== "traffic" && c.role !== "fit") continue;
    for (let i = 1; i + 1 < frames.length; i++) {
      const a = frames[i - 1]!.at[c.id],
        b = frames[i + 1]!.at[c.id];
      if (frames[i]!.at[c.id] || !a || !b) continue;
      const u = (frames[i]!.t - frames[i - 1]!.t) / Math.max(frames[i + 1]!.t - frames[i - 1]!.t, 1e-6);
      frames[i]!.at[c.id] = a.map((x, k) => (k === 3 ? x : k < 7 ? r1(x + (b[k]! - x) * u) : x)) as CraftAt;
    }
  }
  const events = ev
    .filter((e) => typeof e.t === "number" && e.kind !== "shot")
    // (on the replay's clock: the sample nearest in simulated time — after a date's jump, its own epoch's)
    .map((e) => {
      let best = marks[0],
        bd = Infinity;
      for (const m of marks) {
        const d = Math.abs(m.sim - e.t);
        if (d < bd) (bd = d), (best = m);
      }
      return { t: r1(best ? best.at + (e.t - best.sim) : e.t - t0), kind: String(e.kind), text: String(e.text) };
    })
    .concat(airEvents.map((e) => ({ ...e, t: r1(e.t) })))
    .sort((a, b) => a.t - b.t);
  return {
    origin: { lat: r1(g0.lat * D * 1e4) / 1e4, lon: r1(g0.lon * D * 1e4) / 1e4, h: Math.round(g0.h) },
    crafts: [...craft.values()],
    frames,
    events,
    summary,
    bounds: Number.isFinite(min[0]) ? { min, max } : null,
    ...(raws.length ? { raw: raws } : {}),
  };
}

/**
 * The replay as text, for a reader without eyes (an LLM, a quick look): the flight's verdict, its craft, its events in order, then a
 * table — every craft at regular moments (about `rows` of them, each event's moment added): its place [m], height over the sea of
 * the pilot's craft, heading, pitch, bank, speed; the pilot's autopilot; each member's distance from its place.
 */
export function replayText(R: Replay, rows = 120): string {
  const L: string[] = [];
  const s = R.summary;
  L.push(`# Flight replay${s?.id ? ` — ${s.id}` : ""}`);
  if (s) L.push(`verdict: ${s.verdict ?? s.status ?? "?"} — ${s.why ?? ""}`);
  if (R.origin)
    L.push(`frame: east, north, up [m] about lat ${R.origin.lat}°, lon ${R.origin.lon}°, ${R.origin.h} m over the WGS84 ellipsoid`);
  const span = R.frames.length ? R.frames.at(-1)!.t : 0;
  L.push(`samples: ${R.frames.length} over ${span} s of simulated time`);
  L.push("", "## Craft");
  for (const c of R.crafts) L.push(`- ${c.id}: ${c.name} — ${c.types.join(" → ")}`);
  L.push("", "## Events (t [s] · kind · text)");
  for (const e of R.events.slice(0, 400)) L.push(`${e.t.toFixed(1).padStart(7)} · ${e.kind} · ${e.text}`);
  // (the moments: regular, and each event's, the nearest sample)
  const step = Math.max(1, Math.floor(R.frames.length / rows));
  const pick = new Set<number>();
  for (let i = 0; i < R.frames.length; i += step) pick.add(i);
  for (const e of R.events) {
    let best = 0;
    for (let i = 0; i < R.frames.length; i++) if (Math.abs(R.frames[i]!.t - e.t) < Math.abs(R.frames[best]!.t - e.t)) best = i;
    pick.add(best);
  }
  pick.add(R.frames.length - 1);
  L.push(
    "",
    "## Moments",
    "t [s] | craft: e, n, u [m] hdg/pitch/bank [°] speed [m/s] | pilot: type, alt [m], airspeed, AP, gear/flaps | fleet: k type dist [m] mode, gear 0–1, flaps 0–1, throttle 0–1, lights (bits: 1 nav 2 beacon 4 strobe 8 landing 16 taxi)",
  );
  for (const i of [...pick].filter((i) => i >= 0).sort((a, b) => a - b)) {
    const F = R.frames[i]!;
    const crafts = Object.entries(F.at)
      // (the airliners in their own section below — dozens of them)
      .filter(([id]) => !id.startsWith("air:") && !id.startsWith("fit:"))
      .map(([id, a]) => `${id} ${a[0]},${a[1]},${a[2]} ${a[3]}/${a[4]}/${a[5]} ${a[6]}${a[7] ? "" : " (down)"}`)
      .join(" ; ");
    const I = F.info as Row;
    const ap = I.ap ? `AP ${I.ap.ap ? "on" : "off"} ${I.ap.lat ?? ""}/${I.ap.vert ?? ""}` : `auto ${I.auto ?? "none"}`;
    const fleet = F.fleet
      .map(
        (w) =>
          `${w.k} ${w.type} ${w.dist} ${w.mode}${w.alive ? "" : " DOWN"}${w.vis ? ` gear ${w.vis.gear} flaps ${w.vis.flaps} thr ${w.vis.throttle} lights ${w.vis.lights}` : ""}`,
      )
      .join(", ");
    const v = F.vis as Row | null | undefined;
    const cfg = v ? ` gear ${v.gear} flaps ${v.flaps}${v.spoilers ? " spoilers" : ""}${v.ab ? " AB" : ""}` : "";
    L.push(`${F.t.toFixed(1).padStart(7)} | ${crafts} | ${I.vessel} ${I.altM ?? "?"} m ${I.airspeed ?? "?"} m/s ${ap}${cfg} | ${fleet}`);
  }
  L.push(...airText(R));
  return `${L.join("\n")}\n`;
}

/** The airport view's airliners as text: those filmed or queued, each its moments every 2 s (phase, provenance, ground, wheels' height,
 *  place, speed, the interpolated place's gap to the drawn one, its report's age) and its reports as received; the others a line each. */
function airText(R: Replay): string[] {
  const ids = R.crafts.filter((c) => c.role === "traffic").map((c) => c.id.slice(4));
  if (!ids.length) return [];
  const named = new Set<string>();
  for (const F of R.frames) {
    if (F.apt?.cur) named.add(F.apt.cur);
    for (const q of F.apt?.q ?? []) named.add(q.id);
  }
  const L: string[] = ["", "## Airliners (the airport view: raw reports, the path interpolated, the pose drawn)"];
  L.push(
    "t [s] | phase provenance ground | over [m] | drawn e,n,u [m] | speed [m/s] | interpolated→drawn gap [m] | latest report ahead of the moment drawn [s]",
  );
  for (const id of ids.filter((x) => named.has(x))) {
    const c = R.crafts.find((x) => x.id === `air:${id}`)!;
    L.push("", `### ${c.cs ?? id} · ${c.type ?? "?"} (${id})`);
    let last = -1e9;
    for (const F of R.frames) {
      const a = F.at[`air:${id}`],
        s = F.air?.[id];
      if (!a || !s || F.t - last < 2) continue;
      last = F.t;
      L.push(
        `${F.t.toFixed(1).padStart(7)} | ${s.ph} ${s.pv}${s.g ? " gnd" : ""}${F.apt?.cur === id ? ` [filmed: ${F.apt.shot}${F.apt.eye != null ? ` ${F.apt.eye} m ${F.apt.fov}°` : ""}]` : ""} | ${s.over} | ${a[0]},${a[1]},${a[2]} | ${a[6]} | ${s.fitGap} | ${s.rawAge ?? "—"}`,
      );
    }
    const raws = (R.raw ?? []).filter((x) => x.id === id);
    L.push(
      `reports received: ${raws.length}${raws.length ? ` — ${raws.map((x) => `${x.t.toFixed(1)}${x.g ? "g" : ""}${x.baro ? "b" : ""}`).join(" ")}` : ""}`,
    );
  }
  L.push("", "### The others (a line each: samples, phases, the largest gap [m], the latest report's lead, least [s])");
  for (const id of ids.filter((x) => !named.has(x))) {
    const c = R.crafts.find((x) => x.id === `air:${id}`)!;
    const S = R.frames.map((F) => F.air?.[id]).filter((x): x is ReplayAir => !!x);
    L.push(
      `- ${c.cs ?? id} · ${c.type ?? "?"}: ${S.length} samples, ${[...new Set(S.map((x) => x.ph))].join("→")}, gap ≤ ${Math.max(0, ...S.map((x) => x.fitGap))}, lead ≥ ${Math.min(...S.map((x) => x.rawAge ?? 0))}`,
    );
  }
  return L;
}
