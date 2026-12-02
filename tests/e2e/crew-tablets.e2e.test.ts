import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { CrewFrame } from "./lib/crew";

// Several tablets, one cockpit (docs/PLAN-CREW-COCKPIT.md CK1 — Sam: « plusieurs tablettes », « une interface secondaire, voire tertiaire »).
// An F-35 over Toulon with two AI wingmen; three crew consoles join its room, each its post: weapons (WSO), navigator (NAV), flight lead
// (LEAD). Each shows its post's views and the flight's phase; the fight starts: each turns to its post's view for a fight by itself; the
// three send their orders at once — the radar's mode, a waypoint, the targets shared out — each carried out, none lost; one tablet
// reloaded comes back to its post and its view.
//
// Done when: three posts, three view sets; the fight's phase turns WSO and LEAD to the air picture and NAV to the map; the three orders
// done at the pilot's; the reloaded WSO back on its post's view. Duration: ~3 min (kerr-mini).

describe.skipIf(!E2E)("several crew tablets on one F-35, each its post", () => {
  let app: App;
  let code = "";
  const frames: Record<string, CrewFrame> = {};
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/crew-tablets";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  /** a console in its frame (left, top, size), joined as `name` at `station` */
  const open = async (id: string, name: string, station: string, x: number, y: number) => {
    const F = new CrewFrame(app, id);
    await app.js(`(() => { const f = document.createElement('iframe'); f.id = '${id}'; f.src = '/crew/';
      f.style.cssText = 'position:fixed;left:${x}px;top:${y}px;width:800px;height:500px;border:0;z-index:99999'; document.body.append(f); return 1; })()`);
    await app.waitFor(`!!${F.w("__crew")}`, 20_000);
    await F.js(`(document.getElementById('station').value = '${station}', __crew.join('${code}', '${name}'))`);
    await app.waitFor(F.w(`!!__crew.net.room && __crew.post().station === '${station}'`), 20_000);
    frames[station] = F;
    return F;
  };
  const viewsOf = (F: CrewFrame) => F.js<string[]>(`[...document.querySelectorAll('#views button[data-view]')].map((b) => b.dataset.view)`);

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false, wingmen: 2, f35Invulnerable: true, f35EnemyMissiles: false }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(`(() => { __bh.net.setName("Sam"); return 1; })()`);
    await app.js(`__bh.net.create("Cockpit")`);
    await app.waitFor(`!!__bh.net.net?.room`, 20_000);
    code = await app.js<string>(`__bh.net.net.room.code`);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("three posts, their views, the fight's phase, three orders at once, a tablet back after a reload", async () => {
    await app.scenario("Crew · trois tablettes sur un F-35 : armes, navigation, chef de patrouille");
    app.steps([
      "le F-35 en croisière, trois consoles",
      "le combat : chaque poste sa vue",
      "trois ordres en même temps",
      "une tablette rechargée",
    ]);

    await app.step("le F-35 en croisière, trois consoles");
    await app.js(`(() => { __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.game.flyAt(43.0, 6.1, 3000, 0, 230); const c = __bh.camera;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 0, spd: 230 });
      Object.assign(__bh.settings, { shipMount: "cockpit", shipLookPitch: -14 }); return 1; })()`);
    await open("crew-wso", "Ana", "weapons", 0, 0);
    await open("crew-nav", "Ben", "nav", 800, 0);
    await open("crew-lead", "Cal", "fleet", 0, 500);
    const sets: Record<string, string[]> = {};
    for (const [st, F] of Object.entries(frames)) {
      await app.waitFor(F.w(`__crew.post().phase !== null`), 15_000);
      sets[st] = await viewsOf(F);
      console.log(`  ${st}: ${JSON.stringify(await F.js(`__crew.post()`))} views ${sets[st]!.join(",")}`);
    }
    expect(sets.weapons![0]).toBe("air");
    expect(sets.nav![0]).toBe("plan");
    expect(sets.fleet![0]).toBe("command");
    expect(new Set(Object.values(sets).map((v) => v.join()))).toHaveProperty("size", 3);
    await shot("c1-trois-tablettes-croisiere");
    await app.stepDone("trois postes, trois jeux de vues");

    await app.step("le combat : chaque poste sa vue");
    await app.js(`(() => { __bh.game.fight("cuers-base"); return 1; })()`);
    await app.waitFor(`__bh.camera.combat?.status === "run"`, 30_000);
    await app.js(`(() => { const c = __bh.camera; for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: c.geoNow().track, spd: 230 }); __bh.settings.shipMount = "cockpit"; return 1; })()`);
    for (const st of Object.keys(frames)) await app.waitFor(frames[st]!.w(`__crew.post().phase === 'combat'`), 20_000);
    const want = { weapons: "air", nav: "map", fleet: "air" } as Record<string, string>;
    for (const [st, F] of Object.entries(frames)) {
      await app.waitFor(F.w(`__crew.views.view === '${want[st]}'`), 5000);
      console.log(
        `  ${st} in the fight: ${await F.js<string>(`__crew.views.view`)} — ${await F.js<string>(`document.getElementById('profile-badge').textContent`)}`,
      );
    }
    await shot("c2-trois-tablettes-combat");
    await app.stepDone("WSO et LEAD sur l'image aérienne, NAV sur la carte");

    await app.step("trois ordres en même temps");
    const send = (F: CrewFrame, name: string, args: Record<string, unknown>) =>
      F.js<{ ok: boolean; note?: string }>(
        `__crew.actions.send('tool.run', { name: '${name}', args: ${JSON.stringify(JSON.stringify(args))} })`,
      );
    const [a, b, c] = await Promise.all([
      send(frames.weapons!, "weapons", { action: "radar", mode: "STT" }),
      send(frames.nav!, "flight_plan", { action: "add", query: "LFTH" }),
      send(frames.fleet!, "fleet", { action: "assign_auto" }),
    ]);
    console.log(`  WSO ${JSON.stringify(a)} · NAV ${JSON.stringify(b)} · LEAD ${JSON.stringify(c)}`);
    const at = await app.js<{ radar: string; route: string[]; tasked: number }>(`(() => { const c = __bh.camera;
      return { radar: c.radar.mode, route: c.nav.route.wps.map((w) => w.name), tasked: c.teamMembers().filter((m) => m.target).length }; })()`);
    console.log(`  at the pilot's: ${JSON.stringify(at)}`);
    expect(a.ok && b.ok && c.ok).toBeTrue();
    // (each its own answer — run one at a time at the pilot's: the NAV's no longer the LEAD's words)
    expect(JSON.stringify(b)).not.toContain("assign_auto");
    expect(JSON.stringify(a)).not.toContain("assign_auto");
    expect(at.route).toContain("LFTH");
    expect(at.tasked).toBeGreaterThanOrEqual(2);
    await app.stepDone(`radar ${at.radar}, route ${at.route.join(" ")}, ${at.tasked} cibles données`);

    await app.step("une tablette rechargée");
    // (the WSO's tablet chose the radar meanwhile, then lost: reloaded, it comes back on its post and that view)
    await frames.weapons!.js(`__crew.setView('radar')`);
    await app.js(`(() => { document.getElementById('crew-wso').remove(); return 1; })()`);
    await open("crew-wso", "Ana", "weapons", 0, 0);
    await app.waitFor(frames.weapons!.w(`__crew.views.view === 'radar'`), 10_000);
    console.log(
      `  WSO back: ${JSON.stringify(await frames.weapons!.js(`__crew.post()`))}, view ${await frames.weapons!.js<string>(`__crew.views.view`)}`,
    );
    await shot("c3-wso-revenue");
    await app.stepDone("WSO revenue sur son poste et sa vue");
  }, 360_000);
});
