import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize } from "node:path";
import { createRooms } from "../../server/rooms";
import { NetClient } from "../../src/net/client";
import { readInstruments } from "../../src/net/instruments";
import { emptyVisual } from "../../src/net/proto";
import { geodeticToCart, WGS84_A, WGS84_F } from "../../src/system/ellipsoid";
import { type Cdp, launch } from "./lib/cdp";

// contract — The crew's console as the site serves it, each craft's part apart (docs/PLAN-CREW-TOUS-APPAREILS.md L2): built by the site's own
// command (scripts/build-pages.ts), served with its headers (deploy/nginx.conf) at the root and under a folder, as GitHub Pages does. A
// scripted pilot (no simulator) flies an F-35 then an H145:
//   1 at the root, under /kerr/: the H145's part asked at its place and drawn, nothing asked elsewhere;
//   2 the network cut once the console is idle: the craft changed then still has its views (they were fetched before);
//   3 a tablet left open while the site is updated, its craft's part gone: a clear word and a button — reloaded, back in its room,
//     the views there; with no network at all: another word, asked again when it returns.
// Shots in remote-results/crew-parts/. Duration: ~40 s on this Mac.
// Done when: each step's state is read in the page, no page error but the parts taken away on purpose
const OUT = "remote-results/crew-parts";
const E2E = process.env.E2E === "1";
const D = Math.PI / 180;

/** nginx's own headers for what is asked again each time */
const HEADERS = {
  "Cache-Control": "no-cache",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy": "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
  "Cross-Origin-Resource-Policy": "cross-origin",
};

describe.skipIf(!E2E)("crew — its parts as the site serves them", () => {
  let cdp: Cdp;
  let server: ReturnType<typeof Bun.serve>;
  let ana: NetClient;
  let timer: Timer;
  let craft: "f35" | "h145" = "f35";
  const dir = join(tmpdir(), `kerr-crew-parts-${process.pid}`);
  /** files the site no longer has (an update), the paths asked */
  const gone = new Set<string>();
  const asked: string[] = [];
  const js = async <T>(e: string): Promise<T> => {
    const r = await cdp.send<{ result?: { value?: T }; exceptionDetails?: { text: string } }>("Runtime.evaluate", {
      expression: `(async () => (${e}))()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) throw new Error(`${e}: ${r.exceptionDetails.text}`);
    return r.result?.value as T;
  };
  const wait = async (e: string, ms = 15_000) => {
    const t0 = Date.now();
    for (;;) {
      if (await js<boolean>(`!!(${e})`).catch(() => false)) return;
      if (Date.now() - t0 > ms) throw new Error(`waited ${ms} ms: ${e}`);
      await Bun.sleep(100);
    }
  };
  const shot = async (name: string) => {
    const r = await cdp.send<{ data: string }>("Page.captureScreenshot", { format: "png" });
    await Bun.write(`${OUT}/${name}.png`, Buffer.from(r.data, "base64"));
  };
  const open = async (path: string) => {
    asked.length = 0;
    await cdp.send("Page.navigate", { url: `http://localhost:${server.port}${path}crew/?t=${Date.now()}` });
    await wait("!!window.__crew");
    await js(`__crew.join("${ana.room!.code}", "Ben")`);
    await wait("!!__crew.model.own()?.snapshot?.craft");
  };
  const drawn = `document.body.dataset.profile === "heli" && !!__crew.views.part && document.querySelector("#mcp").dataset.kind === "craft"`;
  const parts = () => asked.filter((p) => /\/crew\/(?!index)[\w-]+\.js$/.test(p));
  const build = async () => {
    const line = (await Bun.file("scripts/build-pages.ts").text()).split("\n").find((l) => l.includes("./crew/index.html"))!;
    const args = /bun build (.*?) --define/.exec(line)![1]!.replace("_site/crew", dir).split(" ");
    const p = Bun.spawnSync(["bun", "build", ...args, "--define", '__KERR_SUBPATH__=""']);
    if (p.exitCode) throw new Error(p.stderr.toString());
  };

  /** what the pilot sends of the craft flown now */
  const snap = (t: number) => {
    const heli = craft === "h145";
    return {
      ...{ v: 1, t, body: "earth", geo: { lat: 43.1, lon: 6.1, heading: 1 } },
      metrics: { alt: 560, speed: 0, vz: 0 },
      flight: { pitch: 0.02, bank: 0, hdg: 1, agl: 20, gs: 0.6 },
      craft: { id: craft, kind: heli ? "heli" : "jet", name: heli ? "H145" : "F-35", lands: true, ring: false },
      caps: { on: true, fam: heli ? ["nav", "heli", "game"] : ["nav", "config", "jet", "game"] },
      ...(heli
        ? {
            heli: {
              ...{ kind: "h145", hoist: true, onGround: false, agl: 20, radar: 20, ahead: 0.5, right: -0.3, climb: 0, air: 1, nr: 1 },
              ...{ torque: [0.5, 0.5], engines: [true, true], fuelKg: 300, fuelFull: 723, mode: "gtc", guard: true },
              holds: { place: false, height: true, heading: true },
              line: { from: "hoist", kind: "rescuer", length: 12, asked: 20, r: [1, 2, -13], pull: 1100, lean: 9, down: false },
            },
          }
        : {}),
    };
  };

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    // (the scripted pilot's figures are the console's: said here, not by a wait that ends)
    for (craft of ["h145", "f35"] as const) expect(readInstruments(snap(0))?.craft?.id).toBe(craft);
    await build();
    const rooms = createRooms({ db: ":memory:", build: "e2e", origin: () => true, turn: null });
    server = Bun.serve({
      port: 0,
      async fetch(req, srv) {
        const url = new URL(req.url);
        if (req.headers.get("upgrade")?.toLowerCase() === "websocket") return rooms.upgrade(req, srv);
        asked.push(url.pathname);
        const rel = /^\/(?:kerr\/)?crew\/(.*)$/.exec(url.pathname)?.[1];
        const f = rel === undefined ? null : Bun.file(join(dir, normalize(rel || "index.html")));
        if (!f || gone.has(rel!) || !(await f.exists()))
          return new Response("404", { status: 404, headers: { "Content-Type": "text/html" } });
        return new Response(f, { headers: HEADERS });
      },
      websocket: { ...rooms.websocket, maxPayloadLength: 65_536 },
    });
    ana = new NetClient({
      url: `ws://localhost:${server.port}/net`,
      build: "e2e",
      id: { device: "e2e-parts-ana", name: "Ana", colour: "#ffb43c" },
      p2p: false,
    });
    await ana.create("Parts", 0);
    let t = 0;
    timer = setInterval(() => {
      t += 0.25;
      const p = geodeticToCart(WGS84_A, WGS84_F, 43.1 * D, 6.1 * D, 600);
      ana.sendCraft({
        ...{ frame: 0, body: 0, kind: 3, flags: 0, p, v: [0, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], a: [0, 0, 0] },
        vis: emptyVisual(),
      } as never);
      ana.event({ kind: "instruments", data: snap(t) } as never);
    }, 250);
    cdp = await launch({ width: 1180, height: 820 });
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("kerr.crew.lang", "fr")` });
  }, 1_500_000);
  afterAll(() => {
    clearInterval(timer);
    ana?.close();
    cdp?.close();
    server?.stop(true);
    rmSync(dir, { recursive: true, force: true });
  });

  test("at the root and under a folder: the part asked beside the page, its views drawn", async () => {
    for (const path of ["/", "/kerr/"]) {
      craft = "f35";
      await open(path);
      craft = "h145";
      await wait(drawn);
      await js(`(__crew.setView("hover"), 1)`);
      await Bun.sleep(400);
      await shot(path === "/" ? "1-racine" : "1-sous-dossier");
      expect(parts().length).toBeGreaterThan(1);
      for (const p of parts()) expect(p.startsWith(`${path}crew/`)).toBe(true);
    }
    expect(cdp.errors).toEqual([]);
  }, 60_000);

  test("the network cut in flight: the craft changed then has its views, fetched while the console was idle", async () => {
    craft = "f35";
    await open("/");
    await wait(`performance.getEntriesByType("resource").filter((e) => /crew\\/[\\w-]+\\.js$/.test(e.name)).length >= 4`);
    for (const p of new Bun.Glob("*.js").scanSync(dir)) gone.add(p);
    craft = "h145";
    await wait(drawn);
    expect(await js<boolean>(`document.querySelector("#part-state").hidden`)).toBe(true);
    gone.clear();
  }, 60_000);

  test("the site updated while the tablet was open, its part gone: said, reloaded by its button, back in its room", async () => {
    craft = "f35";
    // (its part never fetched: the idle fetch held off, as on a tablet asleep since)
    const { identifier } = await cdp.send<{ identifier: string }>("Page.addScriptToEvaluateOnNewDocument", {
      source: "window.requestIdleCallback = () => 0",
    });
    await open("/");
    await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    const page = join(dir, "index.html");
    const html = await Bun.file(page).text();
    const src = /src="\.\/([^"]+\.js)"/.exec(html)![1]!;
    const had = await js<string[]>(`performance.getEntriesByType("resource").map((e) => e.name.split("/").at(-1))`);
    for (const p of new Bun.Glob("*.js").scanSync(dir)) if (!had.includes(p)) gone.add(p);
    // (no network at all, first: the page cannot be read either)
    gone.add("index.html").add("");
    craft = "h145";
    await wait(`!document.querySelector("#part-state").hidden`);
    expect(await js<string>(`document.querySelector("#part-state").textContent`)).toMatch(/réseau/);
    await shot("3-hors-ligne");
    // (the site back, with another console)
    await Bun.write(join(dir, `new-${src}`), Bun.file(join(dir, src)));
    await Bun.write(page, html.replace(src, `new-${src}`));
    gone.delete("index.html");
    gone.delete("");
    await js(`(document.querySelector("#part-retry").click(), 1)`);
    await wait(`!!document.querySelector("#part-reload")`);
    expect(await js<string>(`document.querySelector("#part-state").textContent`)).toMatch(/mise à jour/);
    await shot("3-mise-a-jour");
    gone.clear();
    await js(`(document.querySelector("#part-reload").click(), 1)`);
    await Bun.sleep(800);
    await wait(`window.__crew?.net.room?.code === "${ana.room!.code}"`, 20_000);
    await wait(drawn);
    await shot("3-rechargee");
  }, 90_000);
});
