// The game played in a Chrome served by the lab's Earth data on disk (Sam, 4 Dec 2026: « le cache actuel du lab, est-ce que je pourrais
// l'utiliser quand je suis sur samlepirate.org ? »). The e2e's interception (tests/e2e/lib/earth-cache.ts — the relief, the imagery, the
// IGN's heights, orthophotos and buildings, OpenFreeMap, Overture, WorldCover, swisstopo…) on an ordinary Chrome window: a tile on the
// disk comes from the disk, any other is fetched once by Bun and kept there — for the next game and the next e2e. The site is not changed:
// the tiles' URLs are the same whoever serves the page. Shaders, GPU uploads, live data (weather, traffic, METAR) are untouched.
//
//   bun scripts/play-cached.ts                      samlepirate.org, the machine's earth-data folder (earthDataDir)
//   bun scripts/play-cached.ts --url http://localhost:3000/
//   bun scripts/play-cached.ts --mode offline       a tile not on the disk fails (to see what a zone lacks); also off, refresh
//   bun scripts/play-cached.ts --install            the launcher: ~/Applications/Kerr (cache labo).app, double-clicked from the Dock
//
// Its own Chrome profile, kept (~/.kerr-lab/play-profile: Chrome refuses remote debugging on the default one): its saves, settings,
// keys and offline zones are its own. Every tab is served (each page target attached as it appears; the Service Worker by the first).
// Chrome closed → the script ends; the script ended (Ctrl-C) → Chrome closed. Not under the lab's Chrome lock: a game and an e2e on the
// same Mac share its GPU — do not measure while playing.
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Cdp } from "../tests/e2e/lib/cdp";
import { type EarthDataMode, earthCache, earthDataDir } from "../tests/e2e/lib/earth-cache";
import { CHROME } from "./lib/procs";

const argv = process.argv.slice(2);
const arg = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const URL_ = arg("--url") ?? "https://samlepirate.org/";
const MODE = (arg("--mode") ?? "on") as EarthDataMode;
const PORT = Number(arg("--port") ?? 9290);
const PROFILE = arg("--profile") ?? join(homedir(), ".kerr-lab", "play-profile");
const DIR = earthDataDir();

if (argv.includes("--install")) {
  install();
  process.exit(0);
}

/** the launcher: a minimal .app whose executable runs this script with Bun, its output in ~/.kerr-lab/play-cached.log */
function install() {
  const app = join(homedir(), "Applications", "Kerr (cache labo).app");
  const macos = join(app, "Contents", "MacOS");
  mkdirSync(macos, { recursive: true });
  const bun = process.execPath;
  // (this file, the sources' or a bundle's — `bun build scripts/play-cached.ts --target=bun` copied to a Mac whose clone is not current:
  // ~/.kerr-lab/play-cached.js there, the launcher then independent of the clone)
  const script = import.meta.path;
  const log = join(homedir(), ".kerr-lab", "play-cached.log");
  writeFileSync(
    join(app, "Contents", "Info.plist"),
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Kerr (cache labo)</string>
  <key>CFBundleIdentifier</key><string>org.samlepirate.kerr.play-cached</string>
  <key>CFBundleExecutable</key><string>play-cached</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSUIElement</key><true/>
</dict></plist>
`,
  );
  const exe = join(macos, "play-cached");
  writeFileSync(
    exe,
    `#!/bin/zsh
# (written by bun scripts/play-cached.ts --install — the game on ${URL_}, its tiles from ${DIR})
mkdir -p "$HOME/.kerr-lab"
exec "${bun}" "${script}" >> "${log}" 2>&1
`,
  );
  chmodSync(exe, 0o755);
  console.log(`launcher: ${app}\n  runs ${script}\n  log ${log}`);
}

type Target = { id: string; type: string; url: string; webSocketDebuggerUrl?: string };
const targets = () =>
  fetch(`http://127.0.0.1:${PORT}/json`)
    .then((r) => r.json() as Promise<Target[]>)
    .catch(() => null);

/** a DevTools connection to one page target, as much of lib/cdp.ts's Cdp as earthCache uses */
async function connect(wsUrl: string): Promise<Cdp & { closed: Promise<void> }> {
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, fail) => {
    ws.onopen = ok;
    ws.onerror = fail;
  });
  let id = 0;
  const pending = new Map<number, (v: unknown) => void>();
  const listeners = new Map<string, Set<(p: Record<string, unknown>, sid?: string) => void>>();
  let closed!: () => void;
  const closedP = new Promise<void>((ok) => (closed = ok));
  ws.onclose = () => {
    for (const ok of pending.values()) ok(null);
    pending.clear();
    closed();
  };
  ws.onmessage = (m) => {
    const d = JSON.parse(String(m.data));
    if (d.method) for (const fn of listeners.get(d.method) ?? []) fn(d.params, d.sessionId);
    if (d.id) {
      pending.get(d.id)?.(d.result ?? d);
      pending.delete(d.id);
    }
  };
  const send = <T>(method: string, params: object = {}, _t?: number, sessionId?: string) =>
    new Promise<T>((ok, fail) => {
      if (ws.readyState !== WebSocket.OPEN) return fail(new Error("closed"));
      const k = ++id;
      pending.set(k, ok as (v: unknown) => void);
      ws.send(JSON.stringify(sessionId ? { id: k, method, params, sessionId } : { id: k, method, params }));
    });
  return {
    send: (m, p, t) => send(m, p, t),
    sendTo: (sid, m, p, t) => send(m, p, t, sid),
    errors: [],
    port: PORT,
    on: (method, fn) => {
      if (!listeners.has(method)) listeners.set(method, new Set());
      listeners.get(method)!.add(fn);
      return () => listeners.get(method)?.delete(fn);
    },
    close: () => ws.close(),
    offline: async () => 0,
    throttle: async () => 0,
    quit: async () => ws.close(),
    closed: closedP,
  } as Cdp & { closed: Promise<void> };
}

// ---- Chrome: this profile's, already open (the launcher clicked twice) or started now
let chrome: ReturnType<typeof Bun.spawn> | null = null;
if (!(await targets())) {
  mkdirSync(PROFILE, { recursive: true });
  chrome = Bun.spawn(
    [
      CHROME,
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${PROFILE}`,
      "--no-first-run",
      "--no-default-browser-check",
      "about:blank",
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  for (let i = 0; i < 150 && !(await targets())?.some((t) => t.type === "page"); i++) await Bun.sleep(100);
}
if (!(await targets())) {
  console.error(`play-cached: Chrome did not answer on port ${PORT} (${CHROME})`);
  process.exit(1);
}
const end = () => {
  chrome?.kill();
  process.exit(0);
};
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(sig, end);

console.log(`${new Date().toISOString()} play-cached: ${URL_} — tiles from ${DIR} (${MODE}), profile ${PROFILE}`);

// ---- every page target served: the first one also attaches the Service Worker (its own target — one interceptor, not one per tab)
const served = new Map<string, Awaited<ReturnType<typeof earthCache>>>();
let swOwner: string | null = null;
let first = true;
async function attachPages() {
  for (const t of (await targets()) ?? []) {
    if (t.type !== "page" || !t.webSocketDebuggerUrl || served.has(t.id)) continue;
    try {
      const cdp = await connect(t.webSocketDebuggerUrl);
      const withSw = swOwner === null;
      if (withSw) swOwner = t.id;
      const ec = await earthCache(cdp, { tiles: true, mode: MODE, dir: DIR, port: withSw ? PORT : undefined });
      served.set(t.id, ec);
      if (first) {
        first = false;
        await cdp.send("Page.navigate", { url: URL_ });
      }
      void cdp.closed.then(async () => {
        await ec.stop().catch(() => {});
        served.delete(t.id);
        if (swOwner === t.id) swOwner = null;
      });
    } catch {
      /* (a tab closing as it appeared: the next pass) */
    }
  }
}
await attachPages();
const poll = setInterval(() => void attachPages(), 1000);

// ---- a line every minute: what the disk served, what the network gave (and the disk kept)
let last = "";
const mb = (b: number) => (b / 1048576).toFixed(1);
const report = setInterval(() => {
  let hits = 0,
    misses = 0,
    hitB = 0,
    missB = 0,
    failed = 0;
  for (const ec of served.values()) {
    hits += ec.counts.hits;
    misses += ec.counts.misses;
    hitB += ec.counts.hitBytes;
    missB += ec.counts.missBytes;
    failed += ec.counts.failed;
  }
  const line = `disk ${hits} (${mb(hitB)} MB) · network ${misses} (${mb(missB)} MB, kept) · failed ${failed} · tabs ${served.size}`;
  if (line !== last) console.log(`${new Date().toISOString().slice(11, 19)} ${line}`);
  last = line;
}, 60_000);

// ---- Chrome closed → the end
if (chrome) await chrome.exited;
else while (await targets()) await Bun.sleep(2000);
clearInterval(poll);
clearInterval(report);
console.log(`${new Date().toISOString()} play-cached: Chrome closed`);
process.exit(0);
