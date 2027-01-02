// The lab's Earth data shared between its Macs (Sam, 4 Dec 2026: « partager les 2 caches par le réseau d'une manière hyper performante »).
// Each Mac keeps its own whole copy (lib/earth-cache.ts: reads always from its own disk); the network only fills what one lacks:
//   · a tile missing here is asked of the other Macs first (their `scripts/earth-peer.ts` server), before the Internet — the direct cable
//     first, then the house's Wi-Fi: an address that does not answer its headers in PEER_HEADERS_MS is set aside PEER_DOWN_MS, a peer
//     that answers 404 lacks it (its other addresses not asked);
//   · a tile fetched from the Internet is pushed at once to every peer reachable (its gzipped bytes as kept, never recompressed) —
//     the Internet (4G or fibre) slower than the link between the Macs, the copies keep up: a tile is downloaded once for the house
//     (and the IGN, whose limit the Macs share by their one public address, asked once).
// The peers: KERR_EARTH_PEERS (JSON), else ~/.kerr-lab/config.json `earthPeers` — {"kerr-mini": ["http://10.77.0.2:4790",
// "http://192.168.1.25:4790"]}, each peer's addresses in the order tried. E2E_EARTH_PEERS=off: none. Nothing configured: no peer. A Mac
// Sam has reserved (politique.json) is read, never written to: « oui, rouvre la lecture dans les 2 sens » (2 Jan 2027).
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { closed } from "../../../scripts/lib/lab-policy";

/** the port `scripts/earth-peer.ts` listens on */
export const PEER_PORT = 4790;
/** an address that has not answered its headers by then is given up for this request [ms] */
export const PEER_HEADERS_MS = 400;
/** …and set aside that long [ms] (a Mac asleep, the cable pulled out: never a wait on each tile) */
export const PEER_DOWN_MS = 30_000;

export interface PeerMeta {
  status: number;
  type: string;
  url: string;
  range: string | null;
  contentRange: string | null;
  at: string;
  bytes: number;
}

/** a tile's key between the Macs: `<host>/<sha1 of the URL and its range>` — the folder's own layout (earth-cache.ts keyFiles) */
export const KEY_RE = /^([a-z0-9.-]{1,120})\/([0-9a-f]{40})$/;

export type Peers = Record<string, string[]>;

/** The peers set up, a reserved Mac among them: its small server answers, nothing is computed there */
export function peersConfig(): Peers {
  if ((process.env.E2E_EARTH_PEERS ?? "").toLowerCase() === "off") return {};
  try {
    if (process.env.KERR_EARTH_PEERS) return JSON.parse(process.env.KERR_EARTH_PEERS) as Peers;
    const c = JSON.parse(readFileSync(join(homedir(), ".kerr-lab", "config.json"), "utf8")) as { earthPeers?: Peers };
    return c.earthPeers ?? {};
  } catch {
    return {};
  }
}

/** the meta in a header (base64 JSON: a URL may hold any character) */
export const metaHeader = (m: PeerMeta) => Buffer.from(JSON.stringify(m)).toString("base64");
export const metaOf = (h: string | null): PeerMeta | null => {
  if (!h) return null;
  try {
    return JSON.parse(Buffer.from(h, "base64").toString("utf8")) as PeerMeta;
  } catch {
    return null;
  }
};

export interface PeerStats {
  asked: number;
  found: number;
  foundBytes: number;
  pushed: number;
  pushFailed: number;
  /** the addresses set aside, with when they were (a run's diagnosis) */
  down: string[];
}

/** The peers of this machine: `get` a key's kept answer (gzipped body and meta) from the first that has it, `push` one to all — but those Sam
 *  has reserved (~/.kerr-lab/politique.json, scripts/lib/lab-policy.ts; `policy`: another file), whoever starts the run: 1 Jan 2027, tiles had
 *  gone to a reserved Mac because a run had not said « off ». Rules that cannot be read: nothing sent to anybody. */
export function earthPeers(peers: Peers = peersConfig(), policy?: string) {
  const downUntil = new Map<string, number>();
  const stats: PeerStats = { asked: 0, found: 0, foundBytes: 0, pushed: 0, pushFailed: 0, down: [] };
  const names = Object.keys(peers);
  // (read at each push: a Mac reserved while a long run goes on is left alone at once)
  const open = (name: string) => !closed(name, policy);
  const setDown = (addr: string, why: string) => {
    downUntil.set(addr, Date.now() + PEER_DOWN_MS);
    if (stats.down.length < 50) stats.down.push(`${new Date().toISOString().slice(11, 19)} ${addr} ${why}`);
  };
  const usable = (addr: string) => (downUntil.get(addr) ?? 0) < Date.now();

  /** a fetch whose headers must come in `headersMs`, its body then in `bodyMs` */
  async function timed(url: string, init: RequestInit, headersMs: number, bodyMs: number) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), headersMs);
    try {
      const res = await fetch(url, { ...init, signal: ac.signal });
      clearTimeout(t);
      const t2 = setTimeout(() => ac.abort(), bodyMs);
      try {
        return { res, body: new Uint8Array(await res.arrayBuffer()) };
      } finally {
        clearTimeout(t2);
      }
    } finally {
      clearTimeout(t);
    }
  }

  return {
    stats,
    any: names.length > 0,
    async get(key: string): Promise<{ meta: PeerMeta; gz: Uint8Array<ArrayBuffer>; from: string } | null> {
      if (!names.length) return null;
      stats.asked++;
      for (const name of names) {
        for (const addr of peers[name]!) {
          if (!usable(addr)) continue;
          try {
            const { res, body } = await timed(`${addr}/k/${key}`, {}, PEER_HEADERS_MS, 30_000);
            if (res.status === 404) break; // (this peer lacks it: its other addresses would say the same)
            const meta = metaOf(res.headers.get("x-kerr-meta"));
            if (res.status !== 200 || !meta) {
              setDown(addr, `HTTP ${res.status}`);
              continue;
            }
            stats.found++;
            stats.foundBytes += meta.bytes;
            return { meta, gz: body, from: name };
          } catch (e) {
            setDown(addr, (e as Error).name === "AbortError" ? "timeout" : "unreachable");
          }
        }
      }
      return null;
    },
    /** fire and forget: each peer by its first usable address; a reserved one never */
    push(key: string, meta: PeerMeta, gz: Uint8Array<ArrayBuffer>) {
      for (const name of names) {
        if (!open(name)) continue;
        const addr = peers[name]!.find(usable);
        if (!addr) continue;
        void timed(
          `${addr}/k/${key}`,
          { method: "PUT", body: gz, headers: { "x-kerr-meta": metaHeader(meta), "content-type": "application/octet-stream" } },
          5_000,
          30_000,
        ).then(
          ({ res }) => {
            if (res.ok) stats.pushed++;
            else stats.pushFailed++;
          },
          () => {
            stats.pushFailed++;
            setDown(addr, "push failed");
          },
        );
      }
    },
  };
}
