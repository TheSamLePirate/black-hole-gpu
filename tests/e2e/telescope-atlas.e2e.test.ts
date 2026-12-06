import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import type { SurveyId } from "../../src/telescope/surveys";
import { App, E2E, stopServer } from "./lib/app";

// Grand Astronomical Atlas E2E (local Mac):
// Part 1: Solar System & Wormhole in-game telescope views (Moon, Wormhole/Gargantua, Mars, Jupiter, Saturn)
// Part 2: 22 Deep-Sky Messier & Milky Way plates across all 6 CDS surveys and zoom levels (0.08° to 18°)

const OUT = process.env.E2E_SHOTS || "docs/progress/telescope/atlas";

interface BodyShot {
  file: string;
  title: string;
  target: string;
  /** optional starting date [ISO UTC] so planets in solar conjunction (like Mars Jan 2026) are in season */
  dateUtc?: string;
  /** optional override FOV [deg] after aim("best") */
  fovDeg?: number;
  /** also enable DSS2 behind the body to prove foreground depth occlusion */
  deepSkyBehind?: boolean;
}

const BODY_SHOTS: BodyShot[] = [
  {
    file: "body-moon.png",
    title: "La Lune (cratères + ciel profond DSS2 derrière)",
    target: "Moon",
    dateUtc: "2026-01-10T21:00:00Z",
    fovDeg: 1.1,
    deepSkyBehind: true,
  },
  { file: "body-wormhole.png", title: "Trou de ver (Gargantua au-delà)", target: "Gargantua", dateUtc: "2026-01-10T21:00:00Z" },
  { file: "body-mars.png", title: "Mars (opposition fév. 2027)", target: "Mars", dateUtc: "2027-02-19T22:00:00Z", fovDeg: 0.04 },
  { file: "body-jupiter.png", title: "Jupiter & lunes galiléennes", target: "Jupiter", dateUtc: "2026-01-10T21:00:00Z", fovDeg: 0.08 },
  { file: "body-saturn.png", title: "Saturne & ses anneaux", target: "Saturn", dateUtc: "2026-01-10T21:00:00Z", fovDeg: 0.05 },
];

interface AtlasShot {
  file: string;
  title: string;
  dateUtc: string;
  target: string; // Messier ID or "coord"
  raDeg?: number;
  decDeg?: number;
  fovDeg: number;
  survey: SurveyId;
  skyLines?: boolean;
}

const DEEP_SHOTS: AtlasShot[] = [
  // Winter sky (Jan 10, 2026)
  {
    file: "m31-andromeda-dss2-4deg.png",
    title: "M31 Andromède · DSS2 (4°)",
    dateUtc: "2026-01-10T20:00:00Z",
    target: "M31",
    fovDeg: 4.0,
    survey: "dss2",
  },
  {
    file: "m31-andromeda-allwise-3deg.png",
    title: "M31 Andromède · AllWISE IR (3°)",
    dateUtc: "2026-01-10T20:00:00Z",
    target: "M31",
    fovDeg: 3.0,
    survey: "allwise",
  },
  {
    file: "m33-triangulum-dss2-1.5deg.png",
    title: "M33 Triangle · DSS2 (1,5°)",
    dateUtc: "2026-01-10T20:00:00Z",
    target: "M33",
    fovDeg: 1.5,
    survey: "dss2",
  },
  {
    file: "m45-pleiades-dss2-2deg.png",
    title: "M45 Pléiades · DSS2 (2,2°)",
    dateUtc: "2026-01-10T21:00:00Z",
    target: "M45",
    fovDeg: 2.2,
    survey: "dss2",
  },
  {
    file: "m45-pleiades-panstarrs-0.8deg.png",
    title: "M45 Pléiades · Pan-STARRS HR (0,8°)",
    dateUtc: "2026-01-10T21:00:00Z",
    target: "M45",
    fovDeg: 0.8,
    survey: "panstarrs",
  },
  {
    file: "m42-orion-panstarrs-0.45deg.png",
    title: "M42 Trapèze d'Orion · Pan-STARRS HR (0,45°)",
    dateUtc: "2026-01-10T22:00:00Z",
    target: "M42",
    fovDeg: 0.45,
    survey: "panstarrs",
  },
  {
    file: "m42-orion-allwise-2deg.png",
    title: "M42 Orion · AllWISE IR (2°)",
    dateUtc: "2026-01-10T22:00:00Z",
    target: "M42",
    fovDeg: 2.0,
    survey: "allwise",
  },
  {
    file: "orion-barnard-halpha-14deg.png",
    title: "Boucle de Barnard · H-α (14°)",
    dateUtc: "2026-01-10T22:00:00Z",
    target: "coord",
    raDeg: 85.0,
    decDeg: -2.0,
    fovDeg: 14.0,
    survey: "halpha",
    skyLines: true,
  },
  {
    file: "m1-crab-panstarrs-0.18deg.png",
    title: "M1 Crabe · Pan-STARRS HR (0,18°)",
    dateUtc: "2026-01-10T22:00:00Z",
    target: "M1",
    fovDeg: 0.18,
    survey: "panstarrs",
  },

  // Spring sky (May 15, 2026) — Galaxies season!
  {
    file: "m81-m82-dss2-1.3deg.png",
    title: "M81 & M82 (Bode & Cigare) · DSS2 (1,3°)",
    dateUtc: "2026-05-15T22:00:00Z",
    target: "coord",
    raDeg: 148.92,
    decDeg: 69.37,
    fovDeg: 1.3,
    survey: "dss2",
  },
  {
    file: "m82-cigar-panstarrs-0.22deg.png",
    title: "M82 Cigare · Pan-STARRS HR (0,22°)",
    dateUtc: "2026-05-15T22:00:00Z",
    target: "M82",
    fovDeg: 0.22,
    survey: "panstarrs",
  },
  {
    file: "m51-whirlpool-panstarrs-0.28deg.png",
    title: "M51 Tourbillon · Pan-STARRS HR (0,28°)",
    dateUtc: "2026-05-15T23:00:00Z",
    target: "M51",
    fovDeg: 0.28,
    survey: "panstarrs",
  },
  {
    file: "m101-pinwheel-panstarrs-0.45deg.png",
    title: "M101 Moulinet · Pan-STARRS HR (0,45°)",
    dateUtc: "2026-05-15T23:00:00Z",
    target: "M101",
    fovDeg: 0.45,
    survey: "panstarrs",
  },
  {
    file: "m64-blackeye-panstarrs-0.22deg.png",
    title: "M64 Œil noir · Pan-STARRS HR (0,22°)",
    dateUtc: "2026-05-15T22:30:00Z",
    target: "M64",
    fovDeg: 0.22,
    survey: "panstarrs",
  },
  {
    file: "m104-sombrero-panstarrs-0.22deg.png",
    title: "M104 Sombrero · Pan-STARRS HR (0,22°)",
    dateUtc: "2026-05-15T22:00:00Z",
    target: "M104",
    fovDeg: 0.22,
    survey: "panstarrs",
  },

  // Summer sky (Jun–Jul 2026) — Globulars, Planetaries & Galactic Center
  {
    file: "m13-hercules-panstarrs-0.35deg.png",
    title: "M13 Hercule · Pan-STARRS HR (0,35°)",
    dateUtc: "2026-06-15T23:00:00Z",
    target: "M13",
    fovDeg: 0.35,
    survey: "panstarrs",
  },
  {
    file: "m57-ring-panstarrs-0.08deg.png",
    title: "M57 Anneau · Pan-STARRS HR (0,08°)",
    dateUtc: "2026-06-15T23:30:00Z",
    target: "M57",
    fovDeg: 0.08,
    survey: "panstarrs",
  },
  {
    file: "m27-dumbbell-panstarrs-0.22deg.png",
    title: "M27 Haltère · Pan-STARRS HR (0,22°)",
    dateUtc: "2026-07-15T23:30:00Z",
    target: "M27",
    fovDeg: 0.22,
    survey: "panstarrs",
  },
  {
    file: "m16-eagle-panstarrs-0.28deg.png",
    title: "M16 Aigle · Pan-STARRS HR (0,28°)",
    dateUtc: "2026-07-15T22:30:00Z",
    target: "M16",
    fovDeg: 0.28,
    survey: "panstarrs",
  },
  {
    file: "m20-trifid-dss2-0.7deg.png",
    title: "M20 Trifide · DSS2 (0,7°)",
    dateUtc: "2026-07-15T22:30:00Z",
    target: "M20",
    fovDeg: 0.7,
    survey: "dss2",
  },
  {
    file: "m8-lagoon-dss2-1.4deg.png",
    title: "M8 Lagune · DSS2 (1,4°)",
    dateUtc: "2026-07-15T22:30:00Z",
    target: "M8",
    fovDeg: 1.4,
    survey: "dss2",
  },
  {
    file: "galactic-center-planck-18deg.png",
    title: "Centre Galactique · Planck HFI (18°)",
    dateUtc: "2026-07-15T22:30:00Z",
    target: "coord",
    raDeg: 266.4,
    decDeg: -29.0,
    fovDeg: 18.0,
    survey: "planck",
    skyLines: true,
  },
];

describe.skipIf(!E2E)("Grand Astronomical Atlas (Planets, Wormhole & 22 Deep-Sky Plates)", () => {
  let app: App;

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", width: 1280, height: 800, lang: "fr", tiles: false });
    await app.waitFor("__bh.camera.piloting", 120_000);
    // Observatoire du Teide (Tenerife, 28.3°N) — clear skies for Northern & Southern targets
    await app.js(`(__bh.game.setDate("2026-01-10T21:00:00Z"), __bh.settings.weather = "fair", __bh.settings.earthClouds = 0, true)`);
    await app.js(
      `__bh.tars.tools().find((t) => t.name === "place_ship").run({ mode: "walk", query: "28.30, -16.51" }, new AbortController().signal)`,
    );
    await app.waitFor("__bh.camera.character.active", 30_000);
    await Bun.sleep(1200);
    await app.press("KeyY", "y");
    await app.waitFor("__bh.telescope.state().open", 10_000);
    await app.js(`(__bh.telescope.drawer(null), true)`);
  }, 200_000);

  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`1. Solar System & Wormhole (${BODY_SHOTS.length} in-game targets)`, async () => {
    let ok = 0;
    for (const b of BODY_SHOTS) {
      await app.js(`(() => {
        if (${b.dateUtc !== undefined}) __bh.game.setDate(${JSON.stringify(b.dateUtc ?? "")});
        __bh.settings.animate = true;
        __bh.settings.skyLines = false;
        __bh.settings.skyNames = false;
        __bh.settings.starNames = false;
        __bh.telescope.deepSky({ enabled: false });
        __bh.telescope.setNorthUp(false);
        const why = __bh.telescope.aim(${JSON.stringify(b.target)}, "best");
        if (why) throw new Error(why);
        if (${b.fovDeg !== undefined}) __bh.telescope.setFov(${b.fovDeg ?? 1});
        return true;
      })()`);
      // Wait for camera slewing, lens zoom, and auto-exposure spot meter to settle
      await Bun.sleep(2400);
      if (b.deepSkyBehind) {
        await app.js(`(__bh.telescope.deepSky({ enabled: true, survey: "dss2", opacity: 0.85, blendMode: "fade" }), true)`);
        await app.waitFor(`__bh.telescope.state().deepSky.status === "ready"`, 30_000);
        await Bun.sleep(500);
      }
      await app.shot(`${OUT}/${b.file}`);
      ok++;
      console.log(`  [Body ${ok}/${BODY_SHOTS.length}] ${b.title} → ${b.file}`);
    }
    expect(ok).toBe(BODY_SHOTS.length);
  }, 180_000);

  test(`2. Deep-Sky Messier & Milky Way Atlas (${DEEP_SHOTS.length} plates, all 6 CDS surveys)`, async () => {
    await app.js(`(__bh.telescope.setNorthUp(true), __bh.settings.animate = false, true)`);
    let ok = 0;
    for (const s of DEEP_SHOTS) {
      await app.js(`(() => {
        __bh.game.setDate(${JSON.stringify(s.dateUtc)});
        __bh.settings.skyLines = ${Boolean(s.skyLines)};
        __bh.settings.skyNames = ${Boolean(s.skyLines)};
        __bh.settings.starNames = ${Boolean(s.skyLines)};
        __bh.telescope.deepSky({ enabled: false });
        if (${JSON.stringify(s.target)} === "coord") {
          __bh.telescope.aimRaDec(${s.raDeg ?? 0}, ${s.decDeg ?? 0}, ${JSON.stringify(s.title)}, ${s.fovDeg});
        } else {
          __bh.telescope.aim(${JSON.stringify(s.target)});
          __bh.telescope.setFov(${s.fovDeg});
        }
        return true;
      })()`);
      // Wait for lens ease + camera turn to settle completely before requesting cutout
      await app.waitFor(`Math.abs(__bh.telescope.state().fovDeg - ${s.fovDeg}) / ${s.fovDeg} < 0.03`, 8_000);
      await Bun.sleep(600);
      // Enable survey and wait for primaryWcs to cover the ACTUAL current pointing!
      await app.js(
        `(__bh.telescope.deepSky({ enabled: true, survey: ${JSON.stringify(s.survey)}, opacity: 1.0, blendMode: "fade" }), true)`,
      );
      await app.waitFor(
        `(() => {
          const st = __bh.telescope.state();
          if (st.deepSky.status !== "ready" || !st.deepSky.primaryWcs || st.raDeg == null || st.decDeg == null) return false;
          const w = st.deepSky.primaryWcs;
          let dRa = Math.abs(w.raDeg - st.raDeg);
          if (dRa > 180) dRa = 360 - dRa;
          const dDec = Math.abs(w.decDeg - st.decDeg);
          return dRa < Math.max(0.5, w.fovDeg * 0.5) && dDec < Math.max(0.5, w.fovDeg * 0.5);
        })()`,
        30_000,
      );
      await Bun.sleep(400);
      await app.shot(`${OUT}/${s.file}`);
      ok++;
      console.log(`  [Deep ${ok}/${DEEP_SHOTS.length}] ${s.title} → ${s.file}`);
    }
    expect(ok).toBe(DEEP_SHOTS.length);
  }, 360_000);
});
