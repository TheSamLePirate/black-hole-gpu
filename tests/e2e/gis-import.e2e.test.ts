import { afterAll, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { App, E2E, stopServer } from "./lib/app";
import { CSV_WITNESS, GPX_WITNESS, startGisFixture, WKT_CSV_WITNESS } from "./lib/gis-fixture";

// E4 of docs/PLAN-GIS-VIEWER-AAA.md §10 — the import, through the panel by the real mouse and keyboard (CDP), against the witness
// services of tests/e2e/lib/gis-fixture.ts (each request logged): a WMS imported with its options (version 1.1.1, JPEG, TIME) —
// its GetMap asks them —, then changed under its source (style, system) — the next GetMap asks those, none before; an XYZ with
// {s} subdomains, a first level and a credit — its tiles asked of t1 and t2, none under the first level —, its subdomains changed
// to t3; a WFS's types read and one chosen; a GPX and a CSV of places by URL (a row without a place said); three files chosen at
// once (GPX, CSV, WKT CSV) and one dropped on the panel; WKT text pasted with a title; the recent URLs offered; the proxy forced:
// the direct request not tried (the witness server, local, refused by the proxy, sees nothing; unforced it is read), and a
// public KML read through the proxy; the page reloaded: every source back, titles and options kept.
// Steps: 1 boot · 2 WMS with options · 3 WMS options changed · 4 XYZ options · 5 WFS · 6 GPX, CSV by URL · 7 files chosen,
// a file dropped · 8 pasted text · 9 recent URLs, the proxy forced · 10 reload.
// Shots in remote-results/gis-import/; results.json. Duration: about 2–3 min (estimate, first run).
afterAll(stopServer);

const OUT = "remote-results/gis-import";
const HASH = "scene=game:artemis";
const FROM = { lat: 45.86, lon: 6.87, agl: 6000 };
const AIM = { lat: 45.93, lon: 6.87, agl: 0 };
const PUBLIC_KML = "https://developers.google.com/static/kml/documentation/KML_Samples.kml";
type Src = {
  id: string;
  kind: string;
  format: string | null;
  title: string;
  state: string;
  error: string | null;
  access: string;
  notes: string[];
  opts: Record<string, unknown> | null;
  attribution: string | null;
  layers: number;
};

test.skipIf(!E2E)(
  "GIS import (E4): WMS and XYZ options in their requests, a WFS's type, GPX and CSV by URL and by file, a drop, pasted text, recent URLs, the proxy forced, kept across a reload",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const t0 = Date.now();
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const fx = startGisFixture({ cors: true });
    // (the files the player chooses, on this machine's disk: Chrome reads them by path)
    const files = {
      gpx: resolve(OUT, "randonnee.gpx"),
      csv: resolve(OUT, "lieux.csv"),
      wkt: resolve(OUT, "zones.csv"),
      drop: resolve(OUT, "depose.wkt"),
    };
    writeFileSync(files.gpx, GPX_WITNESS);
    writeFileSync(files.csv, CSV_WITNESS);
    writeFileSync(files.wkt, WKT_CSV_WITNESS);
    writeFileSync(files.drop, "POINT (6.9 45.9)\nLINESTRING (6.88 45.89, 6.92 45.91)\n");
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps([
      "1 · démarrage",
      "2 · WMS et ses options",
      "3 · options du WMS changées",
      "4 · XYZ : {s}, niveaux, crédit",
      "5 · WFS",
      "6 · GPX, CSV par URL",
      "7 · fichiers choisis, fichier déposé",
      "8 · texte collé",
      "9 · URL récentes, proxy imposé",
      "10 · rechargement",
    ]);
    const results: Record<string, unknown> = {};
    let shots = 0;
    const shot = async (name: string) => {
      await app.js("(__bh.touch(), 1)");
      await Bun.sleep(600);
      const file = `${OUT}/${String(++shots).padStart(2, "0")}-${name}.png`;
      await app.shot(file);
      return file;
    };
    const sources = () => app.js<Src[]>("__bh.gis.sources()");
    const byTitle = async (t: string) => (await sources()).find((s) => s.title === t) ?? null;
    /** a source with that title out of loading (ready or in error), within 20 s */
    const settledSrc = async (t: string) => {
      const ok = await app
        .waitFor(`(__bh.gis.sources().find((s) => s.title === ${JSON.stringify(t)} && s.state !== "loading") ? 1 : 0)`, 20_000)
        .then(() => true)
        .catch(() => false);
      return ok ? byTitle(t) : null;
    };
    /** the panel's select set (a native list: its value and its change event) */
    const choose = (testid: string, value: string) =>
      app.js(`(() => { const s = document.querySelector("[data-testid=${testid}]"); if (!s) return 0;
        s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event("change", { bubbles: true })); return s.value === ${JSON.stringify(value)} ? 1 : 0; })()`);
    /** a field cleared, clicked and typed into, by the keyboard */
    const fill = async (testid: string, text: string) => {
      await app.js(
        `(() => { const e = document.querySelector("[data-testid=${testid}]"); e.value = ""; e.dispatchEvent(new Event("input")); return 1; })()`,
      );
      await app.click(`[data-testid=${testid}]`);
      if (text) await app.type(text);
    };
    /** the import's form open, its choices back to none */
    const importReset = async () => {
      const hidden = await app.js<boolean>(`document.querySelector("[data-testid=gis-import]").hidden`);
      if (hidden) await app.click("[data-testid=gis-import-btn]");
      await choose("gis-imp-kind", "");
      await fill("gis-imp-title", "");
      const px = await app.js<boolean>(`document.querySelector("[data-testid=gis-imp-proxy]").checked`);
      if (px) await app.click("[data-testid=gis-imp-proxy]");
    };
    /** requests seen by the witness since `from` matching all the patterns, within `ms` (frames drawn meanwhile) */
    const seen = async (from: number, pats: RegExp[], ms = 20_000) => {
      const end = Date.now() + ms;
      for (;;) {
        const hit = fx.log.slice(from).filter((l) => pats.every((p) => p.test(l)));
        if (hit.length || Date.now() > end) return hit;
        await app.js("(__bh.touch(), 1)");
        await Bun.sleep(400);
      }
    };
    const status = () => app.js<string>(`document.querySelector("[data-testid=gis-panel] .gis-status")?.textContent ?? ""`);

    try {
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0,
        weather: "fair", earthClouds: 0 }); __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch();
        try { localStorage.removeItem("gis.recent.v1"); localStorage.removeItem("gis.panel.v1"); } catch {} return 1; })()`);
      await app.js(`(() => { for (const s of __bh.gis.state().sources) __bh.gis.remove(s.id); return 1; })()`);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "the GIS opened");
      await app.js(`__bh.gis.look(${JSON.stringify(FROM)}, ${JSON.stringify(AIM)})`);
      await app.stepDone("panneau ouvert, Chamonix vue du sud");

      // 2 — a WMS imported with its options: its capabilities asked in 1.1.1, its GetMap with them
      await app.step("2 · WMS et ses options");
      await importReset();
      await fill("gis-url", `${fx.url}/wms`);
      await choose("gis-imp-kind", "wms");
      await fill("gis-imp-title", "WMS témoin");
      await choose("gis-imp-wms-version", "1.1.1");
      await fill("gis-imp-wms-format", "image/jpeg");
      await fill("gis-imp-wms-time", "2026-12-01");
      let n = fx.log.length;
      await app.click("[data-testid=gis-imp-go]");
      const wms = await settledSrc("WMS témoin");
      check(wms?.state === "ready", `WMS imported, titled by the import (${wms?.state} ${wms?.error ?? ""})`);
      check(
        fx.log.slice(n).some((l) => /\/wms/.test(l) && /REQUEST=GetCapabilities/i.test(l) && /VERSION=1\.1\.1/.test(l)),
        "its capabilities asked in version 1.1.1",
      );
      const ctl = await app.js<string | null>(
        `(() => { const l = __bh.gis.layers(${JSON.stringify(wms?.id ?? "")}).find((x) => x.name === "controle"); if (!l) return null; __bh.gis.show(l.id, true); return l.id; })()`,
      );
      const get1 = await seen(n, [/REQUEST=GetMap/i, /VERSION=1\.1\.1/, /FORMAT=image%2Fjpeg/, /TIME=2026-12-01/, /SRS=/]);
      check(get1.length > 0, `its GetMap asks version 1.1.1, image/jpeg, TIME=2026-12-01, SRS (${get1.length} seen)`);
      results.wmsGetMap = get1[0] ?? null;
      results.wmsTile = ctl ? await app.js(`__bh.gis.tileUrl(${JSON.stringify(ctl)}, 12, 2125, 1460)`) : null;
      await shot("wms-options");

      // 3 — its options changed under its source: style and system; nothing with them before, the next GetMap with them
      await app.step("3 · options du WMS changées");
      check(
        fx.log.every((l) => !/STYLES=gris/.test(l)),
        "witness: no GetMap with STYLES=gris before the change",
      );
      await app.click(`[data-testid=gis-src-opt]`);
      const form = await app.waitOptional(`document.querySelector("[data-testid=gis-src-opts]") ? 1 : 0`, 5000);
      check(!!form, "its options form opened under the source (⚙)");
      await fill("gis-opt-wms-style", "gris");
      await choose("gis-opt-wms-crs", "EPSG:4326");
      n = fx.log.length;
      await app.click("[data-testid=gis-opt-apply]");
      const get2 = await seen(n, [/REQUEST=GetMap/i, /STYLES=gris/, /SRS=EPSG%3A4326/, /VERSION=1\.1\.1/]);
      check(get2.length > 0, `after « Apply » its GetMap asks STYLES=gris, SRS=EPSG:4326, still 1.1.1 (${get2.length} seen)`);
      results.wmsGetMap2 = get2[0] ?? null;
      results.wmsOpts = await app.js(`__bh.gis.wmsOptions(${JSON.stringify(wms?.id ?? "")})`);
      await app.click(`[data-testid=gis-src-opt]`);

      // 4 — an XYZ with {s}, a first level, a credit; its subdomains changed
      await app.step("4 · XYZ : {s}, niveaux, crédit");
      await importReset();
      const tmpl = `http://{s}.localhost:${fx.port}/xyz/0,180,255/{z}/{x}/{y}.png`;
      await fill("gis-url", tmpl);
      await choose("gis-imp-kind", "xyz");
      await fill("gis-imp-title", "XYZ témoin");
      await fill("gis-imp-xyz-min", "9");
      await fill("gis-imp-xyz-sub", "t1,t2");
      await fill("gis-imp-xyz-credit", "© Témoin XYZ");
      n = fx.log.length;
      await app.click("[data-testid=gis-imp-go]");
      const xyz = await settledSrc("XYZ témoin");
      check(
        xyz?.state === "ready" && xyz.attribution === "© Témoin XYZ",
        `XYZ imported with its credit (${xyz?.state}, ${xyz?.attribution})`,
      );
      const t1 = await seen(n, [/^t1\.localhost:\d+\/xyz\/0,180,255\//]);
      const t2 = await seen(n, [/^t2\.localhost:\d+\/xyz\/0,180,255\//]);
      check(t1.length > 0 && t2.length > 0, `its tiles asked of t1 and t2 ({s}) (${t1.length}, ${t2.length})`);
      const zs = fx.log
        .slice(n)
        .map((l) => /\/xyz\/0,180,255\/(\d+)\//.exec(l)?.[1])
        .filter(Boolean)
        .map(Number);
      check(
        zs.length > 0 && Math.min(...zs) >= 9,
        `none under its first level 9 (levels asked ${[...new Set(zs)].sort((a, b) => a - b).join(",")})`,
      );
      results.xyzLevels = [...new Set(zs)].sort((a, b) => a - b);
      // (its form: the last ⚙, the XYZ's)
      await app.js(
        `(() => { const b = [...document.querySelectorAll("[data-testid=gis-src-opt]")]; b[b.length - 1]?.scrollIntoView(); return b.length; })()`,
      );
      const optBtns = await app.js<number>(`document.querySelectorAll("[data-testid=gis-src-opt]").length`);
      await app.js(
        `(() => { const b = [...document.querySelectorAll("[data-testid=gis-src-opt]")]; b[b.length - 1].setAttribute("data-e2e", "xyz-opt"); return 1; })()`,
      );
      await app.click(`[data-e2e=xyz-opt]`);
      await fill("gis-opt-xyz-sub", "t3");
      n = fx.log.length;
      await app.click("[data-testid=gis-opt-apply]");
      const t3 = await seen(n, [/^t3\.localhost:\d+\/xyz\/0,180,255\//]);
      check(optBtns >= 2 && t3.length > 0, `its subdomains changed to t3: its tiles asked of t3 (${t3.length})`);
      await shot("xyz-options");

      // 5 — a WFS: its types read, one chosen
      await app.step("5 · WFS");
      await importReset();
      await fill("gis-url", `${fx.url}/wfs`);
      await choose("gis-imp-kind", "wfs");
      await app.click("[data-testid=gis-imp-wfs-read]");
      const types = await app
        .waitFor(
          `(() => { const s = document.querySelector("[data-testid=gis-imp-wfs-type]"); return s && s.options.length >= 2 ? s.options.length : 0; })()`,
          10_000,
        )
        .catch(() => 0);
      check(Number(types) === 2, `its two feature types offered (${types}; « ${await status()} »)`);
      await choose("gis-imp-wfs-type", "kerr:lacs");
      await app.click("[data-testid=gis-imp-go]");
      const lacs = await settledSrc("Lacs");
      check(lacs?.state === "ready" && lacs.format === "wfs", `the type « Lacs » added (${lacs?.state}, ${lacs?.format})`);
      check(
        fx.log.some((l) => /REQUEST=GetFeature/i.test(l) && /TYPENAME=kerr%3Alacs/.test(l)),
        "its GetFeature asked for kerr:lacs",
      );
      results.wfs = lacs;

      // 6 — GPX and CSV by URL, found by themselves
      await app.step("6 · GPX, CSV par URL");
      await importReset();
      await fill("gis-url", `${fx.url}/trace.gpx`);
      await app.click("[data-testid=gis-imp-go]");
      const gpxU = await settledSrc("Trace témoin");
      check(gpxU?.state === "ready" && gpxU.format === "gpx", `GPX by URL (${gpxU?.state}, ${gpxU?.format})`);
      await fill("gis-url", `${fx.url}/lieux.csv`);
      await app.click("[data-testid=gis-imp-go]");
      await app.waitFor(`(__bh.gis.sources().some((s) => s.format === "csv" && s.state !== "loading") ? 1 : 0)`, 15_000).catch(() => null);
      const csvU = (await sources()).find((s) => s.format === "csv") ?? null;
      check(
        csvU?.state === "ready" && csvU.notes.some((x) => /1 rows without a place/.test(x)),
        `CSV of places by URL, its row without a place said (${csvU?.state}, ${csvU?.notes.join(" | ")})`,
      );

      // 7 — three files chosen at once; one dropped on the panel
      await app.step("7 · fichiers choisis, fichier déposé");
      const before = (await sources()).length;
      const doc = await app.cdp.send<{ root: { nodeId: number } }>("DOM.getDocument", { depth: 0 });
      const { nodeId } = await app.cdp.send<{ nodeId: number }>("DOM.querySelector", {
        nodeId: doc.root.nodeId,
        selector: "[data-testid=gis-file]",
      });
      await app.cdp.send("DOM.setFileInputFiles", { nodeId, files: [files.gpx, files.csv, files.wkt] });
      await app
        .waitFor(`(__bh.gis.sources().filter((s) => s.state !== "loading").length >= ${before + 3} ? 1 : 0)`, 15_000)
        .catch(() => null);
      const after = await sources();
      const chosen = after.filter((s) =>
        ["randonnee.gpx", "lieux.csv", "zones.csv"].some((f) => s.title === f || s.title === "Trace témoin"),
      );
      const fGpx = after.find((s) => s.format === "gpx" && s.id !== gpxU?.id);
      const fCsv = after.filter((s) => s.format === "csv" && s.id !== csvU?.id);
      check(after.length === before + 3, `three files chosen at once: three sources (${after.length - before})`);
      check(
        !!fGpx && fGpx.state === "ready" && fCsv.length === 2 && fCsv.every((s) => s.state === "ready"),
        "GPX, CSV of places and CSV of WKT read",
      );
      results.files = chosen.map((s) => [s.title, s.format, s.state]);
      const panel = await app.hit("[data-testid=gis-panel]");
      const drag = (type: string) =>
        app.cdp.send("Input.dispatchDragEvent", {
          type,
          x: panel.x,
          y: panel.y,
          data: { items: [], files: [files.drop], dragOperationsMask: 1 },
        });
      await drag("dragEnter");
      await drag("dragOver");
      const lit = await app.js<boolean>(`document.querySelector("[data-testid=gis-panel]").classList.contains("gis-drop")`);
      await drag("drop");
      const dropped = await settledSrc("depose.wkt");
      check(
        dropped?.state === "ready" && dropped.format === "wkt",
        `a WKT file dropped on the panel read (${dropped?.state}, ${dropped?.format}; lit ${lit})`,
      );
      await shot("files");

      // 8 — WKT pasted, titled
      await app.step("8 · texte collé");
      await importReset();
      await fill("gis-imp-title", "Croquis collé");
      await fill("gis-imp-text", "POLYGON ((6.84 45.88, 6.9 45.88, 6.9 45.92, 6.84 45.88))");
      await app.click("[data-testid=gis-imp-text-add]");
      const pasted = await settledSrc("Croquis collé");
      check(pasted?.state === "ready" && pasted.format === "wkt", `pasted WKT added under its title (${pasted?.state}, ${pasted?.format})`);
      await fill("gis-imp-text", "bonjour");
      await app.click("[data-testid=gis-imp-text-add]");
      await Bun.sleep(500);
      const said = await status();
      check(/not|non/i.test(said), `text that is no format refused and said (« ${said} »)`);

      // 9 — the recent URLs; the proxy forced
      await app.step("9 · URL récentes, proxy imposé");
      const recent = await app.js<string[]>(`[...document.querySelectorAll("#gis-recent-urls option")].map((o) => o.value)`);
      check(
        recent[0] === `${fx.url}/lieux.csv` && recent.includes(`${fx.url}/wms`) && recent.includes(tmpl),
        `the recent URLs offered, last first (${recent.length})`,
      );
      results.recent = recent;
      // (unforced: the witness reads it — the direct request; forced: the proxy refuses a local server, the witness sees nothing)
      await importReset();
      await fill("gis-imp-title", "Direct");
      await fill("gis-url", `${fx.url}/trace.gpx?essai=direct`);
      n = fx.log.length;
      await app.click("[data-testid=gis-imp-go]");
      const direct = await settledSrc("Direct");
      check(
        direct?.access === "direct" && fx.log.slice(n).some((l) => /essai=direct/.test(l)),
        `witness: unforced, read straight (${direct?.access})`,
      );
      await fill("gis-imp-title", "Forcé");
      await app.click("[data-testid=gis-imp-proxy]");
      await fill("gis-url", `${fx.url}/trace.gpx?essai=proxy`);
      n = fx.log.length;
      await app.click("[data-testid=gis-imp-go]");
      await Bun.sleep(2500);
      const forcedSaid = await status();
      check(
        fx.log.slice(n).every((l) => !/essai=proxy/.test(l)),
        `the proxy forced: the direct request not tried (the local witness not reached; « ${forcedSaid.slice(0, 90)} »)`,
      );
      await fill("gis-imp-title", "KML public");
      await fill("gis-url", PUBLIC_KML);
      await app.click("[data-testid=gis-imp-go]");
      const pub = await app
        .waitFor(`(__bh.gis.sources().find((s) => s.title === "KML public" && s.state !== "loading") ? 1 : 0)`, 30_000)
        .then(() => byTitle("KML public"))
        .catch(() => null);
      check(
        pub?.state === "ready" && pub.access === "proxy",
        `a public KML through the proxy forced (${pub?.state}, ${pub?.access} ${pub?.error ?? ""})`,
      );
      await shot("import-form");

      // 10 — reloaded: every source back, titles and options kept
      await app.step("10 · rechargement");
      await app.js("__bh.gis.flush()");
      const kept = (await sources()).filter((s) => s.state === "ready").map((s) => s.title);
      await app.load(HASH);
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster" }); return 1; })()`);
      await app
        .waitFor(
          `(() => { const s = __bh.gis.sources(); return s.length >= ${kept.length} && s.every((x) => x.state !== "loading") ? 1 : 0; })()`,
          30_000,
        )
        .catch(() => null);
      const back = await sources();
      const lost = kept.filter((t) => !back.some((s) => s.title === t && s.state === "ready"));
      check(lost.length === 0, `every source back under its title (${back.length}; lost: ${lost.join(", ") || "none"})`);
      const wms2 = back.find((s) => s.title === "WMS témoin");
      const w = (wms2?.opts as { wms?: Record<string, string> } | null)?.wms;
      check(
        w?.version === "1.1.1" && w.format === "image/jpeg" && w.style === "gris" && w.crs === "EPSG:4326" && w.time === "2026-12-01",
        `the WMS's options kept (${JSON.stringify(w)})`,
      );
      const xyz2 = back.find((s) => s.title === "XYZ témoin");
      const x = (xyz2?.opts as { xyz?: { subdomains?: string[]; minZ?: number } } | null)?.xyz;
      check(
        x?.subdomains?.join() === "t3" && x.minZ === 9 && xyz2?.attribution === "© Témoin XYZ",
        `the XYZ's options kept (${JSON.stringify(x)})`,
      );
      results.sources = back.map((s) => ({ title: s.title, kind: s.kind, format: s.format, access: s.access, state: s.state }));
      await app.js("__bh.gis.open()");
      await app.js(`__bh.gis.look(${JSON.stringify(FROM)}, ${JSON.stringify(AIM)})`);
      await Bun.sleep(3000);
      await shot("reloaded");
    } finally {
      results.problems = problems;
      results.seconds = Math.round((Date.now() - t0) / 1000);
      results.requests = fx.log.length;
      await Bun.write(`${OUT}/results.json`, JSON.stringify(results, null, 2));
      fx.stop();
      await app.quit();
    }
    console.log(`  ${problems.length ? `${problems.length} FAILED` : "all ok"} in ${Math.round((Date.now() - t0) / 1000)} s`);
    expect(problems).toEqual([]);
  },
  600_000,
);
