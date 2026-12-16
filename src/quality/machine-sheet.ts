// PLAN-REGLAGES-MACHINES EW4 (Sam's D31, 16 Dec 2026) — the volunteers' machine sheet: from inside the game, one JSON a player on a
// machine we do not have (a modest Windows PC first) exports and sends back, and the machine kit reads (scripts/machine-kit.ts
// --sheet). It holds the machine as the game sees it (the fingerprint, the tier, the class recognised — or the one the kit would
// propose), the environment and the quality settings that matter, a measure of 15 s the player starts where he flies (the intervals
// between new images, their median, p95, p99, a histogram, the GPU frames, what disturbed it), and the tracer's compiles this session.
//
// No personal data, by construction: the sheet is rebuilt field by field from this schema (`cleanSheet`) — in the game before it is
// written, in the kit when it is read —, a field the schema does not name never leaves the page (no host name, no user, no address,
// no place: the environment's class only). The adapter's identity is WebGPU's own (vendor, architecture, description: no model on
// most machines).
//
// One business action (`MachineSheetAction`) for the three ways in: the Labo (⋯ › Machine sheet), `__bh.machine.measureSheet()`,
// TARS's `machine_sheet` tool. The measure and the judgement are pure (their deps given): tests/machine-sheet.test.ts.

import type { EnvId } from "./environment";
import { type MachineClass, type MachineFingerprint, MACHINE_CLASSES, proposeClass, recogniseMachine } from "./profiles";

export const SHEET_FORMAT = "kerr-machine-sheet";
export const SHEET_VERSION = 1;
/** the player's measure [s] (D31: 15 s), and its bounds */
export const SHEET_SECONDS = 15;
export const SHEET_SECONDS_MIN = 3;
export const SHEET_SECONDS_MAX = 60;
/** the raw intervals kept (15 s at 144 Hz: 2 160) and the compiles listed */
export const INTERVALS_MAX = 2400;
export const COMPILES_MAX = 120;
/** the histogram's edges [ms]: a 120, 90, 60, 48, 40, 30, 24, 20, 15, 10, 5 Hz screen's intervals, a hair over */
export const HIST_EDGES_MS = [0, 8.6, 11.4, 17.2, 21.3, 25.5, 34, 42.5, 51, 68, 100, 200] as const;
/** a string field's longest (the adapter's description, the tier's label) */
const TEXT_MAX = 160;

export interface SheetMeasure {
  seconds: number;
  /** new images counted (the renderer's completed frames between animation frames, the first 3 left out) */
  images: number;
  medianMs: number;
  p95Ms: number;
  p99Ms: number;
  /** 1000 / the median */
  fps: number;
  /** the GPU's frame [ms] over the measure */
  gpuMedianMs: number;
  gpuP95Ms: number;
  /** counts of the intervals in [edgesMs[i], edgesMs[i+1]), the last one beyond */
  histogram: { edgesMs: number[]; counts: number[] };
  /** the intervals [ms, 0.1], the first INTERVALS_MAX */
  intervalsMs: number[];
  intervalsCut: boolean;
  /** what held the game or hid it during the measure: frames by reason (hidden, paused, frozen, wait, gpu, render, replay, stage-0) */
  disturbed: boolean;
  reasons: Record<string, number>;
  /** the tracer's compiles started during the measure */
  compilesDuring: number;
  /** the environments read during the measure, in order */
  envs: EnvId[];
}

export interface SheetCompile {
  pipeline: string;
  key: number;
  seconds: number;
  ok: boolean;
  cached: boolean;
  beforeFirstImage: boolean;
}

export interface MachineSheet {
  format: typeof SHEET_FORMAT;
  version: number;
  /** the game's build (version.json's commit), null: unknown */
  build: string | null;
  /** when it was made (ISO, UTC) */
  date: string;
  /** the platform and the browser's engine and major version (no full user agent) */
  browser: { platform: string; engine: string };
  fingerprint: MachineFingerprint | null;
  tier: { level: number; label: string } | null;
  /** the class recognised (`recognised` true) or the one the kit would propose (false) */
  class: { id: string; label: string; floorFps: number; aimFps: number; recognised: boolean } | null;
  env: EnvId | null;
  settings: {
    quality: string;
    dynamicResolution: boolean;
    realtimeSubsampling: string | number;
    pixelRatio: number;
    realtimeBudget: number;
  };
  /** the machine's profile taken in the environment (null: none) */
  profile: { env: string; settings: Record<string, number | boolean | string>; source: string } | null;
  /** the frame time the governors aim at [ms] */
  budgetMs: number | null;
  measure: SheetMeasure | null;
  compiles: { count: number; cold: number; seconds: number; pending: number; list: SheetCompile[]; cut: boolean };
}

// ------------------------------------------------------------------------------------------------ the measure

/** the page as the measure reads it (main.ts gives the live game; the tests a fake one) */
export interface FrameProbe {
  now(): number;
  /** the next animation frame, or a short wait when there is none (a hidden page) */
  frame(): Promise<unknown>;
  completedFrames(): number;
  /** the GPU's last frames [ms] (the renderer keeps 512) */
  gpuDurations(): number[];
  /** what disturbs the measure now (hidden, paused, wait, stage-0…), null: nothing */
  disturbance(): string | null;
  env(): EnvId | null;
}

const q = (a: readonly number[], p: number) => {
  const b = [...a].sort((x, y) => x - y);
  return b.length ? b[Math.min(b.length - 1, Math.floor(p * b.length))]! : 0;
};
const r1 = (x: number) => Math.round(x * 10) / 10;

/** the measure's figures from its intervals and GPU frames (pure) */
export function summarise(
  intervals: readonly number[],
  gpu: readonly number[],
  seconds: number,
  reasons: Record<string, number>,
  compilesDuring: number,
  envs: EnvId[],
): SheetMeasure {
  const counts = HIST_EDGES_MS.map(() => 0);
  for (const v of intervals) {
    let i = HIST_EDGES_MS.length - 1;
    while (i > 0 && v < HIST_EDGES_MS[i]!) i--;
    counts[i]!++;
  }
  const med = q(intervals, 0.5);
  return {
    seconds,
    images: intervals.length,
    medianMs: r1(med),
    p95Ms: r1(q(intervals, 0.95)),
    p99Ms: r1(q(intervals, 0.99)),
    fps: med > 0 ? r1(1000 / med) : 0,
    gpuMedianMs: r1(q(gpu, 0.5)),
    gpuP95Ms: r1(q(gpu, 0.95)),
    histogram: { edgesMs: [...HIST_EDGES_MS], counts },
    intervalsMs: intervals.slice(0, INTERVALS_MAX).map(r1),
    intervalsCut: intervals.length > INTERVALS_MAX,
    disturbed: Object.keys(reasons).length > 0,
    reasons,
    compilesDuring,
    envs,
  };
}

/** `seconds` of the game as it runs: the intervals between new images (profile-floor's way), the GPU frames, the disturbances */
export async function measureFrames(
  seconds: number,
  probe: FrameProbe,
  compilesSince: (t0: number) => number,
  onProgress?: (done: number) => void,
): Promise<SheetMeasure> {
  const t0 = probe.now();
  const iv: number[] = [];
  const reasons: Record<string, number> = {};
  const envs: EnvId[] = [];
  let tl = t0;
  let done = probe.completedFrames();
  const f0 = done;
  while (probe.now() - t0 < seconds * 1000) {
    await probe.frame();
    const now = probe.now();
    const d = probe.disturbance();
    if (d) reasons[d] = (reasons[d] ?? 0) + 1;
    const e = probe.env();
    if (e && envs[envs.length - 1] !== e) envs.push(e);
    const c = probe.completedFrames();
    if (c !== done) {
      const n = c - done;
      for (let i = 0; i < n; i++) iv.push((now - tl) / n);
      done = c;
      tl = now;
    }
    onProgress?.(Math.min(1, (now - t0) / (seconds * 1000)));
  }
  const gAll = probe.gpuDurations();
  const g = gAll.slice(-Math.max(0, Math.min(gAll.length, done - f0)));
  return summarise(iv.slice(3), g, seconds, reasons, compilesSince(t0), envs);
}

// ------------------------------------------------------------------------------------------------ the sheet, cleaned

const str = (v: unknown, max = TEXT_MAX) => (typeof v === "string" ? v.slice(0, max) : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const bool = (v: unknown) => (typeof v === "boolean" ? v : null);
const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/**
 * The sheet rebuilt from the schema alone: every field this file names, typed and bounded; any other dropped and listed (`dropped`,
 * by its path). The game writes only what passes here, the kit reads only what passes here: a host name, a user, an address injected
 * anywhere never goes through. Throws on another format or a newer version.
 */
export function cleanSheet(raw: unknown): { sheet: MachineSheet; dropped: string[] } {
  const dropped: string[] = [];
  const o = obj(raw);
  if (!o || o.format !== SHEET_FORMAT) throw new Error(`not a machine sheet (format ${JSON.stringify(o?.format ?? null)})`);
  const version = num(o.version) ?? 0;
  if (version < 1 || version > SHEET_VERSION) throw new Error(`machine sheet version ${version}: this reader knows 1–${SHEET_VERSION}`);
  /** the fields of `src` kept as `pick` reads them; the others' paths noted */
  const keep = <T>(
    src: Record<string, unknown> | null,
    path: string,
    known: readonly string[],
    pick: (s: Record<string, unknown>) => T,
  ) => {
    if (!src) return null;
    for (const k of Object.keys(src)) if (!known.includes(k)) dropped.push(path ? `${path}.${k}` : k);
    return pick(src);
  };
  const top = [
    "format",
    "version",
    "build",
    "date",
    "browser",
    "fingerprint",
    "tier",
    "class",
    "env",
    "settings",
    "profile",
    "budgetMs",
    "measure",
    "compiles",
  ];
  keep(o, "", top, () => null);
  const fp = keep(
    obj(o.fingerprint),
    "fingerprint",
    ["vendor", "architecture", "description", "cores", "memoryGB", "screen", "dpr", "refreshMs"],
    (f): MachineFingerprint => {
      const scr = Array.isArray(f.screen) ? f.screen : [];
      return {
        vendor: str(f.vendor, 60) ?? "",
        architecture: str(f.architecture, 60) ?? "",
        description: str(f.description) ?? "",
        cores: num(f.cores) ?? 0,
        memoryGB: num(f.memoryGB) ?? 0,
        screen: [num(scr[0]) ?? 0, num(scr[1]) ?? 0],
        dpr: num(f.dpr) ?? 1,
        refreshMs: num(f.refreshMs) ?? 0,
      };
    },
  );
  const m = keep(
    obj(o.measure),
    "measure",
    [
      "seconds",
      "images",
      "medianMs",
      "p95Ms",
      "p99Ms",
      "fps",
      "gpuMedianMs",
      "gpuP95Ms",
      "histogram",
      "intervalsMs",
      "intervalsCut",
      "disturbed",
      "reasons",
      "compilesDuring",
      "envs",
    ],
    (s): SheetMeasure => {
      const h = keep(obj(s.histogram), "measure.histogram", ["edgesMs", "counts"], (x) => x) ?? {};
      const nums = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max).map((x) => num(x) ?? 0) : []);
      const reasons: Record<string, number> = {};
      for (const [k, v] of Object.entries(obj(s.reasons) ?? {})) if (/^[a-z0-9-]{1,20}$/.test(k) && num(v) !== null) reasons[k] = num(v)!;
      return {
        seconds: num(s.seconds) ?? 0,
        images: num(s.images) ?? 0,
        medianMs: num(s.medianMs) ?? 0,
        p95Ms: num(s.p95Ms) ?? 0,
        p99Ms: num(s.p99Ms) ?? 0,
        fps: num(s.fps) ?? 0,
        gpuMedianMs: num(s.gpuMedianMs) ?? 0,
        gpuP95Ms: num(s.gpuP95Ms) ?? 0,
        histogram: { edgesMs: nums(h.edgesMs, 32), counts: nums(h.counts, 32) },
        intervalsMs: nums(s.intervalsMs, INTERVALS_MAX),
        intervalsCut: bool(s.intervalsCut) ?? false,
        disturbed: bool(s.disturbed) ?? Object.keys(reasons).length > 0,
        reasons,
        compilesDuring: num(s.compilesDuring) ?? 0,
        envs: (Array.isArray(s.envs) ? s.envs : [])
          .filter((e): e is EnvId => typeof e === "string" && /^E-[A-Z]{2,8}$/.test(e))
          .slice(0, 32),
      };
    },
  );
  const settings = keep(
    obj(o.settings),
    "settings",
    ["quality", "dynamicResolution", "realtimeSubsampling", "pixelRatio", "realtimeBudget"],
    (s) => ({
      quality: str(s.quality, 20) ?? "",
      dynamicResolution: bool(s.dynamicResolution) ?? false,
      realtimeSubsampling: num(s.realtimeSubsampling) ?? str(s.realtimeSubsampling, 10) ?? "",
      pixelRatio: num(s.pixelRatio) ?? 0,
      realtimeBudget: num(s.realtimeBudget) ?? 0,
    }),
  ) ?? { quality: "", dynamicResolution: false, realtimeSubsampling: "", pixelRatio: 0, realtimeBudget: 0 };
  const compiles = keep(obj(o.compiles), "compiles", ["count", "cold", "seconds", "pending", "list", "cut"], (c) => {
    const list: SheetCompile[] = [];
    for (const [i, x] of (Array.isArray(c.list) ? c.list.slice(0, COMPILES_MAX) : []).entries()) {
      const e = keep(obj(x), `compiles.list.${i}`, ["pipeline", "key", "seconds", "ok", "cached", "beforeFirstImage"], (y) => ({
        pipeline: str(y.pipeline, 80) ?? "",
        key: num(y.key) ?? 0,
        seconds: num(y.seconds) ?? 0,
        ok: bool(y.ok) ?? false,
        cached: bool(y.cached) ?? false,
        beforeFirstImage: bool(y.beforeFirstImage) ?? false,
      }));
      if (e) list.push(e);
    }
    return {
      count: num(c.count) ?? list.length,
      cold: num(c.cold) ?? 0,
      seconds: num(c.seconds) ?? 0,
      pending: num(c.pending) ?? 0,
      list,
      cut: bool(c.cut) ?? false,
    };
  }) ?? { count: 0, cold: 0, seconds: 0, pending: 0, list: [], cut: false };
  const sheet: MachineSheet = {
    format: SHEET_FORMAT,
    version,
    build: str(o.build, 40),
    date: str(o.date, 40) ?? "",
    browser: keep(obj(o.browser), "browser", ["platform", "engine"], (b) => ({
      platform: str(b.platform, 40) ?? "",
      engine: str(b.engine, 40) ?? "",
    })) ?? { platform: "", engine: "" },
    fingerprint: fp,
    tier: keep(obj(o.tier), "tier", ["level", "label"], (t) => ({ level: num(t.level) ?? 0, label: str(t.label) ?? "" })),
    class: keep(obj(o.class), "class", ["id", "label", "floorFps", "aimFps", "recognised"], (c) => ({
      id: str(c.id, 60) ?? "",
      label: str(c.label, 60) ?? "",
      floorFps: num(c.floorFps) ?? 0,
      aimFps: num(c.aimFps) ?? 0,
      recognised: bool(c.recognised) ?? false,
    })),
    env: typeof o.env === "string" && /^E-[A-Z]{2,8}$/.test(o.env) ? (o.env as EnvId) : null,
    settings,
    profile: keep(obj(o.profile), "profile", ["env", "settings", "source"], (p) => {
      const s: Record<string, number | boolean | string> = {};
      for (const [k, v] of Object.entries(obj(p.settings) ?? {}))
        if (/^[a-zA-Z]{1,40}$/.test(k) && (typeof v === "number" || typeof v === "boolean" || typeof v === "string"))
          s[k] = typeof v === "string" ? v.slice(0, 20) : v;
      return { env: str(p.env, 12) ?? "", settings: s, source: str(p.source, 120) ?? "" };
    }),
    budgetMs: num(o.budgetMs),
    measure: m,
    compiles,
  };
  return { sheet, dropped };
}

/** a proposed class's id: the adapter's vendor and the cores — nothing of the player's */
export function volunteerId(fp: MachineFingerprint): string {
  const v =
    (fp.vendor || "unknown")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "unknown";
  return `volunteer-${v}-${fp.cores}c`;
}

/** what the kit and the game say of a sheet: the class (recognised, else proposed), the measure against the class's floor */
export function judgeSheet(
  sheet: MachineSheet,
  classes: MachineClass[] = MACHINE_CLASSES,
): { recognised: MachineClass | null; proposed: MachineClass | null; floorHeld: boolean | null; lines: string[] } {
  const fp = sheet.fingerprint;
  const recognised = fp ? recogniseMachine(fp, classes) : null;
  const proposed = fp && !recognised ? proposeClass(fp, volunteerId(fp)) : null;
  const cls = recognised ?? proposed;
  const lines: string[] = [];
  lines.push(`build ${sheet.build ?? "?"}, ${sheet.date}, ${sheet.browser.platform || "?"} ${sheet.browser.engine || ""}`.trim());
  lines.push(fp ? `fingerprint: ${JSON.stringify(fp)}` : "fingerprint: none (the display's refresh was not measured yet)");
  if (sheet.tier) lines.push(`tier ${sheet.tier.level} (${sheet.tier.label})`);
  if (recognised) lines.push(`recognised: ${recognised.id} (floor ${recognised.floorFps}, aim ${recognised.aimFps} images/s)`);
  else if (proposed)
    lines.push(`not recognised — proposed: ${proposed.id} (floor and aim Sam's to set; ${proposed.floorFps}/${proposed.aimFps} to start)`);
  lines.push(
    `environment ${sheet.env ?? "?"}; quality ${sheet.settings.quality}, dynamic resolution ${sheet.settings.dynamicResolution}, subsampling ${sheet.settings.realtimeSubsampling}, pixel ratio ${sheet.settings.pixelRatio}, budget ${sheet.budgetMs ?? "?"} ms${sheet.profile ? `, profile ${JSON.stringify(sheet.profile.settings)}` : ""}`,
  );
  let floorHeld: boolean | null = null;
  const m = sheet.measure;
  if (m) {
    lines.push(
      `measure ${m.seconds} s: ${m.images} images, median ${m.medianMs} ms (${m.fps} images/s), p95 ${m.p95Ms}, p99 ${m.p99Ms} ms; GPU ${m.gpuMedianMs}/${m.gpuP95Ms} ms; ${m.envs.join(" → ") || "?"}`,
    );
    if (m.disturbed) lines.push(`  disturbed: ${JSON.stringify(m.reasons)} — the figures are not a clean measure`);
    if (m.compilesDuring) lines.push(`  ${m.compilesDuring} compile(s) during the measure`);
    if (cls && m.images > 0) {
      // (the floor as profile-floor judges it: the median at the floor, the p95 under 1.5 floor intervals)
      floorHeld = m.fps >= cls.floorFps && m.p95Ms <= (1.5 * 1000) / cls.floorFps;
      lines.push(`  floor ${cls.floorFps} images/s: ${floorHeld ? "held" : "NOT held"}${m.disturbed ? " (disturbed)" : ""}`);
    }
  } else lines.push("measure: none");
  const c = sheet.compiles;
  lines.push(`compiles: ${c.count} (${c.cold} cold, ${c.seconds.toFixed(1)} s in all, ${c.pending} pending)${c.cut ? " — list cut" : ""}`);
  for (const x of [...c.list].sort((a, b) => b.seconds - a.seconds).slice(0, 5))
    lines.push(`  ${x.pipeline} key ${x.key}: ${x.seconds.toFixed(1)} s${x.cached ? " (cached)" : ""}${x.ok ? "" : " FAILED"}`);
  return { recognised, proposed, floorHeld, lines };
}

// ------------------------------------------------------------------------------------------------ the business action

/** what the action reads of the game (main.ts) */
export interface SheetHost {
  probe: FrameProbe;
  machine(): {
    fingerprint: MachineFingerprint | null;
    class: MachineClass | null;
    profile: { env: string; settings: object; source: string } | null;
    budgetMs: number;
  };
  tier(): { level: number; label: string } | null;
  settings(): MachineSheet["settings"];
  compileReport(): {
    compiles: {
      pipeline: string;
      key: number;
      startedAt: number;
      seconds: number;
      ok: boolean;
      cached: boolean;
      beforeFirstImage: boolean;
    }[];
    count: number;
    cold: number;
    seconds: number;
    pending: number;
  };
  build(): string | null;
  browser(): { platform: string; engine: string };
  /** now as a date (the sheet's) */
  date(): Date;
}

export interface SheetState {
  running: boolean;
  seconds: number;
  /** 0…1 while running */
  progress: number;
  last: MachineSheet | null;
  /** how the last one was handed to the player (the Labo's, TARS's): downloaded, copied — null: not delivered */
  delivered: { file: string; downloaded: boolean; copied: boolean } | null;
}

export class MachineSheetAction {
  private running: Promise<MachineSheet> | null = null;
  private seconds = 0;
  private progress = 0;
  private last: MachineSheet | null = null;
  private lastMeasure: SheetMeasure | null = null;
  private delivered: SheetState["delivered"] = null;
  /** how a sheet is handed to the player (main.ts: deliverSheet — a download and the clipboard); none in the tests */
  deliver: ((s: MachineSheet) => Promise<{ file: string; downloaded: boolean; copied: boolean }>) | null = null;

  constructor(private host: SheetHost) {}

  /** the sheet now, with the last measure (null if none) — cleaned: what would be written */
  sheet(measure: SheetMeasure | null = this.lastMeasure): MachineSheet {
    const h = this.host;
    const m = h.machine();
    const fp = m.fingerprint;
    const cls = m.class
      ? { id: m.class.id, label: m.class.label, floorFps: m.class.floorFps, aimFps: m.class.aimFps, recognised: true }
      : fp
        ? (() => {
            const p = proposeClass(fp, volunteerId(fp));
            return { id: p.id, label: p.label, floorFps: p.floorFps, aimFps: p.aimFps, recognised: false };
          })()
        : null;
    const cr = h.compileReport();
    const list = cr.compiles.slice(-COMPILES_MAX);
    const raw = {
      format: SHEET_FORMAT,
      version: SHEET_VERSION,
      build: h.build(),
      date: h.date().toISOString(),
      browser: h.browser(),
      fingerprint: fp,
      tier: h.tier(),
      class: cls,
      env: h.probe.env(),
      settings: h.settings(),
      profile: m.profile ? { env: m.profile.env, settings: m.profile.settings, source: m.profile.source } : null,
      budgetMs: +m.budgetMs.toFixed(2),
      measure,
      compiles: {
        count: cr.count,
        cold: cr.cold,
        seconds: +cr.seconds.toFixed(2),
        pending: cr.pending,
        list: list.map((c) => ({
          pipeline: c.pipeline,
          key: c.key,
          seconds: +c.seconds.toFixed(2),
          ok: c.ok,
          cached: c.cached,
          beforeFirstImage: c.beforeFirstImage,
        })),
        cut: cr.compiles.length > list.length,
      },
    };
    return cleanSheet(raw).sheet;
  }

  /** a measure of `seconds` (3–60, 15 by default) where the player is, then the sheet; `deliver`: downloaded and copied (the
   *  player's ways in). One at a time: asked again while it runs, the same measure answers. */
  run(seconds = SHEET_SECONDS, o: { deliver?: boolean } = {}): Promise<MachineSheet> {
    if (this.running) return this.running;
    const s = Math.min(SHEET_SECONDS_MAX, Math.max(SHEET_SECONDS_MIN, Number.isFinite(seconds) ? seconds : SHEET_SECONDS));
    this.seconds = s;
    this.progress = 0;
    const compilesSince = (t0: number) => this.host.compileReport().compiles.filter((c) => c.startedAt >= t0).length;
    this.running = (async () => {
      try {
        const m = await measureFrames(s, this.host.probe, compilesSince, (p) => (this.progress = p));
        this.lastMeasure = m;
        const sheet = this.sheet(m);
        this.last = sheet;
        this.delivered = null;
        if (o.deliver && this.deliver) this.delivered = await this.deliver(sheet);
        return sheet;
      } finally {
        this.running = null;
        this.progress = 0;
      }
    })();
    return this.running;
  }

  state(): SheetState {
    return { running: !!this.running, seconds: this.seconds, progress: this.progress, last: this.last, delivered: this.delivered };
  }
}

/** the sheet's file name: its date, nothing else */
export function sheetFileName(sheet: MachineSheet): string {
  return `kerr-machine-sheet-${sheet.date.slice(0, 19).replace(/[:T]/g, "-")}.json`;
}

/** The player's copy: the JSON downloaded (a file in his downloads) and put on the clipboard (the browser may refuse it — no user
 *  gesture left after a 15 s measure: said, the file is there). */
export async function deliverSheet(sheet: MachineSheet): Promise<{ file: string; downloaded: boolean; copied: boolean }> {
  const text = JSON.stringify(sheet, null, 1);
  const file = sheetFileName(sheet);
  let downloaded = false;
  let copied = false;
  try {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = file;
    // (not put in the page: a detached link downloads as well — the Labo's settings export's way)
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    downloaded = true;
  } catch {}
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch {}
  return { file, downloaded, copied };
}

/** the platform and the browser's engine as the page says them, coarse (no full user agent) */
export function browserOf(nav: {
  userAgent?: string;
  userAgentData?: { platform?: string; brands?: { brand: string; version: string }[] };
}) {
  const ua = nav.userAgent ?? "";
  const platform =
    nav.userAgentData?.platform ||
    (/Windows/.test(ua)
      ? "Windows"
      : /Mac OS X/.test(ua)
        ? "macOS"
        : /Android/.test(ua)
          ? "Android"
          : /iPhone|iPad/.test(ua)
            ? "iOS"
            : /Linux/.test(ua)
              ? "Linux"
              : "");
  const brand = nav.userAgentData?.brands?.find((b) => !/Not.?A.?Brand|Chromium/i.test(b.brand));
  const engine = brand
    ? `${brand.brand} ${brand.version}`
    : (
        /Edg\/(\d+)/.exec(ua)?.[0] ??
        /Chrome\/(\d+)/.exec(ua)?.[0] ??
        /Firefox\/(\d+)/.exec(ua)?.[0] ??
        /Version\/(\d+).*Safari/.exec(ua)?.[0] ??
        ""
      )
        .replace(/\//, " ")
        .replace(/^Version (\d+).*$/, "Safari $1");
  return { platform: platform.slice(0, 40), engine: engine.slice(0, 40) };
}
