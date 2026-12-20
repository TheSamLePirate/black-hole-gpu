import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";

// The deep-sky observatory's film, its interface kept (Sam, 20 Dec 2026: « Fais une video promo observatoire ciel profond (tu laisses
// l'interface) … qui montre ce qu'on peut faire, avec le telescope, le ciel profond et l'import astro tiff et fits, histoire de donner
// envie aux astrophotographes de l'utiliser »). At Cerro Paranal (Chile, 2 635 m) on the night of 10 January 2026, the tripod
// set (Y), the observatory open; filmed frame by frame with its eyepiece's interface (target bar, drawers, survey strip, dock, scale):
//   act A « le ciel » — Orion wide, the dive onto M42, M42 from the visible to the infrared and the X-rays (live CDS surveys, cross-faded
//     by the second layer), the Hubble mosaic down to the Trapezium, the Horsehead (DSS2), Jupiter and its moons;
//   act B « l'atelier » — NGC 1365 from real files, given to the drawer's file input as a pick or a drop: its DESI Legacy DR10 FITS
//     (float32, linear, g r i z, 1 536², TAN WCS) raw then stretched (asinh, black and white points), split into its four bands and
//     recomposed, then its uncompressed 16-bit Astro-TIFF 1.0 (WCS in tag 270) laid over it; then the Crab in DSS2 and AllWISE,
//     the Carina nebula from DSS2 to DECaPS, the Large Magellanic Cloud down to the Tarantula, and the whole sky.
// The samples (OBS_SAMPLES, remote-results/obs-samples): made by the deep-sky skill's pipeline (~/.agents/skills/deep-sky-astro-imaging,
// fetch_dso.py "NGC 1365" --ra 53.4016 --dec -36.1404 --fov 14 --format both --size 1536), served to the page by the test.
// Every move is set frame by frame (the mount's aim along a great circle, the field on a log scale, a layer's opacity or stretch), and
// each frame waits for the survey cutouts it shows (status no longer « loading », 20 s at most, said when given up).
// PROMO_OBS (a,b): the acts filmed — one a machine. Done when: the film is made, every target above 15°, the settings held, no kernel
// failed, the imports aligned on their WCS. Duration: ~1–3 s a frame at 1080p HDR10 with the interface.

const R = promoRender();
const ACTS = (process.env.PROMO_OBS ?? "a,b").split(",").map((s) => s.trim());
const LIMIT = promoTimeout(5_400_000);
/** PROMO_OBS_ONLY (shot names): those shots alone, refilmed into their own folder — the montage takes a shot from the first folder that
 *  holds it; each such shot starts from its `pre` state (what the shot before it leaves) */
const ONLY = (process.env.PROMO_OBS_ONLY ?? "")
  .split(",")
  .map((x) => x.trim())
  .filter(Boolean);
const DIR = promoDir(`observatoire-${ACTS.join("")}${ONLY.length ? `-${ONLY.join("-")}` : ""}`);
mkdirSync(DIR, { recursive: true });
const SAMPLES = process.env.OBS_SAMPLES ?? "remote-results/obs-samples";
let samplePort = 0;
const SAMPLE_PORT = () => samplePort;
const SITE = "-24.6272, -70.4042"; // Cerro Paranal
const TRIPOD = [-24.6302, -70.4042] as const; // 330 m south, clear of the ship
const NIGHT = "2026-01-10T03:30:00Z";

// ---- the moves (computed here, set in the page each frame)
const D2R = Math.PI / 180;
type RD = [number, number];
const vec = ([ra, de]: RD) => [Math.cos(de * D2R) * Math.cos(ra * D2R), Math.cos(de * D2R) * Math.sin(ra * D2R), Math.sin(de * D2R)];
const rd = (v: number[]): RD => {
  const ra = Math.atan2(v[1]!, v[0]!) / D2R;
  return [(ra + 360) % 360, Math.asin(Math.max(-1, Math.min(1, v[2]!))) / D2R];
};
/** a point of the great circle from a to b (u 0…1) */
function slerp(a: RD, b: RD, u: number): RD {
  const A = vec(a),
    B = vec(b);
  const d = Math.acos(Math.max(-1, Math.min(1, A[0]! * B[0]! + A[1]! * B[1]! + A[2]! * B[2]!)));
  if (d < 1e-9) return a;
  const s = Math.sin(d),
    p = Math.sin((1 - u) * d) / s,
    q = Math.sin(u * d) / s;
  return rd([p * A[0]! + q * B[0]!, p * A[1]! + q * B[1]!, p * A[2]! + q * B[2]!]);
}
const sm = (u: number) => {
  const x = Math.max(0, Math.min(1, u));
  return x * x * (3 - 2 * x);
};
/** a field on a log scale */
const fovAt = (a: number, b: number, u: number) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * u);
/** u of a window [a, b] of a segment's 0…1 */
const win = (u: number, a: number, b: number) => sm((u - a) / (b - a));

// ---- the targets (J2000)
const T = {
  belt: [84.05, -1.2] as RD,
  m42: [83.822, -5.391] as RD,
  trapezium: [83.8186, -5.3897] as RD,
  horse: [85.245, -2.458] as RD,
  ngc1365: [53.4017, -36.1405] as RD,
  crab: [83.633, 22.0145] as RD,
  carina: [161.265, -59.684] as RD,
  lmc: [80.89, -69.756] as RD,
  tarantula: [84.676, -69.101] as RD,
  zenith: [92.0, -24.6] as RD,
};

/** a segment: its seconds, what is set once at its start, what is set each frame (u 0…1), its label */
interface Seg {
  name: string;
  s: number;
  enter?: (app: App) => Promise<void>;
  at: (u: number) => string;
  /** the state the shot before it leaves (set when it is filmed alone, PROMO_OBS_ONLY) */
  pre?: string;
  /** its cross-fades between surveys, stepped each frame */
  chain?: ReturnType<typeof crossChain>;
}

const aim = (p: RD, label: string, fov: number) =>
  `__bh.telescope.aimRaDec(${p[0].toFixed(5)}, ${p[1].toFixed(5)}, ${JSON.stringify(label)}, ${fov.toFixed(5)});`;
/** the second layer's opacity: the survey shown cross-faded to the next one (its cutout loaded first, opacity 0) */
const crossTo = async (app: App, survey: string) => {
  await app.js(`(__bh.telescope.overlay({ enabled: true, survey: ${JSON.stringify(survey)}, opacity: 0, blendMode: "fade" }), 1)`);
};
/** the cross-fade done: the base takes the survey (its cutout from the cache), the overlay put away */
const settleOn = async (app: App, survey: string, opacity = 0.92) => {
  await app.js(
    `(__bh.telescope.deepSky({ enabled: true, survey: ${JSON.stringify(survey)}, opacity: ${opacity} }), __bh.telescope.overlay({ enabled: false, opacity: 0 }), 1)`,
  );
};

/** a sequence of cross-fades inside a segment: [survey, from u, to u] — the overlay's opacity ramps, each settled at the next start */
function crossChain(steps: [string, number, number][]) {
  let k = -1;
  return {
    async enterAt(app: App, u: number) {
      // (called each frame: the next step's survey loaded when its window opens, the previous one settled)
      const i = steps.findIndex(([, a, b]) => u >= a && u < b + 1e-6);
      const idx = i < 0 ? (u >= steps.at(-1)![2] ? steps.length : -1) : i;
      while (k < idx) {
        if (k >= 0) await settleOn(app, steps[k]![0]);
        k++;
        if (k < steps.length) await crossTo(app, steps[k]![0]);
      }
    },
    opacity(u: number) {
      const st = steps[k];
      return st ? win(u, st[1], st[2]) : 0;
    },
  };
}

/** the deep sky's share in a wide field: the game's own sky alone beyond 12° (a cutout's stars are blots there), the survey below 5° */
const wideFade = (f: number) => 1 - win(Math.log(f), Math.log(5), Math.log(12));
/** the base layer's and the overlay's opacities set together */
const opac = (base: number, over: number) =>
  ` __bh.telescope.deepSky({ opacity: ${base.toFixed(3)} }); __bh.telescope.overlay({ opacity: ${over.toFixed(3)} });`;

// (leaving a survey shown by the overlay: the base set to the next one under it, hidden, then the overlay faded out — never a cut)

function actA(): Seg[] {
  const spec = crossChain([
    ["2mass", 0.06, 0.24],
    ["allwise", 0.3, 0.48],
    ["xmm", 0.54, 0.72],
  ]);
  const hst = crossChain([["hst", 0.35, 0.55]]); // (from 0.6° down: the mosaic's patchwork shows wider)
  return [
    {
      name: "orion",
      s: 7,
      enter: async (app) => {
        await app.js(`(() => { const t = __bh.telescope; t.drawer(null); t.deepSky({ enabled: true, survey: "dss2", opacity: 0 });
          t.overlay({ enabled: false }); t.setSkyOption("skyLines", true); t.setSkyOption("starNames", true); t.setSkyOpacity(0.9); return 1; })()`);
      },
      at: (u) => aim(slerp(T.zenith, T.belt, sm(u)), "Orion", fovAt(70, 24, sm(u))),
    },
    {
      name: "m42",
      s: 8,
      enter: async (app) => {
        await app.js(`(__bh.telescope.drawer("targets"), 1)`);
      },
      at: (u) => {
        const f = fovAt(24, 1.5, sm(u));
        return `${aim(slerp(T.belt, T.m42, sm(u)), "M42 · Nébuleuse d’Orion", f)}${opac(0.92 * wideFade(f), 0)}
          __bh.telescope.setSkyOpacity(${(0.9 * (1 - win(u, 0.4, 0.85))).toFixed(3)});`;
      },
    },
    {
      name: "spectre",
      s: 11,
      enter: async (app) => {
        await app.js(
          `(__bh.telescope.setSkyOption("skyLines", false), __bh.telescope.setSkyOption("starNames", false), __bh.telescope.drawer("deepsky"), 1)`,
        );
      },
      at: (u) => {
        // (visible → near infrared → mid infrared → X-rays, then back to the visible: the base set to it under the X-rays, the overlay out)
        const back = u > 0.8;
        return `${aim(T.m42, "M42 · Nébuleuse d’Orion", 1.5)}${back ? ` __bh.telescope.deepSky({ survey: "dss2" });` : ""}${opac(0.92, back ? 1 - win(u, 0.82, 0.98) : spec.opacity(u))}`;
      },
      chain: spec,
    },
    {
      name: "hubble",
      s: 8,
      pre: `(() => { const t = __bh.telescope; t.drawer("deepsky"); t.setSkyOption("skyLines", false); t.setSkyOption("starNames", false);
        t.deepSky({ enabled: true, survey: "dss2", opacity: 0.92 }); t.overlay({ enabled: false, opacity: 0 }); ${aim(T.m42, "M42 · Nébuleuse d’Orion", 1.5)} return 1; })()`,
      // (the dive done by u 0.55, then held still: a field changed at each frame kept Hubble's mosaic on its coarse tier — a grey veil
      // over the Trapezium in the first 1080p final; held, its full cutout comes in. The base faded out only until u 0.55: there the
      // chain settles Hubble onto it — faded on, it took Hubble away, the meter brightening the bare sky to grey)
      at: (u) => {
        const v = sm(Math.min(1, u / 0.55));
        return `${aim(slerp(T.m42, T.trapezium, v), "Trapèze d’Orion · Hubble", fovAt(1.5, 0.06, v))}${opac(u < 0.55 ? 0.92 * (1 - win(u, 0.4, 0.55)) : 0.92, hst.opacity(u))}`;
      },
      chain: hst,
    },
    {
      name: "cheval",
      s: 9,
      enter: async (app) => {
        // (the Hubble chain settled its base on HST, which covers the Trapezium alone — the Horsehead was black in the third trial:
        // the base back to DSS2 under Hubble's mosaic, shown by the overlay, then faded out. DSS2, not DESI DR10 nor Pan-STARRS: both
        // empty or broken on Orion's nebulae, probed on 20 Dec 2026)
        await app.js(`(() => { const t = __bh.telescope; t.deepSky({ enabled: true, survey: "dss2", opacity: 0 });
          t.overlay({ enabled: true, survey: "hst", opacity: 1, blendMode: "fade" }); return 1; })()`);
      },
      at: (u) => {
        // (out to 3°, across, in to 0.9° — the Horsehead, in DSS2)
        const f = u < 0.5 ? fovAt(0.06, 3.2, sm(u / 0.5)) : fovAt(3.2, 0.9, sm((u - 0.5) / 0.5));
        // (DSS2 back in as the field opens — magnified to 0.06° it was an orange patchwork under Hubble's mosaic)
        return `${aim(slerp(T.trapezium, T.horse, sm(u)), "B33 · Tête de Cheval", f)}${opac(0.92 * win(u, 0.05, 0.25), 1 - win(u, 0.1, 0.3))}`;
      },
    },
    {
      name: "jupiter",
      s: 8,
      enter: async (app) => {
        await app.js(`(__bh.telescope.drawer("targets"), 1)`);
      },
      at: (u) => {
        // (the deep sky faded out, the mount slewed to Jupiter as the game places it — out, across, in)
        const f = u < 0.45 ? fovAt(0.9, 30, sm(u / 0.45)) : fovAt(30, 0.08, sm((u - 0.45) / 0.55));
        const k = 1 - win(u, 0, 0.3);
        // (the exposure: the meter, a frame a few milliseconds of its clock, had not come to the disc when the field closed — Jupiter
        // burnt white in the third trial, black with a hand-set EV in the fourth. The meter's own reading on the disc, taken before the
        // film (__obsJupEv), reached from where it stands at u 0.6 — pinned there, the meter held)
        const e = win(u, 0.6, 0.9);
        return `(() => { const p = window.__obsSlerp([${T.horse}], window.__obsJup, ${sm(u).toFixed(5)});
          __bh.telescope.aimRaDec(p[0], p[1], "Jupiter", ${f.toFixed(5)});${opac(0.92 * k, k)}
          if (${e > 0}) { const r = __bh.renderer; if (window.__obsEvFrom == null) window.__obsEvFrom = r.autoExposureEV;
            window.__obsEvPin = window.__obsEvFrom + (window.__obsJupEv - window.__obsEvFrom) * ${e.toFixed(4)}; r.autoExposureEV = window.__obsEvPin;
            if (!window.__obsPinLoop) { window.__obsPinLoop = 1; const g = () => { r.autoExposureEV = window.__obsEvPin; requestAnimationFrame(g); }; requestAnimationFrame(g); } }
          return 1; })();`;
      },
    },
  ];
}

function actB(): Seg[] {
  // (the Crab in DSS2, then AllWISE — Pan-STARRS burnt it white in the second trial; Carina from DSS2's saturated orange to DECaPS'
  // filaments, probed on 20 Dec 2026)
  const crab = crossChain([["allwise", 0.5, 0.78]]);
  const decaps = crossChain([["decaps", 0.7, 0.9]]);
  const G = "NGC 1365 · Grande Spirale barrée";
  return [
    {
      name: "fits",
      s: 10,
      enter: async (app) => {
        await app.js(`(() => { const t = __bh.telescope; t.deepSky({ enabled: false }); t.overlay({ enabled: false });
          ${aim(T.ngc1365, G, 0.34)} t.drawer("deepsky"); return 1; })()`);
        await uploadToDrawer(app, "ngc_1365_desi_dr10.fits", "application/fits");
        await app.waitFor(`__bh.telescope.layers().some((l) => l.kind === "import" && l.name.includes("ngc_1365_desi_dr10.fits"))`, 60_000);
        await app.js(`(() => { const l = __bh.telescope.layers().find((l) => l.name.includes("ngc_1365_desi_dr10.fits")); window.__obsFits = l.id;
          __bh.telescope.updateLayer(l.id, { stretchCurve: "linear", blackPoint: 0, whitePoint: 1, opacity: 1 }); return 1; })()`);
      },
      at: (u) => {
        // (the raw linear frame — the core alone —, then asinh pulled up, the black point raised, the white pulled down)
        const a = win(u, 0.15, 0.7);
        return `(() => { ${aim(T.ngc1365, G, fovAt(0.34, 0.26, sm(u)))}
          __bh.telescope.updateLayer(window.__obsFits, { stretchCurve: ${a > 0.01 ? '"asinh"' : '"linear"'}, stretchA: ${(1 + 19 * a).toFixed(3)},
            blackPoint: ${(0.04 * a).toFixed(4)}, whitePoint: ${(1 - 0.4 * a).toFixed(4)} }); document.querySelector('[data-testid=tele-layer-stack]')?.scrollIntoView({ block: "start" }); return 1; })();`;
      },
    },
    {
      name: "bandes",
      s: 10,
      enter: async (app) => {
        // (the cube split into its g, r, i, z planes, each its own layer, tinted, recomposed one after the other)
        const n = await app.js<number>(`(() => { const t = __bh.telescope; const l = t.layers().find((x) => x.id === window.__obsFits);
          const split = l?.canSplitBands ? t.splitLayerBands(l.id) : []; window.__obsBands = split.map((s) => s.id);
          const tints = ["blue", "green", "custom", "red"], col = [null, null, "#ffb347", null];
          split.forEach((s, i) => t.updateLayer(s.id, { opacity: 0, blendMode: "add", tint: tints[i] ?? "none", tintColor: col[i] ?? undefined,
            tintStrength: 1, stretchCurve: "asinh", stretchA: 18, blackPoint: 0.03, whitePoint: 0.65 }));
          if (split.length && t.layers().some((x) => x.id === window.__obsFits)) t.updateLayer(window.__obsFits, { opacity: 0 });
          return split.length; })()`);
        console.log(`  bands split: ${n}`);
      },
      at: (u) => `(() => { ${aim(T.ngc1365, G + " · g r i z", 0.26)}
          const ids = window.__obsBands ?? [], u = ${u.toFixed(4)};
          ids.forEach((id, i) => { const a = i * 0.2; __bh.telescope.updateLayer(id, { opacity: Math.max(0, Math.min(1, (u - a) / 0.18)) * 0.85 }); });
          document.querySelector('[data-testid=tele-layer-stack]')?.scrollIntoView({ block: "start" }); return 1; })();`,
    },
    {
      name: "tiff",
      s: 9,
      enter: async (app) => {
        await uploadToDrawer(app, "ngc_1365_desi_dr10_astrotiff.tif", "image/tiff");
        await app.waitFor(`__bh.telescope.layers().some((l) => l.kind === "import" && l.name.includes("astrotiff"))`, 60_000);
        await app.js(`(() => { const l = __bh.telescope.layers().find((l) => l.name.includes("astrotiff")); window.__obsTiff = l.id;
          __bh.telescope.updateLayer(l.id, { opacity: 0, blendMode: "fade" }); return 1; })()`);
      },
      at: (u) => `(() => { ${aim(T.ngc1365, G + " · Astro-TIFF 16 bits", fovAt(0.26, 0.12, sm(u)))}
          __bh.telescope.updateLayer(window.__obsTiff, { opacity: ${(win(u, 0.08, 0.4) * (1 - 0.55 * win(u, 0.6, 0.9))).toFixed(3)} });
          document.querySelector('[data-testid=tele-layer-stack]')?.scrollIntoView({ block: "start" }); return 1; })();`,
    },
    {
      name: "crabe",
      s: 10,
      enter: async (app) => {
        await app.js(`(() => { const t = __bh.telescope; t.clearImportedLayers(); t.deepSky({ enabled: true, survey: "dss2", opacity: 0.92 });
          t.overlay({ enabled: false }); t.drawer("deepsky"); return 1; })()`);
      },
      at: (u) => {
        const v = sm(Math.min(1, u / 0.15));
        return `${aim(slerp(T.ngc1365, T.crab, v), "M1 · Nébuleuse du Crabe", fovAt(0.12, 0.4, v))}${opac(0.92 * (u < 0.15 ? win(u, 0.08, 0.15) : 1), crab.opacity(u))}`;
      },
      chain: crab,
    },
    {
      name: "carene",
      s: 11,
      enter: async (app) => {
        await app.js(`(__bh.telescope.deepSky({ survey: "dss2" }), __bh.telescope.drawer("targets"), 1)`);
      },
      at: (u) => {
        // (out, across, in to 2.5° by u 0.65 — the second trial reached Carina as its shot ended —, then held while DECaPS fades in)
        const f =
          u < 0.35
            ? fovAt(0.4, 20, sm(u / 0.35))
            : u < 0.65
              ? fovAt(20, 2.5, sm((u - 0.35) / 0.3))
              : fovAt(2.5, 2.1, sm((u - 0.65) / 0.35));
        const over = u < 0.25 ? 1 - win(u, 0, 0.2) : decaps.opacity(u);
        return `${aim(slerp(T.crab, T.carina, sm(Math.min(1, u / 0.65))), "NGC 3372 · Nébuleuse de la Carène", f)}${opac(0.92 * wideFade(f), over)}`;
      },
      chain: decaps,
    },
    {
      name: "magellan",
      s: 10,
      enter: async (app) => {
        // (DECaPS settled on the base: DSS2 set back under it, DECaPS shown by the overlay, then faded out)
        await app.js(`(() => { const t = __bh.telescope; t.deepSky({ enabled: true, survey: "dss2", opacity: 0.92 });
          t.overlay({ enabled: true, survey: "decaps", opacity: 1, blendMode: "fade" }); return 1; })()`);
      },
      at: (u) => {
        // (to the Large Cloud at 9°, then down to the Tarantula at 0.6°)
        const p = u < 0.5 ? slerp(T.carina, T.lmc, sm(u / 0.5)) : slerp(T.lmc, T.tarantula, sm((u - 0.5) / 0.5));
        const f = u < 0.5 ? fovAt(2.0, 9, sm(u / 0.5)) : fovAt(9, 0.6, sm((u - 0.5) / 0.5));
        return `${aim(p, u < 0.5 ? "Grand Nuage de Magellan" : "NGC 2070 · Nébuleuse de la Tarentule", f)}${opac(0.92 * wideFade(f), 1 - win(u, 0, 0.25))}`;
      },
    },
    {
      name: "ciel",
      s: 8,
      enter: async (app) => {
        await app.js(`(__bh.telescope.drawer(null), __bh.telescope.setSkyOption("skyLines", true), __bh.telescope.setSkyOpacity(0), 1)`);
      },
      at: (u) => {
        const f = fovAt(0.6, 95, sm(u));
        return `${aim(slerp(T.tarantula, T.zenith, sm(u)), "Le ciel de Paranal", f)}${opac(0.92 * wideFade(f), 0)} __bh.telescope.setSkyOpacity(${(0.7 * win(u, 0.55, 0.95)).toFixed(3)});`;
      },
    },
  ];
}

/** a real file of the samples' folder given to the deep-sky drawer's file input, as a pick or a drop would — fetched by the page from the
 *  test's own server (a 36 MB FITS is no message for the DevTools) */
async function uploadToDrawer(app: App, name: string, mime: string) {
  await app.js(`(async () => {
    const inp = document.querySelector(".tele-drawer input[type=file]");
    if (!inp) throw new Error("file input not found in drawer");
    const r = await fetch(${JSON.stringify(`http://127.0.0.1:${SAMPLE_PORT()}/`)} + ${JSON.stringify(name)});
    if (!r.ok) throw new Error("sample " + r.status);
    const dt = new DataTransfer(); dt.items.add(new File([await r.blob()], ${JSON.stringify(name)}, { type: ${JSON.stringify(mime)} }));
    inp.files = dt.files; inp.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
}

describe.skipIf(!E2E)(`the deep-sky observatory's film — acts ${ACTS.join(", ")}, its interface kept`, () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: R.width, height: R.height, tiles: true, lang: "fr", hash: "scene=game:artemis" });
    await app.waitFor("__bh.camera.piloting", 120_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(
    `the observatory at Paranal: ${ACTS.join(" + ")}`,
    async () => {
      const segs = [...(ACTS.includes("a") ? actA() : []), ...(ACTS.includes("b") ? actB() : [])].filter(
        (x) => !ONLY.length || ONLY.includes(x.name),
      );
      expect(segs.length, "shots to film").toBeGreaterThan(0);
      const total = segs.reduce((a, s) => a + s.s, 0);
      await app.scenario(`Vidéo promo · observatoire ciel profond · Paranal · actes ${ACTS.join("+")} · ${promoLabel(R)}`);
      app.steps(["les fichiers FITS et Astro-TIFF", "à pied à Paranal, le télescope ouvert", `le film (${total} s)`, "le bilan"]);

      await app.step("les fichiers FITS et Astro-TIFF");
      const files = ["ngc_1365_desi_dr10.fits", "ngc_1365_desi_dr10_astrotiff.tif"];
      if (ACTS.includes("b")) {
        for (const f of files) expect(existsSync(join(SAMPLES, f)), `${SAMPLES}/${f}`).toBe(true);
        const server = Bun.serve({
          port: 0,
          fetch: (req) => {
            const f = decodeURIComponent(new URL(req.url).pathname.slice(1));
            const cors = { "access-control-allow-origin": "*" };
            return files.includes(f)
              ? new Response(Bun.file(join(SAMPLES, f)), { headers: cors })
              : new Response("no", { status: 404, headers: cors });
          },
        });
        samplePort = server.port ?? 0;
      }
      await app.stepDone(ACTS.includes("b") ? `${files.join(", ")} servis sur :${samplePort}` : "aucun (acte A)");

      await app.step("à pied à Paranal, le télescope ouvert");
      await app.js(
        `(__bh.game.warp(1), __bh.game.setDate(${JSON.stringify(NIGHT)}), Object.assign(__bh.settings, { weather: "fair", earthClouds: 0, animate: false }), __bh.refresh(), 1)`,
      );
      await app.js(
        `__bh.tars.tools().find((t) => t.name === "place_ship").run({ mode: "walk", query: ${JSON.stringify(SITE)} }, new AbortController().signal)`,
      );
      await app.waitFor("__bh.camera.character.active", 60_000);
      await app.settled(120_000);
      // (the tripod 330 m south of the Ranger set down there: walking beside it, its hull and lit windows crossed the zenith's 70° field)
      expect(
        await app.js<string | null>(`__bh.viewAt(${TRIPOD[0]}, ${TRIPOD[1]}, { tripod: true, heading: 0, pitch: 60, fov: 60 })`),
      ).toBeNull();
      await app.settled(60_000);
      await app.press("KeyY", "y");
      await app.waitFor("__bh.telescope.state().open", 15_000);
      await app.js(`(() => { const t = __bh.telescope; t.setMountMode("equatorial"); t.setNorthUp(true); t.setAutoExposure(true);
        window.__obsSlerp = (a, b, u) => { const D = Math.PI / 180, v = ([r, d]) => [Math.cos(d * D) * Math.cos(r * D), Math.cos(d * D) * Math.sin(r * D), Math.sin(d * D)];
          const A = v(a), B = v(b), c = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])));
          if (c < 1e-9) return a; const s = Math.sin(c), p = Math.sin((1 - u) * c) / s, q = Math.sin(u * c) / s;
          const w = [0, 1, 2].map((i) => p * A[i] + q * B[i]); return [((Math.atan2(w[1], w[0]) / D) + 360) % 360, Math.asin(w[2]) / D]; };
        return 1; })()`);
      // (Jupiter's place from the game itself: the telescope aimed at it, read, then back)
      if (ACTS.includes("a")) {
        await app.js(`(__bh.telescope.aim("Jupiter"), 1)`);
        // (the state read once the mount is on it — read at once, the first trial took the previous aim's place for Jupiter's)
        await app.waitFor(`/jupiter/i.test(__bh.telescope.state().target ?? "")`, 10_000);
        // (and once the slew is over: the mount glides onto a planet, the two trials read it mid-way, AD 192° then 189.5°)
        type RD = { raDeg: number; decDeg: number; altDeg: number };
        let j = await app.js<RD>(`__bh.telescope.state()`);
        for (let k = 0, still = 0; k < 60 && still < 3; k++) {
          await Bun.sleep(300);
          const n = await app.js<RD>(`__bh.telescope.state()`);
          still = Math.abs(n.raDeg - j.raDeg) < 0.003 && Math.abs(n.decDeg - j.decDeg) < 0.003 ? still + 1 : 0;
          j = n;
        }
        console.log(`  Jupiter: AD ${j.raDeg.toFixed(3)}°, Dec ${j.decDeg.toFixed(3)}°, ${j.altDeg.toFixed(1)}° up`);
        expect(j.altDeg, "Jupiter above 15°").toBeGreaterThan(15);
        await app.js(`(window.__obsJup = [${j.raDeg}, ${j.decDeg}], 1)`);
        // (the meter's reading on the disc at the shot's last field, read once it has settled — probed on 20 Dec 2026: EV 18.8, the bands seen)
        await app.js(`(__bh.telescope.setFov(0.08), 1)`);
        await Bun.sleep(5000);
        const jev = await app.js<number>(`(window.__obsJupEv = __bh.renderer.autoExposureEV)`);
        console.log(`  Jupiter's exposure: EV ${jev.toFixed(2)}`);
        expect(Number.isFinite(jev), "Jupiter's EV").toBe(true);
      }
      // (every target above 15° at this night's hour)
      const ups: Record<string, number> = {};
      for (const [k, p] of Object.entries(T)) {
        await app.js(`(() => { ${aim(p, k, 5)} return 1; })()`);
        await app.waitFor(`Math.abs(__bh.telescope.state().decDeg - (${p[1]})) < 0.5`, 5_000).catch(() => {});
        await Bun.sleep(150);
        ups[k] = await app.js<number>(`__bh.telescope.state().altDeg`);
      }
      console.log(
        `  heights: ${Object.entries(ups)
          .map(([k, a]) => `${k} ${a.toFixed(0)}°`)
          .join(" · ")}`,
      );
      for (const [k, a] of Object.entries(ups)) expect(a, `${k} above 15°`).toBeGreaterThan(15);
      await app.js(
        `(() => { ${aim(segs[0]!.name === "orion" ? T.zenith : T.ngc1365, "", segs[0]!.name === "orion" ? 70 : 0.34)} return 1; })()`,
      );
      if (ONLY.length && segs[0]!.pre) await app.js(segs[0]!.pre);
      await app.settled(60_000);
      await app.shot(join(DIR, "before-film.png"));
      await app.stepDone(`télescope ouvert · ${Object.keys(ups).length} cibles au-dessus de 15°`);

      await app.step(`le film (${total} s)`);
      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      // (the interface as the player sees it, without what a film frame by frame would freeze on it: the toasts — timed on the wall's
      // clock, each frame's aim refreshing its own, they piled up at the top of the first trial — the flight keys strip (timed the same way) and the pointer's tooltip, the mouse
      // taken off the bars)
      await app.js(`(() => { if (!document.getElementById("obs-film")) { const st = document.createElement("style"); st.id = "obs-film";
        st.textContent = ".sp-toast, .kh { display: none !important; }"; document.head.append(st); } return 1; })()`);
      await app.mouse("move", Math.round(R.width * 0.4), Math.round(R.height * 0.6));
      await D.recordPromo({ ...R, ui: true });
      await D.program([{ kind: "free", hold: 1e6, label: "the observatory" }]);
      const starts: number[] = [];
      let acc = 0;
      for (const s of segs) {
        starts.push(acc);
        acc += s.s;
      }
      const shots: { name: string; frames: number[] }[] = [];
      const giveUps: { t: number; seg: string }[] = [];
      let cur = -1;
      let frame = 0;
      await D.roll(total, async (t) => {
        frame++;
        let i = starts.findLastIndex((a) => t + 1e-6 >= a);
        if (i < 0) i = 0;
        const seg = segs[i]!;
        if (i !== cur) {
          cur = i;
          console.log(`  ▶ ${seg.name} · ${seg.s} s`);
          await seg.enter?.(app);
          shots.push({ name: seg.name, frames: [frame, frame, frame] });
        }
        const u = Math.min(1, (t - starts[i]!) / seg.s);
        await seg.chain?.enterAt(app, u);
        await app.js(`(() => { ${seg.at(u)} return 1; })()`);
        // (the cutouts this frame shows, loaded — the loader asks for a new one 220 ms after the view moves (its debounce), its status
        // still « ready » until then: the first trial's frames showed the last cutout, out of place; so the debounce let pass first)
        await Bun.sleep(260);
        const ok = await app
          .waitFor(
            `(() => { const s = __bh.telescope.state(); return s.deepSky.status !== "loading" && s.overlay.status !== "loading"; })()`,
            20_000,
          )
          .then(() => true)
          .catch(() => false);
        if (!ok) giveUps.push({ t, seg: seg.name });
        const sh = shots.at(-1)!;
        sh.frames[2] = frame;
        sh.frames[1] = Math.round((sh.frames[0]! + frame) / 2);
      });
      writeFileSync(join(DIR, "shots.json"), `${JSON.stringify({ shots, giveUps }, null, 1)}\n`);
      await app.stepDone(`${shots.length} plans · ${giveUps.length} images sans leur relevé`);

      await app.step("le bilan");
      const out = await D.stop();
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
      expect(cuts.render.drift).toEqual([]);
      const kernels = promoKernels(cuts);
      console.log(kernels.line);
      expect(kernels.failed).toEqual([]);
      console.log(
        `  cuts.json: frames ${cuts.frames}, a frame ${JSON.stringify(cuts.renderMs)} ms; survey waits given up ${giveUps.length}`,
      );
      expect(out).toBeTruthy();
      await app.stepDone(`${out} · ${(cuts.frames / cuts.fps).toFixed(1)} s · ${cuts.renderMs.median} ms une image`);
    },
    LIMIT,
  );
});
