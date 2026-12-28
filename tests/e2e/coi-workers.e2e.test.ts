// The game's page cross-origin isolated by its Service Worker alone, as on GitHub Pages (no headers of the server's own): the page AND
// every worker it starts. A site of the test's own — the built sw.js, a bare page, a worker, the on-board computer's real kernel.js —, not
// the game: nothing here waits for a GPU, a tile or a compile.
// Learned when it passes: multi-CPU Linux and the workers of the game live together on GitHub Pages, and the saved disk moves there.
// Duration: ~15 s
// Done when: the isolated page's workers answer, through the worker's cache too; without the headers on their script (the witness: the
// Service Worker of before) Chrome refuses them.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { COI_COOKIE } from "../../src/obc/isolation";
import { E2E } from "./lib/app";
import { type Cdp, launch } from "./lib/cdp";

describe.skipIf(!E2E)("the page isolated by its Service Worker (GitHub Pages)", () => {
  const dir = mkdtempSync(join(tmpdir(), "kerr-coi-"));
  let cdp: Cdp;
  let srv: ReturnType<typeof Bun.serve>;
  /** the headers left off the workers' scripts: the Service Worker of before 28 Dec 2026 (the witness) */
  let before = false;
  const js = async <T>(expression: string): Promise<T> => {
    const r = await cdp.send<{ result: { value: T }; exceptionDetails?: { exception?: { description?: string }; text: string } }>(
      "Runtime.evaluate",
      { expression, awaitPromise: true, returnByValue: true },
      20,
    );
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const until = async (expression: string, what: string) => {
    for (let i = 0; i < 100; i++) {
      if (await js<boolean>(expression).catch(() => false)) return;
      await Bun.sleep(100);
    }
    throw new Error(`10 s without: ${what}`);
  };
  /** what a worker of `url` answers, or that Chrome refused it */
  const worker = (url: string, name = "") =>
    js<string>(`new Promise((ok) => {
      const w = new Worker(${JSON.stringify(url)}, { type: "module", name: ${JSON.stringify(name)} });
      w.onmessage = (e) => { ok(typeof e.data === "string" ? e.data : JSON.stringify(e.data)); w.terminate(); };
      w.onerror = (e) => ok("refused " + (e.message ?? ""));
      setTimeout(() => ok("silent"), 8000);
    })`);

  beforeAll(async () => {
    const define = { __BUILD__: '"coi-test"', __DIRS__: '["obc"]' };
    const [sw, kernel] = await Promise.all([
      Bun.build({ entrypoints: ["src/sw.ts"], outdir: dir, define }),
      Bun.build({ entrypoints: ["src/obc/kernel-module.ts"], outdir: join(dir, "obc"), naming: "kernel.js", target: "browser" }),
    ]);
    expect(sw.success && kernel.success).toBe(true);
    const old = (await Bun.file(join(dir, "sw.js")).text()).replace(
      /(\w+)\.destination === "worker"/,
      'false && $1.destination === "worker"',
    );
    expect(old).toContain("false && ");
    srv = Bun.serve({
      port: 0,
      async fetch(req) {
        const p = new URL(req.url).pathname;
        const script = (body: string | Blob) =>
          new Response(body, { headers: { "content-type": "text/javascript", "cache-control": "no-store" } });
        if (p === "/")
          return new Response("<!doctype html><title>coi</title>", {
            headers: { "content-type": "text/html", "cache-control": "no-store" },
          });
        if (p === "/sw.js") return script(before ? old : Bun.file(join(dir, "sw.js")));
        if (p === "/obc/kernel.js") return script(Bun.file(join(dir, "obc/kernel.js")));
        if (p === "/tiny-worker.js" || p === "/tiny-a1b2c3d4.js")
          return script("postMessage('here ' + self.crossOriginIsolated + ' ' + typeof SharedArrayBuffer)");
        return new Response("[]", { status: p === "/precache.json" ? 200 : 404 });
      },
    });
    cdp = await launch({ width: 800, height: 600 });
  }, 60_000);
  afterAll(() => {
    cdp?.close();
    srv?.stop(true);
    rmSync(dir, { recursive: true, force: true });
  });

  /** the page opened with this Service Worker in charge and the player's cookie at 1 */
  async function open(old: boolean) {
    before = old;
    // (an origin each: a Service Worker replaced on the same one waits for its page to go)
    await cdp.send("Page.navigate", { url: `http://${old ? "127.0.0.1" : "localhost"}:${srv.port}/` });
    await until("document.readyState === 'complete' && document.title === 'coi'", "the page");
    await js(`(async () => {

      document.cookie = "${COI_COOKIE}=1; path=/";
      await navigator.serviceWorker.register("sw.js");
      await navigator.serviceWorker.ready;
    })()`);
    await until("navigator.serviceWorker.ready.then((r) => r.active?.state === 'activated')", "the Service Worker in charge");
    await cdp.send("Page.reload");
    await until("!!navigator.serviceWorker.controller && crossOriginIsolated && document.title === 'coi'", "the page isolated");
  }

  test("witness: the headers on the page alone, and it has no worker left", async () => {
    await open(true);
    expect(await worker("tiny-worker.js")).toStartWith("refused");
  }, 40_000);

  test("its workers answer, isolated as it is — from the network, from the cache, cut off", async () => {
    await open(false);
    for (const url of ["tiny-worker.js", "tiny-a1b2c3d4.js", "tiny-a1b2c3d4.js"]) expect(await worker(url)).toBe("here true function");
    await cdp.offline(true);
    expect(await worker("tiny-worker.js")).toBe("here true function");
    await cdp.offline(false);
  }, 40_000);

  test("the on-board computer's kernel module starts as the worker that moves the disk, and answers", async () => {
    // (no disk to move here: it says so — what matters is that it runs)
    const said = await worker("obc/kernel.js?v=coi-test", "kerr-obc-disk");
    expect(said).not.toStartWith("refused");
    expect(said).not.toBe("silent");
    console.log(`  the worker: ${said}`);
    // (and with the cookie off, the page and its workers as before: nothing isolated)
    await js(`document.cookie = "${COI_COOKIE}=0; path=/"`);
    await cdp.send("Page.reload");
    await until("!crossOriginIsolated && !!navigator.serviceWorker.controller", "the page not isolated");
    expect(await worker("tiny-worker.js")).toBe("here false undefined");
  }, 40_000);
});
