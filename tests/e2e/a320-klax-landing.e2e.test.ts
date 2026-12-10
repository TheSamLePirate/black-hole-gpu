import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { MONITOR_INIT, MONITOR_STEP, type Monitor, monitorProblems } from "./lib/held";
import { placeLow } from "./lib/place";

// An A320 landing at Los Angeles (KLAX), flown in real time by its FMGC — seen as a player sees it, on Chrome or on the real iPad
// (E2E_DEVICE=ipad: lib/ipad-cdp.ts; Sam, 9 Dec 2026: « un A320 qui atterrit à KLAX, avec une pause dans le jeu jusqu'à ce que les
// shaders aient bien compilé, pour vérifier les images en jeu pendant l'atterrissage avec des données »).
//
// 1. the A320 placed 24 km east of the field on the 25L/24R's line (placeLow: relief settled, placed again), frozen;
// 2. the game held frozen until the place's data are in and every kernel is compiled (dataSettled, settled): no compile in the
//    landing's images;
// 3. its AP1 engaged (6 s flown as placed, frozen steps), the ILS asked (ilsStart: its FMGC — LOC, G/S, LAND, FLARE, ROLL OUT);
// 4. unfrozen: the approach and the landing in real time to the stop, a sample every 2 s (phase, height over the ground, airspeed,
//    the game's frame rate and GPU time; on the iPad also the GPU's load, its driver's allocations and the screen's rate), rule 13's
//    monitor every frame, a screenshot at each state judged (ready, LOC/G/S, 300 m, 50 m, the touch, stopped).
//
// Done when: established on LOC and G/S, the gear down and locked at the touch, the touch in the touchdown zone under 2 m/s down,
// stopped on the runway; autopilot and autothrottle held all the way (rule 13), no page error. The samples and screenshots in
// E2E_SHOTS (remote-results/a320-klax by default).
// Duration: about 8 min (the boot, the relief and the scenery of Los Angeles, the compiles — minutes on the iPad —, ~4 min flown).

const KLAX = { lat: 33.9425, lon: -118.4081 };
const OUT = process.env.E2E_SHOTS ?? `remote-results/a320-klax${process.env.E2E_DEVICE === "ipad" ? "-ipad" : ""}`;
const IPAD = process.env.E2E_DEVICE === "ipad";

interface Sample {
  t: number;
  phase: string;
  agl: number;
  ias: number;
  gs: number;
  fps: number;
  renderFps: number;
  gpuMs: number;
  worstMs: number;
  frozen: boolean;
  gpuBusy?: number;
  gpuAllocMiB?: number;
  screenFps?: number;
  /** (the memory's story — the iPad, 9 Dec 2026: Safari's GPU process lost at the touch) the near scene (status, why pending, its
   *  street cells awaited), the page's WebGPU allocations [MiB, `#vram`], the pipelines made so far, the far cells done */
  scene?: string;
  vramMiB?: number | null;
  pipelines?: number | null;
  cells?: string;
}

describe.skipIf(!E2E)("an A320 lands at KLAX in real time, its images and its numbers", () => {
  let app: App;
  const samples: Sample[] = [];
  const shots: string[] = [];
  // (the iPad's own GPU view — scripts/ipad-device.ts, through pymobiledevice3 on kerr-mini)
  const dev = { busy: 0, alloc: 0, screen: 0, stop: [] as { stop(): void }[] };

  // (a JPEG of the page — the iPad's is 3180 px wide: a PNG of it is heavy for its Safari —, never fatal. On the iPad, the game's image
  // itself, as the screen shows it, at its render size (renderer.exportRGBA, ~1120×800), not the page's snapshot: Web Inspector's
  // snapshotRect of the whole page at 3180×2384 came as iOS closed Safari's GPU process, 9 Dec 2026, the margin then ~120 MiB — the
  // page's DOM (the HUD's overlays) left out of the iPad's shots)
  const grab = async (name: string) => {
    try {
      const r = IPAD
        ? {
            data: await app.js<string>(`(async () => {
              const img = await __bh.renderer.exportRGBA(__bh.settings, true);
              const c = new OffscreenCanvas(img.width, img.height);
              c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(img.data.buffer, img.data.byteOffset, img.data.length), img.width, img.height), 0, 0);
              const u = new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg", quality: 0.8 })).arrayBuffer());
              let s = "";
              for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
              return btoa(s);
            })()`),
          }
        : await app.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "jpeg", quality: 70 }, 30);
      const f = `${OUT}/${name}.jpg`;
      await Bun.write(f, Buffer.from(r.data, "base64"));
      shots.push(f);
      console.log(`  [shot] ${f}`);
    } catch (e) {
      console.log(`  [shot] ${name} failed: ${String(e).slice(0, 160)}`);
    }
  };

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    // (on the iPad the WebGPU census on too — #vram —: what fills its memory, said once ready)
    app = await App.boot({ width: 1440, height: 900, hash: `scene=game:artemis${IPAD ? "&vram" : ""}`, tiles: true });
    app.steps([
      "the A320 taken, the date set",
      "placed east of KLAX, frozen",
      "held until the data and the kernels are in",
      "AP1 engaged, the ILS asked",
      "the approach and the landing, real time",
    ]);
    if (IPAD) {
      const d = await import("../../scripts/ipad-device");
      dev.stop.push(
        d.followGpu((g) => {
          dev.busy = g.util;
          dev.alloc = g.allocMiB;
        }),
        d.followFps((f) => {
          dev.screen = f;
        }),
      );
    }
  }, 600_000);
  afterAll(async () => {
    for (const s of dev.stop) s.stop();
    await Bun.write(`${OUT}/samples.json`, JSON.stringify({ device: IPAD ? "ipad" : "chrome", samples, shots }, null, 1));
    app?.close();
    stopServer();
  });

  test("established, down in the touchdown zone, stopped — the autopilot and the autothrottle all the way", async () => {
    await app.step("the A320 taken, the date set");
    // (noon in Los Angeles — 19:00 UTC in July —, set before any placing: the harness's daylight leaves a test's own date alone)
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "a320", traffic: false, damage: false, weather: "fair", wind: 0 }); __bh.game.setDate("2026-07-10T19:00:00Z"); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "a320"`, 30_000);
    const fields = await app.js<{ id: string }[]>(`__bh.sys.approaches("KLAX")`).catch(() => []);
    console.log(`  KLAX approaches: ${fields.map((a) => a.id).join(" ")}`);

    await app.step("placed east of KLAX, frozen");
    // (24 km out on the extended centre line of the 25s/24s — the field's east, inbound 250° —, 900 m over the ground, 120 m/s)
    const D = Math.PI / 180;
    const d = 24_000 / 6_371_000;
    const b = 70 * D;
    const la = KLAX.lat * D;
    const lat = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b)) / D;
    const lon = KLAX.lon + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(lat * D)) / D;
    const placed = await placeLow(app, [lat, lon, 900, 250, 120]);
    console.log(`  placed ${placed.agl.toFixed(0)} m over the ground (relief z ${placed.finest})`);

    await app.step("held until the data and the kernels are in");
    // (the iPad: the page's state every 10 s through the hold — the 10th and 11th landings were lost there at t ≈ 185 s with a jump of
    // the page, nothing saying what it was doing —: the scene, its wait, the cells, WebGPU's memory, the kernels pending)
    const holdTick = IPAD
      ? setInterval(() => {
          void app
            .js<string>(
              `(() => { const R = __bh.renderer, sc = R.earthScenery.stats(), cs = __bh.sys.cells.stats(), v = __bh.bench.vram();
              return "scene " + sc.status + (sc.quick ? "/quick" : "") + " " + (R.earthScenery.pendingWhy() || "").slice(0, 90) + " · relief z" + R.earthTiles.finest
                + " · cells q" + cs.queued + " r" + cs.running + " done" + cs.done + " · WebGPU " + (v ? Math.round(v.mib) : "?") + " MiB · "
                + R.compileReport().pending + " kernel(s) pending · scenery workers ended " + (sc.workersEnded ?? "?"); })()`,
            )
            .then((l) => console.log(`  hold: ${l}`))
            .catch(() => {});
        }, 10_000)
      : null;
    // (the pause Sam asked: frozen until the place's tiles and scenery are in and every kernel compiled — the landing's images then
    // the game's own, no compile in them)
    // (positive first — 9 Dec 2026, the iPad: nothing asked yet reads as « nothing pending », dataSettled passed with the relief at z 0
    // and no scene, the A320 flown over a bare Earth to a flare where the relief came in under it —: the relief fine under the craft
    // and the full scene drawn, then nothing pending)
    await app.waitFor(
      `(() => { const r = __bh.renderer, s = r.earthScenery.stats(); return r.earthTiles.finest >= 14 && /^ready/.test(s.status) && !s.quick; })()`,
      600_000,
    );
    // (placed over a relief not yet in: placed again over the one now in — its 900 m are then over the real ground)
    if (!placed.reliefIn) {
      const again = await placeLow(app, [lat, lon, 900, 250, 120]);
      console.log(`  placed again ${again.agl.toFixed(0)} m over the ground (relief z ${again.finest})`);
      expect(again.reliefIn).toBe(true);
    }
    await app.dataSettled("Los Angeles", { maxMs: 600_000 });
    await app.settled(600_000);
    if (holdTick) clearInterval(holdTick);
    await app.stepDone(`ready: ${await app.js<string>(`__bh.renderer.compileReport().pending + " kernel(s) pending"`).catch(() => "?")}`);

    await app.step("AP1 engaged, the ILS asked");
    const said = await app.js<string>(
      `(() => { const c = __bh.camera; c.gearDown = false; c.pilot.throttle = 0.62; for (let i = 0; i < 30 * 6; i++) __bh.step(1 / 30); return c.ilsStart("KLAX"); })()`,
    );
    console.log(`  ${said}`);
    expect(said).toMatch(/KLAX/);
    await app.settled(300_000);
    await grab("1-ready");
    const census = await app.js<{ label: string; n: number; mib: number }[] | null>(`__bh.bench.vramCensus(14)`).catch(() => null);
    if (census) {
      const total = await app.js<{ mib: number; peakMiB: number } | null>(`__bh.bench.vram()`).catch(() => null);
      console.log(`  WebGPU census: ${total ? `${total.mib.toFixed(0)} MiB live (peak ${total.peakMiB.toFixed(0)})` : "?"}`);
      for (const c of census) console.log(`    ${c.mib.toFixed(1).padStart(7)} MiB ×${c.n} ${c.label}`);
    }

    await app.step("the approach and the landing, real time");
    // (rule 13's monitor every frame, the pilot's messages kept — the touch's sink in them)
    await app.js(`(() => { ${MONITOR_INIT} window.__msgs = []; const c = __bh.camera, prev = c.onPilotMessage;
      c.onPilotMessage = (m) => { window.__msgs.push(String(m)); prev?.(m); };
      const prevLost = c.onCraftLost; c.onCraftLost = (why) => { window.__lost = String(why); prevLost?.(why); };
      const tick = () => { if (window.__monOff) return; ${MONITOR_STEP} requestAnimationFrame(tick); }; requestAnimationFrame(tick);
      __bh.freeze(false); return 1; })()`);
    const t0 = Date.now();
    const seen = new Set<string>();
    let last = "";
    let stillSince = 0;
    let lastMove = Date.now();
    let lastAgl = 1e9;
    for (;;) {
      await Bun.sleep(2000);
      const s = await app
        .js<Omit<Sample, "t" | "gpuBusy" | "gpuAllocMiB" | "screenFps"> & { landed: boolean; lost: string | null }>(`(() => {
        const c = __bh.camera, S = __bh.sys, F = __bh.fleet, G = c.a320Fmgc, g = c.geoNow(), p = __bh.game.perf();
        const pose = F.pose(F.active, __bh.sim.time);
        return { phase: G ? G.lat + "/" + G.vert : c.ourLanded ? "landed" : "none",
          agl: pose ? S.heightOverGround("earth", pose.X, __bh.sim.time) : -1, ias: c.a320FmgcIn?.ias ?? 0, gs: g?.gs ?? 0,
          fps: p.loopFps ?? 0, renderFps: p.renderFps ?? 0, gpuMs: p.gpuFrameMs ?? 0, worstMs: p.worstLoopMs ?? 0,
          // (the wheels on the runway: rolling — ourLanded comes only at the stop, 9 Dec 2026 —, or the FMGC's ROLL OUT)
          frozen: __bh.held() !== null, landed: !!(c.rolling || c.ourLanded || (G && /ROLL/.test(G.vert))), lost: window.__lost ?? null,
          ...(() => { try { const R = __bh.renderer, sc = R.earthScenery.stats(), v = __bh.bench.vram(), pc = R.pipelineCensus(1e12), cs = S.cells.stats();
            return { scene: sc.status + (sc.quick ? "/quick" : "") + " " + (R.earthScenery.pendingWhy() || "").slice(0, 70), vramMiB: v ? Math.round(v.mib) : null,
              pipelines: pc ? pc.pipelines : null, cells: "q" + cs.queued + " done" + cs.done }; } catch { return {}; } })() };
      })()`)
        .catch(async (e) => {
          // (the page gone from under the test — the iPad, 9 Dec 2026: Safari's GPU process lost 19 s into the flight, the game reloading
          // itself —: said so, with the game's own report of it, rather than « Can't find variable: __bh »)
          const why = await app
            .js<string>(
              `(() => { try { const r = JSON.parse(localStorage.getItem("kerr.gpu-diagnostic.v1") || "{}"); return JSON.stringify((r.events || []).filter((x) => /lost|loss|reload/i.test(x.kind + x.message)).slice(-3)); } catch (x) { return String(x); } })()`,
            )
            .catch(() => "?");
          throw new Error(`the page reloaded mid-flight (${String(e).slice(0, 80)}) — the game's report: ${why.slice(0, 400)}`);
        });
      const t = Math.round((Date.now() - t0) / 1000);
      const row: Sample = { t, ...s, ...(IPAD ? { gpuBusy: dev.busy, gpuAllocMiB: dev.alloc, screenFps: dev.screen } : {}) };
      samples.push(row);
      const line = `${t} s ${s.phase} · ${s.agl.toFixed(0)} m over the ground · ${s.ias.toFixed(0)} kt · gs ${s.gs.toFixed(0)} m/s · ${s.fps.toFixed(0)} fps, GPU ${s.gpuMs.toFixed(1)} ms${IPAD ? ` · iPad GPU ${dev.busy} %, ${dev.alloc} MiB, screen ${dev.screen} fps · WebGPU ${s.vramMiB ?? "?"} MiB, ${s.pipelines ?? "?"} pipelines, cells ${s.cells ?? "?"} · scene ${s.scene ?? "?"}` : ""}`;
      if (line !== last) console.log(`  ${line}`);
      last = line;
      await app.progress(`${t} s · ${s.phase}`, `${s.agl.toFixed(0)} m sol · ${s.fps.toFixed(0)} i/s`);
      if (s.lost) throw new Error(`the A320 lost: ${s.lost}`);
      // the states judged, each its picture
      if (!seen.has("loc") && /LOC/.test(s.phase) && /G\/S/.test(s.phase)) {
        seen.add("loc");
        await grab("2-established");
      }
      if (!seen.has("300") && s.agl < 300 && s.agl > 0) {
        seen.add("300");
        await grab("3-300m");
      }
      if (!seen.has("50") && s.agl < 50 && s.agl > 0) {
        seen.add("50");
        await grab("4-50m");
      }
      if (!seen.has("touch") && s.landed) {
        seen.add("touch");
        await grab("5-touchdown");
      }
      if (s.landed && s.gs < 3) {
        if (!stillSince) stillSince = Date.now();
        if (Date.now() - stillSince > 4000) {
          await grab("6-stopped");
          break;
        }
      } else stillSince = 0;
      // (progress: the height going down, or rolling — 60 s with neither is a stall said, not waited)
      if (s.agl < lastAgl - 5 || s.gs > 3) lastMove = Date.now();
      lastAgl = Math.min(lastAgl, s.agl);
      if (Date.now() - lastMove > 60_000) throw new Error(`no progress for 60 s: ${line}`);
      if (t > 900) throw new Error(`not stopped after 15 min: ${line}`);
    }
    const r = await app.js<{ mon: Monitor; msgs: string[] }>(
      `(() => { window.__monOff = true; return { mon: window.__mon, msgs: window.__msgs }; })()`,
    );
    console.log(`  the pilot's messages: ${r.msgs.join(" | ")}`);
    const td = r.msgs.find((m) => /^Touchdown|^Toucher/.test(m));
    expect(td).toBeDefined();
    const sink = (() => {
      const m = td!.match(/([\d.,]+)\s*(m\/s|ft\/min|fpm)\s*down/i) ?? td!.match(/·\s*([\d.,]+)\s*(m\/s|ft\/min|fpm)/i);
      if (!m) return Number.NaN;
      const v = Number(m[1]!.replace(",", "."));
      return /ft/i.test(m[2]!) || /fpm/i.test(m[2]!) ? v * 0.00508 : v;
    })();
    console.log(`  the touch: ${td} (${sink.toFixed(2)} m/s down)`);
    expect(sink).toBeLessThan(2);
    expect(r.msgs.some((m) => /Hard landing|collapsed|tipped/i.test(m))).toBe(false);
    expect(seen.has("loc")).toBe(true);
    expect(monitorProblems(r.mon, { landed: true })).toEqual([]);
    expect(app.cdp.errors).toEqual([]);
    const fl = samples.filter((x) => !x.frozen && x.fps > 0);
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;
    await app.stepDone(
      `down at ${sink.toFixed(2)} m/s, stopped · ${med(fl.map((x) => x.fps)).toFixed(0)} fps median, GPU ${med(fl.map((x) => x.gpuMs)).toFixed(1)} ms`,
    );
  }, 1_800_000);
});
