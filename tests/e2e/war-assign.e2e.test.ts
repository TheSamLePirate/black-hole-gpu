import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The team's targets (docs/PLAN-GUERRE-AAA.md W13e — Sam, 2 Dec 2026: « ajoute une possibilité de sélectionner des cibles et de les assigner
// aux membres de l'équipe (IA ou network) »). Ana leads the Cuers-Pierrefeu fight in an F-35 with two AI wingmen; Ben, another player of the
// room, flies the same fight on his page. Ana selects the SA-11 on her screens and gives it to Deux (the fleet tool, as TARS and the crew):
// Deux leaves the formation on a bomb run — its GBU-32 released by the bomb's own solution, the site hit. She gives a gun to Ben: Ben's
// page hears it — his picture's same gun selected, TASKED on his TEAM page. AUTO shares the rest out (Trois gets one). Her PCD's TEAM and TSD
// show who goes after what.
//
// Done when: Deux's bomb lands on the SA-11 (destroyed, or its crater by it); Ben tasked with the gun, its track selected on his picture;
// Trois given a target by AUTO. Two pages on one machine (the room's server the test's). Duration: ~3 min (kerr-mini).

describe.skipIf(!E2E)("the team's targets: assigned to an AI wingman and to a player of the room", () => {
  let a: App;
  let b: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-assign";
  const shot = async (p: App, name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await p.snap(`${shots}/${name}.png`);
  };
  const pcdShot = async (p: App, name: string) => {
    const png = await p.js<string>(`(async () => { const q = __bh.pcd.pcd; q.draw(q.pcdData, performance.now());
      const b = await q.canvas.convertToBlob({ type: "image/png" }); const u8 = new Uint8Array(await b.arrayBuffer()); let s = "";
      for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); })()`);
    await Bun.$`mkdir -p ${shots}`;
    await Bun.write(`${shots}/${name}.png`, Buffer.from(png, "base64"));
  };
  const tool = <T>(p: App, name: string, args: Record<string, unknown>) =>
    p.js<T>(
      `Promise.resolve(__bh.tars.tools().find((t) => t.name === "${name}").run(${JSON.stringify(args)}, new AbortController().signal)).then((r) => r && typeof r === "object" && "result" in r ? r.result : r, (e) => ({ error: String(e.message ?? e) }))`,
    );
  const SETUP = `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false, damage: false, f35Invulnerable: true, f35EnemyMissiles: false }); __bh.refresh(); return 1; })()`;
  /** the fight started on a page, the jet `d` m south of the SA-11, 3 000 m over the ground, heading to it; ten steps, then the holds */
  const fight = (p: App, d: number, east = 0) =>
    p.js(`(() => { __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.game.fight("cuers-base"); return 1; })()`).then(() =>
      p.waitFor(`__bh.camera.combat?.status === "run" && !!__bh.camera.combat.last`, 30_000).then(() =>
        p.js(`(() => { const c = __bh.camera, A = c.combat.def.anchor, q = c.combat.world.targets.find((x) => x.kind === "sam").p;
          const D = Math.PI / 180, R = 6371008.8, e = q[0] + ${east}, n = q[1] - ${d};
          __bh.game.flyAt(A.lat + n / (D * R), A.lon + e / (D * R * Math.cos(A.lat * D)), 3000, 0, 230);
          for (let i = 0; i < 10; i++) __bh.step(1 / 30);
          c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 0, spd: 230 }); c.radarSweep = true;
          Object.assign(__bh.settings, { shipMount: "cockpit", shipLookYaw: 0, shipLookPitch: -24, fov: 60 }); return 1; })()`),
      ),
    );

  beforeAll(async () => {
    a = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    await a.waitFor("__bh.camera.piloting", 120_000);
    await a.js(SETUP);
    await a.js(`(() => { __bh.settings.wingmen = 2; return 1; })()`);
    await a.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await a.js(`(() => { __bh.net.setName("Ana"); return 1; })()`);
    await a.js(`__bh.net.create("Guerre")`);
    await a.waitFor(`!!__bh.net.net?.room`, 20_000);
    const code = await a.js<string>(`__bh.net.net.room.code`);
    b = await App.boot({ width: 1280, height: 800, lang: "fr", hash: `scene=game:artemis&join=${code}`, tiles: true });
    await b.waitFor(`__bh.net?.net?.room?.code === "${code}" && __bh.camera.piloting`, 120_000);
    await b.js(SETUP);
    await b.js(`(() => { __bh.settings.wingmen = 0; __bh.net.setName("Ben"); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "f35" && __bh.net.net.clock.synced`, 30_000);
  }, 420_000);
  afterAll(() => {
    b?.close();
    a?.close();
    stopServer();
  });

  test("the SA-11 to Deux (its bomb run), a gun to Ben (told on his page), AUTO to Trois", async () => {
    await a.scenario("Cibles de l'équipe · Ana (F-35, deux ailiers IA) et Ben (joueur) à Cuers-Pierrefeu");
    a.steps([
      "les deux combats, l'équipe d'Ana",
      "le SA-11 à Deux",
      "un canon à Ben",
      "le SPI d'Ana : l'EOTS de Ben dessus",
      "AUTO : le reste réparti",
      "la carte tactique : clic, fiche, → Trois",
      "le TOT : un temps sur cible commun",
      "la passe de Deux",
    ]);

    await a.step("les deux combats, l'équipe d'Ana");
    await fight(a, 22_000);
    await fight(b, 22_000, 1500);
    const ben = await b.js<number>(`__bh.net.net.room.slot`);
    await a.waitFor(
      `__bh.camera.teamMembers().some((m) => m.id === "net:${ben}") && __bh.camera.teamMembers().filter((m) => m.kind === "ai").length === 2`,
      30_000,
    );
    await a.js(`(() => { const p = __bh.pcd.pcd; p.pages = ["TEAM", "TSD", "TSD", "FCR"]; p.halves = ["full", "split"]; return 1; })()`);
    await b.js(`(() => { const p = __bh.pcd.pcd; p.pages = ["TEAM", "TSD", "TSD", "FCR"]; p.halves = ["full", "split"]; return 1; })()`);
    const team = await tool<{ member: string; name: string; kind: string }[]>(a, "fleet", { action: "team" });
    console.log(`  Ana's team: ${JSON.stringify(team)}`);
    expect(team.map((m) => m.kind).sort()).toEqual(["AI", "AI", "player"]);
    await a.stepDone(`${team.map((m) => m.name).join(", ")}`);

    await a.step("le SA-11 à Deux");
    // (selected on her screens — the TSD's touch, the same act —, then given: no track named)
    await tool(a, "pcd", { action: "select", target: "SA-11 CUERS" });
    const s1 = await tool<string>(a, "fleet", { action: "assign", member: "wng:2" });
    console.log(`  ${JSON.stringify(s1)}`);
    const deux = await a.js<{
      mode: string;
      target: string;
    }>(`(() => { const w = __bh.camera.wing.list.find((x) => x.k === 2), W = __bh.camera.combat.world;
      return { mode: w.mode, target: W.target(w.target)?.name ?? "" }; })()`);
    expect(deux.mode).toBe("attack");
    expect(deux.target).toBe("SA-11 CUERS");
    // (its time on target planned at once — W14e: its bomb run timed from now; the others slotted after it later)
    console.log(`  ${JSON.stringify(await tool<string>(a, "fleet", { action: "tot" }))}`);
    await a.stepDone(`Deux : ${deux.mode} sur ${deux.target}`);

    await a.step("un canon à Ben");
    const s2 = await tool<string>(a, "fleet", { action: "assign", member: `net:${ben}`, track: "AAA WEST" });
    console.log(`  ${JSON.stringify(s2)}`);
    await b.waitFor(`__bh.camera.assignedToMe?.name === "AAA WEST"`, 15_000);
    const bt = await b.js<{ by: string; sel: string | null }>(
      `(() => { const c = __bh.camera; return { by: c.assignedToMe.by, sel: c.pictureSelected ? c.picture.byId.get(c.pictureSelected)?.name ?? null : null }; })()`,
    );
    console.log(`  Ben: tasked by ${bt.by}, selected ${bt.sel}`);
    expect(bt.by).toBe("Ana");
    expect(bt.sel).toBe("AAA WEST");
    await Bun.sleep(600);
    await pcdShot(b, "b1-ben-team-tasked");
    await shot(b, "b1-ben-cockpit");
    await a.stepDone(`Ben : cible ${bt.sel}, de ${bt.by}`);

    await a.step("le SPI d'Ana : l'EOTS de Ben dessus");
    // (W14f — Ana's EOTS on the tower, her SPI shared; Ben's EOTS slaved to it — each looks with its own sensor)
    const tw = await a.js<{ lat: number; lon: number }>(
      `(() => { const T = __bh.camera.picture.tracks.find((t) => t.name === "TOWER"); return { lat: T.lat, lon: T.lon }; })()`,
    );
    await tool(a, "pcd", { action: "eots", mode: "point", lat: tw.lat, lon: tw.lon });
    console.log(`  Ana: ${JSON.stringify(await tool<string>(a, "pcd", { action: "spi_share" }))}`);
    await b.waitFor(`!!__bh.camera.spiLast()`, 10_000);
    await b.js(`(() => { const p = __bh.pcd.pcd; p.pages = ["EOTS", "EOTS", "TSD", "FCR"]; p.halves = ["full", "split"]; return 1; })()`);
    console.log(`  Ben: ${JSON.stringify(await tool<string>(b, "pcd", { action: "spi_slave" }))}`);
    const bp = await b.js<{ d: number; jdam: boolean }>(`(() => { const P = __bh.pcd.pcd.eots.point, D = Math.PI / 180, R = 6371008.8;
      return { d: Math.hypot((P.lat - ${tw.lat}) * D * R, (P.lon - ${tw.lon}) * D * R * Math.cos(P.lat * D)), jdam: !!__bh.camera.eotsPoint }; })()`);
    console.log(`  Ben's EOTS point ${bp.d.toFixed(1)} m from the tower; his JDAM's aim set: ${bp.jdam}`);
    expect(bp.d).toBeLessThan(5);
    expect(bp.jdam).toBeTrue();
    await b.waitFor(`__bh.renderer.eotsLive === true`, 30_000);
    await Bun.sleep(1500);
    await pcdShot(b, "b2-ben-eots-spi");
    await shot(b, "b2-ben-cockpit-spi");
    await a.stepDone(`l'EOTS de Ben à ${bp.d.toFixed(1)} m du SPI d'Ana`);

    await a.step("AUTO : le reste réparti");
    expect(await tool<string>(a, "pcd", { action: "key", page: "TEAM", key: "AUTO" })).toBeTruthy();
    const t2 = await tool<{ name: string; target: { name: string } | null }[]>(a, "fleet", { action: "team" });
    console.log(`  after AUTO: ${JSON.stringify(t2.map((m) => [m.name, m.target?.name ?? null]))}`);
    expect(t2.every((m) => m.target)).toBeTrue();
    await Bun.sleep(600);
    await pcdShot(a, "a1-ana-team-tsd");
    await a.stepDone(t2.map((m) => `${m.name} → ${m.target?.name}`).join(", "));

    await a.step("la carte tactique : clic, fiche, → Trois");
    // (Sam: « la carte tactique aussi doit proposer les mêmes choses »: a real click on a track there — the one selection —, its card, a
    // member's button)
    await a.waitFor(`!!document.querySelector("[data-testid=jetmap]")?.getBoundingClientRect().width`, 20_000);
    await a.js(`(() => { const m = __bh.flight.hud.tacMap; m.range = 4; return 1; })()`);
    await a.waitFor(`__bh.flight.hud.tacMap.hitsNow().some((h) => __bh.camera.picture.byId.get(h.id)?.name === "AAA EAST")`, 15_000);
    const h = await a.js<{ x: number; y: number }>(
      `__bh.flight.hud.tacMap.hitsNow().find((h) => __bh.camera.picture.byId.get(h.id)?.name === "AAA EAST")`,
    );
    const mb = await a.js<{ x: number; y: number }>(
      `(() => { const r = document.querySelector("[data-testid=jetmap] canvas").getBoundingClientRect(); return { x: r.left, y: r.top }; })()`,
    );
    await a.mouse("move", mb.x + h.x, mb.y + h.y);
    await a.mouse("down", mb.x + h.x, mb.y + h.y);
    await a.mouse("up", mb.x + h.x, mb.y + h.y);
    await a.waitFor(
      `!document.querySelector("[data-testid=jm-card]").hidden && !!document.querySelector('[data-testid="jm-assign-wng:3"]')`,
      5000,
    );
    // (several under the click — the base's units on one another —: the gun picked on the card)
    const id = await a.js<string>(`__bh.camera.picture.tracks.find((t) => t.name === "AAA EAST").id`);
    if (!(await a.js<boolean>(`document.querySelector("[data-testid=jm-card] .jm-card-code").textContent.startsWith("AAA EAST")`)))
      await a.click(`[data-testid="jm-pick-${id}"]`);
    const card = await a.js<string>(`document.querySelector("[data-testid=jm-card]").textContent`);
    console.log(`  the track's card: ${card.slice(0, 200)}`);
    expect(card.startsWith("AAA EAST")).toBeTrue();
    await shot(a, "a1b-carte-fiche");
    await a.click(`[data-testid="jm-assign-wng:3"]`);
    await a.waitFor(`__bh.camera.teamMembers().find((m) => m.id === "wng:3")?.target?.name === "AAA EAST"`, 5000);
    await a.stepDone("AAA EAST → Trois depuis la carte tactique");

    await a.step("le TOT : un temps sur cible commun");
    // (W14e — the team's time on target: each member its slot, the AI F-35s' speed set to be over their targets then)
    const tot = await tool<string>(a, "fleet", { action: "tot" });
    console.log(`  ${JSON.stringify(tot)}`);
    await a.waitFor(`(__bh.pcd.pcd.pcdData?.team ?? []).filter((m) => m.slot != null).length === 3`, 3000);
    const slots = await a.js<{ id: string; slot: number | null; eta: number | null }[]>(
      `(__bh.pcd.pcd.pcdData?.team ?? []).map((m) => ({ id: m.id, slot: m.slot, eta: m.eta }))`,
    );
    console.log(`  slots: ${JSON.stringify(slots.map((x) => [x.id, Math.round(x.slot ?? -1), Math.round(x.eta ?? -1)]))}`);
    expect(slots.filter((x) => x.slot !== null).length).toBe(3);
    await Bun.sleep(600);
    await pcdShot(a, "a1c-ana-team-tot");
    await a.stepDone(String(tot));

    await a.step("la passe de Deux");
    // (Deux back on the SA-11 — AUTO may have moved it —; its bomb, then the site hit: waited on, its distance said)
    await tool(a, "fleet", { action: "assign", member: "wng:2", track: "SA-11 CUERS" });
    const far = `(() => { const c = __bh.camera, T = c.picture.tracks.find((x) => x.name === "SA-11 CUERS"), g = c.teamMembers().find((m) => m.id === "wng:2");
      return T && g?.r ? Math.round(Math.hypot(g.r[0] - T.rt[0], g.r[1] - T.rt[1])) : -1; })()`;
    let released = false;
    for (let s = 0; s < 120 && !released; s += 2.5) {
      released = await a.js<boolean>(
        `__bh.camera.combat.world.bombs.some((b) => b.from === "wng:2") || (__bh.camera.wing.list.find((x) => x.k === 2).bombs ?? 2) < 2`,
      );
      if (!released) {
        console.log(`  ${s} s: Deux ${await a.js<number>(far)} m from the SA-11, no bomb yet`);
        await Bun.sleep(2500);
      }
    }
    expect(released).toBeTrue();
    await shot(a, "a2-ana-deux-bombe");
    await a.waitFor(
      `(() => { const W = __bh.camera.combat.world, q = W.targets.find((x) => x.name === "SA-11 CUERS"); return !q.alive || W.craters.some((k) => Math.hypot(k.p[0] - q.p[0], k.p[1] - q.p[1]) < 80); })()`,
      90_000,
    );
    // (its bomb's burst against its slot: the TOT met within 25 s)
    const late = await a.js<number | null>(
      `(() => { const c = __bh.camera, w = c.wing.list.find((x) => x.k === 2); return w.tot === undefined ? null : c.combat.world.t - w.tot; })()`,
    );
    console.log(`  Deux's burst against its slot: ${late === null ? "no slot" : `${late.toFixed(1)} s`}`);
    expect(late).not.toBeNull();
    expect(Math.abs(late!)).toBeLessThan(25);
    const hit = await a.js<{
      alive: boolean;
      miss: number | null;
    }>(`(() => { const W = __bh.camera.combat.world, q = W.targets.find((x) => x.name === "SA-11 CUERS");
      const k = W.craters.map((c) => Math.hypot(c.p[0] - q.p[0], c.p[1] - q.p[1])).sort((x, y) => x - y)[0]; return { alive: q.alive, miss: k ?? null }; })()`);
    console.log(`  the SA-11: ${hit.alive ? "standing" : "destroyed"}, nearest crater ${hit.miss?.toFixed(0)} m`);
    await pcdShot(a, "a3-ana-apres");
    await a.stepDone(`SA-11 ${hit.alive ? "touché" : "détruit"}${hit.miss !== null ? `, cratère à ${hit.miss.toFixed(0)} m` : ""}`);
  }, 420_000);
});
