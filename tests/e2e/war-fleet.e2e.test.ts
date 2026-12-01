import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { Director } from "./lib/director";
import { HELD_JS } from "./lib/held";

// The air fleet and its craft taken over (docs/PLAN-GUERRE-AAA.md, W1 — controller/airfleet.ts): an F-35 off Toulon, two AI
// wingmen in the diamond and an A320 added (the AI flying it on its own aerodynamics, three spans out); the pilot takes over
// Two (an F-35), then the A320 (his F-35s escorting it), then the F-35 he left — each time put in its pose and speed, the craft
// he leaves flown on by the AI in the place he took, all alive, the formation held.
//
// Done when: the A320 holds its place; each take-over puts the pilot within 5 m of the member's pose, at its speed (±3 m/s), in its
// type; the craft left is an AI member of its type where the pilot was; after each, every member alive and back in its place.
// Filmed (E2E_CINEMA=0: not): the director's shots cut on its events, the raster film in E2E_FILM (lib/director.ts).
// Duration: about 5 min (filmed; 3 min not).

const D = Math.PI / 180;

describe.skipIf(!E2E)("the air fleet: an A320 added, its members taken over", () => {
  let app: App;
  // (the captures out of the tree — light JPEG stills for docs/progress are chosen by hand: Sam removed heavy images, 29 Nov)
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-fleet";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.shot(`${shots}/${name}.png`);
  };
  /** the film's director (Sam, 1 Dec 2026: a real-time flight filmed, its shots cut on its events — lib/director.ts; E2E_CINEMA=0: off);
   *  the film in E2E_FILM (default remote-results/films/war-fleet: kerr-mini brings it back with the job's artifacts) */
  let cine: Director | null = null;
  const member = (k: number) =>
    app.js<{ type: string; p: number[]; v: number[]; alive: boolean; dist: number; name: string } | null>(
      `(() => { const w = __bh.camera.wing?.list.find((x) => x.k === ${k}); if (!w) return null;
        return { type: w.jet.prof.id, p: [...w.jet.p], v: [...w.jet.v], alive: w.alive, dist: w.dist, name: w.cs ?? String(w.k) }; })()`,
    );
  const gap = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  const speed = (v: number[]) => Math.hypot(v[0]!, v[1]!, v[2]!);
  /** every member alive, each within `m` of its place — waited for, the count said every 2 s */
  const formed = async (label: string, m: number, timeout = 60_000) => {
    const t0 = Date.now();
    for (;;) {
      const s = await app.js<{ k: number; alive: boolean; dist: number; type: string }[]>(
        `__bh.camera.wing.list.map((w) => ({ k: w.k, alive: w.alive, dist: Math.round(w.dist), type: w.jet.prof.id }))`,
      );
      const worst = Math.max(...s.map((w) => w.dist));
      await app.progress(`${label} : écart max ${worst} m / ${m} m`, s.map((w) => `${w.k}:${w.type} ${w.dist} m`).join(" · "));
      if (s.every((w) => w.alive) && worst < m) return s;
      if (Date.now() - t0 > timeout) throw new Error(`${label}: not in formation after ${timeout / 1000} s — ${JSON.stringify(s)}`);
      await Bun.sleep(2000);
      await cine?.tick();
    }
  };
  /** the view from behind and above the whole formation */
  const overview = async (name: string, dist: number) => {
    await cine?.aboard();
    await app.js(`(() => { __bh.settings.shipMount = "around"; __bh.refresh(); return 1; })()`);
    await Bun.sleep(800);
    await app.js(`(() => { Object.assign(__bh.camera.outside, { yaw: 160, pitch: 18, dist: ${dist} }); return 1; })()`);
    await Bun.sleep(1500);
    await shot(name);
    await app.js(`(() => { __bh.settings.shipMount = "cockpit"; __bh.refresh(); return 1; })()`);
  };

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, damage: false, weather: "fair", wind: 0, sound: false, wingmen: 0, formShape: "diamond", formSpacing: "normal" }); __bh.game.setDate("2026-07-10T10:00:00Z"); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    if (process.env.E2E_CINEMA !== "0")
      cine = new Director(app, {
        filmDir: process.env.E2E_FILM ?? "remote-results/films/war-fleet",
        span: 150,
        log: (t) => console.log(`  ${t}`),
      });
  }, 240_000);
  /** the film's time between steps: the page flying on, the director cutting (none filmed: no wait) */
  const film = async (seconds: number) => {
    if (!cine) return;
    const end = Date.now() + seconds * 1000;
    while (Date.now() < end) {
      await Bun.sleep(1000);
      await cine.tick();
    }
  };
  afterAll(async () => {
    const f = await cine?.stop().catch(() => null);
    if (f) console.log(`  the film: ${f}`);
    app?.close();
    stopServer();
  });

  test("the fleet formed, then each member taken over", async () => {
    await app.scenario("Toulon, 3 000 m · F-35 + 2 ailiers + A320");
    app.steps(["placé au large de Toulon", "A320 ajouté, formation", "incarner Deux (F-35)", "incarner l'A320", "revenir au F-35"]);

    await app.step("placé au large de Toulon");
    // (over the sea south of Toulon, 3 000 m, east at 170 m/s — under the A320's VMO once it leads (≈ 285 kt indicated); the holds engaged — each toggled from off, checked)
    // (placed and held in one call — no wait between: E2E-VOLS rule 13, no glide at idle after flyAt)
    // (ten steps, then apSet — E2E-VOLS §5.7: the holds refused before the first step in plane mode; apSet, not the toggle)
    await app.js(`(() => { __bh.game.flyAt(42.85, 5.95, 3000, 90, 170); const c = __bh.camera;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: Math.PI / 2, spd: 170 });
      __bh.settings.wingmen = 2; return 1; })()`);
    expect(await app.js<boolean>(`__bh.camera.jetModes.alt !== null && __bh.camera.jetModes.spd !== null`)).toBeTrue();
    await app.waitFor(`__bh.camera.wing?.list.length === 2`, 15_000);
    // (the film from here: the raster image live, the opening shots)
    await cine?.record();
    if (cine) cine.members = ["wing:2", "wing:3"];
    await cine?.cue({ kind: "start" });
    await film(10);
    await app.stepDone("F-35 à 3 000 m, deux ailiers");

    await app.step("A320 ajouté, formation");
    expect(await app.js<string | null>(`__bh.camera.fleetAdd("a320")`)).toBeNull();
    if (cine) cine.members = ["wing:2", "wing:3", "wing:5"];
    await cine?.cue({ kind: "join", target: "wing:5" });
    const formedA = await formed("A320 en place", 80, 120_000);
    await cine?.cue({ kind: "formed" });
    await film(12);
    expect(formedA.find((w) => w.k === 5)?.type).toBe("a320");
    await app.settled(90_000);
    await overview("w1-1-formation-f35-lead", 260);
    await app.stepDone(`formation tenue : ${formedA.map((w) => `${w.k} ${w.dist} m`).join(", ")}`);

    // the take-overs: the pilot to the member's pose, the craft left an AI member in its place
    // (filmed: the member about to be taken, then the pilot's own view back; the poses read just before and after the take-over in the
    // same page call — no frame between: exact, whatever the frame rate)
    const takeOver = async (k: number, want: string) => {
      await cine?.cue({ kind: "before-takeover", target: `wing:${k}` });
      await film(3);
      await cine?.aboard();
      type P = { type: string; p: number[]; v: number[] };
      const r = await app.js<{ why: string | null; before: P; m: P & { alive: boolean }; now: P; left: P & { alive: boolean } }>(`(() => {
        const own = () => { const o = __bh.camera.netOwn(); return { type: __bh.fleet.active, p: [...o.p], v: [...o.v] }; };
        const mem = () => { const w = __bh.camera.wing.list.find((x) => x.k === ${k}); return { type: w.jet.prof.id, p: [...w.jet.p], v: [...w.jet.v], alive: w.alive }; };
        const before = own(), m = mem(); const why = __bh.camera.possess(${k}); return { why, before, m, now: own(), left: mem() }; })()`);
      const { before, m, now, left } = r;
      expect(m.alive).toBeTrue();
      expect(r.why).toBeNull();
      await cine?.cue({ kind: "takeover", left: `wing:${k}` });
      const offPose = gap(now.p, m.p);
      const dV = Math.abs(speed(now.v) - speed(m.v));
      const leftOff = gap(left.p, before.p);
      console.log(
        `  took over ${k} (${m.type}): the pilot ${offPose.toFixed(1)} m from its pose, ΔV ${dV.toFixed(2)} m/s; the ${left.type} left ${leftOff.toFixed(0)} m from where he was`,
      );
      expect(now.type).toBe(want);
      expect(offPose).toBeLessThan(5);
      expect(dV).toBeLessThan(1);
      expect(left.type).toBe(before.type);
      expect(left.alive).toBeTrue();
      expect(leftOff).toBeLessThan(5);
      return { offPose, dV };
    };

    await app.step("incarner Deux (F-35)");
    await takeOver(2, "f35");
    await app.js(
      `(() => { const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: Math.PI / 2, spd: 170 }); return 1; })()`,
    );
    const f2 = await formed("après Deux", 80, 120_000);
    await film(10);
    await app.stepDone(`Deux incarné ; ${f2.map((w) => `${w.k}:${w.type} ${w.dist} m`).join(", ")}`);

    await app.step("incarner l'A320");
    await takeOver(5, "a320");
    await app.waitFor(`!!__bh.camera.a320`, 10_000);
    // (its holds where it flies — the AP1 accepted 5 s after a placing: lib/held.ts steps 6 s first)
    await app.js(HELD_JS);
    expect(await app.js<boolean>(`!!__bh.camera.a320Fmgc?.ap && !!__bh.camera.a320Fmgc?.athr`)).toBeTrue();
    // (in the air on its own systems: its engines running — not on the ground)
    expect(await app.js<boolean>(`!__bh.camera.ourLanded && !__bh.camera.rolling`)).toBeTrue();
    const fA = await formed("F-35 sur l'A320", 120, 150_000);
    await film(14);
    expect(fA.filter((w) => w.type === "f35").length).toBe(3);
    await app.settled(90_000);
    await shot("w1-2-a320-cockpit");
    await overview("w1-3-formation-a320-lead", 320);
    const h = await app.js<number>(`__bh.camera.geoNow().alt`);
    console.log(`  the A320 flown at ${Math.round(h)} m`);
    // (its level held on its AP: 3 000 m within 200 m — at 220 m/s, over its VMO, it had climbed to 3 600 m)
    expect(Math.abs(h - 3000)).toBeLessThan(200);
    await app.stepDone(`A320 incarné à ${Math.round(h)} m ; escorte ${fA.map((w) => `${w.k} ${w.dist} m`).join(", ")}`);

    await app.step("revenir au F-35");
    await takeOver(5, "f35");
    const back = (await member(5))!;
    expect(back.type).toBe("a320");
    // (the airliner's callsign carried with it)
    expect(back.name).toBe("AFR105");
    await app.js(
      `(() => { const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: Math.PI / 2, spd: 170 }); return 1; })()`,
    );
    const fB = await formed("retour F-35", 100, 150_000);
    await film(10);
    await overview("w1-4-back-in-f35", 280);
    await app.stepDone(`F-35 repris ; ${fB.map((w) => `${w.k}:${w.type} ${w.dist} m`).join(", ")}`);
    await cine?.cue({ kind: "end" });
    await film(6);
    void D;
  }, 600_000);
});
