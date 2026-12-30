import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { NetClient } from "../../src/net/client";
import { App, E2E, stopServer } from "./lib/app";

// PLAN-RESEAU R7: docking together — Ana flies the Endurance in a 400 km orbit, Ben a Ranger: put 3 m out on her
// fore hub's axis, drifting in at 15 cm/s, his rear hatch latches on: held to her craft (his pose hers ⊕ the
// ports'), she sees him on her hub (from her own pose — rigid); she is moved: he goes with her; he undocks: the
// springs push him off. Then his docking autopilot brings him in from 25 m on its own; then, off the axis, his
// Ranger strikes her hull: a bounce, her share of the blow sent to her. Her connection cut 2, 5 and 15 s with Ben docked, then
// back: each page believes what the other does; she leaves the room with him docked: neither is docked any more.
// (NET_SHOTS=<dir>: both views docked.)
// Duration: ~5 min on kerr-mini
// Done when: Ana, back in the room, is on her Endurance again, near Ben.

const M_METRES = 1.476625e11;

describe.skipIf(!E2E)("docking together", () => {
  let a: App;
  let b: App;
  let sa = 0;
  let sb = 0;
  const shots = process.env.NET_SHOTS;
  const shot = async (p: App, name: string) => {
    if (!shots) return;
    await Bun.$`mkdir -p ${shots}`;
    await p.shot(`${shots}/${name}.png`);
  };
  /** Ben's distance on Ana's screen [m] (her view: drawn on her hub) */
  const seen = () => a.js<number>(`Math.hypot(...(__bh.renderer.netOthers[0]?.rel ?? [NaN, NaN, NaN]))`);
  /** Ben's own place against where Ana's craft and the link put him, on his page [m] */
  const held = () =>
    b.js<number>(
      `(() => { const t = __bh.camera.nowTime(); const P = __bh.camera.netHostPose(t); const o = __bh.camera.activePoseNow(); return P && o ? Math.hypot(...[0, 1, 2].map((k) => (P.X[k] - o.X[k]) * ${M_METRES})) : NaN; })()`,
    );
  beforeAll(async () => {
    a = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: false });
    await a.waitFor("__bh.camera.piloting", 120_000);
    await a.js(`(() => { __bh.net.setName("Ana"); __bh.settings.vessel = "endurance"; return 1; })()`);
    await a.js(`__bh.net.create("Dock")`);
    await a.waitFor(`!!__bh.net.net?.room`, 20_000);
    const code = await a.js<string>(`__bh.net.net.room.code`);
    b = await App.boot({ width: 1280, height: 800, hash: `scene=game:artemis&join=${code}`, tiles: false });
    await b.waitFor(`__bh.net?.net?.room?.code === "${code}" && __bh.camera.piloting`, 120_000);
    await b.js(`(() => { __bh.net.setName("Ben"); __bh.settings.vessel = "ranger"; return 1; })()`);
    sa = await a.js<number>(`__bh.net.net.room.slot`);
    sb = await b.js<number>(`__bh.net.net.room.slot`);
    await a.js(`(() => { __bh.game.orbit("earth", { altKm: 400, inc: 51.6, raan: 40, nu: 180 }); return 1; })()`);
    const placed = await a.js<number>(`__bh.sim.time * 492.549`);
    await b.waitFor(
      `(__bh.net.net.remotes.track(${sa})?.latest?.t ?? 0) > ${placed} + 0.2 && __bh.net.net.remotes.track(${sa}).latest.kind === 2`,
      30_000,
    );
    await b.waitFor(`__bh.net.net.clock.synced && !__bh.net.session.teleport(-1).includes("clock")`, 30_000);
  }, 360_000);
  afterAll(() => {
    b?.close();
    a?.close();
    stopServer();
  });

  test("Ben drifts onto Ana's hub: latched — held to her craft; on her screen, on her hub", async () => {
    console.log(`  ${await b.js<string>(`__bh.net.session.placeAtPort(${sa}, 3, 0.15)`)}`);
    await b.waitFor(`!!__bh.camera.netDocked`, 60_000);
    console.log(`  Ben: ${await b.js<string>(`__bh.camera.netDocked.title + " · " + __bh.camera.netDocked.port`)}`);
    await a.waitFor(`__bh.net.session.links.get(${sb})?.host === ${sa}`, 10_000);
    await Bun.sleep(2000);
    const [h, d] = [await held(), await seen()];
    console.log(`  docked: Ben ${h.toFixed(3)} m off where her craft holds him; on her screen ${d.toFixed(1)} m from her centre`);
    expect(h).toBeLessThan(0.05);
    expect(d).toBeGreaterThan(5);
    expect(d).toBeLessThan(40);
    await shot(a, "dock-a");
    await shot(b, "dock-b");
  }, 120_000);

  test("a newcomer told of the docking (NET-10): a third pilot joining while Ben is docked learns it — not seeing him free", async () => {
    const code = await a.js<string>(`__bh.net.net.room.code`);
    const c = new NetClient({
      url: new URL("/net", a.url).href.replace(/^http/, "ws"),
      build: "bot",
      id: { device: `dock-newcomer-${Date.now()}`, name: "Cy", colour: "#ffcc33" },
    });
    const docks: { from: number; to: unknown }[] = [];
    c.on("event", (x: { from: number; ev: { kind: string; to?: unknown } }) => {
      if (x.ev.kind === "dock") docks.push({ from: x.from, to: x.ev.to });
    });
    try {
      await c.join(code, "spectator");
      const t0 = Date.now();
      while (!docks.length && Date.now() - t0 < 6000) await Bun.sleep(100);
      console.log(`  the newcomer heard: ${JSON.stringify(docks)} (Ben at slot ${sb}, docked to ${sa})`);
      expect(docks.some((d) => d.from === sb && d.to === sa)).toBe(true);
    } finally {
      c.close();
    }
  }, 30_000);

  /** Ana's connection cut for `s` seconds — her socket lost, no server reached meanwhile, the direct link between the two pages gone with it
   *  (left up, her samples still came by it and Ben stayed docked, one cut of 15 s in four) —, then taken back by itself */
  const cut = async (s: number) => {
    for (const p of [a, b]) await p.js(`(() => { __bh.net.net.mesh?.close(); return 1; })()`);
    await a.js(
      `(() => { const n = __bh.net.net, url = n.o.url; n.o.url = "ws://127.0.0.1:9/net"; n.link.close(); setTimeout(() => { n.o.url = url; clearTimeout(n.retryTimer); n.takeBack(); }, ${s * 1000}); return 1; })()`,
    );
    await a.waitFor(`__bh.net.net.status !== "online"`, 5_000);
    const off = await a.js<boolean>(`(__bh.net.session.frame(0), !!__bh.camera.netHosting)`);
    const t0 = Date.now();
    await a.waitFor(`__bh.net.net.status === "online" && !!__bh.net.net.room`, 60_000);
    await Bun.sleep(3000);
    return { off, away: (Date.now() - t0) / 1000 - 3 };
  };
  /** what each page believes: Ana — somebody on her hub, her links, how far she draws Ben —; Ben — held, his links */
  const believes = async () => ({
    ana: await a.js<{ hosting: boolean; link: boolean }>(
      `({ hosting: !!__bh.camera.netHosting, link: __bh.net.session.links.get(${sb})?.host === ${sa} })`,
    ),
    anaDraws: await seen(),
    ben: await b.js<{ held: boolean; link: boolean }>(
      `({ held: !!__bh.camera.netDocked, link: __bh.net.session.links.get(${sb})?.host === ${sa} })`,
    ),
  });
  /** how far Ana's craft is on Ben's page [m], and how fast it goes away [m/s] */
  const parting = async () => {
    const tag = `__bh.net.session.tags.find((g) => g.slot === ${sa})`;
    await b.waitFor(`!!${tag}`, 10_000);
    const d = () => b.js<[number, number]>(`[${tag}?.dist ?? 0, performance.now() / 1000]`);
    const [d0, t0] = await d();
    await Bun.sleep(1000);
    const [d1, t1] = await d();
    return { m: d1, mps: (d1 - d0) / (t1 - t0) };
  };

  // (15 s: a defect of the game kept, 30 Dec 2026, docs/PROBLEMES-A-REGLER.md — Ben lets go after 8 s, Ana never hears it; its repair turns
  // this « failing » back into a test)
  for (const s of [2, 5, 15])
    (s === 15 ? test.failing : test)(
      `Ana cut ${s} s with Ben docked, then back: each page believes what the other does`,
      async () => {
        await a.scenario(`Ana cut ${s} s`);
        if (!(await b.js<boolean>(`!!__bh.camera.netDocked`))) {
          await b.js<string>(`__bh.net.session.placeAtPort(${sa}, 3, 0.15)`);
          await b.waitFor(`!!__bh.camera.netDocked`, 60_000);
          await Bun.sleep(1000);
        }
        const C = await cut(s);
        const w = await believes();
        console.log(`  cut ${s} s (back after ${C.away.toFixed(1)} s; hosting said meanwhile: ${C.off}): ${JSON.stringify(w)}`);
        const P = await parting();
        console.log(`  on Ben's page Ana is ${P.m.toFixed(1)} m off, going away at ${P.mps.toFixed(2)} m/s`);
        await shot(a, `cut-${s}-ana`);
        await shot(b, `cut-${s}-ben`);
        expect(C.off).toBe(false);
        expect({ s, ana: [w.ana.hosting, w.ana.link], ben: [w.ben.held, w.ben.link] }).toEqual({
          s,
          ana: [w.ben.held, w.ben.held],
          ben: [w.ben.held, w.ben.held],
        });
      },
      180_000,
    );

  test("Ana moved 1 km on: Ben goes with her; he undocks: pushed off", async () => {
    // (Ben free since the last cut, which Ana does not know: docked anew)
    if (!(await b.js<boolean>(`!!__bh.camera.netDocked`))) {
      await a.js(`(() => { __bh.net.session.links.clear(); return 1; })()`);
      await b.js(`__bh.net.session.placeAtPort(${sa}, 3, 0.15)`);
      await b.waitFor(`!!__bh.camera.netDocked`, 60_000);
      await Bun.sleep(2000);
    }
    const d0 = await seen();
    await a.js(
      `(() => { const c = __bh.camera, P = c.activePoseNow(); const f = P.ax[2]; __bh.game.placeAt({ frame: "ours", X: P.X.map((x, k) => x + f[k] * 1000 / ${M_METRES}), vel: P.V, fwd: f, up: P.ax[1], note: "1 km on" }); return 1; })()`,
    );
    await Bun.sleep(3000);
    const [h, d1] = [await held(), await seen()];
    console.log(`  after her jump: Ben ${h.toFixed(3)} m off her hold, on her screen ${d1.toFixed(1)} m (was ${d0.toFixed(1)})`);
    expect(h).toBeLessThan(0.05);
    expect(Math.abs(d1 - d0)).toBeLessThan(2);
    await b.js(`(() => { __bh.camera.undock(); return 1; })()`);
    await a.waitFor(`!__bh.net.session.links.has(${sb})`, 10_000);
    await Bun.sleep(4000);
    const d2 = await seen();
    console.log(`  undocked: ${d2.toFixed(2)} m from her centre 4 s on (was ${d1.toFixed(2)})`);
    expect(d2 - d1).toBeGreaterThan(0.1);
  }, 60_000);

  test("his docking autopilot brings him in from 25 m", async () => {
    console.log(`  ${await b.js<string>(`__bh.net.session.placeAtPort(${sa}, 25, 0)`)}`);
    await b.js(`(() => { __bh.camera.selectTarget("net:${sa}"); __bh.camera.pilot.setAuto("dock"); return 1; })()`);
    await b.waitFor(`!!__bh.camera.netDocked`, 240_000);
    console.log(`  docked by the autopilot: ${await b.js<string>(`__bh.camera.netDocked.title`)}`);
  }, 300_000);

  test("off the axis, his Ranger strikes her hull: a bounce; her share sent to her", async () => {
    await b.js(`(() => { __bh.camera.undock(); return 1; })()`);
    await Bun.sleep(1000);
    // (beside her hub, 2.5 m off its axis, coming in at 0.5 m/s: into the hull, not the port — both flown manual: the
    // keep-out guard — PLAN-VAISSEAUX X1b — armed on either craft would hold them apart)
    await b.js(`(() => { __bh.settings.spaceAssist = "manual"; return 1; })()`);
    await a.js(`(() => { __bh.settings.spaceAssist = "manual"; return 1; })()`);
    await b.js(`__bh.net.session.placeAtPort(${sa}, 6, 0.5)`);
    await b.js(
      `(() => { const c = __bh.camera, P = c.activePoseNow(); const r = P.ax[0]; __bh.game.placeAt({ frame: "ours", X: P.X.map((x, k) => x + r[k] * 2.5 / ${M_METRES}), vel: P.V, fwd: P.ax[2], up: P.ax[1], note: "off the axis" }); return 1; })()`,
    );
    const before = await a.js<number>(`__bh.net.session.bumped`);
    const struck = await a
      .waitFor(`__bh.net.session.bumped > ${before}`, 40_000)
      .then(() => true)
      .catch(() => false);
    console.log(`  Ben's log: ${await b.js<string>(`__bh.game.log.text().split(String.fromCharCode(10)).slice(-6).join(" | ")`)}`);
    await b.js(`(() => { __bh.settings.spaceAssist = "realistic"; return 1; })()`);
    await a.js(`(() => { __bh.settings.spaceAssist = "realistic"; return 1; })()`);
    expect(struck).toBe(true);
    console.log(`  Ana struck — ${await a.js<number>(`__bh.net.session.bumped`)} blow(s) from Ben`);
  }, 60_000);

  test("Ana leaves: her Endurance stays on its orbit — Ben docks to it; back, she takes her craft again", async () => {
    // (Ben docked as she leaves: nobody on her hub any more, for the exercises — RDOCK-6 —, and he is let go)
    // (her craft still after his blows)
    await a.js(`(() => { __bh.camera.pilot.omega = [0, 0, 0]; return 1; })()`);
    await Bun.sleep(1500);
    if (!(await b.js<boolean>(`!!__bh.camera.netDocked`))) await b.js(`__bh.net.session.placeAtPort(${sa}, 3, 0.15)`);
    await b.waitFor(`!!__bh.camera.netDocked`, 60_000);
    await a.waitFor(`!!__bh.camera.netHosting`, 10_000);
    const code = await a.js<string>(`__bh.net.net.room.code`);
    await a.js(`(() => { __bh.net.leave(); return 1; })()`);
    await a.waitFor(`!__bh.camera.netHosting && !__bh.net.session.links.size`, 5_000);
    await b.waitFor(`!__bh.camera.netDocked`, 15_000);
    console.log("  Ana gone with Ben docked: neither is docked any more");
    await b.waitFor(`__bh.net.session.tags.some((g) => g.name.includes("Ana") && g.slot >= 200)`, 20_000);
    const tag = await b.js<string>(
      `__bh.net.session.tags.map((g) => g.name + " · " + g.kind + " · " + Math.round(g.dist) + " m").join(", ")`,
    );
    console.log(`  Ben sees: ${tag}`);
    // (her Endurance carried on along its orbit: Ben, coasting by it, still near it)
    await Bun.sleep(5000);
    const near = await b.js<number>(`__bh.net.session.tags.find((g) => g.slot >= 200).dist`);
    expect(near).toBeLessThan(300);
    console.log(`  ${await b.js<string>(`__bh.net.session.placeAtPort(200, 3, 0.15)`)}`);
    await b.waitFor(`__bh.camera.netDocked?.id === "net:200"`, 60_000);
    console.log(`  Ben docked to the absent Endurance: ${await b.js<string>(`__bh.camera.netDocked.title`)}`);
    await b.js(`(() => { __bh.camera.undock(); return 1; })()`);
    await Bun.sleep(1500);
    // (Ana back: her craft offered, taken — where its orbit carried it)
    await a.js(`(() => { __bh.net.join("${code}"); return 1; })()`);
    await a.waitFor(`!!__bh.net.net?.room && !!__bh.net.net.mine && __bh.net.net.clock.synced`, 30_000);
    await a.waitFor(`!__bh.net.session.resume().includes("clock")`, 20_000);
    await b.waitFor(`__bh.net.session.tags.some((g) => g.slot < 200 && g.name === "Ana")`, 20_000);
    await Bun.sleep(3000);
    const back = await b.js<number>(`__bh.net.session.tags.find((g) => g.slot < 200 && g.name === "Ana").dist`);
    console.log(`  Ana back on her Endurance: ${back.toFixed(1)} m from Ben`);
    expect(back).toBeLessThan(300);
    await shot(b, "world-b");
  }, 180_000);
});
