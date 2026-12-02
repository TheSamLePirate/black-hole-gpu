import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The EOTS's functions (docs/PLAN-GUERRE-AAA.md W13a; Sam: « suit les targets, zoom, on peut la diriger » ; « rajouter l'angle de vue, la
// distance, le nom de l'objet, les données techniques »). Over the Route Napoléon's column (« alpes-convoi »), from the cockpit, the EOTS
// page full on the left — by real mouse input on the cockpit's display (its point found by the cockpit's own pick): the wheel zooms the
// field in; a click in the video designates the ground there — point track, fixed on the Earth while the jet flies on —; a drag slews the
// line of sight, the track taken again at its new centre; a JDAM released with nothing locked falls on the EOTS's point (a laser's). The
// video's data: the bearing, the field, the range, the lock's name and figures.
//
// Done when: zoomed; a point tracked within 2 mrad as the jet flies 10 s; slewed; the JDAM within 40 m of the point. Duration: ~2 min.

describe.skipIf(!E2E)("the EOTS: zoom, point track, slew, designation — by the hand on the display", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-eots-track";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  /** where a point of the display (px on its canvas) is on the page [CSS px] — the cockpit's own pick searched (as f35-pcd.e2e) */
  const at = async (px: number, py: number) => {
    const r = await app.js<{ x: number; y: number; top: string; err: number } | null>(`(() => {
      const S = __bh.renderer.ship; const want = [${px} / 2048, ${py} / 768]; let best = null;
      const look = (nx, ny) => { const h = S.jetPick(nx, ny); if (!h?.screen) return;
        const e = Math.hypot((h.screen.u - want[0]) * 2048, (h.screen.v - want[1]) * 768); if (!best || e < best.e) best = { nx, ny, e }; };
      for (let ny = -1; ny <= 1; ny += 0.02) for (let nx = -1; nx <= 1; nx += 0.02) look(nx, ny);
      if (!best) return null;
      for (let s = 0.01; s > 0.0005; s /= 2) { const b = { ...best }; for (const [dx, dy] of [[s, 0], [-s, 0], [0, s], [0, -s]]) look(b.nx + dx, b.ny + dy); }
      const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      const R = c.getBoundingClientRect(); const x = R.left + (best.nx + 1) / 2 * R.width, y = R.top + (1 - best.ny) / 2 * R.height;
      return { x, y, top: document.elementFromPoint(x, y)?.tagName ?? "", err: best.e }; })()`);
    expect(r).not.toBeNull();
    expect(r!.err).toBeLessThan(8);
    return r!;
  };
  /** the EOTS's state */
  const E = () =>
    app.js<{
      zoom: number;
      point: { lat: number; lon: number; h: number } | null;
      hdg: number;
      el: number;
      rect: { x: number; y: number; w: number; h: number };
    }>(
      `(() => { const p = __bh.pcd.pcd; return { zoom: p.eots.zoom, point: p.eots.point, hdg: p.eotsView.hdg, el: p.eotsView.el, rect: p.eotsView.rect }; })()`,
    );

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false, f35EnemyMissiles: false, f35Invulnerable: true, f35InfiniteAmmo: true }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("zoom, point track, slew, the JDAM on the point; the video's data", async () => {
    await app.scenario("EOTS · zoom, poursuite d'un point, pilotage à la main, désignation JDAM · route Napoléon");
    app.steps([
      "la page EOTS sur la colonne",
      "zoom à la molette",
      "un point désigné d'un clic",
      "le point tenu en vol",
      "pilotage à la main",
      "la JDAM sur le point",
    ]);

    await app.step("la page EOTS sur la colonne");
    await app.js(`(() => { __bh.game.setDate("2026-07-10T09:30:00Z"); __bh.game.fight("alpes-convoi"); return 1; })()`);
    await app.waitFor(`__bh.camera.combat?.status === "run" && __bh.camera.combat.def.id === "alpes-convoi"`, 30_000);
    // (4 km south of the column's head at 3 000 m over the ground, heading north — E2E-VOLS rule 13)
    await app.js(`(() => { const c = __bh.camera, W = c.combat.world, A = c.combat.def.anchor, q = W.targets.find((x) => x.name === "COLUMN TANK 1");
      const D = Math.PI / 180, R = 6371008.8, lat = A.lat + (q.p[1] - 6000) / (D * R), lon = A.lon + q.p[0] / (D * R * Math.cos(A.lat * D));
      __bh.game.flyAt(lat, lon, 3000, 0, 200); for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 0, spd: 200 });
      Object.assign(__bh.settings, { shipMount: "cockpit", shipLookYaw: -14, shipLookPitch: -30, fov: 42 });
      const p = __bh.pcd.pcd; p.pages = ["EOTS", "EOTS", "TSD", "FCR"]; p.halves = ["full", "split"]; p.eots.zoom = 30; p.eots.fov = "W"; p.eots.point = null; p.eots.slave = false;
      return 1; })()`);
    await app.waitFor(`__bh.renderer.eotsLive === true && (__bh.renderer.thermal?.stats.drawn ?? 0) > 10`, 40_000);
    await app.settled(60_000);
    await shot("t1-eots-large");
    await app.stepDone("page EOTS, vue thermique");

    await app.step("zoom à la molette");
    // (the line of sight put on the column's head — its bearing and depression from the jet; the gestures below are the hand's)
    await app.js(`(() => { const c = __bh.camera, W = c.combat.world, A = c.combat.def.anchor, q = W.targets.find((x) => x.name === "COLUMN TANK 1");
      const p = __bh.pcd.pcd, d = p.pcdData, D = Math.PI / 180, R = 6371008.8;
      const lat = A.lat + q.p[1] / (D * R), lon = A.lon + q.p[0] / (D * R * Math.cos(A.lat * D));
      const n = (lat - d.lat) * D * R, e = (lon - d.lon) * D * R * Math.cos(d.lat * D), r = Math.hypot(e, n);
      const h = Math.max(d.ground(lat, lon), 0);
      p.eots.point = { lat, lon, h }; return 1; })()`);
    await app.waitFor(`__bh.pcd.pcd.eotsView.el < -0.1`, 5000);
    const e0 = await E();
    const mid = await at(e0.rect.x + e0.rect.w / 2, e0.rect.y + e0.rect.h / 2);
    await app.mouse("move", mid.x, mid.y);
    for (let i = 0; i < 4; i++) {
      await app.cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: mid.x, y: mid.y, deltaX: 0, deltaY: -120 });
      await Bun.sleep(120);
    }
    const z = (await E()).zoom;
    console.log(`  zoomed: ${e0.zoom}° → ${z.toFixed(1)}°`);
    expect(z).toBeLessThan(e0.zoom * 0.6);
    // (not to the last notch: a field of some 4° to point in)
    await app.js(`(() => { const p = __bh.pcd.pcd; p.eots.zoom = Math.max(p.eots.zoom, 4); return 1; })()`);
    await app.stepDone(`${e0.zoom}° → ${z.toFixed(1)}°`);

    await app.step("un point désigné d'un clic");
    // (a click a little below the centre: the ground there tracked)
    const e1 = await E();
    const p1 = await at(e1.rect.x + e1.rect.w * 0.5, e1.rect.y + e1.rect.h * 0.62);
    await app.mouse("move", p1.x, p1.y);
    await app.mouse("down", p1.x, p1.y);
    await app.mouse("up", p1.x, p1.y);
    await app.waitFor(`!!__bh.pcd.pcd.eots.point`, 5000);
    const pt = (await E()).point!;
    console.log(`  the point: ${pt.lat.toFixed(5)}, ${pt.lon.toFixed(5)}, ${pt.h.toFixed(0)} m`);
    await Bun.sleep(1500);
    await shot("t2-pt-trk");
    // (zoomed on the column: its vehicles drawn by their meshes, their engines' hot cores over them — Sam: « on doit voir l'objet 3D
    // simplifié »)
    const meshes = await app.js<number>(`__bh.renderer.thermal.stats.meshes`);
    console.log(`  meshes drawn in the field: ${meshes}`);
    expect(meshes).toBeGreaterThanOrEqual(2);
    await app.stepDone(`point ${pt.lat.toFixed(4)}, ${pt.lon.toFixed(4)}`);

    await app.step("le point tenu en vol");
    // (10 s on: the line of sight still on the point — its bearing and depression from the jet's new place)
    const t10 = Date.now();
    await app.waitFor(`Date.now() - ${t10} > 10000`, 15_000);
    // (the point unmoved on the Earth; the page's line of sight computed now — eotsLos, from the jet's place now — on it)
    const tr = await app.js<{ err: number; moved: number; dh: number; del: number; r: number }>(`(() => {
      const p = __bh.pcd.pcd, d = p.pcdData, P = p.eots.point, D = Math.PI / 180, R = 6371008.8, los = p.eotsLos(d);
      const n = (P.lat - d.lat) * D * R, e = (P.lon - d.lon) * D * R * Math.cos(d.lat * D), r = Math.hypot(e, n);
      const hdg = Math.atan2(e, n), el = Math.atan2(P.h - d.alt - r * r / (2 * R), r), H = d.heading + los.az;
      const dh = Math.atan2(Math.sin(H - hdg), Math.cos(H - hdg));
      const moved = Math.hypot((P.lat - ${pt.lat}) * D * R, (P.lon - ${pt.lon}) * D * R * Math.cos(P.lat * D));
      return { err: Math.hypot(dh * Math.cos(el), los.el - el) * 1000, moved, dh: dh * 1000, del: (los.el - el) * 1000, r }; })()`);
    console.log(`  the track's detail: ${JSON.stringify(tr)}`);
    console.log(`  the point held: ${tr.err.toFixed(2)} mrad off after 10 s; the point moved ${tr.moved.toFixed(2)} m`);
    expect(tr.moved).toBeLessThan(0.01);
    expect(tr.err).toBeLessThan(2);
    await app.stepDone(`${tr.err.toFixed(2)} mrad`);

    await app.step("pilotage à la main");
    const e2 = await E();
    const a = await at(e2.rect.x + e2.rect.w * 0.5, e2.rect.y + e2.rect.h * 0.5);
    const b = await at(e2.rect.x + e2.rect.w * 0.62, e2.rect.y + e2.rect.h * 0.5);
    await app.mouse("move", a.x, a.y);
    await app.mouse("down", a.x, a.y);
    for (let k = 1; k <= 8; k++) {
      await app.mouse("move", a.x + ((b.x - a.x) * k) / 8, a.y + ((b.y - a.y) * k) / 8);
      await Bun.sleep(40);
    }
    await app.mouse("up", b.x, b.y);
    await app.waitFor(`!__bh.pcd.pcd.eots.slew`, 3000);
    const e3 = await E();
    const turned = Math.atan2(Math.sin(e2.hdg - e3.hdg), Math.cos(e2.hdg - e3.hdg)) * 57.3;
    console.log(
      `  slewed: the line of sight ${turned.toFixed(2)}° to the left; the new point ${e3.point ? `${e3.point.lat.toFixed(4)}, ${e3.point.lon.toFixed(4)}` : "none"}`,
    );
    expect(Math.abs(turned)).toBeGreaterThan(0.2);
    expect(e3.point).not.toBeNull();
    await shot("t3-slew");
    await app.stepDone(`visée tournée de ${turned.toFixed(2)}°`);

    await app.step("la JDAM sur le point");
    // (nothing locked: the JDAM's aim the EOTS's point — as a laser spot)
    const drop = await app.js<{ said: string; aim: number[]; want: number[] }>(`(() => { const c = __bh.camera, C = c.combat, W = C.world;
      W.lock = null; c.radar.lock = null; C.weapon = "jdam"; const said = c.combatTrigger("fire");
      const b = W.bombs.at(-1), P = c.eotsPoint, A = C.def.anchor, D = Math.PI / 180, R = 6371008.8;
      const e = (P.lon - A.lon) * D * R * Math.cos(A.lat * D), n = (P.lat - A.lat) * D * R;
      return { said, aim: b ? b.aim : [], want: [e, n] }; })()`);
    console.log(`  ${drop.said}: aim ${drop.aim.map((x) => x.toFixed(0))} — the point ${drop.want.map((x) => x.toFixed(0))}`);
    expect(Math.hypot(drop.aim[0]! - drop.want[0]!, drop.aim[1]! - drop.want[1]!)).toBeLessThan(40);
    await app.waitFor(`!__bh.camera.combat.world.bombs.some((b) => b.alive)`, 60_000);
    await Bun.sleep(400);
    await shot("t4-impact");
    await app.stepDone(drop.said);
  }, 300_000);
});
