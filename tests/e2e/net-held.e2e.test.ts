import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { ourGroundPose } from "../../src/game/place";
import { heliApi } from "../../src/heli/api";
import { setGroundRelief } from "../../src/system/our-surface";
import { M_SECONDS } from "../../src/units";
import { App, E2E, stopServer } from "./lib/app";
import { type Peer, simPeer } from "./lib/peer";

// Our own craft flown on by its autopilot while another player is followed (docs/PLAN-RESEAU-APPAREILS.md §5): one page, Ben's F-35 in the air off
// Marseille, heading for the Sainte-Baume (1 148 m) lower than its crest; Ana, flown in Bun (lib/peer.ts), in an H145 over the sea. He looks at her
// for a minute and a half: his F-35 flies on — she sees it move, at its speed, « ap » told —, over the ridge, its orders refused with the reason,
// what the game would save his F-35. ⇧K: back in it where she sees it, its holds on, no report of a landing, no copy of hers. ⌫ the same way: all off.
// The pictures (NET_HELD_OUT, remote-results/net-held) are to be looked at; the step's cost is said, not judged. Duration: ~3 min.

const OUT = process.env.NET_HELD_OUT ?? "remote-results/net-held";
const SEA = { lat: 43.12, lon: 5.4 };
type V3 = [number, number, number];

describe.skipIf(!E2E)("our craft held by its autopilot while another player is followed", () => {
  let b: App;
  let ana: Peer;
  const shot = (name: string) => b.snap(`${OUT}/${name}.png`);
  const settled = () => b.settled(60_000).catch((e) => console.log("  ", String(e).slice(0, 200)));
  /** his craft as his page has it, whoever flies it: its place [m, the Earth's], when [s], its height over the ground, over the sea, its holds */
  const his = () =>
    b.js<{
      p: V3;
      t: number;
      agl: number;
      alt: number;
      gs: number;
      hold: { alt: number | null; hdg: number | null; spd: number | null };
      held: boolean;
    }>(
      `(() => { const H = __bh.net.session.held; const read = (c) => { const g = c.geoNow(), o = c.netOwn(), m = c.jetModes;
        return { p: o.p, t: c.nowTime() * ${M_SECONDS}, agl: o.h, alt: g.alt, gs: g.gs, hold: { alt: m.alt, hdg: m.hdg, spd: m.spd } }; };
        return { ...(H.run(read) ?? read(__bh.camera)), held: !!H.c }; })()`,
    );
  /** the flight's steps as the page times them: [section, mean, worst ms] */
  const costs = () =>
    b.js<string>(
      `JSON.stringify((__bh.game.perf().cpu ?? []).filter((x) => /held|flight \\(/.test(x.section)).map((x) => [x.section, x.ms, x.worst]))`,
    );
  const slot = () => b.js<number>("__bh.net.net.room.slot");
  /** where she sees it now */
  const seen = (s: number) => ana.net.remotes.track(s)?.samples.at(-1);
  const follow = async () => {
    await b.js(`(() => { __bh.net.session.setFollow(${ana.slot}); return 1; })()`);
    await b.waitFor(`!!__bh.net.session.held.c && __bh.camera.followsOther && __bh.fleet.active === "h145"`, 30_000);
  };

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    b = await App.boot({ width: 1440, height: 810, tiles: true, hash: "scene=game:interstellar" });
    b.steps(["en vol vers la Sainte-Baume", "il la suit", "au-dessus de la crête", "⇧K : reprendre", "⌫ : tout couper"]);
    await b.waitFor("__bh.camera.piloting", 120_000);
    await b.js(`(() => { Object.assign(__bh.settings, { traffic: false, wind: 0, subtitles: false, vessel: "f35", f35InfiniteFuel: true });
      __bh.net.setName("Ben"); __bh.game.setDate("2026-06-21T09:00:00Z"); __bh.refresh(); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "f35" && !!__bh.renderer.ship.meshes.f35`, 90_000);
    setGroundRelief("earth", () => 49);
    const g = ourGroundPose("earth", SEA.lat, SEA.lon, 0);
    ana = await simPeer({
      ...{ app: b, name: "Ana", vessel: "f35", at: { ...g, landed: g.landed } },
      place: (run) => {
        run.s.wind = 0;
        const her = heliApi(run.c);
        run.fly(0.1);
        const why = her.fly("h145");
        if (why) throw new Error(why);
        her.air({ ...SEA, h: 300, hdg: 90, speed: 30 });
        run.c.heliAp({ hdg: 90, ias: 30, alt: 250 });
      },
    });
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

  test("ninety seconds elsewhere: his F-35 flies on, over the ridge, seen by her", async () => {
    await b.step("en vol vers la Sainte-Baume");
    // (twenty kilometres before the crest, over the land's edge; the ground there loaded, then placed again)
    const place = `__bh.game.flyAt(43.225, 5.52, 700, 62, 210)`;
    await b.js(`(() => { ${place}; return 1; })()`);
    await settled();
    await b.js(`(() => { ${place}; __bh.camera.gearDown = false; __bh.camera.pilot.throttle = 0.6; return 1; })()`);
    await Bun.sleep(1500);
    const from = await his();
    await Bun.sleep(4000);
    const before = await costs();
    await shot("1-avant");
    await b.step("il la suit");
    await follow();
    const line = await b.js<string>(`[...document.querySelectorAll("[class*=toast]")].map((x) => x.textContent).join(" | ")`);
    console.log(`  « ${line} »`);
    const s = await slot();
    await settled();
    await shot("2-il-la-suit");
    // an order to his craft: refused, said why
    await b.press("KeyG", "g");
    const refused = await b.js<string>(`__bh.net.session.heldRefusal()`);
    expect(refused).toMatch(/⇧K/);
    expect((await his()).held).toBe(true);
    // what the game would save now: his F-35
    expect(await b.js<string>(`__bh.game.snapshot("e2e").fleet.active`)).toBe("f35");
    await b.step("au-dessus de la crête");
    let least = Infinity,
      top = 0,
      last = await his();
    const kinds = new Set<number>();
    for (let k = 0; k < 45; k++) {
      await Bun.sleep(2000);
      const n = await his();
      const d = Math.hypot(...n.p.map((x, i) => x - last.p[i]!));
      const v = d / Math.max(n.t - last.t, 0.1);
      expect(v).toBeGreaterThan(80);
      expect(v).toBeLessThan(420);
      least = Math.min(least, n.agl);
      top = Math.max(top, n.alt);
      const S = seen(s);
      if (S) kinds.add(S.kind);
      if (S) expect(Math.hypot(...S.p.map((x, i) => x - n.p[i]!))).toBeLessThan(420 * 2);
      last = n;
      if (k === 22) await shot("3-pendant-ce-temps");
    }
    const flown = Math.hypot(...last.p.map((x, i) => x - from.p[i]!));
    const cost = await costs();
    console.log(`  the flight's step with ours in our hands: ${before}`);
    console.log(`  the ground held: ${await b.js<string>("JSON.stringify(__bh.renderer.earthTiles.contactStats)")}`);
    console.log(
      `  ${(flown / 1000).toFixed(1)} km flown; ${least.toFixed(0)} m over the ground at least, ${top.toFixed(0)} m over the sea at most; cost ${cost}`,
    );
    expect(flown).toBeGreaterThan(10_000);
    expect(least).toBeGreaterThan(100);
    expect(kinds.size).toBe(1);
    expect(ana.ns.tags.find((x) => x.slot === s)?.kind ?? "").toMatch(/autopilot|pilote automatique/);
    expect(ana.errors).toEqual([]);
  }, 400_000);

  test("⇧K: back in it where she sees it, its holds on; ⌫: back, all off", async () => {
    await b.step("⇧K : reprendre");
    const s = await slot();
    const before = await his();
    await b.press("KeyK", "K", { shift: true });
    await b.waitFor(`!__bh.net.session.held.c && !__bh.camera.followsOther && __bh.fleet.active === "f35"`, 10_000);
    const after = await his();
    const gone = Math.hypot(...after.p.map((x, i) => x - before.p[i]!));
    console.log(`  back ${gone.toFixed(0)} m on, ${(after.t - before.t).toFixed(2)} s later; holds ${JSON.stringify(after.hold)}`);
    expect(gone).toBeLessThan(420 * (after.t - before.t) + 30);
    expect(after.hold.alt).not.toBeNull();
    expect(after.hold.hdg).not.toBeNull();
    // (where she sees it, at the same instant of the room)
    const now = await his();
    await Bun.sleep(700);
    const S = ana.net.remotes.shown(s, now.t);
    const off = S ? Math.hypot(...S.p.map((x, i) => x - now.p[i]!)) : Infinity;
    console.log(`  ${off.toFixed(1)} m from where she sees it`);
    await settled();
    await shot("4-repris");
    expect(off).toBeLessThan(30);
    expect(await b.js<string[]>(`Object.keys(__bh.fleet.free)`)).not.toContain("h145");
    expect(await b.js<string>(`document.querySelector('[data-testid="flight-report"]:not([hidden])')?.textContent ?? ""`)).toBe("");
    await b.step("⌫ : tout couper");
    await follow();
    await b.press("Backspace", "Backspace");
    await b.waitFor(`!__bh.net.session.held.c && __bh.fleet.active === "f35"`, 10_000);
    const cut = await his();
    expect([cut.hold.alt, cut.hold.hdg, cut.hold.spd]).toEqual([null, null, null]);
    expect(cut.agl).toBeGreaterThan(100);
    await shot("5-tout-coupe");
    expect(ana.errors).toEqual([]);
    expect(b.cdp.errors).toEqual([]);
  }, 200_000);
});
