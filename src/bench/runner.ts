// The Kerr Bench's run (kerr-bench/3, 17 Dec 2026 — Sam: « des benchmarks utiles AAA » for the machines' settings): the environments
// of PLAN-REGLAGES-MACHINES §4 one after another, each set as the e2e set them (bench/place.ts), its waits and the loads behind them
// read from the load trace, then the game played as shipped and judged against the floor of the machine's class; in the complete run,
// each precision knob's cost (the cost bench's A B B A, its witnesses), J0's reference flight played whole, and the profiles the
// optimiser draws from the costs. The report: bench/report.ts.
//
// The game as shipped: the bench's page starts from the defaults (main.ts: no player's preferences read, none written), in Game's
// automatic mode with its governors free — the machine's profile, when its class is recognised, taken by the game itself
// (quality/machine.ts). Every sound of the game silenced while it runs (Sam, 17 Dec 2026), the settings given back at the end.
//
// One measuring logic for every reader: the bench's screen (ui/bench.ts), `__bh.bench`, scripts/bench.ts headless — and the same
// views, knobs and rules as the e2e's cost and floor benches (src/quality/env-places.ts, profile-floor's verdict).

import { tr } from "../i18n";
import { ENV_PLACES, J0_FLIGHT, type EnvPlace, coarserBlock, envPlace, probesOf } from "../quality/env-places";
import type { EnvId } from "../quality/environment";
import { KNOBS } from "../quality/knobs";
import { type MachineClass, type MachineFingerprint, MACHINE_CLASSES, optimise, proposeClass, recogniseMachine } from "../quality/profiles";
import { volunteerId } from "../quality/machine-sheet";
import { QUALITY, type Settings } from "../settings";
import type { TraceSpan } from "../load/trace";
import { type PlaceHost, placeEnv } from "./place";
import {
  type BenchDepth,
  type BenchReport,
  COST_FRAMES,
  DEPTH_ENVS,
  type EnvLoads,
  type EnvPlay,
  type EnvResult,
  type JourneyPoint,
  type JourneyResult,
  type KnobRow,
  type MachineClassSeen,
  PLAY_SECONDS,
  SCHEMA,
  knobRow,
  loadsOf,
  playOf,
  scoreOf,
  verdictOf,
} from "./report";

type Value = number | boolean | string;

/** what the bench drives beyond the placing (main.ts gives the live game; the tests a fake one) */
export interface BenchHost extends PlaceHost {
  /** the frames presented: the renderer's completed frames, the GPU's last durations [ms] */
  completedFrames(): number;
  gpuDurations(): number[];
  /** what holds or hides the game now (hidden, paused, stage-0…), null: nothing */
  disturbance(): string | null;
  env(): EnvId | null;
  machine(): { fingerprint: MachineFingerprint | null; class: MachineClass | null; profile: { settings: object; source: string } | null };
  tier(): { level: number; label: string };
  /** the tracer's realtime blocks now, the frame time the governors aim at [ms], the canvas [px] */
  block(): number;
  budgetMs(): number;
  canvas(): [number, number];
  /** the GPU profiler on or off (off while measuring: its timestamps cost the frame) */
  profiler(on: boolean): void;
  /** the load trace's spans over [t0, t1], the loading stages begun since t0 */
  loads(t0: number, t1: number): { spans: TraceSpan[]; stages: string[] };
  tilesPending(): number;
  compilingCount(): number;
  vramMiB(): { mib: number; peakMiB: number } | null;
  /** every sound stopped now (the voices being said, the speech synthesis) — the settings silence the rest */
  hush(): void;
  /** the system as WebGPU and the browser tell it */
  system(): Pick<BenchReport, "browser" | "gpu" | "features" | "limits" | "screen">;
  firstImageMs(): number | null;
  bootStages(): { id: string; ms: number }[];
  build(): string | null;
  lost(): string | null;
  gpuErrors(): number;
  caughtErrors(): Record<string, number>;
  /** a capture of the screen (scripts/bench.ts, headless): its path, or null */
  shot?: (name: string) => Promise<string | null>;
}

export interface BenchProgress {
  /** 0…1 */
  frac: number;
  /** the environment measured (its id; "j0-flight" for the flight) */
  env: string;
  label: string;
  phase: "start" | "placing" | "compiling" | "loading" | "settling" | "playing" | "costs" | "flight" | "done";
  /** the knob measured (costs) */
  detail?: string;
  /** images a second, the last half-second's */
  fps: number;
}

export interface RunOptions {
  depth: BenchDepth;
  machineLabel?: string;
  /** the environments measured (default: the depth's) */
  envs?: string[];
  /** the seconds played in each (default: the depth's) */
  seconds?: number;
  /** the complete run's costs and flight, apart (default: the depth's) */
  costs?: boolean;
  flight?: boolean;
  onProgress?: (p: BenchProgress) => void;
  /** an environment measured (the screen fills its card) */
  onEnv?: (e: EnvResult) => void;
}

/** every sound of the game off while the bench runs (Sam, 17 Dec 2026) */
export const SILENT: Partial<Settings> = { sound: false, voice: false, music: false, tarsRemarks: false } as Partial<Settings>;
/**
 * The game as shipped, its automatic mode — the Game quality's values (the game's scene sets them, game:artemis), its governors free —,
 * its rate **bounded at 60** (BOUNDED_FPS): a palier is judged bounded and sustained (Sam, 13 Nov 2026, J0-CONTRAT §2), not a GPU at
 * 100 % running at the display's rate (120 Hz on this Mac). Both reference runs of 17 Dec 2026 (complete, ~21 min) ended under Heavy
 * thermal pressure all the same — 210 of 242 samples at the display's rate, 185 of 213 bounded: the state a long game leaves the M1 Max
 * in, which is the one a palier is judged in. 60 is also the score's count (report.ts SCORE_CAP_FPS). Its settings are the player's
 * kind (« pref »): a scene keeps them.
 */
export const BOUNDED_FPS = 60;
const SHIPPED: Partial<Settings> = { ...QUALITY.game, quality: "game", fpsCap: BOUNDED_FPS, autosave: false } as Partial<Settings>;
/** the environment taken (its dwell) and the governors settled from the load, before the play [ms] */
const DWELL_MS = 4000;

class Cancelled extends Error {}

export class KerrBench {
  running = false;
  private cancelled = false;
  private fps = 0;
  private progressFn: (p: BenchProgress) => void = () => {};
  private last: BenchProgress = { frac: 0, env: "", label: "", phase: "start", fps: 0 };
  /** the profiles proposed by the last complete run (« Apply ») */
  lastReport: BenchReport | null = null;

  constructor(private h: BenchHost) {}

  cancel() {
    this.cancelled = true;
  }

  /** the class the machine is recognised as, else the one the kit would propose (floor 30, aim 60 — Sam's to set) */
  classSeen(): { cls: MachineClass | null; seen: MachineClassSeen | null } {
    const fp = this.h.machine().fingerprint;
    const rec = this.h.machine().class ?? (fp ? recogniseMachine(fp, MACHINE_CLASSES) : null);
    const cls = rec ?? (fp ? proposeClass(fp, volunteerId(fp)) : null);
    if (!cls) return { cls: null, seen: null };
    return {
      cls,
      seen: { id: cls.id, label: cls.label, floorFps: cls.floorFps, aimFps: cls.aimFps, recognised: !!rec, estimated: !!cls.estimated },
    };
  }

  /** a whole run: its report (a partial one when cancelled or the GPU lost) */
  async run(o: RunOptions): Promise<BenchReport> {
    const h = this.h;
    this.cancelled = false;
    this.running = true;
    this.progressFn = o.onProgress ?? (() => {});
    const t0 = h.now();
    const kept = { ...h.settings };
    const ids = o.envs ?? DEPTH_ENVS[o.depth];
    const places = ids.map((id) => envPlace(id));
    const seconds = o.seconds ?? PLAY_SECONDS[o.depth];
    const costs = o.costs ?? o.depth === "complete";
    const flight = o.flight ?? o.depth === "complete";
    // (the steps' weights, for the band of progress: a place and its play; its costs ~4 times that; the flight ~3)
    const w = { env: 1, costs: costs ? 4 : 0, flight: flight ? 3 : 0 };
    const total = places.length * (w.env + w.costs) + w.flight || 1;
    let done = 0;
    const report = this.emptyReport(o);
    let witness: { full: number; half: number; seen: boolean } | null = null;
    try {
      this.silence();
      this.progress(0, "", "", "start");
      // (the machine as the game sees it: its fingerprint waits for the display's refresh measured — a few seconds after the start)
      const tw = h.now();
      while (!h.machine().fingerprint && h.now() - tw < 10_000) await this.frame();
      const { cls, seen } = this.classSeen();
      report.fingerprint = h.machine().fingerprint;
      report.class = seen;
      report.tier = h.tier();
      const floor = cls?.floorFps ?? 30;
      for (const p of places) {
        const label = tr(p.label);
        const res = await this.env(p, seconds, floor, (f, phase) => this.progress((done + w.env * f) / total, p.id, label, phase));
        done += w.env;
        if (costs && res.status !== "skipped" && res.status !== "error") {
          const c = await this.costs(p, !witness, (f, knob) => this.progress((done + w.costs * f) / total, p.id, label, "costs", knob));
          res.costs = c.costs;
          if (c.witness) witness = c.witness;
        }
        done += w.costs;
        report.envs.push(res);
        o.onEnv?.(res);
      }
      if (flight) {
        this.progress(done / total, "j0-flight", "J0", "flight");
        report.journey = await this.journey(floor, (f) => this.progress((done + w.flight * f) / total, "j0-flight", "J0", "flight"));
        done += w.flight;
      }
      if (witness) {
        const aa = report.envs.flatMap((e) => e.costs?.rows ?? []).reduce((a, r) => Math.max(a, r.noise), 0);
        report.witness = { ...witness, aaMaxMs: +aa.toFixed(2) };
      }
      if (costs && cls) report.proposed = this.propose(report, cls);
    } catch (e) {
      if (e instanceof Cancelled) report.cancelled = true;
      else report.errors.deviceLost = h.lost() ?? (e as Error).message;
    } finally {
      this.running = false;
      h.profiler(true);
      Object.assign(h.settings, kept);
      h.refresh();
    }
    report.score = scoreOf(report.envs, o.depth);
    report.memory.peakMiB = h.vramMiB()?.peakMiB ?? null;
    report.errors.gpu = h.gpuErrors();
    report.errors.caught = h.caughtErrors();
    report.durationS = Math.round((h.now() - t0) / 1000);
    this.progress(1, "", "", "done");
    this.lastReport = report;
    return report;
  }

  /** one environment: placed, awaited, its loads read, played, judged */
  async env(
    p: EnvPlace,
    seconds: number,
    floorFps: number,
    onStep: (f: number, phase: BenchProgress["phase"]) => void = () => {},
  ): Promise<EnvResult> {
    const h = this.h;
    const out: EnvResult = {
      id: p.id,
      env: p.env,
      seen: null,
      label: p.label.en,
      status: "ok",
      missing: [],
      place: null,
      waits: { kernelsMs: 0, dataMs: 0, againMs: 0 },
      loads: loadsOf([]),
      play: null,
      profile: null,
      verdict: "unknown",
      costs: null,
      vramMiB: null,
    };
    if (p.scene && !h.hasScene(p.scene)) return { ...out, status: "skipped", missing: [`no scene "${p.scene}" in this build`] };
    try {
      // (the game as shipped again — the environment before may have changed the weather, the craft, the mount —, silent)
      Object.assign(h.settings, SHIPPED, SILENT);
      h.refresh();
      onStep(0, "placing");
      const t0 = h.now();
      h.profiler(false);
      const placed = await placeEnv(
        this.placeHost((phase) => onStep(0.2, phase)),
        p,
      );
      out.missing.push(...placed.missing);
      out.waits = placed.waits;
      out.place = placed.place;
      onStep(0.5, "settling");
      await this.hold(DWELL_MS);
      const t1 = h.now();
      const l = h.loads(t0, t1);
      out.loads = loadsOf(l.spans, l.stages);
      onStep(0.6, "playing");
      out.play = await this.play(seconds, !p.flight, (f) => onStep(0.6 + 0.4 * f, "playing"));
      out.seen = h.env();
      const prof = h.machine().profile;
      out.profile = prof ? { settings: { ...(prof.settings as Record<string, Value>) }, source: prof.source } : null;
      out.verdict = verdictOf(out.play, floorFps);
      out.vramMiB = h.vramMiB() ? Math.round(h.vramMiB()!.mib) : null;
      if (out.missing.length) out.status = "partial";
      if (h.shot) await this.pose(() => h.shot!(`env-${p.id}`));
    } catch (e) {
      if (e instanceof Cancelled || h.lost()) throw e;
      out.status = "error";
      out.error = (e as Error).message.slice(0, 160);
    }
    return out;
  }

  /**
   * `seconds` of the game as it runs: the intervals between new images (profile-floor's way — the renderer's completed frames between
   * animation frames, the first three left out), the GPU's frames. A view placed by a scene (no craft flying it) is turned slowly, as a
   * player looking round: held still, it is the refinement the game measures.
   */
  async play(seconds: number, turn: boolean, onFrac: (f: number) => void = () => {}): Promise<EnvPlay> {
    const h = this.h;
    const iv: number[] = [];
    const reasons: Record<string, number> = {};
    const t0 = h.now();
    let tl = t0;
    let done = h.completedFrames();
    const f0 = done;
    while (h.now() - t0 < seconds * 1000) {
      if (turn) h.settings.yaw = (h.settings.yaw + 0.25) % 360;
      h.touch();
      await this.frame();
      const now = h.now();
      const d = h.disturbance();
      if (d) reasons[d] = (reasons[d] ?? 0) + 1;
      const c = h.completedFrames();
      if (c !== done) {
        const n = c - done;
        for (let i = 0; i < n; i++) iv.push((now - tl) / n);
        done = c;
        tl = now;
        const k = iv.slice(-15);
        this.fps =
          (1000 * k.length) /
          Math.max(
            1,
            k.reduce((a, x) => a + x, 0),
          );
      }
      onFrac(Math.min(1, (now - t0) / (seconds * 1000)));
    }
    const g = h.gpuDurations();
    return playOf(iv.slice(3), g.slice(-Math.max(0, Math.min(g.length, done - f0))), seconds, {
      reasons,
      block: h.block(),
      budgetMs: h.budgetMs(),
      canvas: h.canvas(),
    });
  }

  /**
   * The cost bench's measures (D2, tests/e2e/probes/env-cost.e2e.test.ts — the same knobs, values and order): the governors pinned
   * where they were, the frame's GPU time at each knob's lighter and heavier value, A B B A; the positive witness once (the render scale
   * halved must cut the frame).
   */
  async costs(
    p: EnvPlace,
    withWitness: boolean,
    onStep: (f: number, knob: string) => void = () => {},
  ): Promise<{ costs: EnvResult["costs"]; witness: { full: number; half: number; seen: boolean } | null }> {
    const h = this.h;
    const s = h.settings as unknown as Record<string, Value>;
    const kept = { dynamicResolution: s.dynamicResolution, fpsCap: s.fpsCap, realtimeSubsampling: s.realtimeSubsampling };
    // (the governors pinned: what they would do with a knob's change is not the knob's cost; the realtime blocks where the governor had
    // them — on the raster Earth they stay « auto »: there the sky's rays go at 16 × 16 only under « auto »)
    const b = [1, 2, 3, 4, 6, 8].filter((x) => x <= (h.block() || 2)).pop() ?? 1;
    Object.assign(h.settings, { dynamicResolution: false, fpsCap: 0 });
    if (!p.flight && s.realtimeSubsampling === "auto") s.realtimeSubsampling = b;
    h.refresh();
    const pinned = typeof s.realtimeSubsampling === "number" ? (s.realtimeSubsampling as number) : h.block();
    const base = await this.gpuFrame(COST_FRAMES);
    let witness: { full: number; half: number; seen: boolean } | null = null;
    const probes = probesOf(p);
    const steps = probes.length + (withWitness ? 1 : 0);
    let k = 0;
    if (withWitness) {
      onStep(0, "pixelRatio ×0.5");
      const pr = s.pixelRatio as number;
      const full = (await this.at("pixelRatio", pr)).p50;
      const half = (await this.at("pixelRatio", pr * 0.5)).p50;
      await this.at("pixelRatio", pr);
      // (20 %: a quarter of the pixels cut kerr-mini's orbit frame by 61 %, the M1 Max's by 30 % — env-cost's witness, 15 Dec 2026)
      witness = { full, half, seen: half < full * 0.8 };
      k++;
    }
    const rows: KnobRow[] = [];
    for (const [key, l0, h0] of probes) {
      onStep(k / steps, key);
      const [light, heavy] = key === "realtimeSubsampling" ? [coarserBlock(pinned), pinned] : [l0, h0];
      if (KNOBS[key as keyof typeof KNOBS]?.cls !== "precision") throw new Error(`${key} is no precision knob (quality/knobs.ts)`);
      const was = s[key]!;
      // (each value once first: its kernels compiled, its data in — and taken: a value the game refuses is no measure)
      await this.at(key, light);
      if (key !== "realtimeSubsampling" && s[key] !== light) {
        await this.at(key, was);
        k++;
        continue;
      }
      await this.at(key, heavy);
      const a1 = await this.at(key, light);
      const b1 = await this.at(key, heavy);
      const b2 = await this.at(key, heavy);
      const a2 = await this.at(key, light);
      await this.at(key, was);
      rows.push(knobRow(key, light, heavy, a1, b1, b2, a2));
      k++;
    }
    Object.assign(h.settings, kept);
    h.refresh();
    onStep(1, "");
    return { costs: { pinnedBlock: pinned, base: { p50: base.p50, p95: base.p95 }, rows }, witness };
  }

  /** one value applied through the game's setter, its kernels in, the frame measured */
  private async at(key: string, v: Value) {
    const h = this.h;
    h.set(key as keyof Settings, v as never);
    h.touch();
    const t = h.now();
    while (!h.kernelsIn() && h.now() - t < 60_000) await this.frame();
    await this.hold(400);
    return this.gpuFrame(COST_FRAMES);
  }

  /** the whole frame, the profiler off: the GPU's completed frames [ms] — median and 95th centile (the cost bench's FRAME) */
  private async gpuFrame(frames: number): Promise<{ p50: number; p95: number }> {
    const h = this.h;
    for (let i = 0; i < 15; i++) {
      h.touch();
      await this.frame();
    }
    const f0 = h.completedFrames();
    for (let i = 0; i < frames; i++) {
      h.touch();
      await this.frame();
    }
    const g = h.gpuDurations().slice(-Math.max(0, Math.min(frames, h.completedFrames() - f0)));
    const q = (p: number) => {
      const s = [...g].sort((a, b) => a - b);
      return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))]! : 0;
    };
    return { p50: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2) };
  }

  /** J0's reference flight played whole: placed as the e2e place it, its turn at 25 s to 340°, a point a second */
  async journey(floorFps: number, onFrac: (f: number) => void = () => {}): Promise<JourneyResult> {
    const h = this.h;
    const p = envPlace("j0");
    Object.assign(h.settings, SHIPPED, SILENT);
    h.refresh();
    const placed = await placeEnv(this.placeHost(), p);
    await this.hold(DWELL_MS);
    const t0 = h.now();
    const iv: number[] = [];
    const points: JourneyPoint[] = [];
    let sec: number[] = [];
    let secStart = t0;
    let tl = t0;
    let done = h.completedFrames();
    const f0 = done;
    let turned = false;
    const total = J0_FLIGHT.flightS * 1000;
    while (h.now() - t0 < total) {
      h.touch();
      await this.frame();
      const now = h.now();
      if (!turned && now - t0 >= J0_FLIGHT.turnAtS * 1000) {
        const m = h.jet.modes();
        const g = h.geo();
        if (m.alt !== null && g) h.jet.hold(m.alt, J0_FLIGHT.turnTo, p.flight!.speed);
        turned = m.alt !== null;
      }
      const c = h.completedFrames();
      if (c !== done) {
        const n = c - done;
        for (let i = 0; i < n; i++) {
          iv.push((now - tl) / n);
          sec.push((now - tl) / n);
        }
        done = c;
        tl = now;
        const k = iv.slice(-15);
        this.fps =
          (1000 * k.length) /
          Math.max(
            1,
            k.reduce((a, x) => a + x, 0),
          );
      }
      if (now - secStart >= 1000) {
        const s = [...sec].sort((a, b) => a - b);
        const g = h.gpuDurations();
        points.push({
          t: Math.round((now - t0) / 100) / 10,
          fps: s.length ? +(1000 / s[Math.floor(s.length / 2)]!).toFixed(1) : 0,
          p95: s.length ? +s[Math.min(s.length - 1, Math.floor(0.95 * s.length))]!.toFixed(1) : 0,
          gpu: g.length ? +g[g.length - 1]!.toFixed(1) : 0,
          env: h.env(),
          tilesPending: h.tilesPending(),
          compiling: h.compilingCount(),
        });
        sec = [];
        secStart = now;
      }
      onFrac((now - t0) / total);
    }
    const g = h.gpuDurations();
    const play = playOf(iv.slice(3), g.slice(-Math.max(0, Math.min(g.length, done - f0))), J0_FLIGHT.flightS, {
      block: h.block(),
      budgetMs: h.budgetMs(),
      canvas: h.canvas(),
    });
    const l = h.loads(t0, h.now());
    return {
      id: "j0-flight",
      seconds: J0_FLIGHT.flightS,
      turned,
      missing: placed.missing,
      play,
      points,
      loads: loadsOf(l.spans, l.stages),
      verdict: verdictOf(play, floorFps),
    };
  }

  /** the optimiser's profiles from this machine's costs (quality/profiles.ts optimise — the lab's sheets' own) */
  propose(r: BenchReport, cls: MachineClass): BenchReport["proposed"] {
    const source = `Kerr Bench ${r.runId.slice(0, 8)} ${r.date.slice(0, 10)}${r.build ? ` ${r.build}` : ""}`;
    const profiles = [];
    const seenEnv = new Set<EnvId>();
    for (const e of r.envs) {
      if (!e.costs || seenEnv.has(e.env)) continue;
      seenEnv.add(e.env);
      profiles.push(optimise({ id: e.id, env: e.env, base: e.costs.base, costs: e.costs.rows }, cls, source));
    }
    return profiles.length ? { classId: cls.id, floorFps: cls.floorFps, aimFps: cls.aimFps, profiles } : null;
  }

  // ---------------------------------------------------------------------------------------------- the loop

  private placeHost(onPhase: (p: BenchProgress["phase"]) => void = () => {}): PlaceHost {
    const h = this.h;
    // (the placing's waits are the bench's frames: the cancel and a lost GPU end them; their phase said on the band)
    let said: BenchProgress["phase"] | null = null;
    return {
      ...h,
      settings: h.settings,
      jet: h.jet,
      frame: async () => {
        const ph: BenchProgress["phase"] = !h.kernelsIn() ? "compiling" : !h.earthSettled() ? "loading" : "placing";
        if (ph !== said) onPhase((said = ph));
        await this.frame();
      },
    };
  }

  private silence() {
    Object.assign(this.h.settings, SILENT);
    this.h.hush();
    this.h.refresh();
  }

  private async frame() {
    await this.h.frame();
    if (this.cancelled) throw new Cancelled();
    const lost = this.h.lost();
    if (lost) throw new Error(`the GPU was lost: ${lost}`);
  }

  private async hold(ms: number) {
    const t = this.h.now();
    while (this.h.now() - t < ms) {
      this.h.touch();
      await this.frame();
    }
  }

  /** while `f` runs (a capture), the frames go on */
  private async pose<T>(f: () => Promise<T>): Promise<T> {
    let over = false;
    const p = f().finally(() => (over = true));
    while (!over) await this.frame();
    return p;
  }

  private progress(frac: number, env: string, label: string, phase: BenchProgress["phase"], detail?: string) {
    this.last = { frac: Math.min(1, frac), env, label, phase, fps: +this.fps.toFixed(1), ...(detail ? { detail } : {}) };
    this.progressFn(this.last);
  }

  private emptyReport(o: RunOptions): BenchReport {
    const h = this.h;
    const sys = h.system();
    return {
      schema: SCHEMA,
      runId: globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2),
      depth: o.depth,
      date: new Date().toISOString(),
      build: h.build(),
      url: typeof location !== "undefined" ? location.origin + location.pathname : "",
      machineLabel: (o.machineLabel ?? "").slice(0, 80),
      durationS: 0,
      cancelled: false,
      ...sys,
      fingerprint: null,
      tier: null,
      class: null,
      viewport: typeof innerWidth !== "undefined" ? [innerWidth, innerHeight, devicePixelRatio] : [0, 0, 1],
      boot: { firstImageMs: h.firstImageMs(), stages: h.bootStages() },
      envs: [],
      journey: null,
      witness: null,
      proposed: null,
      score: { kerrScore: null, partial: true, held: 0, near: 0, under: 0, measured: 0 },
      memory: { peakMiB: null },
      errors: { gpu: 0, caught: {}, deviceLost: null },
    };
  }
}

/** the environments a depth measures, with their labels (the screen's list) */
export const benchEnvs = (depth: BenchDepth) => DEPTH_ENVS[depth].map((id) => ENV_PLACES.find((p) => p.id === id)!);

export type { EnvLoads };
