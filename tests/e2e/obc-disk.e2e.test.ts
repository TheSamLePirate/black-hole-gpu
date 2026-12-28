// The Linux on-board computer's saved disk and its machine, across unkernel's releases (docs/PLAN-LINUX-OBC.md, lot OBC-22): the real disk of
// a player of unkernel 0.2.0 (tests/fixtures/obc) is found whole by today's kernel, moved from IndexedDB to OPFS, its old copy cleared only
// after a second start; a second tab never writes it; a suspended session goes on where it was, its terminals with it; several CPUs once the
// page is isolated; swap.
// Duration: ~1 min on this Mac.
// Done when: the machine with four CPUs and its compressed swap has read the player's files.
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { UNKERNEL_LINUX, UNKERNEL_RELEASE } from "../../src/obc/release";
import { App, E2E, stopServer } from "./lib/app";

type Status = {
  phase: string;
  bootMs: number;
  lastError: string | null;
  release: string;
  hasSnapshot: boolean;
  disk: { backend: string | null; notice: string | null };
};
type Info = { backend: string | null; savedBytes: number | null; oldCopyBytes: number | null };

describe.skipIf(!E2E)("the on-board computer's saved disk and machine", () => {
  let app: App;
  const sh = async (c: string) => {
    const r = await app.js<{ ok: boolean; stdout: string; stderr: string }>(`__bh.obc.exec(${JSON.stringify(c)})`);
    if (!r.ok) throw new Error(`${c}: ${r.stderr || r.stdout}`);
    return r.stdout.trim();
  };
  const boot = async () => {
    const st = await app.js<Status>("__bh.obc.boot()");
    expect({ phase: st.phase, error: st.lastError }).toEqual({ phase: "ready", error: null });
    return st;
  };
  const info = () => app.js<Info>("__bh.obc.diskInfo()");
  const theirFiles = async () => {
    expect(await sh("cat /home/pilot/notes.txt")).toBe("le carnet du pilote");
    expect(await sh("/home/pilot/mine.sh")).toBe("mon script");
    expect(await sh("cd /home/pilot && sha256sum -c photo.sha")).toBe("photo.bin: OK");
    expect(await sh("cat /etc/obc-mine")).toBe("kept");
    expect(await sh("tree --version")).toContain("tree v2");
  };

  beforeAll(async () => {
    app = await App.boot({ hash: "scene=game:artemis", width: 1280, height: 800 });
    app.steps([
      "Le disque d'un joueur de la 0.2.0 remis dans la page",
      "Repris par le noyau d'aujourd'hui, passé en OPFS",
      "Second démarrage : l'ancienne copie effacée",
      "Un autre onglet a le disque : en mémoire",
      "Suspendu, repris : le terminal continue",
      "Page isolée : plusieurs processeurs, mémoire d'échange",
    ]);
    app.estimate(60);
  }, 900_000);
  // (what the computer noted, said with each test: the reason of a failure is there)
  let said = 0;
  afterEach(async () => {
    const logs = (await app?.js<string[]>("__bh.obc.getLogs()").catch(() => [])) ?? [];
    if (logs.length < said) said = 0;
    for (const l of logs.slice(said)) console.log(`    [OBC] ${l}`);
    said = logs.length;
  });
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("a player's 0.2.0 disk is found whole, moved to OPFS, its old copy kept until a second start", async () => {
    await app.step("Le disque d'un joueur de la 0.2.0 remis dans la page");
    // (nothing of the computer's fetched before it is opened)
    const before = await app.js<string[]>(`performance.getEntriesByType("resource").map((e) => e.name).filter((n) => n.includes("/obc/"))`);
    expect(before).toEqual([]);
    const dump = gunzipSync(readFileSync("tests/fixtures/obc/kwdata-0.2.0.json.gz")).toString();
    await app.js("(window.__dump = '', true)");
    for (let i = 0; i < dump.length; i += 1_000_000)
      await app.js(`(window.__dump += ${JSON.stringify(dump.slice(i, i + 1_000_000))}, true)`);
    const rows = await app.js<number>(`(async () => {
      const d = JSON.parse(window.__dump); delete window.__dump;
      const un = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
      const db = await new Promise((ok, no) => {
        const q = indexedDB.open(d.name, d.version);
        q.onupgradeneeded = () => { for (const s of d.stores) q.result.createObjectStore(s.name, s.keyPath ? { keyPath: s.keyPath } : undefined); };
        q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
      });
      let n = 0;
      for (const s of d.stores) {
        const tx = db.transaction(s.name, "readwrite");
        for (const [k, v] of s.rows) { const x = v.b64 !== undefined ? un(v.b64) : v.ab64 !== undefined ? un(v.ab64).buffer : v.v; s.keyPath ? tx.objectStore(s.name).put(x) : tx.objectStore(s.name).put(x, k); n++; }
        await new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = () => no(tx.error); });
      }
      db.close();
      return n;
    })()`);
    expect(rows).toBeGreaterThan(800);
    await app.stepDone(`${rows} enregistrements`);

    await app.step("Repris par le noyau d'aujourd'hui, passé en OPFS");
    const st = await boot();
    expect(st.release).toBe(UNKERNEL_RELEASE);
    expect(st.disk).toEqual({ backend: "opfs", notice: null });
    expect(await sh("uname -r")).toContain(UNKERNEL_LINUX);
    await theirFiles();
    const i = await info();
    expect(i.oldCopyBytes ?? 0).toBeGreaterThan(3e6);
    await sh("echo écrit en 0.3 > /home/pilot/apres.txt && sync");
    await app.stepDone(
      `noyau ${UNKERNEL_LINUX}, démarré en ${st.bootMs} ms, ancienne copie ${((i.oldCopyBytes ?? 0) / 2 ** 20).toFixed(1)} Mio`,
    );

    await app.step("Second démarrage : l'ancienne copie effacée");
    // (the page reloaded with the machine running: what was synced is there)
    await app.load("scene=game:artemis");
    await boot();
    await theirFiles();
    expect(await sh("cat /home/pilot/apres.txt")).toBe("écrit en 0.3");
    await app.waitFor("(async () => ((await __bh.obc.diskInfo()).oldCopyBytes ?? 0) === 0)()", 15_000);
    const after = await info();
    expect(after.backend).toBe("opfs");
    expect(after.savedBytes ?? 0).toBeGreaterThan(1e6);
    await app.stepDone(`OPFS ${((after.savedBytes ?? 0) / 2 ** 20).toFixed(1)} Mio, plus de copie`);
    expect(app.cdp.errors).toEqual([]);
  }, 120_000);

  test("another tab holds the disk: this one works in memory and says so, the disk untouched", async () => {
    await app.step("Un autre onglet a le disque : en mémoire");
    await app.js("__bh.obc.stop()");
    await app.js(
      `new Promise((got) => navigator.locks.request("kerr-obc-disk", () => { got(true); return new Promise((free) => (window.__free = free)); }))`,
    );
    const st = await boot();
    expect(st.disk.backend).toBe("memory");
    expect(st.disk.notice).toContain("Another tab");
    await sh("mkdir -p /home/pilot && echo ailleurs > /home/pilot/apres.txt && sync");
    await app.js("__bh.obc.stop()");
    await app.js("(window.__free(), true)");
    const again = await boot();
    expect(again.disk.backend).toBe("opfs");
    expect(await sh("cat /home/pilot/apres.txt")).toBe("écrit en 0.3");
    await app.stepDone("disque intact");
  }, 60_000);

  test("suspended, then resumed: the same machine, its terminal's program still counting", async () => {
    await app.step("Suspendu, repris : le terminal continue");
    const tab = await app.js<{ id: string }>(
      `__bh.obc.openTab({ title: "compte", cmd: "i=0; while :; do i=$((i+1)); echo $i > /tmp/count; sleep 0.1; done" })`,
    );
    expect(tab.id).toStartWith("pty-");
    await app.waitFor(`(async () => Number((await __bh.obc.exec("cat /tmp/count 2>/dev/null")).stdout) > 5)()`, 10_000);
    const n0 = Number(await sh("cat /tmp/count"));
    const r = await app.js<{ ok: boolean; mode?: string }>("__bh.obc.suspend()");
    expect(r).toMatchObject({ ok: true, mode: "snapshot" });
    const t0 = performance.now();
    const st = await app.js<Status>("__bh.obc.resume()");
    const ms = performance.now() - t0;
    expect({ phase: st.phase, error: st.lastError }).toEqual({ phase: "ready", error: null });
    // (/tmp is in memory: a fresh start would have lost the count)
    const n1 = Number(await sh("cat /tmp/count"));
    expect(n1).toBeGreaterThanOrEqual(n0);
    await app.waitFor(`(async () => Number((await __bh.obc.exec("cat /tmp/count")).stdout) > ${n1})()`, 5_000);
    const tabs = await app.js<{ id: string; running: boolean }[]>("__bh.obc.listTabs()");
    expect(tabs.some((x) => x.id === tab.id && x.running)).toBe(true);
    expect(JSON.parse(await sh("cat /obc/telemetry.json")).v).toBe(1);
    await app.stepDone(`repris en ${Math.round(ms)} ms, compte ${n0} → ${n1}`);
  }, 60_000);

  test("the page isolated: four CPUs; a compressed swap", async () => {
    await app.step("Page isolée : plusieurs processeurs, mémoire d'échange");
    await app.js("__bh.obc.stop()");
    await app.js(`(document.cookie = "kerr_coi=1; path=/", __bh.obc.setConfig({ cpus: 4, swap: "zram" }), true)`);
    await app.load("scene=game:artemis");
    expect(await app.js<boolean>("crossOriginIsolated")).toBe(true);
    await boot();
    const ks = await app.js<{ cpus: number; cpuLimit: string | null; transport: string }>("__bh.obc.kernelStats()");
    expect({ cpus: ks.cpus, limit: ks.cpuLimit }).toEqual({ cpus: 4, limit: null });
    expect(await sh("nproc")).toBe("4");
    expect(await sh("cat /proc/swaps")).toContain("zram0");
    await theirFiles();
    await app.stepDone(`4 vCPU (${ks.transport}), zram`);
    expect(app.cdp.errors).toEqual([]);
  }, 90_000);
});
