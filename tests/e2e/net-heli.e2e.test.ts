import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { ourGroundPose } from "../../src/game/place";
import { taskTold } from "../../src/controller/helinet";
import { type HeliApi, heliApi } from "../../src/heli/api";
import { setGroundRelief } from "../../src/system/our-surface";
import { App, E2E, stopServer } from "./lib/app";
import { type Peer, simPeer } from "./lib/peer";
import { viewPast } from "./lib/view";

// A helicopter and its rescue seen and heard by another player of the room (docs/PLAN-RESEAU-APPAREILS.md A3, A4): one page, Ben's; Ana is the
// game's own controller and network session flown in Bun (lib/peer.ts), over the ground Ben's page has there. By night over the calanques, her
// H145 hovers with its lights and its searchlight; Ben, in an EC130 sixty metres off, sees them and their beam on the ground, hears its rotor.
// Then her rescue on the Mer de Glace: the climber and his orange smoke stand on Ben's page too, her exercise's name in her tag, said again
// to a page that comes back; left, nothing stays.
// Asserts: her lamps on Ben's page (their count, her searchlight's way), her rotor's level and its voice awake, silent once she has left; the climber
// at his place, the smoke, both gone with the exercise; no error on either side. The pictures (NET_HELI_OUT, remote-results/net-heli) are to be
// looked at. Duration: ~4 min.

const OUT = process.env.NET_HELI_OUT ?? "remote-results/net-heli";
const CALANQUE = { lat: 43.2181, lon: 5.4565 };
const HIKER = { lat: 43.2172, lon: 5.4588 };
const GLACIER = { lat: 45.905, lon: 6.942 };
type At = { lat: number; lon: number };

describe.skipIf(!E2E)("a helicopter seen by another player", () => {
  let b: App;
  let ana: Peer;
  let her: HeliApi;
  const shot = (name: string) => b.snap(`${OUT}/${name}.png`);
  const settled = () => b.settled(90_000).catch((e) => console.log("  ", String(e).slice(0, 200)));
  const off = (at: At, north: number, east: number): At => ({
    lat: at.lat + north / 111_000,
    lon: at.lon + east / (111_000 * Math.cos((at.lat * Math.PI) / 180)),
  });
  /** Ben held in the air at a place, `north`, `east` of it [m], so high over its ground once that ground is in */
  const hoverBen = async (at: At, north: number, east: number, up: number, hdg: number) => {
    const { lat, lon } = off(at, north, east);
    const air = (h: number) => b.js(`(__bh.heli.air({ lat: ${lat}, lon: ${lon}, h: ${h}, hdg: ${hdg}, speed: 0 }), 1)`);
    const over = () => b.js<number>(`((s) => s.h - s.agl)(__bh.heli.state())`);
    await air(4500);
    await b.waitFor(`!__bh.heli.state().waits`, 40_000);
    await air((await over()) + 300);
    await b.waitOptional(`((a) => a.z >= a.contactZ - 1)(__bh.renderer.earthTiles.contactAt(${lat}, ${lon}))`, 40_000);
    await air((await over()) + up);
    await b.waitFor(`!__bh.heli.state().waits`, 20_000);
  };
  /** Ana's ground: Ben's page's about a place, every 10 m on 400 m (beyond: its edge's) */
  const lendGround = async (at: At) => {
    const [N, STEP] = [41, 10];
    const grid = await b.js<number[]>(`(() => { const out = [];
      for (let j = 0; j < ${N}; j++) for (let i = 0; i < ${N}; i++) {
        const lat = ${at.lat} + ((j - ${(N - 1) / 2}) * ${STEP}) / 111000;
        const lon = ${at.lon} + ((i - ${(N - 1) / 2}) * ${STEP}) / (111000 * Math.cos((${at.lat} * Math.PI) / 180));
        out.push(__bh.sys.groundAt(lat, lon));
      } return out; })()`);
    expect(grid.every((h) => Number.isFinite(h))).toBe(true);
    const D = 180 / Math.PI;
    setGroundRelief("earth", ([x, y, z]) => {
      const lat = Math.asin(z) * D,
        lon = Math.atan2(y, x) * D;
      const v = Math.min(Math.max(((lat - at.lat) * 111_000) / STEP + (N - 1) / 2, 0), N - 1.001);
      const u = Math.min(Math.max(((lon - at.lon) * 111_000 * Math.cos(at.lat / D)) / STEP + (N - 1) / 2, 0), N - 1.001);
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const g = (a: number, c: number) => grid[c * N + a]!;
      const [fu, fv] = [u - i, v - j];
      return (g(i, j) * (1 - fu) + g(i + 1, j) * fu) * (1 - fv) + (g(i, j + 1) * (1 - fu) + g(i + 1, j + 1) * fu) * fv;
    });
    return { min: Math.min(...grid), max: Math.max(...grid) };
  };
  /** Ana held in the air there, so high over her ground */
  const hoverAna = async (at: At, north: number, east: number, up: number, hdg: number) => {
    const p = off(at, north, east);
    const air = (h: number) => ana.set(() => her.air({ ...p, h, hdg, speed: 0 }));
    air(4500);
    await ana.until("her helicopter in the air", () => !!her.state() && !her.state()!.waits, 10_000);
    const S = her.state()!;
    air(S.h - S.agl! + up);
    await ana.until("her height", () => Math.abs((her.state()?.agl ?? 0) - up) < 5, 10_000);
  };
  /** Ana in her H145 on Ben's ground there, in a room of hers at the hour of his page */
  const enter = async (at: At) => {
    console.log(`  her ground: ${JSON.stringify(await lendGround(at))}`);
    const g = ourGroundPose("earth", at.lat, at.lon, 0);
    ana = await simPeer({
      ...{ app: b, name: "Ana", vessel: "f35", at: { ...g, landed: g.landed } },
      place: (run) => {
        Object.assign(run.s, { wind: 0, navLights: true, strobeLights: true, landingLights: true });
        her = heliApi(run.c);
        run.fly(0.1);
        const why = her.fly("h145");
        if (why) throw new Error(why);
      },
    });
  };
  const join = async () => {
    await b.js(`(() => { __bh.net.join("${ana.code}"); return 1; })()`);
    await b.waitFor(`__bh.net.net?.room?.code === "${ana.code}" && __bh.net.net.clock.synced`, 20_000);
  };
  const leave = async () => {
    await b.js(`(() => { __bh.net.leave(); return 1; })()`);
    await b.waitFor(`!__bh.net.net?.room && __bh.camera.roomTasks.told.size === 0`, 10_000);
  };
  const toldOf = () => `__bh.camera.roomTasks.told.get(${ana.slot})?.things.some((q) => q.id === "heli-victim")`;
  const seen = () =>
    b.js<{ d: number; lamps: number; beams: number; search: number[] | null; level: number; awake: boolean; kind: string }>(`(() => {
      const s = __bh.net.session.ships.find((x) => x.slot === ${ana.slot}), L = s?.lamps ?? [];
      return { d: Math.round(s?.dist ?? -1), lamps: L.length, beams: L.filter((l) => l.reach).length, search: s?.state.vis.lamps?.search ?? null,
        level: Math.round(__bh.sound.otherHeliLevel * 100) / 100, awake: __bh.sound.awake().includes("other-heli"),
        kind: __bh.net.session.tags.find((g) => g.slot === ${ana.slot})?.kind ?? "" }; })()`);
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    b = await App.boot({ width: 1440, height: 810, tiles: true, hash: "scene=game:interstellar" });
    b.steps(["la nuit", "le secours de nuit", "le secours", "le secours laissé"]);
    await b.waitFor("__bh.camera.piloting", 120_000);
    await b.js(`(() => { Object.assign(__bh.settings, { traffic: false, wind: 0, sound: true, subtitles: false });
      __bh.net.setName("Ben"); __bh.game.setDate("2026-10-26T20:30:00Z"); return 1; })()`);
    // (the scene's first seconds: « on the Earth only », then its ground loading)
    await b.waitFor(`(window.__why = __bh.heli.fly("ec130")) === null || (console.log(window.__why), false)`, 60_000);
    await b.waitFor(`!!__bh.renderer.ship.meshes.ec130 && !!__bh.heli.state()`, 60_000);
    await hoverBen(CALANQUE, -60, -15, 48, 60);
    await enter(CALANQUE);
    await join();
    // (its waits are capped above; the hour: Chrome's turn, another session's e2e before)
  }, 3_600_000);
  afterAll(() => {
    ana?.close();
    setGroundRelief("earth", null);
    b?.close();
    stopServer();
  });

  test("by night: her lights, her searchlight on the ground, her rotor heard", async () => {
    await b.step("la nuit");
    await hoverAna(CALANQUE, 0, 0, 45, 90);
    await hoverBen(CALANQUE, -60, -15, 48, 60);
    ana.set(() => her.search(true));
    await b.js(`(() => { Object.assign(__bh.settings, { landingLights: false }); __bh.heli.search(false); return 1; })()`);
    const lit = await b.waitOptional(`!!__bh.net.session.ships.find((x) => x.slot === ${ana.slot})?.state.vis.lamps?.search`, 5_000);
    if (!lit)
      console.log(
        `  not lit: ${await b.js<string>(`JSON.stringify([__bh.net.session.ships.map((x) => [x.slot, x.id, Math.round(x.dist), x.state.vis.lamps, x.ghost]),
        __bh.net.net.room?.slot, __bh.net.net.room?.members.length, __bh.net.net.clock.synced, __bh.sim.time * 492.549, __bh.net.net.roomNow()])`)} · ${JSON.stringify([ana.slot, her.state()?.search, ana.errors])}`,
      );
    expect(lit).toBeTruthy();
    await viewPast(b, ana.slot, 18, 24, 8);
    await settled();
    // (a key: the page's sound may play)
    await b.press("ShiftLeft");
    await b.waitOptional(`__bh.sound.awake().includes("other-heli")`, 15_000);
    await shot("1-nuit");
    const S = await seen();
    console.log(`  ${JSON.stringify(S)}`);
    expect(ana.errors).toEqual([]);
    expect(S.lamps).toBeGreaterThanOrEqual(4);
    expect(S.beams).toBe(2);
    expect(S.level).toBeGreaterThan(0.4);
    expect(S.awake).toBe(true);
    // (off: dark, its beams gone — the witness)
    ana.set((run) => {
      Object.assign(run.s, { navLights: false, strobeLights: false, landingLights: false });
      her.search(false);
    });
    await b.waitFor(`(__bh.net.session.ships.find((x) => x.slot === ${ana.slot})?.lamps ?? []).length === 0`, 10_000);
    await Bun.sleep(700);
    await shot("2-nuit-eteints");
  }, 240_000);

  test("by night, her rescue: the hiker in her searchlight, the lamp blinking, on Ben's page", async () => {
    await b.step("le secours de nuit");
    const said = ana.set((run) => {
      Object.assign(run.s, { navLights: true, strobeLights: true, landingLights: false });
      return her.task("night");
    });
    console.log(`  ${said}`);
    // (from the west, her beam ahead and down onto the hiker; Ben across, facing her)
    await hoverAna(HIKER, 0, -40, 30, 90);
    ana.set((run) => {
      const down = taskTold(run.c)!.things[0]!.h + 1 - her.state()!.h;
      const l = Math.hypot(down, 40);
      ana.look.searchWay = [0, down / l, 40 / l];
      return her.search(true);
    });
    await b.waitFor(toldOf(), 15_000);
    await hoverBen(HIKER, -12, 40, 30, 270);
    await viewPast(b, ana.slot, 16, 22, 10);
    await settled();
    const T = await b.js<[number, number][]>(`(async () => { const out = []; for (let k = 0; k < 30; k++) {
      out.push([__bh.net.net.roomNow(), __bh.camera.roomTaskGlares().length]); await new Promise((r) => setTimeout(r, 70)); } return out; })()`);
    const blinks = T.filter((x) => x[1] > 0).length;
    console.log(`  ${T.map(([t, n]) => `${(t - T[0]![0]).toFixed(2)}:${n}`).join(" ")}`);
    await b.waitOptional(`__bh.camera.roomTaskGlares().length > 0`, 3000);
    await shot("3-secours-nuit");
    const S = await b.js<{
      drawn: string[];
      lamp: boolean;
      smoke: boolean;
    }>(`(() => { const v = __bh.camera.roomTasks.told.get(${ana.slot});
      return { drawn: __bh.camera.roomTaskShips().map((x) => x.id), lamp: !!v.lamp, smoke: !!v.smoke }; })()`);
    console.log(`  ${JSON.stringify(S)} · its lamp lit ${blinks} times of 30`);
    expect(S.drawn).toContain("heli-victim");
    expect([S.lamp, S.smoke]).toEqual([true, false]);
    expect(blinks).toBeGreaterThan(2);
    expect(blinks).toBeLessThan(20);
    expect(ana.errors).toEqual([]);
  }, 240_000);

  test("her rescue: the climber, his smoke, on Ben's page; its name in her tag; said again to one who comes back", async () => {
    await b.step("le secours");
    // (by day: another room — a room's hour is the one it was made at)
    await leave();
    ana.close();
    await b.js(`(() => { __bh.game.setDate("2026-07-10T08:30:00Z"); return 1; })()`);
    await hoverBen(GLACIER, -70, 20, 25, 340);
    await enter(GLACIER);
    const said = ana.set(() => her.task("mountain"));
    console.log(`  ${said}`);
    expect(said).toContain("—");
    await hoverAna(GLACIER, 60, -40, 30, 140);
    // (come while it is flown: told within its five seconds)
    await join();
    await b.waitFor(toldOf(), 30_000);
    await hoverBen(GLACIER, -70, 20, 25, 340);
    const at = await b.js<{
      things: string[];
      d: number;
      smoke: boolean;
      drawn: string[];
    }>(`(() => { const c = __bh.camera, v = c.roomTasks.told.get(${ana.slot});
      const S = c.roomTaskShips(); return { things: v.things.map((q) => q.id), smoke: !!v.smoke, drawn: S.map((x) => x.id), d: Math.round(Math.hypot(...(S[0]?.rel ?? [NaN]))) }; })()`);
    await viewPast(b, ana.slot, 18, 20, 10);
    await settled();
    await shot("4-secours-jour");
    const S = await seen();
    console.log(`  ${JSON.stringify(at)} · ${JSON.stringify(S)}`);
    expect(ana.errors).toEqual([]);
    expect(at.drawn).toContain("heli-victim");
    expect(at.smoke).toBe(true);
    expect(at.d).toBeLessThan(150);
    expect(S.kind).toContain("·");
    // (out of the room and back)
    await leave();
    await join();
    await b.waitFor(toldOf(), 20_000);
  }, 300_000);

  test("the exercise left: nothing stands there any more; she leaves: her rotor silent", async () => {
    await b.step("le secours laissé");
    ana.set(() => her.task(null));
    await b.waitFor(`!__bh.camera.roomTasks.told.has(${ana.slot}) && __bh.camera.roomTaskShips().length === 0`, 10_000);
    ana.close();
    await b.waitFor(`__bh.sound.otherHeliLevel === 0 && !__bh.sound.awake().includes("other-heli")`, 40_000);
    expect(ana.errors).toEqual([]);
    expect(b.cdp.errors).toEqual([]);
  }, 60_000);
});
