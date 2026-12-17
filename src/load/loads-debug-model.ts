// The Labo's loads debugger, its model (ui/loads-debug.ts draws it): what the game prepares, read from the trace (load/trace.ts) and the
// systems' own states, made into the timeline's lanes and seven cards — the image, the compiles, the predictions, the wait, the tiles and
// textures, the assets and workers, the GPU's time and memory. Each card has a tone (idle, ok, busy, warn, bad), its big figure, its
// line under it and its rows, every word in both languages. Pure: tested under Bun (tests/loads-debug-model.test.ts); the window reads
// the sources (main.ts) ten times a second while it is open, nothing while it is closed.

import type { Text } from "../i18n";
import type { CalibrationNotice } from "./calibration";
import { CLASS_NAMES, WAIT_NAMES, WORLD_NAMES } from "./loads-summary";
import type { AnticipationReport } from "./anticipation";
import type { LoadClass } from "./register";
import { type GpuMemory, type LoadTrace, TRACE_LONG_MS, type TraceLane, type TraceSpan } from "./trace";
import type { WaitState } from "./wait-state";

export type Tone = "idle" | "ok" | "busy" | "warn" | "bad";

/** the lanes' names and what each shows (the timeline's left column, its tooltips) */
export const LANE_NAMES: Record<TraceLane, { name: Text; what: Text }> = {
  kernels: {
    name: { fr: "Noyaux du traceur", en: "Tracer kernels" },
    what: { fr: "compilations des noyaux du traceur, par clé de variante", en: "the tracer's kernels compiled, by variant key" },
  },
  pipelines: {
    name: { fr: "Pipelines GPU", en: "GPU pipelines" },
    what: {
      fr: "les autres pipelines (raster, ciel, eau, nuages…) et les modules WGSL",
      en: "the other pipelines (raster, sky, water, clouds…) and WGSL modules",
    },
  },
  ahead: {
    name: { fr: "Prédictions", en: "Predictions" },
    what: {
      fr: "clés demandées d'avance : prête à temps (vert), en retard (orange), abandonnée (gris)",
      en: "keys asked ahead: ready in time (green), late (orange), dropped (grey)",
    },
  },
  stages: {
    name: { fr: "Étapes de chargement", en: "Load stages" },
    what: { fr: "les étapes annoncées au joueur (voile, scène, données)", en: "the stages told to the player (veil, scene, data)" },
  },
  network: {
    name: { fr: "Réseau", en: "Network" },
    what: { fr: "requêtes : modèles, données, shaders", en: "requests: models, data, shaders" },
  },
  textures: {
    name: { fr: "Textures", en: "Textures" },
    what: { fr: "fichiers KTX2 (téléchargés puis transcodés) et images", en: "KTX2 files (fetched then transcoded) and images" },
  },
  tiles: {
    name: { fr: "Tuiles", en: "Tiles" },
    what: {
      fr: "tuiles de la Terre téléchargées et pages publiées sur le GPU",
      en: "the Earth's tiles fetched and pages published to the GPU",
    },
  },
  workers: {
    name: { fr: "Workers", en: "Workers" },
    what: {
      fr: "messages aux workers (décodage, spécialisation…) — une demande close par la réponse suivante, approximation",
      en: "the workers' messages (decoding, specialising…) — a request closed by the next reply, an approximation",
    },
  },
};

/** a span's tone on the timeline: running, failed, or, ahead, its outcome */
export function spanTone(s: TraceSpan, now: number): Tone {
  if (s.end === null) return now - s.start > TRACE_LONG_MS ? "bad" : "busy";
  if (s.lane === "ahead") return s.detail.outcome === "late" ? "warn" : s.detail.outcome === "ready" ? "ok" : "idle";
  return s.ok === false ? "bad" : "ok";
}

export interface CardRow {
  k: Text;
  v: string | Text;
  tone?: Tone;
}

export type CardId = "image" | "compiles" | "predictions" | "wait" | "tiles" | "assets" | "gpu";

export interface Card {
  id: CardId;
  title: Text;
  tone: Tone;
  /** the big figure and its unit */
  big: string;
  unit: Text;
  /** the line under it */
  sub: Text;
  rows: CardRow[];
  /** a 0–1 fill (budget used, share done…); null: none */
  meter: number | null;
}

export interface CompileSources {
  /** the tracer's compiles running (renderer.compilingNow) */
  running: string[];
  /** running and queued (renderer.compilesPending) */
  pending: number;
  /** compiles ahead held for a quiet moment since the start (D38) */
  heldQuiet: number;
  /** the scene's kernel's seconds left; null: unknown */
  etaS: number | null;
  /** renderer.compileReport() */
  report: {
    count: number;
    cold: number;
    seconds: number;
    compiles: { pipeline: string; key: number; seconds: number; ok: boolean; cached: boolean; startedAt: number }[];
  };
}

export interface DebugSources {
  now: number;
  /** the frame budget [ms] (machine.budgetMs) */
  budgetMs: number;
  /** the GPU's last frame [ms]; ≤ 0: not measured */
  gpuMs: number;
  /** the internal resolution's scale (0–1); null: unknown */
  scale: number | null;
  frames: ReturnType<LoadTrace["frameStats"]>;
  compiles: CompileSources | null;
  anticipation: AnticipationReport | null;
  calibration: CalibrationNotice | null;
  wait: WaitState;
  /** the Earth's tiles: downloads and pages waiting; null: no Earth */
  tiles: { pending: number; pages: number } | null;
  ktx: { queued: number; inFlight: boolean };
  lanes: ReturnType<LoadTrace["laneCounts"]>;
  running: TraceSpan[];
  /** the GPU's passes, most expensive first (renderer.prof.table); empty: the profiler off */
  passes: { label: string; ms: number }[];
  /** the page's VRAM census (bench/vram.ts); null: none */
  memory: GpuMemory | null;
}

const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : "—");
const same = (s: string): Text => ({ fr: s, en: s });
const mib = (b: number) =>
  b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} Gio` : `${(b / 1024 ** 2).toFixed(b < 10 * 1024 ** 2 ? 1 : 0)} Mio`;
const mibEn = (b: number) => mib(b).replace("Gio", "GiB").replace("Mio", "MiB");
const bytes = (b: number): Text => ({ fr: mib(b), en: mibEn(b) });
const age = (ms: number): string =>
  ms < 1000
    ? `${Math.round(ms)} ms`
    : ms < 60_000
      ? `${(ms / 1000).toFixed(1)} s`
      : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
const worse = (a: Tone, b: Tone): Tone => {
  const r: Tone[] = ["idle", "ok", "busy", "warn", "bad"];
  return r.indexOf(a) >= r.indexOf(b) ? a : b;
};
const SOURCE_NAMES: Record<string, Text> = {
  title: { fr: "titre", en: "title" },
  voyage: { fr: "voyage", en: "voyage" },
  ahead: { fr: "données à venir", en: "data ahead" },
  calibration: { fr: "calibration", en: "calibration" },
  menu: { fr: "menu", en: "menu" },
};

function imageCard(s: DebugSources): Card {
  const F = s.frames;
  const fps = F.p50 > 0 ? 1000 / F.p50 : 0;
  const over = s.budgetMs > 0 ? F.p95 / s.budgetMs : 0;
  const tone: Tone = F.n === 0 ? "idle" : over <= 1.1 ? "ok" : over <= 2 ? "warn" : "bad";
  const share = (c: LoadClass) => (F.n ? Math.round((100 * F.cls[c]) / F.n) : 0);
  const rows: CardRow[] = (["I", "V", "A", "B"] as const).map((c) => ({
    k: { fr: `${c} · ${CLASS_NAMES[c].fr}`, en: `${c} · ${CLASS_NAMES[c].en}` },
    v: `${share(c)} %`,
    tone: c === "I" ? "ok" : c === "V" ? (F.cls.V ? "busy" : "idle") : F.cls[c] ? (c === "B" ? "bad" : "warn") : "idle",
  }));
  rows.push({ k: { fr: "GPU (dernière image)", en: "GPU (last frame)" }, v: s.gpuMs > 0 ? `${f1(s.gpuMs)} ms` : "—" });
  if (s.scale !== null) rows.push({ k: { fr: "Résolution interne", en: "Internal resolution" }, v: `${Math.round(s.scale * 100)} %` });
  rows.push({ k: { fr: "Budget", en: "Budget" }, v: s.budgetMs > 0 ? `${f1(s.budgetMs)} ms` : "—" });
  return {
    id: "image",
    title: { fr: "Image", en: "Frame" },
    tone,
    big: F.n ? fps.toFixed(0) : "—",
    unit: { fr: "images/s", en: "frames/s" },
    sub: same(`p50 ${f1(F.p50)} ms · p95 ${f1(F.p95)} ms · max ${f1(F.max)} ms · 10 s`),
    rows,
    meter: s.budgetMs > 0 && F.n ? Math.min(1, F.p95 / (2 * s.budgetMs)) : null,
  };
}

function compilesCard(s: DebugSources): Card {
  const C = s.compiles;
  const L = s.lanes;
  const other = L.pipelines.running;
  if (!C)
    return {
      id: "compiles",
      title: { fr: "Compilations", en: "Compiles" },
      tone: other ? "busy" : "idle",
      big: String(other),
      unit: { fr: "en cours", en: "running" },
      sub: { fr: "le moteur de rendu n'est pas encore créé", en: "the renderer is not made yet" },
      rows: [],
      meter: null,
    };
  const queued = Math.max(0, C.pending - C.running.length);
  const failed = L.kernels.failed + L.pipelines.failed;
  const tone: Tone = failed ? "bad" : C.pending || other ? "busy" : "ok";
  const rows: CardRow[] = [
    ...C.running.slice(0, 3).map((r) => ({ k: { fr: "Compile", en: "Compiling" }, v: r, tone: "busy" as Tone })),
    { k: { fr: "En file", en: "Queued" }, v: String(queued), tone: queued ? "busy" : "idle" },
    { k: { fr: "Autres pipelines", en: "Other pipelines" }, v: String(other), tone: other ? "busy" : "idle" },
    { k: { fr: "Retenues (calme)", en: "Held (quiet)" }, v: String(C.heldQuiet) },
    {
      k: { fr: "Noyaux", en: "Kernels" },
      v: {
        fr: `${C.report.count} · ${C.report.cold} à froid · ${f1(C.report.seconds)} s`,
        en: `${C.report.count} · ${C.report.cold} cold · ${f1(C.report.seconds)} s`,
      },
    },
  ];
  if (failed) rows.push({ k: { fr: "Échecs", en: "Failures" }, v: String(failed), tone: "bad" });
  for (const c of C.report.compiles.slice(-4).reverse())
    rows.push({
      k: same(`${c.pipeline} · ${c.key}`),
      v: { fr: `${f1(c.seconds)} s${c.cached ? " · cache" : ""}`, en: `${f1(c.seconds)} s${c.cached ? " · cached" : ""}` },
      tone: c.ok ? (c.cached ? "ok" : "warn") : "bad",
    });
  const eta = C.etaS !== null && C.etaS > 0 ? C.etaS : null;
  return {
    id: "compiles",
    title: { fr: "Compilations", en: "Compiles" },
    tone,
    big: String(C.pending + other),
    unit: { fr: "en cours ou en file", en: "running or queued" },
    sub: eta
      ? { fr: `noyau de la scène dans ~${Math.ceil(eta)} s`, en: `scene's kernel in ~${Math.ceil(eta)} s` }
      : C.pending
        ? { fr: "le noyau de la scène est prêt", en: "the scene's kernel is ready" }
        : { fr: "rien à compiler", en: "nothing to compile" },
    rows,
    meter: null,
  };
}

function predictionsCard(s: DebugSources): Card {
  const A = s.anticipation;
  const cal = s.calibration;
  if (!A || A.asked === 0) {
    const rows: CardRow[] = cal && cal.phase !== "idle" ? [calRow(cal)] : [];
    return {
      id: "predictions",
      title: { fr: "Prédictions", en: "Predictions" },
      tone: "idle",
      big: "0",
      unit: { fr: "clés demandées", en: "keys asked" },
      sub: { fr: "aucune compilation demandée d'avance", en: "no compile asked ahead" },
      rows,
      meter: null,
    };
  }
  const tone: Tone = A.late > A.inTime ? "bad" : A.late || A.wasted ? "warn" : A.wanted ? "busy" : "ok";
  const rows: CardRow[] = [
    { k: { fr: "Prêtes à temps", en: "Ready in time" }, v: String(A.inTime), tone: A.inTime ? "ok" : "idle" },
    { k: { fr: "En retard", en: "Late" }, v: String(A.late), tone: A.late ? "warn" : "idle" },
    { k: { fr: "Compilées pour rien", en: "Compiled for nothing" }, v: String(A.wasted), tone: A.wasted ? "warn" : "idle" },
    { k: { fr: "Encore voulues", en: "Still wanted" }, v: String(A.wanted), tone: A.wanted ? "busy" : "idle" },
    {
      k: { fr: "Avance médiane", en: "Median head start" },
      v: A.headStartMs === null ? "—" : age(A.headStartMs),
    },
  ];
  for (const [src, b] of Object.entries(A.bySource))
    rows.push({
      k: SOURCE_NAMES[src] ?? same(src),
      v: { fr: `${b.inTime}/${b.asked} à temps · ${b.late} retard`, en: `${b.inTime}/${b.asked} in time · ${b.late} late` },
      tone: b.late ? "warn" : b.inTime ? "ok" : "idle",
    });
  if (cal && cal.phase !== "idle") rows.push(calRow(cal));
  const done = A.inTime + A.late;
  return {
    id: "predictions",
    title: { fr: "Prédictions", en: "Predictions" },
    tone,
    big: `${A.inTime}/${A.asked}`,
    unit: { fr: "à temps", en: "in time" },
    sub: done
      ? {
          fr: `${Math.round((100 * A.inTime) / done)} % des clés utilisées étaient prêtes`,
          en: `${Math.round((100 * A.inTime) / done)} % of the keys used were ready`,
        }
      : { fr: "aucune clé encore utilisée", en: "no key used yet" },
    rows,
    meter: done ? A.inTime / done : null,
  };
}

function calRow(c: CalibrationNotice): CardRow {
  return {
    k: { fr: "Calibration", en: "Calibration" },
    v: same(`${c.phase} · ${c.ready}/${c.total}${c.etaS ? ` · ~${Math.ceil(c.etaS)} s` : ""}`),
    tone: c.phase === "running" ? "busy" : c.phase === "done" ? "ok" : "idle",
  };
}

function waitCard(s: DebugSources): Card {
  const W = s.wait;
  const since = W.since !== null ? s.now - W.since : 0;
  const tone: Tone = W.waiting ? (since > 10_000 ? "bad" : "warn") : W.world !== "full" ? "busy" : W.background ? "busy" : "ok";
  const rows: CardRow[] = [
    { k: { fr: "Le monde montre", en: "The world shows" }, v: WORLD_NAMES[W.world], tone: W.world === "full" ? "ok" : "warn" },
    { k: { fr: "Travaux en arrière-plan", en: "Background works" }, v: String(W.background), tone: W.background ? "busy" : "idle" },
  ];
  if (W.waiting) {
    rows.unshift({ k: { fr: "Attend", en: "Waits for" }, v: same(W.what.slice(0, 4).join(", ") || "—"), tone: "warn" });
    rows.push({ k: { fr: "Depuis", en: "For" }, v: age(since) });
    if (W.etaS !== null) rows.push({ k: { fr: "Annoncé", en: "Announced" }, v: `~${Math.ceil(W.etaS)} s` });
  }
  return {
    id: "wait",
    title: { fr: "Attente du joueur", en: "Player's wait" },
    tone,
    big: W.waiting ? age(since) : "0",
    unit: W.waiting ? WAIT_NAMES[W.kind] : { fr: "aucune attente", en: "no wait" },
    sub: W.waiting
      ? { fr: `le joueur attend : ${WAIT_NAMES[W.kind].fr}`, en: `the player waits: ${WAIT_NAMES[W.kind].en}` }
      : { fr: "l'image ne manque de rien que le joueur attende", en: "the image lacks nothing the player waits for" },
    rows,
    meter: null,
  };
}

function tilesCard(s: DebugSources): Card {
  const T = s.tiles;
  const L = s.lanes;
  const downloads = L.tiles.running;
  const ktx = s.ktx.queued + (s.ktx.inFlight ? 1 : 0);
  const failed = L.tiles.failed + L.textures.failed;
  const busy = (T?.pending ?? 0) + downloads + ktx + L.textures.running;
  const tone: Tone = failed ? "warn" : busy ? "busy" : T ? "ok" : "idle";
  const rows: CardRow[] = [
    { k: { fr: "Tuiles attendues", en: "Tiles awaited" }, v: T ? String(T.pending) : "—", tone: T?.pending ? "busy" : "idle" },
    { k: { fr: "Pages à publier", en: "Pages to publish" }, v: T ? String(T.pages) : "—", tone: T?.pages ? "busy" : "idle" },
    { k: { fr: "Téléchargements de tuiles", en: "Tile downloads" }, v: String(downloads), tone: downloads ? "busy" : "idle" },
    {
      k: { fr: "KTX2 : file du worker", en: "KTX2: worker's queue" },
      v: {
        fr: `${s.ktx.queued} en attente${s.ktx.inFlight ? " · 1 en cours" : ""}`,
        en: `${s.ktx.queued} waiting${s.ktx.inFlight ? " · 1 running" : ""}`,
      },
      tone: ktx ? "busy" : "idle",
    },
    { k: { fr: "Textures en cours", en: "Textures running" }, v: String(L.textures.running), tone: L.textures.running ? "busy" : "idle" },
    {
      k: { fr: "Session", en: "Session" },
      v: { fr: `${L.tiles.begun} tuiles · ${L.textures.begun} textures`, en: `${L.tiles.begun} tiles · ${L.textures.begun} textures` },
    },
  ];
  if (failed) rows.push({ k: { fr: "Échecs", en: "Failures" }, v: String(failed), tone: "warn" });
  return {
    id: "tiles",
    title: { fr: "Tuiles et textures", en: "Tiles and textures" },
    tone,
    big: String(busy),
    unit: { fr: "en préparation", en: "being prepared" },
    sub: T
      ? { fr: "la Terre et les textures des corps", en: "the Earth and the bodies' textures" }
      : { fr: "pas de Terre dans cette scène", en: "no Earth in this scene" },
    rows,
    meter: null,
  };
}

function assetsCard(s: DebugSources): Card {
  const L = s.lanes;
  const run = s.running.filter((x) => x.lane === "network" || x.lane === "workers" || x.lane === "stages");
  const stuck = run.filter((x) => s.now - x.start > TRACE_LONG_MS).length;
  const failed = L.network.failed + L.workers.failed + L.stages.failed;
  const tone: Tone = stuck ? "bad" : failed ? "warn" : run.length ? "busy" : "ok";
  const rows: CardRow[] = [
    { k: { fr: "Étapes en cours", en: "Stages running" }, v: String(L.stages.running), tone: L.stages.running ? "busy" : "idle" },
    { k: { fr: "Requêtes en cours", en: "Requests running" }, v: String(L.network.running), tone: L.network.running ? "busy" : "idle" },
    { k: { fr: "Messages aux workers", en: "Workers' messages" }, v: String(L.workers.running), tone: L.workers.running ? "busy" : "idle" },
  ];
  for (const x of run.slice(0, 4))
    rows.push({ k: same(x.label), v: age(s.now - x.start), tone: s.now - x.start > TRACE_LONG_MS ? "bad" : "busy" });
  if (stuck) rows.push({ k: { fr: "Bloqués (> 60 s)", en: "Stuck (> 60 s)" }, v: String(stuck), tone: "bad" });
  if (failed) rows.push({ k: { fr: "Échecs", en: "Failures" }, v: String(failed), tone: "warn" });
  return {
    id: "assets",
    title: { fr: "Assets et workers", en: "Assets and workers" },
    tone,
    big: String(run.length),
    unit: { fr: "en cours", en: "running" },
    sub: {
      fr: `${L.network.begun} requêtes · ${L.workers.begun} messages depuis le début`,
      en: `${L.network.begun} requests · ${L.workers.begun} messages since the start`,
    },
    rows,
    meter: null,
  };
}

function gpuCard(s: DebugSources): Card {
  const M = s.memory;
  const rows: CardRow[] = [];
  for (const p of s.passes.slice(0, 5)) rows.push({ k: same(p.label), v: `${f1(p.ms)} ms`, tone: p.ms > s.budgetMs / 3 ? "warn" : "ok" });
  if (!s.passes.length) rows.push({ k: { fr: "Passes", en: "Passes" }, v: { fr: "profileur éteint", en: "profiler off" }, tone: "idle" });
  if (!M)
    return {
      id: "gpu",
      title: { fr: "GPU et mémoire", en: "GPU and memory" },
      tone: s.passes.length ? "ok" : "idle",
      big: "—",
      unit: { fr: "mémoire inconnue", en: "memory unknown" },
      sub: { fr: "pas de recensement de la mémoire GPU dans cette page", en: "no GPU memory census in this page" },
      rows,
      meter: null,
    };
  for (const e of M.top.slice(0, 5)) rows.push({ k: same(`${e.label}${e.n > 1 ? ` ×${e.n}` : ""}`), v: bytes(e.mib * 2 ** 20) });
  const [n, u] = mib(M.mib * 2 ** 20).split(" ") as [string, string];
  return {
    id: "gpu",
    title: { fr: "GPU et mémoire", en: "GPU and memory" },
    tone: M.mib > 0 ? "ok" : "idle",
    big: n,
    unit: { fr: u, en: u === "Gio" ? "GiB" : "MiB" },
    sub: {
      fr: `estimée · pic ${mib(M.peakMiB * 2 ** 20)} · écrite par le GPU ${mib(M.gpuWrittenMiB * 2 ** 20)}`,
      en: `estimated · peak ${mibEn(M.peakMiB * 2 ** 20)} · GPU-written ${mibEn(M.gpuWrittenMiB * 2 ** 20)}`,
    },
    rows,
    meter: M.peakMiB > 0 ? Math.min(1, M.mib / M.peakMiB) : null,
  };
}

/** the seven cards, in their order on the screen */
export function debugCards(s: DebugSources): Card[] {
  return [imageCard(s), compilesCard(s), predictionsCard(s), waitCard(s), tilesCard(s), assetsCard(s), gpuCard(s)];
}

/** the window's tone: the worst of its cards (its header's light) */
export function overallTone(cards: readonly Card[]): Tone {
  return cards.reduce<Tone>((t, c) => worse(t, c.tone), "idle");
}

// ———————————————————————————————— the timeline's geometry (ui/loads-debug.ts draws it)

/** the windows offered [s] */
export const DEBUG_WINDOWS = [15, 60, 300] as const;
export type DebugWindow = (typeof DEBUG_WINDOWS)[number];

/** the time axis's ticks over a window of `seconds`: their step [s], about six of them */
export function tickStep(seconds: number): number {
  for (const s of [1, 2, 5, 10, 15, 30, 60, 120]) if (seconds / s <= 7) return s;
  return 300;
}

const CLASS_RANK: Record<LoadClass, number> = { I: 0, V: 1, A: 2, B: 3 };

/** The frames over [t0, t1] in `cols` columns: each column's longest interval [ms] and worst class (null: no frame) — a column wider
 *  than a frame keeps the frame that hurt, not the mean that hides it. */
export function frameBuckets(
  frames: readonly { t: number; ms: number; cls: LoadClass }[],
  t0: number,
  t1: number,
  cols: number,
): { ms: number; cls: LoadClass }[] {
  const out: ({ ms: number; cls: LoadClass } | null)[] = new Array(Math.max(0, cols)).fill(null);
  const w = (t1 - t0) / Math.max(1, cols);
  for (const f of frames) {
    if (f.t < t0 || f.t > t1 || f.ms <= 0) continue;
    const i = Math.min(cols - 1, Math.floor((f.t - t0) / w));
    const b = out[i];
    if (!b) out[i] = { ms: f.ms, cls: f.cls };
    else {
      b.ms = Math.max(b.ms, f.ms);
      if (CLASS_RANK[f.cls] > CLASS_RANK[b.cls]) b.cls = f.cls;
    }
  }
  return out as { ms: number; cls: LoadClass }[];
}

/** a frame interval's bar height in the strip (0–1): logarithmic from 4 ms to 1 s, the budget near a third */
export function frameHeight(ms: number): number {
  if (ms <= 4) return 0.04;
  return Math.min(1, 0.04 + (0.96 * Math.log(ms / 4)) / Math.log(250));
}

/** a span's lines for the tooltip and the inspector: its lane, its times, its detail (both languages) */
export function spanLines(s: TraceSpan, now: number): { title: string; lines: Text[] } {
  const dur = (s.end ?? now) - s.start;
  const lines: Text[] = [
    LANE_NAMES[s.lane].name,
    s.end === null
      ? { fr: `en cours depuis ${age(dur)}`, en: `running for ${age(dur)}` }
      : { fr: `${age(dur)} · fini il y a ${age(now - s.end)}`, en: `${age(dur)} · ended ${age(now - s.end)} ago` },
  ];
  if (s.ok === false) lines.push({ fr: "échec ou abandon", en: "failed or given up" });
  for (const [k, v] of Object.entries(s.detail)) if (k !== "url") lines.push(same(`${k}: ${v}`));
  return { title: s.label, lines };
}
