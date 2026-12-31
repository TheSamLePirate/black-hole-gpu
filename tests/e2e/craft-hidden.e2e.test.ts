import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// contract — The last image of a craft does not stay on the views that follow it (Sam, 31 Dec 2026, on the Golden Gate film: « le trait
// fin, c'est la vue du ranger (la première image de la scène) qui a brûlé l'image »). Each craft is seen from outside — the F-35 from its
// cockpit too —, then hidden (debugSkipShip, the films' and the tests' way), the clock held, and the camera cut alone to
// the sky over the bay of San Francisco, as the film did, no scene in between, at the same image size: the craft's image, still in its
// texture, must leave nothing. The last case cuts to the bay itself, blurred by the depth of field: it keeps the craft sharp, and kept
// the old craft's shape sharp. The same view is
// taken as the game draws it and with the display's box of that image emptied, twice in turn: a pixel counts when it changes both times
// and stays the same between like shots (the grain, the waves: left out). Positive witness, in every case: the display told that a craft
// is drawn, as it was before the fix — its image comes back, the pixels counted.
// CH_ONLY=ranger,f35 keeps some. Shots in remote-results/craft-hidden/ (<craft>-seen, -hidden, -witness).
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
    app.steps(CASES.map(([v, m]) => `${v} (${m})`));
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
        await Bun.sleep(first || blur ? 6000 : 1500);
        first = false;
        const kept = await rect();
        // (the display's own box of the craft's image: written with each craft drawn, left as it was once none is)
        const box = [kept[0]! + 1, kept[1]! + 1, kept[2]! - 2, kept[3]! - 2];
        const as = async (b: number[], told: boolean) => {
          await app.js(
            `(() => { const r = __bh.renderer; r.device.queue.writeBuffer(r.displayBuf, 112, new Float32Array(${JSON.stringify(b)})); window.__told = ${told}; return 1; })()`,
          );
          return still();
        };
        const plain: string[] = [],
          emptied: string[] = [],
          told: string[] = [];
        for (let k = 0; k < 2; k++) {
          plain.push(await as(box, false));
          emptied.push(await as([0, 0, 0, 0], false));
          told.push(await as(box, true));
        }
        await app.js("(window.__told = false, 1)");
        const left = await drawnBy([plain[0]!, emptied[0]!, plain[1]!, emptied[1]!]);
        const witness = await drawnBy([told[0]!, emptied[0]!, told[1]!, emptied[1]!]);
        await Bun.write(`${OUT}/${vessel}-${mount}-hidden.png`, Buffer.from(plain[1]!, "base64"));
        await Bun.write(`${OUT}/${vessel}-${mount}-witness.png`, Buffer.from(told[1]!, "base64"));
        console.log(
          `  ${vessel} (${mount}): ${left} px left by the hidden craft, ${witness} with the defect put back, its box ${kept.map(Math.round)}`,
        );
        expect(witness).toBeGreaterThan(50);
        expect(kept).toEqual(drawn);
        expect(left).toBeLessThanOrEqual(5);
        await app.stepDone(`${left} px laissés, témoin ${witness}`);
      },
      150_000,
    );
});
