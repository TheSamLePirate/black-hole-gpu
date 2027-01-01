// Tests and measures run on another Mac on the network (docs/REMOTE-TESTS.md): this tree as it is —
// uncommitted changes and untracked files with it, what .gitignore leaves out left out — copied there,
// the command run in that copy, its log streamed here and what it wrote brought back.
//
//   bun scripts/remote.ts [--host <name>] run [--headless] [--cpu] [--hold <s>] [--name <n>] [--detach] [--keep-copy] -- <command…>
//   bun scripts/remote.ts [--host <name>] status | logs <id> [-f] | fetch <id> | cancel <id> | clean [--keep 10] | sync | doctor
//   bun scripts/remote.ts [--host …] earth-sync   the e2e's Earth data (PLAN-J8 J8-T, tests/e2e/lib/earth-cache.ts) both ways over the
//              local network — rsync --ignore-existing: the files never change once written, no conflict possible
//
//   --host     which machine of the lab (scripts/lib/lab-hosts.ts): kerr-mini (the default, KERR_REMOTE), the only one since
//              louis-pc, a Windows laptop, left on 25 Dec 2026; a Windows machine takes the same commands, its tree sent another way (below)
//
//   doctor     the other Mac's health before a campaign: reached (by name, else its last address), internet,
//              a screen session, Chrome, bun's version, disk, sleep, the GPU queue
//
//   (default)  Chrome full screen on that Mac's display (E2E_HEADED=1, tests/e2e/lib/cdp.ts): who sits at it
//              sees it is in use, and can watch; one job at a time there, the others queued (the GPU lock)
//   --headless no window (bench.ts, trace-ab.ts and the other scripts are headless whatever this says)
//   --cpu      no browser in it (bun test, typecheck): runs beside the GPU jobs, without the lock
//   --max-cpu <°C> (a Windows machine) the job ended from this processor's temperature: lower than the guard's own 96, never higher
//              (scripts/lib/win-heat.ts, docs/THERMAL.md)
//   --keep-copy the run's copy of the tree stays there at its end, to be looked into (else it goes, its results kept: lib/run-slim.ts)
//   --hold <s> each e2e Chrome left open <s> seconds at its close (E2E_HOLD), to see where it ended
//   --detach   back at once with the job's id (logs <id> -f, fetch <id> later)
//
// e.g. bun scripts/remote.ts run -- E2E=1 bun test tests/e2e/landing.e2e.test.ts --timeout 600000
//      bun scripts/remote.ts run --cpu -- bun test && bun run typecheck
// (not `bun run e2e <file>`: the script's own tests/e2e filter adds to the file's — every e2e runs)
//
// The command runs by zsh in the copy (VAR=1 cmd, &&: as typed). It ends with the job's exit code; its
// log, meta.json and artifacts/ (every file it wrote, at its path in the tree) land in remote-results/<id>/.
// The disk there under 40 GB free, a launch first removes the oldest finished runs already fetched (scripts/lib/run-prune.ts).
// The machine: ssh's alias, --host or KERR_REMOTE (kerr-mini), the folder there KERR_REMOTE_DIR (kerr-runner, in
// its home) — the hosts' folders in scripts/lib/lab-hosts.ts.
// To Windows no rsync: its base is a git worktree of its clone, put at the pushed commit this tree
// comes from (HEAD if pushed, else its merge-base with origin/main) with what differs from it here — changed,
// added, untracked files: a tar over ssh — laid over it, the deleted ones deleted; results come back by tar.
// Its own clone of the repository (KERR_REMOTE_CLONE, Documents/DEV/black-hole-gpu in its home; empty: none)
// is pulled at each sync — fast-forward only, never in the way of the run: the jobs run on the copy sent
// from here, not on it.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hostname, tmpdir } from "node:os";
import { LAB_DIR, labConfig } from "./lib/chrome-lock";
import { labHost, RUNNER_FILES, remoteCommand, takeHost } from "./lib/lab-hosts";
import { whileHeld } from "./lib/held-lock";
import { leaveFrom, manifestOf, notSent, sendTree, takeFrom } from "./lib/manifest";
import { shellJoin } from "./lib/shell";
import { closed } from "./lib/lab-policy";
import { treeOf } from "./lib/tree";
import { earthDataDir } from "../tests/e2e/lib/earth-cache";

const argv = process.argv.slice(2);
const H = labHost(takeHost(argv));
const HOST = H.name;
const WIN = H.os === "windows";
const DIR = H.dir;
const RESULTS = "remote-results";
// (the e2e's Earth data there — tests/e2e/lib/earth-cache.ts earthDataDir: on a Mac of the lab ~/kerr-lab/earth-data, not under
// ~/Documents — TCC stops launchd's nightly bench there —; KERR_REMOTE_EARTH another)
const REMOTE_EARTH = process.env.KERR_REMOTE_EARTH ?? "~/kerr-lab/earth-data";
const CLONE = H.clone;
// (Windows: the runner from its own folder, bin/, sent at each sync before the tree — the tree's overlay is its work)
/** the runner's exit code for a run's copy that is not the tree sent (scripts/remote-runner.ts) */
const MIXED = 3;
const RUNNER = `${H.bun} ${DIR}/${WIN ? "bin" : "base"}/scripts/remote-runner.ts`;

// (ssh never waits for ever: a Mac asleep or off the network fails in seconds, a link gone quiet in a minute —
// a run once hung 20 minutes on a name that no longer resolved)
// (its own connection each time, whatever ~/.ssh/config shares: a shared master kept a finished command's pipe open, and the launch hung
// after « not pulled », nothing started and nothing said — 27 Dec 2026, twice in a row)
const SSH = [
  ...["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=4"],
  ...["-o", "ControlMaster=no", "-o", "ControlPath=none"],
];
// (its address as last seen — remote-results/.host-ip, written by `doctor` and every reachable run: used when
// its .local name no longer resolves, the Bonjour name being the first thing to go)
const IP_FILE = HOST === "kerr-mini" ? `${RESULTS}/.host-ip` : `${RESULTS}/.host-ip-${HOST}`;
const VIA: string[] = [];
const ssh = (...a: string[]) => ["ssh", ...SSH, ...VIA, ...a];
/** A shell script run there (Git Bash on Windows: scripts/lib/lab-hosts.ts, remoteCommand). */
const sh = (script: string) => ssh(HOST, remoteCommand(H, script));
const rsyncE = () => ["-e", ["ssh", ...SSH, ...VIA].join(" ")];

/** The machine reached: by its name, else at its last known address; its address then remembered. */
async function reach(quiet = false): Promise<boolean> {
  const tryIt = async (via: string[]) => {
    // (Windows: its ssh alias holds its address on the house's network — nothing to remember)
    // (both interfaces said: the house's address is the one remembered — never the direct cable's between the Macs, 10.77.0.x, nor a
    // link-local one: the fallback must work with the cable out — docs/REMOTE-TESTS.md, 4 Dec 2026)
    const probe = WIN ? "echo reached" : "ipconfig getifaddr en0; ipconfig getifaddr en1; true";
    const p = Bun.spawn(["ssh", ...SSH, ...via, HOST, remoteCommand(H, probe)], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const out = (await new Response(p.stdout).text()).trim();
    const err = (await new Response(p.stderr).text()).trim();
    const ips = out.split("\n").map((l) => l.trim());
    const house = ips.find((l) => /^\d+\.\d+\.\d+\.\d+$/.test(l) && !l.startsWith("10.77.0.") && !l.startsWith("169.254."));
    return { ok: (await p.exited) === 0, ip: house ?? (WIN ? (ips.pop() ?? "") : ""), err };
  };
  let r = await tryIt([]);
  if (!r.ok && existsSync(IP_FILE)) {
    const ip = readFileSync(IP_FILE, "utf8").trim();
    console.error(`remote: ${HOST} unreachable by name (${r.err.split("\n").pop()}) — trying its last address ${ip}`);
    r = await tryIt(["-o", `HostName=${ip}`]);
    if (r.ok) VIA.push("-o", `HostName=${ip}`);
  }
  if (r.ok && /^\d+\.\d+\.\d+\.\d+$/.test(r.ip)) {
    mkdirSync(RESULTS, { recursive: true });
    writeFileSync(IP_FILE, r.ip);
  }
  if (!r.ok && !quiet)
    console.error(`remote: ${HOST} unreachable — ${r.err.split("\n").pop()} (asleep, off the network? \`bun scripts/remote.ts doctor\`)`);
  return r.ok;
}

const die = (msg: string): never => {
  console.error(`remote: ${msg}`);
  process.exit(2);
};

// (how long a lost link is waited for before giving up — the run itself goes on there whatever happens here. A laptop on Wi-Fi
//  drops for a minute or more — louis-pc on a DFS channel, 22 Dec 2026: three cuts in one night, one of 3 min that outlived the
//  10 short retries and lost the run's results here —, so a Windows host gets 20 min; a Mac on the cable, 2 min.
//  KERR_LINK_PATIENCE_S sets it.)
const PATIENCE_MS = Number(process.env.KERR_LINK_PATIENCE_S ?? (WIN ? 1200 : 120)) * 1000;

/** `fn` again while it fails and the link has been gone less than PATIENCE_MS: true once it succeeds. */
async function patiently(what: string, fn: () => Promise<boolean>): Promise<boolean> {
  const t0 = Date.now();
  let wait = 3000,
    said = 0;
  for (let k = 0; ; k++) {
    if (await fn()) {
      if (k) console.error(`remote: the link to ${HOST} is back — ${what} (after ${Math.round((Date.now() - t0) / 1000)} s)`);
      return true;
    }
    const gone = Date.now() - t0;
    if (gone > PATIENCE_MS) {
      console.error(`remote: ${HOST} still unreachable after ${Math.round(gone / 1000)} s — ${what} given up (KERR_LINK_PATIENCE_S)`);
      return false;
    }
    if (Date.now() - said > 30_000) {
      said = Date.now();
      console.error(`remote: ${HOST} unreachable — ${what}: trying again for ${Math.round((PATIENCE_MS - gone) / 1000)} s more`);
    }
    await Bun.sleep(wait);
    wait = Math.min(15_000, wait * 1.5);
  }
}

/** The runner over ssh: its output here, its exit code back. */
async function runner(args: string[], o: { stdin?: Uint8Array; quiet?: boolean } = {}) {
  const p = Bun.spawn(sh(`${RUNNER} ${args.map((a) => `'${a}'`).join(" ")}`), {
    stdin: o.stdin ?? "ignore",
    stdout: o.quiet ? "pipe" : "inherit",
    stderr: "inherit",
  });
  const out = o.quiet ? await new Response(p.stdout).text() : "";
  return { code: await p.exited, out: out.trim() };
}

/**
 * One sync at a time from this Mac — from any of its checkouts and worktrees: the other Mac has one base,
 * and two syncs of different trees pruned each other's files while their jobs' copies were made (agents'
 * worktrees did, jobs then died at once) — the lock in ~/.kerr-lab, not in this checkout, held by the kernel (lib/held-lock.ts).
 */
const withSyncLock = <T>(f: () => Promise<T>) => {
  mkdirSync(RESULTS, { recursive: true });
  // (one per host: the Mac mini's and the PC's syncs do not wait on each other)
  return whileHeld(join(LAB_DIR, `send-${HOST}.sqlite`), f, () => console.error("remote: another sync is running, waiting…"));
};

/** The remote Mac's clone brought up to GitHub's main — said when it cannot (local changes, no network). */
async function pullClone() {
  if (!CLONE) return;
  const p = Bun.spawn(
    // (Homebrew's git-lfs on the PATH: the clone's LFS assets — a non-login ssh shell has not got it)
    sh(
      `export PATH=/opt/homebrew/bin:$PATH; cd '${CLONE}' && git fetch -q origin 2>&1 && git merge --ff-only -q '@{u}' 2>&1 && git log -1 --format='%h %s' | cut -c1-80`,
    ),
    { stdout: "pipe", stderr: "pipe" },
  );
  const out = (await new Response(p.stdout).text()).trim();
  const err = (await new Response(p.stderr).text()).trim();
  if ((await p.exited) === 0) console.error(`remote: ${HOST}:~/${CLONE} pulled — at ${out.split("\n").pop()}`);
  else console.error(`remote: WARNING — ${HOST}:~/${CLONE} not pulled: ${(out || err).split("\n").slice(-2).join(" ")}`);
}

/** Windows: this tree's runner (and what it imports) put in <dir>/bin, where RUNNER runs it from. */
async function installRunner() {
  const ok = await patiently(`the runner sent to ${HOST}`, async () => {
    const tar = Bun.spawn(["tar", "-czf", "-", "--no-xattrs", "--no-mac-metadata", ...RUNNER_FILES], {
      stdout: "pipe",
      stderr: "inherit",
    });
    const x = Bun.spawn(sh(`mkdir -p '${DIR}/bin' && tar -xzf - -C '${DIR}/bin'`), { stdin: tar.stdout, stderr: "inherit" });
    return (await tar.exited) === 0 && (await x.exited) === 0;
  });
  if (!ok) die(`the runner not installed on ${HOST}`);
}

/**
 * Windows: the pushed commit this tree comes from, and what differs from it here (changed, added, untracked;
 * ignored files out) sent as a tar — the runner's `overlay` lays it on its worktree (scripts/remote-runner.ts).
 */
async function syncWindows(id?: string) {
  // (first: the overlay fetches in the same clone)
  await pullClone();
  const t0 = performance.now();
  const git = async (...a: string[]) => (await Bun.$`git ${a}`.quiet().nothrow().text()).trim();
  const head = await git("rev-parse", "HEAD");
  const pushed = !!(await git("branch", "-r", "--contains", head));
  const base = pushed ? head : await git("merge-base", "HEAD", "origin/main");
  if (!base) die("no pushed commit under HEAD (git fetch origin?)");
  const z = (out: string) => out.split("\0").filter(Boolean);
  const changed = z(await git("diff", "--name-only", "-z", "--no-renames", base));
  const deleted = z(await git("diff", "--name-only", "-z", "--no-renames", "--diff-filter=D", base));
  const files = [...new Set([...changed, ...z(await git("ls-files", "-o", "--exclude-standard", "-z"))])].filter((f) => existsSync(f));
  const meta = join(tmpdir(), `kerr-overlay-${process.pid}`);
  mkdirSync(meta, { recursive: true });
  writeFileSync(join(meta, ".kerr-overlay.json"), JSON.stringify({ base, deleted }));
  await installRunner();
  // (the deletions' file by its full path, renamed to the archive's top by -s; then the files; gzip: the PC is over
  // the internet; no macOS extended attributes: GNU tar there would warn of each)
  const overlayFile = join(meta, ".kerr-overlay.json");
  // (sent again whole while the link is away: the overlay puts the base at the commit, then lays the files — idempotent)
  let tc = 0,
    uc = 0;
  const sent = await patiently(`sync to ${HOST}`, async () => {
    const tar = Bun.spawn(
      [
        "tar",
        "-czf",
        "-",
        "--no-xattrs",
        "--no-mac-metadata",
        "-s",
        ",^.*/\\.kerr-overlay\\.json$,.kerr-overlay.json,",
        "--null",
        "-T",
        "-",
      ],
      {
        stdin: new TextEncoder().encode([overlayFile, ...files].join("\0")),
        stdout: "pipe",
        stderr: "inherit",
      },
    );
    const up = Bun.spawn(sh(`${RUNNER} overlay '${CLONE}' '${base}'`), { stdin: tar.stdout, stdout: "inherit", stderr: "inherit" });
    [tc, uc] = await Promise.all([tar.exited, up.exited]);
    // (only ssh's own failure — 255, the link — is worth another try; the overlay's own error is not)
    if (uc === 255) return false;
    return true;
  });
  rmSync(meta, { recursive: true, force: true });
  if (!sent || tc !== 0 || uc !== 0) die(`sync to ${HOST} failed (tar ${tc}, overlay ${uc})`);
  console.error(
    `remote: ${HOST} at ${base.slice(0, 8)}${pushed ? "" : " (HEAD not pushed: its merge-base)"} + ${files.length} files, ${deleted.length} deleted (${((performance.now() - t0) / 1000).toFixed(1)} s)`,
  );
  // (prepare copies the base into the job's folder: done again whole if the link drops — only ssh's 255 is retried)
  let prep = 0;
  if (id && !(await patiently(`prepare ${id}`, async () => (prep = (await runner(["prepare", id])).code) !== 255))) die("prepare failed");
  if (id && prep !== 0) die("prepare failed");
}

/** The tree as git sees it, ignored files out — the remote base made equal to it; then a run's copy. */
async function sync(id?: string) {
  if (WIN) return syncWindows(id);
  await pullClone();
  // (the run's copy is not the tree sent — a file saved here meanwhile, another tree's sync —: sent again)
  for (let n = 1; ; n++) {
    const code = await send(id);
    if (code === 0) return;
    if (code !== MIXED || n === 3) die("prepare failed");
    console.error(`remote: what the run got is not this tree — sent again (${n + 1}/3)…`);
  }
}

/** The tree sent once, the run's copy made and held against it: the runner's exit code. */
async function send(id?: string): Promise<number> {
  // (spawnSync: Bun.$'s buffered commands sometimes never end beside other processes — a send hung so for 4 min on 28 Dec 2026, every
  // other session's behind it; scripts/pre-push.ts met it too)
  const tree = Bun.spawnSync(["git", "ls-files", "-co", "--exclude-standard", "-z"], { stderr: "inherit" });
  if (!tree.success) die("git ls-files failed");
  const files = tree.stdout
    .toString()
    .split("\0")
    .filter((f) => f && existsSync(f));
  const list = new TextEncoder().encode(files.join("\0"));
  const t0 = performance.now();
  // (whose tree the base holds: lib/manifest.ts)
  const from = `${hostname()}:${process.cwd()}`.replaceAll("'", "_");
  const base = Bun.spawnSync(sh(takeFrom(DIR)), { stderr: "inherit", timeout: 60_000 });
  if (!base.success) die(`${HOST} does not answer`);
  const again = base.stdout.toString() === from;
  // (the network drops now and then — Wi-Fi —: a transfer cut short is resumed, the files already there kept)
  let stats = "";
  for (let attempt = 1; ; attempt++) {
    const rs = Bun.spawn(["rsync", ...rsyncE(), ...sendTree(again), ".", `${HOST}:${DIR}/base/`], {
      stdin: list,
      stdout: "pipe",
      stderr: "inherit",
    });
    // (a transfer that hangs — 9 Dec 2026, twice: the launch stuck after « not pulled », nothing started on the mini, nothing said —:
    // stopped after 2 min and tried again)
    const stall = setTimeout(() => {
      console.error("remote: rsync stalled 2 min — stopped");
      rs.kill();
    }, 120_000);
    stats = await new Response(rs.stdout).text();
    const code = await rs.exited;
    clearTimeout(stall);
    if (code === 0) break;
    if (attempt === 3) die(`rsync failed 3 times — is ${HOST} reachable? (ssh ${HOST} true)`);
    console.error(`remote: rsync cut short, again (${attempt + 1}/3)…`);
    await Bun.sleep(3000);
  }
  const sent = stats.match(/Total transferred file size: ([\d,.]+\s*\w*)/)?.[1] ?? "?";
  console.error(`remote: synced ${files.length} files to ${HOST} (${sent} sent, ${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  const code = id ? (await runner(["prepare", id], { stdin: new TextEncoder().encode(manifestOf(files)) })).code : 0;
  if (code === 0) Bun.spawnSync(sh(leaveFrom(DIR, from)), { stderr: "inherit", timeout: 60_000 });
  return code;
}

async function fetch(id: string) {
  mkdirSync(`${RESULTS}/${id}`, { recursive: true });
  // (asked before the copy: one begun while the job still wrote may lack a file, and the run must then stay there)
  const over = (await runner(["state", id], { quiet: true })).out === "done";
  // (taken again while the link is away — a tar cut halfway is simply laid again over what it had brought)
  const got = await patiently(`fetch ${id}`, async () => {
    if (WIN) {
      // (no rsync there: the job's folder as a tar)
      const tar = Bun.spawn(sh(`tar -czf - -C '${DIR}/runs/${id}/.job' .`), { stdout: "pipe", stderr: "inherit" });
      const x = Bun.spawn(["tar", "-xzf", "-", "-C", `${RESULTS}/${id}`], { stdin: tar.stdout, stderr: "inherit" });
      return (await tar.exited) === 0 && (await x.exited) === 0;
    }
    const r = Bun.spawnSync(["rsync", ...rsyncE(), "-a", `${HOST}:${DIR}/runs/${id}/.job/`, `${RESULTS}/${id}/`], { stderr: "inherit" });
    return r.exitCode === 0;
  });
  if (!got) die(`fetch ${id} failed — the run is still there: \`bun scripts/remote.ts${WIN ? ` --host ${HOST}` : ""} fetch ${id}\` later`);
  // (its results are here: that machine may remove it when its disk is short — not marked, it only stays longer)
  if (over) await runner(["fetched", id], { quiet: true });
  const art = `${RESULTS}/${id}/artifacts`;
  const n = existsSync(art) ? (await Bun.$`find ${art} -type f`.text()).split("\n").filter(Boolean) : [];
  console.error(
    `remote: ${RESULTS}/${id}/ (log, meta.json${
      n.length
        ? `, ${n.length} artifacts: ${n
            .slice(0, 5)
            .map((f) => f.slice(art.length + 1))
            .join(", ")}${n.length > 5 ? "…" : ""}`
        : ""
    })`,
  );
}

async function follow(id: string) {
  // (the link dropped — ssh's 255 — while the run goes on: followed again from the log's byte reached, as long as the link comes back
  //  within PATIENCE_MS of its loss — the iPad's e2e, 10 Dec 2026, waiting minutes in silence for the device's memory, lost its
  //  follow twice; louis-pc's Wi-Fi, 22 Dec, outlived the 10 short retries there were)
  let from = 0,
    code = 255,
    lostAt = 0;
  for (let k = 0; ; k++) {
    if (k) console.error(`remote: the link to ${HOST} dropped — ${id} followed again from byte ${from} (${k})`);
    const before = from;
    const p = Bun.spawn(sh(`${RUNNER} 'follow' '${id}' '--from' '${from}'`), { stdin: "ignore", stdout: "pipe", stderr: "inherit" });
    const reader = (p.stdout as ReadableStream<Uint8Array>).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      from += value.byteLength;
      process.stdout.write(value);
    }
    code = await p.exited;
    if (code !== 255) break;
    // (the outage measured from the first try that brought nothing: a follow that read bytes had the link)
    if (from > before || !lostAt) lostAt = Date.now();
    if (Date.now() - lostAt > PATIENCE_MS) {
      console.error(`remote: ${HOST} gone for ${Math.round((Date.now() - lostAt) / 1000)} s — ${id} no longer followed (it goes on there)`);
      break;
    }
    await Bun.sleep(Math.min(15_000, 3000 + (Date.now() - lostAt) / 10));
  }
  await fetch(id);
  console.error(`remote: ${id} ended, exit ${code}`);
  return code;
}

/** The other Mac's health, before a campaign: reached, its network, its screen, its tools, its queue. */
async function doctor() {
  const t0 = performance.now();
  if (!(await reach())) process.exit(1);
  const ms = Math.round(performance.now() - t0);
  if (WIN) {
    await installRunner();
    return doctorWindows(ms);
  }
  const probe = [
    "echo os=$(sw_vers -productVersion)",
    "echo bun=$(~/.bun/bin/bun --version 2>/dev/null || echo none)",
    "echo user=$(whoami)",
    // (a graphical session: the full-screen Chrome needs one — nobody logged in at its screen, it cannot open)
    "echo console=$(stat -f %Su /dev/console)",
    // (the internet: Chrome hangs at its start without it, headless too — seen on 2026-10-04)
    "echo internet=$(curl -s -o /dev/null -m 6 -w %{http_code} https://www.google.com || echo 000)",
    `echo chrome=$(test -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" && echo yes || echo no)`,
    "echo disk=$(df -h ~ | tail -1 | awk '{print $4}')",
    "echo sleep=$(pmset -g | awk '/^ sleep/{print $2}')",
    "echo display_sleep=$(pmset -g | awk '/displaysleep/{print $2}')",
    "echo load=$(sysctl -n vm.loadavg | tr -d '{}')",
    // (how its Chromes show — the lab's choice: full screen there, headless here; docs/E2E.md)
    `echo chrome_mode=$(sed -n 's/.*"chrome": *"\\([a-z]*\\)".*/\\1/p' ~/.kerr-lab/config.json 2>/dev/null)`,
    // (a test Chrome alive there: one at a time per Mac — scripts/lib/chrome-lock.ts)
    `echo chromes=$(pgrep -f -- '--remote-debugging-port=[0-9]' | wc -l | tr -d ' ')`,
    `echo gpu_lock=$(test -e ${DIR}/gpu.lock && cat ${DIR}/gpu.lock 2>/dev/null | head -c 80 || echo free)`,
    // (the e2e's Earth data there — PLAN-J8 J8-T: its folder's size and files)
    `echo earth_data=$(du -sh ${REMOTE_EARTH} 2>/dev/null | cut -f1 || echo none) $(find ${REMOTE_EARTH} -name '*.bin' 2>/dev/null | wc -l | tr -d ' ') files`,
  ].join("; ");
  const kv = await probeKv(probe);
  const local = Bun.version;
  const checks: [string, boolean, string][] = [
    ["reached", true, `${ms} ms${VIA.length ? ` (by its last address, ${VIA[1]?.slice(9)} — its .local name does not resolve)` : ""}`],
    [
      "internet",
      kv.internet === "200" || kv.internet === "301" || kv.internet === "302",
      `HTTP ${kv.internet} (Chrome hangs at start without it)`,
    ],
    ["screen session", !!kv.console && kv.console !== "root", `console user: ${kv.console} (the full-screen Chrome needs one)`],
    ["Chrome", kv.chrome === "yes", kv.chrome ?? "?"],
    ["bun", kv.bun === local, `${kv.bun} there, ${local} here`],
    ["disk", true, `${kv.disk} free`],
    [
      "Chrome mode",
      kv.chrome_mode === "kiosk",
      `${kv.chrome_mode || "unset (headless)"} there, ${labConfig().chrome ?? "headless"} here (~/.kerr-lab/config.json; the lab wants kiosk there)`,
    ],
    ["test Chromes", Number(kv.chromes) <= 1, `${kv.chromes} running there (one at a time per Mac)`],
    ["sleep", kv.sleep === "0", `system sleep ${kv.sleep} min (0: never — a sleeping Mac drops the run)`],
    ["load", true, kv.load ?? "?"],
    ["GPU queue", true, kv.gpu_lock ?? "?"],
    ["Earth data", true, `${kv.earth_data ?? "?"} there (${REMOTE_EARTH}); here ${earthDataDir()} (bun scripts/remote.ts earth-sync)`],
  ];
  console.log(`${HOST} — macOS ${kv.os}, ${kv.user}`);
  for (const [k, ok, d] of checks) console.log(`  ${ok ? "✓" : "✗"} ${k.padEnd(15)} ${d}`);
  const bad = checks.filter((c) => !c[1]).length;
  if (!bad) await runner(["status"]);
  process.exit(bad ? 1 : 0);
}

/** A probe's `key=value` lines, as an object. */
async function probeKv(script: string): Promise<Record<string, string>> {
  const p = Bun.spawn(sh(script), { stdout: "pipe", stderr: "inherit" });
  const kv = Object.fromEntries(
    (await new Response(p.stdout).text())
      .trim()
      .split("\n")
      .map((l) => l.replace(/\r$/, ""))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
  await p.exited;
  return kv;
}

// (PowerShell carried as -EncodedCommand: no quote of it for bash or cmd to read)
const ps1 = (script: string) =>
  `powershell -NoProfile -EncodedCommand ${Buffer.from(`$ProgressPreference="SilentlyContinue"; ${script}`, "utf16le").toString("base64")} 2>/dev/null`;

/** The PC's health: reached, its network, its desktop session, Chrome, bun, its GPU, its power plan, its queue. */
async function doctorWindows(ms: number) {
  // (powercfg: a setting's AC index is the second last hex of its query; Windows' names are localised, the GUIDs
  // are not — sleep: SUB_SLEEP/STANDBYIDLE, the screen: SUB_VIDEO/VIDEOIDLE)
  const power = (group: string, setting: string) =>
    `$(powercfg //query SCHEME_CURRENT ${group} ${setting} | grep -o '0x[0-9a-f]\\{8\\}' | tail -2 | head -1)`;
  const testChromes =
    "@(Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Where-Object { $_.CommandLine -match 'remote-debugging-port=' -and $_.CommandLine -notmatch '--type=' }).Count";
  const probe = [
    "echo os=$(cmd //c ver | tr -d '\\r' | grep -o '[0-9][0-9.]*' | head -1)",
    "echo bun=$(bun --version 2>/dev/null || echo none)",
    "echo user=$(whoami)",
    // (the full-screen Chrome needs the user's open desktop session: the job's scheduled task runs in it)
    // (Win32_ComputerSystem.UserName: the user at the screen — `query user` does not exist on Windows Home, louis-pc's)
    "echo console=$(powershell -NoProfile -Command '(Get-CimInstance Win32_ComputerSystem).UserName' 2>/dev/null | tr -d '\\r' | sed 's/.*\\\\//')",
    "echo internet=$(curl -s -o /dev/null -m 6 -w %{http_code} https://www.google.com || echo 000)",
    `echo chrome=$(test -f "/c/Program Files/Google/Chrome/Application/chrome.exe" && echo yes || echo no)`,
    "echo disk=$(df -h ~ | tail -1 | awk '{print $4}')",
    "echo gpu=$(nvidia-smi --query-gpu=name,driver_version,memory.used --format=csv,noheader 2>/dev/null | head -1)",
    // (a laptop on battery: Windows starts no scheduled task — the job's worker never starts —, and its sleep, lock
    // and power limits come back: louis-pc, 22 Dec 2026; a desktop has no battery: empty)
    "echo mains=$(powershell -NoProfile -Command '(Get-CimInstance -Namespace root/wmi -ClassName BatteryStatus -EA 0).PowerOnline' 2>/dev/null | tr -d '\\r' | head -1)",
    `echo sleep=${power("238c9fa8-0aad-41ed-83f4-97be242c8f20", "29f6c1db-86da-48c5-9fdb-f2b67b1f44da")}`,
    `echo display_sleep=${power("7516b95f-f776-4464-8c53-06167f40cc99", "3c0bc021-c8a8-4e07-a973-6b14cbcb2b7e")}`,
    `echo chrome_mode=$(sed -n 's/.*"chrome": *"\\([a-z]*\\)".*/\\1/p' ~/.kerr-lab/config.json 2>/dev/null)`,
    `echo chromes=$(${ps1(testChromes)} | tr -d '\\r')`,
    `echo gpu_lock=$(test -e ${DIR}/gpu.lock && cat ${DIR}/gpu.lock/owner 2>/dev/null | head -c 80 || echo free)`,
    `echo clone=$(cd '${CLONE}' 2>/dev/null && echo "$(git log -1 --format=%h) autocrlf=$(git config core.autocrlf)")`,
  ].join("; ");
  const kv = await probeKv(probe);
  const local = Bun.version;
  const secs = (h?: string) => (h ? Number.parseInt(h, 16) : Number.NaN);
  const minutes = (h?: string) => (secs(h) === 0 ? "never" : Number.isNaN(secs(h)) ? "?" : `${Math.round(secs(h) / 60)} min`);
  const me = (kv.user ?? "").split("\\").pop()!.toLowerCase();
  const checks: [string, boolean, string][] = [
    ["reached", true, `${ms} ms`],
    ["internet", ["200", "301", "302"].includes(kv.internet ?? ""), `HTTP ${kv.internet} (Chrome hangs at start without it)`],
    [
      "desktop session",
      !!kv.console && kv.console.toLowerCase() === me,
      `console user: ${kv.console || "nobody"} (the full-screen Chrome needs ${me}'s open session)`,
    ],
    ["Chrome", kv.chrome === "yes", kv.chrome ?? "?"],
    ["bun", kv.bun === local, `${kv.bun} there, ${local} here`],
    ["GPU", !!kv.gpu, kv.gpu || "nvidia-smi said nothing"],
    ["disk", true, `${kv.disk} free`],
    [
      "mains power",
      kv.mains !== "False",
      kv.mains === "False"
        ? "on battery — plug it in: Windows starts no scheduled task on battery (the job never starts) and it sleeps and locks"
        : kv.mains === "True"
          ? "plugged in"
          : "no battery",
    ],
    [
      "Chrome mode",
      kv.chrome_mode === "kiosk",
      `${kv.chrome_mode || "unset (headless)"} there (~/.kerr-lab/config.json; the lab wants kiosk there)`,
    ],
    ["test Chromes", Number(kv.chromes) <= 1, `${kv.chromes} running there (one at a time per machine)`],
    ["sleep", secs(kv.sleep) === 0, `system sleep on mains: ${minutes(kv.sleep)} (never: a sleeping PC drops the run)`],
    ["display sleep", true, `screen off after ${minutes(kv.display_sleep)} on mains`],
    ["clone", /autocrlf=false/.test(kv.clone ?? ""), `~/${CLONE} at ${kv.clone || "— missing"} (false: LF, as the shaders want)`],
    ["GPU queue", true, kv.gpu_lock ?? "?"],
  ];
  console.log(`${HOST} — Windows ${kv.os}, ${kv.user}`);
  for (const [k, ok, d] of checks) console.log(`  ${ok ? "✓" : "✗"} ${k.padEnd(15)} ${d}`);
  const bad = checks.filter((c) => !c[1]).length;
  if (!bad) await runner(["status"]);
  process.exit(bad ? 1 : 0);
}

/** the e2e's Earth data both ways (PLAN-J8 J8-T): what one Mac has and the other lacks, copied; nothing ever overwritten */
async function earthSync() {
  if (WIN) die("earth-sync: the PC keeps its own Earth data (set ~/.kerr-lab/config.json earthData there); no rsync to Windows");
  const here = earthDataDir();
  mkdirSync(here, { recursive: true });
  await Bun.spawn(sh(`mkdir -p ${REMOTE_EARTH}`), { stdout: "inherit", stderr: "inherit" }).exited;
  for (const [from, to, label] of [
    [`${here}/`, `${HOST}:${REMOTE_EARTH}/`, `here → ${HOST}`],
    [`${HOST}:${REMOTE_EARTH}/`, `${here}/`, `${HOST} → here`],
  ] as const) {
    const t0 = performance.now();
    const r = Bun.spawnSync(["rsync", ...rsyncE(), "-a", "--ignore-existing", "--exclude", "*.tmp", "--stats", from, to], {
      stdout: "pipe",
      stderr: "inherit",
    });
    const out = r.stdout.toString();
    const n = out.match(/Number of regular files transferred: ([\d,]+)/)?.[1] ?? "?";
    const b = out.match(/Total transferred file size: ([\d,]+)/)?.[1] ?? "?";
    console.log(
      `remote: earth-sync ${label}: ${n} files, ${b} bytes, ${((performance.now() - t0) / 1000).toFixed(1)} s${r.exitCode ? ` (rsync exit ${r.exitCode})` : ""}`,
    );
  }
}

const sub = argv[0];
if (sub === "run" && argv.includes("--")) {
  const kept = notSent(argv.slice(argv.indexOf("--") + 1).flatMap((a) => a.split(/\s+/)));
  if (kept.length)
    die(`${kept.join(", ")}: ignored by git, never sent there — play it here, or give it a name git keeps (docs/E2E.md, zz-*)`);
}
if (sub === "doctor") await doctor();
else if (!(await (WIN ? patiently(`${HOST} reached`, () => reach(true)) : reach()))) process.exit(2);
if (sub === "run") {
  const dd = argv.indexOf("--");
  if (dd < 0 || dd === argv.length - 1) die("run [--headless] [--cpu] [--hold s] [--name n] [--detach] [--keep-copy] -- <command…>");
  const opts = argv.slice(1, dd);
  const cmd = shellJoin(argv.slice(dd + 1));
  const flag = (k: string) => opts.includes(`--${k}`);
  const val = (k: string) => {
    const i = opts.indexOf(`--${k}`);
    return i >= 0 ? opts[i + 1] : undefined;
  };
  const no = closed(HOST);
  if (no) die(no);
  const cpu = flag("cpu");
  // (the commit the tree comes from, "+" if changed since: the job's KERR_COMMIT — its copy has no .git)
  const dirty = !!(await Bun.$`git status --porcelain --untracked-files=no`.quiet().nothrow().text()).trim();
  const commit = `${(await Bun.$`git rev-parse --short HEAD`.quiet().nothrow().text()).trim()}${dirty ? "+" : ""}`;
  const job = {
    cmd,
    gpu: !cpu,
    headed: !cpu && !flag("headless"),
    hold: Number(val("hold") ?? 0),
    maxCpu: Number(val("max-cpu") ?? 0),
    host: HOST,
    commit,
    // (and what it is, its untracked files with it: the copy there has no git to ask — lib/tree.ts)
    tree: treeOf(),
    keepCopy: flag("keep-copy"),
  };
  // (its name: --name, or the test file's, or the command's first word)
  // (a test file first — not bun test's --preload one, named before it)
  const words = cmd.split(/\s+/);

  const guess =
    (words.find((w) => /\.test\.ts$/.test(w)) ?? words.find((w) => /\.(ts|js)$/.test(w)))
      ?.replace(/^.*\//, "")
      .replace(/(\.e2e)?(\.test)?\.ts$/, "") ?? words.find((w) => !w.includes("="));
  const name = (val("name") ?? guess ?? "job").replace(/[^a-z0-9-]+/gi, "-").slice(0, 40);
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const id = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${name}`;
  await withSyncLock(() => sync(id));
  const b64 = Buffer.from(JSON.stringify(job)).toString("base64");
  // (start is never sent twice — a job started whose answer the link lost would run twice —: ssh's 255 means « not known », and the
  //  follow, as patient as the link, then says whether it runs: the runner's « no such job » ends it)
  const started = (await runner(["start", id, b64], { quiet: true })).code;
  if (started === 255) console.error(`remote: the link to ${HOST} dropped as ${id} was started — followed to see whether it runs`);
  else if (started !== 0) die("start failed");
  console.error(`remote: ${id} started on ${HOST}${job.headed ? ", full screen" : job.gpu ? ", headless" : ", CPU only"}`);
  if (flag("detach")) console.log(id);
  else process.exit(await follow(id));
} else if (sub === "sync") await withSyncLock(() => sync());
else if (sub === "earth-sync") await earthSync();
else if (sub === "status") process.exit((await runner(["status"])).code);
else if (sub === "logs") {
  const id = argv[1] ?? die("logs <id> [-f]");
  if (argv.includes("-f")) process.exit(await follow(id));
  process.exit(Bun.spawnSync(sh(`cat ${DIR}/runs/${id}/.job/log`), { stdout: "inherit", stderr: "inherit" }).exitCode);
} else if (sub === "fetch") await fetch(argv[1] ?? die("fetch <id>"));
else if (sub === "cancel") process.exit((await runner(["cancel", argv[1] ?? die("cancel <id>")])).code);
else if (sub === "clean")
  process.exit((await runner(["clean", "--keep", argv.includes("--keep") ? argv[argv.indexOf("--keep") + 1]! : "10"])).code);
else
  die("run | status | logs <id> [-f] | fetch <id> | cancel <id> | clean [--keep n] | sync | doctor — see the header of scripts/remote.ts");
