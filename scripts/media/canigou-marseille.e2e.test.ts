import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { CANIGOU, GARDE, MISTRAL, MISTRAL_AIR, alignments, canigouSeen, crossingOn, sight } from "../../tests/e2e/lib/canigou-marseille";
import { readPng } from "../../tests/e2e/lib/png";
import { liftAt, liftOf } from "../../src/system/refraction-lift";
import { airProfile } from "../../src/system/refraction-layered";

// Le Canigou (2 784 m) vu de Notre-Dame-de-la-Garde, 253 km : géométriquement 7,9′ sous l'horizon de mer, il n'émerge que
// relevé par la réfraction terrestre (R4, renderer.liftOn, la même table d'air que le Soleil). Le jour où le Soleil se couche
// derrière lui (alignments : 10 février et 31 octobre 2027), on cherche sa silhouette. NON VALIDÉ : run du 7 décembre,
// 20261207-201653-canigou-view, table publiée mais aucun profil identifiable ; le critère optique échoue et reste conservé.
// Air : après le mistral (8 °C, rosée −4 °C, 1 022 hPa), écrit dans weatherReal.air — plausible, pas observé ;
// ciel clair, visibilité 150 km. Caméra libre (film.eye, hauteur ellipsoïdale : MSL + N du géoïde), 2° de champ.
// Images : la descente du Soleil (son centre de +0,9° à −0,35° autour du sommet), puis à l'alignement les témoins — le sol non
// relevé (liftOn false), aucune réfraction (refraction false), le relevé de nouveau (A/A) —, et une vue large (12°).
// Mesures : le relèvement Λ lu dans la table publiée par la page contre celui du CPU pour le même air ; la luminance d'une
// fenêtre entre l'horizon de mer et le sommet projetés : la silhouette l'assombrit relevée, pas sans relèvement, A/A nul.
// Classification : tool-media. Comparaison on/off et A/A ; sensibilité à une vraie silhouette non encore validée (règle 3).
// Ce seuil est un diagnostic provisoire, pas une preuve indépendante de visibilité du massif. Sortie :
// remote-results/canigou-marseille/ (CANIGOU_OUT) — *.png, canigou.json.
// Duration: ~2–5 min, dependent on cold compiles and the coast's tiles; not a performance benchmark.
// Done when: toutes les images prises, la table publiée pour cet air et cette hauteur, Λ page = CPU à 5 %, la fenêtre plus
// sombre relevée que sans relèvement (et l'A/A sous 3 %), aucune erreur GPU/page.

const OUT = process.env.CANIGOU_OUT ?? "remote-results/canigou-marseille";
const W = 1280;
const H = 720;
const FOV = Number(process.env.CANIGOU_FOV ?? 2);
// Pick the closest solar-centre alignment of 2027; CANIGOU_DAY can select the February occurrence instead.
const ALIGNMENTS = alignments(2027, GARDE, MISTRAL_AIR);
const DAY = process.env.CANIGOU_DAY ?? [...ALIGNMENTS].sort((a, b) => Math.abs(a.dAz) - Math.abs(b.dAz))[0]!.date;
const SEEN = canigouSeen(GARDE, MISTRAL_AIR);
// (le sommet sous le centre, l'horizon de mer dans le tiers bas)
const PITCH = SEEN.appAlt + 0.3;
const OFFSETS = [0.9, 0.5, 0.25, 0, -0.15, -0.35];
const lum = (d: Uint8Array, c: number, i: number) => 0.2126 * d[i * c]! + 0.7152 * d[i * c + 1]! + 0.0722 * d[i * c + 2]!;

describe.skipIf(!E2E)("le Canigou vu de Marseille — réfraction terrestre au coucher", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: W, height: H, hash: "scene=game:artemis", tiles: true });
    // Kiosk uses the display's resolution unless explicitly overridden; measurements below are in these canvas pixels.
    await app.cdp.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(async () => {
    await app?.close();
    stopServer();
  });

  test(`le Soleil derrière le Canigou, ${DAY}`, async () => {
    const shots = OFFSETS.map((o) => {
      const c = crossingOn(DAY, GARDE, MISTRAL_AIR, CANIGOU, SEEN, o);
      if (!c) throw new Error(`no crossing at ${o}° on ${DAY}`);
      return { offset: o, ...c };
    });
    const align = shots.find((s) => s.offset === 0)!;
    await app.scenario(`Canigou depuis Marseille · ${align.iso} · ${FOV}° · air mistral`);
    app.steps(["la caméra et l'air", "la descente du Soleil", "les témoins", "la vue large"]);
    await app.step("la caméra et l'air");
    const N = await app.js<number>(`__bh.sys.geoid(${GARDE.lat}, ${GARDE.lon})`);
    const weather = {
      source: "preset",
      kind: "fair",
      rain: 0,
      layers: [],
      visibility: 150_000,
      fogTop: 0,
      dust: 0,
      wind: { u10: 9, from: 320, gust: 4, turb: 1, shear: 2 },
      air: MISTRAL,
    };
    const placed = await app.js<boolean>(`(() => {
        Object.assign(__bh.settings, { traffic: false, ship: false, detailReach: "veryFar", earthScenery: "high", earthOrtho: true,
          refraction: true, mirage: "off", bloom: 0, lensFlare: 0, earthClouds: 0, autoExposure: true, exposure: 0,
          pixelRatio: 1, realtimeSubsampling: 1, earthRasterScale: 1, earthRasterShading: "every", dynamicResolution: false,
          dof: false, motionBlur: 0, showFps: false, camBlend: "cut" });
        __bh.renderer.debugSkipShip = true; __bh.renderer.mirageProfile = "off"; __bh.renderer.liftOn = true;
        __bh.game.setDate(${JSON.stringify(shots[0]!.iso)});
        __bh.game.orbit("earth", { altKm: 400, inc: 51.6 });
        __bh.camera.weatherReal = __bh.renderer.weatherReal = ${JSON.stringify(weather)};
        __bh.settings.weather = "real";
        const placed = __bh.film.eye(${GARDE.lat}, ${GARDE.lon}, ${GARDE.h} + ${N}, ${SEEN.az}, ${PITCH}, 60);
        const clean = document.createElement("style"); clean.textContent = "body.canigou-clean > *:not(#view):not(#overlay) { visibility: hidden !important; }";
        document.head.append(clean);
        document.body.classList.add("hide-ui"); __bh.freeze(true); __bh.refresh(); return placed;
      })()`);
    expect(placed).toBe(true);
    // Shader compilation can prevent writeParams from advancing the air builders: wait for it before timing those builders.
    await app.settled(180_000);
    // (the air's table for 8 °C, then the lift for the eye's height: both built on rendered frames — keep them flowing)
    const t0 = Date.now();
    let air: Record<string, unknown> = {};
    while (Date.now() - t0 < 90_000) {
      air = await app.js(`(() => { const r = __bh.renderer; __bh.touch();
          return { refr: r.refrPublished, key: r.refrKey, lift: r.liftNow, fov: __bh.camera.viewController?.().s?.fov ?? null,
            row: r.refrBuilder?.row, limb: r.refrBuilder?.limb, completed: r.completedFrames,
            compiling: r.frameCompleteness().compiling }; })()`);
      const refr = String(air.refr ?? "");
      if (refr && refr === air.key && refr.split("|")[1] === MISTRAL.T.toFixed(1) && air.lift && Math.abs(Number(air.lift) - GARDE.h) < 6)
        break;
      await app.progress(`table d'air · ${Math.round((Date.now() - t0) / 1000)}/90 s`, JSON.stringify(air));
      if (Math.round((Date.now() - t0) / 1000) % 10 === 0) console.log(`  air waiting: ${JSON.stringify(air)}`);
      await Bun.sleep(250);
    }
    console.log(`  air: ${JSON.stringify(air)}`);
    expect(String(air.refr).split("|")[1]).toBe(MISTRAL.T.toFixed(1));
    expect(Math.abs(Number(air.lift) - GARDE.h)).toBeLessThan(6);
    await app.js(`__bh.film.eye(${GARDE.lat}, ${GARDE.lon}, ${GARDE.h} + ${N}, ${SEEN.az}, ${PITCH}, ${FOV})`);
    await app.waitFor(`Math.abs(__bh.camera.viewController().s.fov - ${FOV}) < 0.001`, 30_000);
    // (the page's lift table against the CPU's, for the same air: the summit at its slant distance)
    const table = new Float32Array(await app.js<number[]>(`Array.from(__bh.renderer.liftData ?? [])`));
    const P = airProfile(MISTRAL_AIR);
    const nAt = (h: number) => {
      const x = Math.max(h, 0) / 10;
      const i = Math.min(Math.floor(x), P.N.length - 2);
      return P.N[i]! + (P.N[i + 1]! - P.N[i]!) * (x - i);
    };
    const s = sight(GARDE, CANIGOU);
    const lift = { page: liftAt(table, s.d, CANIGOU.h), cpu: liftOf(nAt, GARDE.h, CANIGOU.h, s.d), distKm: s.d / 1000 };
    console.log(`  lift at the summit: page ${lift.page.toFixed(0)} m, CPU ${lift.cpu.toFixed(0)} m, ${lift.distKm.toFixed(1)} km`);
    await app.dataSettled("la côte et le Roussillon", { maxMs: 600_000 });
    await app.stepDone(`table ${air.refr} · Λ ${lift.page.toFixed(0)} m`);

    // Data-only probe: compare what Marseille's published windows hold at the summit with a local view of the summit.
    // A passing probe records coverage; it does not claim that the optical experiment passed.
    if (process.env.CANIGOU_PROBE === "1") {
      const sample = () =>
        app.js(`(() => {
        const lat = ${CANIGOU.lat} * Math.PI / 180, lon = ${CANIGOU.lon} * Math.PI / 180;
        const q = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
        const t = __bh.renderer.earthTiles;
        return { reliefEllipsoid: __bh.relief("earth", ${CANIGOU.lat}, ${CANIGOU.lon}),
          geoid: __bh.sys.geoid(${CANIGOU.lat}, ${CANIGOU.lon}),
          samples: [12, 100, 600, 1200, 2400].map(foot => ({ foot, ...t.heightAt(q, foot, true) })),
          windows: t.levels.map(l => ({ z: l.z, valid: l.valid })),
          terrain: __bh.renderer.terrainCacheStats };
      })()`);
      const fromMarseille = await sample();
      await app.step("les témoins");
      const peakN = await app.js<number>(`__bh.sys.geoid(${CANIGOU.lat}, ${CANIGOU.lon})`);
      await app.js(`__bh.film.eye(${CANIGOU.lat}, ${CANIGOU.lon}, ${CANIGOU.h + 1500} + ${peakN}, 251, -30, 60)`);
      await app.settled(180_000);
      await app.dataSettled("le Canigou vu de près", { maxMs: 600_000 });
      const fromCanigou = await sample();
      const probe = { run: "data-only; no optical verdict", fromMarseille, fromCanigou };
      writeFileSync(`${OUT}/tile-profile.json`, JSON.stringify(probe, null, 2));
      console.log(`  summit tile coverage: ${JSON.stringify(probe)}`);
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
      expect(app.cdp.errors).toEqual([]);
      return;
    }

    const frames = (n: number) =>
      app.js(`(async () => { const f = () => new Promise((q) => requestAnimationFrame(q));
          for (let i = 0; i < ${n}; i++) { __bh.touch(); await f(); } return 1; })()`);
    let field = FOV;
    let pitch = PITCH;
    const at = async (iso: string) => {
      await app.js(`(() => { __bh.game.setDate(${JSON.stringify(iso)}); __bh.freeze(true);
        return __bh.film.eye(${GARDE.lat}, ${GARDE.lon}, ${GARDE.h} + ${N}, ${SEEN.az}, ${pitch}, ${field}); })()`);
      await app.dataSettled("le relief", { maxMs: 300_000 });
      await frames(90);
    };
    // (projected rows: the summit, the sea's horizon — the field vertical, small angles)
    const rowOf = (alt: number) => Math.round(H / 2 - ((alt - PITCH) / FOV) * H);
    const box = { x0: W / 2 - 18, x1: W / 2 + 18, y0: rowOf(SEEN.appAlt) + 2, y1: rowOf(SEEN.seaAppAlt) - 1 };
    const boxLum = async (file: string) => {
      const img = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
      expect([img.width, img.height]).toEqual([W, H]);
      let sum = 0;
      let n = 0;
      for (let y = box.y0; y <= box.y1; y++)
        for (let x = box.x0; x <= box.x1; x++) {
          sum += lum(img.data, img.channels, y * img.width + x);
          n++;
        }
      return n ? sum / n : Number.NaN;
    };

    await app.step("la descente du Soleil");
    const photograph = async (file: string) => {
      await app.js(`(document.body.classList.add("canigou-clean"), 1)`);
      try {
        await app.shot(file);
      } finally {
        await app.js(`(document.body.classList.remove("canigou-clean"), 1)`);
      }
    };
    // (the exposure metered once on the disc above the summit, then held: the frames compare)
    await at(shots[0]!.iso);
    await app.exposureSettled();
    await app.js(
      `(() => { __bh.settings.autoExposure = false; __bh.settings.exposure = __bh.renderer.autoEV - 1.5; __bh.touch(); return 1; })()`,
    );
    const seq: { offset: number; iso: string; sunAz: number; file: string; box: number }[] = [];
    for (const sh of shots) {
      await at(sh.iso);
      const file = `${OUT}/descente-${sh.offset >= 0 ? "+" : ""}${sh.offset.toFixed(2)}.png`;
      await photograph(file);
      seq.push({ offset: sh.offset, iso: sh.iso, sunAz: sh.sunAz, file, box: await boxLum(file) });
      await app.progress(`Soleil ${sh.offset}° au-dessus du sommet`, sh.iso);
    }
    await app.stepDone(`${seq.length} images`);

    await app.step("les témoins");
    await at(align.iso);
    const wit: Record<string, { file: string; box: number; lift: string }> = {};
    for (const [k, liftOn, refraction] of [
      ["releve", true, true],
      ["sans-relevement", false, true],
      ["sans-refraction", false, false],
      ["releve-2", true, true],
    ] as const) {
      await app.js(`(() => { __bh.renderer.liftOn = ${liftOn}; __bh.settings.refraction = ${refraction}; __bh.touch(); return 1; })()`);
      await app.waitFor(liftOn ? `(__bh.touch(), __bh.renderer.liftNow !== "")` : `(__bh.touch(), __bh.renderer.liftNow === "")`, 60_000);
      await frames(90);
      const file = `${OUT}/temoin-${k}.png`;
      await photograph(file);
      wit[k] = { file, box: await boxLum(file), lift: await app.js<string>("__bh.renderer.liftNow") };
    }
    await app.stepDone(
      Object.entries(wit)
        .map(([k, v]) => `${k} ${v.box.toFixed(1)}`)
        .join(" · "),
    );

    await app.step("la vue large");
    field = 12;
    pitch = 1.5;
    await app.js(`(() => { __bh.settings.autoExposure = true;
        return __bh.film.eye(${GARDE.lat}, ${GARDE.lon}, ${GARDE.h} + ${N}, ${SEEN.az}, 1.5, 12); })()`);
    await at(shots[1]!.iso);
    await app.exposureSettled();
    await photograph(`${OUT}/large-12deg.png`);
    await app.stepDone("12°");

    const gpuErrors = await app.js<number>("__bh.renderer.gpuErrors");
    const report = {
      day: DAY,
      alignments: ALIGNMENTS,
      eye: GARDE,
      peak: CANIGOU,
      air: MISTRAL_AIR,
      seen: SEEN,
      pitch: PITCH,
      fov: FOV,
      geoidN: N,
      box,
      lift,
      seq,
      wit,
      gpuErrors,
    };
    writeFileSync(`${OUT}/canigou.json`, JSON.stringify(report, null, 1));
    console.log(`  box luminance: ${JSON.stringify(Object.fromEntries(Object.entries(wit).map(([k, v]) => [k, +v.box.toFixed(2)])))}`);
    expect(Math.abs(lift.page - lift.cpu) / lift.cpu).toBeLessThan(0.05);
    // (A/A: the same view twice; then the silhouette darker than the un-lifted view, where the disc or the sky shows)
    const aa = Math.abs(wit.releve!.box - wit["releve-2"]!.box) / Math.max(wit.releve!.box, 1);
    expect(aa).toBeLessThan(0.03);
    expect(wit.releve!.box).toBeLessThan(0.8 * wit["sans-relevement"]!.box);
    expect(gpuErrors).toBe(0);
    expect(app.cdp.errors).toEqual([]);
  }, 1_800_000);
});
