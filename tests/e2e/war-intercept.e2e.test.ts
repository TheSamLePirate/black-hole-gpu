import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { Director } from "./lib/director";
import { HELD_JS } from "./lib/held";

// Interceptions (docs/PLAN-GUERRE-AAA.md, W3 — controller/airfleet.ts, the « intercept » order of controller/wingmen.ts):
//   1. the A320 flown off Nice asks to be intercepted (diversion): two F-35s of the fleet come from 6 km behind, the first alongside on its
//      left, rocks its wings, says « follow me, land at <field> »; the pilot complies — the A320's FMGC approach to that field engaged;
//   2. an F-35 near a real flight (an A380 put into the feed 3 km off): taken into the fleet in formation with him, then taken over —
//      the A380 flown on the A320's model (said), its callsign kept, the F-35 left a wingman.
//
// Done when: 1. the interceptor's phases run → signal → lead, the pilot told the field, complying engages the approach on it (FMGC
// approach run on), every craft alive; 2. the flight gone from the feed, a member with its callsign, type and registration, its mass
// scaled (an A380: > 3 ×), in formation within 400 m, taken over at its pose (≤ 5 m), the « A320 model » said. Filmed by the director.
// Duration: about 5 min (kerr-mini, filmed).

describe.skipIf(!E2E)("interceptions: the A320 intercepted and diverted; a real flight taken and flown", () => {
  let app: App;
  let cine: Director | null = null;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-intercept";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.shot(`${shots}/${name}.png`);
  };
  /** an evidence shot: the pilot's craft seen from outside (the film's frame set aside), the view about it at that angle and distance —
   *  or, `look`, from its cockpit, the look on another craft and the lens drawn in */
  const evidence = async (name: string, yaw: number, pitch: number, dist: number, look?: { target: string; fov: number }) => {
    await cine?.aboard();
    await app.js(
      `(() => { document.body.classList.remove("film-clean"); __bh.settings.shipMount = "${look ? "cockpit" : "around"}"; __bh.refresh(); __bh.camera.viewReset(); return 1; })()`,
    );
    await Bun.sleep(600);
    if (look)
      await app.js(`(() => { const vc = __bh.camera.viewController(); window.__evLook = { fov: __bh.settings.fov, target: vc.s.target };
        __bh.settings.target = vc.s.target = "${look.target}"; vc.setLookAt(true); __bh.camera.setFov(${look.fov}); return 1; })()`);
    else await app.js(`(() => { Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }); return 1; })()`);
    await Bun.sleep(2000);
    await shot(name);
    if (look)
      await app.js(`(() => { const vc = __bh.camera.viewController(), L = window.__evLook; vc.setLookAt(false); __bh.camera.setFov(L.fov);
        __bh.settings.target = vc.s.target = L.target; return 1; })()`);
    await app.js(`(() => { if (window.__filmBlend) document.body.classList.add("film-clean"); return 1; })()`);
  };
  /** the film's time, the page flying on (none filmed: the waits counted all the same) */
  const film = async (seconds: number, label: string) => {
    const end = Date.now() + seconds * 1000;
    while (Date.now() < end) {
      await Bun.sleep(1000);
      await cine?.tick();
      await app.progress(`${label} : ${Math.round(seconds - (end - Date.now()) / 1000)} / ${seconds} s`);
    }
  };
  /** waited for, its count said every 2 s; the director cutting meanwhile */
  const until = async (expr: string, label: string, timeoutS: number, values?: string) => {
    const t0 = Date.now();
    for (;;) {
      if (await app.js<boolean>(`!!(${expr})`)) return Math.round((Date.now() - t0) / 1000);
      if (Date.now() - t0 > timeoutS * 1000) throw new Error(`${label}: not after ${timeoutS} s`);
      await Bun.sleep(2000);
      await cine?.tick();
      await app.progress(
        `${label} : ${Math.round((Date.now() - t0) / 1000)} / ${timeoutS} s`,
        values ? await app.js<string>(values) : undefined,
      );
    }
  };

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "a320", a320Start: "ready", flightMode: "plane", traffic: true, trafficDelay: 0, damage: false, weather: "fair", wind: 0, sound: false, wingmen: 0 }); __bh.game.setDate("2026-07-10T10:00:00Z"); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "a320"`, 30_000);
    if (process.env.E2E_CINEMA !== "0")
      cine = new Director(app, {
        filmDir: process.env.E2E_FILM ?? "remote-results/films/war-intercept",
        span: 300,
        log: (t) => console.log(`  ${t}`),
      });
  }, 240_000);
  afterAll(async () => {
    const f = await cine?.stop().catch(() => null);
    if (f) console.log(`  the film: ${f}`);
    app?.close();
    stopServer();
  });

  test("the A320 intercepted, told to land, complying", async () => {
    await app.scenario("A320 au large de Nice · interception, détournement");
    app.steps(["A320 au large de Nice", "interception demandée", "signal et ordre", "obéir : l'approche"]);
    await app.step("A320 au large de Nice");
    // (over the sea south of Nice, 3 000 m, west at 170 m/s; its AP1 and A/THR — lib/held.ts)
    await app.js(`(() => { __bh.game.flyAt(43.45, 7.35, 3000, 270, 170); return 1; })()`);
    await app.js(HELD_JS);
    expect(await app.js<boolean>(`!!__bh.camera.a320Fmgc?.ap && !!__bh.camera.a320Fmgc?.athr`)).toBeTrue();
    await cine?.record();
    await cine?.cue({ kind: "start" });
    await film(6, "l'A320 en vol");
    await app.stepDone("A320 à 3 000 m, AP1 et A/THR");

    await app.step("interception demandée");
    expect(await app.js<string | null>(`__bh.camera.interceptRequest("divert", 6000)`)).toBeNull();
    const ks = await app.js<number[]>(`__bh.camera.wing.list.map((w) => w.k)`);
    const lead = ks[0]!;
    if (cine) cine.members = ks.map((k) => `wing:${k}`);
    await cine?.cue({ kind: "join", target: `wing:${lead}` });
    await app.stepDone(`patrouille ${ks.join(" + ")} à 6 km`);

    await app.step("signal et ordre");
    const s1 = await until(
      `__bh.camera.wing.list.find((w) => w.k === ${lead})?.ord?.phase === "signal"`,
      "l'intercepteur sur la gauche",
      240,
      `(() => { const w = __bh.camera.wing.list.find((x) => x.k === ${lead}); return w.ord.phase + " " + Math.round(w.dist) + " m"; })()`,
    );
    // (the interceptor on the A320's left: from the A320's cockpit, the look on it, the lens drawn in; then from outside)
    // (from the cockpit only where its windows look — the A320's windscreen and side windows)
    if (cine && (await cine.seenThroughWindows(`wing:${lead}`)))
      await evidence("w3-1-signal-cockpit", 0, 0, 0, { target: `wing:${lead}`, fov: 22 });
    else console.log("  the interceptor not in the A320's windows: no cockpit shot");
    await evidence("w3-1-signal", 250, 10, 260);
    await cine?.cue({ kind: "before-takeover", target: `wing:${lead}` });
    const s2 = await until(`!!__bh.camera.hijack`, "l'ordre d'atterrir", 30);
    const field = await app.js<string>(`__bh.camera.hijack.field.name`);
    console.log(`  signal after ${s1} s, the order ${s2} s later: land at ${field}`);
    await evidence("w3-2-order", 200, 15, 320);
    await app.stepDone(`signal à ${s1} s ; atterrir à ${field}`);

    await app.step("obéir : l'approche");
    console.log(`  comply: ${await app.js<string>(`__bh.camera.hijackComply()`)}`);
    await until(`!!__bh.camera.a320App`, "l'approche du FMGC", 30);
    const app0 = await app.js<{ field: string | null; leg: string | null }>(
      `(() => { const A = __bh.camera.a320App; return { field: A?.rwy?.icao ?? A?.rwy?.name ?? null, leg: A?.leg ?? null }; })()`,
    );
    console.log(`  FMGC approach: ${JSON.stringify(app0)}`);
    expect(await app.js<boolean>(`__bh.camera.hijack.complied`)).toBeTrue();
    await cine?.cue({ kind: "formed" });
    await film(15, "escorte vers le terrain");
    expect(await app.js<boolean>(`__bh.camera.wing.list.every((w) => w.alive)`)).toBeTrue();
    expect(await app.js<boolean>(`__bh.camera.hijack.engine`)).toBeFalse();
    await app.stepDone(`approche engagée vers ${field}`);
  }, 480_000);

  test("an F-35 takes a real flight into its formation, then flies it", async () => {
    await app.scenario("F-35 · un A380 réel pris en main et incarné");
    app.steps(["F-35 et un A380 à 3 km", "pris en flotte, en formation", "incarner l'A380"]);
    await app.step("F-35 et un A380 à 3 km");
    await cine?.aboard();
    await app.js(`(() => { __bh.settings.vessel = "f35"; return 1; })()`);
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    // (an F-35 west of Nice at 3 000 m, east; an A380 put into the real feed 3 km north of it, same way, its report fresh)
    const id = await app.js<string>(`(() => { __bh.camera.wing = null; __bh.game.flyAt(43.4, 6.9, 3000, 90, 200); const c = __bh.camera;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: Math.PI / 2, spd: 200 });
      const g = c.geoNow(), now = Date.now() / 1000;
      const p = { id: "e2ea38", cs: "AFR38E", reg: "F-HPJA", type: "A388", cat: "A5", lat: g.lat + 0.027, lon: g.lon, alt: Math.round(g.alt + 100),
        gs: 190, trk: 90, hdg: 90, vs: 0, roll: null, gnd: false, t: now, src: "adsb.lol" };
      c.traffic.planes.set(p.id, { p, prev: null, hist: [p], heard: now }); return p.id; })()`);
    await until(`__bh.camera.trafficNow().some((x) => x.id === "${id}")`, "l'A380 dans le flux", 20);
    await app.stepDone("A380 AFR38E à 3 km au nord");

    await app.step("pris en flotte, en formation");
    // (locked — as Tab does —, then « Formation with me »)
    // (in one call: a lock the radar does not yet hold is let go at its next frame)
    expect(await app.js<string | null>(`(__bh.camera.radar.lock = "trf:${id}", __bh.camera.interceptAct("escort"))`)).toBeNull();
    const m = await app.js<{ k: number; cs: string; type: string; reg: string; mass: number; role: string }>(`(() => {
      const w = __bh.camera.wing.list.find((x) => x.cs === "AFR38E");
      return { k: w.k, cs: w.cs, type: w.airliner.type, reg: w.airliner.reg, mass: w.jet.massScale, role: w.role ?? "wing" }; })()`);
    console.log(`  taken: ${JSON.stringify(m)}`);
    expect(m.type).toBe("A388");
    expect(m.reg).toBe("F-HPJA");
    expect(m.mass).toBeGreaterThan(3);
    expect(await app.js<boolean>(`__bh.camera.trafficNow().some((x) => x.id === "${id}")`)).toBeFalse();
    if (cine) cine.members = [`wing:${m.k}`];
    await cine?.cue({ kind: "join", target: `wing:${m.k}` });
    await until(
      `__bh.camera.wing.list.find((x) => x.k === ${m.k}).dist < 400`,
      "l'A380 en formation",
      180,
      `Math.round(__bh.camera.wing.list.find((x) => x.k === ${m.k}).dist) + " m"`,
    );
    await cine?.cue({ kind: "formed" });
    await film(8, "l'A380 en formation");
    if (cine && (await cine.seenThroughWindows(`wing:${m.k}`)))
      await evidence("w3-3-a380-cockpit", 0, 0, 0, { target: `wing:${m.k}`, fov: 30 });
    await evidence("w3-3-a380-formation", 160, 12, 450);
    await app.stepDone("A380 dans la formation");

    await app.step("incarner l'A380");
    const said: string[] = [];
    const r = await app.js<{ why: string | null; off: number; msg: string }>(`(() => {
      const w = __bh.camera.wing.list.find((x) => x.k === ${m.k}), at = [...w.jet.p];
      const was = __bh.camera.onPilotMessage; let msg = ""; __bh.camera.onPilotMessage = (s) => { msg = s; was?.(s); };
      const why = __bh.camera.possess(${m.k}); __bh.camera.onPilotMessage = was;
      const o = __bh.camera.netOwn(); return { why, off: Math.hypot(...[0, 1, 2].map((i) => o.p[i] - at[i])), msg }; })()`);
    said.push(r.msg);
    console.log(`  taken over: ${r.off.toFixed(1)} m — « ${r.msg} »`);
    expect(r.why).toBeNull();
    expect(r.off).toBeLessThan(5);
    expect(r.msg).toMatch(/A388.*(A320)/);
    await app.waitFor(`__bh.fleet.active === "a320"`, 10_000);
    await app.js(HELD_JS);
    await cine?.cue({ kind: "takeover", left: `wing:${m.k}` });
    await film(10, "l'A380 piloté");
    await evidence("w3-4-a380-flown", 200, 8, 160);
    expect(await app.js<boolean>(`__bh.camera.wing.list.every((w) => w.alive)`)).toBeTrue();
    await app.stepDone(`A380 incarné (${r.off.toFixed(1)} m)`);
    await cine?.cue({ kind: "end" });
    await film(5, "fin");
  }, 480_000);
});
