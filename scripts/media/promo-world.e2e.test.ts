import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";
/** The film's limit, its canvas's pixels counted (a final at ratio 2: 4×). */
const LIMIT = promoTimeout(7_200_000);

// Flying anywhere on the Earth (docs/PLAN-VIDEOS-PROMO.md PV5, film 2 — Sam, 3 Dec 2026: « vol casual partout dans le monde
// (magnifique) »): an F-35 at an easy 170 m/s past six of the world's sights, each at its own golden hour, a cut in place and time
// between them — the Matterhorn, the Grand Canyon, Mount Fuji, Rio's Corcovado, the Geirangerfjord, Kauai's Na Pali coast. At each the
// jet placed before the sight on a line passing it (`side` metres off, the sight on its left when positive), its height over the sea
// held by the autopilot, the relief under its start converged first (frames drawn, none captured: `flyAt` takes a height over the
// ground — over a relief not yet in, it is wrong); filmed frame by frame: behind the jet with the sight beyond (`poi`), then beside it on the side away from the sight (`track`, tail to nose).
// Each second the jet's place, height and speed. Done when every sight was flown past (the jet within 2.5 km of it, the closest),
// the jet flying throughout (no crash, nothing lost), `render.drift` empty, the sound as long as the film.
// Duration: ~15 min (kerr-mini, PROMO_S=24: the shots scaled); the final render with the data waited for ~1 h.

const SECONDS = Number(process.env.PROMO_S ?? 48);
const K = SECONDS / 48;
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("world");
mkdirSync(DIR, { recursive: true });
const SPEED = 170;

interface Sight {
  name: string;
  /** the sight framed (its top, over the sea [m]) */
  mark: { lat: number; lon: number; h: number };
  /** the flight's heading [°], its height over the sea [m] */
  hdg: number;
  msl: number;
  /** the line's offset from the sight [m] (positive: the line to its right — the sight on the jet's left), the start before it [m] */
  side: number;
  back: number;
  /** its golden hour (UTC) */
  utc: string;
  clouds: number;
}
const SIGHTS: Sight[] = [
  {
    name: "the Matterhorn",
    mark: { lat: 45.9763, lon: 7.6586, h: 4478 },
    hdg: 330,
    msl: 4650,
    side: 900,
    back: 1500,
    utc: "2026-07-10T18:40:00Z",
    clouds: 0.2,
  },
  {
    name: "the Grand Canyon",
    mark: { lat: 36.098, lon: -112.096, h: 1500 },
    hdg: 280,
    msl: 2700,
    side: 0,
    back: 700,
    utc: "2026-07-11T02:05:00Z",
    clouds: 0.15,
  },
  {
    name: "Mount Fuji",
    mark: { lat: 35.3606, lon: 138.7274, h: 3776 },
    hdg: 90,
    msl: 3950,
    side: -1200,
    back: 1400,
    utc: "2026-07-10T09:20:00Z",
    clouds: 0.3,
  },
  {
    name: "Rio's Corcovado",
    mark: { lat: -22.9519, lon: -43.2105, h: 740 },
    hdg: 60,
    msl: 900,
    side: 600,
    back: 1500,
    utc: "2026-07-10T19:50:00Z",
    clouds: 0.2,
  },
  {
    name: "the Geirangerfjord",
    mark: { lat: 62.1015, lon: 7.094, h: 0 },
    hdg: 300,
    msl: 1700,
    side: 0,
    back: 600,
    // (19:15 local: at 21:30 the fjord lay in its walls' shadow, the jet over a block of dark rock — run 1)
    utc: "2026-07-10T17:15:00Z",
    clouds: 0.25,
  },
  {
    name: "Kauai's Na Pali coast",
    mark: { lat: 22.17, lon: -159.65, h: 600 },
    hdg: 60,
    msl: 500,
    side: -1500,
    back: 1400,
    utc: "2026-07-11T04:35:00Z",
    clouds: 0.3,
  },
];

/** a place `d` metres along a heading and `s` metres to its right from (lat, lon) — flat, over a few km */
const offset = (lat: number, lon: number, hdg: number, d: number, s: number) => {
  const h = (hdg * Math.PI) / 180;
  const n = d * Math.cos(h) - s * Math.sin(h);
  const e = d * Math.sin(h) + s * Math.cos(h);
  return { lat: lat + n / 111_195, lon: lon + e / (111_195 * Math.cos((lat * Math.PI) / 180)) };
};

describe.skipIf(!E2E)("flying anywhere — an F-35 past six of the world's sights", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(
    `~${SECONDS} s: the Matterhorn, the Grand Canyon, Fuji, Rio, Geiranger, Na Pali`,
    async () => {
      await app.scenario(`Vidéo promo · PV5-2 · voler partout dans le monde, ~${SECONDS} s en ${promoLabel(R)}`);
      app.steps(["le F-35", "les six lieux", "le son et le bilan"]);

      await app.step("le F-35");
      await app.js(
        `(() => { Object.assign(__bh.settings, { vessel: "f35", traffic: false, weather: "fair", wind: 1, wingmen: 0, damage: false }); __bh.refresh(); return 1; })()`,
      );
      await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
      await app.stepDone("F-35, sans dégâts");

      await app.step("les six lieux");
      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R });
      const passed: { name: string; closestM: number }[] = [];
      const checks: { t: number; lost: string | null; alt: number | null; gs: number | null }[] = [];
      for (const [i, s] of SIGHTS.entries()) {
        // (the start, its relief converged — none captured —, the jet placed at its height over the sea there, the holds set)
        const start = offset(s.mark.lat, s.mark.lon, s.hdg, -s.back, s.side);
        await app.js(
          `(() => { __bh.game.setDate(${JSON.stringify(s.utc)}); __bh.settings.earthClouds = ${s.clouds}; __bh.game.flyAt(${start.lat}, ${start.lon}, 800, ${s.hdg}, ${SPEED}); __bh.freeze(true); __bh.refresh(); return 1; })()`,
        );
        let g = Number.NaN;
        let still = 0;
        const t0 = performance.now();
        while (performance.now() - t0 < 30_000 && still < 4) {
          const v = await app.js<number>(`(() => { __bh.film.converge(1); return __bh.sys.groundAt(${start.lat}, ${start.lon}); })()`);
          still = Math.abs(v - g) < 1 ? still + 1 : 0;
          g = v;
          await Bun.sleep(250);
        }
        const N = await app.js<number>(`__bh.sys.geoid(${start.lat}, ${start.lon})`);
        const agl = s.msl + N - g;
        console.log(
          `  ▶ ${i + 1}/${SIGHTS.length} · ${s.name} · ground ${g.toFixed(0)} m (ellipsoid), ${agl.toFixed(0)} m over it · ${s.utc}`,
        );
        expect(agl).toBeGreaterThan(80);
        await app.js(
          `(() => { __bh.game.flyAt(${start.lat}, ${start.lon}, ${agl}, ${s.hdg}, ${SPEED}); __bh.camera.apSet({ ap: true, athr: true, alt: ${s.msl}, hdg: (${s.hdg} * Math.PI) / 180, spd: ${SPEED} }); __bh.freeze(true); return 1; })()`,
        );
        const hold = Math.round(8 * K * D.fps) / D.fps;
        await D.program([
          {
            kind: "poi",
            at: s.mark,
            yaw: [0, 16],
            pitch: 6,
            dist: [62, 46],
            aim: 0.55,
            hold: hold * 0.55,
            label: `${s.name}: behind the jet, the sight beyond`,
          },
          // (then beside it, on the side away from the sight, sliding from its tail to its nose: the jet with the sight beyond it — a
          // fly-by's eye at the jet's level saw it come over the sky, the sight out of the frame, then the ground streak past: run 1)
          {
            kind: "track",
            side: (s.side < 0 ? -1 : 1) * 55,
            up: [16, 6],
            along: [-50, 12],
            fov: [42, 36],
            lag: 0,
            shake: 0.05,
            hold: 99,
            label: `${s.name}: beside the jet, the sight beyond`,
          },
        ]);
        let closest = Number.POSITIVE_INFINITY;
        await D.roll(hold, async (t) => {
          const k = await app.js<{ lat: number; lon: number; alt: number; gs: number } | null>(`__bh.camera.geoNow()`);
          if (k) {
            const dn = (k.lat - s.mark.lat) * 111_195,
              de = (k.lon - s.mark.lon) * 111_195 * Math.cos((s.mark.lat * Math.PI) / 180);
            closest = Math.min(closest, Math.hypot(dn, de));
          }
          if (Math.round(t * D.fps) % D.fps !== 0) return;
          const lost = await app.js<string | null>(`document.querySelector(".craft-lost")?.textContent ?? null`);
          checks.push({ t, lost, alt: k?.alt ?? null, gs: k?.gs ?? null });
          console.log(
            `  t ${t.toFixed(0)} s · ${s.name} · ${k ? `${k.alt.toFixed(0)} m · ${k.gs.toFixed(0)} m/s` : "—"} · ${(closest / 1000).toFixed(2)} km at the closest${lost ? ` · LOST: ${lost}` : ""}`,
          );
        });
        passed.push({ name: s.name, closestM: Math.round(closest) });
      }
      writeFileSync(join(DIR, "sights.json"), `${JSON.stringify(passed, null, 1)}\n`);
      await app.stepDone(passed.map((p) => `${p.name} ${(p.closestM / 1000).toFixed(1)} km`).join(" · "));

      await app.step("le son et le bilan");
      const P = { frames: D.filmed };
      SIGHTS.forEach((_, i) => {
        const k = Math.max(1, Math.round(((i + 0.5) / SIGHTS.length) * P.frames));
        writeFileSync(join(DIR, `sight-${i + 1}.png`), readFileSync(join(DIR, "frames", `${String(k).padStart(5, "0")}.png`)));
      });
      const out = await D.stop();
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
      console.log(`  cuts.json: frames ${cuts.frames}, sound ${JSON.stringify(cuts.audio)}`);
      expect(passed.every((p) => p.closestM < 2500)).toBe(true);
      expect(checks.every((c) => !c.lost)).toBe(true);
      expect(cuts.render.drift).toEqual([]);
      const kernels = promoKernels(cuts); // every kernel compiled, the frames held for them, the data given up on (Sam, 3 Dec 2026)
      console.log(kernels.line);
      expect(kernels.failed).toEqual([]);
      expect(cuts.audio?.frames).toBe(cuts.frames);
      expect(out).toBeTruthy();
      await app.stepDone(`${out} · ${(cuts.frames / cuts.fps).toFixed(1)} s`);
    },
    LIMIT,
  );
});
