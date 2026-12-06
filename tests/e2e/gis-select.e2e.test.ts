import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { ellipsoidArea, geodesicDistance } from "../../src/gis/measure";
import { App, E2E, stopServer } from "./lib/app";

// E3 of docs/PLAN-GIS-VIEWER-AAA.md §10 — selecting, framing, going places, the views, the pointer and the measures, by the
// real mouse and keyboard (CDP). A GeoJSON of three points: A and B in the view over Chamonix (the camera looking north), C far
// off south-west, behind the camera.
// Steps: 1 boot · 2 selection: A clicked, B Shift-clicked (two in the list), B Shift-clicked again (off), B again · 3 framings:
// « frame the selection » (A and B in the view, C not), « frame everything shown » (C too) · 4 go to: decimal and DMS
// coordinates and a place name typed, Enter (each in the middle of the view) · 5 back and forward (the poses before and
// after) · 6 a named view kept, the camera moved, the page reloaded: the view chosen back to the same pose within 1 m ·
// 7 the pointer: its coordinates under the mouse, copied · 8 measures by clicks: a distance (two points) and an area (three),
// against Vincenty and the ellipsoid's area of the places clicked, one point taken back.
// Shots in remote-results/gis-select/; results.json. Duration: about 3 min.
afterAll(stopServer);

const OUT = "remote-results/gis-select";
const HASH = "scene=game:artemis";
const FROM = { lat: 45.9, lon: 6.87, agl: 2500 };
const AIM = { lat: 45.935, lon: 6.87, agl: 0 };
const A = { lat: 45.925, lon: 6.855 };
const B = { lat: 45.93, lon: 6.885 };
const C = { lat: 45.8, lon: 6.62 };
const DOC = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: { name: "Alpha" }, geometry: { type: "Point", coordinates: [A.lon, A.lat] } },
    { type: "Feature", properties: { name: "Bravo" }, geometry: { type: "Point", coordinates: [B.lon, B.lat] } },
    { type: "Feature", properties: { name: "Charlie" }, geometry: { type: "Point", coordinates: [C.lon, C.lat] } },
  ],
};
type Pose = { lat: number; lon: number; hM: number; aimLat: number; aimLon: number; aimH: number };
type Pt = { x: number; y: number; fx: number; fy: number; dist: number } | null;
/** two poses' distance [m]: the camera's place and its aim, the larger */
const poseGap = (p: Pose | null, q: Pose | null) =>
  !p || !q
    ? Infinity
    : Math.max(
        Math.hypot(geodesicDistance(p.lat, p.lon, q.lat, q.lon), p.hM - q.hM),
        Math.hypot(geodesicDistance(p.aimLat, p.aimLon, q.aimLat, q.aimLon), p.aimH - q.aimH),
      );
const inView = (p: Pt, m = 0.02) => !!p && p.fx > m && p.fx < 1 - m && p.fy > m && p.fy < 1 - m;

test.skipIf(!E2E)(
  "GIS selection, framing, go to, views, pointer, measures (E3) — by the mouse, a view kept across a reload",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps([
      "1 · démarrage",
      "2 · sélection",
      "3 · cadrages",
      "4 · aller à",
      "5 · précédente, suivante",
      "6 · vue nommée après rechargement",
      "7 · pointeur",
      "8 · mesures",
    ]);
    const results: Record<string, unknown> = {};
    const ready = `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(); __bh.touch();
    return r.earthTiles.pending === 0 && !r.earthSurface.pending && (sc.status === "ready" || sc.status === "altitude") && !sc.pending; })()`;
    const ground = (what: string) => app.waitProgress(ready, what, { stallMs: 15_000, maxMs: 30_000 }).catch(() => null);
    const SETUP = `(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0,
      weather: "fair", earthClouds: 0, earthGrassWind: 0 });
      __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch();
      // (a place on screen [CSS px] from the free camera's place and axes (__bh.gis.camera(): the drape's own — its frame is set
      // only while a layer drapes something), the ground there from the relief; null behind the camera)
      window.__gisToScreen = (lat, lon) => {
        const F = __bh.gis.camera(); if (!F) return null;
        const A = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), D = Math.PI / 180;
        const cart = (la, lo, h) => { const s = Math.sin(la), c = Math.cos(la), N = A / Math.sqrt(1 - e2 * s * s);
          return [(N + h) * c * Math.cos(lo), (N + h) * c * Math.sin(lo), (N * (1 - e2) + h) * s]; };
        const p0 = F.p0;
        const P = cart(lat * D, lon * D, __bh.relief("earth", lat, lon));
        const d = [P[0] - p0[0], P[1] - p0[1], P[2] - p0[2]];
        const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const x = dot(d, F.right), y = dot(d, F.up), z = dot(d, F.fwd);
        if (z <= 0) return null;
        const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
        const r = c.getBoundingClientRect(), tan = Math.tan((__bh.settings.fov * D) / 2), aspect = c.width / c.height;
        const fx = 0.5 + x / z / (tan * aspect) / 2, fy = 0.5 - y / z / tan / 2;
        return { x: r.left + fx * r.width, y: r.top + fy * r.height, fx, fy, dist: Math.hypot(...d) };
      };
      return 1; })()`;
    /** the drape's frame refreshed (a few frames drawn), then a place's point on screen */
    const toScreen = async (p: { lat: number; lon: number }) => {
      await app.js("(__bh.touch(), 1)");
      await Bun.sleep(300);
      return app.js<Pt>(`window.__gisToScreen(${p.lat}, ${p.lon})`);
    };
    const pose = () => app.js<Pose | null>("__bh.gis.pose()");
    const look = () => app.js<string | null>(`__bh.gis.look(${JSON.stringify(FROM)}, ${JSON.stringify(AIM)})`);
    /** a real click on the view at a place (Shift held or not); where it was */
    const clickAt = async (p: { lat: number; lon: number }, shift = false) => {
      const s = await toScreen(p);
      if (!s) return null;
      await app.mouse("move", s.x, s.y, { shift });
      await app.mouse("down", s.x, s.y, { shift });
      await app.mouse("up", s.x, s.y, { shift });
      await Bun.sleep(700);
      return s;
    };
    let shots = 0;
    const shot = async (name: string) => {
      await app.js("(__bh.touch(), 1)");
      await Bun.sleep(600);
      const file = `${OUT}/${String(++shots).padStart(2, "0")}-${name}.png`;
      await app.shot(file);
      return file;
    };
    const sel = () =>
      app.js<{ ids: string[]; selected: string | null }>(
        "({ ids: __bh.gis.selection(), selected: __bh.gis.state().selected?.id ?? null })",
      );
    const typeGo = async (q: string) => {
      await app.click("[data-testid=gis-goto]");
      await app.js(`(document.querySelector("[data-testid=gis-goto]").value = "", 1)`);
      await app.type(q);
      await app.press("Enter", "Enter");
    };
    /** the place in the middle of the view: its point on screen within 4 % of the middle */
    const centred = async (p: { lat: number; lon: number }, what: string) => {
      await ground(what);
      const s = await toScreen(p);
      const off = s ? Math.hypot(s.fx - 0.5, s.fy - 0.5) : Infinity;
      return { ok: off < 0.04, off: Number(off.toFixed(3)) };
    };

    try {
      await app.step("1 · démarrage");
      await app.js(SETUP);
      await app.js(`(() => { try { localStorage.removeItem("gis.panel.v1"); } catch {} return 1; })()`);
      await app.js(`(() => { for (const s of __bh.gis.state().sources) __bh.gis.remove(s.id);
        for (const v of __bh.gis.views()) __bh.gis.dropView(v.name); __bh.gis.measure(null); return 1; })()`);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "the GIS opened");
      check((await look()) === null, "the camera over Chamonix, looking north");
      await ground("Chamonix's ground");
      const src = await app.js<{ id: string; state: string }>(`__bh.gis.addFile("points.geojson", ${JSON.stringify(JSON.stringify(DOC))})`);
      check(src.state === "ready", `the GeoJSON of three points read (${src.state})`);
      const feats = await app.js<{ id: string; name: string }[]>(`__bh.gis.find("")`);
      const idOf = (n: string) => feats.find((f) => f.name === n)?.id ?? "";
      const [iA, iB, iC] = [idOf("Alpha"), idOf("Bravo"), idOf("Charlie")];
      check(!!iA && !!iB && !!iC, `three features: ${feats.map((f) => f.name).join(", ")}`);
      const sA = await toScreen(A),
        sB = await toScreen(B),
        sC = await toScreen(C);
      check(
        inView(sA) && inView(sB),
        `A and B in the view (${sA?.fx.toFixed(2)},${sA?.fy.toFixed(2)} · ${sB?.fx.toFixed(2)},${sB?.fy.toFixed(2)})`,
      );
      check(!inView(sC), "C out of it");
      await shot("depart");
      await app.stepDone("A, B à l'écran ; C hors champ", inView(sA) && inView(sB) && !inView(sC));

      await app.step("2 · sélection");
      await clickAt(A);
      let s = await sel();
      check(s.ids.length === 1 && s.ids[0] === iA, `A clicked: selected ${JSON.stringify(s.ids)}`);
      await clickAt(B, true);
      s = await sel();
      check(
        s.ids.length === 2 && s.ids.includes(iA) && s.ids.includes(iB) && s.selected === iB,
        `B Shift-clicked: ${s.ids.length} selected, B's card`,
      );
      const rows = await app.js<string[]>(`[...document.querySelectorAll("[data-testid=gis-sel-row]")].map((r) => r.dataset.id)`);
      check(rows.length === 2, `the selection's list in the card: ${rows.length} rows`);
      await shot("selection-deux");
      await clickAt(B, true);
      s = await sel();
      check(s.ids.length === 1 && s.ids[0] === iA, `B Shift-clicked again: off (${s.ids.length})`);
      await clickAt(B, true);
      s = await sel();
      check(s.ids.length === 2, `B again: ${s.ids.length} selected`);
      results.selection = s;
      await app.stepDone(`${s.ids.length} sélectionnés, liste ${rows.length}`, s.ids.length === 2 && rows.length === 2);

      await app.step("3 · cadrages");
      const p0 = await pose();
      await app.click("[data-testid=gis-frame-sel]");
      await ground("the selection's framing");
      const p1 = await pose();
      const [fA, fB, fC] = [await toScreen(A), await toScreen(B), await toScreen(C)];
      check(poseGap(p0, p1) > 50, `the camera moved (${poseGap(p0, p1).toFixed(0)} m)`);
      check(
        inView(fA, 0.05) && inView(fB, 0.05),
        `framed on the selection: A ${fA?.fx.toFixed(2)},${fA?.fy.toFixed(2)} · B ${fB?.fx.toFixed(2)},${fB?.fy.toFixed(2)}`,
      );
      check(!inView(fC), "C not in it");
      await shot("cadrage-selection");
      await app.click("[data-testid=gis-frame-all]");
      await ground("everything's framing");
      const p2 = await pose();
      const [gA, gC] = [await toScreen(A), await toScreen(C)];
      check(
        inView(gA) && inView(gC),
        `everything shown framed: A ${gA?.fx.toFixed(2)},${gA?.fy.toFixed(2)} · C ${gC?.fx.toFixed(2)},${gC?.fy.toFixed(2)}`,
      );
      check(!!p1 && !!p2 && p2.hM > p1.hM, `higher up: ${p1?.hM.toFixed(0)} → ${p2?.hM.toFixed(0)} m`);
      await shot("cadrage-tout");
      results.frames = { p0, p1, p2 };
      await app.stepDone(`sélection puis tout : ${p1?.hM.toFixed(0)} → ${p2?.hM.toFixed(0)} m`, inView(gC));

      await app.step("4 · aller à");
      await typeGo("45.92 6.87");
      const g1 = await centred({ lat: 45.92, lon: 6.87 }, "45.92 6.87");
      check(g1.ok, `« 45.92 6.87 » in the middle of the view (off ${g1.off})`);
      const pDec = await pose();
      await typeGo("46°05′N 7°04′E");
      const g2 = await centred({ lat: 46 + 5 / 60, lon: 7 + 4 / 60 }, "46°05′N 7°04′E");
      check(g2.ok, `« 46°05′N 7°04′E » in the middle (off ${g2.off})`);
      const pDms = await pose();
      await shot("dms");
      await typeGo("Chamonix-Mont-Blanc");
      // (the geocoder's answer: the panel's status no longer « Looking… » — the panel gives up at 12 s)
      const geo = await app.waitOptional(
        `(() => { const s = document.querySelector("[data-testid=gis-panel] .gis-status")?.textContent ?? "";
          return s && !/Looking|Recherche/.test(s) ? s : null; })()`,
        20_000,
      );
      await Bun.sleep(400);
      const pPlace = await pose();
      const gap = pPlace ? geodesicDistance(pPlace.aimLat, pPlace.aimLon, 45.9237, 6.8694) : Infinity;
      check(
        !!geo && gap < 8000,
        `« Chamonix-Mont-Blanc » found (« ${geo} ») and gone to (aim ${(gap / 1000).toFixed(1)} km from its church)`,
      );
      const said = await app.js<string>(`document.querySelector("[data-testid=gis-panel] .gis-status")?.textContent ?? ""`);
      console.log(`  said: « ${said} »`);
      if (!geo) {
        // (why: the geocoder asked from the page itself, its answer and time)
        const probe = await app.js<string>(`(async () => { const t0 = performance.now();
          try { const r = await fetch("https://photon.komoot.io/api/?q=Chamonix-Mont-Blanc&limit=1&lang=en", { signal: AbortSignal.timeout(10000) });
            return r.status + " in " + Math.round(performance.now() - t0) + " ms: " + (await r.text()).slice(0, 120); }
          catch (e) { return "failed after " + Math.round(performance.now() - t0) + " ms: " + e; } })()`);
        console.log(`  Photon from the page: ${probe}`);
        results.photon = probe;
      }
      await shot("lieu");
      results.goto = { g1, g2, gap };
      await app.stepDone(`décimal ${g1.off} · DMS ${g2.off} · lieu ${(gap / 1000).toFixed(1)} km`, g1.ok && g2.ok && gap < 8000);

      await app.step("5 · précédente, suivante");
      const steps0 = await app.js<{ back: number; forward: number }>("__bh.gis.viewSteps()");
      await app.click("[data-testid=gis-back]");
      await Bun.sleep(400);
      const b1 = poseGap(await pose(), pDms);
      check(b1 < 1, `← : the DMS view again (${b1.toFixed(3)} m)`);
      await app.click("[data-testid=gis-back]");
      await Bun.sleep(400);
      const b2 = poseGap(await pose(), pDec);
      check(b2 < 1, `← : the decimal one (${b2.toFixed(3)} m)`);
      await app.click("[data-testid=gis-forward]");
      await Bun.sleep(400);
      const f1 = poseGap(await pose(), pDms);
      check(f1 < 1, `→ : the DMS one again (${f1.toFixed(3)} m)`);
      const steps1 = await app.js<{ back: number; forward: number }>("__bh.gis.viewSteps()");
      console.log(`  history ${JSON.stringify(steps0)} → ${JSON.stringify(steps1)}`);
      results.history = { b1, b2, f1, steps0, steps1 };
      await app.stepDone(`écarts ${b1.toFixed(2)} / ${b2.toFixed(2)} / ${f1.toFixed(2)} m`, b1 < 1 && b2 < 1 && f1 < 1);

      await app.step("6 · vue nommée après rechargement");
      check((await look()) === null, "back over Chamonix");
      await ground("Chamonix again");
      // (the camera still: its pose read twice, 2 s apart)
      const still0 = await pose();
      await Bun.sleep(2000);
      const drift = poseGap(await pose(), still0);
      console.log(`  the free camera's drift over 2 s: ${drift.toFixed(3)} m`);
      await app.click("[data-testid=gis-view-name]");
      await app.type("Vallée");
      await app.click("[data-testid=gis-view-save]");
      const names = await app.js<string[]>("__bh.gis.views().map((v) => v.name)");
      check(names.includes("Vallée"), `the view « Vallée » kept: ${JSON.stringify(names)}`);
      // (the view as kept: its own framing)
      const kept = await app.js<Pose | null>(`__bh.gis.views().find((v) => v.name === "Vallée") ?? null`);
      // (in the same session first: gone away and back — the write and the read of a pose agree)
      await app.js("__bh.gis.gotoPlace(45.95, 6.95, 3000)");
      await Bun.sleep(300);
      await app.js(`__bh.gis.gotoView("Vallée")`);
      await Bun.sleep(500);
      const same = poseGap(await pose(), kept);
      check(same < 1, `the view gone to in the same session: within ${same.toFixed(3)} m`);
      const keptShot = await shot("vue-gardee");
      await app.js("__bh.gis.gotoPlace(46.1, 7.07, 5000)");
      await Bun.sleep(400);
      check(poseGap(await pose(), kept) > 1000, "the camera moved away");
      await app.js("__bh.gis.flush()");
      await app.load(HASH);
      await app.js(SETUP);
      await app.js("__bh.gis.open()");
      const back = await app.waitOptional(`__bh.gis.views().some((v) => v.name === "Vallée")`, 20_000);
      check(!!back, "after the reload: the view listed again");
      const opts = await app.js<string[]>(`[...document.querySelectorAll("[data-testid=gis-views] option")].map((o) => o.value)`);
      check(opts.includes("Vallée"), `in the views' list: ${JSON.stringify(opts)}`);
      // (a select's popup cannot be driven by CDP: its value set as a pick sets it, its change sent)
      await app.js(`(() => { const e = document.querySelector("[data-testid=gis-views]"); e.value = "Vallée";
        e.dispatchEvent(new Event("change", { bubbles: true })); return 1; })()`);
      await Bun.sleep(500);
      const again = await pose();
      const dv = poseGap(again, kept);
      if (again && kept)
        console.log(
          `  after the reload: Δlat ${((again.lat - kept.lat) * 111_132).toFixed(2)} m, Δlon ${((again.lon - kept.lon) * 77_400).toFixed(2)} m, Δh ${(again.hM - kept.hM).toFixed(2)} m`,
        );
      check(dv < 1, `the same framing as kept (within ${dv.toFixed(3)} m)`);
      await ground("the kept view's ground");
      const againShot = await shot("vue-rendue");
      results.view = { kept, again, dv, same, drift, keptShot, againShot };
      await app.stepDone(`écart ${dv.toFixed(3)} m`, dv < 1);

      await app.step("7 · pointeur");
      // (the camera over Chamonix as at first, whatever step 6 left)
      if (poseGap(await pose(), kept) > 1) {
        await look();
        await ground("Chamonix for the pointer");
      }
      const pA = await toScreen(A);
      if (pA) {
        await app.mouse("move", pA.x - 3, pA.y);
        await app.mouse("move", pA.x, pA.y);
      }
      const ptr = await app.waitOptional(`(() => { const s = __bh.gis.pointer(); return s && s.at ? s : null; })()`, 5_000);
      const at = (ptr as { at: { lat: number; lon: number }; text: string } | null)?.at ?? null;
      const dPtr = at ? geodesicDistance(at.lat, at.lon, A.lat, A.lon) : Infinity;
      check(dPtr < 40, `the pointer's ground: ${at?.lat.toFixed(5)}, ${at?.lon.toFixed(5)} — ${dPtr.toFixed(1)} m from A`);
      const ptrText = await app.js<string>(`document.querySelector("[data-testid=gis-pointer]").textContent`);
      check(/N/.test(ptrText) && /E/.test(ptrText), `the foot says « ${ptrText} »`);
      await app.click("[data-testid=gis-pointer-copy]");
      await Bun.sleep(300);
      const copied = await app.js<{ copied: string | null }>("__bh.gis.pointer()");
      check(!!at && copied.copied === `${at.lat.toFixed(6)}, ${at.lon.toFixed(6)}`, `copied « ${copied.copied} »`);
      results.pointer = { at, dPtr, text: ptrText, copied: copied.copied };
      await app.stepDone(`${dPtr.toFixed(1)} m de A, copié`, dPtr < 40);

      await app.step("8 · mesures");
      await app.click("[data-testid=gis-measure-dist]");
      const P1 = { lat: 45.915, lon: 6.85 },
        P2 = { lat: 45.94, lon: 6.89 },
        P3 = { lat: 45.945, lon: 6.85 };
      const c1 = await clickAt(P1),
        c2 = await clickAt(P2);
      const md = await app.js<{ mode: string; points: number; length: number; area: number | null }>("__bh.gis.measure()");
      const dTrue = geodesicDistance(P1.lat, P1.lon, P2.lat, P2.lon);
      const eD = Math.abs(md.length / dTrue - 1);
      check(
        !!c1 && !!c2 && md.points === 2 && eD < 0.01,
        `distance: ${md.length.toFixed(1)} m clicked, ${dTrue.toFixed(1)} m between the places (${(eD * 100).toFixed(2)} %)`,
      );
      const footD = await app.js<string>(`document.querySelector("[data-testid=gis-measure]").textContent`);
      check(/km|m/.test(footD), `the foot says « ${footD} »`);
      await shot("mesure-distance");
      await app.click("[data-testid=gis-measure-area]");
      await clickAt(P1);
      await clickAt(P2);
      await clickAt(P3);
      const extra = await clickAt({ lat: 45.93, lon: 6.86 });
      check(!!extra && (await app.js<number>("__bh.gis.measure().points")) === 4, "a fourth point clicked");
      await app.click("[data-testid=gis-measure-undo]");
      const ma = await app.js<{ mode: string; points: number; length: number; area: number | null }>("__bh.gis.measure()");
      const aTrue = ellipsoidArea([
        [P1.lon, P1.lat],
        [P2.lon, P2.lat],
        [P3.lon, P3.lat],
      ]);
      const eA = ma.area ? Math.abs(ma.area / aTrue - 1) : Infinity;
      check(
        ma.points === 3 && eA < 0.02,
        `area after ↶: ${((ma.area ?? 0) / 1e6).toFixed(3)} km² clicked, ${(aTrue / 1e6).toFixed(3)} km² (${(eA * 100).toFixed(2)} %)`,
      );
      const footA = await app.js<string>(`document.querySelector("[data-testid=gis-measure]").textContent`);
      check(/km²|m²|ha/.test(footA), `the foot says « ${footA} »`);
      await shot("mesure-surface");
      await app.click("[data-testid=gis-measure-end]");
      check((await app.js<string | null>("__bh.gis.measure().mode")) === null, "the measure ended");
      results.measure = { md, dTrue, eD, ma, aTrue, eA, footD, footA };
      await app.stepDone(`distance ${(eD * 100).toFixed(2)} % · surface ${(eA * 100).toFixed(2)} %`, eD < 0.01 && eA < 0.02);
      await app.js(`(() => { for (const s of __bh.gis.state().sources) __bh.gis.remove(s.id); __bh.gis.dropView("Vallée"); return 1; })()`);
    } finally {
      results.problems = problems;
      await Bun.write(`${OUT}/results.json`, JSON.stringify(results, null, 1));
      app.close();
    }
    console.log(problems.length ? `\n${problems.length} problem(s):\n  ${problems.join("\n  ")}` : "\nall good");
    expect(problems).toEqual([]);
  },
  600_000,
);
