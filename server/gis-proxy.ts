// The GIS viewer's proxy (docs/PLAN-GIS-VIEWER-AAA.md §6, Sam's decision of 5 Dec 2026): a player's WMS, WMTS, XYZ or
// KML source that sends no CORS header, or is served over plain http (refused from the HTTPS page: mixed content), is
// fetched here and handed back with CORS — served by the dev server (server.ts, /gis-proxy) and by the room server in
// production (server/main.ts, stream.samlepirate.org/gis-proxy).
//
// It is a public door onto the server's network, so it opens onto the public Internet only:
// - GET of an http(s) URL on an ordinary port; its host resolved and refused if any address is private, loopback,
//   link-local, CGNAT, multicast or reserved (the containers' network, the host, cloud metadata) — and each redirect
//   (at most 3) checked again the same way;
// - asked only by the game's own pages (their Origin), at a bounded pace per player, a few at once;
// - answers bounded in size and time, of the kinds a GIS source sends (images, XML/KML/KMZ, JSON, text); never a page:
//   HTML is handed back as text, every answer under `sandbox` CSP and `nosniff`; cookies and credentials neither sent
//   nor passed back; the URL asked never logged with its query (a key may be in it).
// Pure of the network for its tests: `fetch` and `lookup` given.

import { isIP } from "node:net";

export const GIS_PROXY = {
  /** the largest answer [bytes] (a KMZ of a few textured models, a big capabilities document) */
  maxBytes: 32 * 2 ** 20,
  /** the whole fetch, redirects included [ms] */
  timeoutMs: 20_000,
  redirects: 3,
  /** per player: a bucket of asks refilled at `rate` per second, and at most `open` at once */
  rate: 40,
  burst: 160,
  open: 24,
  ports: new Set(["", "80", "443", "8080", "8443", "8000", "8081", "8888", "9000"]),
};

const KINDS =
  /^(image\/|application\/(xml|vnd\.ogc\.|vnd\.google-earth\.|zip|x-zip|json|geo\+json|octet-stream|gml)|text\/(xml|plain|html|csv|javascript))/i;

/** Whether an IP address is one the proxy must never reach. */
export function privateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const p = ip.split(".").map(Number);
    const [a, b] = [p[0]!, p[1]!];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && p[2] === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    if (s === "::" || s === "::1") return true;
    // (an IPv4 inside: judged as one)
    const m = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (m) return privateAddress(m[1]!);
    const head = Number.parseInt(s.split(":")[0] || "0", 16);
    return (head & 0xfe00) === 0xfc00 || (head & 0xffc0) === 0xfe80 || (head & 0xff00) === 0xff00 || s.startsWith("64:ff9b:");
  }
  return true;
}

export type Lookup = (host: string) => Promise<string[]>;

/** Why a URL may not be fetched (null: it may) — its scheme, port and every address of its host. */
export async function refuseUrl(raw: string, lookup: Lookup): Promise<string | null> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return "not a URL";
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return "only http and https";
  if (u.username || u.password) return "no credentials in the URL";
  if (!GIS_PROXY.ports.has(u.port)) return `port ${u.port} not allowed`;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!host || /^localhost$|\.local$|\.internal$|\.localhost$/i.test(host)) return "a local host";
  let addrs: string[];
  if (isIP(host)) addrs = [host];
  else {
    try {
      addrs = await lookup(host);
    } catch {
      return "host not found";
    }
  }
  if (!addrs.length) return "host not found";
  if (addrs.some(privateAddress)) return "a private address";
  return null;
}

interface Bucket {
  tokens: number;
  at: number;
  open: number;
}

/** The proxy: `handle(req, address)` answers a `/gis-proxy?url=…` request. */
export function createGisProxy(o: {
  allowedOrigin: (origin: string) => boolean;
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  lookup?: Lookup;
  now?: () => number;
  log?: (m: string) => void;
}) {
  const get = o.fetch ?? fetch;
  const lookup: Lookup =
    o.lookup ??
    (async (h) => {
      const dns = await import("node:dns/promises");
      return (await dns.lookup(h, { all: true })).map((a) => a.address);
    });
  const now = o.now ?? (() => performance.now());
  const buckets = new Map<string, Bucket>();
  const cors = (origin: string | null): Record<string, string> => ({
    "access-control-allow-origin": origin ?? "*",
    vary: "Origin",
    "access-control-expose-headers": "Content-Type, Content-Length, X-Gis-Final-Url",
    "x-content-type-options": "nosniff",
    "content-security-policy": "sandbox; default-src 'none'",
    "referrer-policy": "no-referrer",
  });
  const fail = (status: number, why: string, origin: string | null) =>
    new Response(JSON.stringify({ error: why }), { status, headers: { ...cors(origin), "content-type": "application/json" } });

  async function handle(req: Request, address: string): Promise<Response> {
    const origin = req.headers.get("origin");
    if (req.method === "OPTIONS")
      return new Response(null, { status: 204, headers: { ...cors(origin), "access-control-allow-methods": "GET", "access-control-max-age": "86400" } });
    if (req.method !== "GET") return fail(405, "GET only", origin);
    // (a page asking its own server's proxy — the dev server on localhost — sends no Origin with a GET: the browser's
    // Sec-Fetch-Site says it is the same origin, that origin the request's own; e2e gis-hosted run 20261206-003149 refused before)
    const from = origin ?? (req.headers.get("sec-fetch-site") === "same-origin" ? new URL(req.url).origin : null);
    if (!from || !o.allowedOrigin(from)) return fail(403, "the game's pages only", origin);
    const raw = new URL(req.url).searchParams.get("url");
    if (!raw) return fail(400, "url missing", origin);
    // the pace: a bucket per player
    const t = now();
    const b = buckets.get(address) ?? { tokens: GIS_PROXY.burst, at: t, open: 0 };
    b.tokens = Math.min(GIS_PROXY.burst, b.tokens + ((t - b.at) / 1000) * GIS_PROXY.rate);
    b.at = t;
    buckets.set(address, b);
    if (b.tokens < 1 || b.open >= GIS_PROXY.open) return fail(429, "too many requests", origin);
    b.tokens -= 1;
    b.open++;
    if (buckets.size > 10_000) for (const [k, v] of buckets) if (v.open === 0 && t - v.at > 60_000) buckets.delete(k);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), GIS_PROXY.timeoutMs);
    try {
      let url = raw;
      let res: Response | null = null;
      for (let hop = 0; hop <= GIS_PROXY.redirects; hop++) {
        const why = await refuseUrl(url, lookup);
        if (why) return fail(403, why, origin);
        res = await get(url, {
          redirect: "manual",
          signal: ctl.signal,
          headers: { "user-agent": "kerr-gis-proxy (samlepirate.org)", accept: req.headers.get("accept") ?? "*/*" },
        });
        if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
          url = new URL(res.headers.get("location")!, url).toString();
          res = null;
          continue;
        }
        break;
      }
      if (!res) return fail(508, "too many redirects", origin);
      // (a type that is no media type — developers.google.com sends its KMZ as « None », e2e gis-hosted run 20261206-004638 —:
      // as if none were given, bytes)
      const given = (res.headers.get("content-type") ?? "").split(";")[0]!.trim();
      const valid = /^[\w.+-]+\/[\w.+-]+$/.test(given);
      const type = valid ? given : "application/octet-stream";
      if (!KINDS.test(type)) return fail(415, `not a GIS answer (${type})`, origin);
      const len = Number(res.headers.get("content-length") ?? 0);
      if (len > GIS_PROXY.maxBytes) return fail(413, "too large", origin);
      // the body read whole, bounded (a lying Content-Length too)
      const reader = res.body?.getReader();
      const parts: Uint8Array[] = [];
      let size = 0;
      if (reader)
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > GIS_PROXY.maxBytes) {
            ctl.abort();
            return fail(413, "too large", origin);
          }
          parts.push(value);
        }
      const body = new Uint8Array(size);
      let at = 0;
      for (const p of parts) {
        body.set(p, at);
        at += p.byteLength;
      }
      const headers: Record<string, string> = {
        ...cors(origin),
        "content-type": /^text\/(html|javascript)/i.test(type)
          ? "text/plain; charset=utf-8"
          : valid
            ? (res.headers.get("content-type") ?? type)
            : type,
        "cache-control": res.ok ? (res.headers.get("cache-control") ?? "public, max-age=3600") : "no-store",
        "x-gis-final-url": url === raw ? "" : new URL(url).origin,
      };
      return new Response(body, { status: res.status, headers });
    } catch (e) {
      const aborted = (e as Error).name === "AbortError";
      // (the host only: the query may carry a key)
      let host = "?";
      try {
        host = new URL(raw).host;
      } catch {}
      o.log?.(`[gis-proxy] ${host}: ${aborted ? "timeout" : (e as Error).message}`);
      return fail(aborted ? 504 : 502, aborted ? "timeout" : "upstream unreachable", origin);
    } finally {
      clearTimeout(timer);
      b.open--;
    }
  }
  return { handle };
}
