// The e2e dashboard's page (scripts/dashboard/server.ts serves it): one socket for everything live (the lab,
// runs' lines and results, the live page's frames), the rest asked of /api. Views by the URL's hash.
import { renderMarkdown, slug } from "../markdown";
import type { Chart, Pt } from "../../../tests/flight/lib/charts";
import type { FileResult, LogEvent, LogSummary, TestResult } from "../parse-log";
import type { E2eLive } from "../../../tests/e2e/lib/live";
import type { ThermalBrief, ThermalSeries } from "../../lib/thermal";
import type { ProfilesSnapshot } from "../profiles";
import type { Choice, VotesSnapshot } from "../votes";
import { chartEl, clearZooms, fmt, setZoomListener, type Timeline, timelineEl } from "./charts";
import { gauge, levelBands, lineChart, PRESSURE_COLOR, PRESSURE_NAMES, pill, wireSparks } from "./spark";
import { liveReplayHolder, mountReplays, replayHolder } from "./replay";
import { createProofsPage } from "./proofs-page";

// ------------------------------------------------------------------------------------------- types

interface Run {
  id: string;
  source: "dash" | "remote" | "summary" | "flightlab";
  title: string;
  where: string;
  cmd: string;
  state: "running" | "done" | "cancelled" | "queued";
  started: number;
  ended?: number;
  exit?: number | null;
  remoteJob?: string;
  counts: { pass: number; fail: number; skip: number; files: number };
  hasLog: boolean;
  report?: string;
  /** what the dashboard asked (its runs: run again, rerun the failed) */
  request?: { files: string[]; where: string } & Record<string, unknown>;
  /** a proof run's request (scripts/explore.ts: all, the change's, named explorers) — run again by /api/proofs/run */
  proof?: { mode: "all" | "impact" | "files"; files?: string[] };
  flight?: Record<string, unknown>;
}
interface Mac {
  host: string;
  ok: boolean;
  error?: string;
  at: number;
  chrome: string;
  lock: { pid: number; label: string; since: number } | null;
  waiting: { pid: number; label: string; since: number }[];
  chromes: { pid: number; elapsed: string; headless: boolean }[];
  jobs: { id: string; state: string; cmd: string; started?: number }[];
  campaigns: { pid: number; out: string }[];
  tests: { pid: number; elapsed: string; cmd: string }[];
  orphans: { pid: number; elapsed: string; what: string }[];
  /** its heat now and over the last 15 minutes (docs/THERMAL.md; null: no service, absent: an older monitor) */
  thermal?: ThermalBrief | null;
  heat?: ThermalSeries | null;
  /** each e2e running there (tests/e2e/lib/live.ts) */
  e2e?: E2eLive[];
  machine?: { chip: string; cores: number };
}
interface FileInfo {
  file: string;
  name: string;
  /** its class (scripts/e2e-taxonomy.ts): gate, journey, functional, probe-perf, tool-media, candidate-archive */
  cls: string;
  tests: number;
  comment: string;
  group: string;
  /** its place in the catalogue (the themes shown in its order) */
  order: number;
  what: string;
  scenes: string;
  seconds: string;
  needs: string;
  runs: number;
  passed: number;
  last: { status: "pass" | "fail"; at: number; where: string; run: string } | null;
  /** the last six results, newest first */
  recent: ("pass" | "fail")[];
  medianS: number | null;
}
interface Shot {
  url: string;
  root: string;
  run: string;
  name: string;
  /** its folders under the run and its name (runs.ts shotRun) */
  label?: string;
  path: string;
  mtime: number;
  size: number;
}
interface BhEntry {
  path: string;
  heading: string;
  section: string;
  body: string;
}
interface Probe {
  state: "off" | "starting" | "on" | "stopping";
  scene?: string;
  width: number;
  height: number;
  since?: number;
  error?: string;
}
interface LiveRun {
  run: Run;
  lines: string[];
  files: Map<string, { file: string; tests: TestResult[] }>;
  current?: string;
}

// ------------------------------------------------------------------------------------------- state

const S = {
  lab: { here: null as Mac | null, mini: null as Mac | null, pc: null as Mac | null },
  live: new Map<string, LiveRun>(),
  probe: { state: "off", width: 1280, height: 800 } as Probe,
  history: null as Run[] | null,
  files: null as FileInfo[] | null,
  shots: null as Shot[] | null,
  bh: null as BhEntry[] | null,
  profiles: null as ProfilesSnapshot | null,
  /** RM4's vote session: the pairs as the page may see them (no side, no figure), the pair shown and since when */
  votes: null as VotesSnapshot | null,
  vote: { at: 0, back: 0 },
  meta: { host: "", commit: "", dirty: false, cwd: "" },
  connected: false,
  // the run picker's choices (kept across views)
  pick: new Set<string>(),
  where: "mini" as "here" | "mini" | "pc",
  each: true,
  headless: false,
  hold: 0,
  testName: "",
  update: false,
  filter: "",
  // the live page's console
  repl: [] as { q: string; ok: boolean; v: string; ms?: number; kind?: string }[],
  pconsole: [] as { level: string; text: string; at: number }[],
  replHist: JSON.parse(localStorageGet("dash.replHist") ?? "[]") as string[],
  frame: null as string | null,
  frameSize: { w: 1280, h: 800 },
  fps: 0,
};

function localStorageGet(k: string) {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function localStorageSet(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* (private mode) */
  }
}

// ------------------------------------------------------------------------------------------- dom

const valued = new WeakSet<Element>();
type Child = Node | string | number | null | undefined | false | Child[];
function h(tag: string, attrs: Record<string, unknown> = {}, ...kids: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    // (handlers as properties, not listeners: a repaint's morph hands the new ones to the nodes it keeps)
    if (k.startsWith("on") && typeof v === "function") (el as unknown as Record<string, unknown>)[k] = v;
    else if (k === "class") el.className = String(v);
    else if (k === "html") el.innerHTML = String(v);
    else if (k === "style" && typeof v === "object")
      // (a custom property — "--h" — only through setProperty)
      for (const [p, x] of Object.entries(v as Record<string, string>)) {
        if (p.startsWith("--")) el.style.setProperty(p, x);
        else (el.style as unknown as Record<string, string>)[p] = x;
      }
    // (booleans as attributes — disabled, open — so a morph carries them; a field's state as properties)
    else if (typeof v === "boolean" && k !== "checked" && k !== "selected") el.setAttribute(k, "");
    else if (k in el && typeof v !== "string") (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
    // (a field whose value the page sets: a repaint brings it; one it leaves to the user keeps what they typed)
    if (k === "value") valued.add(el);
  }
  const add = (c: Child) => {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  kids.forEach(add);
  return el;
}
/** children without the absent ones (a conditional left null) */
const nodes = (...xs: (Node | string | null | undefined | false)[]) => xs.filter((x): x is Node | string => !!x);
const $ = (sel: string, root: ParentNode = document) => root.querySelector(sel) as HTMLElement | null;

function toast(msg: string, kind: "ok" | "bad" | "" = "") {
  const t = h("div", { class: `toast ${kind}` }, msg);
  $("#toasts")!.append(t);
  setTimeout(() => t.remove(), 4500);
}

// ------------------------------------------------------------------------------------------- formatting

const ago = (t: number) => {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};
const dur = (s: number | null | undefined) => {
  if (s === null || s === undefined || !Number.isFinite(s)) return "—";
  s = Math.round(s);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}`;
  return `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
};
const when = (t: number) => new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const runDur = (r: Run) => ((r.ended ?? Date.now()) - r.started) / 1000;
const verdict = (r: Run): "run" | "ok" | "bad" | "none" =>
  r.state === "running" || r.state === "queued"
    ? "run"
    : r.source === "flightlab"
      ? "none"
      : r.counts.fail > 0 || (r.exit !== undefined && r.exit !== null && r.exit !== 0)
        ? "bad"
        : r.counts.pass > 0 || r.exit === 0
          ? "ok"
          : "none";
const vBadge = (r: Run) => {
  const v = verdict(r);
  if (v === "run") return h("span", { class: "badge acc" }, h("span", { class: "dot run" }), r.state);
  if (r.state === "cancelled") return h("span", { class: "badge warn" }, "cancelled");
  if (v === "ok") return h("span", { class: "badge ok" }, "✓ passed");
  if (v === "bad") return h("span", { class: "badge bad" }, "✗ failed");
  return h("span", { class: "badge" }, r.source === "flightlab" ? "campaign" : "—");
};

/** JSON indented, but a short array of plain values on one line ([x, y, z], a list of numbers) */
function pretty(v: unknown, ind = ""): string {
  if (v === undefined) return "undefined";
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? String(v);
  const inner = `${ind}  `;
  if (Array.isArray(v)) {
    if (!v.length) return "[]";
    if (v.every((x) => x === null || typeof x !== "object")) {
      const one = `[${v.map((x) => JSON.stringify(x)).join(", ")}]`;
      if (one.length <= 160) return one;
      // (long lists of values wrapped, several a line)
      const rows: string[] = [];
      let row = "";
      for (const x of v.map((y) => JSON.stringify(y))) {
        if (row && row.length + x.length > 100) {
          rows.push(row);
          row = "";
        }
        row += (row ? ", " : "") + x;
      }
      if (row) rows.push(row);
      return `[\n${rows.map((r) => inner + r).join(",\n")}\n${ind}]`;
    }
    return `[\n${v.map((x) => inner + pretty(x, inner)).join(",\n")}\n${ind}]`;
  }
  const ks = Object.keys(v);
  if (!ks.length) return "{}";
  return `{\n${ks.map((k) => `${inner}${JSON.stringify(k)}: ${pretty((v as Record<string, unknown>)[k], inner)}`).join(",\n")}\n${ind}}`;
}

function jsonView(v: unknown): HTMLElement {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  let text: string;
  try {
    text = typeof v === "string" ? v : pretty(v);
  } catch {
    text = String(v);
  }
  if (typeof v === "string") return h("div", { class: "jv" }, text);
  const html = esc(text.length > 60000 ? `${text.slice(0, 60000)}\n… (${text.length} chars)` : text)
    .replace(/("(?:\\.|[^"\\])*")(\s*:)/g, '<span class="k">$1</span>$2')
    .replace(/: ("(?:\\.|[^"\\])*")/g, ': <span class="s">$1</span>')
    .replace(/\b(-?\d+\.?\d*(?:e[+-]?\d+)?)\b/g, '<span class="n">$1</span>')
    .replace(/\b(true|false|null)\b/g, '<span class="b">$1</span>');
  return h("div", { class: "jv", html });
}

// ------------------------------------------------------------------------------------------- api

async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(
    path,
    body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
  );
  const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok || (j && typeof j === "object" && "error" in j && Object.keys(j).length === 1)) throw new Error((j as { error: string }).error);
  return j as T;
}
/**
 * Stale-while-revalidate: every list already loaded fetched again behind what is shown; the page repainted
 * (morphed: nothing reloads, nothing blinks) only when one of them changed. One at a time.
 */
let revalidating: Promise<void> | null = null;
let revalidateAgain = false;
function revalidate(): Promise<void> {
  if (revalidating) {
    revalidateAgain = true;
    return revalidating;
  }
  revalidating = (async () => {
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    const swap = async <T>(had: T | null, url: string, set: (v: T) => void) => {
      if (had === null) return false;
      const v = await api<T>(url).catch(() => had);
      if (same(v, had)) return false;
      set(v);
      return true;
    };
    const jobs: Promise<boolean>[] = [
      swap(S.history, "/api/history", (v) => (S.history = v)),
      swap(S.files, "/api/files", (v) => (S.files = v)),
      S.shots === null ? Promise.resolve(false) : loadShots().then((changed) => changed),
      swap(FL.campaigns, "/api/flight/campaigns", (v) => (FL.campaigns = v)),
      swap(FL.scenarios, "/api/flight/scenarios", (v) => (FL.scenarios = v)),
    ];
    if (detailCache) {
      const id = detailCache.id;
      jobs.push(
        api<Detail>(`/api/runs/${encodeURIComponent(id)}`)
          .then((d) => {
            if (detailCache?.id !== id || (detailCache.d.log.length === d.log.length && same(detailCache.d.run, d.run))) return false;
            detailCache = { id, d };
            return true;
          })
          .catch(() => false),
      );
    }
    for (const id of runReports.keys()) jobs.push(refreshReports(id, false));
    if ((await Promise.all(jobs)).some(Boolean)) schedule();
  })().finally(() => {
    revalidating = null;
    if (revalidateAgain) {
      revalidateAgain = false;
      void revalidate();
    }
  });
  return revalidating;
}

/** A run's recorded tests fetched again, the known ones shown meanwhile; repainted if they changed. */
async function refreshReports(runId: string, paintIt = true): Promise<boolean> {
  const had = runReports.get(runId);
  if (had === "loading") return false;
  const r = await api<{ root: string | null; files: Record<string, { k: number; dir: string }[]> }>(
    `/api/runs/${encodeURIComponent(runId)}/reports`,
  ).catch(() => null);
  if (!r || (had && JSON.stringify(had) === JSON.stringify(r))) return false;
  runReports.set(runId, r);
  if (paintIt) schedule();
  return true;
}

const load = {
  history: async () => (S.history = await api<Run[]>("/api/history")),
  files: async () => (S.files = await api<FileInfo[]>("/api/files")),
  shots: () => loadShots(),
  bh: async () => (S.bh = await api<BhEntry[]>("/api/bh")),
  profiles: async () => (S.profiles = await api<ProfilesSnapshot>("/api/profiles")),
  votes: async () => (S.votes = await api<VotesSnapshot>("/api/votes")),
};

// ------------------------------------------------------------------------------------------- socket

let ws: WebSocket | null = null;
let framesOn = false;
function connect() {
  ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
  ws.onopen = () => {
    S.connected = true;
    paintSide();
    setFrames(framesOn);
  };
  ws.onclose = () => {
    S.connected = false;
    paintSide();
    setTimeout(connect, 1500);
  };
  ws.onmessage = (m) => onMsg(JSON.parse(String(m.data)));
}
function setFrames(on: boolean) {
  framesOn = on;
  if (ws?.readyState === 1) ws.send(JSON.stringify({ t: "frames", on }));
}

let frameCount = 0;
setInterval(() => {
  S.fps = frameCount;
  frameCount = 0;
  const f = $("#fps");
  if (f) f.textContent = `${S.fps} fps`;
}, 1000);

function liveOf(run: Run): LiveRun {
  let l = S.live.get(run.id);
  if (!l) {
    l = { run, lines: [], files: new Map() };
    S.live.set(run.id, l);
  }
  l.run = run;
  return l;
}

function onMsg(m: Record<string, unknown>) {
  switch (m.t) {
    case "hello":
      S.lab = m.lab as typeof S.lab;
      S.probe = m.probe as Probe;
      for (const r of m.live as Run[]) {
        const l = liveOf(r);
        // (a page opened mid-run: the lines so far)
        api<string[]>(`/api/runs/${r.id}/lines`).then((lines) => {
          l.lines = [];
          l.files.clear();
          for (const line of lines) ingest(l, line);
          schedule();
        });
      }
      schedule();
      break;
    case "lab":
      S.lab = m.lab as typeof S.lab;
      paintSide();
      if (view() === "overview" || view() === "flight") schedule();
      break;
    case "run": {
      const r = m.run as Run;
      const l = liveOf(r);
      const was = l.run.state;
      if (r.state !== "running" && was === "running") {
        const v = verdict(r);
        toast(
          `${r.title} — ${v === "ok" ? "passed" : r.state === "cancelled" ? "cancelled" : "failed"} (${r.counts.pass} ✓ ${r.counts.fail} ✗)`,
          v === "ok" ? "ok" : "bad",
        );
        void revalidate();
      }
      schedule();
      break;
    }
    case "line": {
      const l = S.live.get(m.id as string);
      if (l) {
        l.lines.push(m.line as string);
        appendLogLine(m.id as string, m.line as string);
      }
      break;
    }
    case "ev": {
      const l = S.live.get(m.id as string);
      if (l) applyEv(l, m.ev as LogEvent);
      schedule();
      break;
    }
    case "history":
      // (new on disk: what is shown kept, its fresh version fetched behind it, repainted only if it changed)
      void revalidate();
      break;
    case "proofs":
      // (a proof run ended: the explorers' results read again)
      proofsPage.refresh();
      break;
    case "probe":
      S.probe = (m.state ?? m.probe) as Probe;
      if (S.probe.state === "off") S.frame = null;
      if (view() === "page") paintProbeBar();
      paintSide();
      break;
    case "frame": {
      frameCount++;
      S.frame = m.data as string;
      S.frameSize = { w: m.w as number, h: m.h as number };
      const img = $("#screen-img") as HTMLImageElement | null;
      if (img) {
        img.src = `data:image/jpeg;base64,${S.frame}`;
        img.style.display = "block";
      }
      $("#screen-ov")?.remove();
      break;
    }
    case "pconsole":
      S.pconsole.push(m as unknown as { level: string; text: string; at: number });
      if (S.pconsole.length > 300) S.pconsole.shift();
      if (view() === "page") paintPconsole();
      break;
  }
}

// (a live run's lines replayed through the same parsing the server does, light: files and tests)
function ingest(l: LiveRun, line: string) {
  l.lines.push(line);
  const fm = line.match(/^(tests\/\S+\.test\.ts):$/);
  if (fm) applyEv(l, { type: "file", file: fm[1]! });
  const tm = line.match(/^\((pass|fail|skip|todo)\) (.*?)(?: \[([\d.]+)(ms|s)\])?$/);
  if (tm && l.current)
    applyEv(l, {
      type: "test",
      file: l.current,
      test: { name: tm[2]!, status: tm[1] as TestResult["status"], ms: tm[3] ? Number(tm[3]) * (tm[4] === "s" ? 1000 : 1) : undefined },
    });
}
function applyEv(l: LiveRun, ev: LogEvent) {
  if (ev.type === "file") {
    l.current = ev.file;
    if (!l.files.has(ev.file)) l.files.set(ev.file, { file: ev.file, tests: [] });
  } else if (ev.type === "test") {
    const f = l.files.get(ev.file) ?? { file: ev.file, tests: [] };
    f.tests.push(ev.test);
    l.files.set(ev.file, f);
    // (its record now written: the run's reports read again — the ones known kept meanwhile)
    void refreshReports(l.run.id);
  }
}

// ------------------------------------------------------------------------------------------- routing

const VIEWS: [string, string, string][] = [
  ["overview", "◉", "Overview"],
  ["monitor", "◎", "Monitor"],
  ["run", "▶", "Run tests"],
  ["promo", "🎬", "Promo films"],
  ["live", "≋", "Live"],
  ["history", "☰", "History"],
  ["captures", "▣", "Captures"],
  ["flight", "✈", "Flight lab"],
  ["proofs", "✓", "Proofs & Graphs"],
  ["profiles", "◐", "Profils"],
  ["votes", "◑", "Votes"],
  ["page", "◈", "Live page · __bh"],
  ["api", "ƒ", "__bh API"],
  ["doc", "¶", "Docs"],
];
const view = () => (location.hash.slice(1).split("/")[0] || "overview") as string;
const arg = () => decodeURIComponent(location.hash.slice(1).split("/").slice(1).join("/"));

let pending = false;
function schedule() {
  if (pending) return;
  pending = true;
  setTimeout(() => {
    pending = false;
    paint(false);
  }, 180);
}

let lastView = "";
function paint(fresh = true) {
  paintSide();
  const v = view();
  const main = $("#main")!;
  // (the live page is painted once: frames and its console update in place, the REPL keeps its text)
  if ((v === "page" || v === "report") && lastView === v && !fresh) return;
  const sameView = v === lastView && `${v}/${arg()}` === lastKey;
  const page = (PAGES[v] ?? PAGES.overview!)();
  if (sameView && main.firstElementChild) {
    // (the same view repainted: the nodes kept, only what changed changed — a click, a hover, a scroll, a
    // focused field survive the lab's updates)
    const follows = [...main.querySelectorAll<HTMLElement>("[data-follow='1']")].map(
      (el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 30,
    );
    morph(main.firstElementChild, page);
    main.querySelectorAll<HTMLElement>("[data-follow='1']").forEach((el, i) => {
      if (follows[i] ?? true) el.scrollTop = el.scrollHeight;
    });
  } else {
    main.replaceChildren(page);
    main.scrollTop = 0;
    for (const el of main.querySelectorAll<HTMLElement>("[data-follow='1']")) el.scrollTop = el.scrollHeight;
  }
  lastView = v;
  lastKey = `${v}/${arg()}`;
  // (the widgets that own their node, mounted once: the flight's replay)
  mountReplays(main);
  setFrames(v === "page");
  // (the wall — the Monitor full screen — only while it is shown)
  document.body.classList.toggle("wall", v === "monitor" && arg() === "wall");
}
let lastKey = "";

const HANDLERS = ["onclick", "oninput", "onchange", "onmousedown", "oncontextmenu", "onkeydown", "onfocus", "onblur"] as const;
/** `old` made like `next` in place: same tags kept and patched (attributes, handlers, text), the rest replaced. */
function morph(old: Node, next: Node): Node {
  if (old.nodeType !== next.nodeType || old.nodeName !== next.nodeName) {
    old.parentNode?.replaceChild(next, old);
    return next;
  }
  if (old.nodeType === Node.TEXT_NODE) {
    if (old.nodeValue !== next.nodeValue) old.nodeValue = next.nodeValue;
    return old;
  }
  if (!(old instanceof Element) || !(next instanceof Element)) return old;
  // (a widget that owns its node — the flight's replay, ui/replay.ts, a proof's graph —: left as it is while it is the same
  // one, replaced whole by another — never patched into it, its listeners and its state its own)
  if (old.hasAttribute("data-own") || next.hasAttribute("data-own")) {
    if (old.getAttribute("data-own") === next.getAttribute("data-own")) return old;
    old.parentNode?.replaceChild(next, old);
    return next;
  }
  // (a <details>' open or closed is the user's once shown)
  const mine = (name: string) => name === "open" && old instanceof HTMLDetailsElement;
  for (const a of [...old.attributes]) if (!next.hasAttribute(a.name) && !mine(a.name)) old.removeAttribute(a.name);
  for (const a of [...next.attributes]) if (old.getAttribute(a.name) !== a.value && !mine(a.name)) old.setAttribute(a.name, a.value);
  const o = old as unknown as Record<string, unknown>,
    n = next as unknown as Record<string, unknown>;
  for (const k of HANDLERS) if (o[k] !== n[k]) o[k] = n[k];
  // (a field's own state: its text kept while it has the focus)
  if (old instanceof HTMLInputElement || old instanceof HTMLTextAreaElement || old instanceof HTMLSelectElement) {
    if (valued.has(next) && document.activeElement !== old && old.value !== (next as HTMLInputElement).value)
      old.value = (next as HTMLInputElement).value;
    if (old instanceof HTMLInputElement) old.checked = (next as HTMLInputElement).checked;
  }
  const oc = [...old.childNodes],
    nc = [...next.childNodes];
  const key = (n: Node) => (n instanceof Element ? n.getAttribute("data-key") : null);
  if (nc.length && nc.every((n) => key(n) !== null)) {
    // (a keyed list — runs, files, pictures —: each item kept by its key, wherever it moved; an item added on
    // top no longer shifts the others into each other's place, a picture never loads again)
    const byKey = new Map<string, Node>();
    for (const o of oc) if (key(o) !== null) byKey.set(key(o)!, o);
    const want = nc.map((n) => {
      const o = byKey.get(key(n)!);
      if (!o) return n;
      byKey.delete(key(n)!);
      return morph(o, n);
    });
    for (const o of oc) if (!want.includes(o)) o.remove();
    want.forEach((n, i) => {
      if (old.childNodes[i] !== n) old.insertBefore(n, old.childNodes[i] ?? null);
    });
    return old;
  }
  for (let i = 0; i < nc.length; i++) {
    if (i < oc.length) morph(oc[i]!, nc[i]!);
    else old.append(nc[i]!);
  }
  for (let i = nc.length; i < oc.length; i++) oc[i]!.remove();
  // (a select's value once its options are there)
  if (old instanceof HTMLSelectElement && document.activeElement !== old) old.value = (next as HTMLSelectElement).value;
  return old;
}
window.addEventListener("hashchange", () => paint(true));

function paintSide() {
  const liveN = [...S.live.values()].filter((l) => l.run.state === "running").length;
  $("#nav")!.replaceChildren(
    ...VIEWS.map(([k, ico, label]) =>
      h(
        "a",
        { href: `#${k}`, class: view() === k ? "on" : "" },
        h("span", { class: "ico" }, ico),
        label,
        k === "live" && liveN ? h("span", { class: "count live" }, liveN) : null,
        k === "page" && S.probe.state === "on" ? h("span", { class: "count live" }, "on") : null,
      ),
    ),
  );
  const mac = (name: string, m: Mac | null) =>
    h(
      "div",
      { class: "mac", title: m?.error ?? "" },
      h("span", { class: `dot ${!m ? "" : !m.ok ? "bad" : m.lock ? "run" : "ok"}` }),
      h("b", {}, name),
      h("span", { class: "grow" }),
      m?.ok ? (m.lock ? "busy" : "idle") : m ? "down" : "…",
      m?.ok && m.thermal
        ? h(
            "span",
            {
              class: `heat-dot ${pressureRank(m.thermal.pressure) >= 2 ? "bad-t" : pressureRank(m.thermal.pressure) === 1 ? "warn-t" : "ok-t"}`,
              title: `${m.thermal.pressure} · GPU ${m.thermal.gpuMHz ?? "?"}/${m.thermal.gpuMaxMHz ?? "?"} MHz · CPU ${m.thermal.cpuTempC ?? "?"} °C`,
            },
            `${m.thermal.cpuTempC === null ? "?" : Math.round(m.thermal.cpuTempC)}°`,
          )
        : m?.ok
          ? h("span", { class: "badge" }, m.chrome)
          : null,
    );
  $("#side-macs")!.replaceChildren(mac("This Mac", S.lab.here), mac("kerr-mini", S.lab.mini), mac("louis-pc", S.lab.pc));
  const c = $("#conn")!;
  c.innerHTML = "";
  c.append(h("span", { class: `dot ${S.connected ? "ok" : "bad"}` }), ` ${S.connected ? "live" : "offline"}`);
}

// ------------------------------------------------------------------------------------------- overview

function macCard(name: string, m: Mac | null) {
  const lock = m?.lock;
  return h(
    "div",
    { class: "card mac-card" },
    h(
      "div",
      { class: "title" },
      h("span", { class: `dot ${!m ? "" : !m.ok ? "bad" : lock ? "run" : "ok"}` }),
      h("b", {}, name),
      m?.ok ? h("span", { class: "badge acc" }, `Chrome: ${m.chrome}`) : null,
      h("span", { class: "grow" }),
      h("span", { class: "faint" }, m ? `updated ${ago(m.at)}` : "…"),
    ),
    !m
      ? h("div", { class: "muted" }, h("span", { class: "spinner" }), " reaching it…")
      : !m.ok
        ? h("div", { class: "bad-t" }, m.error ?? "unreachable")
        : h(
            "div",
            { class: "kv" },
            ...(m.thermal
              ? [
                  "Heat",
                  h(
                    "a",
                    { href: "#monitor", class: "row", style: { gap: "8px", color: "inherit" } },
                    pill(m.thermal.pressure),
                    h(
                      "span",
                      { class: "faint" },
                      `GPU ${m.thermal.gpuMHz ?? "?"}/${m.thermal.gpuMaxMHz ?? "?"} MHz · CPU ${m.thermal.cpuTempC === null ? "?" : Math.round(m.thermal.cpuTempC)} °C · ${m.thermal.sysW ?? "?"} W`,
                    ),
                  ),
                ]
              : []),
            ...(m.e2e?.length
              ? [
                  "Running",
                  h(
                    "a",
                    { href: "#monitor", class: "col", style: { gap: "2px", color: "inherit" } },
                    m.e2e.map((e) =>
                      h(
                        "span",
                        {},
                        h("b", { class: "mono" }, e.file.replace(/^.*\//, "").replace(/\.e2e\.test\.ts$/, "")),
                        h(
                          "span",
                          { class: "faint" },
                          ` · ${e.k === 0 ? "setting up" : `#${e.k}/${e.n}`}${e.scenario ? ` · ${e.scenario}` : ""} · ${dur((Date.now() - e.fileStart) / 1000)}${e.fps !== null ? ` · ${e.fps} fps` : ""}`,
                        ),
                      ),
                    ),
                  ),
                ]
              : []),
            "Chrome lock",
            lock
              ? h(
                  "span",
                  {},
                  h("b", {}, lock.label),
                  h("span", { class: "faint" }, ` · pid ${lock.pid} · ${dur((Date.now() - lock.since) / 1000)}`),
                )
              : h("span", { class: "ok-t" }, "free"),
            "Waiting",
            m.waiting.length ? h("span", {}, m.waiting.map((w) => w.label).join(" · ")) : h("span", { class: "faint" }, "nobody"),
            "Test Chromes",
            h(
              "span",
              { class: m.chromes.length > 1 ? "bad-t" : "" },
              `${m.chromes.length}${m.chromes.length > 1 ? " ⚠ more than one" : ""}`,
              m.chromes.length
                ? h(
                    "span",
                    { class: "faint" },
                    ` · ${m.chromes.map((c) => `${c.headless ? "headless" : "on screen"} ${c.elapsed}`).join(", ")}`,
                  )
                : null,
            ),
            "Remote jobs",
            m.jobs.length
              ? h(
                  "span",
                  { class: "col", style: { gap: "4px" } },
                  m.jobs.map((j) =>
                    h(
                      "span",
                      { class: "row", style: { gap: "6px" } },
                      h("span", { class: `dot ${j.state === "running" ? "run" : ""}` }),
                      h("span", { class: "mono", title: j.cmd }, j.id),
                      h("span", { class: "faint" }, j.state),
                      followed(j.id)
                        ? h("a", { class: "btn sm", href: `#live/${followed(j.id)}` }, "Watch ▸")
                        : h("button", { class: "btn sm", onclick: () => follow(j.id) }, "Follow live ▸"),
                    ),
                  ),
                )
              : h("span", { class: "faint" }, "none"),
            "Campaigns",
            m.campaigns.length ? h("span", {}, m.campaigns.map((c) => c.out).join(" · ")) : h("span", { class: "faint" }, "none"),
            "Orphans",
            m.orphans.length
              ? h("span", { class: "warn-t" }, m.orphans.map((o) => `${o.what} (${o.elapsed})`).join(", "))
              : h("span", { class: "faint" }, "none"),
          ),
  );
}

const followed = (job: string) => [...S.live.values()].find((l) => l.run.remoteJob === job && l.run.state === "running")?.run.id;
async function follow(job: string) {
  try {
    const r = await api<Run>(`/api/attach/${encodeURIComponent(job)}`, {});
    liveOf(r);
    location.hash = `live/${r.id}`;
  } catch (e) {
    toast(String(e), "bad");
  }
}

function sparkline(vals: number[], w = 280, hgt = 44) {
  if (vals.length < 2) return h("span", { class: "faint" }, "not enough runs yet");
  const max = Math.max(...vals, 1);
  const pts = vals.map((v, i) => `${(i / (vals.length - 1)) * w},${hgt - (v / max) * (hgt - 4) - 2}`).join(" ");
  const svg = `<svg width="${w}" height="${hgt}" viewBox="0 0 ${w} ${hgt}"><polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/></svg>`;
  return h("span", { html: svg });
}

function overview() {
  if (!S.history) load.history().then(schedule);
  if (!S.files) load.files().then(schedule);
  const hist = (S.history ?? []).filter((r) => r.source !== "flightlab");
  const done = hist.filter((r) => r.state === "done" && r.counts.pass + r.counts.fail > 0);
  const last = done[0];
  const files = S.files ?? [];
  const flaky = files.filter((f) => f.last?.status === "pass" && f.recent.includes("fail"));
  const failingNow = files.filter((f) => f.last?.status === "fail");
  const live = [...S.live.values()].filter((l) => l.run.state === "running");
  const passRates = done
    .slice(0, 30)
    .reverse()
    .map((r) => (100 * r.counts.pass) / Math.max(1, r.counts.pass + r.counts.fail));
  return h(
    "div",
    { class: "page" },
    h(
      "div",
      { class: "head" },
      h(
        "div",
        {},
        h("h1", {}, "The test lab"),
        h(
          "div",
          { class: "sub" },
          `${S.meta.host} · ${S.meta.commit}${S.meta.dirty ? " + uncommitted changes" : ""} — one test Chrome per machine, headless here, full screen on kerr-mini and louis-pc`,
        ),
      ),
      h("span", { class: "grow" }),
      h("button", { class: "btn", onclick: () => api("/api/lab/refresh", {}).then(() => toast("Lab refreshed", "ok")) }, "↻ Refresh lab"),
      ...(["mini", "pc"] as const).map((w) =>
        h(
          "button",
          {
            class: "btn",
            onclick: async (e: Event) => {
              const b = e.currentTarget as HTMLButtonElement;
              b.disabled = true;
              b.textContent = `Checking the ${w}…`;
              try {
                const d = await api<{ code: number; text: string }>("/api/lab/doctor", { where: w });
                showModal(`kerr-${w} — doctor`, h("pre", { class: "log", style: { maxHeight: "70vh" } }, d.text));
              } catch (err) {
                toast(String(err), "bad");
              }
              b.disabled = false;
              b.textContent = `⚕ Doctor (${w})`;
            },
          },
          `⚕ Doctor (${w})`,
        ),
      ),
      h("a", { class: "btn primary", href: "#run" }, "▶ Run tests"),
    ),
    h(
      "div",
      { class: "grid g3", style: { marginBottom: "16px" } },
      macCard("This Mac", S.lab.here),
      macCard("kerr-mini", S.lab.mini),
      macCard("louis-pc", S.lab.pc),
    ),
    h(
      "div",
      { class: "grid g4", style: { marginBottom: "16px" } },
      kpi(live.length ? String(live.length) : "0", "runs going now", live.length ? "acc" : ""),
      kpi(
        last ? `${last.counts.pass}/${last.counts.pass + last.counts.fail}` : "—",
        last ? `last run · ${ago(last.ended ?? last.started)}` : "no run yet",
        last ? (verdict(last) === "ok" ? "ok" : "bad") : "",
      ),
      kpi(String(failingNow.length), "files failing at their last run", failingNow.length ? "bad" : "ok"),
      kpi(String(flaky.length), "flaky lately (a fail in their last 6)", flaky.length ? "warn" : "ok"),
    ),
    h(
      "div",
      { class: "grid g2" },
      h(
        "div",
        { class: "card" },
        h(
          "h3",
          {},
          "Recent runs",
          h("span", { class: "grow" }),
          h("a", { href: "#history", class: "muted", style: { textTransform: "none", letterSpacing: 0 } }, "all →"),
        ),
        h(
          "div",
          { class: "strip", style: { marginBottom: "12px" } },
          hist
            .slice(0, 40)
            .reverse()
            .map((r) =>
              h("a", {
                href: `#history/${r.id}`,
                class: verdict(r),
                title: `${r.title} — ${when(r.started)} — ${r.counts.pass} ✓ ${r.counts.fail} ✗`,
                style: { height: `${30 + Math.min(70, r.counts.pass + r.counts.fail)}%` },
              }),
            ),
        ),
        runTable(hist.slice(0, 8)),
      ),
      h(
        "div",
        { class: "col" },
        h("div", { class: "card" }, h("h3", {}, "Pass rate, last 30 runs"), sparkline(passRates)),
        h(
          "div",
          { class: "card" },
          h("h3", {}, "Needs attention"),
          !failingNow.length && !flaky.length
            ? h("div", { class: "ok-t" }, "✓ every file passed its last run")
            : h(
                "div",
                { class: "col", style: { gap: "4px" } },
                failingNow.map((f) =>
                  h(
                    "a",
                    { href: f.last ? `#history/${f.last.run}` : "#run", class: "row" },
                    h("span", { class: "dot bad" }),
                    h("span", { class: "mono" }, f.name),
                    h("span", { class: "faint" }, `failed ${f.last ? ago(f.last.at) : ""} on ${f.last?.where}`),
                  ),
                ),
                flaky.map((f) =>
                  h(
                    "div",
                    { class: "row" },
                    h("span", { class: "dot warn" }),
                    h("span", { class: "mono" }, f.name),
                    h(
                      "span",
                      { class: "faint" },
                      `passed last, but ${f.recent.filter((x) => x === "fail").length} of its last ${f.recent.length} failed`,
                    ),
                    recentDots(f.recent),
                  ),
                ),
              ),
        ),
        live.length
          ? h(
              "div",
              { class: "card" },
              h("h3", {}, "Going now"),
              live.map((l) =>
                h(
                  "a",
                  { href: `#live/${l.run.id}`, class: "row" },
                  h("span", { class: "dot run" }),
                  h("b", {}, l.run.title),
                  h("span", { class: "faint" }, `${l.run.where} · ${dur(runDur(l.run))} · ${l.run.counts.pass} ✓ ${l.run.counts.fail} ✗`),
                ),
              ),
            )
          : null,
      ),
    ),
  );
}
const recentDots = (r: ("pass" | "fail")[]) =>
  h(
    "span",
    { class: "row", style: { gap: "3px" }, title: "last results, newest on the left" },
    r.map((x) => h("span", { class: `dot ${x === "pass" ? "ok" : "bad"}`, style: { boxShadow: "none", width: "6px", height: "6px" } })),
  );
/** a key–value grid: each key and value its own cell (adjacent text would merge into one) */
const kv = (...xs: (string | Node)[]) =>
  h(
    "div",
    { class: "kv" },
    xs.map((x) => (typeof x === "string" ? h("span", {}, x) : x)),
  );
const kpi = (v: string, l: string, kind = "") =>
  h(
    "div",
    { class: "card kpi" },
    h("div", { class: `v ${kind === "ok" ? "ok-t" : kind === "bad" ? "bad-t" : kind === "warn" ? "warn-t" : ""}` }, v),
    h("div", { class: "l" }, l),
  );

function runTable(runs: Run[]) {
  if (!runs.length) return h("div", { class: "empty" }, "No run yet — start one from Run tests.");
  return h(
    "div",
    { style: { overflowX: "auto" } },
    h(
      "table",
      { class: "t" },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          h("th", {}, ""),
          h("th", {}, "When"),
          h("th", {}, "What"),
          h("th", {}, "Where"),
          h("th", { class: "num" }, "✓"),
          h("th", { class: "num" }, "✗"),
          h("th", { class: "num" }, "Time"),
        ),
      ),
      h(
        "tbody",
        {},
        runs.map((r) =>
          h(
            "tr",
            {
              class: "click",
              "data-key": r.id,
              onclick: () => (location.hash = r.state === "running" && r.source === "dash" ? `live/${r.id}` : `history/${r.id}`),
            },
            h("td", {}, vBadge(r)),
            h("td", { class: "muted", title: new Date(r.started).toString(), style: { whiteSpace: "nowrap" } }, when(r.started)),
            h(
              "td",
              {},
              h(
                "div",
                { style: { maxWidth: "380px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, title: r.cmd },
                r.title,
              ),
              h("div", { class: "faint", style: { fontSize: "11.5px" } }, r.source),
            ),
            h("td", {}, h("span", { class: "badge" }, r.where)),
            h("td", { class: "num ok-t" }, r.counts.pass || ""),
            h("td", { class: "num bad-t" }, r.counts.fail || ""),
            h("td", { class: "num muted" }, dur(runDur(r))),
          ),
        ),
      ),
    ),
  );
}

// ------------------------------------------------------------------------------------------- run picker

// (what a file cannot run without: a paid key, the user's own)
const NEEDS_KEY = /OPENROUTER|DEEPGRAM|TARS_LIVE/;
const E2E_CLASSES = ["gate", "journey", "functional", "probe-perf", "tool-media", "candidate-archive"];
const E2E_CLASS_TEXT: Record<string, string> = {
  gate: "a gate: a regression it blocks, run before a merge",
  journey: "a player's journey through the real page",
  functional: "a function of the game checked end to end",
  "probe-perf": "a measure (frame times, compiles): not a pass/fail gate",
  "tool-media": "a tool: films, captures, campaigns",
  "candidate-archive": "a candidate for the archive: little diagnostic value left",
};
let runCls = "";
function runPage() {
  if (!S.files) {
    load.files().then(schedule);
    return h("div", { class: "page" }, h("div", { class: "empty" }, h("span", { class: "spinner" }), " Loading the e2e files…"));
  }
  const q = S.filter.toLowerCase();
  const shown = S.files
    .filter((f) => !q || `${f.name} ${f.what} ${f.group} ${f.scenes} ${f.comment} ${f.cls}`.toLowerCase().includes(q))
    .filter((f) => !runCls || f.cls === runCls)
    .sort((a, b) => a.order - b.order);
  const clsCount = new Map<string, number>();
  for (const f of S.files) clsCount.set(f.cls, (clsCount.get(f.cls) ?? 0) + 1);
  const groups = new Map<string, FileInfo[]>();
  for (const f of shown) groups.set(f.group, [...(groups.get(f.group) ?? []), f]);
  const sel = S.files.filter((f) => S.pick.has(f.name));
  const est = sel.reduce((a, f) => a + (f.medianS ?? 20) + (S.each ? 8 : 0), 0) + (S.where !== "here" ? 15 : 0);
  const toggle = (f: FileInfo) => {
    S.pick.has(f.name) ? S.pick.delete(f.name) : S.pick.add(f.name);
    paint(false);
  };
  const quick = (label: string, fn: () => FileInfo[]) =>
    h(
      "button",
      {
        class: "btn sm",
        onclick: () => {
          S.pick = new Set(fn().map((f) => f.name));
          paint(false);
        },
      },
      label,
    );
  const launch = async () => {
    try {
      const r = await api<Run>("/api/runs", {
        files: [...S.pick].map((n) => `${n}.e2e.test.ts`),
        where: S.where,
        each: S.each,
        headless: S.headless,
        hold: S.hold || undefined,
        testName: S.testName || undefined,
        env: S.update ? { UPDATE: "1" } : undefined,
      });
      liveOf(r);
      toast(`Started on ${r.where}: ${r.title}`, "ok");
      location.hash = `live/${r.id}`;
    } catch (e) {
      toast(String(e), "bad");
    }
  };
  return h(
    "div",
    { class: "page" },
    h(
      "div",
      { class: "head" },
      h(
        "div",
        {},
        h("h1", {}, "Run tests"),
        h("div", { class: "sub" }, `${S.files.length} e2e files · pick some (or none for all), choose the Mac, launch`),
      ),
      h("span", { class: "grow" }),
      h("input", {
        class: "input",
        placeholder: "Filter: name, theme, scene…  (/)",
        value: S.filter,
        id: "filter",
        style: { width: "320px" },
        oninput: (e: Event) => {
          S.filter = (e.target as HTMLInputElement).value;
          paint(false);
          const f = $("#filter") as HTMLInputElement;
          f.focus();
          f.setSelectionRange(f.value.length, f.value.length);
        },
      }),
    ),
    h(
      "div",
      { class: "row", style: { marginBottom: "14px" } },
      h("span", { class: "muted" }, "Quick:"),
      quick("Smoke", () => S.files!.filter((f) => ["smoke", "harness", "title", "bh-api"].includes(f.name))),
      quick("Failed last time", () => S.files!.filter((f) => f.last?.status === "fail")),
      quick("Flaky lately", () => S.files!.filter((f) => f.last?.status === "pass" && f.recent.includes("fail"))),
      quick("Never run", () => S.files!.filter((f) => !f.runs && !NEEDS_KEY.test(f.needs))),
      quick("Shown", () => shown),
      quick("Clear", () => []),
    ),
    // (the e2e by class — docs/E2E.md: a gate blocks, a journey walks a player's path, a probe measures, a tool films)
    h(
      "div",
      { class: "row", style: { marginBottom: "14px", flexWrap: "wrap", gap: "6px" } },
      h("span", { class: "muted" }, "Class:"),
      ...["", ...E2E_CLASSES.filter((c) => clsCount.has(c))].map((c) =>
        h(
          "button",
          {
            class: `pv-seg${runCls === c ? " on" : ""}`,
            title: c ? E2E_CLASS_TEXT[c] : "every class",
            onclick: () => {
              runCls = c;
              paint(false);
            },
          },
          c ? `${c} ` : "all ",
          h("span", { class: "n" }, String(c ? clsCount.get(c) : S.files!.length)),
        ),
      ),
    ),
    h(
      "div",
      { class: "picker" },
      h(
        "div",
        { class: "card", style: { padding: "10px" } },
        [...groups].map(([g, fs]) =>
          h(
            "div",
            { class: "group" },
            h(
              "div",
              {
                class: "gh",
                onclick: () => {
                  const all = fs.every((f) => S.pick.has(f.name));
                  for (const f of fs) all ? S.pick.delete(f.name) : S.pick.add(f.name);
                  paint(false);
                },
              },
              g,
              h("span", { class: "faint" }, `${fs.length}`),
              h(
                "span",
                { class: "faint", style: { textTransform: "none", letterSpacing: 0, fontWeight: 400 } },
                "· click to toggle the group",
              ),
            ),
            fs.map((f) =>
              h(
                "div",
                { class: `file ${S.pick.has(f.name) ? "sel" : ""}`, onclick: () => toggle(f), title: f.comment, "data-key": f.name },
                h("input", {
                  type: "checkbox",
                  checked: S.pick.has(f.name),
                  onclick: (e: Event) => e.stopPropagation(),
                  onchange: () => toggle(f),
                }),
                h("span", {
                  class: `dot ${f.last ? (f.last.status === "pass" ? "ok" : "bad") : ""}`,
                  title: f.last ? `${f.last.status} ${ago(f.last.at)} on ${f.last.where}` : "never run",
                }),
                h("span", { class: "n" }, f.name),
                h(
                  "span",
                  { class: "w" },
                  f.cls ? h("span", { class: `pv-cls ${f.cls}`, title: E2E_CLASS_TEXT[f.cls] }, f.cls) : null,
                  " ",
                  f.what || f.comment,
                ),
                h(
                  "span",
                  { class: "row", style: { gap: "4px" } },
                  f.needs && f.needs !== "—" && NEEDS_KEY.test(f.needs)
                    ? h("span", { class: "badge warn", title: f.needs }, "needs")
                    : null,
                  f.runs ? h("span", { class: "badge", title: "passed / runs in history" }, `${f.passed}/${f.runs}`) : null,
                ),
                h("span", { class: "s" }, f.medianS ? dur(f.medianS) : "?"),
              ),
            ),
          ),
        ),
        !shown.length ? h("div", { class: "empty" }, "No file matches.") : null,
      ),
      h(
        "div",
        { class: "card launch" },
        h("h3", {}, "Launch"),
        h("div", { class: "total" }, sel.length ? `${sel.length} file${sel.length > 1 ? "s" : ""}` : `All ${S.files.length}`),
        h(
          "div",
          { class: "muted" },
          `≈ ${dur(sel.length ? est : S.files.reduce((a, f) => a + (f.medianS ?? 20) + 8, 0))} on the M1${S.where === "here" ? " (faster here)" : ""}`,
        ),
        h(
          "div",
          { class: "opt" },
          h("label", { class: "l" }, "Where"),
          h(
            "div",
            { class: "seg" },
            ...(["here", "mini", "pc"] as const).map((w) =>
              h(
                "button",
                {
                  class: S.where === w ? "on" : "",
                  onclick: () => {
                    S.where = w;
                    paint(false);
                  },
                },
                w === "here" ? "This Mac · headless" : w === "mini" ? "kerr-mini · full screen" : "louis-pc · Windows, full screen",
              ),
            ),
          ),
          h("div", { class: "faint", style: { fontSize: "12px" } }, macLine(S.lab[S.where])),
        ),
        h(
          "div",
          { class: "opt" },
          h("label", { class: "l" }, "Time"),
          h(
            "div",
            { class: "seg" },
            ([false, true] as const).map((rt) =>
              h(
                "button",
                {
                  class: FL.realtime === rt ? "on" : "",
                  "data-testid": rt ? "fl-realtime" : "fl-accelerated",
                  onclick: () => {
                    FL.realtime = rt;
                    paint(false);
                  },
                },
                rt ? "Real time" : "Accelerated sim",
              ),
            ),
          ),
          h(
            "div",
            { class: "faint", style: { fontSize: "12px" } },
            FL.realtime
              ? "Each phase flown in the page's own loop, as a player sees it — at the wall's pace (the autopilots' warp still applies); the time limit ×4."
              : "Fixed steps with the page frozen (the default): faster than real time, no frames drawn between samples.",
          ),
          FL.realtime
            ? h(
                "label",
                { class: "check" },
                h("input", {
                  type: "checkbox",
                  checked: FL.cinema,
                  "data-testid": "fl-cinema",
                  onchange: (e: Event) => (FL.cinema = (e.target as HTMLInputElement).checked),
                }),
                "Cinematic — the director films it (shots cut on its events, the raster film in <scenario>/film/film.mp4)",
              )
            : null,
        ),
        h(
          "div",
          { class: "opt" },
          h("label", { class: "l" }, "Options"),
          chk("One process per file (--each): a timed table at the end", S.each, (v) => (S.each = v)),
          S.where !== "here"
            ? chk(`Headless on the ${S.where} (only if asked: full screen is the lab's choice)`, S.headless, (v) => (S.headless = v))
            : null,
          chk("Re-record goldens (UPDATE=1)", S.update, (v) => (S.update = v)),
          S.where !== "here"
            ? h(
                "label",
                { class: "check" },
                "Keep each Chrome open",
                h("input", {
                  class: "input",
                  type: "number",
                  min: 0,
                  max: 600,
                  value: S.hold,
                  style: { width: "70px" },
                  onchange: (e: Event) => (S.hold = Number((e.target as HTMLInputElement).value)),
                }),
                "s",
              )
            : null,
          h("input", {
            class: "input",
            placeholder: "Only tests named… (bun test -t)",
            value: S.testName,
            onchange: (e: Event) => (S.testName = (e.target as HTMLInputElement).value),
          }),
        ),
        h(
          "div",
          { style: { marginTop: "18px" } },
          h(
            "button",
            { class: "btn primary", style: { width: "100%", justifyContent: "center", padding: "11px" }, onclick: launch },
            `▶ Launch on ${S.where === "here" ? "this Mac" : `kerr-${S.where}`}`,
          ),
        ),
        h(
          "div",
          { class: "faint", style: { fontSize: "12px", marginTop: "10px" } },
          "Runs on one machine queue for its Chrome. Run on several at once to go faster.",
        ),
      ),
    ),
  );
}
const macLine = (m: Mac | null) =>
  !m
    ? "…"
    : !m.ok
      ? `⚠ ${m.error}`
      : m.lock
        ? `busy — ${m.lock.label} (${dur((Date.now() - m.lock.since) / 1000)}); a new run waits its turn`
        : `idle · Chrome ${m.chrome}`;
const chk = (label: string, on: boolean, set: (v: boolean) => void) =>
  h(
    "label",
    { class: "check" },
    h("input", {
      type: "checkbox",
      checked: on,
      onchange: (e: Event) => {
        set((e.target as HTMLInputElement).checked);
        paint(false);
      },
    }),
    label,
  );

// ------------------------------------------------------------------------------------------- live runs

function logLineEl(line: string, q = "") {
  const cls = /^\(pass\)/.test(line)
    ? "p"
    : /^\(fail\)|error:|✗/.test(line)
      ? "f"
      : /^\(skip\)|chrome-lock: waiting|WARNING/.test(line)
        ? "s"
        : /^tests\/.*:$|^bun test/.test(line)
          ? "h"
          : /^remote:|^e2e:/.test(line)
            ? "r"
            : "";
  const el = h("div", { class: cls });
  if (q && line.toLowerCase().includes(q)) {
    const i = line.toLowerCase().indexOf(q);
    el.append(line.slice(0, i), h("mark", {}, line.slice(i, i + q.length)), line.slice(i + q.length));
  } else el.textContent = line || " ";
  return el;
}
function appendLogLine(id: string, line: string) {
  const box = document.querySelector<HTMLElement>(`[data-log="${CSS.escape(id)}"]`);
  if (!box) return;
  const follow = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
  box.append(logLineEl(line));
  if (follow) box.scrollTop = box.scrollHeight;
}

function liveFiles(l: LiveRun) {
  return [...l.files.values()].map((f) => {
    const fail = f.tests.filter((t) => t.status === "fail").length;
    const cur = l.current === f.file && l.run.state === "running";
    return h(
      "div",
      { class: `tf ${cur ? "cur" : fail ? "bad" : f.tests.length ? "ok" : ""}`, "data-key": f.file },
      h(
        "div",
        { class: "fn" },
        cur ? h("span", { class: "spinner" }) : h("span", { class: fail ? "bad-t" : "ok-t" }, fail ? "✗" : "✓"),
        f.file.replace(/^tests\/e2e\//, ""),
      ),
      f.tests.map((t) => {
        // (a finished test's report, as soon as its record is written — on the mini, once the run is back)
        const rep = testReportDir(l.run.id, f as unknown as FileResult, t);
        return h(
          "div",
          { class: "tl" },
          h(
            "span",
            { class: `ic ${t.status === "pass" ? "ok-t" : t.status === "fail" ? "bad-t" : "warn-t"}` },
            t.status === "pass" ? "✓" : t.status === "fail" ? "✗" : "○",
          ),
          h("span", {}, t.name),
          rep
            ? h("a", { class: "btn sm", href: reportHref(rep, { name: t.name, status: t.status, file: f.file, run: l.run.id }) }, "▸")
            : null,
          h("span", { class: "ms" }, t.ms !== undefined ? dur(t.ms / 1000) : ""),
        );
      }),
    );
  });
}

function livePage() {
  const id = arg();
  const runs = [...S.live.values()].sort((a, b) => b.run.started - a.run.started);
  const cur = (id && S.live.get(id)) || runs.find((l) => l.run.state === "running") || runs[0];
  if (!cur) {
    // (nothing running: what ran last, and what to start)
    if (!S.history) load.history().then(schedule);
    const last = (S.history ?? []).slice(0, 8);
    return h(
      "div",
      { class: "page" },
      h("div", { class: "head" }, h("div", {}, h("h1", {}, "Live"), h("div", { class: "sub" }, "Nothing is running on the dashboard."))),
      h(
        "div",
        { class: "row", style: { gap: "8px", marginBottom: "16px", flexWrap: "wrap" } },
        h("a", { class: "btn primary", href: "#run" }, "▶ Run e2e tests"),
        h("a", { class: "btn", href: "#proofs" }, "✓ Prove the change"),
        h("a", { class: "btn", href: "#flight" }, "✈ Flight lab"),
        h("a", { class: "btn", href: "#promo" }, "🎬 Film a promo"),
      ),
      h(
        "div",
        { class: "card" },
        h("h3", {}, "Last runs"),
        last.length
          ? h(
              "table",
              { class: "t" },
              h(
                "tbody",
                {},
                ...last.map((r) =>
                  h(
                    "tr",
                    { class: "click", onclick: () => (location.hash = `history/${r.id}`), "data-key": r.id },
                    h("td", {}, vBadge(r)),
                    h("td", {}, h("b", {}, r.title), h("div", { class: "faint mono", style: { fontSize: "11.5px" } }, r.cmd)),
                    h("td", { class: "mono" }, `${r.counts.pass} ✓ ${r.counts.fail} ✗`),
                    h("td", {}, h("span", { class: "badge" }, r.where)),
                    h("td", { class: "faint" }, ago(r.ended ?? r.started)),
                  ),
                ),
              ),
            )
          : h("div", { class: "empty" }, S.history ? "No run yet." : h("span", { class: "spinner" })),
      ),
    );
  }
  const r = cur.run;
  // (a proof run counts explorers: scripts/explore.ts says how many on its first line)
  const proofN = r.proof ? Number(/explore: (\d+) explorer/.exec(cur.lines.slice(0, 3).join("\n"))?.[1] ?? 0) : 0;
  const total = r.proof
    ? proofN || undefined
    : r.request && (r.request as { files: string[] }).files.length
      ? (r.request as { files: string[] }).files.length
      : S.files?.length;
  const filesDone = [...cur.files.values()].length - (r.state === "running" ? 1 : 0);
  const pct = total ? Math.min(100, (100 * Math.max(0, filesDone)) / total) : r.state === "running" ? 30 : 100;
  return h(
    "div",
    { class: "page wide" },
    h(
      "div",
      { class: "head" },
      h("div", {}, h("h1", {}, r.title), h("div", { class: "sub mono" }, r.cmd)),
      h("span", { class: "grow" }),
      vBadge(r),
      h("span", { class: "badge" }, r.where),
      r.remoteJob ? h("span", { class: "badge", title: "the remote runner's job" }, r.remoteJob) : null,
      r.state === "running"
        ? h(
            "button",
            { class: "btn danger", onclick: () => api(`/api/runs/${r.id}/cancel`, {}).then(() => toast("Cancelling…")) },
            "■ Cancel",
          )
        : h("a", { class: "btn", href: `#history/${r.id}` }, "Open in history →"),
    ),
    h(
      "div",
      { class: "grid g4", style: { marginBottom: "14px" } },
      kpi(`${r.counts.pass}`, "passed", "ok"),
      kpi(`${r.counts.fail}`, "failed", r.counts.fail ? "bad" : ""),
      kpi(`${Math.max(0, filesDone)}${total ? ` / ${total}` : ""}`, "files done"),
      kpi(dur(runDur(r)), r.state === "running" ? "elapsed" : "took"),
    ),
    h("div", { class: `prog ${r.counts.fail ? "bad" : ""}`, style: { marginBottom: "16px" } }, h("i", { style: { width: `${pct}%` } })),
    h(
      "div",
      { class: "live-wrap" },
      h(
        "div",
        { class: "card left", "data-keep": "lf" },
        runs.length > 1
          ? h(
              "div",
              { class: "row", style: { marginBottom: "8px" } },
              runs.map((l) =>
                h(
                  "a",
                  { class: `badge ${l === cur ? "acc" : ""}`, href: `#live/${l.run.id}` },
                  h("span", { class: `dot ${verdict(l.run)}` }),
                  l.run.where,
                  " · ",
                  l.run.title.slice(0, 24),
                ),
              ),
            )
          : null,
        cur.files.size
          ? liveFiles(cur)
          : h("div", { class: "muted" }, h("span", { class: "spinner" }), " starting… (the Chrome lock, the server, the first scene)"),
      ),
      h(
        "div",
        { class: "log", "data-keep": "log", "data-follow": "1", "data-log": r.id, style: { height: "100%" } },
        cur.lines.map((l) => logLineEl(l)),
      ),
    ),
  );
}

// ------------------------------------------------------------------------------------------- history

const histFilter = { q: "", where: "", status: "", source: "" };
let detailCache: { id: string; d: Detail } | null = null;
let detailAt = 0;
interface Detail {
  run: Run;
  log: string;
  parsed: LogSummary | null;
  summary: {
    rows?: { file: string; code: number; pass: number; fail: number; skip: number; seconds: number; failures: string[] }[];
  } | null;
  shots: Shot[];
}

function historyPage() {
  const id = arg();
  if (id) return runDetailPage(id);
  if (!S.history) {
    load.history().then(schedule);
    return h("div", { class: "page" }, h("div", { class: "empty" }, h("span", { class: "spinner" }), " Loading the history…"));
  }
  const f = histFilter;
  const list = S.history.filter(
    (r) =>
      (!f.q || `${r.title} ${r.cmd} ${r.id}`.toLowerCase().includes(f.q.toLowerCase())) &&
      (!f.where || (f.where === "here" ? !/^kerr-(mini|pc)$/.test(r.where) : r.where === `kerr-${f.where}`)) &&
      (!f.status || verdict(r) === f.status) &&
      (!f.source || r.source === f.source),
  );
  const sel = (k: keyof typeof f, opts: [string, string][]) =>
    h(
      "select",
      {
        class: "input",
        onchange: (e: Event) => {
          f[k] = (e.target as HTMLSelectElement).value;
          paint(false);
        },
      },
      opts.map(([v, l]) => h("option", { value: v, selected: f[k] === v }, l)),
    );
  return h(
    "div",
    { class: "page" },
    h(
      "div",
      { class: "head" },
      h(
        "div",
        {},
        h("h1", {}, "History"),
        h(
          "div",
          { class: "sub" },
          `${S.history.length} runs — the dashboard's, the remote runner's jobs, the --each summaries, the flight-lab campaigns`,
        ),
      ),
      h("span", { class: "grow" }),
      h("input", {
        class: "input",
        placeholder: "Search…",
        value: f.q,
        id: "hq",
        oninput: (e: Event) => {
          f.q = (e.target as HTMLInputElement).value;
          paint(false);
          const i = $("#hq") as HTMLInputElement;
          i.focus();
          i.setSelectionRange(i.value.length, i.value.length);
        },
      }),
      sel("where", [
        ["", "Every machine"],
        ["here", "This Mac"],
        ["mini", "kerr-mini"],
        ["pc", "louis-pc"],
      ]),
      sel("status", [
        ["", "Any result"],
        ["ok", "Passed"],
        ["bad", "Failed"],
        ["run", "Running"],
      ]),
      sel("source", [
        ["", "Any source"],
        ["dash", "Dashboard"],
        ["remote", "Remote jobs"],
        ["summary", "--each summaries"],
        ["flightlab", "Flight lab"],
      ]),
    ),
    h("div", { class: "card", style: { padding: "4px 8px" } }, runTable(list)),
  );
}

function runDetailPage(id: string) {
  if (id.startsWith("flight:")) {
    location.replace(`#campaign/${encodeURIComponent(`flight-results/${id.slice(7)}`)}`);
    return h("div", { class: "page" });
  }
  // (a running run's page fetched again at most every two seconds, what it showed kept meanwhile)
  if (!detailCache || detailCache.id !== id || (S.live.get(id)?.run.state === "running" && Date.now() - detailAt > 2000)) {
    detailAt = Date.now();
    api<Detail>(`/api/runs/${encodeURIComponent(id)}`)
      .then((d) => {
        const changed =
          !detailCache || detailCache.id !== id || detailCache.d.log.length !== d.log.length || detailCache.d.run.state !== d.run.state;
        detailCache = { id, d };
        if (changed) schedule();
      })
      .catch((e) => toast(String(e), "bad"));
    if (!detailCache || detailCache.id !== id)
      return h("div", { class: "page" }, h("div", { class: "empty" }, h("span", { class: "spinner" }), " Loading the run…"));
  }
  const d = detailCache.d;
  const r = d.run;
  const files: FileResult[] = d.parsed?.files ?? [];
  const failures = files.flatMap((f) => f.tests.filter((t) => t.status === "fail").map((t) => ({ f, t })));
  const rows = d.summary?.rows;
  return h(
    "div",
    { class: "page" },
    h(
      "div",
      { class: "head" },
      h("a", { href: "#history", class: "btn ghost" }, "←"),
      h("div", {}, h("h1", {}, r.title), h("div", { class: "sub mono" }, r.cmd)),
      h("span", { class: "grow" }),
      vBadge(r),
      h("span", { class: "badge" }, r.where),
      h("span", { class: "badge" }, r.source),
      r.request || r.proof
        ? h(
            "button",
            {
              class: "btn",
              onclick: async () => {
                const nr = r.proof ? await api<Run>("/api/proofs/run", r.proof) : await api<Run>("/api/runs", r.request);
                liveOf(nr);
                location.hash = `live/${nr.id}`;
              },
            },
            "↻ Run again",
          )
        : null,
      failures.length && r.request
        ? h(
            "button",
            {
              class: "btn",
              onclick: async () => {
                const req = { ...(r.request as object), files: [...new Set(failures.map((x) => x.f.file.replace(/^.*\//, "")))] };
                const nr = await api<Run>("/api/runs", req);
                liveOf(nr);
                location.hash = `live/${nr.id}`;
              },
            },
            "↻ Rerun the failed files",
          )
        : null,
      r.hasLog
        ? h(
            "a",
            {
              class: "btn",
              href: r.source === "dash" ? `/files/remote-results/dash/${r.id}/log` : `/files/remote-results/${r.id}/log`,
              target: "_blank",
            },
            "Raw log",
          )
        : null,
    ),
    h(
      "div",
      { class: "grid g4", style: { marginBottom: "16px" } },
      kpi(String(r.counts.pass), "passed", "ok"),
      kpi(String(r.counts.fail), "failed", r.counts.fail ? "bad" : ""),
      kpi(String(r.counts.skip), "skipped"),
      kpi(dur(runDur(r)), `${when(r.started)}${r.exit !== undefined && r.exit !== null ? ` · exit ${r.exit}` : ""}`),
    ),
    failures.length
      ? h(
          "div",
          { class: "card", style: { marginBottom: "16px", borderColor: "var(--bad)" } },
          h("h3", {}, h("span", { class: "bad-t" }, "✗"), `Failures (${failures.length})`),
          failures.map(({ f, t }) =>
            h(
              "div",
              {},
              h("div", { class: "row" }, h("b", { class: "mono" }, f.file.replace(/^tests\/e2e\//, "")), h("span", {}, t.name)),
              t.error ? h("div", { class: "err" }, t.error) : null,
            ),
          ),
        )
      : null,
    rows
      ? h(
          "div",
          { class: "card", style: { marginBottom: "16px" } },
          h("h3", {}, "Files (--each, wall time)"),
          h(
            "table",
            { class: "t" },
            h(
              "thead",
              {},
              h(
                "tr",
                {},
                h("th", {}, ""),
                h("th", {}, "File"),
                h("th", { class: "num" }, "✓"),
                h("th", { class: "num" }, "✗"),
                h("th", { class: "num" }, "skip"),
                h("th", { class: "num" }, "Time"),
              ),
            ),
            h(
              "tbody",
              {},
              rows.map((x) =>
                h(
                  "tr",
                  {},
                  h("td", {}, h("span", { class: `dot ${x.code ? "bad" : "ok"}` })),
                  h("td", { class: "mono" }, x.file),
                  h("td", { class: "num ok-t" }, x.pass),
                  h("td", { class: "num bad-t" }, x.fail || ""),
                  h("td", { class: "num faint" }, x.skip || ""),
                  h("td", { class: "num muted" }, dur(x.seconds)),
                ),
              ),
            ),
          ),
        )
      : null,
    files.length
      ? h(
          "div",
          { class: "card", style: { marginBottom: "16px" } },
          h("h3", {}, `Tests (${files.reduce((a, f) => a + f.tests.length, 0)} in ${files.length} files)`),
          files.map((f) =>
            h(
              "details",
              { open: f.fail > 0 },
              h(
                "summary",
                { style: { cursor: "pointer", padding: "4px 0" } },
                h("span", { class: f.fail ? "bad-t" : "ok-t" }, f.fail ? "✗ " : "✓ "),
                h("b", { class: "mono" }, f.file.replace(/^tests\/e2e\//, "")),
                h(
                  "span",
                  { class: "faint" },
                  `  ${f.pass} ✓ ${f.fail ? `${f.fail} ✗ ` : ""}${f.skip ? `${f.skip} skip ` : ""}· ${dur(f.ms / 1000)}`,
                ),
              ),
              h(
                "div",
                { style: { paddingLeft: "18px" } },
                f.tests.map((t) => {
                  const rep = testReportDir(r.id, f, t);
                  return h(
                    "div",
                    { class: "tl" },
                    h(
                      "span",
                      { class: `ic ${t.status === "pass" ? "ok-t" : t.status === "fail" ? "bad-t" : "warn-t"}` },
                      t.status === "pass" ? "✓" : t.status === "fail" ? "✗" : "○",
                    ),
                    h("span", {}, t.name),
                    rep
                      ? h(
                          "a",
                          { class: "btn sm", href: reportHref(rep, { name: t.name, status: t.status, file: f.file, run: r.id }) },
                          "Report ▸",
                        )
                      : null,
                    h("span", { class: "ms" }, t.ms !== undefined ? dur(t.ms / 1000) : ""),
                  );
                }),
              ),
            ),
          ),
        )
      : null,
    d.shots.length
      ? h("div", { class: "card", style: { marginBottom: "16px" } }, h("h3", {}, `Pictures (${d.shots.length})`), shotsGrid(d.shots))
      : null,
    d.log ? logViewer(d.log, r.id) : null,
  );
}

let logQ = "";
let logOnlyFail = false;
function logViewer(text: string, key: string) {
  const lines = text.split("\n");
  const q = logQ.toLowerCase();
  const shown = lines.filter((l) => (!q || l.toLowerCase().includes(q)) && (!logOnlyFail || /\(fail\)|error|✗|Error/.test(l)));
  return h(
    "div",
    { class: "card" },
    h(
      "div",
      { class: "log-tools" },
      h("h3", { style: { margin: 0 } }, "Log"),
      h("span", { class: "faint" }, `${shown.length} / ${lines.length} lines`),
      h("span", { class: "grow" }),
      h("input", {
        class: "input",
        placeholder: "Find in the log…",
        value: logQ,
        id: "logq",
        onchange: (e: Event) => {
          logQ = (e.target as HTMLInputElement).value;
          paint(false);
        },
      }),
      chk("Errors only", logOnlyFail, (v) => (logOnlyFail = v)),
    ),
    h(
      "div",
      { class: "log", "data-keep": `log-${key}`, style: { maxHeight: "70vh" } },
      shown.slice(-6000).map((l) => logLineEl(l, q)),
    ),
  );
}

// ------------------------------------------------------------------------------------------- captures

let shotQ = "";
/** the pictures on disk and those the search matches (the API sends the most recent 1 500 of them) */
const shotCount = { total: 0, matched: 0 };
let shotTimer: ReturnType<typeof setTimeout> | null = null;
/** The most recent pictures, the search done by the server (it reaches all of them): true if they changed. */
async function loadShots(): Promise<boolean> {
  const r = await fetch(`/api/shots?limit=1500${shotQ ? `&q=${encodeURIComponent(shotQ)}` : ""}`).catch(() => null);
  if (!r?.ok) return false;
  const list = (await r.json()) as Shot[];
  shotCount.total = Number(r.headers.get("x-total") ?? list.length);
  shotCount.matched = Number(r.headers.get("x-matched") ?? list.length);
  const changed = JSON.stringify(list.map((s) => s.url)) !== JSON.stringify(S.shots?.map((s) => s.url));
  S.shots = list;
  return changed;
}
let lightbox: { list: Shot[]; i: number } | null = null;
function shotsGrid(list: Shot[]) {
  if (!list.length) return h("div", { class: "empty" }, "No pictures.");
  return h(
    "div",
    { class: "shots" },
    list
      .slice(0, 400)
      .map((s, i) =>
        h(
          "div",
          { class: "shot", onclick: () => openLightbox(list, i), title: s.path, "data-key": s.url },
          h("img", { src: s.url, loading: "lazy", alt: s.name }),
          h("div", { class: "cap" }, h("b", {}, s.label ?? s.name), h("br"), `${s.run} · ${ago(s.mtime)}`),
        ),
      ),
  );
}
function openLightbox(list: Shot[], i: number) {
  lightbox = { list, i };
  paintLightbox();
}
function paintLightbox() {
  document.querySelector(".lightbox")?.remove();
  if (!lightbox) return;
  const s = lightbox.list[lightbox.i]!;
  const close = () => {
    lightbox = null;
    paintLightbox();
  };
  const step = (k: number) => {
    lightbox!.i = (lightbox!.i + k + lightbox!.list.length) % lightbox!.list.length;
    paintLightbox();
  };
  document.body.append(
    h(
      "div",
      { class: "lightbox", onclick: (e: Event) => e.target === e.currentTarget && close() },
      h("button", { class: "nav-l", onclick: () => step(-1) }, "‹"),
      h("img", { src: s.url, alt: s.name }),
      h("button", { class: "nav-r", onclick: () => step(1) }, "›"),
      h(
        "div",
        { class: "bar" },
        h("b", {}, s.name),
        h(
          "span",
          { class: "faint" },
          `${s.path} · ${when(s.mtime)} · ${Math.round(s.size / 1024)} KB · ${lightbox.i + 1}/${lightbox.list.length}`,
        ),
        h("a", { class: "btn sm", href: s.url, target: "_blank" }, "Open"),
        h("button", { class: "btn sm", onclick: close }, "Close  Esc"),
      ),
    ),
  );
}
function capturesPage() {
  if (!S.shots) {
    load.shots().then(schedule);
    return h("div", { class: "page" }, h("div", { class: "empty" }, h("span", { class: "spinner" }), " Loading the pictures…"));
  }
  const q = shotQ.toLowerCase();
  const list = S.shots.filter((s) => !q || s.path.toLowerCase().includes(q));
  const runs = [...new Set(list.map((s) => s.run))];
  return h(
    "div",
    { class: "page wide" },
    h(
      "div",
      { class: "head", "data-key": "head" },
      h(
        "div",
        {},
        h("h1", {}, "Captures"),
        h(
          "div",
          { class: "sub" },
          `${shotCount.total} pictures from every run (remote-results/, flight-results/, the live page's) — ${
            shotQ ? `${shotCount.matched} match` : `the ${S.shots.length} most recent`
          }, ${runs.length} runs shown${runs.length > 60 ? " (60 first)" : ""}`,
        ),
      ),
      h("span", { class: "grow" }),
      h("input", {
        class: "input",
        placeholder: "Filter by run, name, path…",
        value: shotQ,
        id: "sq",
        style: { width: "320px" },
        oninput: (e: Event) => {
          shotQ = (e.target as HTMLInputElement).value;
          paint(false);
          // (the server searches every picture, a moment after the typing stops)
          if (shotTimer) clearTimeout(shotTimer);
          shotTimer = setTimeout(() => void loadShots().then(() => paint(false)), 250);
          const i = $("#sq") as HTMLInputElement;
          i.focus();
          i.setSelectionRange(i.value.length, i.value.length);
        },
      }),
    ),
    runs.slice(0, 60).map((run) => {
      const ss = list.filter((s) => s.run === run);
      return h(
        "div",
        { style: { marginBottom: "22px" }, "data-key": run },
        h(
          "div",
          { class: "row", style: { marginBottom: "8px" } },
          h("b", { class: "mono" }, run),
          h("span", { class: "faint" }, `${ss.length} · ${ago(ss[0]!.mtime)}`),
        ),
        shotsGrid(ss),
      );
    }),
  );
}

// ------------------------------------------------------------------------------------------- live page (__bh)

const SNIPPETS: [string, string][] = [
  ["status", "__bh.game.status()"],
  ["phase", "__bh.phase()"],
  ["freeze + 1 s", "__bh.freeze(true); for (let i = 0; i < 30; i++) __bh.step(1/30); __bh.game.status()"],
  ["unfreeze", "__bh.freeze(false)"],
  ["orbit 400 km", '__bh.game.orbit("earth", { altKm: 400, inc: 51.6 })'],
  ["glide Edwards", '__bh.game.glideTo("Edwards")'],
  ["pilot", "({ auto: __bh.camera.pilot.auto, hold: __bh.camera.pilot.hold, throttle: __bh.camera.pilot.throttle })"],
  ["geodetic", "__bh.sys.geodetic()"],
  ["scenes", "__bh.scenes()"],
  ["GPU", "({ generation: __bh.gpu.generation(), lost: __bh.gpu.lost(), frames: __bh.gpu.frames() })"],
  ["errors", "__bh.game.errors"],
  ["help", "__bh.game.help()"],
];

function probePage() {
  if (!S.bh) load.bh();
  const screen = h(
    "div",
    { class: "screen", id: "screen", tabindex: 0 },
    h("img", { id: "screen-img", src: S.frame ? `data:image/jpeg;base64,${S.frame}` : "", style: { display: S.frame ? "block" : "none" } }),
    !S.frame ? h("div", { class: "ov", id: "screen-ov" }, probeOverlay()) : null,
    h(
      "div",
      { class: "hud" },
      h("span", { class: "badge", id: "fps" }, `${S.fps} fps`),
      h("span", { class: "badge", id: "keys-badge" }, "click the picture to send keys"),
    ),
  );
  wireScreen(screen);
  const ta = h("textarea", {
    class: "input",
    id: "repl-in",
    placeholder: "__bh.game.status()   ⏎ run · ⇧⏎ new line · ↑↓ history · Tab complete",
    spellcheck: false,
  }) as HTMLTextAreaElement;
  wireRepl(ta);
  const page = h(
    "div",
    { class: "page wide probe-page" },
    h(
      "div",
      { class: "head" },
      h(
        "div",
        {},
        h("h1", {}, "Live page · __bh"),
        h(
          "div",
          { class: "sub" },
          "The app in this Mac's test Chrome (headless, the lock taken like any e2e): its picture streamed, real keys and clicks, page code on __bh",
        ),
      ),
      h("span", { class: "grow" }),
      h("div", { id: "probe-bar", class: "row" }),
    ),
    h(
      "div",
      { class: "probe" },
      screen,
      h(
        "div",
        { class: "repl" },
        h(
          "div",
          { class: "snips" },
          SNIPPETS.map(([l, code]) => h("button", { class: "btn sm", title: code, onclick: () => runExpr(code) }, l)),
        ),
        h("div", { class: "out", id: "repl-out", "data-keep": "repl" }),
        h("div", { style: { position: "relative" } }, ta, h("div", { id: "acs" })),
        h(
          "div",
          { class: "row" },
          h("button", { class: "btn primary sm", onclick: () => runExpr(ta.value) }, "Run ⏎"),
          h("button", { class: "btn sm", onclick: () => ((S.repl = []), paintRepl()) }, "Clear"),
          h("span", { class: "grow" }),
          h("a", { class: "muted", href: "#api" }, "__bh reference →"),
        ),
        h(
          "details",
          {},
          h(
            "summary",
            { class: "muted", style: { cursor: "pointer" } },
            "Page console ",
            h("span", { class: "faint", id: "pc-count" }, `(${S.pconsole.length})`),
          ),
          h("div", { class: "log", id: "pconsole", style: { maxHeight: "180px", marginTop: "6px" } }),
        ),
      ),
    ),
  );
  queueMicrotask(() => {
    paintProbeBar();
    paintRepl();
    paintPconsole();
  });
  return page;
}

function probeOverlay() {
  const p = S.probe;
  if (p.state === "starting")
    return [h("span", { class: "spinner" }), h("div", {}, `Booting ${p.scene} — waits for this Mac's Chrome if a run holds it…`)];
  if (p.state === "on") return [h("span", { class: "spinner" }), h("div", {}, "Waiting for the first frame…")];
  return [
    h("div", { style: { fontSize: "40px" } }, "◈"),
    h("div", {}, "The live page is off."),
    p.error ? h("div", { class: "bad-t" }, p.error) : null,
    h("button", { class: "btn primary", onclick: () => startProbe() }, "▶ Start the live page"),
  ];
}

let scenes: string[] = [];
function paintProbeBar() {
  const bar = $("#probe-bar");
  if (!bar) return;
  const p = S.probe;
  const on = p.state === "on";
  const sceneSel = h(
    "select",
    {
      class: "input",
      disabled: !on,
      onchange: (e: Event) =>
        api("/api/probe/scene", { scene: (e.target as HTMLSelectElement).value }).catch((er) => toast(String(er), "bad")),
    },
    (scenes.length ? scenes : [p.scene ?? "game:artemis"]).map((s) => h("option", { value: s, selected: s === p.scene }, s)),
  );
  bar.replaceChildren(
    ...nodes(
      h(
        "span",
        { class: `badge ${on ? "ok" : p.state === "off" ? "" : "acc"}` },
        h("span", { class: `dot ${on ? "ok" : p.state === "off" ? "" : "run"}` }),
        p.state,
      ),
      sceneSel,
      on
        ? h(
            "button",
            {
              class: "btn",
              onclick: async () => {
                const r = await api<{ url: string }>("/api/probe/shot", {});
                toast("Screenshot kept", "ok");
                void revalidate();
                openLightbox(
                  [
                    {
                      url: r.url,
                      root: "remote-results",
                      run: "dash",
                      name: r.url.split("/").pop()!,
                      path: r.url.slice(7),
                      mtime: Date.now(),
                      size: 0,
                    },
                  ],
                  0,
                );
              },
            },
            "📷 Screenshot",
          )
        : null,
      p.state === "off"
        ? h("button", { class: "btn primary", onclick: () => startProbe() }, "▶ Start")
        : h("button", { class: "btn danger", disabled: p.state !== "on", onclick: () => api("/api/probe/stop", {}) }, "■ Stop"),
    ),
  );
  if (on && !scenes.length)
    api<{ ok: boolean; value: string[] }>("/api/probe/eval", { expr: "__bh.scenes()" }).then((r) => {
      if (r.ok) {
        scenes = r.value;
        paintProbeBar();
      }
    });
  const ov = $("#screen-ov");
  if (ov) ov.replaceChildren(...(probeOverlay().filter(Boolean) as Node[]));
  else if (!S.frame && $("#screen")) $("#screen")!.append(h("div", { class: "ov", id: "screen-ov" }, probeOverlay()));
  const img = $("#screen-img");
  if (img) img.style.display = S.frame ? "block" : "none";
}

async function startProbe() {
  try {
    const main = $("#screen");
    const w = Math.round(Math.min(1600, Math.max(960, (main?.clientWidth ?? 1280) * 1)));
    await api("/api/probe/start", { scene: S.probe.scene ?? "game:artemis", width: w, height: Math.round((w * 10) / 16) });
  } catch (e) {
    toast(String(e), "bad");
  }
}

// (the picture's coordinates → the page's CSS px)
function pagePoint(img: HTMLImageElement, e: MouseEvent) {
  const b = img.getBoundingClientRect();
  return {
    x: Math.round(((e.clientX - b.left) / b.width) * S.probe.width),
    y: Math.round(((e.clientY - b.top) / b.height) * S.probe.height),
  };
}
function wireScreen(screen: HTMLElement) {
  const img = screen.querySelector("img") as HTMLImageElement;
  const send = (i: Record<string, unknown>) => api("/api/probe/input", i).catch((e) => toast(String(e), "bad"));
  img.addEventListener("click", (e) => {
    screen.focus();
    send({ kind: "click", ...pagePoint(img, e) });
  });
  img.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    send({ kind: "click", button: "right", ...pagePoint(img, e) });
  });
  img.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      send({ kind: "wheel", deltaY: e.deltaY, ...pagePoint(img, e) });
    },
    { passive: false },
  );
  screen.addEventListener("focus", () => {
    screen.classList.add("keys");
    const b = $("#keys-badge");
    if (b) b.textContent = "keys go to the page — Esc twice to leave";
  });
  screen.addEventListener("blur", () => {
    screen.classList.remove("keys");
    const b = $("#keys-badge");
    if (b) b.textContent = "click the picture to send keys";
  });
  let lastEsc = 0;
  screen.addEventListener("keydown", (e) => {
    if (S.probe.state !== "on") return;
    e.preventDefault();
    if (e.code === "Escape") {
      if (Date.now() - lastEsc < 600) return screen.blur();
      lastEsc = Date.now();
    }
    send({ kind: "key", code: e.code, shift: e.shiftKey });
  });
}

let histI = -1;
function wireRepl(ta: HTMLTextAreaElement) {
  let acIdx = 0;
  let acList: BhEntry[] = [];
  const acBox = () => $("#acs");
  const closeAc = () => {
    acList = [];
    acBox()?.replaceChildren();
  };
  const word = () => {
    const before = ta.value.slice(0, ta.selectionStart);
    return before.match(/__bh[\w.$]*$/)?.[0] ?? null;
  };
  const showAc = () => {
    const w = word();
    if (!w || !S.bh) return closeAc();
    acList = S.bh.filter((e) => e.path.startsWith(w) && e.path !== w).slice(0, 12);
    acIdx = 0;
    const box = acBox();
    if (!box) return;
    box.replaceChildren(
      ...nodes(
        acList.length
          ? h(
              "div",
              { class: "acs", style: { bottom: "100%", left: 0 } },
              acList.map((e, i) =>
                h(
                  "div",
                  { class: i === acIdx ? "on" : "", onmousedown: (ev: Event) => (ev.preventDefault(), pick(e)) },
                  e.path,
                  h("span", {}, e.section.replace(/ —.*$/, "")),
                ),
              ),
            )
          : null,
      ),
    );
  };
  const pick = (e: BhEntry) => {
    const w = word() ?? "";
    const s = ta.selectionStart;
    ta.value = ta.value.slice(0, s - w.length) + e.path + ta.value.slice(s);
    ta.selectionStart = ta.selectionEnd = s - w.length + e.path.length;
    closeAc();
    ta.focus();
  };
  ta.addEventListener("input", showAc);
  ta.addEventListener("blur", () => setTimeout(closeAc, 100));
  ta.addEventListener("keydown", (e) => {
    if (acList.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      acIdx = (acIdx + (e.key === "ArrowDown" ? 1 : -1) + acList.length) % acList.length;
      acBox()
        ?.querySelectorAll(".acs div")
        .forEach((d, i) => d.classList.toggle("on", i === acIdx));
      return;
    }
    if (acList.length && (e.key === "Tab" || e.key === "Enter")) {
      e.preventDefault();
      pick(acList[acIdx]!);
      return;
    }
    if (e.key === "Escape") return closeAc();
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      runExpr(ta.value);
      return;
    }
    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !ta.value.includes("\n")) {
      if (!S.replHist.length) return;
      e.preventDefault();
      histI = e.key === "ArrowUp" ? Math.min(S.replHist.length - 1, histI + 1) : Math.max(-1, histI - 1);
      ta.value = histI < 0 ? "" : S.replHist[histI]!;
    }
  });
}

async function runExpr(expr: string) {
  expr = expr.trim();
  if (!expr) return;
  if (S.probe.state !== "on") {
    toast("Start the live page first", "bad");
    return;
  }
  S.replHist = [expr, ...S.replHist.filter((x) => x !== expr)].slice(0, 100);
  localStorageSet("dash.replHist", JSON.stringify(S.replHist));
  histI = -1;
  const ta = $("#repl-in") as HTMLTextAreaElement | null;
  if (ta) ta.value = "";
  const entry = { q: expr, ok: true, v: "…" } as (typeof S.repl)[number];
  S.repl.push(entry);
  paintRepl();
  try {
    const r = await api<{ ok: boolean; value?: unknown; error?: string; ms: number; kind?: string }>("/api/probe/eval", { expr });
    entry.ok = r.ok;
    entry.v = r.ok ? (r.value === undefined ? "undefined" : JSON.stringify(r.value)) : (r.error ?? "error");
    entry.ms = r.ms;
    entry.kind = r.kind;
  } catch (e) {
    entry.ok = false;
    entry.v = String((e as Error).message);
  }
  paintRepl();
}

function paintRepl() {
  const out = $("#repl-out");
  if (!out) return;
  out.replaceChildren(
    ...(S.repl.length
      ? S.repl.map((e) =>
          h(
            "div",
            { class: "entry" },
            h("div", { class: "q", title: "click to edit", onclick: () => (($("#repl-in") as HTMLTextAreaElement).value = e.q) }, e.q),
            h(
              "div",
              { class: `a ${e.ok ? (e.kind === "description" ? "c" : "") : "e"}` },
              e.v === "…" ? h("span", { class: "spinner" }) : e.ok ? jsonView(safeParse(e.v)) : e.v,
            ),
            e.ms !== undefined ? h("div", { class: "meta" }, `${e.ms} ms${e.kind ? ` · ${e.kind}` : ""}`) : null,
          ),
        )
      : [
          h(
            "div",
            { class: "faint" },
            "Results show here. Statements work (let, for, await); the last expression's value comes back as JSON.",
          ),
        ]),
  );
  out.scrollTop = out.scrollHeight;
}
const safeParse = (s: string) => {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
};
function paintPconsole() {
  const box = $("#pconsole");
  if (!box) return;
  box.replaceChildren(
    ...S.pconsole
      .slice(-200)
      .map((c) =>
        h(
          "div",
          { class: c.level === "error" ? "f" : c.level === "warning" ? "s" : "" },
          `${new Date(c.at).toLocaleTimeString()} ${c.level}  ${c.text}`,
        ),
      ),
  );
  box.scrollTop = box.scrollHeight;
  const n = $("#pc-count");
  if (n) n.textContent = `(${S.pconsole.length})`;
}

// ------------------------------------------------------------------------------------------- __bh reference

let apiQ = "";
/** PLAN-REGLAGES-MACHINES RM13 — the « Profils » view: each machine's profile per environment, its last play against the floor (D's big
 *  e2e), the nightly bench's nights (scripts/dashboard/profiles.ts). */
function profilesPage() {
  if (!S.profiles) {
    load.profiles().then(schedule);
    return h("div", { class: "page" }, h("div", { class: "empty" }, h("span", { class: "spinner" }), " Loading the profiles…"));
  }
  const P = S.profiles;
  const light = (s: Record<string, unknown>) =>
    Object.entries(s)
      .filter(([k]) => k !== "realtimeBudget")
      .map(([k, v]) => `${k} ${String(v)}`)
      .join(", ") || "budget only";
  const fpsCell = (fps: number, holds: boolean, p95: number) =>
    h("td", { style: `color:var(${holds ? "--ok" : "--bad"})` }, `${fps} im/s · p95 ${p95} ms${holds ? "" : " ✗"}`);
  const machines = P.machines.map((m) => {
    const played = m.played;
    return h(
      "div",
      { class: "card" },
      h(
        "h3",
        {},
        `${m.label} — floor ${m.floorFps}, aim ${m.aimFps} im/s`,
        played ? ` · played ${played.at.slice(0, 16)} (${played.commit})` : " · never played",
      ),
      h(
        "table",
        { class: "t" },
        h(
          "tr",
          {},
          h("th", {}, "environment"),
          h("th", {}, "profile (beside the budget)"),
          h("th", {}, "bench p95 → est."),
          h("th", {}, "played"),
        ),
        ...m.profiles.map((p) => {
          const views = played?.envs.filter((e) => e.env === p.env) ?? [];
          return h(
            "tr",
            {},
            h("td", {}, p.env),
            h("td", { title: p.source }, light(p.settings)),
            h("td", {}, `${p.p95} → ${p.p95Estimated} ms`),
            views.length
              ? h(
                  "td",
                  {},
                  ...views.map((v) =>
                    h(
                      "div",
                      { style: `color:var(${v.holds ? "--ok" : "--bad"})` },
                      `${v.id}: ${v.fps} im/s · p95 ${v.ivP95} ms${v.holds ? "" : " ✗"}`,
                    ),
                  ),
                )
              : h("td", { style: "color:var(--muted)" }, "—"),
          );
        }),
      ),
    );
  });
  // (the nights: one row a night, its environments' rates; an injected one — a witness — said)
  const byNight = new Map<string, typeof P.nights>();
  for (const n of P.nights) byNight.set(n.at, [...(byNight.get(n.at) ?? []), n]);
  const nights = [...byNight.entries()].slice(-14).reverse();
  const envs = [...new Set(P.nights.map((n) => n.env))];
  return h(
    "div",
    { class: "page wide" },
    h(
      "div",
      { class: "head" },
      h(
        "div",
        {},
        h("h1", {}, "Profils"),
        h(
          "div",
          { class: "sub" },
          "Each machine's profile in each environment (src/quality/profiles-data.ts), its last play against the floor (profile-floor), and the runs of kerr-mini's bench, started by hand since 30 Dec 2026 (PLAN-REGLAGES-MACHINES D, RM13). Quality: the probes (RM3, docs/progress/reglages-machines/qualite/) and Sam's blind votes in the « Votes » view (RM4).",
        ),
      ),
    ),
    ...machines,
    h(
      "div",
      { class: "card" },
      h("h3", {}, `Bench runs — ${byNight.size} (kerr-mini, scripts/nightly-bench.ts profiles)`),
      nights.length
        ? h(
            "table",
            { class: "t" },
            h("tr", {}, h("th", {}, "run"), ...envs.map((e) => h("th", {}, e))),
            ...nights.map(([at, rows]) =>
              h(
                "tr",
                {},
                h("td", {}, `${at.slice(0, 16)} ${rows[0]!.commit}${rows[0]!.inject ? ` — witness ${rows[0]!.inject}` : ""}`),
                ...envs.map((e) => {
                  const r = rows.find((x) => x.env === e);
                  return r ? fpsCell(r.fps, r.holds, r.ivP95) : h("td", {}, "—");
                }),
              ),
            ),
          )
        : h("div", { class: "empty" }, "No run yet — bun scripts/nightly-bench.ts fetch"),
    ),
  );
}

/** PLAN-REGLAGES-MACHINES RM4 — the « Votes » view (Sam's D2, D24): a blind session, pair by pair — two sides A and B, each a 1:1 crop
 *  of the still and its 2-second clip; « A better », « the same », « B better » (keys A, S, B). Which side is the base, which variant,
 *  and their measures stay on the server (scripts/dashboard/votes.ts) until the vote; docs/quality/votes.jsonl keeps them. */
function votesPage() {
  if (!S.votes) {
    load.votes().then(schedule);
    return h("div", { class: "page" }, h("div", { class: "empty" }, h("span", { class: "spinner" }), " Loading the session…"));
  }
  const V = S.votes;
  const head = (sub: string) => h("div", { class: "page-head" }, h("div", {}, h("h1", {}, "Votes"), h("div", { class: "sub" }, sub)));
  if (!V.current)
    return h(
      "div",
      { class: "page" },
      head("RM4's blind votes. No session yet — make one: E2E=1 bun test tests/e2e/probes/quality-pairs.e2e.test.ts"),
    );
  const C = V.current;
  const done = C.pairs.filter((p) => p.voted).length;
  // (the pair shown: the first not voted, or one gone back to)
  const open = C.pairs.findIndex((p) => !p.voted);
  const i = S.vote.back > 0 ? Math.max(0, (open < 0 ? C.pairs.length : open) - S.vote.back) : open;
  const sub = `Session ${C.session} (${C.machine}) — ${done}/${C.pairs.length} voted. Each pair: the same view, two settings of its precision; which looks better, A or B — or the same? Keys A · S · B.`;
  if (i < 0 || i >= C.pairs.length)
    return h(
      "div",
      { class: "page" },
      head(sub),
      h(
        "div",
        { class: "card" },
        h("h3", {}, "Session done — thank you"),
        h("p", {}, `${done} votes in docs/quality/votes.jsonl. The thresholds: bun scripts/quality-thresholds.ts`),
        h("button", { class: "btn", onclick: () => ((S.vote.back = 1), schedule()) }, "← the last pair again"),
      ),
    );
  const p = C.pairs[i]!;
  if (!S.vote.at) S.vote.at = performance.now();
  const side = (name: "A" | "B", s: { still: string; clip: string }) =>
    h(
      "div",
      { class: "card vote-side" },
      h("h3", {}, name),
      h("img", { src: s.still, width: C.crop[0], height: C.crop[1], style: { imageRendering: "pixelated" } }),
      h("video", {
        src: s.clip,
        autoplay: true,
        loop: true,
        muted: true,
        playsInline: true,
        width: C.crop[0],
        height: C.crop[1],
        style: { marginTop: "6px" },
      }),
    );
  return h(
    "div",
    { class: "page" },
    head(sub),
    h(
      "div",
      { class: "card" },
      h("h3", {}, `Pair ${i + 1} / ${C.pairs.length} — ${p.env}${p.voted ? ` (voted ${p.voted})` : ""}`),
      // (the choice above the images — seen without scrolling —; the sides at the crop's own size: 1:1, scrolled across if the
      // window is narrow)
      h(
        "div",
        { style: { display: "flex", gap: "8px", margin: "6px 0 10px", justifyContent: "center" } },
        h("button", { class: "btn", onclick: () => castVote("A") }, "A better (A)"),
        h("button", { class: "btn", onclick: () => castVote("same") }, "The same (S)"),
        h("button", { class: "btn", onclick: () => castVote("B") }, "B better (B)"),
        h("button", { class: "btn sm", onclick: () => ((S.vote.back += 1), (S.vote.at = 0), schedule()) }, "← back"),
      ),
      h(
        "div",
        { style: { display: "grid", gridTemplateColumns: `repeat(2, ${C.crop[0] + 34}px)`, gap: "12px", overflowX: "auto" } },
        side("A", p.a),
        side("B", p.b),
      ),
    ),
  );
}

/** a vote on the pair shown: sent, the session read again, the next pair shown */
async function castVote(choice: Choice) {
  const C = S.votes?.current;
  if (!C) return;
  const open = C.pairs.findIndex((p) => !p.voted);
  const i = S.vote.back > 0 ? Math.max(0, (open < 0 ? C.pairs.length : open) - S.vote.back) : open;
  const p = C.pairs[i];
  if (!p) return;
  const seconds = S.vote.at ? (performance.now() - S.vote.at) / 1000 : undefined;
  try {
    await api("/api/votes/cast", { session: C.session, pair: p.id, choice, seconds });
    S.vote = { at: 0, back: Math.max(0, S.vote.back - 1) };
    await load.votes();
    schedule();
  } catch (e) {
    toast(`Vote not kept: ${(e as Error).message}`, "bad");
  }
}

function apiPage() {
  if (!S.bh) {
    load.bh().then(schedule);
    return h("div", { class: "page" }, h("div", { class: "empty" }, h("span", { class: "spinner" }), " Loading the reference…"));
  }
  const focus = arg();
  const q = apiQ.toLowerCase();
  const list = S.bh.filter((e) => !q || `${e.path} ${e.heading} ${e.body}`.toLowerCase().includes(q));
  const sections = [...new Set(S.bh.map((e) => e.section))];
  const page = h(
    "div",
    { class: "page wide" },
    h(
      "div",
      { class: "head" },
      h(
        "div",
        {},
        h("h1", {}, "__bh API"),
        h(
          "div",
          { class: "sub" },
          `${S.bh.length} entries from docs/BH-API.md — every member of the page's automation handle. Try one on the live page.`,
        ),
      ),
      h("span", { class: "grow" }),
      h("input", {
        class: "input",
        placeholder: "Search paths and text…  (/)",
        value: apiQ,
        id: "aq",
        style: { width: "360px" },
        oninput: (e: Event) => {
          apiQ = (e.target as HTMLInputElement).value;
          paint(false);
          const i = $("#aq") as HTMLInputElement;
          i.focus();
          i.setSelectionRange(i.value.length, i.value.length);
        },
      }),
      h("a", { class: "btn", href: "#doc/BH-API.md" }, "Full page"),
    ),
    h(
      "div",
      { class: "docs" },
      h(
        "nav",
        { class: "toc card", style: { padding: "10px 4px" } },
        sections.map((s) => [
          h(
            "a",
            {
              href: `#api/${encodeURIComponent(S.bh!.find((e) => e.section === s)!.path)}`,
              style: { fontWeight: 600, color: "var(--text)" },
            },
            s.replace(/`/g, ""),
          ),
          ...list
            .filter((e) => e.section === s)
            .map((e) =>
              h(
                "a",
                { class: `l3 ${e.path === focus ? "on" : ""}`, href: `#api/${encodeURIComponent(e.path)}` },
                e.path.replace(/^__bh\./, ""),
              ),
            ),
        ]),
      ),
      h(
        "div",
        {},
        list.map((e) => {
          const code = e.body.match(/```(?:js|ts|javascript)?\n([\s\S]*?)```/)?.[1]?.trim();
          return h(
            "div",
            { class: `api-entry ${e.path === focus ? "hit" : ""}`, id: `e-${slug(e.path)}` },
            h("div", { class: "md", html: renderMarkdown(`### ${e.heading}\n${e.body}`) }),
            h(
              "div",
              { class: "acts" },
              code
                ? h(
                    "button",
                    {
                      class: "btn sm",
                      onclick: () => {
                        location.hash = "page";
                        setTimeout(() => {
                          const ta = $("#repl-in") as HTMLTextAreaElement | null;
                          if (ta) {
                            ta.value = code;
                            ta.focus();
                          }
                        }, 50);
                      },
                    },
                    "Try the example ▸",
                  )
                : null,
              h(
                "button",
                {
                  class: "btn sm",
                  onclick: () => {
                    location.hash = "page";
                    setTimeout(() => {
                      const ta = $("#repl-in") as HTMLTextAreaElement | null;
                      if (ta) {
                        ta.value = e.path;
                        ta.focus();
                      }
                    }, 50);
                  },
                },
                "Inspect ▸",
              ),
              h(
                "button",
                { class: "btn sm ghost", onclick: () => navigator.clipboard.writeText(e.path).then(() => toast("Copied", "ok")) },
                "Copy path",
              ),
            ),
          );
        }),
        !list.length ? h("div", { class: "empty" }, "Nothing matches.") : null,
      ),
    ),
  );
  if (focus) queueMicrotask(() => document.getElementById(`e-${slug(focus)}`)?.scrollIntoView({ block: "start" }));
  return page;
}

// ------------------------------------------------------------------------------------------- docs

const DOC_LIST: [string, string][] = [
  ["E2E.md", "The e2e guide"],
  ["E2E-CATALOGUE.md", "The catalogue"],
  ["BH-API.md", "__bh reference"],
  ["REMOTE-TESTS.md", "Remote tests (FR)"],
  ["FLIGHTLAB.md", "Flight lab (FR)"],
  ["IPAD-TESTS.md", "The iPad"],
];
const docCache = new Map<string, string>();
function docPage() {
  const [name, anchor] = (arg() || "E2E.md").split("#");
  const md = docCache.get(name!);
  if (md === undefined) {
    fetch(`/api/docs/${name}`)
      .then((r) => (r.ok ? r.text() : `# Not found\n\n${name}`))
      .then((t) => {
        docCache.set(name!, t);
        schedule();
      });
    return h("div", { class: "page" }, h("div", { class: "empty" }, h("span", { class: "spinner" }), " Loading…"));
  }
  const html = renderMarkdown(md, { headingIds: true });
  const toc = [...md.matchAll(/^(##|###) (.*)$/gm)].filter((m) => !m[2]!.includes("`__bh") || m[1] === "##").slice(0, 120);
  const body = h("div", { class: "md", html });
  // (code blocks get a copy button; in-page anchors stay within the doc's route)
  for (const pre of body.querySelectorAll("pre"))
    pre.append(
      h(
        "button",
        {
          class: "btn sm copy",
          onclick: () => navigator.clipboard.writeText(pre.querySelector("code")?.textContent ?? "").then(() => toast("Copied", "ok")),
        },
        "Copy",
      ),
    );
  for (const a of body.querySelectorAll<HTMLAnchorElement>("a[href^='#']")) {
    const href = a.getAttribute("href")!;
    if (!href.startsWith("#doc/")) a.setAttribute("href", `#doc/${name}${href}`);
  }
  if (anchor) queueMicrotask(() => document.getElementById(anchor)?.scrollIntoView());
  return h(
    "div",
    { class: "page wide" },
    h(
      "div",
      { class: "head" },
      h(
        "div",
        { class: "seg" },
        DOC_LIST.map(([n, l]) => h("button", { class: n === name ? "on" : "", onclick: () => (location.hash = `doc/${n}`) }, l)),
      ),
    ),
    h(
      "div",
      { class: "docs" },
      h(
        "nav",
        { class: "toc" },
        toc.map((m) => h("a", { class: m[1] === "###" ? "l3" : "", href: `#doc/${name}#${slug(m[2]!)}` }, m[2]!.replace(/`/g, ""))),
      ),
      body,
    ),
  );
}

// ------------------------------------------------------------------------------------------- reports

interface Report {
  dir: string;
  kind: "test" | "scenario";
  // biome-ignore lint/suspicious/noExplicitAny: summary.json as written (an e2e test's, a scenario's)
  summary: Record<string, any>;
  scenario: { id: string; title: string; tags: string[]; minutes: number } | null;
  samples: number;
  sim: { t0: number; t1: number } | null;
  fps: { wall: number; fps: number; worstMs: number }[];
  events: { t: number; kind: string; text: string; wall?: number }[];
  sections: {
    corridors: Chart[];
    commanded: Chart[];
    approach: Chart[];
    docking: Chart[];
    telemetry: Chart[];
    where: Chart[];
    perf: Chart[];
  };
  /** every numeric path the samples took (state.*, tel.*, perf.*, …), its count and range */
  channels: { path: string; group: string; n: number; min: number; max: number; flat: boolean }[];
  timeline: Timeline;
  hub: { t: number; title: string; phase: string; next: string | null; rows: [string, string, string?][]; say: string | null }[];
  quality: Record<string, number | null>;
  shots: { name: string; url: string }[];
  raw: { name: string; url: string }[];
  // biome-ignore lint/suspicious/noExplicitAny: the first and last samples
  first: Record<string, any> | null;
  // biome-ignore lint/suspicious/noExplicitAny: the first and last samples
  last: Record<string, any> | null;
}
interface ReportCtx {
  name?: string;
  status?: string;
  file?: string;
  run?: string;
}

// (a run's recorded tests: fetched once a run, matched to the log's tests in order)
const runReports = new Map<string, { root: string | null; files: Record<string, { k: number; dir: string }[]> } | "loading">();
function testReportDir(runId: string, f: FileResult, t: TestResult): string | null {
  const got = runReports.get(runId);
  if (!got) {
    runReports.set(runId, "loading");
    api<{ root: string | null; files: Record<string, { k: number; dir: string }[]> }>(`/api/runs/${encodeURIComponent(runId)}/reports`)
      .then((r) => {
        runReports.set(runId, r);
        schedule();
      })
      .catch(() => runReports.delete(runId));
    return null;
  }
  if (got === "loading" || !got.root) return null;
  const base = f.file.replace(/^.*\//, "");
  const dirs = got.files[base];
  if (!dirs) return null;
  // (the tests whose hooks ran — not the skipped, not a failed setup's "(unnamed)" — in the log's order)
  const ran = f.tests.filter((x) => x.status !== "skip" && x.status !== "todo" && !/\(unnamed\)$/.test(x.name));
  const k = ran.indexOf(t) + 1;
  return dirs.find((d) => d.k === k)?.dir ?? null;
}

const reportHref = (dir: string, c: ReportCtx = {}) =>
  `#report/${[dir, c.name ?? "", c.status ?? "", c.file ?? "", c.run ?? ""].map(encodeURIComponent).join("|")}`;
const reportArgs = (): [string, ReportCtx] => {
  const raw = location.hash.slice(1).split("/").slice(1).join("/");
  const [dir, name, status, file, run] = raw.split("|").map((x) => decodeURIComponent(x ?? ""));
  return [dir ?? "", { name: name || undefined, status: status || undefined, file: file || undefined, run: run || undefined }];
};

const reportCache = new Map<string, Report>();
let testTimesCache: Record<string, { ms: number; at: number; status: string; where: string; run: string }[]> | null = null;
let evFilter = "";

function zoomChart(c: Chart) {
  showModal(c.title, chartEl(c, { big: true }));
}
const chartGrid = (cs: Chart[]) =>
  h(
    "div",
    { class: "vgrid" },
    cs.map((c) => chartEl(c, { onZoom: zoomChart })),
  );

// ------------------------------------------------------------------------------------------- the explorer

const PRESETS: [string, RegExp][] = [
  ["Attitude", /^tel\.attitude\./],
  ["Air", /^tel\.air\.(heightM|airspeedMs|mach|qPa|heatWm2|g|shieldK|hullK)$/],
  ["Controls", /^tel\.controls\./],
  ["Autopilot", /^tel\.autopilot\./],
  ["Entry", /^tel\.entry\./],
  ["Approach", /^tel\.approach\./],
  ["Orbit", /^state\.status\.orbit\.|^orbit\./],
  ["Machine", /^perf\.(loopFps|renderFps|gpuFrameMs|gpuPassesMs|worstLoopMs|renderScale)$|^heapMB$/],
  ["Sound", /^audio\./],
];
const EX = {
  sel: ((): string[] => {
    try {
      return JSON.parse(localStorageGet("dash.explore") ?? "[]");
    } catch {
      return [];
    }
  })(),
  q: "",
  hideFlat: true,
  overlay: false,
  open: new Set<string>(),
  data: new Map<string, { xLabel: string; pts: Pt[] }>(),
  asked: new Set<string>(),
};
const saveSel = () => localStorageSet("dash.explore", JSON.stringify(EX.sel));
function toggleChannel(p: string) {
  EX.sel = EX.sel.includes(p) ? EX.sel.filter((x) => x !== p) : [...EX.sel, p].slice(-24);
  saveSel();
  paint(true);
}

/** Every channel the samples took: a searchable list by group, any of them charted — alone or overlaid. */
function explorer(dir: string, rep: Report) {
  const q = EX.q.toLowerCase();
  const have = new Set(rep.channels.map((c) => c.path));
  const sel = EX.sel.filter((p) => have.has(p));
  // (the selected channels' series, fetched once a flight)
  const missing = sel.filter((p) => !EX.data.has(`${dir}|${p}`) && !EX.asked.has(`${dir}|${p}`));
  if (missing.length) {
    for (const p of missing) EX.asked.add(`${dir}|${p}`);
    api<{ xLabel: string; series: { path: string; pts: Pt[] }[] }>(
      `/api/report/series?dir=${encodeURIComponent(dir)}&${missing.map((p) => `p=${encodeURIComponent(p)}`).join("&")}`,
    )
      .then((r) => {
        for (const s of r.series) EX.data.set(`${dir}|${s.path}`, { xLabel: r.xLabel, pts: s.pts });
        paint(true);
      })
      .catch((e) => toast(String(e), "bad"));
  }
  const shown = rep.channels.filter((c) => (!EX.hideFlat || !c.flat) && (!q || c.path.toLowerCase().includes(q)));
  const groups = new Map<string, typeof shown>();
  for (const c of shown) groups.set(c.group, [...(groups.get(c.group) ?? []), c]);
  const ready = sel.map((p) => ({ p, d: EX.data.get(`${dir}|${p}`) })).filter((x) => x.d);
  const short = (p: string) => p.split(".").slice(-2).join(".");
  const charts: Chart[] = !ready.length
    ? []
    : EX.overlay
      ? [
          {
            title: ready.map((x) => short(x.p)).join(" · "),
            unit: "overlaid",
            xLabel: ready[0]!.d!.xLabel,
            series: ready.slice(0, 6).map((x, i) => ({ name: short(x.p), pts: x.d!.pts, slot: (i + 1) as 1 | 2 | 3 | 4 | 5 | 6 })),
          },
        ]
      : ready.map((x) => ({ title: x.p, unit: "", xLabel: x.d!.xLabel, series: [{ name: short(x.p), pts: x.d!.pts }] }));
  const flag = (label: string, on: boolean, set: (v: boolean) => void) =>
    h(
      "label",
      { class: "check" },
      h("input", {
        type: "checkbox",
        checked: on,
        onchange: (e: Event) => {
          set((e.target as HTMLInputElement).checked);
          paint(true);
        },
      }),
      label,
    );
  return h(
    "div",
    { class: "section" },
    h(
      "h2",
      {},
      "Every channel",
      h(
        "small",
        {},
        ` — ${rep.channels.length} figures recorded at every sample (the game's state and telemetry, the machine): pick any to chart it`,
      ),
    ),
    h(
      "div",
      { class: "explorer" },
      h(
        "div",
        { class: "card exlist" },
        h("input", {
          class: "input",
          placeholder: "Search a channel: mach, bank, gpu…",
          value: EX.q,
          id: "exq",
          oninput: (e: Event) => {
            EX.q = (e.target as HTMLInputElement).value;
            paint(true);
            const i = $("#exq") as HTMLInputElement;
            i.focus();
            i.setSelectionRange(i.value.length, i.value.length);
          },
        }),
        h(
          "div",
          { class: "row", style: { gap: "4px", margin: "8px 0" } },
          PRESETS.filter(([, re]) => rep.channels.some((c) => re.test(c.path) && !c.flat)).map(([name, re]) =>
            h(
              "button",
              {
                class: "badge",
                style: { cursor: "pointer" },
                onclick: () => {
                  EX.sel = rep.channels
                    .filter((c) => re.test(c.path) && !c.flat)
                    .map((c) => c.path)
                    .slice(0, 12);
                  saveSel();
                  paint(true);
                },
              },
              name,
            ),
          ),
          sel.length
            ? h(
                "button",
                {
                  class: "badge warn",
                  style: { cursor: "pointer" },
                  onclick: () => {
                    EX.sel = [];
                    saveSel();
                    paint(true);
                  },
                },
                "clear",
              )
            : null,
        ),
        h(
          "div",
          { class: "row", style: { gap: "12px", marginBottom: "6px" } },
          flag("hide constants", EX.hideFlat, (v) => (EX.hideFlat = v)),
          flag("overlay (6 at most)", EX.overlay, (v) => (EX.overlay = v)),
        ),
        h(
          "div",
          { class: "exgroups" },
          [...groups].map(([g, cs]) => {
            const open = EX.open.has(g) || !!q || cs.some((c) => sel.includes(c.path));
            return h(
              "div",
              { class: "exg", "data-key": g },
              h(
                "div",
                {
                  class: "exgh",
                  onclick: () => {
                    EX.open.has(g) ? EX.open.delete(g) : EX.open.add(g);
                    paint(true);
                  },
                },
                h("span", { class: "faint" }, open ? "▾" : "▸"),
                h("b", {}, g),
                h("span", { class: "faint" }, String(cs.length)),
              ),
              open
                ? cs.map((c) =>
                    h(
                      "label",
                      { class: `exi ${sel.includes(c.path) ? "on" : ""}`, title: c.path },
                      h("input", { type: "checkbox", checked: sel.includes(c.path), onchange: () => toggleChannel(c.path) }),
                      h("span", { class: "mono" }, c.path.slice(g.length + 1) || c.path),
                      h("span", { class: "faint" }, c.flat ? fmt(c.min) : `${fmt(c.min)} … ${fmt(c.max)}`),
                    ),
                  )
                : null,
            );
          }),
        ),
      ),
      h(
        "div",
        {},
        !sel.length
          ? h(
              "div",
              { class: "card empty" },
              "Pick channels on the left, or a preset: each is charted on the flight's time axis, linked to every other chart.",
            )
          : !charts.length
            ? h("div", { class: "card empty" }, h("span", { class: "spinner" }), " Reading the channels…")
            : chartGrid(charts),
      ),
    ),
  );
}

let reportShown = "";
function reportPage() {
  const [dir, ctx] = reportArgs();
  // (another flight: its charts start whole, not zoomed where the last one was)
  if (dir !== reportShown) {
    reportShown = dir;
    clearZooms();
  }
  const rep = reportCache.get(dir);
  if (!rep) {
    api<Report>(`/api/report?dir=${encodeURIComponent(dir)}`)
      .then((r) => {
        reportCache.set(dir, r);
        paint(true);
      })
      .catch((e) => toast(String(e), "bad"));
    if (!testTimesCache)
      api<NonNullable<typeof testTimesCache>>("/api/test-times").then((t) => {
        testTimesCache = t;
        if (view() === "report") paint(true);
      });
    return h("div", { class: "page" }, h("div", { class: "empty" }, h("span", { class: "spinner" }), " Reading the flight…"));
  }
  if (!S.files) load.files().then(() => paint(true));
  const sum = rep.summary;
  const isScenario = rep.kind === "scenario";
  const file = (ctx.file ?? sum.file ?? "").replace(/^.*\//, "");
  const fi = S.files?.find((f) => f.file === file);
  const title = isScenario ? (sum.title ?? sum.id) : (ctx.name ?? `${file} · test ${sum.k ?? ""}`);
  const status = isScenario ? String(sum.verdict ?? "?").toLowerCase() : (ctx.status ?? "");
  const ok = status === "pass";
  // (the estimate: this test's past durations, the median; a scenario's own estimate)
  const past = !isScenario && file && ctx.name ? (testTimesCache?.[`${file}::${ctx.name}`] ?? []) : [];
  const done = past.filter((p) => !ctx.run || p.run !== ctx.run).map((p) => p.ms / 1000);
  const est = isScenario
    ? (rep.scenario?.minutes ?? 0) * 60
    : done.length
      ? [...done].sort((a, b) => a - b)[Math.floor(done.length / 2)]!
      : null;
  const took = sum.wallS ?? null;
  const delta = est && took ? Math.round(((took - est) / est) * 100) : null;
  const fpsV = rep.fps.map((f) => f.fps);
  const fs =
    sum.fps ?? (fpsV.length ? { median: [...fpsV].sort((a, b) => a - b)[Math.floor(fpsV.length / 2)], min: Math.min(...fpsV) } : null);
  const errors = rep.events.filter((e) => e.kind === "page-error");
  const err = ctx.run && detailCache?.id === ctx.run ? findError(ctx) : null;
  const commanded = [...rep.sections.corridors, ...rep.sections.commanded, ...rep.sections.approach, ...rep.sections.docking];
  const fpsCharts: Chart[] = rep.fps.length
    ? [
        {
          title: "Frame rate",
          unit: "fps",
          xLabel: "test time [s]",
          series: [{ name: "fps", pts: rep.fps.map((f) => [f.wall / 1000, f.fps] as Pt) }],
        },
        {
          title: "Worst frame each second",
          unit: "ms",
          xLabel: "test time [s]",
          series: [{ name: "frame", pts: rep.fps.map((f) => [f.wall / 1000, f.worstMs] as Pt), slot: 2 }],
        },
      ]
    : [];
  const kinds = [...new Set(rep.events.map((e) => e.kind.split(":")[0]!))];
  const evs = rep.events.filter((e) => !evFilter || e.kind.startsWith(evFilter));
  const q = Object.entries(rep.quality).filter(([, v]) => v !== null && v !== undefined);
  const metrics = Object.entries(sum.metrics ?? {}).filter(([k]) => !k.startsWith("q_"));
  return h(
    "div",
    { class: "page" },
    h(
      "div",
      { class: "head" },
      h("button", { class: "btn ghost", onclick: () => history.back() }, "←"),
      h(
        "div",
        {},
        h("h1", {}, title),
        h(
          "div",
          { class: "sub mono" },
          isScenario
            ? `${sum.id} · ${sum.machine ?? ""} · attempt ${sum.attempt ?? 1}`
            : `${file} · test ${sum.k} · ${sum.host ?? ""}${sum.start ? ` · ${when(sum.start)}` : ""}`,
        ),
      ),
      h("span", { class: "grow" }),
      status
        ? h(
            "span",
            { class: `badge ${ok ? "ok" : status === "fail" ? "bad" : "warn"}` },
            ok ? "✓ passed" : status === "fail" ? "✗ failed" : status,
          )
        : null,
      ...rep.raw.map((r) => h("a", { class: "btn sm", href: r.url, target: "_blank", title: "the raw record" }, r.name)),
    ),
    h(
      "div",
      { class: "grid g4", style: { marginBottom: "16px" } },
      kpi(
        took !== null ? dur(took) : "—",
        est ? `took · estimate ${dur(est)}${delta !== null ? ` (${delta > 0 ? "+" : ""}${delta} %)` : ""}` : "took · no estimate yet",
        delta !== null && delta > 50 ? "warn" : "",
      ),
      kpi(
        fs ? `${fs.median} fps` : "—",
        fs ? `median · p5 ${fs.p5 ?? "—"} · min ${fs.min}` : "frame rate not recorded",
        fs && fs.median < 30 ? "warn" : "",
      ),
      kpi(String(rep.samples), rep.sim ? `samples · ${dur(rep.sim.t1 - rep.sim.t0)} of simulated time` : "samples"),
      kpi(
        String(errors.length),
        `page errors · ${rep.events.filter((e) => e.kind === "pilot").length} pilot messages · ${rep.events.filter((e) => e.kind === "phase").length} moments`,
        errors.length ? "bad" : "ok",
      ),
    ),
    heatReport(dir, sum),
    // (the flight replayed: each craft's track in 3D, the slider, the readings, the events — ui/replay.ts)
    rep.samples ? replayHolder(dir) : null,
    h(
      "div",
      { class: "grid g2", style: { marginBottom: "16px" } },
      h(
        "div",
        { class: "card" },
        h("h3", {}, "What it tests"),
        isScenario
          ? h(
              "div",
              {},
              h("div", {}, sum.title),
              h(
                "div",
                { class: "row", style: { marginTop: "8px" } },
                (sum.tags ?? []).map((t: string) => h("span", { class: "badge" }, t)),
              ),
              h("div", { class: "muted", style: { marginTop: "8px" } }, `Verdict: ${sum.why ?? ""}`),
            )
          : h(
              "div",
              { class: "col", style: { gap: "6px" } },
              ctx.name
                ? h(
                    "div",
                    {},
                    h("b", {}, ctx.name.split(" > ").slice(-1)[0]),
                    h("div", { class: "faint" }, ctx.name.split(" > ").slice(0, -1).join(" › ")),
                  )
                : null,
              fi ? h("div", { class: "muted" }, fi.what || fi.comment) : null,
              fi?.scenes ? h("div", { class: "faint" }, `Scene: ${fi.scenes}`) : null,
              fi?.comment && fi.what
                ? h(
                    "details",
                    {},
                    h("summary", { class: "faint", style: { cursor: "pointer" } }, "the file's own words"),
                    h("div", { class: "muted pre-wrap" }, fi.comment),
                  )
                : null,
            ),
      ),
      h(
        "div",
        { class: "card" },
        h("h3", {}, "Where it ended"),
        rep.last
          ? kv(
              "Status",
              String(rep.last.label ?? "—"),
              "Autopilot",
              `${rep.last.auto ?? "none"}${rep.last.assist ? " (assisted)" : ""} · hold ${rep.last.hold ?? "none"}`,
              "Height · speed",
              `${rep.last.alt !== null && rep.last.alt !== undefined ? `${fmt(rep.last.alt)} km` : "—"} · ${rep.last.v !== null && rep.last.v !== undefined ? `${fmt(rep.last.v)} m/s` : "—"}`,
              "Orbit",
              rep.last.orbit ? `${fmt(rep.last.orbit.pe)} × ${fmt(rep.last.orbit.ap)} km, ${fmt(rep.last.orbit.inc)}°` : "—",
              "Hub",
              rep.last.hub ? `${rep.last.hub.title} — ${rep.last.hub.phase ?? ""}` : "—",
              "Landed · docked",
              `${rep.last.landed ? `on ${rep.last.landedOn}` : "no"} · ${rep.last.docked ? "yes" : "no"}`,
            )
          : h("div", { class: "faint" }, "No sample: this test drove no page (or its telemetry was off)."),
      ),
    ),
    rep.timeline?.rows.length
      ? h(
          "div",
          { class: "section" },
          h(
            "h2",
            {},
            "What it was doing",
            h("small", {}, " — drag across the bands or any chart to zoom them all; double-click to see the whole flight"),
          ),
          h("div", { class: "tlwrap" }, timelineEl(rep.timeline)),
        )
      : null,
    err
      ? h(
          "div",
          { class: "card", style: { marginBottom: "16px", borderColor: "var(--bad)" } },
          h("h3", {}, h("span", { class: "bad-t" }, "✗"), "The failure"),
          h("div", { class: "err" }, err),
        )
      : null,
    commanded.length
      ? h(
          "div",
          { class: "section" },
          h(
            "h2",
            {},
            "Commanded against flown",
            h("small", {}, " — the assistants' corridors and optimum, the guidance's aims, and what was flown"),
          ),
          chartGrid(commanded),
        )
      : rep.samples
        ? h(
            "div",
            { class: "card faint", style: { marginBottom: "16px" } },
            "No guidance in this test: no assistant's corridor, no commanded bank, slope or docking axis was recorded.",
          )
        : null,
    rep.hub.length
      ? h(
          "div",
          { class: "section" },
          h(
            "h2",
            {},
            "The hub's card, as it changed",
            h("small", {}, ` — ${rep.hub.length} states: each figure as the pilot read it, its warning colour`),
          ),
          h(
            "div",
            { class: "card", style: { padding: "6px 10px", maxHeight: "420px", overflow: "auto" } },
            h(
              "table",
              { class: "t" },
              h("thead", {}, h("tr", {}, h("th", {}, "t"), h("th", {}, "Card"), h("th", {}, "Figures"), h("th", {}, "Says"))),
              h(
                "tbody",
                {},
                rep.hub.map((c) =>
                  h(
                    "tr",
                    {},
                    h("td", { class: "mono faint", style: { whiteSpace: "nowrap" } }, rep.sim ? `+${dur(c.t - rep.sim.t0)}` : ""),
                    h(
                      "td",
                      {},
                      h("b", {}, c.title),
                      h("div", { class: "faint" }, c.phase ?? ""),
                      c.next ? h("div", { class: "faint" }, `next: ${c.next}`) : null,
                    ),
                    h(
                      "td",
                      {},
                      (c.rows ?? []).map((r) =>
                        h(
                          "span",
                          { class: `hubrow ${r[2] === "bad" ? "bad-t" : r[2] === "warn" ? "warn-t" : ""}` },
                          h("span", { class: "faint" }, `${r[0]} `),
                          String(r[1] ?? ""),
                        ),
                      ),
                    ),
                    h("td", { class: "muted" }, c.say ?? ""),
                  ),
                ),
              ),
            ),
          ),
        )
      : null,
    q.length || metrics.length
      ? h(
          "div",
          { class: "section" },
          h("h2", {}, "Measures", h("small", {}, " — how hard, how calm, how long in the corridor, what was spent")),
          h(
            "div",
            { class: "card" },
            h(
              "div",
              { class: "measures" },
              [...metrics, ...q].map(([k, v]) =>
                h(
                  "div",
                  { class: "m" },
                  h("span", { class: "faint" }, k.replace(/^q_/, "")),
                  h("b", {}, typeof v === "number" ? fmt(v) : JSON.stringify(v)),
                ),
              ),
            ),
          ),
        )
      : null,
    rep.sections.where?.length ? h("div", { class: "section" }, h("h2", {}, "Where it went"), chartGrid(rep.sections.where)) : null,
    fpsCharts.length || rep.sections.perf?.length
      ? h(
          "div",
          { class: "section" },
          h("h2", {}, "The machine", h("small", {}, " — frame rate, the GPU's frame, the worst loop, the render's scale, the heap")),
          chartGrid([...fpsCharts, ...(rep.sections.perf ?? [])]),
        )
      : null,
    rep.sections.telemetry.length ? h("div", { class: "section" }, h("h2", {}, "Telemetry"), chartGrid(rep.sections.telemetry)) : null,
    rep.channels?.length ? explorer(dir, rep) : null,
    rep.shots.length
      ? h(
          "div",
          { class: "section" },
          h("h2", {}, "Pictures"),
          shotsGrid(
            rep.shots.map((s) => ({
              url: s.url,
              root: "",
              run: title,
              name: s.name,
              path: s.url.slice(7),
              mtime: sum.end ?? Date.now(),
              size: 0,
            })),
          ),
        )
      : null,
    rep.events.length
      ? h(
          "div",
          { class: "section" },
          h(
            "h2",
            {},
            "Events",
            h(
              "span",
              { class: "row", style: { display: "inline-flex", marginLeft: "12px", gap: "4px" } },
              ["", ...kinds].map((k) =>
                h(
                  "button",
                  {
                    class: `badge ${evFilter === k ? "acc" : ""}`,
                    style: { cursor: "pointer" },
                    onclick: () => {
                      evFilter = k;
                      paint(true);
                    },
                  },
                  k || "all",
                ),
              ),
            ),
          ),
          h(
            "div",
            { class: "log", style: { maxHeight: "420px" } },
            evs.map((e) =>
              h(
                "div",
                { class: e.kind === "page-error" ? "f" : e.kind === "phase" ? "h" : e.kind === "pilot" ? "p" : "" },
                `${e.wall !== undefined ? `${(e.wall / 1000).toFixed(1).padStart(6)} s  ` : ""}${e.kind.padEnd(12)} ${e.text}`,
              ),
            ),
          ),
        )
      : null,
  );
}

function findError(ctx: ReportCtx) {
  const d = detailCache?.d;
  const f = d?.parsed?.files.find((x) => x.file.replace(/^.*\//, "") === (ctx.file ?? "").replace(/^.*\//, ""));
  return f?.tests.find((t) => t.name === ctx.name)?.error ?? null;
}

// ------------------------------------------------------------------------------------------- the flight lab

interface Scenario {
  id: string;
  title: string;
  tags: string[];
  minutes: number;
  runs: { verdict: string; why: string; wallS: number; at: number; dir: string; machine: string }[];
}
interface Campaign {
  id: string;
  dir: string;
  machine: string;
  at: number;
  rows: { id: string; title: string; verdict: string; why: string; wallS: number; machine?: string; tags: string[] }[];
  notes: string[];
  complete: boolean;
}
const FL = {
  scenarios: null as Scenario[] | null,
  campaigns: null as Campaign[] | null,
  pick: new Set<string>(),
  where: "both" as "here" | "mini" | "both",
  tags: new Set<string>(),
  q: "",
  retries: 0,
  over: 3,
  /** real time (the page's own loop) or the accelerated sim (fixed steps, the default) */
  realtime: false,
  /** real time filmed by the director (its shots cut on the flight's events, the film recorded) */
  cinema: true,
  evalOut: "" as string,
};
const vClass = (v: string) => (v === "PASS" ? "ok" : v === "FAIL" ? "bad" : "warn");

function liveCampaigns() {
  const out: {
    where: "here" | "mini";
    c: Mac["campaigns"][number] & { port?: number; since?: number; status?: Record<string, unknown> | null };
  }[] = [];
  for (const c of S.lab.here?.campaigns ?? []) out.push({ where: "here", c });
  for (const c of S.lab.mini?.campaigns ?? []) out.push({ where: "mini", c });
  return out;
}

async function ctl(where: "here" | "mini", port: number, verb: string, body?: string) {
  try {
    const r = await api<Record<string, unknown>>("/api/flight/ctl", { where, port, verb, body });
    if (verb === "shot" && typeof r.url === "string")
      openLightbox([{ url: r.url, root: "", run: "flight", name: "now", path: r.url, mtime: Date.now(), size: 0 }], 0);
    else if (verb === "eval") {
      FL.evalOut = JSON.stringify(r.value ?? r.error ?? r, null, 2);
      paint(true);
    } else toast(`${verb}: ${JSON.stringify(r).slice(0, 120)}`, "ok");
  } catch (e) {
    toast(String(e), "bad");
  }
}

function campaignCard(where: "here" | "mini", c: ReturnType<typeof liveCampaigns>[number]["c"]) {
  // biome-ignore lint/suspicious/noExplicitAny: the campaign's /status as lab-monitor relays it
  const st = (c.status ?? {}) as any;
  const T = st.T ?? {};
  const port = (c as { port?: number }).port ?? 0;
  const btn = (label: string, verb: string, cls = "") =>
    h("button", { class: `btn sm ${cls}`, onclick: () => ctl(where, port, verb) }, label);
  return h(
    "div",
    { class: "card", style: { marginBottom: "16px", borderColor: "var(--accent)" } },
    h(
      "div",
      { class: "row", style: { marginBottom: "10px" } },
      h("span", { class: "dot run" }),
      h("b", {}, st.scenario?.id ?? "between scenarios"),
      h("span", { class: "badge" }, where === "mini" ? "kerr-mini" : "this Mac"),
      h("span", { class: `badge ${st.control === "run" ? "ok" : "warn"}` }, st.control ?? "?"),
      h(
        "span",
        { class: "faint" },
        `${st.scenario ? `${dur(st.scenario.wallS)} in · ` : ""}${(st.done ?? []).length} done · ${st.left ?? "?"} left`,
      ),
      h("span", { class: "grow" }),
      btn("⏸ Pause", "pause"),
      btn("▶ Resume", "resume"),
      btn("⏭ Skip", "skip"),
      btn("■ Abort", "abort", "danger"),
      btn("📷 Shot", "shot"),
    ),
    // (the flight under way in 3D, live — each craft's track, the slider at its latest moment: ui/replay.ts)
    port ? liveReplayHolder(where, port) : null,
    h(
      "div",
      { class: "grid g4", style: { marginBottom: "10px" } },
      kpi(T.label ?? "—", "status"),
      kpi(typeof T.alt === "number" ? `${fmt(T.alt)} km` : "—", "height"),
      kpi(typeof T.v === "number" ? `${fmt(T.v)} m/s` : "—", "speed"),
      kpi(T.auto ?? "none", `autopilot${T.assist ? " (assisted)" : ""} · hold ${T.hold ?? "none"}`),
    ),
    T.hub
      ? h(
          "div",
          { class: "card", style: { boxShadow: "none", marginBottom: "10px" } },
          h(
            "div",
            { class: "row" },
            h("b", {}, T.hub.title),
            h("span", { class: "faint" }, T.hub.phase ?? ""),
            T.hub.next ? h("span", { class: "faint" }, `→ ${T.hub.next}`) : null,
          ),
          h(
            "div",
            { class: "measures", style: { marginTop: "6px" } },
            (T.hub.rows ?? []).map((r: [string, string, string?]) =>
              h(
                "div",
                { class: "m" },
                h("span", { class: "faint" }, r[0]),
                h("b", { class: r[2] === "bad" ? "bad-t" : r[2] === "warn" ? "warn-t" : "" }, String(r[1])),
              ),
            ),
          ),
          T.hub.say ? h("div", { class: "muted", style: { marginTop: "6px" } }, T.hub.say) : null,
        )
      : null,
    h(
      "div",
      { class: "grid g2" },
      h(
        "div",
        { class: "log", style: { maxHeight: "180px" } },
        (st.events ?? []).map((e: string) => h("div", {}, e)),
      ),
      h(
        "div",
        { class: "col" },
        h(
          "div",
          { class: "row" },
          h("input", { class: "input grow", placeholder: "A note in the report…", id: `note-${where}` }),
          h(
            "button",
            {
              class: "btn sm",
              onclick: () => {
                const i = $(`#note-${where}`) as HTMLInputElement;
                if (i.value) ctl(where, port, "note", i.value).then(() => (i.value = ""));
              },
            },
            "Note",
          ),
        ),
        h(
          "div",
          { class: "row" },
          h("input", { class: "input grow mono", placeholder: "Page code, e.g. __bh.game.status()", id: `eval-${where}` }),
          h(
            "button",
            {
              class: "btn sm",
              onclick: () => {
                const i = $(`#eval-${where}`) as HTMLInputElement;
                if (i.value) ctl(where, port, "eval", i.value);
              },
            },
            "Eval",
          ),
        ),
        FL.evalOut ? h("div", { class: "log", style: { maxHeight: "140px" } }, FL.evalOut) : null,
        (st.done ?? []).length
          ? h("div", { class: "faint", style: { fontSize: "12px" } }, (st.done as string[]).slice(-6).join(" · "))
          : null,
      ),
    ),
  );
}

function flightPage() {
  if (!FL.scenarios) api<Scenario[]>("/api/flight/scenarios").then((s) => ((FL.scenarios = s), schedule()));
  if (!FL.campaigns) api<Campaign[]>("/api/flight/campaigns").then((c) => ((FL.campaigns = c), schedule()));
  const live = liveCampaigns();
  const all = FL.scenarios ?? [];
  const tags = [...new Set(all.flatMap((s) => s.tags))].sort();
  const q = FL.q.toLowerCase();
  const shown = all.filter(
    (s) => (!q || `${s.id} ${s.title}`.toLowerCase().includes(q)) && (!FL.tags.size || s.tags.some((t) => FL.tags.has(t))),
  );
  const sel = all.filter((s) => FL.pick.has(s.id));
  const target = sel.length ? sel : shown;
  const mins = target.reduce((a, s) => a + s.minutes, 0);
  const launch = async () => {
    try {
      const runs = await api<Run[]>("/api/flight/run", {
        where: FL.where,
        ids: sel.length ? sel.map((s) => s.id) : shown.length < all.length ? shown.map((s) => s.id) : undefined,
        retries: FL.retries || undefined,
        over: FL.over,
        realtime: FL.realtime || undefined,
        noCinema: FL.realtime && !FL.cinema ? true : undefined,
      });
      for (const r of runs) liveOf(r);
      toast(`Flight lab started: ${runs.map((r) => r.where).join(" + ")}`, "ok");
      location.hash = `live/${runs[0]!.id}`;
    } catch (e) {
      toast(String(e), "bad");
    }
  };
  const groups = new Map<string, Scenario[]>();
  for (const s of shown) groups.set(s.tags[0] ?? "other", [...(groups.get(s.tags[0] ?? "other") ?? []), s]);
  return h(
    "div",
    { class: "page" },
    h(
      "div",
      { class: "head" },
      h(
        "div",
        {},
        h("h1", {}, "Flight lab"),
        h(
          "div",
          { class: "sub" },
          `${all.length} scenarios flown in the real app, judged, scored — their telemetry, corridors and reports`,
        ),
      ),
      h("span", { class: "grow" }),
      h("input", {
        class: "input",
        placeholder: "Filter scenarios…",
        value: FL.q,
        id: "flq",
        style: { width: "260px" },
        oninput: (e: Event) => {
          FL.q = (e.target as HTMLInputElement).value;
          paint(false);
        },
      }),
    ),
    live.length
      ? h(
          "div",
          {},
          h("h2", { class: "sec" }, "In flight now"),
          live.map((l) => campaignCard(l.where, l.c)),
        )
      : null,
    h(
      "div",
      { class: "row", style: { marginBottom: "12px", gap: "6px" } },
      h("span", { class: "muted" }, "Tags:"),
      tags.map((t) =>
        h(
          "button",
          {
            class: `badge ${FL.tags.has(t) ? "acc" : ""}`,
            style: { cursor: "pointer" },
            onclick: () => {
              FL.tags.has(t) ? FL.tags.delete(t) : FL.tags.add(t);
              paint(false);
            },
          },
          t,
        ),
      ),
    ),
    h(
      "div",
      { class: "picker" },
      h(
        "div",
        { class: "card", style: { padding: "10px" } },
        !FL.scenarios ? h("div", { class: "empty" }, h("span", { class: "spinner" })) : null,
        [...groups].map(([g, ss]) =>
          h(
            "div",
            { class: "group" },
            h(
              "div",
              {
                class: "gh",
                onclick: () => {
                  const allIn = ss.every((s) => FL.pick.has(s.id));
                  for (const s of ss) allIn ? FL.pick.delete(s.id) : FL.pick.add(s.id);
                  paint(false);
                },
              },
              g,
              h("span", { class: "faint" }, String(ss.length)),
            ),
            ss.map((s) => {
              const last = s.runs[0];
              const toggle = () => {
                FL.pick.has(s.id) ? FL.pick.delete(s.id) : FL.pick.add(s.id);
                paint(false);
              };
              return h(
                "div",
                { class: `file ${FL.pick.has(s.id) ? "sel" : ""}`, onclick: toggle, title: s.title, "data-key": s.id },
                h("input", { type: "checkbox", checked: FL.pick.has(s.id), onclick: (e: Event) => e.stopPropagation(), onchange: toggle }),
                h("span", {
                  class: `dot ${last ? vClass(last.verdict) : ""}`,
                  title: last ? `${last.verdict} — ${last.why}` : "never flown",
                }),
                h("span", { class: "n" }, s.id),
                h("span", { class: "w" }, s.title),
                h(
                  "span",
                  { class: "row", style: { gap: "3px" } },
                  s.runs.slice(0, 6).map((r) =>
                    h("a", {
                      class: `dot ${vClass(r.verdict)}`,
                      style: { boxShadow: "none" },
                      href: reportHref(r.dir),
                      title: `${r.verdict} ${when(r.at)} on ${r.machine} — ${r.why}`,
                      onclick: (e: Event) => e.stopPropagation(),
                    }),
                  ),
                ),
                h("span", { class: "s" }, `~${s.minutes} min`),
              );
            }),
          ),
        ),
      ),
      h(
        "div",
        { class: "card launch" },
        h("h3", {}, "Fly"),
        h(
          "div",
          { class: "total" },
          sel.length
            ? `${sel.length} scenario${sel.length > 1 ? "s" : ""}`
            : shown.length < all.length
              ? `${shown.length} shown`
              : `All ${all.length}`,
        ),
        h("div", { class: "muted" }, `≈ ${mins} min of flight${FL.where === "both" ? ` — ≈ ${Math.ceil(mins / 2)} min on two Macs` : ""}`),
        h(
          "div",
          { class: "opt" },
          h("label", { class: "l" }, "Where"),
          h(
            "div",
            { class: "seg" },
            (["both", "here", "mini"] as const).map((w) =>
              h(
                "button",
                {
                  class: FL.where === w ? "on" : "",
                  onclick: () => {
                    FL.where = w;
                    paint(false);
                  },
                },
                w === "both" ? "Both Macs" : w === "here" ? "This Mac" : "kerr-mini",
              ),
            ),
          ),
          h(
            "div",
            { class: "faint", style: { fontSize: "12px" } },
            FL.where === "both"
              ? "Dealt by estimated time: half here (headless), half on the mini (full screen)."
              : macLine(FL.where === "here" ? S.lab.here : S.lab.mini),
          ),
        ),
        h(
          "div",
          { class: "opt" },
          h("label", { class: "l" }, "Options"),
          h(
            "label",
            { class: "check" },
            "Retries",
            h("input", {
              class: "input",
              type: "number",
              min: 0,
              max: 5,
              value: FL.retries,
              style: { width: "64px" },
              onchange: (e: Event) => (FL.retries = Number((e.target as HTMLInputElement).value)),
            }),
          ),
          h(
            "label",
            { class: "check" },
            "Stop a scenario past",
            h("input", {
              class: "input",
              type: "number",
              min: 1,
              max: 10,
              value: FL.over,
              style: { width: "64px" },
              onchange: (e: Event) => (FL.over = Number((e.target as HTMLInputElement).value)),
            }),
            "× its estimate",
          ),
        ),
        h(
          "div",
          { style: { marginTop: "18px" } },
          h(
            "button",
            { class: "btn primary", style: { width: "100%", justifyContent: "center", padding: "11px" }, onclick: launch },
            "✈ Fly the campaign",
          ),
        ),
      ),
    ),
    h("h2", { class: "sec" }, "Campaigns"),
    h(
      "div",
      { class: "card", style: { padding: "4px 8px" } },
      !FL.campaigns?.length
        ? h("div", { class: "empty" }, "No campaign yet.")
        : h(
            "table",
            { class: "t" },
            h(
              "thead",
              {},
              h(
                "tr",
                {},
                h("th", {}, "When"),
                h("th", {}, "Campaign"),
                h("th", {}, "Where"),
                h("th", { class: "num" }, "Pass"),
                h("th", { class: "num" }, "Fail"),
                h("th", { class: "num" }, "Other"),
              ),
            ),
            h(
              "tbody",
              {},
              FL.campaigns.map((c) => {
                const n = (v: string) => c.rows.filter((r) => r.verdict === v).length;
                return h(
                  "tr",
                  { class: "click", "data-key": c.dir, onclick: () => (location.hash = `campaign/${encodeURIComponent(c.dir)}`) },
                  h("td", { class: "muted", style: { whiteSpace: "nowrap" } }, when(c.at)),
                  h(
                    "td",
                    {},
                    h("span", { class: "mono" }, c.id),
                    c.complete ? null : h("span", { class: "badge warn", style: { marginLeft: "6px" } }, "cut short"),
                  ),
                  h("td", {}, h("span", { class: "badge" }, c.machine)),
                  h("td", { class: "num ok-t" }, n("PASS") || ""),
                  h("td", { class: "num bad-t" }, n("FAIL") || ""),
                  h("td", { class: "num warn-t" }, c.rows.length - n("PASS") - n("FAIL") || ""),
                );
              }),
            ),
          ),
    ),
  );
}

function campaignPage() {
  const dir = arg();
  if (!FL.campaigns) {
    api<Campaign[]>("/api/flight/campaigns").then((c) => ((FL.campaigns = c), paint(true)));
    return h("div", { class: "page" }, h("div", { class: "empty" }, h("span", { class: "spinner" })));
  }
  const c = FL.campaigns.find((x) => x.dir === dir);
  if (!c) return h("div", { class: "page" }, h("div", { class: "card empty" }, `No campaign at ${dir}.`));
  const n = (v: string) => c.rows.filter((r) => r.verdict === v).length;
  return h(
    "div",
    { class: "page" },
    h(
      "div",
      { class: "head" },
      h("a", { href: "#flight", class: "btn ghost" }, "←"),
      h("div", {}, h("h1", {}, `Campaign ${c.id}`), h("div", { class: "sub mono" }, c.dir)),
      h("span", { class: "grow" }),
      h("span", { class: "badge" }, c.machine),
      c.complete ? null : h("span", { class: "badge warn" }, "cut short"),
    ),
    h(
      "div",
      { class: "grid g4", style: { marginBottom: "16px" } },
      kpi(String(n("PASS")), "passed", "ok"),
      kpi(String(n("FAIL")), "failed", n("FAIL") ? "bad" : ""),
      kpi(String(c.rows.length - n("PASS") - n("FAIL")), "skipped or other"),
      kpi(dur(c.rows.reduce((a, r) => a + (r.wallS ?? 0), 0)), "of flight"),
    ),
    h(
      "div",
      { class: "card", style: { padding: "4px 8px" } },
      h(
        "table",
        { class: "t" },
        h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", {}, "Scenario"), h("th", {}, "Why"), h("th", { class: "num" }, "Time"))),
        h(
          "tbody",
          {},
          c.rows.map((r) =>
            h(
              "tr",
              { class: "click", onclick: () => (location.hash = reportHref(`${c.dir}/${r.id}`).slice(1)) },
              h("td", {}, h("span", { class: `badge ${vClass(r.verdict)}` }, r.verdict)),
              h("td", {}, h("b", {}, r.title), h("div", { class: "faint mono" }, r.id)),
              h("td", { class: "muted" }, r.why),
              h("td", { class: "num muted" }, dur(r.wallS)),
            ),
          ),
        ),
      ),
    ),
    c.notes.length
      ? h(
          "div",
          { class: "card", style: { marginTop: "16px" } },
          h("h3", {}, "Notes"),
          c.notes.map((x) => h("div", {}, x)),
        )
      : null,
  );
}

// ------------------------------------------------------------------------------------------- a test's heat

interface ThermalWindowS {
  host: string;
  n: number;
  pressure: Record<string, number>;
  worstPressure: string | null;
  gpuMHz: { min: number; median: number; max: number } | null;
  gpuOfMaxPct: { min: number; median: number } | null;
  gpuTempMaxC: number | null;
  cpuTempMaxC: number | null;
  gpuW: { median: number; max: number } | null;
  feed: boolean;
}

/** The machine's heat over a recorded test (its summary's `thermal`, docs/THERMAL.md), and its charts when the
 *  machine's history still holds that window (~6 h). Null for a test recorded without the thermal service. */
function heatReport(dir: string, sum: Record<string, unknown>) {
  const w = sum.thermal as ThermalWindowS | null | undefined;
  if (!w) return null;
  const host = String(sum.host ?? w.host ?? "");
  const where: "here" | "mini" | null = /mini/i.test(host) ? "mini" : host && S.meta.host && host.startsWith(S.meta.host) ? "here" : null;
  const t0 = Number(sum.start) || 0;
  const t1 = Number(sum.end) || 0;
  let series: ThermalSeries | null = null;
  if (where && t1 && Date.now() - t1 < 6 * 3600_000) {
    const key = `rep:${dir}`;
    const hit = MON.heat.get(key);
    if (!hit) {
      MON.heat.set(key, { at: 0, v: null, busy: true });
      // (a margin either side: the test in its context)
      const minutes = Math.max(2, Math.ceil((t1 - t0) / 60_000) + 4);
      api<ThermalSeries | null>(`/api/heat?where=${where}&minutes=${minutes}&to=${t1 + 120_000}`)
        .then((v) => MON.heat.set(key, { at: Date.now(), v }))
        .catch(() => MON.heat.set(key, { at: Date.now(), v: null }))
        .finally(() => view() === "report" && paint(true));
    } else series = hit.v;
  }
  const worst = pressureRank(w.worstPressure);
  const P = series?.points ?? [];
  const x = P.map((p) => p[0]);
  return h(
    "div",
    { class: "card", style: { marginBottom: "16px" } },
    h(
      "h3",
      {},
      "The machine's heat during the test",
      h("span", { class: "grow" }),
      h(
        "span",
        { class: "faint", style: { textTransform: "none", letterSpacing: 0 } },
        `${host} · ${w.n} samples${w.feed ? " · powermetrics" : ""}`,
      ),
    ),
    worst >= 1
      ? h(
          "div",
          { class: `alert ${worst >= 2 ? "bad" : "warn"}`, style: { marginBottom: "10px" } },
          "⚠",
          h("span", {}, `Run under ${w.worstPressure} pressure: its frame rates and timings may be throttled — compare them with care.`),
        )
      : null,
    h(
      "div",
      { class: "heat", style: { marginBottom: P.length > 1 ? "12px" : "0" } },
      h(
        "div",
        { class: "m" },
        h("span", { class: "k" }, "Pressure"),
        h(
          "span",
          { class: "row", style: { gap: "6px", flexWrap: "wrap" } },
          Object.entries(w.pressure).map(([k, n]) =>
            h("span", { class: "row", style: { gap: "4px" } }, pill(k), h("span", { class: "faint" }, `×${n}`)),
          ),
        ),
      ),
      h(
        "div",
        { class: "m" },
        h("span", { class: "k" }, "GPU clock min · median · max"),
        h("span", { class: "v" }, w.gpuMHz ? `${w.gpuMHz.min} · ${w.gpuMHz.median} · ${w.gpuMHz.max}` : "—", h("small", {}, " MHz")),
      ),
      h(
        "div",
        { class: "m" },
        h("span", { class: "k" }, "GPU clock, % of max (median)"),
        h("span", { class: "v" }, w.gpuOfMaxPct ? `${w.gpuOfMaxPct.median}` : "—", h("small", {}, " %")),
      ),
      h(
        "div",
        { class: "m" },
        h("span", { class: "k" }, "Hottest GPU · CPU"),
        h("span", { class: "v" }, `${w.gpuTempMaxC ?? "?"} · ${w.cpuTempMaxC ?? "?"}`, h("small", {}, " °C")),
      ),
      h(
        "div",
        { class: "m" },
        h("span", { class: "k" }, "GPU power median · max"),
        h("span", { class: "v" }, w.gpuW ? `${w.gpuW.median} · ${w.gpuW.max}` : "—", h("small", {}, " W")),
      ),
    ),
    P.length > 1
      ? h(
          "div",
          { class: "grid g2", style: { gap: "12px" } },
          lineChart({
            key: `rep:${dir}:clock`,
            title: "GPU · % of max (the test between the marks)",
            x,
            height: 110,
            yMin: 0,
            yMax: 100,
            bands: [
              ...levelBands(
                x,
                P.map((p) => p[1]),
                (l) => (l >= 1 ? PRESSURE_COLOR[l]! : null),
                (l) => PRESSURE_NAMES[l] ?? "?",
              ),
              { x0: t0, x1: t1, color: "var(--accent)", label: "the test" },
            ],
            series: [
              { name: "clock", slot: 1, values: P.map((p) => p[3]), unit: "%", area: true },
              { name: series?.feed ? "active" : "busy", slot: 6, values: P.map((p) => p[4]), unit: "%", dash: true },
            ],
          }),
          lineChart({
            key: `rep:${dir}:temp`,
            title: "Temperatures",
            x,
            height: 110,
            bands: [{ x0: t0, x1: t1, color: "var(--accent)", label: "the test" }],
            series: [
              { name: "GPU", slot: 2, values: P.map((p) => p[5]), unit: "°C", digits: 1 },
              { name: "CPU", slot: 4, values: P.map((p) => p[6]), unit: "°C", digits: 1 },
            ].filter((x) => x.values.some((v) => v !== null)),
          }),
        )
      : null,
  );
}

// ------------------------------------------------------------------------------------------- monitor: the lab live

// Every machine of the lab at once, live: its heat (the thermal service's snapshot and its last minutes — the
// pressure behind the GPU clock, the temperatures, the power), and what it is doing — each e2e running there
// (lab-monitor reads tests/e2e/lib/live.ts's files: the file, the test, its progress against the file's usual
// time, the craft's figures and its last minutes, the frame rate, the latest moments, a picture of the page on
// demand), the flight lab's campaigns (their scenario's track as the dashboard saw it fly, their controls), the
// remote jobs. `#monitor/wall`: the same, full screen, for a screen left on.

const MON = {
  /** each machine's heat chart span [min] — 15: the lab's own series, longer: asked of /api/heat */
  range: new Map<string, number>(),
  heat: new Map<string, { at: number; v: ThermalSeries | null; busy?: boolean }>(),
  peeks: new Map<string, { url?: string; at?: number; busy?: boolean; err?: string }>(),
  /** the pages refreshed every few seconds while shown */
  auto: new Set<string>(),
};

const nfmt = (v: number | null | undefined, d = 0) =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toLocaleString("fr-FR", { maximumFractionDigits: d });
const pressureRank = (p: string | null | undefined) => (p ? PRESSURE_NAMES.indexOf(p) : -1);

/** The heat series of a machine over the span asked: the lab's own 15 minutes, else fetched (kept 30 s). */
function heatOf(where: "here" | "mini", m: Mac): ThermalSeries | null {
  const span = MON.range.get(where) ?? 15;
  if (span === 15) return m.heat ?? null;
  const key = `${where}:${span}`;
  const hit = MON.heat.get(key);
  if ((!hit || Date.now() - hit.at > 30_000) && !hit?.busy) {
    MON.heat.set(key, { at: hit?.at ?? 0, v: hit?.v ?? null, busy: true });
    api<ThermalSeries | null>(`/api/heat?where=${where}&minutes=${span}`)
      .then((v) => MON.heat.set(key, { at: Date.now(), v }))
      .catch(() => MON.heat.set(key, { at: Date.now(), v: null }))
      .finally(schedule);
  }
  return hit?.v ?? null;
}

/** The heat's charts: the GPU clock over the pressure (bands), the temperatures, the power. */
function heatCharts(s: ThermalSeries | null, key: string, height = 92) {
  const P = s?.points ?? [];
  const x = P.map((p) => p[0]);
  const bands = levelBands(
    x,
    P.map((p) => p[1]),
    (l) => (l >= 1 ? PRESSURE_COLOR[l]! : null),
    (l) => PRESSURE_NAMES[l] ?? "?",
  );
  return h(
    "div",
    { class: "grid g3", style: { gap: "12px" } },
    lineChart({
      key: `${key}:clock`,
      title: `GPU · % of ${s?.gpuMaxMHz ? `${s.gpuMaxMHz} MHz` : "its max"} · pressure behind`,
      x,
      bands,
      height,
      yMin: 0,
      yMax: 100,
      series: [
        { name: "clock", slot: 1, values: P.map((p) => p[3]), unit: "%", area: true },
        { name: s?.feed ? "active" : "busy", slot: 6, values: P.map((p) => p[4]), unit: "%", dash: true },
      ],
    }),
    lineChart({
      key: `${key}:temp`,
      title: "Temperatures",
      x,
      height,
      // (no GPU sensor on the M1: its series left out rather than drawn empty)
      series: [
        { name: "GPU", slot: 2, values: P.map((p) => p[5]), unit: "°C", digits: 1 },
        { name: "CPU", slot: 4, values: P.map((p) => p[6]), unit: "°C", digits: 1 },
      ].filter((x) => x.values.some((v) => v !== null)),
    }),
    lineChart({
      key: `${key}:power`,
      title: "Power",
      x,
      height,
      yMin: 0,
      series: [
        { name: "system", slot: 5, values: P.map((p) => p[8]), unit: "W", digits: 1, area: true },
        { name: "GPU", slot: 1, values: P.map((p) => p[7]), unit: "W", digits: 1 },
      ],
    }),
  );
}

/** The heat now, as figures: pressure, GPU clock against its max, activity, temperatures, power. */
function heatFigures(t: ThermalBrief) {
  const m = (k: string, v: Node | string, sub?: Node | null, title = "") =>
    h("div", { class: "m", title }, h("span", { class: "k" }, k), typeof v === "string" ? h("span", { class: "v" }, v) : v, sub ?? null);
  return h(
    "div",
    { class: "heat" },
    m(
      "Thermal pressure",
      h("span", { class: "v" }, pill(t.pressure)),
      h(
        "span",
        { class: "faint", style: { fontSize: "11px" } },
        `${t.pressureSource === "os" ? "macOS" : "powermetrics"} · state ${t.state ?? "?"}`,
      ),
    ),
    m(
      "GPU clock",
      h("span", { class: "v" }, nfmt(t.gpuMHz), h("small", {}, ` / ${nfmt(t.gpuMaxMHz)} MHz`)),
      gauge(t.gpuMHz, t.gpuMaxMHz),
      "A low clock on an idle GPU is normal (it follows the load); under full load it is suspect.",
    ),
    m(
      t.feed ? "GPU active" : "GPU busy (scaled)",
      h("span", { class: "v" }, nfmt(t.gpuBusyPct, 1), h("small", {}, " %")),
      gauge(t.gpuBusyPct, 100),
      t.feed ? "powermetrics' active residency" : "macmon's frequency-weighted activity (no root feed)",
    ),
    m(
      "GPU · CPU",
      h(
        "span",
        { class: "v" },
        t.gpuTempC === null ? "?" : nfmt(t.gpuTempC, 0),
        h("small", {}, " · "),
        nfmt(t.cpuTempC, 0),
        h("small", {}, " °C"),
      ),
      gauge(t.cpuTempC, 105, { warn: 0.8, bad: 0.92 }),
      t.gpuTempC === null ? "no GPU temperature on this chip (macmon has no sensor: the M1)" : "",
    ),
    m(
      "Power",
      h("span", { class: "v" }, nfmt(t.sysW, 1), h("small", {}, " W")),
      h("span", { class: "faint", style: { fontSize: "11px" } }, `GPU ${nfmt(t.gpuW, 1)} W`),
    ),
  );
}

/** Why a measure taken now would be doubtful (null: it would not). */
function heatAlert(t: ThermalBrief | null | undefined) {
  if (!t) return null;
  const r = pressureRank(t.pressure);
  if (r < 1 && t.state !== "serious" && t.state !== "critical") return null;
  return h(
    "div",
    { class: `alert ${r >= 2 || t.state === "critical" ? "bad" : "warn"}` },
    "⚠",
    h(
      "span",
      {},
      `Thermal pressure ${t.pressure}${t.state === "serious" || t.state === "critical" ? `, state ${t.state}` : ""} — GPU figures measured now may be throttled (±40 % seen under Heavy). Wait, or note it beside the figures.`,
    ),
  );
}

async function doPeek(where: "here" | "mini", pid: number) {
  const key = `${where}:${pid}`;
  const cur = MON.peeks.get(key) ?? {};
  if (cur.busy) return;
  MON.peeks.set(key, { ...cur, busy: true, err: undefined });
  schedule();
  try {
    const r = await api<{ url: string; at: number }>("/api/peek", { where, pid });
    MON.peeks.set(key, { url: r.url, at: r.at });
  } catch (e) {
    MON.peeks.set(key, { ...cur, busy: false, err: String((e as Error).message ?? e) });
  }
  schedule();
}

/** A running e2e: its test, its progress, the craft, its last minutes, its moments, its page on demand. */
function e2eCard(where: "here" | "mini", e: E2eLive, polledAt: number) {
  const now = Date.now();
  const fileS = (now - e.fileStart) / 1000;
  const testS = (now - e.testStart) / 1000;
  const est = e.estimateS;
  const share = est ? Math.min(1, fileS / est) : null;
  const over = est ? fileS > est * 1.25 : false;
  // (judged at the machine's own poll, on its own clock: the poll's delay is not the e2e's)
  const held = !e.light && polledAt - e.pageAt > 20_000;
  const stale = polledAt - e.at > 15_000;
  const c = e.craft;
  const key = `${where}:${e.pid}`;
  // (a picture another viewer asked for is everyone's: the server keeps the last one of each e2e)
  const mine = MON.peeks.get(key);
  const pk =
    mine?.url || mine?.busy || mine?.err
      ? mine
      : e.shot
        ? { url: `/files/remote-results/dash/peeks/${where}-${e.pid}.jpg?t=${e.shot.at}`, at: e.shot.at }
        : mine;
  const name = e.file.replace(/^.*\//, "").replace(/\.e2e\.test\.ts$/, "");
  const rel = where === "here" && S.meta.cwd && e.dir.startsWith(`${S.meta.cwd}/`) ? e.dir.slice(S.meta.cwd.length + 1) : null;
  const x = e.series.map((p) => p[0]);
  const flying = e.series.some((p) => p[1] !== null || p[2] !== null);
  const ro = (k: string, v: string, title = "") =>
    h("div", { class: "r", title }, h("div", { class: "k" }, k), h("div", { class: "v" }, v));
  return h(
    "div",
    { class: "act e2e", "data-key": `e2e:${key}` },
    h(
      "div",
      { class: "act-head" },
      h("span", { class: `dot ${stale ? "warn" : "run"}` }),
      h("span", { class: "fname" }, name),
      h("span", { class: "badge acc" }, e.k === 0 ? "setting up" : `test ${e.k}/${e.n || "?"}`),
      e.light
        ? h(
            "span",
            {
              class: "badge",
              title:
                "run without bun run e2e's preload (E2E=1 bun test …: a remote job, an A/B) — its page is not sampled: no craft, no frame rate, no report; a picture on demand still",
            },
            "live only",
          )
        : null,
      e.errors ? h("span", { class: "badge bad" }, `${e.errors} page error${e.errors > 1 ? "s" : ""}`) : null,
      held
        ? h(
            "span",
            { class: "badge warn", title: "a long page call holds it — a whole flight stepped at once, a stuck wait" },
            `page held ${dur((polledAt - e.pageAt) / 1000)}`,
          )
        : null,
      stale ? h("span", { class: "badge warn" }, `no news for ${dur((polledAt - e.at) / 1000)}`) : null,
      h("span", { class: "grow" }),
      h("span", { class: "faint mono", style: { fontSize: "11.5px" } }, `pid ${e.pid}`),
      rel ? h("a", { class: "btn sm", href: reportHref(rel, { file: e.file.replace(/^.*\//, ""), name: e.test }) }, "Report ▸") : null,
    ),
    h("div", { class: "act-test" }, e.test || e.suite || name),
    // (the case under way — app.scenario —: the words Sam quotes, « approach-sample #3/9 · SLCB 05 F-35 · final »)
    e.scenario ? h("div", { class: "act-test", style: { color: "var(--acc, #ffc85a)" } }, `#${e.k}/${e.n || "?"} · ${e.scenario}`) : null,
    h(
      "div",
      { class: "col", style: { gap: "5px" } },
      h(
        "div",
        { class: "row", style: { fontSize: "12px" } },
        h("span", { class: "muted" }, `test ${dur(testS)} · file ${dur(fileS)}`),
        h("span", { class: "grow" }),
        est
          ? h(
              "span",
              { class: over ? "warn-t" : "faint" },
              `usual ~${dur(est)}${over ? ` · ${Math.round((100 * fileS) / est)} % of it` : ""}`,
            )
          : h("span", { class: "faint" }, "never timed"),
      ),
      h("div", { class: "progress" }, h("i", { class: over ? "over" : "", style: { width: `${((share ?? 0) * 100).toFixed(1)}%` } })),
      e.n > 0
        ? h(
            "div",
            { class: "steps", title: "the file's tests: ended, running, to come" },
            Array.from({ length: e.n }, (_, i) => {
              const d = e.done.find((x) => x.k === i + 1);
              return h("span", {
                class: d ? "done" : i + 1 === e.k ? "now" : "",
                title: `${i + 1}. ${d ? `${d.test} — ${dur(d.wallS)}` : i + 1 === e.k ? `${e.test} — running` : "to come"}`,
              });
            }),
          )
        : null,
    ),
    h(
      "div",
      { class: "act-body" },
      e.light
        ? h(
            "div",
            { class: "col", style: { gap: "8px" } },
            e.done.length
              ? h(
                  "div",
                  { class: "evlist", style: { maxHeight: "200px" } },
                  e.done.map((d) => h("div", {}, h("span", { class: "k" }, `${d.k}.`), `${d.test} — ${dur(d.wallS)}`)),
                )
              : h("div", { class: "faint", style: { fontSize: "12px" } }, "no test ended yet"),
            h(
              "div",
              { class: "faint", style: { fontSize: "12px" } },
              "Live only: run without bun run e2e's preload, so its page is not sampled — no craft or frame rate here, no report. A picture on demand still.",
            ),
          )
        : h(
            "div",
            { class: "col", style: { gap: "10px" } },
            h(
              "div",
              { class: "readouts" },
              ro("fps", e.fps === null ? "—" : String(e.fps), e.worstMs !== null ? `worst frame ${e.worstMs} ms` : ""),
              // (0: not measured — no GPU timestamps, headless)
              c?.gpuMs ? ro("GPU frame", `${nfmt(c.gpuMs, 1)} ms`) : null,
              c?.vessel ? ro("craft", c.vessel) : null,
              c?.label || c?.mode ? ro("status", (c.label ?? c.mode)!) : null,
              c?.body ? ro("body", c.body) : null,
              c?.altKm !== null && c?.altKm !== undefined
                ? ro("height", c.altKm < 10 ? `${nfmt(c.altKm * 1000)} m` : `${nfmt(c.altKm, 1)} km`)
                : null,
              c?.aglM !== null && c?.aglM !== undefined ? ro("over ground", `${nfmt(c.aglM)} m`) : null,
              c?.v !== null && c?.v !== undefined ? ro("speed", `${nfmt(c.v, c.v < 100 ? 1 : 0)} m/s`) : null,
              c?.mach !== null && c?.mach !== undefined ? ro("Mach", nfmt(c.mach, 2)) : null,
              c?.auto ? ro("autopilot", `${c.auto}${c.hold ? ` · ${c.hold}` : ""}`) : null,
              c?.hub ? ro("card", `${c.hub}${c.phase ? ` · ${c.phase}` : ""}`) : null,
              c?.entry ? ro("entry", c.entry) : null,
              c?.warp !== null && c?.warp !== undefined && c.warp !== 1 ? ro("warp", `×${nfmt(c.warp, 1)}`) : null,
              c?.landed ? ro("on ground", "landed") : null,
              c?.docked ? ro("docked", "yes") : null,
            ),
            flying
              ? h(
                  "div",
                  { class: "grid g2", style: { gap: "10px" } },
                  lineChart({
                    key: `${key}:alt:${e.k}`,
                    title: "Height",
                    x,
                    xKind: "seconds",
                    height: 70,
                    series: [{ name: "height", slot: 1, values: e.series.map((p) => p[1]), unit: "km", digits: 2, area: true }],
                  }),
                  lineChart({
                    key: `${key}:v:${e.k}`,
                    title: "Speed",
                    x,
                    xKind: "seconds",
                    height: 70,
                    series: [{ name: "speed", slot: 3, values: e.series.map((p) => p[2]), unit: "m/s", digits: 0 }],
                  }),
                )
              : null,
            lineChart({
              key: `${key}:fps:${e.k}`,
              title: "Frame rate",
              x,
              xKind: "seconds",
              height: 56,
              yMin: 0,
              series: [{ name: "fps", slot: 6, values: e.series.map((p) => p[3]), digits: 0, area: true }],
            }),
          ),
      h(
        "div",
        { class: "col", style: { gap: "8px" } },
        h(
          "div",
          {
            class: "peek",
            onclick: () =>
              pk?.url
                ? openLightbox(
                    [{ url: pk.url, root: "", run: "peek", name: `${name} · test ${e.k}`, path: pk.url, mtime: pk.at ?? 0, size: 0 }],
                    0,
                  )
                : doPeek(where, e.pid),
          },
          pk?.url
            ? h("img", { src: pk.url, alt: "the page", loading: "lazy" })
            : h("span", {}, pk?.busy ? "taking a picture…" : "no picture yet — click to take one"),
          pk?.url && pk.at ? h("span", { class: "when" }, `${pk.busy ? "updating… · " : ""}${ago(pk.at)}`) : null,
        ),
        h(
          "div",
          { class: "row", style: { gap: "6px" } },
          h("button", { class: "btn sm", disabled: !!pk?.busy, onclick: () => doPeek(where, e.pid) }, "📷 Picture now"),
          h(
            "button",
            {
              class: `btn sm ${MON.auto.has(key) ? "primary" : ""}`,
              title: "a picture every 8 s while this page is shown (each one a few ms of the e2e's page)",
              onclick: () => {
                if (MON.auto.has(key)) MON.auto.delete(key);
                else {
                  MON.auto.add(key);
                  doPeek(where, e.pid);
                }
                schedule();
              },
            },
            MON.auto.has(key) ? "● Auto" : "Auto",
          ),
          pk?.err ? h("span", { class: "bad-t", style: { fontSize: "11.5px" } }, pk.err) : null,
        ),
        e.events.length
          ? h(
              "div",
              { class: "evlist" },
              [...e.events]
                .reverse()
                .map((ev) =>
                  h(
                    "div",
                    { title: ev.text, class: ev.kind === "page-error" ? "err" : "" },
                    h("span", { class: "k" }, ev.kind.replace(/^log:/, "")),
                    ev.text,
                  ),
                ),
            )
          : null,
      ),
    ),
  );
}

/** A flight-lab campaign: its scenario, its progress, its readouts, its track as seen flying, its controls. */
function flightCard(
  where: "here" | "mini",
  c: Mac["campaigns"][number] & {
    port?: number;
    status?: unknown;
    track?: [number, number | null, number | null, number | null, number | null][];
  },
) {
  // biome-ignore lint/suspicious/noExplicitAny: the campaign's /status as lab-monitor relays it
  const st = (c.status ?? {}) as any;
  const T = st.T ?? {};
  const port = c.port ?? 0;
  const tr = c.track ?? [];
  const done: string[] = st.done ?? [];
  const pass = done.filter((d) => d.startsWith("PASS")).length;
  const total = done.length + (st.left ?? 0) + (st.scenario ? 1 : 0);
  const ro = (k: string, v: string) => h("div", { class: "r" }, h("div", { class: "k" }, k), h("div", { class: "v" }, v));
  const btn = (label: string, verb: string, cls = "") =>
    h("button", { class: `btn sm ${cls}`, onclick: () => ctl(where, port, verb) }, label);
  return h(
    "div",
    { class: "act flight", "data-key": `flight:${where}:${c.pid}` },
    h(
      "div",
      { class: "act-head" },
      h("span", { class: "dot run" }),
      h("span", { class: "fname" }, `flight lab · ${c.out.replace(/^.*\//, "")}`),
      h("span", { class: `badge ${st.control === "run" ? "ok" : "warn"}` }, st.control ?? "?"),
      h("span", { class: "badge" }, `${pass} ✓ · ${done.length - pass} ✗ · ${st.left ?? "?"} left`),
      h("span", { class: "grow" }),
      btn("⏸", "pause"),
      btn("▶", "resume"),
      btn("⏭", "skip"),
      btn("📷", "shot"),
      h("a", { class: "btn sm", href: "#flight" }, "Flight lab ▸"),
    ),
    h("div", { class: "act-test" }, st.scenario ? `${st.scenario.id} — ${dur(st.scenario.wallS)} in` : "between scenarios"),
    total
      ? h(
          "div",
          { class: "steps" },
          Array.from({ length: Math.min(total, 60) }, (_, i) =>
            h("span", {
              class: i < done.length ? (done[i]!.startsWith("PASS") ? "done" : "bad") : i === done.length && st.scenario ? "now" : "",
              title: done[i] ?? "",
            }),
          ),
        )
      : null,
    h(
      "div",
      { class: "act-body" },
      h(
        "div",
        { class: "col", style: { gap: "10px" } },
        h(
          "div",
          { class: "readouts" },
          T.label ? ro("status", String(T.label)) : null,
          typeof T.alt === "number" ? ro("height", T.alt < 10 ? `${nfmt(T.alt * 1000)} m` : `${nfmt(T.alt, 1)} km`) : null,
          typeof T.v === "number" ? ro("speed", `${nfmt(T.v, T.v < 100 ? 1 : 0)} m/s`) : null,
          typeof T.vz === "number" ? ro("vertical", `${nfmt(T.vz, 1)} m/s`) : null,
          T.auto ? ro("autopilot", `${T.auto}${T.hold ? ` · ${T.hold}` : ""}`) : null,
          T.hub?.title ? ro("card", `${T.hub.title}${T.hub.phase ? ` · ${T.hub.phase}` : ""}`) : null,
          typeof T.warp === "number" && T.warp !== 1 ? ro("warp", `×${nfmt(T.warp, 1)}`) : null,
        ),
        h(
          "div",
          { class: "grid g2", style: { gap: "10px" } },
          lineChart({
            key: `fl:${where}:${c.pid}:alt:${st.scenario?.id ?? ""}`,
            title: "Height (as seen)",
            x: tr.map((p) => p[0]),
            height: 70,
            series: [{ name: "height", slot: 4, values: tr.map((p) => p[1]), unit: "km", digits: 2, area: true }],
          }),
          lineChart({
            key: `fl:${where}:${c.pid}:v:${st.scenario?.id ?? ""}`,
            title: "Speed (as seen)",
            x: tr.map((p) => p[0]),
            height: 70,
            series: [{ name: "speed", slot: 3, values: tr.map((p) => p[2]), unit: "m/s" }],
          }),
        ),
      ),
      h(
        "div",
        { class: "evlist", style: { maxHeight: "190px" } },
        [...(st.events ?? [])]
          .reverse()
          .slice(0, 14)
          .map((e: string) => h("div", { title: e }, e)),
        done
          .filter((d) => !d.startsWith("PASS"))
          .slice(-3)
          .map((d) => h("div", { class: "err", title: d }, `✗ ${d}`)),
      ),
    ),
  );
}

/** One machine of the lab: its heat now and over the span, and everything it runs. */
function bay(where: "here" | "mini" | "pc", name: string, m: Mac | null) {
  const head = h(
    "div",
    { class: "bay-head" },
    h("span", { class: `dot ${!m ? "" : !m.ok ? "bad" : m.lock || m.e2e?.length || m.campaigns.length ? "run" : "ok"}` }),
    h("h2", {}, name),
    m?.machine ? h("span", { class: "chip" }, `${m.machine.chip} · ${m.machine.cores} cores`) : null,
    m?.ok ? h("span", { class: "badge acc" }, `Chrome ${m.chrome}`) : null,
    m?.ok
      ? m.lock
        ? h("span", { class: "badge", title: `pid ${m.lock.pid}` }, `lock: ${m.lock.label} · ${dur((Date.now() - m.lock.since) / 1000)}`)
        : h("span", { class: "badge ok" }, "Chrome free")
      : null,
    m?.waiting.length ? h("span", { class: "badge warn" }, `${m.waiting.length} waiting`) : null,
    m && m.chromes.length > 1 ? h("span", { class: "badge bad" }, `${m.chromes.length} Chromes ⚠`) : null,
    h("span", { class: "grow" }),
    where !== "pc" && m?.ok && m.thermal
      ? h(
          "span",
          { class: "seg-btns", title: "the heat charts' span" },
          [15, 60, 360].map((n) =>
            h(
              "button",
              {
                class: (MON.range.get(where) ?? 15) === n ? "on" : "",
                onclick: () => {
                  MON.range.set(where, n);
                  schedule();
                },
              },
              n < 60 ? `${n} min` : `${n / 60} h`,
            ),
          ),
        )
      : null,
    h("span", { class: "faint", style: { fontSize: "11.5px" } }, m ? `updated ${ago(m.at)}` : "…"),
  );
  if (!m) return h("div", { class: "card bay" }, head, h("div", { class: "muted" }, h("span", { class: "spinner" }), " reaching it…"));
  if (!m.ok) return h("div", { class: "card bay" }, head, h("div", { class: "alert bad" }, m.error ?? "unreachable"));
  const acts: Node[] = [];
  for (const e of m.e2e ?? []) if (where !== "pc") acts.push(e2eCard(where, e, m.at));
  for (const c of m.campaigns) if (where !== "pc") acts.push(flightCard(where, c as Parameters<typeof flightCard>[1]));
  const liveCmds = new Set((m.e2e ?? []).map((e) => e.pid));
  const others = m.tests.filter((t) => !liveCmds.has(t.pid));
  return h(
    "div",
    { class: "card bay" },
    head,
    where === "pc"
      ? null
      : m.thermal === undefined
        ? h("div", { class: "alert info" }, "Its monitor predates the heat: bun scripts/remote.ts sync")
        : m.thermal === null
          ? h(
              "div",
              { class: "alert info" },
              `No thermal service there — bun scripts/thermal.ts install${where === "mini" ? " --host kerr-mini" : ""} (docs/THERMAL.md)`,
            )
          : h(
              "div",
              { class: "col", style: { gap: "12px" } },
              heatAlert(m.thermal),
              heatFigures(m.thermal),
              heatCharts(heatOf(where, m), `${where}:${MON.range.get(where) ?? 15}`),
            ),
    acts.length
      ? h("div", { class: "col", style: { gap: "12px" } }, acts)
      : h(
          "div",
          { class: "act idle" },
          m.lock
            ? `Chrome held by ${m.lock.label} — no live e2e telemetry from it (an older harness, or not an e2e)`
            : "Idle — nothing running",
        ),
    m.jobs.length
      ? h(
          "div",
          { class: "col", style: { gap: "4px" } },
          m.jobs.map((j) =>
            h(
              "div",
              { class: "row", style: { gap: "8px", fontSize: "12.5px" } },
              h("span", { class: `dot ${j.state === "running" ? "run" : ""}` }),
              h("span", { class: "mono" }, j.id),
              h(
                "span",
                {
                  class: "faint",
                  title: j.cmd,
                  style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "50%" },
                },
                j.cmd,
              ),
              h("span", { class: "faint" }, `${j.state}${j.started ? ` · ${dur((Date.now() - j.started) / 1000)}` : ""}`),
              h("span", { class: "grow" }),
              followed(j.id)
                ? h("a", { class: "btn sm", href: `#live/${followed(j.id)}` }, "Watch ▸")
                : h("button", { class: "btn sm", onclick: () => follow(j.id) }, "Follow live ▸"),
            ),
          ),
        )
      : null,
    others.length
      ? h(
          "div",
          { class: "faint", style: { fontSize: "12px" } },
          others.map((t) => h("div", { class: "mono", title: t.cmd }, `bun test pid ${t.pid} · ${t.elapsed} · ${t.cmd.slice(0, 110)}`)),
        )
      : null,
    m.orphans.length ? h("div", { class: "alert warn" }, `Orphans: ${m.orphans.map((o) => `${o.what} (${o.elapsed})`).join(", ")}`) : null,
  );
}

function monitorPage() {
  const wall = arg() === "wall";
  const L = S.lab;
  const all = [L.here, L.mini].filter((m): m is Mac => !!m?.ok);
  const e2eN = all.reduce((n, m) => n + (m.e2e?.length ?? 0), 0);
  const flN = all.reduce((n, m) => n + m.campaigns.length, 0);
  const hot = all.filter((m) => pressureRank(m.thermal?.pressure) >= 1);
  return h(
    "div",
    { class: "page" },
    h(
      "div",
      { class: "head" },
      h(
        "div",
        {},
        h("h1", {}, "Lab monitor"),
        h(
          "div",
          { class: "sub" },
          `${e2eN} e2e running · ${flN} flight campaign${flN === 1 ? "" : "s"} · ${hot.length ? `${hot.map((m) => `${m.host} ${m.thermal?.pressure}`).join(", ")} ⚠` : "every Mac at Nominal"} · ${new Date().toLocaleTimeString("fr-FR")}`,
        ),
      ),
      h("span", { class: "grow" }),
      h("button", { class: "btn", onclick: () => api("/api/lab/refresh", {}).then(() => toast("Lab refreshed", "ok")) }, "↻ Refresh"),
      wall
        ? h("a", { class: "btn", href: "#monitor" }, "✕ Leave the wall")
        : h("a", { class: "btn", href: "#monitor/wall", title: "full screen, no sidebar" }, "⛶ Wall"),
    ),
    h(
      "div",
      { class: "col", style: { gap: "16px" } },
      bay("here", "This Mac", L.here),
      bay("mini", "kerr-mini", L.mini),
      L.pc?.ok ? bay("pc", "louis-pc", L.pc) : null,
      timelineCard(),
    ),
  );
}
// (the pictures asked every 8 s while the Monitor shows them)
setInterval(() => {
  if (view() !== "monitor" || document.hidden) return;
  for (const key of MON.auto) {
    const [where, pid] = key.split(":");
    const alive = [...(S.lab.here?.e2e ?? []).map((e) => `here:${e.pid}`), ...(S.lab.mini?.e2e ?? []).map((e) => `mini:${e.pid}`)];
    if (!alive.includes(key)) MON.auto.delete(key);
    else void doPeek(where as "here" | "mini", Number(pid));
  }
}, 8000);

// ------------------------------------------------------------------------------------------- monitor: the timeline

// The lab's last hours on one axis (scripts/dashboard/timeline.ts): per machine, the runs and remote jobs with
// their verdicts, every e2e test recorded (a colour per file; its worst thermal pressure on its top edge), the
// e2e running now, and the heat — the pressure as bands, the GPU's clock as a line. A bar opens its report or
// its run; hovering says what it was.

interface TLRun {
  id: string;
  title: string;
  source: string;
  from: number;
  to: number | null;
  state: string;
  ok: boolean | null;
  pass: number;
  fail: number;
}
interface TLTest {
  file: string;
  k: number;
  from: number;
  to: number;
  fps: number | null;
  worst: string | null;
  gpuPct: number | null;
  dir: string;
}
interface TLData {
  from: number;
  to: number;
  lanes: Record<"here" | "mini" | "pc", { runs: TLRun[]; tests: TLTest[]; heat: ThermalSeries | null }>;
}
const TL = { hours: 6, data: null as TLData | null, at: 0, busy: false, key: 0 };

function loadTimeline(force = false) {
  if (TL.busy || (!force && TL.data && TL.key === TL.hours && Date.now() - TL.at < 30_000)) return;
  TL.busy = true;
  const hours = TL.hours;
  api<TLData>(`/api/timeline?hours=${hours}`)
    .then((d) => {
      TL.data = d;
      TL.key = hours;
      TL.at = Date.now();
    })
    .catch(() => {})
    .finally(() => {
      TL.busy = false;
      schedule();
    });
}

const fileHue = (v: string) => {
  let x = 7;
  for (const ch of v) x = (x * 31 + ch.charCodeAt(0)) % 360;
  return x;
};
const hhmm = (t: number) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

function timelineCard() {
  loadTimeline();
  const d = TL.data && TL.key === TL.hours ? TL.data : null;
  const now = Date.now();
  const t0 = d ? d.from : now - TL.hours * 3600_000;
  const t1 = now;
  const pct = (t: number) => `${(Math.max(0, Math.min(1, (t - t0) / (t1 - t0))) * 100).toFixed(3)}%`;
  const wid = (a: number, b: number) => `${(Math.max(0.0015, (Math.min(b, t1) - Math.max(a, t0)) / (t1 - t0)) * 100).toFixed(3)}%`;
  // (hour ticks: every 1, 2 or 3 h by the span)
  const step = TL.hours <= 2 ? 15 * 60_000 : TL.hours <= 6 ? 3600_000 : TL.hours <= 12 ? 2 * 3600_000 : 3 * 3600_000;
  const ticks: number[] = [];
  for (let t = Math.ceil(t0 / step) * step; t < t1; t += step) ticks.push(t);
  const lane = (label: string, kids: Node[], cls = "") =>
    h("div", { class: `tl-lane ${cls}` }, h("div", { class: "tl-k" }, label), h("div", { class: "tl-track" }, kids));
  const machine = (key: "here" | "mini" | "pc", name: string) => {
    const L = d?.lanes[key];
    const live = (key === "here" ? S.lab.here : key === "mini" ? S.lab.mini : S.lab.pc)?.e2e ?? [];
    if (key === "pc" && !L?.runs.length && !L?.tests.length) return null;
    const runs = (L?.runs ?? []).map((r) =>
      h("a", {
        class: `tl-bar run ${r.state === "running" || r.state === "queued" ? "now" : r.ok === true ? "ok" : r.ok === false ? "bad" : ""}`,
        href: `#history/${encodeURIComponent(r.id)}`,
        style: { left: pct(r.from), width: wid(r.from, r.to ?? now) },
        title: `${r.title}\n${hhmm(r.from)} → ${r.to ? hhmm(r.to) : "now"} · ${dur(((r.to ?? now) - r.from) / 1000)}\n${r.pass} ✓ ${r.fail} ✗ · ${r.source} · ${r.state}`,
      }),
    );
    const tests = (L?.tests ?? []).map((t) => {
      const w = pressureRank(t.worst);
      return h("a", {
        class: `tl-bar test${w >= 2 ? " hot" : w === 1 ? " warm" : ""}`,
        href: reportHref(t.dir, { file: `${t.file}.e2e.test.ts` }),
        style: { left: pct(t.from), width: wid(t.from, t.to), "--h": String(fileHue(t.file)) },
        title: `${t.file} · ${t.k === 0 ? "setup" : `test ${t.k}`}\n${hhmm(t.from)} · ${dur((t.to - t.from) / 1000)}${t.fps !== null ? ` · ${t.fps} fps` : ""}${t.worst ? `\npressure ${t.worst}${t.gpuPct !== null ? ` · GPU ${t.gpuPct} % of max` : ""}` : ""}`,
      });
    });
    for (const e of live)
      tests.push(
        h("span", {
          class: "tl-bar test now",
          style: {
            left: pct(e.testStart),
            width: wid(e.testStart, now),
            "--h": String(fileHue(e.file.replace(/^.*\//, "").replace(/\.e2e\.test\.ts$/, ""))),
          },
          title: `${e.file} · test ${e.k}/${e.n} — running\n${e.test}`,
        }),
      );
    const P = L?.heat?.points ?? [];
    let svg = "";
    const X = (t: number) => ((t - t0) / (t1 - t0)) * 1000;
    const half = P.length > 1 ? (P[1]![0] - P[0]![0]) / 2 : 0;
    for (const p of P)
      if (p[1] >= 1)
        svg += `<rect x="${X(p[0] - half).toFixed(1)}" y="0" width="${Math.max(0.5, X(p[0] + half) - X(p[0] - half)).toFixed(1)}" height="30" fill="${PRESSURE_COLOR[p[1]]}" opacity=".35"/>`;
    let path = "";
    let pen = false;
    for (const p of P) {
      if (p[3] === null) {
        pen = false;
        continue;
      }
      path += `${pen ? "L" : "M"}${X(p[0]).toFixed(1)},${(29 - (p[3] / 100) * 27).toFixed(1)}`;
      pen = true;
    }
    if (path) svg += `<path d="${path}" fill="none" stroke="var(--chart-1)" stroke-width="1.4" vector-effect="non-scaling-stroke"/>`;
    const heatLane = h("div", {
      class: "tl-heat",
      title: P.length
        ? "the pressure as bands (amber Moderate, red Heavy and worse), the GPU's clock as a % of its max"
        : "no heat recorded over this span",
      html: `<svg viewBox="0 0 1000 30" preserveAspectRatio="none" width="100%" height="30">${svg}</svg>`,
    });
    return h(
      "div",
      { class: "tl-machine" },
      h("div", { class: "tl-name" }, name),
      lane("runs", runs),
      lane("tests", tests),
      lane("heat", [heatLane], "heat"),
    );
  };
  return h(
    "div",
    { class: "card lab-tl" },
    h(
      "div",
      { class: "bay-head" },
      h("h2", {}, `The last ${TL.hours} hours`),
      h(
        "span",
        { class: "chip" },
        "runs and jobs with their verdicts · each e2e test (a colour per file, its top edge its worst pressure) · the heat",
      ),
      h("span", { class: "grow" }),
      TL.busy ? h("span", { class: "spinner" }) : null,
      h(
        "span",
        { class: "seg-btns" },
        [1, 3, 6, 12, 24].map((n) =>
          h(
            "button",
            {
              class: TL.hours === n ? "on" : "",
              onclick: () => {
                TL.hours = n;
                loadTimeline(true);
                schedule();
              },
            },
            `${n} h`,
          ),
        ),
      ),
    ),
    h(
      "div",
      { class: "tl-axis" },
      h("div", { class: "tl-k" }),
      h(
        "div",
        { class: "tl-track" },
        ticks.map((t) => h("span", { class: "tl-tick", style: { left: pct(t) } }, hhmm(t))),
        h("span", { class: "tl-tick now", style: { left: "100%" } }, "now"),
      ),
    ),
    machine("here", "This Mac"),
    machine("mini", "kerr-mini"),
    machine("pc", "louis-pc"),
    !d ? h("div", { class: "faint", style: { fontSize: "12px" } }, h("span", { class: "spinner" }), " reading the lab's history…") : null,
  );
}

// ------------------------------------------------------------------------------------------- modal

function showModal(title: string, content: Node) {
  const close = () => box.remove();
  const box = h(
    "div",
    { class: "lightbox", onclick: (e: Event) => e.target === e.currentTarget && close() },
    h(
      "div",
      { class: "card", style: { maxWidth: "900px", width: "100%" } },
      h(
        "div",
        { class: "row", style: { marginBottom: "10px" } },
        h("b", {}, title),
        h("span", { class: "grow" }),
        h("button", { class: "btn sm", onclick: close }, "Close"),
      ),
      content,
    ),
  );
  document.body.append(box);
}

// ------------------------------------------------------------------------------------------- boot

// ------------------------------------------------------------------------------------------- promo films (PV6)

// (PLAN-VIDEOS-PROMO PV6 — Sam, 3 Dec 2026: the promo e2e launched from here « avec toutes les options », several versions to compare
// the quality: a film picked, each render setting chosen, versions queued — one run each —, every film made shown with its settings
// as asked and as held, its player, its stills, its numbers)
interface PromoFilm {
  file: string;
  name: string;
  what: string;
  seconds: number | null;
}
interface PromoOut {
  key: string;
  film: string;
  where: string;
  at: number;
  state: string;
  exit: number | null;
  run?: string;
  job?: string;
  env: Record<string, string>;
  dir: string | null;
  videos: { name: string; bytes: number }[];
  stills: string[];
  cuts: {
    fps: number;
    size: number[];
    frames: number;
    renderMs: { median: number | null; p95: number | null; max: number | null };
    render: {
      realtime?: boolean;
      asked?: Record<string, unknown>;
      measured?: { frames: number; s: number; fps: number } | null;
      drift?: { t: number; what: string }[];
      hdr?: { peakNits: number; maxNits: number; fallNits: number; frames: number; error: string | null } | null;
    } | null;
    dataGaveUp: number;
    blackRetries: number;
  } | null;
}
/** each setting: its variable, its label, its choices (value, words) — "" the film's own default */
const PROMO_OPTS: { key: string; label: string; opts: [string, string][]; hint?: string; def?: string }[] = [
  {
    key: "PROMO_RES",
    label: "Resolution",
    opts: [
      ["720", "720p"],
      ["1080", "1080p"],
    ],
  },
  {
    // (PLAN-REGLAGES-MACHINES RM12: the game's own choice per environment — the four settings below and HDR then not sent)
    key: "PROMO_PROFILE",
    label: "Settings",
    opts: [
      ["0", "chosen below"],
      ["1", "the machine's real profile"],
    ],
    hint: "« real profile »: the game in its automatic mode picks pixel ratio, scale, shading, subsampling per environment, as for a player (SDR)",
  },
  {
    key: "PROMO_HDR",
    label: "HDR",
    opts: [
      ["0", "SDR"],
      ["1", "HDR10 (HEVC 10-bit, PQ)"],
    ],
  },
  {
    key: "PROMO_PIXEL_RATIO",
    label: "Pixel ratio",
    def: "1",
    opts: [
      ["0.5", "0.5"],
      ["0.75", "0.75"],
      ["1", "1"],
      ["1.25", "1.25"],
      ["1.5", "1.5"],
      ["2", "2"],
    ],
    hint: "the canvas's pixels a film pixel — the frame stays its size",
  },
  {
    key: "PROMO_SUBSAMPLING",
    label: "Realtime subsampling",
    opts: [
      ["auto", "auto"],
      ["1", "1×"],
      ["2", "2×"],
      ["3", "3×"],
      ["4", "4×"],
      ["6", "6×"],
      ["8", "8×"],
    ],
  },
  {
    key: "PROMO_SHADING",
    label: "Raster shading",
    opts: [
      ["every", "every pixel"],
      ["half", "1 in 2"],
      ["quarter", "1 in 4"],
      ["eighth", "1 in 8"],
      ["sixteenth", "1 in 16"],
      ["auto", "auto"],
    ],
  },
  {
    key: "PROMO_SCALE",
    label: "Raster scale in motion",
    opts: [
      ["", "default (720p 50 %, 1080p 100 %)"],
      ["1", "native"],
      ["0.833", "83 %"],
      ["0.75", "75 %"],
      ["0.667", "67 %"],
      ["0.5", "50 %"],
    ],
  },
  {
    key: "PROMO_FPS",
    label: "Frame rate",
    opts: [
      ["24", "24 forced"],
      ["25", "25"],
      ["30", "30"],
      ["50", "50"],
      ["60", "60"],
      ["game", "the game's real rate"],
    ],
    hint: "« the game's »: measured at these settings before the film, then filmed at it",
  },
  {
    key: "PROMO_FLARE",
    label: "Lens flare",
    opts: [
      ["0", "off (0)"],
      ["1", "on (0.02)"],
    ],
  },
  {
    key: "PROMO_WAIT",
    label: "Scene data",
    opts: [
      ["0", "don't wait"],
      ["1", "all loaded first"],
    ],
  },
];
const PR = {
  films: null as PromoFilm[] | null,
  outs: null as PromoOut[] | null,
  film: localStorageGet("dash.promo.film") ?? "promo-bridges",
  set: JSON.parse(localStorageGet("dash.promo.set") ?? "{}") as Record<string, string>,
  /** a real-time film's settings (any e2e: E2E_RECORD — "" the test's own) */
  setRt: JSON.parse(localStorageGet("dash.promo.setRt") ?? "{}") as Record<string, string>,
  filter: "",
  seconds: "",
  where: "mini" as "here" | "mini",
  queue: [] as { film: string; env: Record<string, string>; where: "here" | "mini" }[],
  /** versions waiting their turn: the next launched once the last one is queued on the mini (its job known) or done here */
  waiting: [] as { film: string; env: Record<string, string>; where: "here" | "mini" }[],
  last: null as string | null,
  loading: false,
};
/** a film of any e2e (not promo-*): real time — the screencast, SDR, the test's own time —; a promo film: frame by frame */
const isRealtime = (film: string) => !film.startsWith("promo-");
/** the settings a film offers: a real-time one each with « the test's own » first, no HDR (SDR screencast), no data wait, the game's
 *  cadence first */
function promoOpts(realtime: boolean): typeof PROMO_OPTS {
  if (!realtime) return PROMO_OPTS;
  return PROMO_OPTS.filter((o) => o.key !== "PROMO_HDR" && o.key !== "PROMO_WAIT" && o.key !== "PROMO_PROFILE").map((o) =>
    o.key === "PROMO_FPS"
      ? {
          ...o,
          opts: [["game", "as the game draws them"], ...o.opts.filter((x) => x[0] !== "game")] as [string, string][],
          hint: "the frames as they came (hitches kept), or resampled",
        }
      : { ...o, def: undefined, opts: [["", "test's own"], ...o.opts.filter((x) => x[0] !== "")] as [string, string][] },
  );
}
const promoEnv = (): Record<string, string> => {
  const rt = isRealtime(PR.film);
  const store = rt ? PR.setRt : PR.set;
  const env: Record<string, string> = rt ? { E2E_RECORD: "1" } : {};
  for (const o of promoOpts(rt)) {
    const v = store[o.key] ?? o.def ?? o.opts[0]![0];
    if (v !== "") env[o.key] = v;
  }
  // (RM12: at the real profile, the game chooses them — promoRender refuses them asked)
  if (env.PROMO_PROFILE === "1")
    for (const k of ["PROMO_HDR", "PROMO_PIXEL_RATIO", "PROMO_SUBSAMPLING", "PROMO_SHADING", "PROMO_SCALE"]) delete env[k];
  if (!rt && PR.seconds.trim()) env.PROMO_S = PR.seconds.trim();
  return env;
};
const promoWords = (env: Record<string, string>) =>
  promoOpts(env.E2E_RECORD === "1")
    .map((o) => {
      const v = env[o.key] ?? "";
      return `${o.label.toLowerCase()} ${o.opts.find((x) => x[0] === v)?.[1] ?? (v || "test's own")}`;
    })
    .concat(env.PROMO_S ? [`${env.PROMO_S} s`] : [], env.E2E_RECORD === "1" ? ["real time"] : [])
    .join(" · ");
async function promoLoad() {
  if (PR.loading) return;
  PR.loading = true;
  try {
    const [o, f] = await Promise.all([PR.films ? null : api<{ films: PromoFilm[] }>("/api/promo"), api<PromoOut[]>("/api/promo/films")]);
    if (o) PR.films = o.films;
    PR.outs = f;
  } catch (e) {
    // (the list failing must not leave the page spinning: said, the films still offered)
    toast(`Promo films: ${String(e)}`, "bad");
    PR.outs ??= [];
  } finally {
    PR.loading = false;
  }
}
async function promoLaunch(v: { film: string; env: Record<string, string>; where: "here" | "mini" }) {
  const r = await api<Run>("/api/runs", { files: [`${v.film}.e2e.test.ts`], where: v.where, each: false, headless: false, env: v.env });
  liveOf(r);
  PR.last = r.id;
  toast(`Filming on ${r.where}: ${v.film} · ${promoWords(v.env)}`, "ok");
  return r;
}
/** the next waiting version launched once the last is on its way (the mini: queued there; here: ended — one GPU, one film at a time) */
function promoPump() {
  if (!PR.waiting.length) return;
  const last = PR.last ? S.live.get(PR.last)?.run : null;
  if (last && last.state === "running" && (last.where === "here" || !last.remoteJob)) return;
  const v = PR.waiting.shift()!;
  void promoLaunch(v).catch((e) => toast(String(e), "bad"));
}
setInterval(() => {
  promoPump();
  if (view() === "promo") void promoLoad().then(() => paint(false));
}, 5000);

function promoPage() {
  if (!PR.films || !PR.outs) {
    void promoLoad().then(schedule);
    return h("div", { class: "page" }, h("div", { class: "empty" }, h("span", { class: "spinner" }), " Loading the promo films…"));
  }
  if (!S.files) void load.files().then(schedule);
  const realtime = isRealtime(PR.film);
  const store = realtime ? PR.setRt : PR.set;
  const promoFilm = PR.films.find((f) => f.file === PR.film);
  const anyFile = S.files?.find((f) => f.name === PR.film);
  const film = promoFilm ?? {
    file: PR.film,
    name: PR.film,
    what: anyFile?.what ?? anyFile?.comment ?? "",
    seconds: anyFile?.medianS ? Math.round(anyFile.medianS) : null,
  };
  const pickFilm = (file: string) => {
    PR.film = file;
    localStorageSet("dash.promo.film", file);
    paint(false);
  };
  const q = PR.filter.toLowerCase();
  const others = (S.files ?? [])
    .filter((f) => !f.name.startsWith("promo-") && (!q || `${f.name} ${f.what} ${f.group}`.toLowerCase().includes(q)))
    .sort((a, b) => a.order - b.order);
  const seg = (o: (typeof PROMO_OPTS)[number]) =>
    h(
      "div",
      { class: "opt" },
      h("label", { class: "l" }, o.label),
      h(
        "div",
        { class: "seg", style: { flexWrap: "wrap" } },
        o.opts.map(([v, words]) =>
          h(
            "button",
            {
              class: (store[o.key] ?? o.def ?? o.opts[0]![0]) === v ? "on" : "",
              "data-testid": `promo-${o.key}-${v || "default"}`,
              onclick: () => {
                store[o.key] = v;
                localStorageSet(realtime ? "dash.promo.setRt" : "dash.promo.set", JSON.stringify(store));
                paint(false);
              },
            },
            words,
          ),
        ),
      ),
      o.hint ? h("div", { class: "faint", style: { fontSize: "12px" } }, o.hint) : null,
    );
  // (the settings read at the click, not at the last paint: a length typed — no repaint on input — was lost, 3 Dec 2026)
  const version = () => ({ film: film.file, env: promoEnv(), where: PR.where });
  return h(
    "div",
    { class: "page" },
    h(
      "div",
      { class: "head" },
      h(
        "div",
        {},
        h("h1", {}, "Promo films"),
        h(
          "div",
          { class: "sub" },
          "Any e2e made a film with the render settings chosen — a promo e2e frame by frame (24 i/s, every frame converged), any other in real time as the game draws it — one run a version, the versions one after the other on the Mac's GPU",
        ),
      ),
    ),
    h(
      "div",
      { class: "picker" },
      h(
        "div",
        { class: "card", style: { padding: "10px" } },
        h(
          "div",
          { class: "group" },
          h("div", { class: "gh" }, "Promo films · frame by frame", h("span", { class: "faint" }, `${PR.films.length}`)),
        ),
        PR.films.map((f) =>
          h(
            "div",
            { class: `file ${f.file === film.file ? "sel" : ""}`, "data-testid": `promo-film-${f.name}`, onclick: () => pickFilm(f.file) },
            h("input", { type: "radio", checked: f.file === film.file, onclick: (e: Event) => e.stopPropagation() }),
            h("span", {}),
            h("span", { class: "n" }, f.name),
            h("span", { class: "w" }, f.what),
            h("span", {}),
            h("span", { class: "s" }, f.seconds ? `${f.seconds} s` : ""),
          ),
        ),
        h(
          "div",
          { class: "group", style: { marginTop: "14px" } },
          h(
            "div",
            { class: "gh", style: { cursor: "default" } },
            "Any e2e · real time",
            h("span", { class: "faint" }, `${others.length}`),
            h("span", { class: "grow" }),
            h("input", {
              class: "input",
              id: "pq",
              placeholder: "Filter: name, theme…",
              value: PR.filter,
              style: { width: "220px", textTransform: "none", letterSpacing: 0, fontWeight: 400 },
              oninput: (e: Event) => {
                PR.filter = (e.target as HTMLInputElement).value;
                paint(false);
                const f = $("#pq") as HTMLInputElement;
                f.focus();
                f.setSelectionRange(f.value.length, f.value.length);
              },
            }),
          ),
        ),
        h(
          "div",
          { style: { maxHeight: "420px", overflow: "auto" } },
          !S.files
            ? h("div", { class: "empty" }, h("span", { class: "spinner" }), " Loading the e2e files…")
            : others.map((f) =>
                h(
                  "div",
                  {
                    class: `file ${f.name === film.file ? "sel" : ""}`,
                    "data-testid": `film-any-${f.name}`,
                    onclick: () => pickFilm(f.name),
                  },
                  h("input", { type: "radio", checked: f.name === film.file, onclick: (e: Event) => e.stopPropagation() }),
                  h("span", {}),
                  h("span", { class: "n" }, f.name),
                  h("span", { class: "w" }, f.what || f.comment),
                  h("span", { class: "badge" }, f.group),
                  h("span", { class: "s" }, f.medianS ? dur(f.medianS) : "?"),
                ),
              ),
        ),
      ),
      h(
        "div",
        { class: "card launch" },
        h("h3", {}, "Settings"),
        h("div", { class: "total", style: { fontSize: "18px" } }, film.name),
        h(
          "div",
          { class: "faint", style: { fontSize: "12px" } },
          realtime
            ? "Real time: the page filmed as the test runs it (DevTools' screencast, SDR) — its waits and loads included; the settings left on « test's own » untouched"
            : "Frame by frame: each frame one step of the film's clock, drawn, waited for on the GPU, captured lossless",
        ),
        promoOpts(realtime).map(seg),
        h(
          "div",
          { class: "opt", style: realtime ? { display: "none" } : {} },
          h("label", { class: "l" }, "Length"),
          h("input", {
            class: "input",
            type: "number",
            min: 1,
            max: 120,
            placeholder: film.seconds ? `${film.seconds} s (the film's)` : "the film's own",
            value: PR.seconds,
            "data-testid": "promo-seconds",
            oninput: (e: Event) => (PR.seconds = (e.target as HTMLInputElement).value),
          }),
        ),
        h(
          "div",
          { class: "opt" },
          h("label", { class: "l" }, "Where"),
          h(
            "div",
            { class: "seg" },
            (["mini", "here"] as const).map((w) =>
              h(
                "button",
                {
                  class: PR.where === w ? "on" : "",
                  onclick: () => {
                    PR.where = w;
                    paint(false);
                  },
                },
                w === "mini" ? "kerr-mini" : "This Mac",
              ),
            ),
          ),
          h("div", { class: "faint", style: { fontSize: "12px" } }, macLine(S.lab[PR.where])),
        ),
        h(
          "div",
          { class: "row", style: { marginTop: "16px", gap: "8px", flexWrap: "wrap" } },
          h(
            "button",
            {
              class: "btn primary",
              "data-testid": "promo-launch",
              onclick: () => {
                PR.waiting.push(version());
                promoPump();
              },
            },
            "▶ Film it",
          ),
          h(
            "button",
            {
              class: "btn",
              "data-testid": "promo-queue-add",
              onclick: () => {
                PR.queue.push(version());
                paint(false);
              },
            },
            "+ Add as a version",
          ),
        ),
        PR.queue.length
          ? h(
              "div",
              { class: "opt" },
              h("label", { class: "l" }, `Versions (${PR.queue.length})`),
              PR.queue.map((q, i) =>
                h(
                  "div",
                  { class: "row", style: { gap: "6px", fontSize: "12px" } },
                  h("span", { class: "badge" }, `${i + 1}`),
                  h(
                    "span",
                    { class: "muted", style: { flex: "1" } },
                    `${q.film.replace(/^promo-/, "")} · ${q.where} · ${promoWords(q.env)}`,
                  ),
                  h(
                    "button",
                    {
                      class: "btn sm",
                      onclick: () => {
                        PR.queue.splice(i, 1);
                        paint(false);
                      },
                    },
                    "×",
                  ),
                ),
              ),
              h(
                "button",
                {
                  class: "btn primary",
                  "data-testid": "promo-queue-launch",
                  onclick: () => {
                    PR.waiting.push(...PR.queue);
                    PR.queue = [];
                    promoPump();
                    paint(false);
                  },
                },
                `▶ Film the ${PR.queue.length} versions`,
              ),
            )
          : null,
        PR.waiting.length
          ? h(
              "div",
              { class: "faint", style: { fontSize: "12px", marginTop: "8px" } },
              `${PR.waiting.length} waiting their turn (this page open)`,
            )
          : null,
      ),
    ),
    h("h2", { style: { marginTop: "26px" } }, "Films made"),
    h(
      "div",
      { class: "promo-grid" },
      PR.outs.length ? PR.outs.slice(0, 60).map(promoCard) : h("div", { class: "empty" }, "No promo film yet."),
    ),
  );
}

function promoCard(o: PromoOut) {
  const c = o.cuts;
  const r = c?.render;
  const asked = r?.asked;
  const drift = r?.drift ?? [];
  const url = (n: string) => (o.dir ? `/files/${o.dir}/${n}` : "");
  const v = o.state === "running" || o.state === "queued" ? "run" : o.exit === 0 ? "ok" : o.exit === null ? "none" : "bad";
  const rt = !!r?.realtime || o.env.E2E_RECORD === "1";
  const words = rt
    ? [promoWords({ ...o.env, E2E_RECORD: "1" })]
    : asked
      ? [
          `${asked.width}×${asked.height}`,
          asked.hdr === "on" ? "HDR10" : "SDR",
          `${c?.fps} i/s${asked.fps === "game" ? " (game's)" : ""}`,
          `ratio ${asked.pixelRatio}`,
          `subsampling ${asked.realtimeSubsampling}`,
          `shading ${asked.earthRasterShading}`,
          `raster ${Math.round(Number(asked.scale) * 1000) / 10} %`,
          `flare ${asked.lensFlare}`,
        ]
      : [
          ...Object.entries(o.env).map(([k, x]) => `${k.replace(/^PROMO_/, "").toLowerCase()} ${x}`),
          // (a film without them: made before PV6 — not a run cancelled or still on its way)
          ...(o.cuts ? ["render settings not recorded (before PV6)"] : []),
        ];
  const stills = o.stills.filter((s) => /^frame-/.test(s)).slice(0, 8);
  const list: Shot[] = stills.map((s) => ({
    url: url(s),
    root: o.dir ?? "",
    run: o.film,
    name: s,
    path: `${o.dir}/${s}`,
    mtime: o.at,
    size: 0,
  }));
  return h(
    "div",
    { class: "card promo-card", "data-key": o.key },
    h(
      "div",
      { class: "row", style: { gap: "8px", marginBottom: "8px" } },
      h("span", { class: `dot ${v}` }),
      h("b", {}, o.film.replace(/^promo-/, "")),
      h("span", { class: "faint" }, `${o.where} · ${when(o.at)}`),
      h("span", { class: "grow" }),
      o.run ? h("a", { class: "btn sm", href: `#live/${o.run}` }, "log") : null,
    ),
    h(
      "div",
      { class: "row", style: { gap: "4px", flexWrap: "wrap", marginBottom: "8px" } },
      words.map((w) => h("span", { class: "badge" }, w)),
    ),
    o.videos.length
      ? h("video", { src: url(o.videos[0]!.name), controls: true, preload: "metadata", playsInline: true, class: "promo-video" })
      : h("div", { class: "empty" }, o.state === "running" || o.state === "queued" ? "Filming…" : "No film."),
    o.videos.length > 1
      ? h(
          "div",
          { class: "row", style: { gap: "6px", marginTop: "6px", fontSize: "12px" } },
          o.videos.map((f) => h("a", { href: url(f.name), target: "_blank" }, `${f.name} (${Math.round(f.bytes / 1e6)} MB)`)),
        )
      : null,
    stills.length
      ? h(
          "div",
          { class: "promo-stills" },
          stills.map((s, i) => h("img", { src: url(s), loading: "lazy", onclick: () => openLightbox(list, i), title: s })),
        )
      : null,
    c
      ? h(
          "div",
          { class: "kv", style: { marginTop: "8px", fontSize: "12px" } },
          h("span", {}, "frames"),
          h("span", {}, `${c.frames} (${(c.frames / Math.max(c.fps, 1)).toFixed(1)} s)`),
          h("span", {}, rt ? "between frames" : "a frame"),
          h("span", {}, `${c.renderMs.median ?? "—"} ms median · ${c.renderMs.p95 ?? "—"} p95`),
          r?.measured ? h("span", {}, "game's rate") : null,
          r?.measured ? h("span", {}, `${r.measured.fps} i/s (${r.measured.frames} frames in ${r.measured.s} s)`) : null,
          r?.hdr ? h("span", {}, "HDR10") : null,
          r?.hdr ? h("span", {}, r.hdr.error ? `failed: ${r.hdr.error}` : `brightest ${r.hdr.maxNits} of ${r.hdr.peakNits} cd/m²`) : null,
          h("span", {}, "settings held"),
          h(
            "span",
            {},
            r
              ? drift.length
                ? h("span", { class: "badge bad", title: drift.map((d) => `${d.t} s ${d.what}`).join("\n") }, `${drift.length} drifted`)
                : h("span", { class: "badge ok" }, "all")
              : "—",
          ),
          h("span", {}, "data given up"),
          h("span", {}, `${c.dataGaveUp}${c.blackRetries ? ` · ${c.blackRetries} black frames redrawn` : ""}`),
        )
      : null,
  );
}

// ------------------------------------------------------------------------------------------- proofs & graphs (docs/VERIFICATION-FORMELLE.md)

const proofsPage = createProofsPage({
  h,
  api,
  toast,
  schedule,
  paint,
  launchE2e: async (names, each) => {
    const r = await api<Run>("/api/runs", {
      files: names.map((n) => (n.endsWith(".e2e.test.ts") ? n : `${n}.e2e.test.ts`)),
      where: "here",
      each,
      headless: false,
    });
    liveOf(r);
    toast(`Lancé : ${names.length} E2E sur cette machine`, "ok");
    location.hash = `live/${r.id}`;
  },
  liveProofs: () =>
    [...S.live.values()]
      .filter((l) => l.run.proof)
      .map((l) => ({ id: l.run.id, title: l.run.title, state: l.run.state, started: l.run.started, counts: l.run.counts })),
  adopt: (r) => void liveOf(r as Run),
});

const PAGES: Record<string, () => HTMLElement> = {
  overview,
  monitor: monitorPage,
  run: runPage,
  promo: promoPage,
  live: livePage,
  history: historyPage,
  captures: capturesPage,
  flight: flightPage,
  proofs: proofsPage,
  profiles: profilesPage,
  votes: votesPage,
  campaign: campaignPage,
  report: reportPage,
  page: probePage,
  api: apiPage,
  doc: docPage,
};

document.addEventListener("keydown", (e) => {
  const t = e.target as HTMLElement;
  const typing = t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.id === "screen";
  if (lightbox) {
    if (e.key === "Escape") {
      lightbox = null;
      paintLightbox();
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      lightbox.i = (lightbox.i + (e.key === "ArrowRight" ? 1 : -1) + lightbox.list.length) % lightbox.list.length;
      paintLightbox();
    }
    return;
  }
  if (typing) return;
  // (RM4: the vote keys on the « Votes » view)
  if (view() === "votes" && !e.metaKey && !e.ctrlKey) {
    const k = e.key.toLowerCase();
    if (k === "a" || k === "b" || k === "s") {
      e.preventDefault();
      void castVote(k === "a" ? "A" : k === "b" ? "B" : "same");
      return;
    }
  }
  if (e.key === "/") {
    const f = $("#filter") ?? $("#aq") ?? $("#hq") ?? $("#sq");
    if (f) {
      e.preventDefault();
      f.focus();
    }
  }
  const n = Number(e.key);
  if (n >= 1 && n <= VIEWS.length && !e.metaKey && !e.ctrlKey) location.hash = VIEWS[n - 1]![0];
});

$("#theme")!.addEventListener("click", () => {
  const cur = document.documentElement.dataset.theme;
  const next = cur === "light" ? "dark" : cur === "dark" ? "" : matchMedia("(prefers-color-scheme: light)").matches ? "dark" : "light";
  if (next) document.documentElement.dataset.theme = next;
  else delete document.documentElement.dataset.theme;
  localStorageSet("dash.theme", next);
});
const savedTheme = localStorageGet("dash.theme");
if (savedTheme) document.documentElement.dataset.theme = savedTheme;

wireSparks();
api<{ host: string; commit: string; dirty: boolean; cwd: string; live: Run[] }>("/api/state").then((s) => {
  S.meta = s;
  schedule();
});
connect();
// (a chart zoomed: every chart of the report drawn again on that span)
setZoomListener(() => {
  if (view() === "report") paint(true);
});
paint(true);
// (times like "3 min ago" and elapsed counters move on)
setInterval(() => {
  if (["overview", "monitor", "live", "history"].includes(view()) && !document.querySelector("input:focus, select:focus")) schedule();
}, 5000);
