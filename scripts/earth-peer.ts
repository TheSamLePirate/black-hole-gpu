// The lab's Earth data served to its other Macs (tests/e2e/lib/earth-peers.ts — Sam, 4 Dec 2026: the two caches shared over the
// network, a direct Ethernet cable between the Macs, each on the Livebox's Wi-Fi for the Internet). One small server per Mac, always on
// (a LaunchAgent): GET /k/<host>/<sha1> gives a kept answer as it lies on the disk — its gzipped bytes, its meta in `x-kerr-meta` —, 404
// when it has none; PUT /k/<host>/<sha1> keeps one another Mac fetched (written whole: a temporary file renamed; one already here
// kept as it is); GET /health says the folder. Only the private networks are answered (the cable's, the house's, Tailscale's).
//
//   bun scripts/earth-peer.ts                         the server, in the foreground (port 4790, KERR_EARTH_PEER_PORT another)
//   bun scripts/earth-peer.ts --install [--peers 'kerr-mini=http://10.77.0.2:4790,http://192.168.1.25:4790']
//       the LaunchAgent (org.samlepirate.kerr.earth-peer): the server bundled into ~/.kerr-lab/earth-peer.js — launchd never reads
//       ~/Documents (macOS's TCC stopped the nightly bench there) —, log ~/.kerr-lab/earth-peer.log; --peers: this Mac's peers written
//       into ~/.kerr-lab/config.json `earthPeers` (the e2e and play-cached ask them first, push them what they fetch)
//   bun scripts/earth-peer.ts --uninstall
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { earthDataDir, peerKey } from "../tests/e2e/lib/earth-cache";
import { KEY_RE, metaOf, PEER_PORT } from "../tests/e2e/lib/earth-peers";

const argv = process.argv.slice(2);
const LAB = join(homedir(), ".kerr-lab");
const LABEL = "org.samlepirate.kerr.earth-peer";
const PLIST = join(homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);

/** the private networks (IPv4, IPv6, and IPv4 mapped in IPv6): the cable's link-local or 10.x, the house's 192.168.x, Tailscale's 100.64/10 */
export function privateAddress(a: string): boolean {
  const v4 = a.replace(/^::ffff:/i, "");
  const m = v4.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (m) {
    const [x, y] = [Number(m[1]), Number(m[2])];
    return (
      x === 127 ||
      x === 10 ||
      (x === 192 && y === 168) ||
      (x === 169 && y === 254) ||
      (x === 172 && y >= 16 && y <= 31) ||
      (x === 100 && y >= 64 && y <= 127)
    );
  }
  const l = a.toLowerCase();
  return l === "::1" || l.startsWith("fe80:") || l.startsWith("fd") || l.startsWith("fc");
}

function writeAtomic(path: string, data: string | Uint8Array) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}

/** The server on `dir` (its port: 0 for any — the tests'). */
export function serve(dir: string, port = Number(process.env.KERR_EARTH_PEER_PORT || PEER_PORT)) {
  const stats = { got: 0, gotBytes: 0, none: 0, kept: 0, keptBytes: 0, had: 0, refused: 0 };
  const server = Bun.serve({
    port,
    hostname: "0.0.0.0",
    maxRequestBodySize: 256 * 1024 * 1024,
    async fetch(req, srv) {
      const ip = srv.requestIP(req)?.address ?? "";
      if (!privateAddress(ip)) {
        stats.refused++;
        return new Response("private networks only", { status: 403 });
      }
      const path = new URL(req.url).pathname;
      if (path === "/health") return Response.json({ ok: true, dir, host: (await import("node:os")).hostname(), stats });
      const key = path.startsWith("/k/") ? path.slice(3) : "";
      if (!KEY_RE.test(key)) return new Response("bad key", { status: 400 });
      const bin = join(dir, `${key}.bin`),
        meta = join(dir, `${key}.json`);
      if (req.method === "GET") {
        if (!existsSync(bin) || !existsSync(meta)) {
          stats.none++;
          return new Response(null, { status: 404 });
        }
        const m = readFileSync(meta);
        const f = Bun.file(bin);
        stats.got++;
        stats.gotBytes += f.size;
        return new Response(f, {
          headers: { "x-kerr-meta": Buffer.from(m).toString("base64"), "content-type": "application/octet-stream" },
        });
      }
      if (req.method === "PUT") {
        const m = metaOf(req.headers.get("x-kerr-meta"));
        // (the key is the meta's own URL and range — never a body filed under another tile's name)
        if (!m || peerKey(m.url, m.range) !== key) return new Response("meta does not match the key", { status: 400 });
        if (existsSync(bin) && existsSync(meta)) {
          stats.had++;
          return new Response("had", { status: 200 });
        }
        const gz = new Uint8Array(await req.arrayBuffer());
        if (gz.length < 18 || gz[0] !== 0x1f || gz[1] !== 0x8b) return new Response("not gzip", { status: 400 });
        writeAtomic(bin, gz);
        writeAtomic(meta, JSON.stringify(m));
        stats.kept++;
        stats.keptBytes += gz.length;
        return new Response("kept", { status: 201 });
      }
      return new Response(null, { status: 405 });
    },
  });
  return { server, stats };
}

function install() {
  const peersArg = argv[argv.indexOf("--peers") + 1];
  if (argv.includes("--peers") && peersArg) {
    // (kerr-mini=http://10.77.0.2:4790,http://192.168.1.25:4790;other=…)
    const earthPeers: Record<string, string[]> = {};
    for (const part of peersArg.split(";")) {
      const [name, urls] = part.split("=");
      if (name && urls) earthPeers[name.trim()] = urls.split(",").map((u) => u.trim().replace(/\/$/, ""));
    }
    const f = join(LAB, "config.json");
    let c: Record<string, unknown> = {};
    try {
      c = JSON.parse(readFileSync(f, "utf8"));
    } catch {}
    c.earthPeers = earthPeers;
    mkdirSync(LAB, { recursive: true });
    writeFileSync(f, `${JSON.stringify(c, null, 2)}\n`);
    console.log(`earth-peer: ${f} earthPeers = ${JSON.stringify(earthPeers)}`);
  }
  mkdirSync(LAB, { recursive: true });
  const out = join(LAB, "earth-peer.js");
  // (from the sources: bundled; from a bundle — copied to another Mac without the repository —: itself)
  if (import.meta.path.endsWith(".js")) {
    if (import.meta.path !== out) writeFileSync(out, readFileSync(import.meta.path));
  } else {
    const b = Bun.spawnSync([process.execPath, "build", join(import.meta.dir, "earth-peer.ts"), "--target=bun", `--outfile=${out}`], {
      stdout: "pipe",
      stderr: "inherit",
    });
    if (b.exitCode) throw new Error("earth-peer: the bundle failed");
  }
  const log = join(LAB, "earth-peer.log");
  mkdirSync(dirname(PLIST), { recursive: true });
  writeFileSync(
    PLIST,
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array><string>${process.execPath}</string><string>${out}</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>LowPriorityIO</key><true/>
  <key>StandardOutPath</key><string>${log}</string>
  <key>StandardErrorPath</key><string>${log}</string>
</dict></plist>
`,
  );
  const uid = process.getuid?.() ?? 501;
  Bun.spawnSync(["launchctl", "bootout", `gui/${uid}/${LABEL}`], { stderr: "ignore" });
  const r = Bun.spawnSync(["launchctl", "bootstrap", `gui/${uid}`, PLIST], { stderr: "pipe" });
  console.log(
    `earth-peer: ${PLIST} ${r.exitCode ? `NOT loaded — ${r.stderr.toString().trim()}` : "loaded"}; serves ${earthDataDir()} on :${PEER_PORT}; log ${log}`,
  );
  if (earthDataDir().startsWith(join(homedir(), "Documents")))
    console.log(
      "earth-peer: the folder is under ~/Documents — macOS may ask once to let bun read it (allow), else set ~/.kerr-lab/config.json earthData elsewhere",
    );
}

if (import.meta.main) {
  if (argv.includes("--install")) install();
  else if (argv.includes("--uninstall")) {
    Bun.spawnSync(["launchctl", "bootout", `gui/${process.getuid?.() ?? 501}/${LABEL}`], { stderr: "ignore" });
    rmSync(PLIST, { force: true });
    console.log(`earth-peer: ${LABEL} removed`);
  } else {
    const dir = earthDataDir();
    const { server, stats } = serve(dir);
    console.log(`${new Date().toISOString()} earth-peer: ${dir} on :${server.port}`);
    let last = "";
    setInterval(() => {
      const line = JSON.stringify(stats);
      if (line !== last) console.log(`${new Date().toISOString().slice(0, 19)} ${line}`);
      last = line;
    }, 60_000);
  }
}
