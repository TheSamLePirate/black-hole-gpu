import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { privateAddress, serve } from "../scripts/earth-peer";
import { fromPeers, keyFiles, peerKey, readKept } from "./e2e/lib/earth-cache";
import { earthPeers, metaHeader, type PeerMeta, peersConfig } from "./e2e/lib/earth-peers";

// The lab's Earth data shared between its Macs (tests/e2e/lib/earth-peers.ts, scripts/earth-peer.ts — Sam, 4 Dec 2026): a tile one Mac
// lacks taken from the other's server and written here as it came; a tile fetched pushed to the other; a key that is not its meta's
// refused; a peer that does not answer set aside, its next address tried; only the private networks served.

const a = mkdtempSync(join(tmpdir(), "kerr-peer-a-")),
  b = mkdtempSync(join(tmpdir(), "kerr-peer-b-"));
const { server } = serve(a, 0);
const base = `http://127.0.0.1:${server.port}`;
afterAll(() => {
  server.stop(true);
  rmSync(a, { recursive: true, force: true });
  rmSync(b, { recursive: true, force: true });
});

const metaFor = (url: string, body: Uint8Array): PeerMeta => ({
  status: 200,
  type: "image/png",
  url,
  range: null,
  contentRange: null,
  at: new Date().toISOString(),
  bytes: body.byteLength,
});
function keep(dir: string, url: string, body: Uint8Array<ArrayBuffer>) {
  const f = keyFiles(dir, url, null);
  mkdirSync(dirname(f.bin), { recursive: true });
  writeFileSync(f.bin, Bun.gzipSync(body));
  writeFileSync(f.meta, JSON.stringify(metaFor(url, body)));
}

test("only the private networks: the cable, the house, Tailscale, this machine", () => {
  for (const ip of [
    "127.0.0.1",
    "10.77.0.2",
    "192.168.1.25",
    "169.254.209.30",
    "172.20.1.1",
    "100.101.1.2",
    "::1",
    "::ffff:10.77.0.1",
    "fe80::1",
  ])
    expect(privateAddress(ip)).toBe(true);
  for (const ip of ["90.51.123.27", "8.8.8.8", "172.32.0.1", "100.128.0.1", "2a01:cb00::1"]) expect(privateAddress(ip)).toBe(false);
});

test("a Mac Sam has reserved is read, never written to; not reserved, both; « off »: neither", async () => {
  const policy = join(b, "politique.json");
  const body = new TextEncoder().encode("a reserved Mac's tile ".repeat(100));
  // (what a peer is sent, whatever it does with it)
  const sent: string[] = [];
  const spy = Bun.serve({
    port: 0,
    fetch: (req) => {
      sent.push(req.method);
      return fetch(new Request(`${base}${new URL(req.url).pathname}`, req));
    },
  });
  const set = { "kerr-mini": [`http://127.0.0.1:${spy.port}`] };
  const round = async (n: number, rules: string) => {
    writeFileSync(policy, rules);
    sent.length = 0;
    const has = `https://tiles.mapterhorn.com/12/2100/${n}.webp`,
      lacks = `https://tiles.mapterhorn.com/12/2200/${n}.webp`;
    keep(a, has, body);
    const peers = earthPeers(set, policy);
    const got = await fromPeers(b, has, null, peers);
    peers.push(peerKey(lacks, null), metaFor(lacks, body), Bun.gzipSync(body));
    for (let i = 0; i < 25 && !peers.stats.pushed; i++) await Bun.sleep(10);
    return { read: !!got, kept: !!readKept(b, has, null), written: !!readKept(a, lacks, null), sent: [...sent] };
  };
  try {
    const reserved = JSON.stringify({ reserved: { "kerr-mini": { for: "another project" } } });
    expect(await round(1, reserved)).toEqual({ read: true, kept: true, written: false, sent: ["GET"] });
    expect(await round(2, JSON.stringify({ reserved: {} }))).toEqual({ read: true, kept: true, written: true, sent: ["GET", "PUT"] });
    // (rules that cannot be read: written to by nobody)
    expect(await round(3, "{")).toEqual({ read: true, kept: true, written: false, sent: ["GET"] });
  } finally {
    spy.stop(true);
  }
  const was = [process.env.KERR_EARTH_PEERS, process.env.E2E_EARTH_PEERS] as const;
  try {
    process.env.KERR_EARTH_PEERS = JSON.stringify(set);
    delete process.env.E2E_EARTH_PEERS;
    expect(peersConfig()).toEqual(set);
    process.env.E2E_EARTH_PEERS = "off";
    expect(peersConfig()).toEqual({});
  } finally {
    for (const [i, k] of (["KERR_EARTH_PEERS", "E2E_EARTH_PEERS"] as const).entries()) {
      if (was[i] === undefined) delete process.env[k];
      else process.env[k] = was[i];
    }
  }
});

test("a tile missing here comes from the peer, written here as it came", async () => {
  const url = "https://tiles.mapterhorn.com/12/2100/1490.webp";
  const body = new TextEncoder().encode("relief bytes ".repeat(500));
  keep(a, url, body);
  expect(readKept(b, url, null)).toBeNull();
  const peers = earthPeers({ mini: [base] });
  const got = await fromPeers(b, url, null, peers);
  expect(got?.body).toEqual(body);
  expect(readKept(b, url, null)?.body).toEqual(body);
  expect(peers.stats.found).toBe(1);
  // (a tile the peer lacks: none, asked once)
  expect(await fromPeers(b, "https://tiles.mapterhorn.com/12/1/1.webp", null, peers)).toBeNull();
});

test("a tile fetched here is pushed to the peer; a key that is not its meta's is refused", async () => {
  const url = "https://data.geopf.fr/tms/1.0.0/BDTOPO/15/16941/12025.pbf";
  const body = new TextEncoder().encode("buildings ".repeat(300));
  const gz = Bun.gzipSync(body);
  const peers = earthPeers({ mini: [base] });
  peers.push(peerKey(url, null), metaFor(url, body), gz);
  for (let i = 0; i < 50 && !peers.stats.pushed; i++) await Bun.sleep(20);
  expect(peers.stats.pushed).toBe(1);
  expect(readKept(a, url, null)?.body).toEqual(body);
  const other = peerKey("https://data.geopf.fr/tms/1.0.0/BDTOPO/15/1/1.pbf", null);
  const r = await fetch(`${base}/k/${other}`, { method: "PUT", body: gz, headers: { "x-kerr-meta": metaHeader(metaFor(url, body)) } });
  expect(r.status).toBe(400);
  expect(existsSync(keyFiles(a, "https://data.geopf.fr/tms/1.0.0/BDTOPO/15/1/1.pbf", null).bin)).toBe(false);
});

test("an address that does not answer is set aside, the next one tried", async () => {
  const url = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless/12/1/2.jpg";
  const body = new TextEncoder().encode("imagery ".repeat(200));
  keep(a, url, body);
  const peers = earthPeers({ mini: ["http://127.0.0.1:9", base] });
  const t0 = performance.now();
  expect((await fromPeers(b, url, null, peers))?.body).toEqual(body);
  expect(peers.stats.down.length).toBe(1);
  expect(peers.stats.down[0]).toContain("127.0.0.1:9");
  // (set aside: the next request goes straight to the address that answers)
  const url2 = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless/12/1/3.jpg";
  keep(a, url2, body);
  expect((await fromPeers(b, url2, null, peers))?.body).toEqual(body);
  expect(peers.stats.down.length).toBe(1);
  expect(performance.now() - t0).toBeLessThan(2000);
});
