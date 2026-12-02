import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The F-35's new PCD pages (docs/PLAN-GUERRE-AAA.md W13d — ANALYSE-W13 §4): the radar warning (RWR), the missile warning all round (DAS),
// the air-to-ground attack (ATK), the datalink (LINK 16), and TARS / the crew in the pages (the `pcd` tool: read a page, press its keys,
// designate a track). The war's Cuers-Pierrefeu fight by day (an SA-11 north of the base, its guns, its shelters and tower), two wingmen,
// the enemy's missiles on, the jet invulnerable; from the cockpit. The PCD's own canvas saved at each step.
//
// Done when: the RWR hears the SA-11 track us, then its launch; the DAS holds the missile at us (its clock, its time to go) and the CM key
// drops flares; the ATK's solution is in range on a locked ground unit, the bomb falls with its time to go and lands; the EOTS's point is the
// aim, then let go (PT CLR); the LINK shows the two wingmen; TARS reads the pages and presses their keys. Duration: ~3 min (kerr-mini).

describe.skipIf(!E2E)("the PCD's RWR, DAS, ATK and LINK pages", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-pcd-pages";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  /** the PCD's canvas drawn whole and saved (what the display shows, at its own 2048 × 768) */
  const pcdShot = async (name: string) => {
    const png = await app.js<string>(`(async () => { const p = __bh.pcd.pcd; p.draw(p.pcdData, performance.now());
      const b = await p.canvas.convertToBlob({ type: "image/png" }); const u8 = new Uint8Array(await b.arrayBuffer()); let s = "";
      for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); })()`);
    await Bun.$`mkdir -p ${shots}`;
    await Bun.write(`${shots}/${name}.png`, Buffer.from(png, "base64"));
  };
  const tool = <T>(a: Record<string, unknown>) =>
    app.js<T>(
      `Promise.resolve(__bh.tars.tools().find((t) => t.name === "pcd").run(${JSON.stringify(a)}, new AbortController().signal)).then((r) => r && typeof r === "object" && "result" in r ? r.result : r, (e) => ({ error: String(e.message ?? e) }))`,
    );
  /** the jet placed `d` m from a fight's point (east, north of its anchor) on the line from where it is, `agl` over the ground, heading to it;
   *  ten steps, then the holds (E2E-VOLS rule 13) */
  const placeFrom = (pt: string, d: number, agl: number) =>
    app.js(`(() => { const c = __bh.camera, P = c.combat.last, A = c.combat.def.anchor, q = ${pt};
      const dx = q[0] - P.p[0], dy = q[1] - P.p[1], r = Math.hypot(dx, dy), k = (r - ${d}) / r, e = P.p[0] + dx * k, n = P.p[1] + dy * k;
      const D = Math.PI / 180, R = 6371008.8, h = (Math.atan2(dx, dy) / D + 360) % 360;
      __bh.game.flyAt(A.lat + n / (D * R), A.lon + e / (D * R * Math.cos(A.lat * D)), ${agl}, h, 230);
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: h * D, spd: 230 });
      Object.assign(__bh.settings, { shipMount: "cockpit", shipLookYaw: 0, shipLookPitch: -24, fov: 60 }); return 1; })()`);

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false, damage: false, wingmen: 2, f35EnemyMissiles: true, f35Invulnerable: true }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("RWR, DAS, ATK, LINK — and TARS in them", async () => {
    await app.scenario("PCD · pages RWR, DAS, ATK, LINK · F-35 à Cuers-Pierrefeu, SA-11, deux ailiers · TARS dans les pages");
    app.steps([
      "le combat, la RWR : le SA-11 nous suit",
      "le tir du SA-11 : RWR LAUNCH, DAS",
      "les leurres par la touche CM",
      "ATK : la bombe dans son domaine, larguée, au sol",
      "ATK : le point de l'EOTS, puis PT CLR",
      "LINK : les deux ailiers",
      "ATK : tout voir — pistes, unités, couches, zoom, la roue",
      "TARS lit les pages, presse leurs touches",
    ]);

    await app.step("le combat, la RWR : le SA-11 nous suit");
    await app.js(`(() => { __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.game.fight("cuers-base"); return 1; })()`);
    await app.waitFor(`__bh.camera.combat?.status === "run" && !!__bh.camera.combat.last`, 30_000);
    const site = `__bh.camera.combat.world.targets.find((x) => x.kind === "sam").p`;
    // (50 km south of the SA-11, 1 500 m over the ground: inside its search (75 km), beyond its fire control (40 km))
    await placeFrom(site, 50_000, 1500);
    await app.js(`(() => { const p = __bh.pcd.pcd; p.pages = ["RWR", "TSD", "DAS", "FCR"]; p.halves = ["full", "full"]; return 1; })()`);
    await app.waitFor(`(__bh.pcd.pcd.pcdData?.rwr ?? []).some((e) => e.cls === "sam")`, 20_000);
    const r1 = await tool<{ state: string; emitters: { name: string; mode: string; bearingDeg: number; rangeKm: number }[] }>({
      action: "read",
      page: "RWR",
    });
    console.log(`  RWR: ${JSON.stringify(r1)}`);
    expect(r1.emitters.find((e) => e.name.startsWith("SA-11"))?.mode).toBe("search");
    // (closer, 30 km: within its reach — its fire control on us)
    await placeFrom(site, 30_000, 1500);
    await app.waitFor(`(__bh.pcd.pcd.pcdData?.rwr ?? []).some((e) => e.cls === "sam" && e.mode !== "search")`, 15_000);
    await app.settled(60_000);
    await pcdShot("p1-rwr-track");
    await shot("c1-cockpit-rwr");
    await app.stepDone(`SA-11 entendu en recherche à 50 km, en poursuite à 30 km`);

    await app.step("le tir du SA-11 : RWR LAUNCH, DAS");
    // (its next shot: every 25 s of the fight's clock — waited on, its state said)
    await app.waitFor(`(__bh.pcd.pcd.pcdData?.rwr ?? []).some((e) => e.mode === "launch")`, 40_000);
    await app.waitFor(`(__bh.pcd.pcd.pcdData?.msls ?? []).some((m) => m.atUs && !m.end)`, 15_000);
    const rl = await tool<{ state: string }>({ action: "read", page: "RWR" });
    const das = await tool<{ missilesAtUs: { clock: number; rangeKm: number; ttiS: number | null; defend: string }[] }>({
      action: "read",
      page: "DAS",
    });
    console.log(`  RWR: ${rl.state}; DAS: ${JSON.stringify(das.missilesAtUs)}`);
    expect(rl.state).toBe("LAUNCH");
    expect(das.missilesAtUs.length).toBeGreaterThan(0);
    // (it comes from ahead: its clock near 12)
    expect([10, 11, 12, 1, 2]).toContain(das.missilesAtUs[0]!.clock);
    await pcdShot("p2-rwr-launch-das");
    await shot("c2-cockpit-launch");
    await app.stepDone(
      `LAUNCH ; DAS : missile à ${das.missilesAtUs[0]!.clock} h, ${das.missilesAtUs[0]!.rangeKm} km, TTI ${das.missilesAtUs[0]!.ttiS} s`,
    );

    await app.step("les leurres par la touche CM");
    const fl0 = await app.js<number>(`__bh.camera.combat.world.stores.flares`);
    const said = await tool<string>({ action: "key", page: "DAS", key: "CM" });
    const fl1 = await app.js<number>(`__bh.camera.combat.world.stores.flares`);
    console.log(`  CM: ${JSON.stringify(said)} — flares ${fl0} → ${fl1}`);
    expect(fl1).toBe(fl0 - 1);
    await app.stepDone(`leurres ${fl0} → ${fl1}`);

    await app.step("ATK : la bombe dans son domaine, larguée, au sol");
    // (the tower locked — Tab until a ground unit is; the jet 9 km from it, 3 000 m over the ground)
    await app.js(
      `(() => { __bh.settings.f35EnemyMissiles = false; const p = __bh.pcd.pcd; p.pages = ["ATK", "TSD", "LINK", "FCR"]; return 1; })()`,
    );
    const tower = `__bh.camera.combat.world.targets.find((x) => x.name === "TOWER").p`;
    await placeFrom(tower, 9000, 3000);
    await app.js(`(() => { __bh.camera.radarSweep = true; return 1; })()`);
    await app.waitFor(
      `(() => { const c = __bh.camera, W = c.combat.world; for (let i = 0; i < 20 && W.target(W.lock)?.name !== "TOWER"; i++) c.combatTrigger("lock"); return W.target(W.lock)?.name === "TOWER"; })()`,
      30_000,
    );
    expect(await tool<string>({ action: "key", page: "ATK", key: "GBU-32" })).toBeTruthy();
    await Bun.sleep(700);
    const a1 = await tool<{
      aim: { source: string; name: string; rangeKm: number };
      inRange: boolean;
      timeOfFallS: number;
      reachKm: { min: number; max: number };
    }>({
      action: "read",
      page: "ATK",
    });
    console.log(`  ATK: ${JSON.stringify({ aim: a1.aim, inRange: a1.inRange, tof: a1.timeOfFallS, reach: a1.reachKm })}`);
    expect(a1.aim.source).toBe("lock");
    expect(a1.inRange).toBeTrue();
    expect(a1.reachKm.max).toBeGreaterThan(a1.aim.rangeKm);
    await pcdShot("p3-atk-in-range");
    const c0 = await app.js<number>(`__bh.camera.combat.world.craters.length`);
    await app.js(`(() => __bh.camera.combatTrigger("fire"))()`);
    await Bun.sleep(1200);
    const a2 = await tool<{ bombsFalling: { ttiS: number }[] }>({ action: "read", page: "ATK" });
    console.log(`  falling: ${JSON.stringify(a2.bombsFalling)}`);
    expect(a2.bombsFalling.length).toBe(1);
    await pcdShot("p4-atk-falling");
    await shot("c4-cockpit-atk");
    const tti = a2.bombsFalling[0]!.ttiS;
    await app.waitFor(
      `__bh.camera.combat.world.bombs.every((b) => !b.alive) && (__bh.camera.combat.world.craters.length > ${c0} || !__bh.camera.combat.world.targets.find((x) => x.name === "TOWER").alive)`,
      (tti + 20) * 1000,
    );
    const gone = await app.js<boolean>(`!__bh.camera.combat.world.targets.find((x) => x.name === "TOWER").alive`);
    console.log(`  the bomb down (time to go said ${tti} s): the tower ${gone ? "destroyed" : "still standing"}`);
    await app.stepDone(
      `dans le domaine (${a1.reachKm.min}–${a1.reachKm.max} km, à ${a1.aim.rangeKm} km), TOF ${a1.timeOfFallS} s ; au sol${gone ? ", tour détruite" : ""}`,
    );

    await app.step("ATK : le point de l'EOTS, puis PT CLR");
    // (nothing locked: the EOTS's point on a shelter is the bomb's aim; let go, the fall point's)
    const sh = await app.js<{
      lat: number;
      lon: number;
    }>(`(() => { const c = __bh.camera, A = c.combat.def.anchor, q = c.combat.world.targets.find((x) => x.name === "SHELTER 2").p;
      c.combat.world.lock = null; c.radar.lock = null; const D = Math.PI / 180, R = 6371008.8;
      return { lat: A.lat + q[1] / (D * R), lon: A.lon + q[0] / (D * R * Math.cos(A.lat * D)) }; })()`);
    await tool({ action: "eots", mode: "point", lat: sh.lat, lon: sh.lon });
    await Bun.sleep(700);
    const a3 = await tool<{ aim: { source: string } | null; inRange: boolean }>({ action: "read", page: "ATK" });
    expect(a3.aim?.source).toBe("eots");
    await pcdShot("p5-atk-eots-point");
    expect(await tool<string>({ action: "key", page: "ATK", key: "PT CLR" })).toBe("PT CLR");
    expect(await app.js<unknown>(`__bh.camera.eotsPoint ?? null`)).toBeNull();
    await Bun.sleep(700);
    const a4 = await tool<{ aim: unknown }>({ action: "read", page: "ATK" });
    expect(a4.aim).toBeNull();
    await app.stepDone(`visée EOTS (${a3.inRange ? "dans" : "hors"} domaine), puis lâchée`);

    await app.step("LINK : les deux ailiers");
    await app.waitFor(`(__bh.pcd.pcd.pcdData?.link ?? []).filter((t) => t.own).length >= 2`, 20_000);
    const L = await tool<{ tracks: { name: string; source: string; rangeKm: number }[] }>({ action: "read", page: "LINK" });
    console.log(`  LINK: ${JSON.stringify(L.tracks)}`);
    expect(L.tracks.filter((t) => t.source === "own report").length).toBeGreaterThanOrEqual(2);
    await pcdShot("p6-atk-link");
    await shot("c6-cockpit-link");
    await app.stepDone(`${L.tracks.length} piste(s) sur la liaison`);

    await app.step("ATK : tout voir — pistes, unités, couches, zoom, la roue");
    // (Sam: « il faut tout voir sur l'ATK, les pistes, les objets… tout », « avec des toggles pour ce qu'on veut voir (et la roue) »: the base
    // 8 km ahead, the ATK at 10 km — its runway 11/29, its shelters, tower, fuel, guns and their reach, the SA-11's, the convoy on the D 14)
    await placeFrom(tower, 8000, 2500);
    await app.js(`(() => { const p = __bh.pcd.pcd; p.pages = ["ATK", "TSD", "LINK", "FCR"]; p.halves = ["full", "full"]; return 1; })()`);
    await tool({ action: "key", page: "ATK", key: "AUTO" });
    // (its range stepped to 10 km — or NM — from the automatic one)
    for (let i = 0; i < 4; i++) {
      const at = (await tool<{ rangeUnits: number }>({ action: "read", page: "ATK" })).rangeUnits;
      if (at === 10) break;
      expect(await tool<string>({ action: "key", page: "ATK", key: at < 10 ? "RNG +" : "RNG -" })).toMatch(/^ATK \d+$/);
    }
    // (the relief built at the new range, the fields there)
    await app.waitFor(`(__bh.pcd.pcd.pcdData?.world ?? []).some((f) => /LFTF|Cuers/i.test((f.icao ?? "") + f.name))`, 20_000);
    await Bun.sleep(1500);
    const all = await tool<{ groundUnits: unknown[]; layers: Record<string, boolean>; rangeUnits: number }>({
      action: "read",
      page: "ATK",
    });
    console.log(`  ATK: ${all.groundUnits.length} units, range ${all.rangeUnits}, layers ${JSON.stringify(all.layers)}`);
    expect(Object.values(all.layers).every(Boolean)).toBeTrue();
    expect(all.rangeUnits).toBe(10);
    await pcdShot("p7-atk-tout");
    // (the layers by their buttons' names: the relief, the names, the threats off — the map bare to its units and runways)
    for (const ly of ["RELIEF", "NAMES", "THREAT"]) expect(await tool<string>({ action: "key", page: "ATK", key: ly })).toBe(`${ly} OFF`);
    await pcdShot("p8-atk-couches");
    for (const ly of ["RELIEF", "NAMES", "THREAT"]) await tool({ action: "key", page: "ATK", key: ly });
    // (the wheel — the real Tab held, the real mouse: Écrans ▸ Carte ATK : couches ▸ Routes des convois)
    const size = await app.js<[number, number]>("[innerWidth, innerHeight]");
    const tab = { code: "Tab", key: "Tab", windowsVirtualKeyCode: 9 };
    const labels = `[...document.querySelectorAll("[data-testid=wheel] .rw-label b")].map((b) => b.textContent)`;
    await app.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: size[0] / 2, y: size[1] / 2 });
    await app.cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...tab });
    await app.waitFor(`document.querySelectorAll("[data-testid=wheel] .rw-sector").length > 0`, 3000);
    for (const want of ["Écrans", "Carte ATK : couches", "Routes des convois"]) {
      const Ls = await app.js<string[]>(labels);
      const i = Ls.findIndex((l) => l === want || l === `${want} ▸` || l.startsWith(`${want} `));
      if (i < 0) throw new Error(`no « ${want} » in the wheel: ${Ls.join(" | ")}`);
      if (want === "Routes des convois") await shot("c7-roue-couches");
      const a = (i / Ls.length) * 2 * Math.PI;
      const pt = { x: size[0] / 2 + 150 * Math.sin(a), y: size[1] / 2 - 150 * Math.cos(a) };
      await app.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...pt });
      await app.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...pt, button: "left", clickCount: 1 });
      await app.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...pt, button: "left", clickCount: 1 });
      await Bun.sleep(250);
    }
    await app.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...tab });
    expect(await app.js<boolean>(`__bh.pcd.pcd.atkShow.ROADS`)).toBeFalse();
    await app.js(`(() => { __bh.pcd.pcd.atkToggle("ROADS", true); return 1; })()`);
    await app.stepDone(`${all.groundUnits.length} unités, portée ${all.rangeUnits} ; couches par boutons et par la roue`);

    await app.step("TARS lit les pages, presse leurs touches");
    const keys = await tool<{ keys: { label: string }[] }>({ action: "key", page: "RWR" });
    expect(keys.keys.map((k) => k.label)).toEqual(["SRCH", "CM"]);
    expect(await tool<string>({ action: "key", page: "LINK", key: "RNG -" })).toBe("LINK 40");
    const tsd = await tool<{ tracks: { name: string; id: string }[] }>({ action: "read", page: "TSD" });
    const pick = tsd.tracks.find((t) => t.name === "SA-11 CUERS") ?? tsd.tracks[0]!;
    await tool({ action: "select", target: pick.name });
    await Bun.sleep(300);
    expect(await app.js<string | null>(`__bh.camera.pictureSelected`)).toBe(pick.id);
    await app.stepDone(`touches RWR lues, portée LINK réglée, ${pick.name} désigné`);
  }, 360_000);
});
