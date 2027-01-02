// The e2e's Earth data on disk (PLAN-J8 J8-T — Sam, 16 Nov 2026: « désactivable, mais activée par défaut … partageables par chaque
// session e2e »): every tile the game asks — the relief, the imagery, the IGN's heights, orthophotos and buildings, OpenFreeMap's vector
// tiles, WorldCover's and Overture's byte ranges, swisstopo's, the USA's — served from a folder shared by every e2e of the machine,
// fetched once by Bun the first time and kept (written whole: a temporary file renamed). The line here is ~4.5 Mb/s: the downloads made
// the scenery's and the IGN's e2e slow and flaky (32 « tiles », 5 « IGN 429 » in E2E-VOLS's history) and forced one IGN e2e at a time.
//
// Through Chrome's Fetch domain (tile-replay.ts's, T8h, generalised): on the page's own session and on every dedicated worker's
// (the scenery's, the building cells', the surface's, the KTX transcoder's — attached as they start, Target.setAutoAttach flatten:
// their fetches are their own targets'). What is kept is what the PWA keeps (src/pwa/rules.ts `classify` → "tile"), plus WorldCover's
// COGs; never the live data (weather, METAR, traffic, the solar wind, Overpass, geocoding — `classify` passes them), never OpenStreetMap's
// own map tiles (their policy), EOX's only as asked (nothing is ever fetched ahead). A Range request is its own answer (206, its
// Content-Range). Kept: the 2xx and the 404s (the IGN's « none there »); anything else passed on to the page as it came. OpenFreeMap's
// `latest` and Overture's releases' listing kept 30 days, the rest for good (a tile's URL names its version).
//
// E2E_EARTH_DATA: `on` (the default: the disk, else the network once), `off` (the network, as before), `offline` (a tile not on the
// disk fails the request and is reported with its URL — the test fails at its close), `refresh` (fetched again, kept anew). The folder:
// KERR_EARTH_DATA, else ~/.kerr-lab/config.json's `earthData`, else ~/Documents/DEV/earth-data — on kerr-mini ~/kerr-lab/earth-data
// (not under ~/Documents: macOS's TCC stops the nightly bench there under launchd). Suspended while `app.offline()` or
// `app.throttle()` holds (their tests measure the network). An e2e that measures the network keeps it: a Service Worker's boot
// (`sw: true` — its fetches are its own target's, not intercepted) and the files whose header says `// Earth data: network`.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { dirname, join } from "node:path";
import { classify } from "../../../src/pwa/rules";
import type { Cdp } from "./cdp";
import { earthPeers, type PeerStats } from "./earth-peers";

type EarthPeers = ReturnType<typeof earthPeers>;

export type EarthDataMode = "on" | "off" | "offline" | "refresh";

/** the mode asked (E2E_EARTH_DATA) — `on` by default since T0's witness passed (16 Nov 2026, earth-cache-witness: the scenery worker's
 *  72 BD TOPO tiles and the cell worker's 6 all from the disk offline at the second boot, the same 32 000 buildings) */
export const EARTH_DATA_DEFAULT: EarthDataMode = "on";
export function earthDataMode(): EarthDataMode {
  const m = (process.env.E2E_EARTH_DATA ?? EARTH_DATA_DEFAULT).toLowerCase();
  return m === "off" || m === "offline" || m === "refresh" ? m : "on";
}

/** the machine's folder: KERR_EARTH_DATA, ~/.kerr-lab/config.json `earthData`, else this lab's own place */
export function earthDataDir(): string {
  if (process.env.KERR_EARTH_DATA) return process.env.KERR_EARTH_DATA;
  try {
    const c = JSON.parse(readFileSync(join(homedir(), ".kerr-lab", "config.json"), "utf8")) as { earthData?: string };
    if (c.earthData) return c.earthData.replace(/^~(?=\/)/, homedir());
  } catch {}
  return /mini/i.test(hostname()) ? join(homedir(), "kerr-lab", "earth-data") : join(homedir(), "Documents", "DEV", "earth-data");
}

/** Whether a test file keeps the network: its header's `// Earth data: network` line (an e2e that measures the downloads). */
export function wantsNetwork(src: string): boolean {
  const head: string[] = [];
  for (const l of src.split("\n")) {
    if (l.startsWith("import ") || l.trim() === "") continue;
    if (!l.startsWith("//")) break;
    head.push(l);
  }
  return head.some((l) => /^\/\/\s*Earth data:\s*network\b/i.test(l));
}

/** whether a URL is kept: a tile as the PWA says, WorldCover's COGs; never OpenStreetMap's map tiles */
export function keptUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.hostname === "tile.openstreetmap.org") return false;
  if (/^esa-worldcover(-s2)?\.s3\.eu-central-1\.amazonaws\.com$/.test(u.hostname)) return true;
  return classify(url, "http://localhost/") === "tile";
}

/** how long a kept answer holds [ms]: OpenFreeMap's `latest` and Overture's releases' listing 30 days, the rest for good */
export function ttlOf(url: string): number {
  try {
    const u = new URL(url);
    if (u.hostname === "tiles.openfreemap.org" && /^\/planet\/?$/.test(u.pathname)) return 30 * 864e5;
    if (u.hostname.startsWith("overturemaps") && /\.json$|release/i.test(u.pathname) && !/\.pmtiles$/.test(u.pathname)) return 30 * 864e5;
  } catch {}
  return Number.POSITIVE_INFINITY;
}

/** a kept answer's files: `<dir>/<host>/<sha1 of the URL and its range>.bin` (gzipped) and `.json` */
export function keyFiles(dir: string, url: string, range: string | null) {
  let host = "other";
  try {
    host = new URL(url).hostname;
  } catch {}
  const h = createHash("sha1")
    .update(range ? `${url}\n${range}` : url)
    .digest("hex");
  const base = join(dir, host, h);
  return { bin: `${base}.bin`, meta: `${base}.json` };
}

interface Meta {
  status: number;
  type: string;
  url: string;
  range: string | null;
  contentRange: string | null;
  at: string;
  bytes: number;
}

/** written whole: a temporary file renamed (two e2e filling the same tile at once never read half of it) */
function writeAtomic(path: string, data: string | Uint8Array) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}

/** A kept answer read: its meta and its bytes, or null (none, or past its time). */
export function readKept(dir: string, url: string, range: string | null): { meta: Meta; body: Uint8Array } | null {
  const f = keyFiles(dir, url, range);
  if (!existsSync(f.meta) || !existsSync(f.bin)) return null;
  try {
    const meta = JSON.parse(readFileSync(f.meta, "utf8")) as Meta;
    if (Date.now() - Date.parse(meta.at) > ttlOf(url)) return null;
    return { meta, body: Bun.gunzipSync(readFileSync(f.bin)) };
  } catch {
    return null;
  }
}

/** a tile's key between the lab's Macs (lib/earth-peers.ts): its files' place under the folder, `<host>/<sha1>` */
export const peerKey = (url: string, range: string | null) => keyFiles("", url, range).bin.replace(/\.bin$/, "");

/** An answer one of the lab's other Macs kept (lib/earth-peers.ts), written here as it came — or null (none has it, or past its time). */
export async function fromPeers(
  dir: string,
  url: string,
  range: string | null,
  peers: Pick<EarthPeers, "get">,
): Promise<{ meta: Meta; body: Uint8Array } | null> {
  const got = await peers.get(peerKey(url, range));
  if (!got || Date.now() - Date.parse(got.meta.at) > ttlOf(url)) return null;
  let body: Uint8Array;
  try {
    body = Bun.gunzipSync(got.gz);
  } catch {
    return null;
  }
  const f = keyFiles(dir, url, range);
  writeAtomic(f.bin, got.gz);
  writeAtomic(f.meta, JSON.stringify(got.meta));
  return { meta: got.meta, body };
}

/** An answer fetched by Bun and kept when it is a 2xx or a 404 (`gz`: its bytes as kept, for the other Macs). */
export async function fetchKeep(
  dir: string,
  url: string,
  range: string | null,
): Promise<{ meta: Meta; body: Uint8Array; gz?: Uint8Array<ArrayBuffer> }> {
  const res = await fetch(url, { headers: { "user-agent": "kerr-e2e earth-data", ...(range ? { range } : {}) } });
  const body = new Uint8Array(await res.arrayBuffer());
  const meta: Meta = {
    status: res.status,
    type: res.headers.get("content-type") ?? "application/octet-stream",
    url,
    range,
    contentRange: res.headers.get("content-range"),
    at: new Date().toISOString(),
    bytes: body.byteLength,
  };
  if (res.ok || res.status === 404) {
    const f = keyFiles(dir, url, range);
    const gz = Bun.gzipSync(body);
    writeAtomic(f.bin, gz);
    writeAtomic(f.meta, JSON.stringify(meta));
    return { meta, body, gz };
  }
  return { meta, body };
}

export interface EarthCounts {
  hits: number;
  misses: number;
  /** bytes served from the disk, fetched by Bun (and kept) */
  hitBytes: number;
  missBytes: number;
  failed: number;
  /** offline mode: the URLs not on the disk */
  missing: string[];
  /** the requests seen, by source (page or worker) */
  bySource: Record<string, number>;
  /** each kept-kind request: its source, its URL, from the disk or not (the witnesses read it) */
  /** each request kept or served: its source, URL, from the disk or not, when [ms since the epoch], the network's time if fetched [ms] */
  log: { src: string; url: string; hit: boolean; nid?: string; at?: number; ms?: number }[];
  /** every request kept or served, by host kind (hostKind), unbounded — the log stops at 20 000, a zone's download asks 50 000: the
   *  host rates read from the log alone covered its first 25 min (j8-zone-paris, 16 Nov 2026) */
  timing: { host: string; hit: boolean; at: number; ms: number }[];
  /** of the hits, those the lab's other Macs gave (lib/earth-peers.ts) — written here as they came —, and their bytes */
  peerHits: number;
  peerBytes: number;
  /** the peers' own counts (asked, found, pushed, set aside), null without any configured */
  peers: PeerStats | null;
  /** the requests answered 404 by `refuse` (a lever: a host « with nothing published there ») */
  refused: number;
  /** the providers' refusals, by host then status (denies); after a host's first 429, its other requests are answered 429 here, not sent */
  denied: Record<string, Record<number, number>>;
  /** the pieces of Overture's buildings answered « gone »: how many, by release (overtureGone) — no far building at those places */
  overtureGone: Record<string, number>;
}

/** the release of Overture's buildings an answer says is no longer there, else null. The bucket keeps its last two or three; the list of them
 *  kept on the disk (never renewed) ends up naming only old ones: a place abroad not on the disk then had no building, and no test said so */
export function overtureGone(url: string, status: number): string | null {
  return status === 404 || status === 403 ? (/overturemaps.*\/tiles\/([\d.-]+)\/buildings\.pmtiles/.exec(url)?.[1] ?? null) : null;
}
/** what a run says of them; "": none */
export function overtureGoneLine(gone: Record<string, number>): string {
  const all = Object.entries(gone);
  if (!all.length) return "";
  const n = all.reduce((a, [, k]) => a + k, 0);
  return `AUCUN BÂTIMENT à certains endroits : liste Overture périmée sur le disque (version ${all.map(([r]) => r).join(", ")} retirée du serveur ; ${n} morceau${n > 1 ? "x" : ""} sans réponse)`;
}

/** a provider's refusal, not an answer about the place: 429 (too many asked), 403, 503 — a retired Overture release has its own line. Given to the
 *  page as it came, it was counted with the tiles received: a run meant to stop at the first one went on (Étretat, 1 Jan 2027) */
export const denies = (url: string, status: number): boolean =>
  (status === 429 || status === 403 || status === 503) && overtureGone(url, status) === null;
/** what a run says of them, by host; "": none */
export function deniedLine(denied: Record<string, Record<number, number>>): string {
  return Object.entries(denied)
    .map(
      ([host, by]) =>
        `${host} ${Object.entries(by)
          .map(([s, n]) => `${s} × ${n}`)
          .join(", ")}`,
    )
    .join(" · ");
}
/** a run refused for asking too much (429) fails: what it saw has tiles missing, and the next one would ask again. null: none */
export function tooManyAsked(denied: Record<string, Record<number, number>>): string | null {
  const hosts = Object.keys(denied).filter((h) => denied[h]![429]);
  return hosts.length
    ? `REFUS 429 (trop de demandes) : ${deniedLine(denied)} — plus rien n'a été demandé à ${hosts.join(", ")} après le premier ; laisser passer un moment avant de recommencer`
    : null;
}

/** the hosts' patterns paused (Fetch.enable); without tiles (`App.boot({ tiles: false })`), the relief's and GIBS's left to the block */
function patterns(tiles: boolean, refuse: string[] = []) {
  const hosts = [
    "*data.geopf.fr*",
    "*tiles.openfreemap.org*",
    "*esa-worldcover*",
    "*tiles.maps.eox.at*",
    "*overturemaps*",
    "*gis.ngdc.noaa.gov*",
    "*ows.emodnet-bathymetry.eu*",
    "*geo.admin.ch*",
    "*basemap.nationalmap.gov*",
    "*tiles.mapterhorn.com*",
    "*mapproxy.terrascope.be*",
    // (Luxembourg's — the ACT's LiDAR terrain, acts3, and its orthophotos, wmts1 —: kept as the PWA's tiles, but not paused until
    // 4 Dec 2026 — every run fetched them from the network: studio-rv8's films over Luxembourg-ville 65 to 155 s, RV8)
    "*geoportail.lu*",
    // (PLAN-CLOTURES-PISCINES-AAA CP6: the cadastre's plots — Etalab's vector tiles —, the plausible walls and fences over France)
    "*openmaptiles.data.gouv.fr*",
    ...(tiles ? ["*s3.amazonaws.com/elevation-tiles*", "*gibs.earthdata.nasa.gov*"] : []),
    // (the URLs refused — earthCache's `refuse` —, paused with the tiles': one Fetch.enable per session, its patterns replace the last)
    ...refuse.map((r) => `*${r}*`),
  ];
  return hosts.map((urlPattern) => ({ urlPattern, requestStage: "Request" as const }));
}

/**
 * The cache on a page and its workers (App.boot, before the page's first navigation). `suspend(true)` lets the requests go to the network
 * (app.offline, app.throttle) and back.
 */
export async function earthCache(
  cdp: Cdp,
  /** `refuse`: URL parts answered 404 on every session (the page, its workers, the Service Worker) — U0's « no pack published » lever */
  o: { tiles: boolean; mode?: EarthDataMode; dir?: string; port?: number; refuse?: string[] },
) {
  const mode = o.mode ?? earthDataMode();
  const dir = o.dir ?? earthDataDir();
  // (the lab's other Macs — lib/earth-peers.ts —: asked before the Internet, given what it brings; not in `offline` — the disk alone, what
  // the test proves — nor `refresh`)
  const peers = mode === "on" ? earthPeers() : null;
  const counts: EarthCounts = {
    hits: 0,
    misses: 0,
    hitBytes: 0,
    missBytes: 0,
    failed: 0,
    missing: [],
    bySource: {},
    log: [],
    timing: [],
    peerHits: 0,
    peerBytes: 0,
    peers: peers?.any ? peers.stats : null,
    refused: 0,
    denied: {},
    overtureGone: {},
  };
  // (off with URLs to refuse: those alone paused, every other request left to Chrome's network — U0's lever)
  if (mode === "off" && !o.refuse?.length)
    return {
      mode,
      dir,
      counts,
      attribute: () => ({ workerFetch: {} as Record<string, string>, pausedOn: {} as Record<string, number>, workersSeen: [] as string[] }),
      attached: () => [] as { sessionId: string; url: string }[],
      suspend: async (_on: boolean) => {},
      stop: async () => {},
    };
  mkdirSync(dir, { recursive: true });
  const pats =
    mode === "off"
      ? (o.refuse ?? []).map((r) => ({ urlPattern: `*${r}*`, requestStage: "Request" as const }))
      : patterns(o.tiles, o.refuse);
  const sessions = new Map<string, string>();
  const attached = new Map<string, string>(); // (the dedicated workers' sessions, their full URL — lib/worker-profile.ts seeds from it)
  // (which worker asked a URL: its own session's Network events — Chrome pauses a dedicated worker's requests on the page's Fetch
  // session too, so the paused request alone says "page"; T0, 16 Nov 2026)
  /** the next WMS-R grid's turn to reach the network [ms] (8 a second, the Service Worker's gentle's) */
  let wmsNext = 0;
  const askedBy = new Map<string, string>(); // (Network requestId → worker: the Fetch pause's networkId names it — two workers may ask one URL)
  const workerFetch: Record<string, string> = {};
  const pausedOn: Record<string, number> = {}; // (which session Chrome paused each request on)
  let suspended = false;
  const call = (sid: string | undefined, method: string, params: object) =>
    (sid ? cdp.sendTo(sid, method, params) : cdp.send(method, params)).catch(() => {});
  const enable = (sid?: string) => call(sid, "Fetch.enable", { patterns: pats });
  const offA = cdp.on("Target.attachedToTarget", (p) => {
    const t = p.targetInfo as { type: string; url: string; title?: string };
    const sid = String(p.sessionId);
    // (the films' own: it posts each HDR10 frame to the director — automation.ts film.hdrPost —, no Earth data of its own)
    if (`${t.url} ${t.title}`.includes("film-post")) return void call(sid, "Runtime.runIfWaitingForDebugger", {});
    sessions.set(sid, t.url.split("/").pop() || t.type);
    if (t.type === "worker") attached.set(sid, t.url);
    void (async () => {
      if (t.type === "worker" || t.type === "shared_worker") {
        const name = sessions.get(sid)!;
        await cdp.sendTo(sid, "Network.enable").catch(() => {});
        if (!suspended)
          workerFetch[name] = await cdp.sendTo(sid, "Fetch.enable", { patterns: pats }).then(
            () => "enabled",
            (e: unknown) => `refused: ${String(e).slice(0, 120)}`,
          );
      }
      await call(sid, "Runtime.runIfWaitingForDebugger", {});
    })();
  });
  const offN = cdp.on("Network.requestWillBeSent", (p, sid) => {
    const w = sid && sessions.get(sid);
    if (w) askedBy.set(String(p.requestId), w);
  });
  /** a request paused — the page's, a worker's (on the page's session or its own), the Service Worker's (its own target) —: let go,
   *  served from the disk, or fetched once and kept; `reply` answers on the session it was paused on */
  const tooMany = (requestId: string, responseCode = 429) => ({
    requestId,
    responseCode,
    responseHeaders: [{ name: "access-control-allow-origin", value: "*" }],
    body: "",
  });
  const paused = (raw: Record<string, unknown>, src: string, reply: (method: string, params: object) => Promise<unknown>) => {
    const p = raw as { requestId: string; networkId?: string; request: { url: string; method: string; headers: Record<string, string> } };
    counts.bySource[src] = (counts.bySource[src] ?? 0) + 1;
    pausedOn[src] = (pausedOn[src] ?? 0) + 1;
    void (async () => {
      const url = p.request.url;
      if (o.refuse?.some((r) => url.includes(r))) {
        counts.refused++;
        const body = Buffer.from("not found").toString("base64");
        const h = [{ name: "access-control-allow-origin", value: "*" }];
        return void reply("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 404, responseHeaders: h, body });
      }
      const range = p.request.headers.Range ?? p.request.headers.range ?? null;
      if (suspended || mode === "off" || p.request.method !== "GET" || !keptUrl(url))
        return void reply("Fetch.continueRequest", { requestId: p.requestId });
      try {
        let got = mode === "refresh" ? null : readKept(dir, url, range);
        // (not here: one of the lab's other Macs — the cable, then the Wi-Fi —, before the Internet)
        if (!got && peers?.any) {
          got = await fromPeers(dir, url, range, peers);
          if (got) {
            counts.peerHits++;
            counts.peerBytes += got.body.byteLength;
          }
        }
        if (got) {
          counts.hits++;
          counts.hitBytes += got.body.byteLength;
          if (counts.log.length < 20_000) counts.log.push({ src, url, hit: true, nid: p.networkId, at: Date.now() });
          counts.timing.push({ host: hostKind(url), hit: true, at: Date.now(), ms: 0 });
        } else if (mode === "offline") {
          counts.missing.push(url);
          console.error(`  e2e Earth data (offline): not on the disk — ${url}${range ? ` [${range}]` : ""}`);
          return void reply("Fetch.failRequest", { requestId: p.requestId, errorReason: "InternetDisconnected" });
        } else {
          // (a WMS-R grid not on the disk: spaced 125 ms apart here — the Service Worker's own spacing lifted for a zone in the e2e,
          // lib/app.ts wmsSpacingLifted: the IGN still asked at the player's pace)
          if (url.includes("data.geopf.fr/wms-r")) {
            const at = Math.max(Date.now(), wmsNext);
            wmsNext = at + 125;
            if (at > Date.now()) await new Promise((done) => setTimeout(done, at - Date.now()));
          }
          const host = new URL(url).hostname;
          if (counts.denied[host]?.[429]) return void reply("Fetch.fulfillRequest", tooMany(p.requestId));
          const t0 = Date.now();
          const fetched = await fetchKeep(dir, url, range);
          if (denies(url, fetched.meta.status)) {
            counts.denied[host] ??= {};
            const by = counts.denied[host];
            if (!by[fetched.meta.status]) console.error(`  ⚠ ${host} refuse : ${fetched.meta.status} — ${url.slice(0, 160)}`);
            by[fetched.meta.status] = (by[fetched.meta.status] ?? 0) + 1;
            return void reply("Fetch.fulfillRequest", tooMany(p.requestId, fetched.meta.status));
          }
          got = fetched;
          // (kept: given at once to the lab's other Macs — a tile downloaded once for the house)
          if (fetched.gz && peers?.any) peers.push(peerKey(url, range), fetched.meta, fetched.gz);
          counts.misses++;
          counts.missBytes += got.body.byteLength;
          if (counts.log.length < 20_000) counts.log.push({ src, url, hit: false, nid: p.networkId, at: t0, ms: Date.now() - t0 });
          counts.timing.push({ host: hostKind(url), hit: false, at: t0, ms: Date.now() - t0 });
        }
        const release = overtureGone(url, got.meta.status);
        if (release) {
          const first = !Object.keys(counts.overtureGone).length;
          counts.overtureGone[release] = (counts.overtureGone[release] ?? 0) + 1;
          if (first) console.error(`  ⚠ ${overtureGoneLine(counts.overtureGone)}`);
        }
        const h = [
          { name: "content-type", value: got.meta.type },
          { name: "access-control-allow-origin", value: "*" },
          { name: "access-control-expose-headers", value: "content-range, content-length" },
          { name: "cache-control", value: "no-store" },
          ...(got.meta.contentRange ? [{ name: "content-range", value: got.meta.contentRange }] : []),
        ];
        await reply("Fetch.fulfillRequest", {
          requestId: p.requestId,
          responseCode: got.meta.status,
          responseHeaders: h,
          body: Buffer.from(got.body).toString("base64"),
        });
      } catch {
        // (the host refused, the page gone, the request cancelled: failed, as the network would)
        counts.failed++;
        await reply("Fetch.failRequest", { requestId: p.requestId, errorReason: "Failed" });
      }
    })();
  };
  const offP = cdp.on("Fetch.requestPaused", (raw, sid) =>
    paused(raw, sid ? (sessions.get(sid) ?? "worker") : "page", (m, q) => call(sid, m, q)),
  );
  /** the log's and bySource's sources resolved: a URL a worker's own session saw asked is that worker's, whichever session paused it */
  const attribute = () => {
    counts.bySource = {};
    for (const r of counts.log) {
      const w = r.nid && askedBy.get(r.nid);
      if (r.src === "page" && w) r.src = w;
      counts.bySource[r.src] = (counts.bySource[r.src] ?? 0) + 1;
    }
    return { workerFetch, pausedOn, workersSeen: [...new Set(sessions.values())] };
  };
  // (the Service Worker's own fetches — a zone's download, its tiles' cache filled —: another DevTools target, not the page's child —
  // attached by its own socket as it appears (the browser's target list read every second), Fetch enabled there; PLAN-J8 J8-6 (b),
  // Sam's decision of 16 Nov 2026: a zone downloaded once for every e2e)
  const swSockets = new Map<string, { ws: WebSocket; send: (method: string, params: object) => Promise<unknown> }>();
  const swAttach = async () => {
    if (!o.port) return;
    const list = await fetch(`http://127.0.0.1:${o.port}/json`)
      .then((r) => r.json() as Promise<{ id: string; type: string; webSocketDebuggerUrl?: string }[]>)
      .catch(() => []);
    for (const t of list) {
      if (t.type !== "service_worker" || !t.webSocketDebuggerUrl || swSockets.has(t.id)) continue;
      const ws = new WebSocket(t.webSocketDebuggerUrl);
      let next = 1;
      const waiting = new Map<number, (v: unknown) => void>();
      const send = (method: string, params: object) =>
        new Promise<unknown>((ok) => {
          const id = next++;
          waiting.set(id, ok);
          try {
            ws.send(JSON.stringify({ id, method, params }));
          } catch {
            ok(null);
          }
          setTimeout(() => waiting.delete(id) && ok(null), 30_000);
        });
      ws.onmessage = (m) => {
        const d = JSON.parse(String(m.data)) as { id?: number; method?: string; params?: Record<string, unknown> };
        if (d.id) waiting.get(d.id)?.(d);
        if (d.id) waiting.delete(d.id);
        if (d.method === "Fetch.requestPaused" && d.params) paused(d.params, "service-worker", send);
      };
      ws.onclose = () => swSockets.delete(t.id);
      swSockets.set(t.id, { ws, send });
      await new Promise((ok) => {
        ws.onopen = ok;
        ws.onerror = ok;
      });
      if (!suspended) workerFetch["service-worker"] = (await send("Fetch.enable", { patterns: pats })) ? "enabled" : "refused";
    }
  };
  const swTimer = o.port ? setInterval(() => void swAttach(), 1000) : null;
  await enable();
  await cdp.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  return {
    mode,
    dir,
    counts,
    /** the cache let go (true) — the requests to the network — or taken back (false) */
    async suspend(on: boolean) {
      suspended = on;
      for (const sid of [undefined, ...sessions.keys()]) await (on ? call(sid, "Fetch.disable", {}) : enable(sid));
      for (const w of swSockets.values()) await w.send(on ? "Fetch.disable" : "Fetch.enable", on ? {} : { patterns: pats });
    },
    attribute,
    /** the dedicated workers attached so far (Chrome tells a later Target.setAutoAttach only of the new ones) */
    attached: () => [...attached].map(([sessionId, url]) => ({ sessionId, url })),
    async stop() {
      offA();
      offP();
      offN();
      if (swTimer) clearInterval(swTimer);
      for (const w of swSockets.values()) w.ws.close();
      swSockets.clear();
      await call(undefined, "Fetch.disable", {});
    },
  };
}

/** a request's host, the Géoplateforme's split by service (its WMS-R grids, its WMTS orthophotos, its BD TOPO: one budget in sw.ts) */
export function hostKind(u: string): string {
  try {
    const h = new URL(u).hostname;
    if (h !== "data.geopf.fr") return h;
    return u.includes("/BDTOPO/") ? "geopf BD TOPO" : u.includes("wms-r") ? "geopf WMS-R" : /wmts/i.test(u) ? "geopf WMTS" : "geopf other";
  } catch {
    return "?";
  }
}
/** The network's requests by host (PLAN-J8 J8-9 (3): each host's measured rate), over the whole run (EarthCounts.timing): how many
 *  fetched (n), their span [s] — first start to last end — and rate over it [/s], their time on the wire (median, 95th) [ms]; how many
 *  served from the disk (disk) — a run partly on the disk is no cold download's time */
export function hostStats(counts: Pick<EarthCounts, "timing">) {
  const by = new Map<string, { n: number; disk: number; t0: number; t1: number; ms: number[] }>();
  for (const r of counts.timing) {
    const b = by.get(r.host) ?? { n: 0, disk: 0, t0: Number.POSITIVE_INFINITY, t1: 0, ms: [] };
    by.set(r.host, b);
    if (r.hit) {
      b.disk++;
      continue;
    }
    b.n++;
    b.t0 = Math.min(b.t0, r.at);
    b.t1 = Math.max(b.t1, r.at + r.ms);
    b.ms.push(r.ms);
  }
  const q = (a: number[], f: number) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(f * a.length))] ?? 0;
  return [...by].map(([host, b]) => {
    const span = b.n ? Math.max(0.001, (b.t1 - b.t0) / 1000) : 0;
    return {
      host,
      n: b.n,
      disk: b.disk,
      spanS: Math.round(span),
      perS: span ? +(b.n / span).toFixed(2) : 0,
      p50ms: q(b.ms, 0.5),
      p95ms: q(b.ms, 0.95),
    };
  });
}
