import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The F-35's PCD without a mouse and the EOTS on the gaze (docs/PLAN-GUERRE-AAA.md W14g, W14h — Sam, 2 Dec 2026: « interface PRO »;
// « pour l'EOTS en mode TV, avoir un mode suivi du regard caméra […] et ainsi voir à travers notre propre avion »). Over Toulon by day,
// from the cockpit. The real keys: F16 picks a portal (framed), F17 steps its page; the TDC held (F15) stands on the picked portal without
// looking at it, F14 designates there. Then the EOTS in TV, the eyes on the cockpit's floor: GAZE off — the floor —, GAZE on — the line
// of sight on the gaze, our own craft not drawn (seen through), the video in the helmet.
//
// Done when: F16/F17 change the portal picked and its page; F14 touches the picked portal; GAZE on: the craft seen through, the EOTS's line
// on the view's axis, the inset drawn. Duration: ~2 min (kerr-mini).

describe.skipIf(!E2E)("the PCD without a mouse; the EOTS on the gaze, through our own craft", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-pcd-hotas";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  /** the TV video read back: its grey's mean and spread */
  const video = () =>
    app.js<{ mean: number; sd: number }>(`(async () => { const r = await __bh.renderer.thermal.readVideo(); let s = 0, s2 = 0, n = 0;
      for (const v of r.t) { s += v; s2 += v * v; n++; } const m = s / n; return { mean: m, sd: Math.sqrt(Math.max(0, s2 / n - m * m)) }; })()`);

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("F16, F17, the TDC on the picked portal; GAZE: through our own craft", async () => {
    await app.scenario("PCD sans souris (F16, F17, TDC) · EOTS au regard, à travers l'avion · F-35 au-dessus de Toulon");
    app.steps([
      "F16 : le portail choisi",
      "F17 : sa page",
      "le TDC sur le portail choisi",
      "EOTS TV : le plancher",
      "GAZE : à travers l'avion",
    ]);

    await app.step("F16 : le portail choisi");
    await app.js(`(() => { __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.game.flyAt(43.08, 5.95, 2500, 60, 200); const c = __bh.camera;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: Math.PI / 3, spd: 200 });
      Object.assign(__bh.settings, { shipMount: "cockpit", shipLookYaw: 0, shipLookPitch: -14, fov: 60 });
      const p = __bh.pcd.pcd; p.pages = ["TSD", "FCR", "SMS", "FUEL"]; p.halves = ["split", "split"]; p.focus = null; return 1; })()`);
    await app.press("F16");
    await app.press("F16");
    const f1 = await app.js<number | null>(`__bh.pcd.pcd.focus`);
    console.log(`  after F16 twice: portal slot ${f1}`);
    expect(f1).toBe(1);
    await app.stepDone(`portail ${f1}`);

    await app.step("F17 : sa page");
    await app.press("F17");
    const pg = await app.js<string>(`__bh.pcd.pcd.pages[1]`);
    console.log(`  after F17: ${pg}`);
    expect(pg).toBe("SMS");
    await app.press("F17", "F17", { shift: true });
    expect(await app.js<string>(`__bh.pcd.pcd.pages[1]`)).toBe("FCR");
    await app.settled(60_000);
    await shot("c1-portail-choisi");
    await app.stepDone(`page ${pg}, puis FCR`);

    await app.step("le TDC sur le portail choisi");
    // (the eyes away from the display — the view up —: the TDC still on the picked portal; F14 there)
    await app.js(`(() => { __bh.settings.shipLookPitch = 10; __bh.pcd.pcd.lastTouch = null; return 1; })()`);
    await app.hold("F15", 700, async () => {
      await app.press("F14");
    });
    const tch = await app.js<{ u: number; v: number } | null>(
      `(() => { const p = __bh.pcd.pcd, T = p.lastTouch, f = p.portals().find((q) => q.slot === 1).frame; if (!T) return null;
        const x = T.u * 2048, y = T.v * 768; return { u: T.u, v: T.v, inside: x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h }; })()`,
    );
    console.log(`  the TDC's designation: ${JSON.stringify(tch)}`);
    expect((tch as { inside?: boolean } | null)?.inside).toBeTrue();
    await app.stepDone("désignation dans le portail choisi");

    await app.step("EOTS TV : le plancher");
    await app.js(`(() => { const p = __bh.pcd.pcd; p.focus = null; p.pages = ["EOTS", "EOTS", "TSD", "FCR"]; p.halves = ["full", "split"];
      Object.assign(p.eots, { zoom: 20, fov: "W", point: null, slew: null, slave: false, whot: true, tv: false, hmd: true, gaze: false });
      while (p.eotsMode() !== "TV") p.eotsCycle();
      Object.assign(__bh.settings, { shipLookYaw: 0, shipLookPitch: -75 }); return 1; })()`);
    await app.waitFor(`__bh.renderer.eotsLive === true && (__bh.renderer.thermal?.stats.composited ?? 0) > 5`, 40_000);
    await app.settled(60_000);
    await Bun.sleep(800);
    const off = await video();
    const see0 = await app.js<boolean>(`__bh.renderer.seeThrough`);
    console.log(`  GAZE off, the eyes on the floor: TV mean ${off.mean.toFixed(0)}, spread ${off.sd.toFixed(1)}; seen through ${see0}`);
    expect(see0).toBeFalse();
    await shot("c2-plancher-sans-gaze");
    await app.stepDone(`TV ${off.mean.toFixed(0)} / ${off.sd.toFixed(1)}`);

    await app.step("GAZE : à travers l'avion");
    expect(
      await app.js<string>(
        `__bh.tars.tools().find((t) => t.name === "pcd").run({ action: "key", page: "EOTS", key: "GAZE" }, new AbortController().signal).then((r) => r && typeof r === "object" && "result" in r ? r.result : r)`,
      ),
    ).toBe("GAZE ON");
    await app.waitFor(`__bh.renderer.seeThrough === true`, 5000);
    await app.waitFor(`!!__bh.renderer.eotsGaze`, 5000);
    const ax = await app.js<{
      los: number;
      look: number;
      el: number;
      lookEl: number;
    }>(`(() => { const R = __bh.renderer.eots, p = __bh.pcd.pcd;
      const G = __bh.renderer.eotsGaze; return { los: R.hdg, look: G.hdg, el: R.el, lookEl: G.el }; })()`);
    console.log(`  the EOTS's line on the gaze: ${JSON.stringify(ax)}`);
    // (read a frame apart — the craft moving —: within a hundredth of a radian)
    expect(Math.abs(ax.los - ax.look)).toBeLessThan(0.02);
    expect(ax.lookEl).toBeLessThan(-0.5);
    const i0 = await app.js<number>(`__bh.renderer.thermal.insetStats.drawn`);
    await app.waitFor(`__bh.renderer.thermal.insetStats.drawn > ${i0 + 5}`, 10_000);
    await app.settled(60_000);
    await Bun.sleep(800);
    const on = await video();
    console.log(`  GAZE on, through the floor: TV mean ${on.mean.toFixed(0)}, spread ${on.sd.toFixed(1)}`);
    await shot("c3-a-travers-gaze");
    await app.js(`(() => { __bh.pcd.pcd.eots.gaze = false; __bh.settings.shipLookPitch = -14; return 1; })()`);
    await app.waitFor(`__bh.renderer.seeThrough === false`, 5000);
    await app.stepDone(
      `à travers : TV ${on.mean.toFixed(0)} / ${on.sd.toFixed(1)} (plancher ${off.mean.toFixed(0)} / ${off.sd.toFixed(1)})`,
    );
  }, 300_000);
});
