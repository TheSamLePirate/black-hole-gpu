import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { Director } from "./lib/director";

// The combat AI (docs/PLAN-GUERRE-AAA.md, W6 — « adversaires sur AiJet (vrai modèle) ; BFM : break, ciseaux, yo-yo, extension, gestion de
// l'énergie ; niveaux ; ailiers en combat sur la même IA » ; the plan's proof: « e2e dogfight 2v2 »). The fight « dogfight » off Toulon:
// two aggressors on the F-35's real flight model, their brain's manoeuvres (game/bfm.ts, the ace's), against the pilot's wingmen Two and
// Three ordered to engage on the same brain — the pilot turned away south, unhurt, watching: AI against AI, two against two. Two minutes
// of fight, filmed by the director.
//
// In real time (Sam, 1 Dec 2026: « fais cet e2e en temps réel »): the page at ×1, the fight's clock with the wall's (checked, ≥ 0.9).
// Done when: each aggressor flew on its AiJet and at least two kinds of manoeuvre, one of them three; Two and Three at least two each; weapons used (guns
// or missiles); the spectator's chase of a wingman steady (≤ 3 jumps in 6 s — __bh.cam);
// someone hit; nobody under 300 m over the ground, nobody slower than 35 m/s.
// Filmed as a film (Sam, 1 Dec 2026: « plus cinématique, avec des vues missiles et vue cockpit des tirs »): each missile followed from
// behind, each gun's burst from its shooter's cockpit, each kill about its victim (the fight's craft and missiles the free camera's
// subjects — cbt:, msl:), the director's playlist between.
// Duration: about 4 min (kerr-mini, filmed).

describe.skipIf(!E2E)("the dogfight 2v2: aggressors and wingman on the brain", () => {
  let app: App;
  let cine: Director;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-dogfight";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, damage: true, weather: "fair", wind: 0, sound: false, wingmen: 2, f35AiSkill: "ace", f35EnemyMissiles: false, f35Invulnerable: true }); __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    cine = new Director(app, {
      filmDir: process.env.E2E_FILM ?? "remote-results/films/war-dogfight",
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

  test("two aggressors and Two fight on the brain: breaks, yo-yos, scissors, extensions, guns", async () => {
    await app.scenario("Dogfight 2 contre 2 · au large de Toulon · Deux et Trois contre deux agresseurs « as », temps réel");
    app.steps(["le combat lancé", "Deux et Trois engagent", "deux minutes de combat", "le bilan"]);
    await app.step("le combat lancé");
    await app.js(`(__bh.game.fight("dogfight"), 1)`);
    await app.waitFor(`__bh.camera.combat?.status === "run" && __bh.camera.combat.world.targets.length === 2`, 30_000);
    // (the pilot held level north at his height — the bait —, his steps first: E2E-VOLS rule 13)
    await app.js(`(() => { for (let i = 0; i < 10; i++) __bh.step(1 / 30); const c = __bh.camera;
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 0, spd: 230 }); return 1; })()`);
    await app.waitFor(`(__bh.camera.wing?.list.length ?? 0) === 2`, 30_000);
    await app.settled(90_000);
    await app.stepDone("BANDIT 1, BANDIT 2 en face, Deux à côté");

    await app.step("Deux et Trois engagent");
    // (a knife fight — Sam's film: the bandits on their guns (no R-73: two aces shot both wingmen down in thirty seconds, 1 Dec 2026),
    // the wingmen on their AIM-9X and guns, their AIM-120 left aside — the merge, not a shot beyond sight)
    await app.js(`(() => { for (const w of __bh.camera.wing.list) w.aim120 = 0; return 1; })()`);
    const said = await app.js<string>(`__bh.camera.flightOrder("engage")`);
    console.log(`  order: ${said}`);
    // (the pilot out of it — south, away: the two-versus-two his wingmen's and the bandits', AI against AI; he watches)
    await app.js(
      `(() => { const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: Math.PI, spd: 250 }); return 1; })()`,
    );
    const ks = await app.js<number[]>(`__bh.camera.wing.list.map((w) => w.k)`);
    cine.members = ks.map((k) => `wing:${k}`);
    await cine.record();
    await cine.cue({ kind: "start" });
    await app.stepDone(String(said));

    await app.step("deux minutes de combat");
    type Sample = {
      t: number;
      bandits: {
        id: number;
        alive: boolean;
        hp: number;
        agl: number;
        speed: number;
        jet: boolean;
        move: string | null;
        seen: Record<string, number>;
      }[];
      wings: { k: number; alive: boolean; hp: number; speed: number; move: string | null; seen: Record<string, number> }[];
      red: number;
      blue: number;
    };
    const sample = () =>
      app.js<Sample>(`(() => { const c = __bh.camera, W = c.combat.world;
        const bandits = W.targets.filter((q) => q.kind === "fighter" && q.peer === undefined).map((q) => { const B = W.bfmOf(q.id);
          return { id: q.id, alive: q.alive, hp: q.hp, agl: q.p[2] - W.groundZ(q.p[0], q.p[1]), speed: Math.hypot(...q.v), jet: !!q.jet, move: B?.move ?? null, seen: B?.seen ?? {} }; });
        const wings = (c.wing?.list ?? []).map((w) => ({ k: w.k, alive: w.alive, hp: w.hp, speed: w.jet.V, move: w.bfm?.move ?? null, seen: w.bfm ? { ...w.bfm.seen } : {} }));
        return { t: W.t, bandits, wings, red: W.rounds.filter((r) => r.owner === "red").length, blue: W.rounds.filter((r) => r.owner === "blue").length }; })()`);
    let lowB = Infinity,
      slow = Infinity,
      red = 0,
      blue = 0;
    let last: Sample | null = null;
    const first = await sample();
    const wall0 = Date.now();
    const hpB = new Map(first.bandits.map((b) => [b.id, b.hp]));
    const hpW = new Map(first.wings.map((w) => [w.k, w.hp]));
    const end = Date.now() + 120_000;
    let n = 0;
    // (the film's cuts on the fight's events — Sam, 1 Dec 2026: « plus cinématique, avec aussi des vues missiles et vue cockpit des tirs »:
    // a missile launched followed from behind it to its end, a gun's burst from its shooter's cockpit — a wingman's or a bandit's —, a
    // kill seen about the victim; between them the director's playlist; each event shot held 3.5 s at least, a kill's at once)
    type Ev = {
      missiles: { id: number; owner: string; from: number; kind: string }[];
      gun: { who: string; firing: boolean }[];
      dead: string[];
    };
    const events = () =>
      app.js<Ev>(`(() => { const c = __bh.camera, W = c.combat.world;
        const blue = W.rounds.filter((r) => r.owner === "blue").length, red = W.rounds.filter((r) => r.owner === "red").length;
        const gun = [...(c.wing?.list ?? []).filter((w) => w.alive && w.bfm?.move === "guns").map((w) => ({ who: "wing:" + w.k, firing: blue > (window.__dfBlue ?? 0) })),
          ...W.targets.filter((q) => q.alive && q.bfm?.move === "guns").map((q) => ({ who: "cbt:" + q.id, firing: red > (window.__dfRed ?? 0) }))];
        window.__dfBlue = blue; window.__dfRed = red;
        return { missiles: W.missiles.filter((m) => m.alive && !m.remote).map((m) => ({ id: m.id, owner: m.owner, from: m.from, kind: m.kind })), gun,
          dead: [...W.targets.filter((q) => !q.alive && q.peer === undefined).map((q) => "cbt:" + q.id), ...(c.wing?.list ?? []).filter((w) => !w.alive).map((w) => "wing:" + w.k)] }; })()`);
    const seenM = new Set<number>(),
      seenDead = new Set<string>();
    let heldTo = 0;
    const cuts: string[] = [];
    const take = async (sh: Parameters<Director["play"]>[0], urgent = false) => {
      if (!urgent && Date.now() < heldTo) return false;
      await cine.play(sh);
      heldTo = Date.now() + 3500;
      cuts.push(sh.label);
      return true;
    };
    let nextSample = 0;
    let jitter: { counts: Record<string, number> } | null = null;
    while (Date.now() < end) {
      await Bun.sleep(500);
      const E = await events();
      let cut = false;
      // (a kill: about the victim, at once — its fall, its smoke)
      for (const d of E.dead)
        if (!seenDead.has(d)) {
          seenDead.add(d);
          cut = await take(
            { kind: "subject", target: d, view: "around", yaw: 150, pitch: 12, zoom: 3, hold: 6, label: `${d} — shot down` },
            true,
          );
        }
      // (a missile just off its rail: behind it to its end — ours first)
      const fresh = E.missiles
        .filter((m) => !seenM.has(m.id))
        .sort((a, b) => (a.owner === "blue" ? -1 : 1) - (b.owner === "blue" ? -1 : 1));
      for (const m of E.missiles) seenM.add(m.id);
      if (!cut && fresh.length)
        cut = await take({
          kind: "subject",
          target: `msl:${fresh[0]!.id}`,
          view: "chase",
          yaw: 10,
          pitch: 6,
          zoom: 2.2,
          hold: 5,
          label: `missile ${fresh[0]!.kind} — behind it`,
        });
      // (a gun's burst: from its shooter's cockpit — the tracers ahead, the target in them)
      const g = E.gun.find((x) => x.firing);
      if (!cut && g)
        cut = await take({
          kind: "subject",
          target: g.who,
          view: "aboard",
          yaw: 0,
          pitch: -2,
          zoom: 1,
          hold: 4,
          label: `${g.who} — guns, from its cockpit`,
        });
      if (!cut && Date.now() >= heldTo) await cine.tick();
      // (the spectator's chase of a wingman measured — Sam, 1 Dec 2026: « la vue spectateur, quand elle suit un avion, tremble » —: the
      // eye's jumps over its neighbours' frames (__bh.cam), six seconds behind Two, some forty seconds into the fight)
      if (!jitter && Date.now() - wall0 > 40_000) {
        const k0 = (await app.js<number[]>(`__bh.camera.wing.list.filter((w) => w.alive).map((w) => w.k)`))[0];
        if (k0 !== undefined) {
          await take(
            { kind: "subject", target: `wing:${k0}`, view: "chase", zoom: 1.4, hold: 7, label: `wing:${k0} — the chase measured` },
            true,
          );
          await Bun.sleep(800);
          await app.js(`(__bh.cam.start(), 1)`);
          // (six seconds of the chase measured — the report's own clock, not a fixed sleep: the e2e's long-wait ratchet)
          await app.waitFor(`__bh.cam.report().seconds >= 6`, 20_000);
          jitter = await app.js(
            `(() => { const r = __bh.cam.report(); __bh.cam.stop(); return { counts: r.counts, worstJump: r.worstJump, p95Jump: r.p95Jump, frames: r.frames, seconds: r.seconds }; })()`,
          );
          console.log(`  the chase's jitter: ${JSON.stringify(jitter)}`);
        }
      }
      if (Date.now() < nextSample) continue;
      nextSample = Date.now() + 2000;
      const S = await sample();
      last = S;
      for (const b of S.bandits.filter((x) => x.alive)) {
        lowB = Math.min(lowB, b.agl);
        slow = Math.min(slow, b.speed);
      }
      red = Math.max(red, S.red);
      blue = Math.max(blue, S.blue);
      await app.progress(
        `combat ${Math.round(S.t)} s · ${S.bandits.map((b) => `${b.alive ? b.move : "abattu"}`).join(" / ")} · ailiers ${S.wings.map((w) => (w.alive ? w.move : "abattu")).join(" / ")} · obus rouges ${S.red} bleus ${S.blue} · plans ${cuts.length}`,
      );
      if (++n % 12 === 0) await shot(`d${n / 12}-fight`);
    }
    console.log(`  the event cuts (${cuts.length}): ${cuts.join(" | ")}`);
    console.log(`  last: ${JSON.stringify(last)}`);
    console.log(
      `  rounds in the air at most: red ${red}, blue ${blue}; bandits' lowest ${lowB.toFixed(0)} m over the ground, slowest ${slow.toFixed(0)} m/s`,
    );
    await app.stepDone(`${last?.bandits.filter((b) => !b.alive).length ?? 0} abattu(s)`);

    await app.step("le bilan");
    const L = last!;
    // (in real time — Sam, 1 Dec 2026: « fais cet e2e en temps réel » —: the fight's clock ran with the wall's, ×1, nothing frozen)
    const wallS = (Date.now() - wall0) / 1000;
    const fightS = L.t - first.t;
    console.log(`  real time: the fight ran ${fightS.toFixed(1)} s in ${wallS.toFixed(1)} s of the wall (×${(fightS / wallS).toFixed(2)})`);
    expect(fightS / wallS).toBeGreaterThan(0.9);
    // (each on its flight model, two kinds of manoeuvre at least — one shot down early flew few —, one of them three or more)
    for (const b of L.bandits) {
      expect(b.jet).toBeTrue();
      expect(Object.keys(b.seen).length).toBeGreaterThanOrEqual(2);
    }
    expect(Math.max(...L.bandits.map((b) => Object.keys(b.seen).length))).toBeGreaterThanOrEqual(3);
    for (const w of L.wings) expect(Object.keys(w.seen).length).toBeGreaterThanOrEqual(2);
    // (weapons used — the guns, either side's, or the missiles: the bandits do not always reach their envelope in two minutes)
    expect(red + blue + seenM.size).toBeGreaterThan(0);
    // (the chase steady: a frame's jump over its neighbours' at most three times in six seconds)
    expect(jitter).not.toBeNull();
    expect(jitter!.counts.jump ?? 0).toBeLessThanOrEqual(3);
    // (someone hit: a bandit's hp down, or Two's)
    const hit =
      L.bandits.some((b) => b.hp < (hpB.get(b.id) ?? b.hp) || !b.alive) || L.wings.some((w) => w.hp < (hpW.get(w.k) ?? w.hp) || !w.alive);
    expect(hit).toBeTrue();
    expect(lowB).toBeGreaterThan(300);
    expect(slow).toBeGreaterThan(35);
    // (the film cut on its events: at least one missile followed or one burst from a cockpit)
    expect(cuts.some((c) => c.startsWith("missile") || c.includes("from its cockpit"))).toBeTrue();
    await app.stepDone("manœuvres, canons, touches, plans");
  }, 600_000);
});
