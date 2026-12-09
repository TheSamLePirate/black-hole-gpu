// The dashboard's promo films (PLAN-VIDEOS-PROMO PV6 — Sam, 3 Dec 2026: « le lancement des e2e promo doit être lançable depuis le
// dashboard e2e, avec toutes les options, pour que je puisse le lancer moi-même, vérifier et lancer plusieurs versions pour tester la
// qualité »): the films offered and their settings (tests/e2e/lib/promo-settings.ts), and every film made — a dashboard run's, here
// (remote-results/dash/<id>/promo) or on the mini (its job's artifacts, remote-results/<job>/artifacts/remote-results/promo-<name>),
// or one run by hand — with its settings as asked and as held, its films, its stills, its numbers (cuts.json).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { PROMO_CHOICES, PROMO_ENV } from "../../tests/e2e/lib/promo-settings";
import { DASH, RESULTS, type Run } from "./runs";

const PROMO_DIRS = ["scripts/media", "tests/e2e"];

export interface PromoFilmInfo {
  /** promo-<name> */
  file: string;
  name: string;
  /** the film's first line of comment: what it films */
  what: string;
  /** its length by default [s] (PROMO_S), when it has one */
  seconds: number | null;
}

/** A banner's template made readable: a constant of the file put in (`const SECONDS = Number(process.env.PROMO_S ?? 96)` → 96,
 *  `const CODE = "LFPG"`), the profile's label dropped (the film's own), any other expression shown « … ». */
export function resolveBanner(banner: string, src: string): string {
  const consts = new Map<string, string>();
  for (const m of src.matchAll(
    /^const ([A-Z][A-Z0-9_]*) = (?:Number\(process\.env\.\w+ \?\? (\d+(?:\.\d+)?)\)|process\.env\.\w+ \?\? "([^"]*)"|"([^"]*)"|(\d+(?:\.\d+)?));/gm,
  ))
    consts.set(m[1]!, m[2] ?? m[3] ?? m[4] ?? m[5] ?? "");
  return (
    banner
      .replace(/,?\s*(?:·|en)\s*\$\{promoLabel\([^}]*\)\}/g, "")
      .replace(/\$\{([A-Z][A-Z0-9_]*)\}/g, (_all, k: string) => consts.get(k) ?? "…")
      .replace(/\$\{[^}]*\}/g, "…")
      // (what stays unknown said once, not at every turn: a lone « … » segment, a duration unknown dropped)
      .replace(/,?\s*·?\s*~?… s\b/g, "")
      .replace(/,\s*…(?=\s*(?:·|$))/g, "")
      .replace(/^…\s*·\s*/, "")
      .replace(/\s+/g, " ")
      .replace(/[\s·,]+$/, "")
      .trim()
  );
}

/** The promo e2e and what each films. */
export function promoFilms(): PromoFilmInfo[] {
  const seen = new Set<string>();
  const hits: { dir: string; f: string }[] = [];
  for (const dir of PROMO_DIRS) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      if (!/^promo-[a-z-]+\.e2e\.test\.ts$/.test(f) || seen.has(f)) continue;
      seen.add(f);
      hits.push({ dir, f });
    }
  }
  return hits
    .sort((a, b) => a.f.localeCompare(b.f))
    .map(({ dir, f }) => {
      const src = readFileSync(join(dir, f), "utf8");
      const name = f.replace(/^promo-/, "").replace(/\.e2e\.test\.ts$/, "");
      // (the scenario's banner: « Vidéo promo · PV4-7 · ponts de France, … »)
      const banner = /scenario\(\s*`Vidéo promo · ([^`]*?)`/.exec(src)?.[1] ?? "";
      const seconds = Number(/PROMO_S \?\? (\d+)/.exec(src)?.[1] ?? Number.NaN);
      return { file: `promo-${name}`, name, what: resolveBanner(banner, src), seconds: Number.isFinite(seconds) ? seconds : null };
    });
}

export interface PromoOutput {
  /** a stable key: the folder */
  key: string;
  film: string;
  where: string;
  /** when it started [ms] */
  at: number;
  state: "running" | "queued" | "done" | "cancelled";
  exit: number | null;
  /** the dashboard run that made it (none: run by hand) */
  run?: string;
  /** the mini's job */
  job?: string;
  /** the settings asked: the run's environment (PROMO_*) */
  env: Record<string, string>;
  /** the folder (served under /files/) — null while the film is on its way */
  dir: string | null;
  /** its films: name and size [bytes] */
  videos: { name: string; bytes: number }[];
  /** its stills (frame-*.png and the like) */
  stills: string[];
  /** cuts.json's numbers */
  cuts: {
    fps: number;
    size: number[];
    frames: number;
    renderMs: { median: number | null; p95: number | null; max: number | null };
    render: unknown;
    dataGaveUp: number;
    blackRetries: number;
    audio: unknown;
  } | null;
}

const readJson = <T>(p: string): T | null => {
  try {
    return JSON.parse(readFileSync(p, "utf8")) as T;
  } catch {
    return null;
  }
};

function outputOf(dir: string): Pick<PromoOutput, "videos" | "stills" | "cuts"> {
  const names = existsSync(dir) ? readdirSync(dir) : [];
  const videos = names
    .filter((n) => n.endsWith(".mp4"))
    .sort((a, b) =>
      a === "film-hdr.mp4" ? -1 : b === "film-hdr.mp4" ? 1 : a === "film.mp4" ? -1 : b === "film.mp4" ? 1 : a.localeCompare(b),
    )
    .map((n) => ({ name: n, bytes: statSync(join(dir, n)).size }));
  const stills = names
    .filter((n) => (n.endsWith(".png") && !n.startsWith("slab-")) || /-still-\d+\.jpg$/.test(n))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  // (a real-time film — any e2e, lib/page-film.ts —: its film.json, the frames' rate as they came)
  const rt = readJson<{
    asked: Record<string, unknown>;
    frames: number;
    seconds: number;
    fps: number | null;
    gapMs: { median: number; p95: number; max: number } | null;
    seen: unknown[];
  }>(join(dir, "film.json"));
  if (rt)
    return {
      videos,
      stills,
      cuts: {
        fps: rt.fps ?? 0,
        size: [],
        frames: rt.frames,
        renderMs: { median: rt.gapMs?.median ?? null, p95: rt.gapMs?.p95 ?? null, max: rt.gapMs?.max ?? null },
        render: { realtime: true, asked: rt.asked, seen: rt.seen },
        dataGaveUp: 0,
        blackRetries: 0,
        audio: null,
      },
    };
  const c = readJson<{
    fps: number;
    size: number[];
    frames: number;
    renderMs: { median: number | null; p95: number | null; max: number | null };
    render?: unknown;
    dataWaits?: { gaveUp: boolean }[];
    blackRetries?: number[];
    audio?: unknown;
  }>(join(dir, "cuts.json"));
  return {
    videos,
    stills,
    cuts: c
      ? {
          fps: c.fps,
          size: c.size,
          frames: c.frames,
          renderMs: c.renderMs,
          render: c.render ?? null,
          dataGaveUp: (c.dataWaits ?? []).filter((w) => w.gaveUp).length,
          blackRetries: (c.blackRetries ?? []).length,
          audio: c.audio ?? null,
        }
      : null,
  };
}

/** a folder, not a file of the same name (a job's `promo-….png` — 3 Dec 2026: one such file made the whole list fail, the page spinning) */
const isDir = (p: string) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/** a remote job's film folders (its artifacts): the promo films', any e2e's real-time ones (recordings/<file>) */
function jobDirs(job: string): string[] {
  const base = join(RESULTS, job, "artifacts", RESULTS);
  if (!isDir(base)) return [];
  const promo = readdirSync(base)
    .filter((n) => n.startsWith("promo-"))
    .map((n) => join(base, n));
  const films = join(base, "recordings");
  const rt = isDir(films) ? readdirSync(films).map((n) => join(films, n)) : [];
  return [...promo, ...rt].filter(isDir);
}

/** Every promo film made, the newest first (`runs`: the dashboard's runs, live ones included). */
export function promoOutputs(runs: Run[]): PromoOutput[] {
  const out: PromoOutput[] = [];
  const seen = new Set<string>();
  // (the dashboard's own runs: their settings as asked, their folder once there)
  for (const r of runs) {
    if (r.source !== "dash" || !r.request) continue;
    const f = r.request.files[0]?.replace(/\.e2e\.test\.ts$/, "") ?? "";
    const realtime = r.request.env?.E2E_RECORD === "1";
    if (r.request.files.length !== 1 || !(f.startsWith("promo-") || realtime)) continue;
    const env = Object.fromEntries(
      Object.entries(r.request.env ?? {}).filter(([k]) => (PROMO_ENV as readonly string[]).includes(k) || k === "E2E_RECORD"),
    );
    let dir: string | null = null;
    if (r.where === "here") dir = join(DASH, r.id, realtime ? "film" : "promo");
    else if (r.remoteJob) {
      dir = jobDirs(r.remoteJob).find((d) => d.endsWith(`/${f}`)) ?? null;
      seen.add(r.remoteJob);
    }
    if (dir && !existsSync(dir)) dir = null;
    out.push({
      key: dir ?? `run:${r.id}`,
      film: f,
      where: r.where,
      at: r.started,
      state: r.state,
      exit: r.exit ?? null,
      run: r.id,
      job: r.remoteJob,
      env,
      dir,
      ...(dir ? outputOf(dir) : { videos: [], stills: [], cuts: null }),
    });
  }
  // (the mini's jobs run by hand — remote.ts —: their artifacts)
  if (existsSync(RESULTS))
    for (const job of readdirSync(RESULTS)) {
      if (seen.has(job) || job === "dash") continue;
      const dirs = jobDirs(job);
      if (!dirs.length) continue;
      const meta = readJson<{ cmd: string; created: number; started?: number; state: string; exit?: number | null; host?: string }>(
        join(RESULTS, job, "meta.json"),
      );
      if (!meta) continue;
      const env = Object.fromEntries(
        [...meta.cmd.matchAll(/\b(PROMO_[A-Z_]+|E2E_RECORD)=(\S+)/g)].map((m) => [m[1]!, m[2]!.replace(/^'|'$/g, "")] as [string, string]),
      );
      for (const dir of dirs)
        out.push({
          key: dir,
          film: dir.slice(dir.lastIndexOf("/") + 1),
          where: meta.host ?? "kerr-mini",
          at: meta.started ?? meta.created,
          state: meta.state === "done" ? "done" : meta.state === "queued" ? "queued" : "running",
          exit: meta.exit ?? null,
          job,
          env,
          dir,
          ...outputOf(dir),
        });
    }
  return out.sort((a, b) => b.at - a.at);
}

/** What the « Films promo » page offers: the films, the choices. */
export function promoOffer() {
  return { films: promoFilms(), choices: PROMO_CHOICES };
}
