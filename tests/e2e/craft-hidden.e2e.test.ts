import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// contract — The last image of a craft does not stay on the views that follow it (Sam, 31 Dec 2026, on the Golden Gate film: « le trait
// fin, c'est la vue du ranger (la première image de la scène) qui a brûlé l'image »). Each craft is seen from outside — the F-35 from its
// cockpit too —, then hidden (debugSkipShip, the films' and the tests' way), the clock held, and the camera cut alone to
// the sky over the bay of San Francisco, as the film did, no scene in between, at the same image size: the craft's image, still in its
// texture, must leave nothing. One case cuts to the bay itself, blurred by the depth of
// field, the glow at 0: a view that was black (its source never made), and must be lit. The same view is
// taken as the game draws it and with the display's box of that image emptied, twice in turn: a pixel counts when it changes both times
// and stays the same between like shots (the grain, the waves: left out). Positive witness, in every case: the display told that a craft
// is drawn, as it was before the fix — its image comes back, the pixels counted.
// A last case, a GIS layer and a track shown with the craft hidden (CH_ONLY=layer). CH_ONLY=ranger,f35 keeps some. Shots in remote-results/craft-hidden/ (<craft>-seen, -hidden, -witness).
// Duration: ~4 min on this Mac. Done when: every craft leaves nothing, its image having been there to leave something.
const OUT = process.env.CH_OUT ?? "remote-results/craft-hidden";
const ONLY = process.env.CH_ONLY?.split(",");
const CASES = [
  ["ranger", "around"],
  ["lander", "around"],
  ["endurance", "around"],
  ["shuttle", "around"],
  ["f35", "around"],
  ["f35", "cockpit"],
  ["a320", "around"],
  ["h145", "around"],
  ["ec130", "around"],
  ["ranger", "blur"],
] as const;

describe.skipIf(!E2E)("a hidden craft leaves nothing on the view after it", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1280, height: 720, lang: "fr", hash: "scene=game:artemis", tiles: true });
    app.steps([...CASES.map(([v, m]) => `${v} (${m})`), "ranger (calque SIG)"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
    // (one image size from end to end: a new size makes new textures, empty — the defect hidden)
    await app.js(`(() => {
      Object.assign(__bh.settings, { autosave: false, sound: false, showFps: false, traffic: false, seaLife: false, wind: 0, earthScenery: "off", earthOrtho: false, dynamicResolution: false, pixelRatio: 1, weather: "clear", earthClouds: 0, bloom: 0, damage: false });
      __bh.forceScale(1);
      const c = __bh.renderer.context.canvas, st = document.createElement("style");
      c.dataset.main = "1"; st.textContent = "body *{visibility:hidden!important} canvas[data-main]{visibility:visible!important}";
      document.head.append(st); __bh.refresh();
      // (the witness: the display's « a craft is drawn », lod.y, written 1 whatever the game says)
      const r = __bh.renderer, q = r.device.queue, write = q.writeBuffer.bind(q);
      q.writeBuffer = (b, at, d, ...rest) => { if (window.__told && b === r.displayBuf && at === 0 && d.length > 25) d[25] = 1; return write(b, at, d, ...rest); };
      return 1; })()`);
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    stopServer();
  });

  let first = true;
  const picture = async () => (await app.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "png" })).data;
  /** the pixels that change with the craft's image, twice, and not without it: [with, without, with, without] (6 and 3 of 255) */
  const drawnBy = (shots: string[]) =>
    app.js<number>(`(async () => {
      const px = async (s) => { const im = await createImageBitmap(new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], { type: "image/png" }));
        const g = new OffscreenCanvas(im.width, im.height).getContext("2d"); g.drawImage(im, 0, 0); return g.getImageData(0, 0, im.width, im.height).data; };
      const [a, e, b, f] = await Promise.all(${JSON.stringify(shots)}.map(px)); let n = 0;
      const d = (p, q, i) => Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2]));
      for (let i = 0; i < a.length; i += 4) if (d(a, e, i) > 6 && d(b, f, i) > 6 && d(a, b, i) <= 3 && d(e, f, i) <= 3) n++;
      return n; })()`);
  /** the share of the pixels the same in two pictures (to 3 of 255) */
  const same = (p: string, q: string) =>
    app.js<number>(`(async () => {
      const px = async (s) => { const im = await createImageBitmap(new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], { type: "image/png" }));
        const g = new OffscreenCanvas(im.width, im.height).getContext("2d"); g.drawImage(im, 0, 0); return g.getImageData(0, 0, im.width, im.height).data; };
      const [a, b] = await Promise.all(${JSON.stringify([p, q])}.map(px)); let n = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) <= 3) n++;
      return n / (a.length / 4); })()`);
  /** the view come to rest — its exposure found, its data in —: two pictures in a row the same. (Measured while the exposure still moved,
   *  every pixel changed between like shots: nothing counted, the defect put back unseen — kerr-mini, 31 Dec 2026) */
  const rest = async (share: number) => {
    let last = await still();
    for (let k = 0; k < 12; k++) {
      const next = await still();
      if ((await same(last, next)) >= share) return;
      last = next;
    }
    console.log("  (the view not come to rest)");
  };
  /** a picture's mean green, of 255 */
  const mean = (shot: string) =>
    app.js<number>(`(async () => { const im = await createImageBitmap(new Blob([Uint8Array.from(atob("${shot}"), (c) => c.charCodeAt(0))], { type: "image/png" }));
      const g = new OffscreenCanvas(im.width, im.height).getContext("2d"); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, im.width, im.height).data; let n = 0;
      for (let i = 1; i < d.length; i += 4) n += d[i];
      return n / (d.length / 4); })()`);
  /** the share of a picture over 8 of 255 */
  const lit = (shot: string) =>
    app.js<number>(`(async () => { const im = await createImageBitmap(new Blob([Uint8Array.from(atob("${shot}"), (c) => c.charCodeAt(0))], { type: "image/png" }));
      const g = new OffscreenCanvas(im.width, im.height).getContext("2d"); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, im.width, im.height).data; let n = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) > 8) n++;
      return n / (d.length / 4); })()`);
  /** the view drawn afresh and refined to its end (the held clock's still image), then taken */
  const still = async () => {
    await app.js("(__bh.touch(), 1)");
    await Bun.sleep(400);
    // (over a ground of the raster it stays live: a second is enough, the shots are compared two by two)
    await app.js(
      `(async () => { const t = performance.now(); while (__bh.renderer.taPhase !== "converged" && performance.now() - t < 900) await new Promise((q) => setTimeout(q, 50)); return 1; })()`,
    );
    await Bun.sleep(200);
    return picture();
  };
  const rect = () => app.js<number[]>("[...__bh.renderer.ship.rectFor(__bh.renderer.live.hdr)]");

  for (const [vessel, mount] of CASES)
    test.skipIf(!!ONLY && !ONLY.includes(vessel) && !ONLY.includes(mount))(
      `${vessel} (${mount})`,
      async () => {
        await app.step(`${vessel} (${mount})`);
        await app.js(`(() => { __bh.renderer.debugSkipShip = false; __bh.freeze(false); if (__bh.camera.spectating) __bh.spectate(false); __bh.settings.dof = false;
          Object.assign(__bh.settings, { vessel: "${vessel}", shipMount: "${mount === "blur" ? "around" : mount}" }); __bh.refresh(); __bh.camera.viewReset(); return 1; })()`);
        await app.waitFor(`__bh.fleet.active === "${vessel}" && __bh.renderer.ship.ready`, 30_000);
        await Bun.sleep(2000);
        await app.js("(__bh.freeze(true), 1)");
        const seen = await still();
        await Bun.write(`${OUT}/${vessel}-${mount}-seen.png`, Buffer.from(seen, "base64"));
        const drawn = await rect();
        const blur = mount === "blur";
        const eye = `__bh.film.eye(37.8268, -122.4584, 24, 250, ${blur ? 5 : 35}, 33, 0, "earth"); ${blur ? "__bh.film.focus(4, 1);" : ""}`;
        await app.js(`(() => { __bh.renderer.debugSkipShip = true; ${eye} __bh.refresh(); return 1; })()`);
        await Bun.sleep(first || blur ? 4000 : 1000);
        first = false;
        if (blur) {
          // (no outline counted here: the exposure still adapts after 85 s, no two shots alike — docs/PROBLEMES-A-REGLER.md)
          const shot = await still();
          await Bun.write(`${OUT}/${vessel}-blur-hidden.png`, Buffer.from(shot, "base64"));
          const share = await lit(shot);
          console.log(`  ${vessel} (blur): ${(share * 100).toFixed(1)} % of the blurred view lit`);
          expect(share).toBeGreaterThan(0.5);
          await app.stepDone(`${(share * 100).toFixed(1)} % éclairés`);
          return;
        }
        const kept = await rect();
        // (the display's own box of the craft's image: written with each craft drawn, left as it was once none is)
        const box = [kept[0]! + 1, kept[1]! + 1, kept[2]! - 2, kept[3]! - 2];
        const as = async (b: number[], told: boolean) => {
          await app.js(
            `(() => { const r = __bh.renderer; r.device.queue.writeBuffer(r.displayBuf, 112, new Float32Array(${JSON.stringify(b)})); window.__told = ${told}; return 1; })()`,
          );
          return still();
        };
        let plain: string[] = [],
          emptied: string[] = [],
          told: string[] = [],
          quiet = 0;
        // (the shots alike enough to tell — a 0 read on a moving picture says nothing —: taken again when the view moved meanwhile, three times at most)
        for (let go = 0; go < 3 && quiet <= 0.95; go++) {
          await rest(0.98);
          [plain, emptied, told] = [[], [], []];
          for (let k = 0; k < 2; k++) {
            plain.push(await as(box, false));
            emptied.push(await as([0, 0, 0, 0], false));
            told.push(await as(box, true));
          }
          quiet = Math.min(await same(plain[0]!, plain[1]!), await same(emptied[0]!, emptied[1]!), await same(told[0]!, told[1]!));
          if (quiet <= 0.95) {
            const means = [];
            for (const x of [plain[0]!, emptied[0]!, told[0]!, plain[1]!, emptied[1]!, told[1]!]) means.push((await mean(x)).toFixed(1));
            console.log(
              `  (the view moved while it was read: means ${means.join(" ")}, EV ${await app.js<number>("__bh.renderer.ev(__bh.settings)")})`,
            );
          }
        }
        await app.js("(window.__told = false, 1)");
        const left = await drawnBy([plain[0]!, emptied[0]!, plain[1]!, emptied[1]!]);
        const witness = await drawnBy([told[0]!, emptied[0]!, told[1]!, emptied[1]!]);
        await Bun.write(`${OUT}/${vessel}-${mount}-hidden.png`, Buffer.from(plain[1]!, "base64"));
        await Bun.write(`${OUT}/${vessel}-${mount}-witness.png`, Buffer.from(told[1]!, "base64"));
        console.log(
          `  ${vessel} (${mount}): ${left} px left by the hidden craft, ${witness} with the defect put back, ${(quiet * 100).toFixed(1)} % of the view at rest, its box ${kept.map(Math.round)}`,
        );
        expect(quiet).toBeGreaterThan(0.95);
        expect(witness).toBeGreaterThan(50);
        expect(kept).toEqual(drawn);
        expect(left).toBeLessThanOrEqual(5);
        await app.stepDone(`${left} px laissés, témoin ${witness}`);
      },
      150_000,
    );

  // The GIS layers read the craft's image too, to keep off it: with the craft hidden, a layer covers the ground whole. (31 Dec 2026: their
  // passes read a name nobody declared — the frame thrown at the first layer shown, and no case above shows one.) Witness: the last
  // craft's image handed to them as if it were drawn cuts its shape out of the layer.
  test.skipIf(!!ONLY && !ONLY.includes("layer"))(
    "ranger (a GIS layer and a track)",
    async () => {
      await app.step("ranger (calque SIG)");
      await app.js(`(() => { __bh.renderer.debugSkipShip = false; __bh.freeze(false); if (__bh.camera.spectating) __bh.spectate(false);
        Object.assign(__bh.settings, { dof: false, vessel: "ranger", shipMount: "around", gisFlight: true }); __bh.refresh(); __bh.camera.viewReset(); return 1; })()`);
      await app.waitFor(`__bh.fleet.active === "ranger" && __bh.renderer.ship.ready`, 30_000);
      await Bun.sleep(2000);
      const area = {
        type: "Feature",
        properties: { name: "zone" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-124, 37],
              [-121, 37],
              [-121, 39],
              [-124, 39],
              [-124, 37],
            ],
          ],
        },
      };
      const at = (k: number) => `<when>2026-07-10T20:00:0${k}Z</when><gx:coord>${-122.47 + k / 100} 37.83 300</gx:coord>`;
      const track = `<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Placemark><name>trace</name><gx:Track><altitudeMode>absolute</altitudeMode>${[0, 1, 2, 3].map(at).join("")}</gx:Track></Placemark></kml>`;
      await app.js(`(async () => { for (const s of __bh.gis.state().sources) __bh.gis.remove(s.id);
        await __bh.gis.addText(${JSON.stringify(JSON.stringify(area))}, { kind: "geojson", title: "zone" });
        const id = __bh.gis.flight().layers[0].id;
        __bh.gis.style(id, { fill: "#ff00ff", fillOpacity: 1, filled: true, line: "#ff00ff", lineWidth: 4 });
        await __bh.gis.addText(${JSON.stringify(track)}, { kind: "kml", title: "trace" });
        __bh.game.setDate("2026-07-10T20:00:00Z"); __bh.freeze(true); __bh.renderer.debugSkipShip = true;
        __bh.film.eye(37.8268, -122.4584, 3000, 250, -60, 33, 0, "earth"); __bh.refresh(); return 1; })()`);
      await app.waitFor("__bh.renderer.gisDrapeShown && __bh.renderer.gisLinesShown", 20_000);
      await Bun.sleep(1000);
      await rest(0.9);
      const kept = await rect();
      const plain: string[] = [],
        told: string[] = [];
      for (let k = 0; k < 2; k++) {
        plain.push(await still());
        await app.js(
          `(() => { const r = __bh.renderer; r.craftImage = (t) => { const c = r.ship.target(t.hdr); return { image: c.resolved, scene: c.scene, rect: r.ship.rectFor(t.hdr), dist: null }; }; return 1; })()`,
        );
        told.push(await still());
        await app.js("(delete __bh.renderer.craftImage, 1)");
      }
      await Bun.write(`${OUT}/ranger-layer-hidden.png`, Buffer.from(plain[1]!, "base64"));
      await Bun.write(`${OUT}/ranger-layer-witness.png`, Buffer.from(told[1]!, "base64"));
      const cover = await app.js<number>(`(async () => {
        const im = await createImageBitmap(new Blob([Uint8Array.from(atob("${plain[1]}"), (c) => c.charCodeAt(0))], { type: "image/png" }));
        const g = new OffscreenCanvas(im.width, im.height).getContext("2d"); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, im.width, im.height).data; let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] - d[i + 1] > 60 && d[i + 2] - d[i + 1] > 50) n++;
        return n / (d.length / 4); })()`);
      const witness = await drawnBy([told[0]!, plain[0]!, told[1]!, plain[1]!]);
      console.log(
        `  ranger (a GIS layer): ${(cover * 100).toFixed(1)} % of the picture covered, ${witness} px cut out with the last craft's image, its box ${kept.map(Math.round)}`,
      );
      expect(cover).toBeGreaterThan(0.95);
      expect(witness).toBeGreaterThan(50);
      await app.stepDone(`${(cover * 100).toFixed(1)} % couverts, témoin ${witness}`);
    },
    90_000,
  );
});
