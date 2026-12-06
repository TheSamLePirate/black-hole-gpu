import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type Shot } from "../../tests/e2e/lib/director";
import { HELD_JS } from "../../tests/e2e/lib/held";

// The films' camera work (docs/PLAN-GUERRE-AAA.md — Sam, 1 Dec 2026: « la visée, des zooms animés, des plans avec plusieurs avions, que chaque
// vue soit cohérente, des vues cockpit F-35 où on voit les instruments, la visée, le HUD — AAA »): an F-35 off Toulon with two wingmen and
// an A320; each kind of shot played by the director (tests/e2e/lib/director.ts) and checked — the whole flight framed together by the game's
// « group » view (camera/subjectcam.ts) while the lens pushes in; the pilot and the A320 in one shot; the A320 from the F-35's cockpit, the
// look locked on it, zoomed; the cockpit with its HUD and instruments; a fly-by; then the A320 taken over and its cuts. Each framed shot's
// craft in the picture 1.5 s after its cut (camera.inView), the HUD in the cockpit's shots, the frame clean (no interface) otherwise.
//
// Done when: every checked shot framed (its craft within the picture, ahead of the eye); the cockpit shots show the HUD's canvas, the
// others hide it; the fleet drawn in the free camera's shots (`renderer.combatOthers`); the film made, its cuts in raster, at least 90 % of its checked cuts framed.
// Duration: about 3 min (kerr-mini, filmed).

describe.skipIf(!E2E)("the films' shots: groups, zooms, the cockpit's HUD, each framed", () => {
  let app: App;
  let cine: Director;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-cinema";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  const hold = async (seconds: number, label: string) => {
    const end = Date.now() + seconds * 1000;
    while (Date.now() < end) {
      await Bun.sleep(500);
      await app.progress(`${label} : ${Math.round(seconds - (end - Date.now()) / 1000)} / ${seconds} s`);
    }
  };
  const hudShown = () =>
    app.js<boolean>(
      `(() => { const h = document.querySelector("canvas.fl-hud"); return !!h && getComputedStyle(h).visibility !== "hidden" && h.offsetWidth > 0; })()`,
    );
  /** a shot played, 2.5 s for its lens and framing, its framing measured, its picture kept */
  const take = async (name: string, s: Shot) => {
    await cine.play(s);
    await hold(2.5, s.label);
    const ids = s.kind === "group" ? s.targets : s.kind === "look" || s.kind === "subject" ? [s.target] : [];
    const framed = ids.length ? await cine.framed(ids) : null;
    const hud = await hudShown();
    const dbg = await app.js(
      `(() => { const vc = __bh.camera.viewController(); return { view: vc.s.subjectView, target: vc.s.target, spect: __bh.camera.spectating, fov: vc.s.fov, g: vc.subject.gInfo ?? null, seen: __bh.camera.inView(${JSON.stringify(["self", ...ids])}) }; })()`,
    );
    console.log(`    ${JSON.stringify(dbg)}`);
    // (in the picture is not drawn: the free camera once drew none of the fleet — 1 Dec 2026 — so the craft drawn are counted too:
    // the renderer's others, the flown craft apart)
    const drawn = await app.js<number>(`__bh.renderer.combatOthers?.length ?? 0`);
    console.log(`  ${name}: ${s.label} — framed ${framed}, HUD ${hud}, others drawn ${drawn}`);
    await shot(name);
    return { framed, hud, drawn };
  };

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, damage: false, weather: "fair", wind: 0, sound: false, wingmen: 0, formShape: "diamond", formSpacing: "normal" }); __bh.game.setDate("2026-07-10T10:00:00Z"); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    cine = new Director(app, {
      filmDir: process.env.E2E_FILM ?? "remote-results/films/war-cinema",
      span: 200,
      log: (t) => console.log(`  ${t}`),
    });
  }, 240_000);
  afterAll(async () => {
    const f = await cine?.stop().catch(() => null);
    if (f) console.log(`  the film: ${f}`);
    app?.close();
    stopServer();
  });

  test("each kind of shot framed and dressed as it should", async () => {
    await app.scenario("Toulon, 3 000 m · F-35 + 2 ailiers + A320 · les plans");
    app.steps([
      "la flotte en place",
      "groupe et zoom",
      "deux ensemble",
      "regard cockpit zoomé",
      "cockpit et HUD",
      "incarnation et ses plans",
    ]);
    await app.step("la flotte en place");
    await app.js(`(() => { __bh.game.flyAt(42.9, 6.0, 3000, 90, 170); const c = __bh.camera;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: Math.PI / 2, spd: 170 });
      __bh.settings.wingmen = 2; c.fleetAdd("a320"); return 1; })()`);
    await app.waitFor(`__bh.camera.wing?.list.length === 3`, 15_000);
    await app.waitFor(`__bh.camera.wing.list.every((w) => w.dist < 80)`, 120_000);
    const ks = await app.js<{ k: number; liner: boolean }[]>(
      `__bh.camera.wing.list.map((w) => ({ k: w.k, liner: !!w.airliner || w.jet?.prof?.ab === false }))`,
    );
    const liner = ks.find((w) => w.liner) ?? ks[ks.length - 1]!;
    const L = `wing:${liner.k}`;
    cine.members = ks.map((w) => `wing:${w.k}`);
    console.log(`  the flight: ${cine.members.join(", ")} — the A320 ${L}`);
    await app.settled(90_000);
    await cine.record();
    await app.stepDone("F-35, Deux, Trois, l'A320 en place");

    await app.step("groupe et zoom");
    const g = await take("c1-group-pushin", {
      kind: "group",
      targets: ["self", ...cine.members],
      yaw: 160,
      pitch: 14,
      fov: 34,
      from: 60,
      hold: 9,
      label: "the whole flight, the lens pushed in",
    });
    expect(g.framed).toBeTrue();
    expect(g.drawn).toBeGreaterThanOrEqual(3);
    expect(g.hud).toBeFalse();
    await app.stepDone(`cadré ${g.framed}`);

    await app.step("deux ensemble");
    const two = await take("c2-two-shot", {
      kind: "group",
      targets: ["self", L],
      yaw: 120,
      pitch: 10,
      fov: 30,
      from: 45,
      hold: 8,
      label: "the pilot and the A320",
    });
    expect(two.framed).toBeTrue();
    expect(two.drawn).toBeGreaterThanOrEqual(1);
    await app.stepDone(`cadré ${two.framed}`);

    await app.step("regard cockpit zoomé");
    const look = await take("c3-look-a320", {
      kind: "look",
      target: L,
      fov: 24,
      from: 45,
      hold: 6,
      label: "the A320 from the F-35's cockpit, zoomed",
    });
    expect(look.framed).toBeTrue();
    expect(look.hud).toBeTrue();
    await app.stepDone(`cadré ${look.framed}, HUD ${look.hud}`);

    await app.step("cockpit et HUD");
    const ck = await take("c4-cockpit-hud", {
      kind: "cockpit",
      yaw: 0,
      pitch: -9,
      fov: 62,
      hold: 6,
      label: "the cockpit — the HUD, the instruments",
    });
    expect(ck.hud).toBeTrue();
    const fly = await take("c5-flyby", { kind: "own", mount: "director", cine: "pass", hold: 8, label: "director: fly-by" });
    expect(fly.hud).toBeFalse();
    await app.stepDone(`HUD ${ck.hud}`);

    await app.step("incarnation et ses plans");
    await cine.aboard();
    expect(await app.js<string | null>(`__bh.camera.possess(${liner.k})`)).toBeNull();
    await app.waitFor(`__bh.fleet.active === "a320"`, 10_000);
    await app.js(HELD_JS);
    await cine.cue({ kind: "takeover", left: L });
    for (let i = 0; i < 24; i++) {
      await Bun.sleep(1000);
      await cine.tick();
    }
    const after = await take("c6-taken-and-left", {
      kind: "group",
      targets: ["self", L],
      yaw: 135,
      pitch: 12,
      fov: 32,
      from: 50,
      hold: 7,
      label: "the A320 taken and the F-35 left",
    });
    expect(after.framed).toBeTrue();
    expect(after.drawn).toBeGreaterThanOrEqual(1);
    // (the airliner's seat: its own panel, not the fighter's HUD)
    expect(await app.js<boolean>(`document.body.classList.contains("film-cockpit") && __bh.fleet.active !== "f35"`)).toBeFalse();
    const checked = cine.cuts.filter((c) => typeof c.framed === "boolean");
    const ok = checked.filter((c) => c.framed).length;
    console.log(
      `  the film's checked cuts: ${ok}/${checked.length} framed; pipelines ${[...new Set(cine.cuts.map((c) => c.pipeline))].join(", ")}`,
    );
    expect(checked.length === 0 || ok / checked.length >= 0.9).toBeTrue();
    expect(cine.cuts.every((c) => c.pipeline === null || c.pipeline === "raster")).toBeTrue();
    await app.stepDone(`${ok}/${checked.length} plans cadrés`);
  }, 480_000);
});
