import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type Shot } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";
/** The film's limit, its canvas's pixels counted (a final at ratio 2: 4×). */
const LIMIT = promoTimeout(7_200_000);

// F-35s fighting together (docs/PLAN-VIDEOS-PROMO.md PV5, film 4 — Sam, 3 Dec 2026: « vol F-35 combat à plusieurs — war mode au max,
// voltiges, explosions, vitesse, (truc de fou !!) »): the war mode's dogfight off Toulon (war-dogfight's: two aggressors on the real
// flight model and the ace's brain, the pilot's wingmen Two and Three engaged on the same brain — AIM-9X and guns, the bandits on their
// guns —, the pilot invulnerable, no enemy missile) at a July evening's golden hour, filmed frame by frame from the merge:
// the approach played unfilmed until a wingman and a bandit are within 4 km; then cuts on the fight's events, as war-dogfight's —
//   a kill: about the victim at once (the fireball, the wreck burning, its smoke); a missile off its rail: behind it to its end; a gun's
//   burst: from its shooter's cockpit — and between them, every 4 s, a chase of a fighter turning hard (a wingman's, a bandit's) or the
//   group framed.
// Each second the fighters' manoeuvres, their speeds; done when the film holds PROMO_S × fps frames (else 40 s), someone was hit or
// shot down on film, nobody lost, `render.drift` empty, the sound as long as the film.
// Duration: ~15 min (kerr-mini, PROMO_S=20); the final render ~1 h.

const SECONDS = Number(process.env.PROMO_S ?? 40);
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("war");
mkdirSync(DIR, { recursive: true });

describe.skipIf(!E2E)("F-35s fighting together — the dogfight 2v2, filmed from the merge", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(
    `${SECONDS} s of the dogfight: missiles, guns, kills`,
    async () => {
      await app.scenario(`Vidéo promo · PV5-4 · combat F-35 à plusieurs, ${SECONDS} s en ${promoLabel(R)}`);
      app.steps(["le combat lancé", "jusqu'à la rencontre", "le film image par image", "le son et le bilan"]);

      await app.step("le combat lancé");
      await app.js(
        `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, damage: true, weather: "fair", wind: 0, sound: true, wingmen: 2, f35AiSkill: "ace", f35EnemyMissiles: false, f35Invulnerable: true, earthClouds: 0.3 }); __bh.game.setDate("2026-07-10T18:45:00Z"); __bh.refresh(); return 1; })()`,
      );
      await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
      await app.js(`(__bh.game.fight("dogfight"), 1)`);
      await app.waitFor(`__bh.camera.combat?.status === "run" && __bh.camera.combat.world.targets.length === 2`, 30_000);
      await app.js(`(() => { for (let i = 0; i < 10; i++) __bh.step(1 / 30); const c = __bh.camera;
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 0, spd: 230 }); return 1; })()`);
      await app.waitFor(`(__bh.camera.wing?.list.length ?? 0) === 2`, 30_000);
      // (a knife fight: the wingmen on their AIM-9X and guns, the AIM-120 left aside — the merge, not a shot beyond sight)
      await app.js(`(() => { for (const w of __bh.camera.wing.list) w.aim120 = 0; __bh.freeze(true); return 1; })()`);
      const said = await app.js<string>(`__bh.camera.flightOrder("engage")`);
      // (the pilot out of it, south: the two-versus-two his wingmen's and the bandits')
      await app.js(
        `(() => { const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: Math.PI, spd: 250 }); __bh.freeze(true); return 1; })()`,
      );
      await app.stepDone(String(said));

      await app.step("jusqu'à la rencontre");
      // (the fight played unfilmed, a second a call, until a wingman and a bandit are within 4 km — 90 s of fight at most)
      const CLOSEST = `(() => { const W = __bh.camera.combat.world, ws = (__bh.camera.wing?.list ?? []).filter((w) => w.alive).map((w) => __bh.film.subject("wing:" + w.k));
      const bs = W.targets.filter((q) => q.alive && q.kind === "fighter" && q.peer === undefined).map((q) => __bh.film.subject("cbt:" + q.id));
      let d = 1e9; for (const a of ws) for (const b of bs) if (a && b) d = Math.min(d, Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2])); return d; })()`;
      let d = await app.js<number>(CLOSEST);
      let played = 0;
      while (d > 4000 && played < 90) {
        d = await app.js<number>(`(() => { for (let i = 0; i < 30; i++) __bh.step(1 / 30); __bh.freeze(true); return ${CLOSEST}; })()`);
        played++;
        if (played % 10 === 0) console.log(`  ${played} s of fight · ${(d / 1000).toFixed(1)} km apart`);
      }
      expect(d).toBeLessThan(4000);
      await app.settled(60_000);
      await app.stepDone(`${played} s de combat joués, ${(d / 1000).toFixed(1)} km`);

      await app.step("le film image par image");
      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R });
      type Ev = {
        missiles: { id: number; owner: string; kind: string }[];
        gun: { who: string; firing: boolean }[];
        dead: string[];
        fighters: string[];
        hits: number;
      };
      const events = () =>
        app.js<Ev>(`(() => { const c = __bh.camera, W = c.combat.world;
        const blue = W.rounds.filter((r) => r.owner === "blue").length, red = W.rounds.filter((r) => r.owner === "red").length;
        const gun = [...(c.wing?.list ?? []).filter((w) => w.alive && w.bfm?.move === "guns").map((w) => ({ who: "wing:" + w.k, firing: blue > (window.__pwBlue ?? 0) })),
          ...W.targets.filter((q) => q.alive && q.bfm?.move === "guns").map((q) => ({ who: "cbt:" + q.id, firing: red > (window.__pwRed ?? 0) }))];
        window.__pwBlue = blue; window.__pwRed = red;
        const fighters = [...(c.wing?.list ?? []).filter((w) => w.alive).map((w) => "wing:" + w.k),
          ...W.targets.filter((q) => q.alive && q.kind === "fighter" && q.peer === undefined).map((q) => "cbt:" + q.id)];
        const hp = [...W.targets.filter((q) => q.kind === "fighter" && q.peer === undefined).map((q) => q.hp), ...(c.wing?.list ?? []).map((w) => w.hp)];
        return { missiles: W.missiles.filter((m) => m.alive && !m.remote).map((m) => ({ id: m.id, owner: m.owner, kind: m.kind })), gun, fighters,
          dead: [...W.targets.filter((q) => !q.alive && q.peer === undefined).map((q) => "cbt:" + q.id), ...(c.wing?.list ?? []).filter((w) => !w.alive).map((w) => "wing:" + w.k)],
          hits: hp.filter((h) => h < 1).length }; })()`);
      const seenM = new Set<number>();
      const seenDead = new Set<string>();
      const cuts: { t: number; what: string }[] = [];
      let heldTo = 0;
      let between = 0;
      let hits = 0;
      const take = async (t: number, s: Shot, hold: number, urgent = false) => {
        if (!urgent && t < heldTo) return false;
        await D.play({ ...s, preroll: 0 } as Shot);
        heldTo = t + hold;
        cuts.push({ t, what: s.label });
        console.log(`  ✂ ${t.toFixed(2)} s · ${s.label}`);
        return true;
      };
      const checks: { t: number; lost: string | null }[] = [];
      await take(0, { kind: "subject", target: "wing:2", view: "chase", zoom: 1.6, hold: 99, label: "Two, into the merge" }, 3.5, true);
      await D.roll(SECONDS, async (t) => {
        const E = await events();
        hits = Math.max(hits, E.hits + E.dead.length);
        let cut = false;
        for (const dd of E.dead)
          if (!seenDead.has(dd)) {
            seenDead.add(dd);
            cut = await take(
              t,
              { kind: "subject", target: dd, view: "around", yaw: 150, pitch: 12, zoom: 3, hold: 99, label: `${dd} — shot down` },
              5,
              true,
            );
          }
        const fresh = E.missiles
          .filter((m) => !seenM.has(m.id))
          .sort((a, b) => (a.owner === "blue" ? -1 : 1) - (b.owner === "blue" ? -1 : 1));
        for (const m of E.missiles) seenM.add(m.id);
        if (!cut && fresh.length)
          cut = await take(
            t,
            {
              kind: "subject",
              target: `msl:${fresh[0]!.id}`,
              view: "chase",
              yaw: 10,
              pitch: 6,
              zoom: 2.2,
              hold: 99,
              label: `${fresh[0]!.kind} — behind it`,
            },
            4.5,
          );
        const g = E.gun.find((x) => x.firing);
        if (!cut && g)
          cut = await take(
            t,
            {
              kind: "subject",
              target: g.who,
              view: "aboard",
              yaw: 0,
              pitch: -2,
              zoom: 1,
              hold: 99,
              label: `${g.who} — guns, from its cockpit`,
            },
            3,
          );
        // (between the events, every 4 s: a fighter chased, in turn — the fight framed together showed them specks kilometres apart
        // over an empty sky: run 2, 3 Dec 2026)
        if (!cut && t >= heldTo && E.fighters.length) {
          const who = E.fighters[between % E.fighters.length]!;
          const s: Shot = {
            kind: "subject",
            target: who,
            view: "chase",
            yaw: between % 2 ? 25 : -20,
            pitch: 8,
            zoom: 1.5,
            hold: 99,
            label: `${who} turning hard`,
          };
          between++;
          await take(t, s, 4);
        }
        if (Math.round(t * D.fps) % D.fps === 0) {
          const lost = await app.js<string | null>(`document.querySelector(".craft-lost")?.textContent ?? null`);
          checks.push({ t, lost });
          console.log(
            `  t ${t.toFixed(0)} s · ${E.fighters.length} fighters · ${E.missiles.length} missiles · hits ${hits}${lost ? ` · LOST: ${lost}` : ""}`,
          );
        }
      });
      writeFileSync(join(DIR, "cuts-events.json"), `${JSON.stringify(cuts, null, 1)}\n`);
      await app.stepDone(`${cuts.length} plans, ${seenDead.size} abattus, ${seenM.size} missiles`);

      await app.step("le son et le bilan");
      const n = Math.round(SECONDS * D.fps);
      for (const f of [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95]) {
        const k = Math.max(1, Math.min(n, Math.round(f * n)));
        writeFileSync(join(DIR, `frame-${f}.png`), readFileSync(join(DIR, "frames", `${String(k).padStart(5, "0")}.png`)));
      }
      const out = await D.stop();
      const cuts2 = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
      expect(cuts2.frames).toBe(n);
      expect(cuts2.render.drift).toEqual([]);
      const kernels = promoKernels(cuts2); // every kernel compiled, the frames held for them, the data given up on (Sam, 3 Dec 2026)
      console.log(kernels.line);
      expect(kernels.failed).toEqual([]);
      expect(cuts2.audio?.frames).toBe(cuts2.frames);
      expect(checks.every((c) => !c.lost)).toBe(true);
      expect(hits).toBeGreaterThan(0);
      expect(out).toBeTruthy();
      await app.stepDone(`${out} · ${(cuts2.frames / cuts2.fps).toFixed(1)} s`);
    },
    LIMIT,
  );
});
