// The e2e dashboard (docs/E2E.md §9): a page of its own — not the game — over the e2e harness. The lab's two
// Macs live, runs started here or on kerr-mini and streamed as they go, every past run with its tests,
// failures, log and pictures, the e2e files with their history, a live page of the app driven through __bh,
// and the docs (E2E guide, the __bh reference, the catalogue).
//
//   bun run dashboard                  → http://localhost:4700 (E2E_DASH_PORT)
//
// It listens on every interface (E2E_DASH_HOST to narrow it): it starts processes and evaluates code in a
// browser — a trusted network only.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import type { ServerWebSocket } from "bun";
import index from "./ui/index.html";
import { doctor, flightCtl, heat, lab, peek, pollHere, pollMini, pollPc } from "./lab";
import { promoOffer, promoOutputs } from "./promo";
import { getProofsSnapshot } from "./proofs";
import { profilesSnapshot } from "./profiles";
import { castVote, voteFile, votesSnapshot } from "./votes";
import { auditAllE2e } from "../e2e-taxonomy";
import { behaviourSnapshot } from "./behaviour";
import { campaigns, e2eReports, report, reportRootOf, safeDir, scenarios, series } from "./reports";
import { buildReplay, replayText } from "../../tests/flight/lib/replay";
import { type Timeline, timeline } from "./timeline";
import { evalProbe, inputProbe, probeErrors, probeState, sceneProbe, shotProbe, startProbe, stopProbe } from "./probe";
import {
  attachRun,
  cancelRun,
  FLIGHTS,
  type FlightRequest,
  fileStats,
  type ProofRequest,
  startProofRun,
  history,
  liveLines,
  liveRuns,
  RESULTS,
  type RunRequest,
  runDetail,
  shots,
  startFlight,
  startRun,
  testTimes,
} from "./runs";

/** a route's request: its path parameters with it */
type Req = Request & { params: { id: string; job: string; name: string } };

const PORT = Number(process.env.E2E_DASH_PORT || 4700);
// (every interface by default — the dashboard reached from the other Macs of the network, the user's choice;
// it starts processes and evaluates code in a browser: E2E_DASH_HOST=127.0.0.1 keeps it to this Mac)
const HOSTNAME = process.env.E2E_DASH_HOST || "0.0.0.0";

// ------------------------------------------------------------------------------------------- clients

const clients = new Set<ServerWebSocket<{ frames: boolean }>>();
const timelineCache = new Map<number, { at: number; v: Timeline }>();
const emit = (msg: Record<string, unknown>) => {
  const s = JSON.stringify(msg);
  for (const c of clients) if (msg.t !== "frame" || c.data.frames) c.send(s);
};

// ------------------------------------------------------------------------------------------- docs

const DOCS = ["E2E.md", "BH-API.md", "E2E-CATALOGUE.md", "REMOTE-TESTS.md", "FLIGHTLAB.md", "IPAD-TESTS.md"];
const doc = (name: string) => (DOCS.includes(name) && existsSync(join("docs", name)) ? readFileSync(join("docs", name), "utf8") : null);

/** The catalogue's rows: file → its theme, what it proves, scenes, usual seconds, needs. */
function catalogue() {
  const md = doc("E2E-CATALOGUE.md") ?? "";
  const rows: Record<string, { group: string; order: number; what: string; scenes: string; seconds: string; needs: string }> = {};
  let order = 0;
  let group = "";
  for (const line of md.split("\n")) {
    const g = line.match(/^###\s+(.*)/);
    if (g) group = g[1]!.trim();
    const cells = line.match(/^\|\s*`?([\w.-]+\.e2e\.test\.ts)`?\s*\|(.*)\|\s*$/);
    if (!cells) continue;
    const [what, scenes, seconds, needs] = cells[2]!.split(/(?<!\\)\|/).map((c) => c.trim());
    rows[cells[1]!] = { group, order: order++, what: what ?? "", scenes: scenes ?? "", seconds: seconds ?? "", needs: needs ?? "" };
  }
  return rows;
}

/** The e2e files: the catalogue's word on each, and their history. */
// (each e2e's class — gate, journey, functional, probe-perf, tool-media, candidate-archive: scripts/e2e-taxonomy.ts, ~60 ms —,
// read again once a minute)
let classes: { at: number; byName: Map<string, string> } | null = null;
const classOf = (name: string) => {
  if (!classes || Date.now() - classes.at > 60_000)
    classes = { at: Date.now(), byName: new Map(auditAllE2e().entries.map((e) => [e.name, e.cls])) };
  return classes.byName.get(name) ?? "";
};

function files() {
  const cat = catalogue();
  const stats = fileStats();
  const dirs = ["tests/e2e", "tests/e2e/probes", "scripts/media"];
  const all = dirs
    .flatMap((dir) =>
      existsSync(dir)
        ? readdirSync(dir)
            .filter((f) => f.endsWith(".e2e.test.ts"))
            .map((f) => ({ dir, f }))
        : [],
    )
    .sort((a, b) => a.f.localeCompare(b.f));
  return all.map(({ dir, f }) => {
    const s = stats.get(f);
    const head = readFileSync(join(dir, f), "utf8").split("\n");
    const comment = head
      .filter((l) => l.startsWith("//"))
      .slice(0, 6)
      .map((l) => l.replace(/^\/\/\s?/, ""))
      .join(" ");
    const tests = head.filter((l) => /^\s*test(\.skipIf\([^)]*\))?\(\s*["'`]/.test(l)).length;
    const sorted = [...(s?.seconds ?? [])].sort((a, b) => a - b);
    return {
      file: f,
      name: f.replace(/\.e2e\.test\.ts$/, ""),
      cls: classOf(f.replace(/\.e2e\.test\.ts$/, "")),
      tests,
      comment,
      ...(cat[f] ?? { group: "Uncatalogued", order: 9999, what: comment.slice(0, 140), scenes: "", seconds: "", needs: "" }),
      runs: s?.runs ?? 0,
      passed: s?.passed ?? 0,
      last: s?.last ?? null,
      recent: s?.recent ?? [],
      medianS: sorted.length ? sorted[Math.floor(sorted.length / 2)] : Number(cat[f]?.seconds) || null,
    };
  });
}

/** The __bh reference's entries: path, its heading, its section, its body (Markdown). */
function bhEntries() {
  const md = doc("BH-API.md") ?? "";
  const out: { path: string; heading: string; section: string; body: string }[] = [];
  let section = "";
  let cur: (typeof out)[number] | null = null;
  for (const line of md.split("\n")) {
    const s = line.match(/^##\s+(.*)/);
    const h = line.match(/^###\s+(.*)/);
    if (s && !h) {
      section = s[1]!.trim();
      cur = null;
    } else if (h) {
      const path = h[1]!.match(/`(__bh[\w.$]*)/)?.[1] ?? h[1]!;
      cur = { path, heading: h[1]!.trim(), section, body: "" };
      out.push(cur);
    } else if (cur) cur.body += `${line}\n`;
  }
  return out;
}

// ------------------------------------------------------------------------------------------- files

const TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".json": "application/json",
  ".html": "text/html; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".log": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".wav": "audio/wav",
};
function serveFile(rel: string, req?: Request) {
  const p = normalize(decodeURIComponent(rel));
  if (!(p.startsWith(`${RESULTS}/`) || p.startsWith(`${FLIGHTS}/`)) || p.includes("..")) return new Response("no", { status: 403 });
  if (!existsSync(p) || !statSync(p).isFile()) return new Response("not found", { status: 404 });
  const ext = extname(p).toLowerCase();
  // (a film played in the page — PV6's promo films —: by ranges, as a video element asks, seekable)
  const range = req?.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    const size = statSync(p).size;
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) return new Response("range", { status: 416, headers: { "content-range": `bytes */${size}` } });
    return new Response(Bun.file(p).slice(start, end + 1), {
      status: 206,
      headers: {
        "content-type": TYPES[ext] ?? "application/octet-stream",
        "content-range": `bytes ${start}-${end}/${size}`,
        "accept-ranges": "bytes",
        "cache-control": "no-cache",
      },
    });
  }
  return new Response(Bun.file(p), {
    headers: {
      "content-type": TYPES[ext] ?? (p.endsWith("/log") ? "text/plain; charset=utf-8" : "application/octet-stream"),
      "cache-control": "no-cache",
    },
  });
}

// ------------------------------------------------------------------------------------------- server

const json = (v: unknown, status = 200) => Response.json(v, { status });
const body = async <T>(req: Request) => (await req.json().catch(() => ({}))) as T;
const guard = async (fn: () => Promise<Response> | Response) => {
  try {
    return await fn();
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 400);
  }
};

const server = Bun.serve<{ frames: boolean }>({
  hostname: HOSTNAME,
  port: PORT,
  // (a production bundle, built once: the page never reloads under its viewers. E2E_DASH_DEV=1 while working on
  // the page itself: rebuilt on change, reloaded)
  development: process.env.E2E_DASH_DEV === "1" ? { hmr: true, console: false } : false,
  routes: {
    "/": index,
    "/api/state": () =>
      json({
        lab,
        live: liveRuns(),
        probe: probeState(),
        host: Bun.spawnSync(["hostname", "-s"]).stdout.toString().trim(),
        cwd: process.cwd(),
        commit: Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"]).stdout.toString().trim(),
        dirty: Bun.spawnSync(["git", "status", "--porcelain"]).stdout.toString().trim() !== "",
      }),
    "/api/history": () => json(history()),
    "/api/runs/:id": (req: Req) => {
      const d = runDetail(req.params.id);
      return d ? json(d) : json({ error: "no such run" }, 404);
    },
    "/api/runs/:id/lines": (req: Req) => json(liveLines(req.params.id) ?? []),
    "/api/runs": { POST: (req: Req) => guard(async () => json(startRun(await body<RunRequest>(req), emit))) },
    "/api/attach/:job": { POST: (req: Req) => guard(() => json(attachRun(req.params.job, emit))) },
    "/api/runs/:id/cancel": { POST: (req: Req) => guard(async () => json({ ok: await cancelRun(req.params.id) })) },
    "/api/files": () => json(files()),
    // (PV6: the promo films — what can be filmed and how, every film made)
    "/api/promo": () => json(promoOffer()),
    "/api/promo/films": () => json(promoOutputs(history())),
    // (Formal verification cockpit — docs/VERIFICATION-FORMELLE.md)
    "/api/proofs": (req: Req) => guard(async () => json(await getProofsSnapshot(new URL(req.url).searchParams.get("refresh") === "1"))),
    // (the behaviour's proofs — the explorers, their last results, what the change touches, the coverage, the ratchets, the
    // contracts —: read from the files at each call, ~0.1 s; a proof run launched from the view, the view told when it ends)
    "/api/proofs/behaviour": () => guard(async () => json(await behaviourSnapshot(fileStats()))),
    "/api/proofs/run": {
      POST: (req: Req) => guard(async () => json(startProofRun(await body<ProofRequest>(req), emit, () => emit({ t: "proofs" })))),
    },
    // (the reports: one recorded flight — an e2e test's or a scenario's —; a run's recorded tests)
    "/api/report": (req: Req) => {
      const dir = safeDir(new URL(req.url).searchParams.get("dir") ?? "");
      return dir ? json(report(dir)) : json({ error: "no such report" }, 404);
    },
    // (a flight replayed — tests/flight/lib/replay.ts: each craft's track, the events; ?format=text: for an LLM)
    "/api/report/replay": (req: Req) => {
      const u = new URL(req.url);
      const dir = safeDir(u.searchParams.get("dir") ?? "");
      if (!dir) return json({ error: "no such report" }, 404);
      const R = buildReplay(dir);
      return u.searchParams.get("format") === "text"
        ? new Response(replayText(R), { headers: { "content-type": "text/plain; charset=utf-8" } })
        : json(R);
    },
    "/api/report/series": (req: Req) => {
      const u = new URL(req.url);
      const dir = safeDir(u.searchParams.get("dir") ?? "");
      return dir ? json(series(dir, u.searchParams.getAll("p"))) : json({ error: "no such report" }, 404);
    },
    "/api/runs/:id/reports": (req: Req) => {
      const d = runDetail(req.params.id);
      if (!d) return json({ error: "no such run" }, 404);
      const root = reportRootOf(d.log, d.run.remoteJob ?? (d.run.source === "remote" ? d.run.id : undefined));
      return json({ root, files: root ? e2eReports(root) : {} });
    },
    "/api/test-times": () => json(Object.fromEntries(testTimes())),
    // (the flight lab: its scenarios, its campaigns, a campaign started, a running one steered)
    "/api/flight/scenarios": () => json(scenarios()),
    "/api/flight/campaigns": () => json(campaigns()),
    "/api/flight/run": { POST: (req: Req) => guard(async () => json(startFlight(await body<FlightRequest>(req), emit))) },
    // (a running campaign's flight replayed live — ui/replay.ts: the samples and events from those the page has)
    "/api/flight/live-replay": (req: Req) =>
      guard(async () => {
        const u = new URL(req.url);
        const where = u.searchParams.get("where") === "mini" ? "mini" : "here";
        const from = Math.max(0, Number(u.searchParams.get("from") ?? 0) || 0);
        const efrom = Math.max(0, Number(u.searchParams.get("efrom") ?? 0) || 0);
        return json(await flightCtl(where, Number(u.searchParams.get("port")), "replay", undefined, `from=${from}&efrom=${efrom}`));
      }),
    "/api/flight/ctl": {
      POST: (req: Req) =>
        guard(async () => {
          const b = await body<{ where: "here" | "mini"; port: number; verb: string; body?: string }>(req);
          return json(await flightCtl(b.where, b.port, b.verb, b.body));
        }),
    },
    // (the most recent pictures — 14 000 on disk weighed 4.7 MB, the page needs a screenful —; a search reaches all; the count
    // in a header)
    "/api/shots": (req: Req) => {
      const u = new URL(req.url);
      const q = (u.searchParams.get("q") ?? "").toLowerCase();
      const limit = Math.max(1, Math.min(20_000, Number(u.searchParams.get("limit") ?? 1500) || 1500));
      const all = shots();
      const hit = q ? all.filter((s) => s.path.toLowerCase().includes(q)) : all;
      return new Response(JSON.stringify(hit.slice(0, limit)), {
        headers: { "content-type": "application/json", "x-total": String(all.length), "x-matched": String(hit.length) },
      });
    },
    "/api/bh": () => json(bhEntries()),
    "/api/profiles": () => guard(() => json(profilesSnapshot())),
    // (RM4: the blind vote session — the page sees the sides' files only; a vote resolved and kept here)
    "/api/votes": (req: Req) => guard(() => json(votesSnapshot(new URL(req.url).searchParams.get("session")))),
    "/api/votes/file/:session/:i/:side/:kind": (req: Request & { params: Record<string, string> }) => {
      const P = req.params;
      const f = voteFile(decodeURIComponent(P.session ?? ""), Number(P.i), P.side ?? "", P.kind ?? "");
      return f
        ? new Response(Bun.file(f), {
            headers: { "content-type": P.kind === "clip" ? "video/mp4" : "image/png", "cache-control": "no-cache" },
          })
        : new Response("not found", { status: 404 });
    },
    "/api/votes/cast": {
      POST: (req: Req) => guard(async () => json(castVote(await body<Parameters<typeof castVote>[0]>(req)))),
    },
    "/api/docs/:name": (req: Req) => {
      const d = doc(req.params.name);
      return d === null
        ? json({ error: "no such doc" }, 404)
        : new Response(d, { headers: { "content-type": "text/markdown; charset=utf-8" } });
    },
    "/api/lab/refresh": {
      POST: async () => {
        await Promise.all([pollHere(), pollMini(), pollPc()]);
        emit({ t: "lab", lab });
        return json(lab);
      },
    },
    // (the Monitor: a running e2e's page now, a machine's heat over the last minutes)
    "/api/peek": {
      POST: (req: Req) =>
        guard(async () => {
          const b = await body<{ where: "here" | "mini"; pid: number }>(req);
          return json(await peek(b.where === "mini" ? "mini" : "here", Number(b.pid)));
        }),
    },
    "/api/heat": (req: Req) =>
      guard(async () => {
        const u = new URL(req.url);
        return json(
          await heat(
            u.searchParams.get("where") === "mini" ? "mini" : "here",
            Number(u.searchParams.get("minutes") ?? 60),
            Number(u.searchParams.get("to") ?? 0) || undefined,
          ),
        );
      }),
    // (the lab's last hours: what ran when, and how hot — kept 15 s)
    "/api/timeline": (req: Req) =>
      guard(async () => {
        const hours = Math.min(24, Math.max(0.5, Number(new URL(req.url).searchParams.get("hours") ?? 6) || 6));
        const hit = timelineCache.get(hours);
        if (hit && Date.now() - hit.at < 15_000) return json(hit.v);
        const v = await timeline(hours);
        timelineCache.set(hours, { at: Date.now(), v });
        return json(v);
      }),
    "/api/lab/doctor": {
      POST: (req: Req) =>
        guard(async () => json(await doctor((await body<{ where?: "mini" | "pc" }>(req)).where === "pc" ? "pc" : "mini"))),
    },
    "/api/probe/start": {
      POST: (req: Req) =>
        guard(async () => {
          const o = await body<{ scene?: string; width?: number; height?: number }>(req);
          void startProbe(emit, o);
          return json(probeState());
        }),
    },
    "/api/probe/stop": { POST: () => guard(async () => (await stopProbe(emit), json(probeState()))) },
    "/api/probe/eval": { POST: (req: Req) => guard(async () => json(await evalProbe((await body<{ expr: string }>(req)).expr))) },
    "/api/probe/input": { POST: (req: Req) => guard(async () => (await inputProbe(await body(req)), json({ ok: true }))) },
    "/api/probe/scene": {
      POST: (req: Req) => guard(async () => (await sceneProbe(emit, (await body<{ scene: string }>(req)).scene), json(probeState()))),
    },
    "/api/probe/shot": { POST: (req: Req) => guard(async () => json({ url: await shotProbe((await body<{ name?: string }>(req)).name) })) },
    "/api/probe/errors": () => json(probeErrors()),
  },
  fetch(req, srv) {
    const url = new URL(req.url);
    if (url.pathname === "/ws")
      return srv.upgrade(req, { data: { frames: false } }) ? undefined : new Response("upgrade failed", { status: 400 });
    if (url.pathname.startsWith("/files/")) return serveFile(url.pathname.slice(7), req);
    return new Response("not found", { status: 404 });
  },
  websocket: {
    open(ws) {
      clients.add(ws);
      ws.send(JSON.stringify({ t: "hello", lab, live: liveRuns(), probe: probeState() }));
    },
    message(ws, m) {
      try {
        const msg = JSON.parse(String(m));
        if (msg.t === "frames") ws.data.frames = !!msg.on;
      } catch {
        /* (not ours) */
      }
    },
    close(ws) {
      clients.delete(ws);
    },
  },
});

// (the lab polled: this Mac often, the mini and the PC less — ssh costs; all at once on demand)
const loop = async (fn: () => Promise<unknown>, ms: number) => {
  for (;;) {
    await fn().catch(() => {});
    emit({ t: "lab", lab });
    await Bun.sleep(ms);
  }
};
void loop(pollHere, 4000);
// (the proofs' inventory and its AST checks, ~3 s, made once at start: the Proofs view opens at once)
setTimeout(() => void getProofsSnapshot().catch(() => {}), 1500);
// (the contracts' nights on kerr-mini brought back — scripts/nightly-bench.ts fetchContracts —, at start then each hour: the Proofs
//  view says how old each contract's proof is; the mini away, nothing said, the last nights kept)
const nights = () =>
  void import("../nightly-bench")
    .then((m) => m.fetchContracts("kerr-mini", true))
    .then((n) => n && emit({ t: "proofs" }))
    .catch(() => {});
setTimeout(nights, 4000);
setInterval(nights, 3600_000);
void loop(pollMini, 10_000);
// (the PC over the internet, and its monitor a PowerShell call: less often)
void loop(pollPc, 15_000);

// (anything new on disk — a run, a remote job fetched, an --each summary, a picture, made here or from the
// command line —: the pages told to refresh their history, files and pictures)
let lastStamp = "";
setInterval(() => {
  const stamp = [RESULTS, `${RESULTS}/dash`, FLIGHTS]
    .filter((d) => existsSync(d))
    .map((d) => `${d}:${readdirSync(d).length}:${statSync(d).mtimeMs}`)
    .concat(String(shots()[0]?.mtime ?? 0))
    .join("|");
  if (lastStamp && stamp !== lastStamp) emit({ t: "history" });
  lastStamp = stamp;
}, 5000);

// (the live page's Chrome ended with the server, whatever stops it)
for (const [sig, code] of [
  ["SIGINT", 130],
  ["SIGTERM", 143],
  ["SIGHUP", 129],
] as const)
  process.on(sig, async () => {
    await stopProbe(emit).catch(() => {});
    process.exit(code);
  });

// (the house's address — never the direct cable's between the lab's Macs, 10.77.0.x, nor a link-local one: the phones are on the Wi-Fi)
const lan = ["en0", "en1"]
  .map((i) => Bun.spawnSync(["ipconfig", "getifaddr", i]).stdout.toString().trim())
  .find((a) => a && !a.startsWith("10.77.0.") && !a.startsWith("169.254."));
console.log(
  `e2e dashboard: http://localhost:${server.port}/${HOSTNAME === "0.0.0.0" && lan ? ` · on the network: http://${lan}:${server.port}/ (${Bun.spawnSync(["hostname"]).stdout.toString().trim()})` : ""}`,
);
