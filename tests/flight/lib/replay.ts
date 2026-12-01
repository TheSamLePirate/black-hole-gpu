// A recorded flight made a replay (Sam, 1 Dec 2026: « voir les traces 3D de chaque avion et rejouer le vol — un slider pour voir chaque
// moment et la progression du vol ; un visualisateur avec toutes les données pour vérifier les vols plus facilement, pour un LLM et pour
// moi »): the telemetry of a flight-lab scenario or an e2e test (tests/flight/lib/sampler.ts — `own`, `fleet`: each craft's place fixed to
// the Earth, its nose and top) turned into tracks in a local frame — east, north, up [m] about the first place of the craft flown, the
// WGS84 normal there (the Earth's figure, CLAUDE.md) —, each sample's attitude (heading, pitch, bank [°]), speed and state, and the events.
// The dashboard draws it (scripts/dashboard/ui/app.ts — the report's Replay: 3D tracks, a time slider); `replayText` writes it for a reader
// that has no eyes: the craft, the events in order, a table of every craft at regular moments.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cartToGeodetic, geodeticNormal, WGS84_A, WGS84_F } from "../../../src/system/ellipsoid";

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
}

export interface Replay {
  origin: { lat: number; lon: number; h: number } | null;
  crafts: ReplayCraft[];
  frames: ReplayFrame[];
  events: { t: number; kind: string; text: string }[];
  summary: Row | null;
  bounds: { min: V3; max: V3 } | null;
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
  // (the local frame: the first place of the craft flown, its WGS84 normal up, east and north on its tangent plane)
  const p0 = first.own.p as V3;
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
  const seen = (id: string, name: string, type: string) => {
    const c = craft.get(id) ?? { id, name, types: [] };
    if (c.types.at(-1) !== type) c.types.push(type);
    craft.set(id, c);
  };
  const min: V3 = [Infinity, Infinity, Infinity],
    max: V3 = [-Infinity, -Infinity, -Infinity];
  const grow = (q: V3) => {
    for (let k = 0; k < 3; k++) (min[k] = Math.min(min[k]!, q[k]!)), (max[k] = Math.max(max[k]!, q[k]!));
  };
  const frames: ReplayFrame[] = [];
  for (const S of T) {
    if (typeof S.t !== "number") continue;
    const at: Record<string, CraftAt> = {};
    if (S.own?.p) {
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
    const F = S.fmgc;
    frames.push({
      t: r1(S.t - t0),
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
    });
  }
  const events = ev
    .filter((e) => typeof e.t === "number" && e.kind !== "shot")
    .map((e) => ({ t: r1(e.t - t0), kind: String(e.kind), text: String(e.text) }));
  return {
    origin: { lat: r1(g0.lat * D * 1e4) / 1e4, lon: r1(g0.lon * D * 1e4) / 1e4, h: Math.round(g0.h) },
    crafts: [...craft.values()],
    frames,
    events,
    summary,
    bounds: Number.isFinite(min[0]) ? { min, max } : null,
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
  return `${L.join("\n")}\n`;
}
