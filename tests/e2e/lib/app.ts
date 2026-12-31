// The app under test, driven as a player would: a production server of its own (no hot reload), real
// key and mouse events by the DevTools protocol — and every click proven to land on its element
// (an invisible overlay once swallowed the pointer while scripted .click() calls kept passing).
import { type Cdp, launch } from "./cdp";
import { earthCache, wantsNetwork } from "./earth-cache";
import { HITCH_PROBE } from "./hitch-probe";
import { PageFilm } from "./page-film";
import { recorder } from "./telemetry";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { hostname } from "node:os";
import { dirname } from "node:path";

const KEYCODES: Record<string, number> = {
  Escape: 27,
  F3: 114,
  F4: 115,
  Space: 32,
  Tab: 9,
  Enter: 13,
  ArrowDown: 40,
  ArrowUp: 38,
  F2: 113,
  F5: 116,
  F6: 117,
  F7: 118,
  F9: 120,
  F13: 124,
  Backspace: 8,
  Backquote: 192,
  Slash: 191,
  Comma: 188,
  Period: 190,
};
const vk = (code: string) =>
  code.startsWith("Key") ? code.charCodeAt(3) : code.startsWith("Digit") ? 48 + Number(code[5]) : (KEYCODES[code] ?? 0);

let server: { url: string; stop(): void; alive(): boolean } | null = null;

/**
 * A production server on a free port (E2E_URL: one already running). Proven up before a page is sent to it,
 * and started again if it died since the last test — a server gone left each boot waiting its full 180 s on a
 * page that could not load (Chrome's "address unreachable") instead of failing at once with the cause.
 */
/** The ports Chrome will not load a page from (net/base/port_util.cc, kRestrictedPorts): ERR_UNSAFE_PORT. */
const CHROME_UNSAFE_PORTS = new Set([
  1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102, 103, 104, 109, 110, 111, 113, 115, 117,
  119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465, 512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636,
  989, 990, 993, 995, 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080,
]);
async function serve() {
  if (process.env.E2E_URL) return { url: process.env.E2E_URL, stop() {}, alive: () => true };
  if (server?.alive()) return server;
  if (server) console.error("e2e: the app's server had died — started again");
  // (a port nothing listens on: tried before the server is started — macOS's media sharing holds 3689,
  // and a run cut short leaves its server behind)
  const free = (p: number) => {
    try {
      Bun.serve({ port: p, fetch: () => new Response("") }).stop(true);
      return true;
    } catch {
      return false;
    }
  };
  let port = 0;
  for (let k = 0; k < 100 && !port; k++) {
    const p = 3200 + Math.floor(Math.random() * 500);
    // (never one Chrome refuses to load — ERR_UNSAFE_PORT: 3659, apple-sasl, is in the range)
    if (!CHROME_UNSAFE_PORTS.has(p) && free(p)) port = p;
  }
  if (!port) throw new Error("e2e: no free port for the app's server (3200–3700 all taken?)");
  const proc = Bun.spawn(["bun", "server.ts"], {
    // (E2E_NODE_ENV=development: the bundle unminified — a CPU profile's names readable)
    env: { ...process.env, PORT: String(port), NODE_ENV: process.env.E2E_NODE_ENV ?? "production", KERR_PARENT_PID: String(process.pid) },
    stdout: "ignore",
    stderr: "inherit",
  });
  let exited: number | null = null;
  void proc.exited.then((c) => {
    exited = c;
  });
  const url = `http://localhost:${port}/`;
  let up = false;
  for (let i = 0; i < 300 && !up && exited === null; i++) {
    up = await fetch(url)
      .then((r) => r.ok)
      .catch(() => false);
    if (!up) await Bun.sleep(100);
  }
  if (!up) {
    proc.kill();
    throw new Error(
      exited !== null
        ? `e2e: the app's server (bun server.ts, port ${port}) exited with code ${exited} before answering — its error is above`
        : `e2e: the app's server (bun server.ts, port ${port}) did not answer in 30 s`,
    );
  }
  server = { url, stop: () => proc.kill(), alive: () => exited === null };
  return server;
}

/** The page's daylight (App.load): __bh.game.flyAt and walk on the Earth first set the clock to the place's late morning
 *  when it is night or the sun is low there (local solar time outside 8:30–16:00), unless the test set a date itself
 *  or the page is in a network room (the room's one clock); the station's scene at a "now" it stays sunlit (a test's
 *  own now kept). */
const DAYLIGHT = `(() => {
  const G = __bh.game;
  if (!G || G.__e2eDaylight) return 1;
  G.__e2eDaylight = true;
  let chosen = false;
  const setDate = G.setDate.bind(G);
  G.setDate = (d) => ((chosen = true), setDate(d));
  const day = (lon) => {
    // (in a network room the clock is the room's — one for every page —: left alone)
    if (chosen || window.__e2eKeepTime || !Number.isFinite(lon) || __bh.net?.net?.room) return;
    const d = new Date(G.date().replace(" ", "T") + ":00Z");
    if (!Number.isFinite(d.getTime())) return;
    const solar = (((d.getUTCHours() + d.getUTCMinutes() / 60 + lon / 15) % 24) + 24) % 24;
    if (solar >= 8.5 && solar <= 16) return;
    setDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + (11 - lon / 15) * 3600e3).toISOString());
  };
  const fly = G.flyAt.bind(G);
  G.flyAt = (lat, lon, ...a) => ((a[3] ?? "earth") === "earth" && day(lon), fly(lat, lon, ...a));
  const walk = G.walk.bind(G);
  G.walk = (body, lat = 0, lon = 0) => (body === "earth" && day(lon), walk(body, lat, lon));
  // (the station's scene — it takes the calendar's "now" — in the sun: a now when the station stays out of the Earth's
  // shadow 25 minutes at least, the first in the next two hours; a "now" or a date the test fixed, its own)
  const fixNow = __bh.setDate;
  __bh.setDate = (ms) => ((chosen = true), fixNow(ms));
  const ISS = "Earth: docking to the ISS";
  window.__e2eSunlitIss = () => {
    if (chosen || window.__e2eKeepTime || __bh.net?.net?.room) return null;
    const M = 1476.625 * __bh.settings.massSolar, Ms = 4.925490947e-6 * __bh.settings.massSolar;
    const d0 = Date.parse(G.date().replace(" ", "T") + ":00Z"), t0 = G.now();
    const tOf = (ms) => t0 + (ms - d0) / 1000 / Ms;
    const lit = (t) => {
      const o = __bh.iss.orbit(t);
      if (!o) return true;
      const S = __bh.ourState("sun", t).pos, E = __bh.ourState("earth", t).pos;
      const s = [0, 1, 2].map((k) => S[k] - E[k]), l = Math.hypot(...s), u = s.map((x) => x / l);
      const X = [0, 1, 2].map((k) => o.X[k] - E[k]);
      const a = X[0] * u[0] + X[1] * u[1] + X[2] * u[2];
      return a > 0 || Math.hypot(...X.map((x, k) => x - u[k] * a)) * M > 6378137;
    };
    const now = Date.now();
    for (let m = 0; m < 120; m += 2) {
      const ms = now + m * 60e3;
      let ok = true;
      for (let k = 0; k <= 25 && ok; k += 5) ok = lit(tOf(ms + k * 60e3));
      if (ok) return ms;
    }
    return null;
  };
  const sunlit = (name) => {
    if (name !== ISS) return;
    const ms = window.__e2eSunlitIss();
    if (ms !== null) fixNow(ms);
  };
  for (const host of [__bh, G])
    if (typeof host.preset === "function") {
      const p = host.preset.bind(host);
      host.preset = (name, ...a) => (sunlit(name), p(name, ...a));
    }
  return 1;
})()`;

/** What the page says of its readiness (`App.waitProgress`): read at once, whatever is there yet. */
export interface ReadyProbe {
  origin: number;
  bh: boolean;
  first: boolean;
  splash: string | null;
  settled: boolean;
  compiling: string[];
  cp: number;
  relief: number;
  photos: number;
  failed: number;
  scenery: string | null;
  maps: string | null;
  horizons: number;
  fps: string | null;
  err: string | null;
}
const READY_PROBE = `(() => {
  const b = typeof __bh !== "undefined" ? __bh : null, r = b?.renderer ?? null, t = r?.earthTiles ?? null, L = document.querySelector("#loading");
  let sc = null, hz = null;
  try { sc = r?.earthScenery?.stats?.() ?? null; } catch {}
  try { hz = r?.horizonMaps?.stats?.() ?? null; } catch {}
  const E = document.querySelector("#error");
  return {
    origin: performance.timeOrigin, bh: !!b, first: !!(r && r.firstFrameDoneAt > 0),
    splash: L && !L.classList.contains("done") ? (L.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 90) : null,
    settled: !!r?.tracerSettled, compiling: (r?.compilingNow ?? []).slice(0, 4).map(String), cp: r?.compilesPending ?? 0,
    relief: t?.pending ?? 0, photos: t?.orthoPending ?? 0, failed: t?.failed ?? 0,
    scenery: sc && (sc.status === "loading" || sc.status === "refreshing") ? (sc.streetsFirstWaiting && !sc.progress ? (() => { let d = ""; try { d = " — cells " + b.sys.cells.stats().done + "+" + b.sys.streets.stats().done; } catch {} return "waits " + sc.streetsFirstWaiting + " street cells" + d; })() : String(sc.progress?.step ?? "start") + (sc.progress?.of ? " " + (sc.progress.done ?? 0) + "/" + sc.progress.of : "")) : null,
    maps: r?.hdLoadingName ?? null, horizons: hz && hz.state === "baking" ? hz.left ?? 0 : 0,
    fps: document.querySelector(".fps, #fps")?.textContent?.trim()?.slice(0, 24) ?? null,
    err: E && E.hidden === false ? (E.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 200) : null,
  };
})()`;

/** What is still missing, in a line. */
export function describeReady(p: ReadyProbe | null): string {
  if (!p) return "the page not answering (loading, or busy)";
  if (!p.bh) return `the page loading${p.splash ? ` (« ${p.splash} »)` : ""}`;
  const parts: string[] = [];
  if (p.splash) parts.push(`splash « ${p.splash} »`);
  if (!p.first) parts.push("no first image yet");
  if (p.compiling.length || p.cp) parts.push(`compiling ${p.compiling.join(", ") || "…"}${p.cp ? ` (${p.cp} pending)` : ""}`);
  else if (!p.settled) parts.push("the tracer settling");
  if (p.relief) parts.push(`relief ${p.relief} tiles`);
  if (p.photos) parts.push(`photos ${p.photos} tiles`);
  if (p.scenery) parts.push(`scenery ${p.scenery}`);
  if (p.maps) parts.push(`maps ${p.maps}`);
  if (p.horizons) parts.push(`horizons ${p.horizons} left`);
  if (p.failed) parts.push(`${p.failed} tiles failed`);
  if (p.fps) parts.push(p.fps);
  return parts.join(" · ") || "ready";
}

/**
 * The long waits measured (audit 2026-11-10, QA-09: 121 waits past 120 s, their real length unknown — a cap lowered blind makes a
 * false failure): each wait of 60 s or more, its call's file and line, its cap and how long it took, appended to
 * remote-results/e2e-waits.jsonl (E2E_WAITS_LOG to choose; "0": none). `bun scripts/e2e-waits.ts` reads them: what each cap could be.
 */
function noteWait(site: string | undefined, timeout: number, took: number, met: boolean) {
  if (timeout < 60_000 || process.env.E2E_WAITS_LOG === "0") return;
  const at = (site ?? "")
    .split("\n")
    .map((l) => /tests\/e2e\/([\w.-]+\.e2e\.test\.ts):(\d+)/.exec(l))
    .find(Boolean);
  if (!at) return;
  const file = process.env.E2E_WAITS_LOG || "remote-results/e2e-waits.jsonl";
  try {
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(
      file,
      `${JSON.stringify({ file: at[1], line: Number(at[2]), cap: timeout, took, met, on: hostname(), t: new Date().toISOString() })}\n`,
    );
  } catch {}
}

const DEPART_NUDGE = `(() => { const P = GPUDevice.prototype, make = P.createShaderModule; window.__nudged = 0;
  P.createShaderModule = function (o) { let c = o.code; if (c.length > 20000 && /\\bP\\.res\\b/.test(c)) { window.__nudged++;
    c = c.replace(/@compute[^{}]*?fn\\s+\\w+\\s*\\([^{]*\\{/g, (m) => m + " if (P.res.x == " + (-1 - Math.random()).toFixed(7) + ") { return; } "); }
    return make.call(this, { ...o, code: c }); }; })()`;

export class App {
  private constructor(
    readonly cdp: Cdp,
    readonly url: string,
  ) {}

  /** A fresh page on the app (a scene by #scene=…, or a hash), loaded and settled. */
  static async boot(
    o: {
      hash?: string;
      width?: number;
      height?: number;
      lang?: "fr" | "en";
      /** the crew console's language (crew/: its own, kerr.crew.lang) — French unless asked: its e2e read its French */
      crewLang?: "fr" | "en";
      tiles?: boolean;
      sw?: boolean;
      initScript?: string;
      startupFailure?: boolean;
      /** Chrome's own flags for this run (a fake microphone: --use-file-for-fake-audio-capture…) */
      args?: string[];
      /** Chrome's profile folder, kept after the close (default: a fresh one, removed) — a second boot on it is a
       *  returning player's launch: Chrome's shader cache in it */
      profile?: string;
      /** false: this page not recorded (tests/e2e/lib/telemetry.ts — on by default under `bun run e2e`) */
      telemetry?: boolean;
      /** the intro played whole, as on a first visit (otherwise its short version: it was seen) */
      fullIntro?: boolean;
      /** full screen at the display's own size and scale (lib/cdp.ts launch `native`; kiosk only) — the Kerr Bench's */
      native?: boolean;
      /** Independent crew page; no renderer readiness or simulator telemetry. */
      entry?: "crew";
      /** the Earth's data from the disk (lib/earth-cache.ts) — this boot's mode, over E2E_EARTH_DATA and the file's header */
      earthData?: import("./earth-cache").EarthDataMode;
      /** URL parts the Earth cache answers 404 on every session (lib/earth-cache.ts `refuse`; with the disk on only) */
      earthRefuse?: string[];
      /** a zone's download with the e2e's disk serving: "lifted" (the default — the WMS-R's spacing skipped: its data are not the IGN's)
       *  or "keep" (the player's spacing — a witness, E2E_WMS_SPACING=keep) */
      wmsSpacing?: "lifted" | "keep";
    } = {},
  ) {
    // (the test file booting it, for its report's folder: E2E_FILE when one file runs, else the caller's frame)
    const file =
      process.env.E2E_FILE ??
      new Error().stack?.match(/(?:tests[\\/]e2e|probes|scripts[\\/]media)[\\/]([\w.-]+\.e2e\.test\.ts)/)?.[1] ??
      "unknown.e2e.test.ts";
    // (THROWAWAY: the departures' measure — DEPART=<name in saves.json> in place of game:artemis, COLD=1 every tracer entry nudged)
    if (process.env.DEPART && o.hash === "scene=game:artemis")
      o = { ...o, hash: JSON.parse(readFileSync(`${process.env.DEPART_DIR}/saves.json`, "utf8"))[process.env.DEPART] };
    if (process.env.COLD === "1") o = { ...o, initScript: `${DEPART_NUDGE};${o.initScript ?? ""}` };
    const s = await serve();
    const cdp = await launch(o);
    const app = new App(cdp, s.url);
    app.departT0 = Date.now();
    app.entry = o.entry;
    // (offline from the world: the station's latest elements (CelesTrak) and the relief's tiles (S3)
    // change from day to day — the app falls back on its bundled ones, the same every run)
    await cdp.send("Network.enable");
    // (the terrain tiles and their imagery (GIBS) off unless asked: a test does not wait on the network)
    await cdp.send("Network.setBlockedURLs", {
      urls: ["*celestrak.org*", ...(o.tiles ? [] : ["*s3.amazonaws.com*", "*gibs.earthdata.nasa.gov*"])],
    });
    // (the first-visit hint already seen: it would sit over what the tests look at)
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      // (the intro seen: its short version, 1.5 s — tests/e2e/intro.e2e.test.ts plays it whole)
      source: `try { localStorage.setItem("kerr.hint-seen", "1"); localStorage.setItem("kerr.lowrate-refused", "1"); localStorage.setItem("kerr.lang", "${o.lang ?? "en"}"); localStorage.setItem("kerr.crew.lang", "${o.crewLang ?? "fr"}"); if (!${!!o.fullIntro}) localStorage.setItem("kerr.intro.seen", "1"); } catch {}`,
    });
    if (o.initScript) await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: o.initScript });
    // (the Earth's data from the machine's disk — PLAN-J8 J8-T, lib/earth-cache.ts, E2E_EARTH_DATA —: not for a Service Worker's boot
    // (its fetches its own target's) nor a file that measures the network (its header's `// Earth data: network`))
    const src = (() => {
      const p = `tests/e2e/${file}`;
      try {
        return existsSync(p) ? readFileSync(p, "utf8") : "";
      } catch {
        return "";
      }
    })();
    // (E2E_EARTH_DATA_FORCE=1: the disk even for a file that keeps the network — an A/B of the cache itself, J8-T T4)
    const force = process.env.E2E_EARTH_DATA_FORCE === "1";
    // (a Service Worker's boot too since 16 Nov 2026 — PLAN-J8 J8-6 (b), Sam: its own fetches, a zone's download, served from the disk:
    // lib/earth-cache.ts attaches its target; a test that measures the downloads keeps the network by its header)
    if (o.earthRefuse?.length || (o.earthData ? o.earthData !== "off" : !o.entry && (force || !wantsNetwork(src))))
      app.earth = await earthCache(cdp, { tiles: !!o.tiles, mode: o.earthData, port: cdp.port, refuse: o.earthRefuse });
    // (PLAN-J8 J8-9 — « the WMS-R's spacing lifted: the data come from the e2e's disk » —, the render session's terms of 17 Nov 2026: a
    // Service Worker's boot with the disk serving — on, offline; never refresh, never a player's —, the page global the zones read
    // (main.ts, pwa-zones.ts wmsSpacingLifted) set before any page: the Service Worker's WMS-R spacing skipped for a zone's batches, its
    // parallel fetches and batches as they are)
    if (o.sw && (app.earth?.mode === "on" || app.earth?.mode === "offline") && (o.wmsSpacing ?? process.env.E2E_WMS_SPACING) !== "keep") {
      await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__e2eWmsSpacingLifted = true;" });
      app.wmsSpacingLifted = true;
    }
    // (E2E_HITCH=1 — PLAN-J7 J7-0 —: the hitch probe in the page from its start, each gap over 50 ms and its cause appended as it comes to
    // remote-results/hitches/<test>.jsonl, the page's frames counted every 600 — lib/hitch-probe.ts)
    if (process.env.E2E_HITCH === "1") {
      await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: HITCH_PROBE });
      const out = `${process.env.E2E_HITCH_DIR ?? "remote-results/hitches"}/${file.replace(/\.e2e\.test\.ts$/, "")}.jsonl`;
      mkdirSync(dirname(out), { recursive: true });
      cdp.on("Runtime.consoleAPICalled", (p) => {
        const v = (p.args as { value?: unknown }[] | undefined)?.[0]?.value;
        if (p.type !== "debug" || typeof v !== "string" || !v.startsWith("[hitch")) return;
        const sum = v.startsWith("[hitch-sum]");
        try {
          const row = JSON.parse(v.slice(sum ? 11 : 7));
          appendFileSync(out, `${JSON.stringify({ kind: sum ? "sum" : "gap", ...row, at: new Date().toISOString() })}\n`);
        } catch {}
      });
    }
    app.sw = !!o.sw;
    app.file = file;
    // (E2E_RECORD=1 — PV6, any e2e made a film —: the page filmed in real time from its first load, lib/page-film.ts)
    if (!o.entry) app.pageFilm = await PageFilm.start(cdp, file, (e) => app.js(e));
    app.recorded = !o.entry && o.telemetry !== false;
    // (a boot that fails — no first image in time — closes its Chrome: the test never had it to close)
    try {
      await app.load(o.hash ?? "", !!o.startupFailure);
    } catch (e) {
      cdp.close();
      throw e;
    }
    if (process.env.DEPART_DIR) {
      const bootS = (Date.now() - app.departT0) / 1000;
      const read = async () => {
        const r = await app
          .js<object>(
            `(() => { const r = __bh.renderer, c = r.compileReport().compiles; return { lastS: (performance.timeOrigin + Math.max(0, ...c.map((x) => x.startedAt + x.seconds * 1000)) - ${app.departT0}) / 1000,
              pending: r.compilesPending, sumS: c.reduce((a, x) => a + x.seconds, 0), nudged: window.__nudged ?? null, vessel: __bh.settings.vessel, piloting: __bh.camera.piloting,
              list: c.map((x) => x.pipeline + ":" + x.key + ":" + x.seconds.toFixed(1)) }; })()`,
          )
          .catch(() => null);
        if (r) app.departLast = { ...r, at: (Date.now() - app.departT0) / 1000 };
      };
      await read();
      const first = app.departLast;
      const timer = setInterval(() => void read(), 1000);
      app.departEnd = () => {
        clearInterval(timer);
        appendFileSync(
          `${process.env.DEPART_DIR}/runs.jsonl`,
          `${JSON.stringify({ t: new Date().toISOString(), file, start: process.env.DEPART || "artemis", cold: process.env.COLD === "1", tag: process.env.DEPART_TAG ?? "", bootS, loadS: app.lastLoadMs / 1000, totalS: (Date.now() - app.departT0) / 1000, first, last: app.departLast })}\n`,
        );
      };
    }
    return app;
  }
  departT0 = 0;
  departLast: object | null = null;
  departEnd: (() => void) | null = null;

  /** the Service Worker wanted (`sw=1`: the page registers it despite the e2e flag) */
  sw = false;
  /** the zones' WMS-R spacing lifted for this boot (the e2e's disk serving a Service Worker's boot) */
  wmsSpacingLifted = false;
  /** the Earth's data served from the disk (lib/earth-cache.ts), null: the network (off, a Service Worker, `// Earth data: network`) */
  earth: Awaited<ReturnType<typeof earthCache>> | null = null;

  /** this page's real-time film (E2E_RECORD=1; null: none) */
  pageFilm: PageFilm | null = null;
  /** the test file that booted it, and whether its telemetry is recorded */
  file = "";
  recorded = true;
  entry: "crew" | undefined;

  /** the last load's navigation → splash-lifted wall time [ms] */
  lastLoadMs = 0;

  async load(hash: string, startupFailure = false) {
    if (server && !server.alive()) throw new Error("e2e: the app's server has died (its error is in the log above) — the page cannot load");
    const t0 = performance.now();
    const previousOrigin = await this.js<number>("performance.timeOrigin");
    // (a film's render settings in the link: read by the page's first line — urlstate's loadFromUrl —, its loading screen filmed with them)
    if (this.pageFilm) hash = this.pageFilm.hash(hash);
    await this.cdp.send("Page.navigate", {
      url: `${this.url}${this.entry ? "crew/" : ""}?e2e=${Math.random()}${this.sw ? "&sw=1" : ""}${hash ? `#${hash}` : ""}`,
    });
    if (this.entry) {
      await this.waitFor(
        `performance.timeOrigin !== ${previousOrigin} && !!window.__crew && document.querySelector("#lobby")?.open`,
        30_000,
      );
      this.lastLoadMs = performance.now() - t0;
      return;
    }
    if (startupFailure)
      await this.waitFor(`performance.timeOrigin !== ${previousOrigin} && document.querySelector("#error")?.hidden === false`, 180_000);
    // (on its progress: a shared GPU's slow start goes on as long as it moves — the flight lab's boots, 5 Nov 2026)
    else
      await this.waitProgress(
        `performance.timeOrigin !== ${previousOrigin} && typeof __bh !== "undefined" && __bh.renderer.firstFrameDoneAt > 0 && !document.querySelector("#loading:not(.done)")`,
        "the page's start",
      );
    this.lastLoadMs = performance.now() - t0;
    // (a film starts here, at the game's first image — its boot, the title over the tracer's compile, cut off: E2E_RECORD_BOOT=1 keeps it)
    if (!startupFailure) this.pageFilm?.ready();
    // (the frame rate shown in its corner, the game's own meter — on every run, the screenshots too: who watches
    // sees how the test runs; a player's preference, kept across scenes. Not when the page failed to start)
    if (!startupFailure) await this.js("(__bh.settings.showFps = true, true)").catch(() => {});
    // (a film's render settings — E2E_RECORD with PROMO_* —, before the scene's tracer compiles below)
    if (!startupFailure) await this.pageFilm?.apply((e) => this.js(e));
    // (in the sun: a craft put over the Earth or someone set on foot there by a test that chose no date — at night or
    // with the sun low there — is put there at 11:00 local solar time of the same day; a date the test sets is its own
    // from then on. E2E_DAYLIGHT=0: the scene's clock as it is)
    if (!startupFailure && process.env.E2E_DAYLIGHT !== "0") {
      await this.js(DAYLIGHT).catch(() => {});
      // (a page booted on the station's scene: set again at a sunlit now — its first image in the Earth's shadow else
      // one time in three)
      if (/scene=Earth: docking to the ISS/.test(decodeURIComponent(hash)))
        await this.js(`(() => { const ms = window.__e2eSunlitIss?.(); if (ms === null || ms === undefined || ms - Date.now() < 60e3) return 0;
          __bh.preset("Earth: docking to the ISS"); return 1; })()`).catch(() => {});
    }
    if (this.recorded && !startupFailure) await recorder.attach(this, this.file).catch((e) => console.error(`e2e telemetry: ${e}`));
    // (the scene's own ray tracer compiled before the test begins — not its stale first image)
    if (!startupFailure) await this.settled(120_000);
    await Bun.sleep(1500);
  }

  /** The network cut (or given back) for the page and its Service Worker — lib/cdp.ts offline; again after a `load` offline. */
  async offline(on = true) {
    // (the disk let go while the network is cut — the test measures the game offline, not the cache)
    await this.earth?.suspend(on);
    return this.cdp.offline(on);
  }

  /** a slower link (lib/cdp.ts throttle), the disk let go meanwhile (null: back to both) */
  async throttle(mbps: number | null, latencyMs?: number) {
    await this.earth?.suspend(mbps !== null);
    return this.cdp.throttle(mbps, latencyMs);
  }

  /** the Earth data's counts said (and in `offline` mode, a tile missing from the disk fails the run, its URL given) */
  private earthReport() {
    const c = this.earth?.counts;
    if (!c || !this.earth || this.earth.mode === "off") return;
    if (c.hits + c.misses + c.failed)
      console.log(
        `  e2e Earth data (${this.earth.mode}, ${this.earth.dir}): ${c.hits} from the disk (${(c.hitBytes / 2 ** 20).toFixed(1)} MiB), ${c.misses} fetched and kept (${(c.missBytes / 2 ** 20).toFixed(1)} MiB), ${c.failed} failed`,
      );
    if (this.earth.mode === "offline" && c.missing.length)
      throw new Error(`E2E_EARTH_DATA=offline: ${c.missing.length} tiles not on the disk — first ${c.missing.slice(0, 3).join(" · ")}`);
  }

  close() {
    this.departEnd?.();
    recorder.detach(this);
    // (a film: its capture ended, Chrome closed, then encoded — before 3 Dec 2026 the page stayed open on its last screen through the
    // encoding, 3 min for Jupiter's 8 940 frames in 1080p: « il ne s'arrête pas », Sam)
    const film = this.pageFilm;
    this.pageFilm = null;
    film?.end();
    this.cdp.close();
    film?.encode();
    this.earthReport();
  }

  /** closed letting Chrome quit by itself first — its caches written to a kept profile (`boot({ profile })`) */
  async quit() {
    recorder.detach(this);
    const film = this.pageFilm;
    this.pageFilm = null;
    film?.end();
    await this.cdp.quit();
    film?.encode();
    this.earthReport();
  }

  // biome-ignore lint/suspicious/noExplicitAny: what the page's code returns, typed at the call when it matters
  async js<T = any>(expr: string): Promise<T> {
    const r = await this.cdp.send<{ result?: { value?: T }; exceptionDetails?: { exception?: { description?: string }; text?: string } }>(
      "Runtime.evaluate",
      { expression: `(async () => (${expr}))()`, awaitPromise: true, returnByValue: true, userGesture: true },
    );
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result?.value as T;
  }

  /**
   * A wait on the page's progress rather than on a fixed time (Sam, 5 Nov 2026: the flight lab failed its boots on a
   * shared GPU — the page at 3 images a second, its start past the 60 and 180 s allowed): `cond` true, or a failure
   * once nothing moved for a while — the start (its splash), the first image, the shaders compiling (`compilingNow`,
   * `compilesPending`, the tracer settling), the data (the relief's and the photographs' tiles, the scenery's step, a
   * world's maps). What is still missing is said every 10 s, and in the error. `stallMs` the data's stall allowed (90 s),
   * `compileStallMs` a compile's (300 s: the Earth's image took 134 s cold on kerr-mini, more on a shared GPU), `maxMs`
   * the whole (15 min).
   */
  async waitProgress(
    cond: string,
    label: string,
    o: { stallMs?: number; compileStallMs?: number; maxMs?: number; quiet?: boolean } = {},
  ): Promise<ReadyProbe | null> {
    const t0 = Date.now();
    let lastKey = "",
      lastChange = t0,
      lastLog = t0,
      waited = false,
      p: ReadyProbe | null = null;
    try {
      for (;;) {
        let ok = false;
        try {
          const r = await this.js<{ ok: boolean; p: ReadyProbe }>(
            `(() => { let ok = false; try { ok = !!(${cond}); } catch {} return { ok, p: ${READY_PROBE} }; })()`,
          );
          ok = r.ok;
          p = r.p;
        } catch {
          p = null;
        }
        if (ok) return p;
        if (p?.err) throw new Error(`${label}: the page failed — ${p.err}`);
        const now = Date.now();
        const key = JSON.stringify(
          p && [p.origin, p.bh, p.first, p.splash, p.settled, p.compiling, p.cp, p.relief, p.photos, p.scenery, p.maps, p.horizons],
        );
        if (key !== lastKey) {
          lastKey = key;
          lastChange = now;
        }
        const compiling = !p || !p.first || !p.settled || p.compiling.length > 0 || p.cp > 0;
        const stall = compiling ? (o.compileStallMs ?? 300_000) : (o.stallMs ?? 90_000);
        if (!o.quiet && now - lastLog >= 10_000) {
          lastLog = now;
          console.log(`  … ${label}: ${Math.round((now - t0) / 1000)} s — ${describeReady(p)}`);
        }
        // (the harness's own count after 10 s of the test's silence — recorder.waiting; taken off when the wait ends)
        if (now - t0 >= 10_000) {
          waited = true;
          await recorder.waiting(`${label} · ${Math.round((now - t0) / 1000)} s · ${describeReady(p).slice(0, 110)}`);
        }
        if (now - lastChange > stall)
          throw new Error(`${label}: nothing moved for ${Math.round((now - lastChange) / 1000)} s — ${describeReady(p)}`);
        if (now - t0 > (o.maxMs ?? 15 * 60_000)) throw new Error(`${label}: ${Math.round((now - t0) / 1000)} s, still ${describeReady(p)}`);
        await Bun.sleep(500);
      }
    } finally {
      if (waited) await recorder.waiting(null);
    }
  }

  /** The place's data in — the relief's and the photographs' tiles, the scenery, a world's maps, the horizons' bake — and
   *  the shaders compiled, waited on their progress (`waitProgress`); what never came is said. */
  async dataSettled(label = "the place's data", o: { stallMs?: number; compileStallMs?: number; maxMs?: number } = {}) {
    return this.waitProgress(
      `(() => { const r = __bh.renderer, t = r.earthTiles, sc = r.earthScenery?.stats?.(); return r.tracerSettled && !r.compilesPending && !(r.compilingNow ?? []).length && !t.pending && !t.orthoPending && !(sc && (sc.status === "loading" || sc.status === "refreshing")) && !r.hdLoadingName; })()`,
      label,
      o,
    );
  }

  async waitFor(expr: string, timeout = 10_000) {
    // (the caller's line read now: after the first await, the stack no longer has it)
    const site = timeout >= 60_000 ? new Error().stack : undefined;
    const t0 = Date.now();
    let last: unknown,
      shown = 0;
    // (the harness's own count when the test has said nothing for 10 s — recorder.waiting; taken off at the end)
    const what = expr.replace(/\s+/g, " ").slice(0, 90);
    try {
      while (Date.now() - t0 < timeout) {
        try {
          if ((last = await this.js(expr))) {
            noteWait(site, timeout, Date.now() - t0, true);
            return last;
          }
        } catch (e) {
          last = e;
          // (the page's GPU gone for good — the iPad's GPU process killed —: no retry, the cause at once)
          const fatal = this.cdp.fatal?.();
          if (fatal) throw new Error(fatal);
        }
        if (Date.now() - t0 >= 10_000 && Date.now() - shown >= 2_000) {
          shown = Date.now();
          await recorder.waiting(`${what} · ${Math.round((Date.now() - t0) / 1000)} / ${Math.round(timeout / 1000)} s`);
        }
        await Bun.sleep(100);
      }
    } finally {
      if (shown) await recorder.waiting(null);
    }
    noteWait(site, timeout, Date.now() - t0, false);
    throw new Error(`waitFor(${expr}): ${timeout} ms, last ${String(last)}`);
  }

  /**
   * A wait that may not be met — a picture taken all the same, data that may not come —: the same polling as waitFor, but
   * at its end it says what was not met and what was last read, and returns null instead of throwing. Before 13 Nov 2026
   * (audit QA-08) such waits were `waitFor(…).catch(() => {})`: a missing condition went by unseen.
   */
  async waitOptional(expr: string, timeout = 10_000): Promise<unknown | null> {
    try {
      return await this.waitFor(expr, timeout);
    } catch (e) {
      const short = expr.replace(/\s+/g, " ").slice(0, 120);
      console.log(
        `  (optional wait not met in ${(timeout / 1000).toFixed(0)} s: ${short} — ${String((e as Error).message ?? e)
          .replace(/^waitFor\([\s\S]*?\): /, "")
          .slice(0, 160)})`,
      );
      return null;
    }
  }

  /** A key by its physical code (QWERTY's key text unless given). */
  async press(code: string, key?: string, o: { shift?: boolean; alt?: boolean } = {}) {
    const k =
      key ?? (code.startsWith("Key") ? code[3]!.toLowerCase() : code.startsWith("Digit") ? code[5]! : code === "Backquote" ? "`" : code);
    // (Enter types a carriage return, as a keyboard does: what activates a focused button)
    const text = k.length === 1 ? k : code === "Enter" ? "\r" : undefined;
    // (no nativeVirtualKeyCode: on macOS CDP reads it as a Mac key code — the Windows codes passed there were other
    // keys to Chrome, which acted on them when the page let a key through: an Escape in TARS's field opened
    // chrome://settings/help, the game's tab hidden behind it, its frames stopped)
    const ev = { code, key: k, windowsVirtualKeyCode: vk(code), modifiers: (o.shift ? 8 : 0) | (o.alt ? 1 : 0) };
    await this.cdp.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...ev, text });
    await this.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...ev });
    await Bun.sleep(60);
  }

  /** A key held down for a while (`during` runs while it is down: a push-to-talk's words), then released — with Shift held if asked
   *  (⇧@, the scanner's wheel). */
  async hold(code: string, ms: number, during?: () => Promise<void>, o: { shift?: boolean } = {}) {
    const ev = { code, key: code, windowsVirtualKeyCode: vk(code), modifiers: o.shift ? 8 : 0 };
    await this.cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...ev });
    await Bun.sleep(ms);
    await during?.();
    await this.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...ev });
    await Bun.sleep(60);
  }

  /** Text typed into the focused field (as an input method gives it: no key events for the flight). */
  async type(text: string) {
    await this.cdp.send("Input.insertText", { text });
    await Bun.sleep(60);
  }

  /** The element's centre, proven to receive the pointer there (else: the elements in the way) — tried again for up to
   *  3 s: a page still sliding in (a menu's transition, 9 frames a second on the mini) is not yet under the pointer; an
   *  overlay that swallows it for good still fails. */
  async hit(selector: string): Promise<{ x: number; y: number }> {
    const until = performance.now() + 3000;
    for (;;) {
      try {
        return await this.hitOnce(selector);
      } catch (e) {
        if (performance.now() > until) throw e;
        await Bun.sleep(150);
      }
    }
  }

  private async hitOnce(selector: string): Promise<{ x: number; y: number }> {
    const r = await this.js<{ ok: boolean; x: number; y: number; stack: string[] }>(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { ok: false, x: 0, y: 0, stack: ["(absent)"] };
      // (out of its scrolled box's view — a long panel's card —: scrolled to, as a player would)
      const b0 = el.getBoundingClientRect();
      // (… or in view but under its panel's own bar — a long list's row beneath the controls screen's buttons —: scrolled
      // to the middle too)
      const top0 = document.elementFromPoint(b0.left + b0.width / 2, b0.top + b0.height / 2);
      const covered = !!top0 && top0 !== el && !el.contains(top0);
      if (b0.bottom > innerHeight || b0.top < 0 || covered) el.scrollIntoView({ block: "center", behavior: "instant" });
      const b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
      const top = document.elementFromPoint(x, y);
      const d = (e) => e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + (typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\\s+/).join(".") : "");
      return { ok: b.width > 0 && !!top && (top === el || el.contains(top)), x, y, stack: document.elementsFromPoint(x, y).slice(0, 5).map(d) };
    })()`);
    if (!r.ok) throw new Error(`${selector} is not clickable: ${r.stack.join(" > ")}`);
    return r;
  }

  /**
   * A real mouse click at the element's centre. A bar action that does not fit the window's width is in the top
   * bar's ⋯ menu (ui/topbar.ts): the menu opens by a click on ⋯, and the action is clicked there.
   */
  async click(selector: string, tries = 3): Promise<void> {
    const found = await this.js<{ action: string; menu: string } | null>(`(() => {
      // (the element, or the piece around it that went into ⋯ — the craft's chooser, a box around its button: MH5)
      const el = document.querySelector(${JSON.stringify(selector)})?.closest("#topbar .tb-over");
      return el ? { action: el.id, menu: el.dataset.inMenu || "topbar-more" } : null;
    })()`);
    // (PLAN-MENU-HAUT MH3: an entry in a named menu — Monde ▾, Image ▾ — is clicked there, its menu opened first)
    const action = found?.action;
    const menuBtn = found?.menu ?? "topbar-more";
    if (action) {
      const forNow = await this.js<string | null>(
        `(() => { const m = document.querySelector(".tb-menu"); return m.hidden ? null : (m.dataset.for || "more"); })()`,
      );
      const want = menuBtn === "topbar-more" ? "more" : menuBtn.replace("topbar-menu-", "");
      if (forNow !== want) await this.click(`[data-testid=${menuBtn}]`);
      // (the bar laid out again meanwhile — a mode's buttons shown, a chip's text —: the button back in it, not in
      // the menu any more; the menu closed and the button looked for again)
      const inMenu = await this.js<boolean>(`!!document.querySelector('.tb-menu [data-action="${action}"]')`);
      if (!inMenu && tries > 0) {
        await this.js(
          `(() => { const m = document.querySelector(".tb-menu"); if (m && !m.hidden) document.querySelector("[data-testid=${menuBtn}]")?.click(); return 1; })()`,
        );
        await Bun.sleep(150);
        return this.click(selector, tries - 1);
      }
      await this.click(`.tb-menu [data-action="${action}"]`);
      return;
    }
    // (aimed at a still target: the top bar is centred, its buttons slide when its content's width changes — a
    // chip's text, a clock —; aimed once, the press could land on the neighbour (the mini: Place pressed, the
    // sky chart opened))
    let { x, y } = await this.hit(selector);
    for (let k = 0; k < 10; k++) {
      await Bun.sleep(40);
      const again = await this.hit(selector);
      if (Math.abs(again.x - x) < 1 && Math.abs(again.y - y) < 1) break;
      ({ x, y } = again);
    }
    await this.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await this.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
    await this.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    await Bun.sleep(100);
  }

  /** A raw mouse event at (x, y) [CSS px] — moved, pressed, released (left or right), the wheel. */
  async mouse(
    type: "move" | "down" | "up" | "wheel",
    x: number,
    y: number,
    o: { button?: "left" | "right"; deltaY?: number; shift?: boolean } = {},
  ) {
    const button = o.button ?? "left";
    const buttons = button === "left" ? 1 : 2;
    const modifiers = o.shift ? 8 : 0;
    if (type === "move")
      await this.cdp.send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x,
        y,
        modifiers,
        ...(this.mouseDown ? { button: this.mouseDown, buttons: this.mouseDown === "left" ? 1 : 2 } : {}),
      });
    else if (type === "down") {
      this.mouseDown = button;
      await this.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button, buttons, clickCount: 1, modifiers });
    } else if (type === "up") {
      this.mouseDown = null;
      await this.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button, clickCount: 1, modifiers });
    } else {
      // (a visible window on a Retina screen: Chrome scales CDP's wheel deltas by the screen's factor, not the page's
      // emulated one — 50 sent, 100 read, each notch acting twice (a320-deck, 14 Nov 2026). Learnt once, by a step the
      // page's first listener swallows: the game never sees it)
      if (this.wheelScale === undefined) {
        await this.js(`(() => { window.__wheelCal = 0; const f = (e) => { window.__wheelCal = e.deltaY; e.stopImmediatePropagation(); e.preventDefault(); removeEventListener("wheel", f, true); };
          addEventListener("wheel", f, { capture: true, passive: false }); return 1; })()`);
        await this.cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: 100, modifiers: 0 });
        await Bun.sleep(50);
        const read = Number(await this.js(`window.__wheelCal`));
        this.wheelScale = read > 0 ? read / 100 : 1;
      }
      await this.cdp.send("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        x,
        y,
        deltaX: 0,
        deltaY: (o.deltaY ?? 100) / this.wheelScale,
        modifiers,
      });
    }
    await Bun.sleep(30);
  }
  private mouseDown: "left" | "right" | null = null;
  /** the wheel's delta as the page reads it for one sent (1 headless, the screen's factor in a visible window) */
  private wheelScale: number | undefined;

  /**
   * Fingers on the screen (CSS px): each step, every finger's point; the first step puts them down, the
   * last lifts them (Chrome turns the touches into pointer events of type "touch").
   */
  async touch(steps: { x: number; y: number }[][], stepMs = 16) {
    await this.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    const pts = (s: { x: number; y: number }[]) => s.map((p, id) => ({ x: p.x, y: p.y, id, radiusX: 4, radiusY: 4, force: 1 }));
    await this.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(steps[0]!) });
    for (const s of steps.slice(1)) {
      await Bun.sleep(stepMs);
      await this.cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(s) });
    }
    await Bun.sleep(stepMs);
    await this.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await Bun.sleep(100);
  }

  /** Waits for the scene's own ray tracer — renderer.tracerSettled: compiled, none compiling ahead, the
   *  "Compiling the ray tracer" pill down —, then three frames drawn with it, so its image is the one on screen. */
  async settled(timeoutMs = 180_000) {
    // (on its progress: the compiles going on as long as they move; `timeoutMs` the stall allowed — 60 s at least)
    const ok = await this.waitProgress("__bh.renderer.tracerSettled", "the scene's shaders", {
      compileStallMs: Math.max(timeoutMs, 60_000),
    }).then(
      () => true,
      (e) => (console.error(`e2e: ${e instanceof Error ? e.message : e} — looked at anyway`), false),
    );
    // (and the kernels compiling beside it — renderer.compilingNow, the pill "Compiling the shaders · …": the ground's rays with
    // the scenery, the clouds… — tracerSettled is the scene's kernel alone: a shot then had the pill and a part of the image
    // missing (the observatory's wormhole black, 2 Nov 2026); on their progress, what still compiles said)
    if (ok) {
      // (held 300 ms clear — between two compiles in a row the queue reads empty for an instant: a shot of 13 Nov 2026 took the sky's
      // discs compiling, the trees missing, right after settled() — up to five rounds)
      const idle = "(() => { const r = __bh.renderer; return !r.compilesPending && !(r.compilingNow ?? []).length; })()";
      for (let round = 0; round < 5; round++) {
        await this.waitProgress(idle, "the kernels beside it", { compileStallMs: Math.max(timeoutMs, 60_000) }).catch((e) =>
          console.error(`e2e: ${e instanceof Error ? e.message : e} — looked at anyway`),
        );
        const still = await this.js<boolean>(`new Promise((r) => setTimeout(() => r(${idle}), 300))`).catch(() => true);
        if (still) break;
      }
    }
    await this.js(
      "new Promise((r) => { let n = 0; const f = () => (++n >= 3 ? r(1) : requestAnimationFrame(f)); requestAnimationFrame(f); })",
    );
  }

  /**
   * The auto exposure at the meter's reading (renderer.settleExposure): a frozen view holds its exposure within a stop of it —
   * a scene that finished loading still frozen kept its first frames' (T8e: one side of an A/B 6 % darker for it). Brought
   * there, the frames drawn and read again until it holds within a fiftieth of a stop — `timeoutMs` at most; the gap left.
   */
  async exposureSettled(timeoutMs = 5000): Promise<number> {
    const t0 = Date.now();
    let gap = Number.NaN;
    for (;;) {
      gap = await this.js<number>(`(async () => { const r = __bh.renderer; r.settleExposure?.(); __bh.touch();
        for (let k = 0; k < 8; k++) await new Promise((q) => requestAnimationFrame(q));
        return r.exposureGap ?? 0; })()`);
      if (Math.abs(gap) < 0.02 || Date.now() - t0 > timeoutMs) return gap;
    }
  }

  /**
   * The case under way inside the test (docs/E2E.md, the banner — Sam, 16 Nov 2026: « que je puisse dire exactement quel
   * e2e/scénario avait le défaut »): said on the banner (its first line « <file> #<k>/<n> · <label> · <machine> », a template title
   * shown as the label), in the live record, the console and the report. Each airfield, end, craft, weather or phase a test runs
   * through, as it starts. Returns the reference (the same words), for a capture's name or caption.
   */
  async scenario(label: string): Promise<string> {
    return recorder.scenario(label);
  }

  /** The test's steps in order (docs/E2E.md, the banner, point 6 — Sam, 17 Nov 2026): declared once, the whole list known, so the
   *  banner's « Étape k/n » is right from the first. */
  steps(list: string[]) {
    recorder.steps(list);
  }

  /** A declared step begins: « Étape k/n · name » on the banner, in the live record and its events, the console, the report. */
  async step(name: string): Promise<string> {
    return recorder.step(name);
  }

  /** A step ended, with its result (« zone 15,1 min », « cellules 869 en 303 s »; `ok` false: shown as failed). */
  async stepDone(text: string, ok = true): Promise<void> {
    await recorder.stepDone(text, ok);
  }

  /** A step's progress whenever it waits or loops, at least every 10 s — a count against its total (« zone 49 920 / 60 738 · 1 811
   *  Mo », « repos 420 / 600 s ») — and the live values the test judges (GPU p50 so far, quick images): the banner, the live record. */
  async progress(text: string, values?: string): Promise<void> {
    await recorder.progress(text, values);
  }

  /** The file's whole time as the test reckons it [s] (its tracks, its rests): the banner's and the monitor's estimate, for a file
   *  whose time hangs on its settings (the header's « Duration: » and the measured median otherwise). */
  estimate(seconds: number) {
    recorder.estimate(seconds);
  }

  /** A screenshot — once the scene's ray tracer is compiled (settled): never the stale image the pill covers. The run's reference
   *  (the file, the test, the scenario) said beside its path — the words of the banner, which the capture leaves out
   *  (E2E_BANNER_SHOTS=1 keeps it in). */
  async shot(file: string) {
    if (!this.entry) await this.settled();
    const r = await this.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "png" });
    await Bun.write(file, Buffer.from(r.data, "base64"));
    const ref = recorder.ref();
    if (ref) console.log(`  [shot] ${ref} → ${file}`);
    recorder.shot(file);
  }

  /**
   * The page as it is now, no wait: shot() waits for the scene's shaders and every kernel beside them — right for a picture of the
   * image; for a test about something else (a toast, a panel, a mode) a kernel pending minutes stalled it past its own timeout
   * (13 Nov 2026: the light probe's, on this Mac). 20 s at most.
   */
  async snap(file: string) {
    const r = await this.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "png" }, 20);
    await Bun.write(file, Buffer.from(r.data, "base64"));
  }
}

/** Stops the server the tests started. */
export function stopServer() {
  server?.stop();
  server = null;
}

export const E2E = process.env.E2E === "1";
