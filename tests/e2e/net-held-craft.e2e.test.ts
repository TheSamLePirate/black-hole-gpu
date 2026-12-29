import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { ourGroundPose } from "../../src/game/place";
import { setGroundRelief } from "../../src/system/our-surface";
import { App, E2E, stopServer } from "./lib/app";
import { CrewFrame } from "./lib/crew";
import { type Peer, simPeer } from "./lib/peer";

// Our other craft held while another player is followed (docs/PLAN-RESEAU-APPAREILS.md §5, A7c), one page: Ben follows Ana, who stands in an A320 at
// Marseille-Provence (lib/peer.ts), and leaves an H145 in the air, a drone, a Ranger in orbit, then an F-35 with two wingmen and a mission, then the
// same from which he ejects. Each time: it goes on as it was, she hears its kind, none of our screens over her cockpit, what waited is there at our
// return, no landing of hers reported as ours. Through `__bh.net` (`follow`, `held`, `takeBack`), what TARS calls. The pictures (NET_HELD_CRAFT_OUT,
// remote-results/net-held-craft) are to be looked at. Duration: ~4 min.

const OUT = process.env.NET_HELD_CRAFT_OUT ?? "remote-results/net-held-craft";
const FIELD = { lat: 43.4393, lon: 5.2145, h: 70 };
const SEA = { lat: 43.12, lon: 5.4 };
type V3 = [number, number, number];

describe.skipIf(!E2E)("our helicopter, our drone, our Ranger, our mission, our canopy: held while another player is followed", () => {
  let b: App;
  let ana: Peer;
  const heard: Record<string, unknown>[] = [];
  const shot = (name: string) => b.snap(`${OUT}/${name}.png`);
  const settled = () => b.settled(45_000).catch((e) => console.log("  ", String(e).slice(0, 200)));
  const his = () =>
    b.js<{ p: V3; agl: number; alt: number; gs: number; t: number }>(
      `(() => { const read = (c) => { const g = c.geoNow(), o = c.netOwn() ?? c.netOwnState(); return { p: o.p, agl: o.h ?? NaN, alt: g?.alt ?? NaN, gs: g?.gs ?? NaN,
        t: performance.now() / 1000 }; }; return __bh.net.session.held.run(read) ?? read(__bh.camera); })()`,
    );
  const held = () =>
    b.js<{ craft: string; how: string; asked: object; danger: { said: string } | null; lost: string | null }>(`__bh.net.held()`);
  const cards = () =>
    b.js<string[]>(
      `[...document.querySelectorAll('[data-testid="mission-debrief"], [data-testid="instructor-debrief"], .craft-lost, .rw-root, [data-testid="flight-report"]')]
        .filter((e) => !e.hidden && e.getClientRects().length).map((e) => e.dataset.testid || e.className)`,
    );
  const slot = () => b.js<number>("__bh.net.net.room.slot");
  const kindSeen = async () => ana.net.remotes.track(await slot())?.samples.at(-1)?.kind;
  /** `s` seconds elsewhere; what came of ours */
  const away = async (name: string, s: number) => {
    const from = await his();
    const kind = await kindSeen();
    heard.length = 0;
    await b.js(`__bh.net.follow(${ana.slot})`);
    await b.waitFor(`!!__bh.net.session.held.c && __bh.camera.followsOther && __bh.fleet.active === "a320"`, 30_000);
    const H = await held();
    console.log(`  ${name}: ${JSON.stringify(H)}`);
    await settled();
    await shot(`${name}-1-pendant`);
    await Bun.sleep(s * 1000);
    const at = await his();
    expect(await kindSeen()).toBe(kind!);
    expect(await cards()).toEqual([]);
    await shot(`${name}-1c-apres`);
    // (hers to leave, not ours)
    expect(
      await b.js<boolean>(
        `[...document.querySelectorAll("button")].some((x) => /⇧K —/.test(x.textContent) && x.getClientRects().length > 0)`,
      ),
    ).toBe(false);
    return { H, from, at, gone: Math.hypot(...at.p.map((x, k) => x - from.p[k]!)) };
  };
  const back = async (name: string, kind: string, says = /yours again/) => {
    const before = await his();
    const said = await b.js<string>(`__bh.net.takeBack()`);
    expect(said).toMatch(says);
    await b.waitFor(`!__bh.net.session.held.c && !__bh.camera.followsOther && __bh.fleet.active === "${kind}"`, 10_000);
    const after = await his();
    await settled();
    await shot(`${name}-2-repris`);
    const jump = Math.hypot(...after.p.map((x, k) => x - before.p[k]!));
    console.log(`  ${name}: repris ${jump.toFixed(1)} m plus loin, ${(after.t - before.t).toFixed(2)} s après`);
    return { before, after, jump };
  };

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    b = await App.boot({ width: 1440, height: 810, tiles: true, hash: "scene=game:interstellar" });
    b.steps(["hélicoptère", "drone", "Ranger en orbite", "mission et équipiers", "console de l'équipage", "éjection"]);
    await b.waitFor("__bh.camera.piloting", 120_000);
    await b.js(`(() => { Object.assign(__bh.settings, { traffic: false, wind: 0, subtitles: false, vessel: "f35", f35InfiniteFuel: true });
      __bh.net.setName("Ben"); __bh.game.setDate("2026-06-21T09:00:00Z"); __bh.refresh(); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "f35" && !!__bh.renderer.ship.meshes.f35`, 90_000);
    setGroundRelief("earth", () => FIELD.h);
    const g = ourGroundPose("earth", FIELD.lat, FIELD.lon, 0);
    ana = await simPeer({ app: b, name: "Ana", vessel: "a320", at: { ...g, landed: g.landed }, place: (run) => void (run.s.wind = 0) });
    ana.net.on("event", ({ ev }) => void heard.push(ev as unknown as Record<string, unknown>));
    await b.js(`(() => { __bh.net.join("${ana.code}"); return 1; })()`);
    await b.waitFor(`__bh.net.net?.room?.code === "${ana.code}" && __bh.net.net.clock.synced`, 20_000);
    await b.waitFor(`!!__bh.net.session.ships.find((x) => x.slot === ${ana.slot})`, 20_000);
  }, 3_600_000);
  afterAll(() => {
    ana?.close();
    setGroundRelief("earth", null);
    b?.close();
    stopServer();
  });
  const flown = () =>
    b
      .js<string>(`document.querySelector('[data-testid="flight-report"]:not([hidden])')?.textContent ?? ""`)
      .then((x) => expect(x).toBe(""));

  test("an H145 over the sea: its heading, its height held; taken back where it is", async () => {
    await b.step("hélicoptère");
    await b.js(`(() => { __bh.settings.vessel = "h145"; __bh.refresh(); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "h145" && !!__bh.heli.state()`, 60_000);
    expect(await b.js<string | null>(`__bh.heli.air({ lat: ${SEA.lat}, lon: ${SEA.lon}, h: 300, hdg: 90, speed: 45 })`)).toBeNull();
    await Bun.sleep(1500);
    const { H, from, at, gone } = await away("h145", 15);
    expect([H.craft, H.how, H.lost]).toEqual(["H145", "auto", null]);
    expect(Math.abs((H.asked as { altM: number }).altM - from.alt)).toBeLessThan(15);
    expect(gone).toBeGreaterThan(400);
    expect(Math.abs(at.alt - from.alt)).toBeLessThan(60);
    expect((await back("h145", "h145")).jump).toBeLessThan(200);
    await flown();
  }, 200_000);

  test("a drone standing: it stays where it stands", async () => {
    await b.step("drone");
    await b.js(`(() => { __bh.game.parkAt("earth", ${FIELD.lat + 0.004}, ${FIELD.lon - 0.004}); return 1; })()`);
    await settled();
    for (const until = Date.now() + 60_000; ; await Bun.sleep(1500)) {
      const why = await b.js<string | null>(`__bh.drone.fly()`);
      if (!why) break;
      if (Date.now() > until) throw new Error(`no drone: ${why}`);
    }
    await b.waitFor(`__bh.fleet.active === "drone" && !!__bh.drone.state()`, 30_000);
    await Bun.sleep(2000);
    const { H, gone } = await away("drone", 8);
    expect([H.how, H.lost]).toEqual(["ground", null]);
    expect(gone).toBeLessThan(0.5);
    expect((await back("drone", "drone", /Back to your craft/)).jump).toBeLessThan(0.5);
    await flown();
  }, 200_000);

  test("a Ranger in orbit: along it, at its height", async () => {
    await b.step("Ranger en orbite");
    await b.js(`(() => { __bh.settings.vessel = "ranger"; __bh.refresh(); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "ranger"`, 60_000);
    await b.js(`(() => { __bh.game.orbit("earth", { altKm: 400, inc: 51.6, raan: 40, nu: 180 }); return 1; })()`);
    await Bun.sleep(2000);
    const { H, from, at, gone } = await away("ranger", 10);
    expect([H.how, H.lost]).toEqual(["orbit", null]);
    const v = gone / (at.t - from.t);
    console.log(`  ranger: ${v.toFixed(0)} m/s`);
    expect(v).toBeWithin(6500, 8200);
    const r = await back("ranger", "ranger", /Back to your craft/);
    expect(r.jump).toBeLessThan(8200 * (r.after.t - r.before.t) + 100);
    await flown();
  }, 200_000);

  test("an F-35, two wingmen, a mission led: heard by her; won meanwhile, its debrief at our return", async () => {
    await b.step("mission et équipiers");
    await b.js(`(() => { __bh.settings.vessel = "f35"; __bh.refresh(); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "f35"`, 60_000);
    await b.js(`(() => { __bh.game.flyAt(${SEA.lat}, ${SEA.lon}, 2500, 90, 220); __bh.settings.wingmen = 2; __bh.camera.gearDown = false;
      __bh.camera.pilot.throttle = 0.6; return 1; })()`);
    await b.waitFor(`__bh.camera.wing?.list.length === 2`, 20_000);
    const spec = {
      ...{ v: 1, id: "e2e-patrol", title: "Patrouille", brief: "", units: [] },
      start: { ...SEA, alt: 2500, hdg: 90, speed: 220 },
      objectives: [{ id: "far", kind: "reach", at: { lat: 48, lon: 12, radius: 2000 }, text: "Loin" }],
    };
    await b.js(`(() => { __bh.camera.missionStart(${JSON.stringify(spec)}, { lead: true }); return 1; })()`);
    await Bun.sleep(1000);
    const { H } = await away("mission", 12);
    expect(H.how).toBe("auto");
    const last = (k: string) => heard.filter((e) => e.kind === k).at(-1);
    expect((last("wng")?.w as { k: number }[] | undefined)?.map((x) => x.k)).toEqual([2, 3]);
    expect((last("msn")?.spec as { id: string } | undefined)?.id).toBe("e2e-patrol");
    expect(last("pos")?.t ?? "f35").toBe("f35");
    ana.net.event({ kind: "mst", st: { id: "e2e-patrol", state: { far: "done" }, status: "won" } } as never);
    await b.waitFor(`__bh.net.session.held.run((c) => c.missionLast?.status) === "won"`, 10_000);
    await Bun.sleep(500);
    await shot("mission-1b-gagnee");
    expect(await cards()).toEqual([]);
    await back("mission", "f35");
    expect(await cards()).toEqual(["mission-debrief"]);
    expect(await b.js<number>(`__bh.camera.wing?.list.length ?? 0`)).toBe(2);
    await b.press("Escape", "Escape");
    await b.waitFor(`!document.querySelector('[data-testid="mission-debrief"]')`, 5000);
    // (read and closed: not given back twice)
    await away("mission-lue", 2);
    await back("mission-lue", "f35");
    expect(await cards()).toEqual([]);
  }, 250_000);

  test("a crew's console on his F-35: its figures go on while he looks at her, and it says who flies", async () => {
    await b.step("console de l'équipage");
    await b.js(`(() => { __bh.camera.pilot.throttle = 0.6; __bh.camera.apSet({ ap: true, athr: true }); return 1; })()`);
    const crew = new CrewFrame(b);
    await crew.open(ana.code, "Zoé", { w: 1100, h: 760 });
    await b.waitFor(crew.w(`__crew.net.room?.members.length === 3`), 20_000);
    await crew.js(`((__crew.model.selected = ${await slot()}), 1)`);
    const says = () => crew.js<string>(`document.querySelector("#freshness").textContent`);
    const figures = () =>
      crew.js<{ t: number; alt: number; speed: number; craft: string; held: boolean } | null>(
        `((s) => s && ({ t: s.t, alt: s.metrics.alt, speed: s.metrics.speed, craft: s.craft?.id, held: !!s.held }))(__crew.model.own()?.snapshot)`,
      );
    await b.waitFor(crew.w(`!!__crew.model.own()?.snapshot`), 20_000);
    const before = (await figures())!;
    expect(before).toMatchObject({ craft: "f35", held: false });
    await b.js(`__bh.net.follow(${ana.slot})`);
    await b.waitFor(`!!__bh.net.session.held.c && __bh.fleet.active === "a320"`, 30_000);
    await b.waitFor(crew.w(`!!__crew.model.own()?.snapshot?.held`), 10_000);
    await Bun.sleep(3000);
    const [now, at] = [(await figures())!, await his()];
    console.log(`  la console : ${JSON.stringify(now)} ; lui : ${at.alt.toFixed(0)} m, ${at.gs.toFixed(0)} m/s ; « ${await says()} »`);
    expect(now.craft).toBe("f35");
    expect(now.t).toBeGreaterThan(before.t + 2);
    expect(Math.abs(now.alt - at.alt)).toBeLessThan(40);
    expect(await says()).toMatch(/autopilot|pilote automatique/);
    await shot("console-1-pendant");
    await b.js(`__bh.net.takeBack()`);
    await b.waitFor(crew.w(`__crew.model.own()?.snapshot && !__crew.model.own().snapshot.held`), 10_000);
    await Bun.sleep(1200);
    expect(await says()).not.toMatch(/autopilot|pilote automatique/);
    await b.js(`(() => { document.querySelector("#crew-frame").remove(); return 1; })()`);
  }, 120_000);

  test("ejected, then elsewhere: he comes down, seen by her; the fleet's wheel at our return", async () => {
    await b.step("éjection");
    await b.js(
      `(() => { __bh.game.flyAt(${SEA.lat}, ${SEA.lon}, 250, 90, 150); __bh.camera.apSet({ ap: true, athr: true }); return 1; })()`,
    );
    await Bun.sleep(1000);
    expect(await b.js<string | null>(`__bh.camera.eject()`)).toBeNull();
    await b.waitFor(`!!__bh.camera.ejection?.onPilot`, 15_000);
    await Bun.sleep(1500);
    await shot("ejection-0-avant");
    const { H } = await away("ejection", 4);
    expect(H.how).toBe("ejected");
    expect(((heard.filter((e) => e.kind === "wng").at(-1)?.w ?? []) as { t?: string }[]).map((x) => x.t)).toContain("ejc");
    await b.waitFor(`!!__bh.net.session.held.run((c) => c.ejection?.offered)`, 60_000);
    await Bun.sleep(500);
    expect(await cards()).toEqual([]);
    await back("ejection", "f35", /Back to your pilot/);
    const up = await cards();
    console.log(`  au retour : ${up.join(", ")}`);
    expect(up).toEqual(["wheel"]);
    // (nobody in his jet to warn, no jet to fight with)
    expect(await b.js<boolean>(`!/PULL UP|TERRAIN|COLLISION|REMONTEZ|RELIEF DEVANT/.test(document.body.innerText)`)).toBe(true);
    expect(await b.js<boolean>(`!!__bh.net.match.freeFight`)).toBe(false);
    expect(await b.js<boolean>(`!!__bh.camera.ejection?.onPilot && !!__bh.camera.spectating`)).toBe(true);
    expect(ana.errors).toEqual([]);
    expect(b.cdp.errors).toEqual([]);
  }, 300_000);
});
