// The Shuttle's flight deck worked by a real mouse, for its e2e (shuttle.e2e, shuttle-systems.e2e): a control looked at from a place of
// the cabin, its tooltip read, clicked; the eleven displays as drawn, on one picture.
import { expect } from "bun:test";
import type { App } from "./app";
import { readPng } from "./png";

export function deckHand(app: App, OUT: string) {
  /** the deck's eleven displays as drawn, side by side */
  const displays = async (name: string) => {
    const url =
      await app.js<string>(`(() => { const o = document.createElement("canvas"); o.width = 2048; o.height = 1536; const x = o.getContext("2d");
      ["L1", "L2", "C1", "C2", "C3", "C4", "C5", "R1", "R2", "A6", "R11"].forEach((n, i) => x.drawImage(__bh.renderer.shuttleDu.canvasOf(n), (i % 4) * 512, Math.floor(i / 4) * 512, 512, 512));
      return o.toDataURL("image/png"); })()`);
    await Bun.write(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1]!, "base64"));
  };
  /** a control under a real mouse, the eye at a place of the cabin [m]: the look turned to it, its tooltip read, clicked */
  const go = async (what: string, eye: number[], click = true) => {
    await app.js(`(() => { __bh.camera.cabinCam.eye = ${JSON.stringify(eye)}; return 1; })()`);
    await Bun.sleep(150);
    const at = await app.js<{ p: number[] } | null>(`__bh.a320DeckAt(${JSON.stringify(what)})`);
    if (!at) throw new Error(`no control ${what}`);
    const d = at.p.map((x, k) => x - eye[k]!);
    const yaw = (Math.atan2(-d[0]!, d[2]!) * 180) / Math.PI,
      pitch = (Math.atan2(d[1]!, Math.hypot(d[0]!, d[2]!)) * 180) / Math.PI;
    await app.js(`(__bh.camera.setLook(${yaw}, ${pitch}), 1)`);
    await Bun.sleep(400);
    const where = () =>
      app.js<{ x: number; y: number; top: string }>(`(() => { const n = __bh.a320DeckAt(${JSON.stringify(what)}).ndc;
      if (!n) return { x: 0, y: 0, top: "" };
      const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0].getBoundingClientRect();
      const x = c.left + (n[0] + 1) / 2 * c.width, y = c.top + (1 - n[1]) / 2 * c.height; return { x, y, top: document.elementFromPoint(x, y)?.tagName ?? "" }; })()`);
    // (behind the eye until the look has come round to it)
    let p = await where();
    for (const t0 = Date.now(); p.top !== "CANVAS" && Date.now() - t0 < 6000; p = await where()) await Bun.sleep(100);
    if (p.top !== "CANVAS") {
      await app.shot(`${OUT}/deck-c-miss.png`);
      throw new Error(
        `${what} out of the picture: ${JSON.stringify({ p, at, eye, yaw, pitch, now: await app.js(`__bh.renderer.shipPose`) })}`,
      );
    }
    // (a hand's small moves until its tooltip: the ray is the last image's, seconds old while the place just reached still compiles)
    let tip = "",
      still = false,
      seen = p;
    for (const t0 = Date.now(); !(tip && still) && Date.now() - t0 < 6000; ) {
      // (the look may still be turning to it: a click on its way there pressed one key and let another go, on kerr-mini)
      const was = seen;
      seen = p = await where();
      still = Math.hypot(p.x - was.x, p.y - was.y) < 0.5;
      // (a thin toggle's middle may be between its triangles: after a second and a half, round it, 3 to 9 px off)
      const late = Math.max(Math.floor((Date.now() - t0 - 1500) / 200) + 1, 0);
      if (late > 0)
        p = { ...p, x: p.x + 3 * (1 + (late % 3)) * Math.cos(2.4 * late), y: p.y + 3 * (1 + (late % 3)) * Math.sin(2.4 * late) };
      await app.mouse("move", p.x - 1, p.y);
      await app.mouse("move", p.x, p.y);
      await Bun.sleep(150);
      tip = await app.js<string>(
        `(() => { const e = document.querySelector("[data-testid=cockpit-tip]"); return e.style.display === "none" ? "" : e.textContent; })()`,
      );
    }
    if (!tip) {
      await app.shot(`${OUT}/deck-c-no-tip.png`);
      console.log(
        "  no tooltip:",
        JSON.stringify(
          await app.js(`(() => { const c = __bh.camera; return { active: c.cockpit?.active(), hover: c.cockpit?.input?.hover, piloting: c.piloting, spectating: c.spectating,
        deck: !!__bh.renderer.ship.deckMats, mount: __bh.settings.shipMount, ndc: __bh.a320DeckAt(${JSON.stringify(what)})?.ndc }; })()`),
        ),
      );
    }
    if (click) {
      await app.mouse("down", p.x, p.y);
      await Bun.sleep(60);
      await app.mouse("up", p.x, p.y);
      await Bun.sleep(200);
    }
    console.log(`  ${what}: « ${tip} »`);
    expect(tip.length).toBeGreaterThan(2);
    return tip;
  };
  /** panel A3's two monitors at the aft station, live: which cameras they show, their pictures — with something in them (the darkest and the
   *  brightest twentieths of a monitor's pixels far apart) */
  const monitors = async (name: string, cams: [string, string]) => {
    await app.js(`(() => { const c = __bh.camera; __bh.settings.shipMount = "cabin"; __bh.refresh(); c.viewReset?.(); c.mountAnim = null; __bh.step(1 / 120);
      c.mountAnim = null; Object.assign(__bh.settings, { shipLookYaw: -143, shipLookPitch: 0, fov: 38 }); document.body.classList.add("hide-ui");
      window.tv0 = [...(__bh.renderer.cctv?.stats.drawn ?? [0, 0])]; __bh.freeze(false); return 1; })()`);
    // (its programs compiled at the first look; then a head's turn)
    await app.waitFor(`__bh.renderer.cctv?.stats.drawn.every((n, k) => n > window.tv0[k] + 20)`, 30_000);
    await app.shot(`${OUT}/${name}.png`);
    const cam = await app.js<string[]>(`__bh.renderer.cctv.stats.cam`);
    await app.js(`(document.body.classList.remove("hide-ui"), __bh.freeze(true), 1)`);
    expect(cam).toEqual(cams);
    const P = readPng(new Uint8Array(await Bun.file(`${OUT}/${name}.png`).arrayBuffer()));
    // (each monitor's glass in that view, its edges left out: of the picture's width and height)
    for (const [k, y0, y1] of [
      [0, 0.2, 0.36],
      [1, 0.485, 0.65],
    ] as const) {
      const v: number[] = [];
      for (let y = Math.round(y0 * P.height); y < y1 * P.height; y += 3)
        for (let x = Math.round(0.385 * P.width); x < 0.55 * P.width; x += 3) v.push(P.data[P.channels * (y * P.width + x) + 1]!);
      v.sort((a, b) => a - b);
      const spread = v[Math.floor(0.95 * v.length)]! - v[Math.floor(0.05 * v.length)]!;
      console.log(`  monitor ${k + 1}: ${cam[k]}, its picture's spread ${spread} of 255`);
      expect(spread).toBeGreaterThan(40);
    }
  };
  return { go, displays, monitors };
}
