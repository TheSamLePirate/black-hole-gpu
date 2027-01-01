// probe-perf — where an image's time goes at the sea's edge, on Edmunds and on the Earth (docs/PLAN-MER-OPTIM.md): at each view, the whole image with one
// of its parts cut, against the whole image just before and after it. A cut's saving is the most any work on that part can give back.
// Two kinds of cuts: the renderer's own switches, and any pass by its profiler's name (CUTTER: it is opened, nothing in it is drawn or dispatched). The
// climate's fields of Edmunds have no fair cut: one climate everywhere makes land of its seas, and the image slower (30 Dec 2026).
// The time: first to last image finished by the GPU over their number, the cadence free; two rounds; « aa » is the witness (nothing cut, near 0) and « all »
// the positive one (the ground's whole pass gone, the largest). The image is wrong while a part is cut: nothing here is a proposal.
// What a pass teaches: the views are drawn whole, no GPU error, the witnesses hold. Duration: ~1 min a view. BUDGET=ea,eu,ed,al,ah,po,ap: the views;
// BUDGET_CUTS=normal,macro: these cuts alone; BUDGET_OUT: the images.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { passesJs } from "./lib/bridge-views";
import { flip, fromPixels } from "./lib/image-quality";
import { readPng } from "./lib/png";

afterAll(stopServer);
const OUT = process.env.BUDGET_OUT ?? "remote-results/sea-budget";
const R = 6371e3,
  D = Math.PI / 180;
/** Edmunds: a shore's edge (near-edmunds SHORES), the way to its water; metres out, up, turned, pitch */
const EDMUNDS: Record<string, readonly [number, number, number, number, number, number, number]> = {
  ea: [2.5, 136.98103, 225, -3, 2.8, 22, -9],
  eu: [2.5, 136.98103, 225, -25, 40, 15, -26],
  ed: [10, 210.27922, 225, -3, 2.8, 22, -9],
};
/** the Earth: lat, lon, metres over the sea, heading, pitch */
const EARTH: Record<string, readonly [number, number, number, number, number]> = {
  al: [43.0669, 6.1291, 3.2, 292, -9],
  ah: [43.0667, 6.1294, 41, 285, -26],
  // (the near sea alone, no land in sight: whatever the ground still costs there, nobody sees it)
  es: [43.0667, 6.1262, 14, 240, -34],
  // (the beach and its land behind the near sea: some of the image each)
  am: [43.0669, 6.1287, 14, 80, -24],
  po: [43.0135, 6.2235, 110, 160, -14],
  // (from a helicopter, then higher: over the same water as `es`)
  he: [43.0667, 6.1262, 45, 240, -34],
  hi: [43.0667, 6.1262, 110, 240, -34],
};
/** the approach low over the sea, held still: the player's own view */
const APPROACH = "ap";
const wanted = (process.env.BUDGET ?? [...Object.keys(EDMUNDS), ...Object.keys(EARTH), APPROACH].join(",")).split(",");
/** page code: a part cut; put back by BACK */
const SHARED: Record<string, string> = {
  aa: "0",

  sea: "r.nearSea.on = false",
  sea60: "r.nearSea.scale = 0.6",
};
/** page code: `__cut(names)`: the passes of those names (a profiler's label, or its beginning before a « * ») opened and left empty; [] none */
const CUTTER = `(() => { const P = __bh.renderer.prof, E = GPUCommandEncoder.prototype, named = new WeakMap(); let out = [], kept = false, guest = false, k = 0;
  // (held — __hold —: a picture's pass keeps what it drew last instead of being wiped; a dispatch left out keeps what it wrote by itself)
  const load = (d) => ({ ...d, colorAttachments: [...(d.colorAttachments ?? [])].map((a) => a && { ...a, loadOp: "load" }),
    ...(d.depthStencilAttachment ? { depthStencilAttachment: { ...d.depthStencilAttachment, ...(d.depthStencilAttachment.depthLoadOp ? { depthLoadOp: "load" } : {}), ...(d.depthStencilAttachment.stencilLoadOp ? { stencilLoadOp: "load" } : {}) } } : {}) });
  const no = () => {}, hit = (n) => out.some((o) => (o.endsWith("*") ? n.startsWith(o.slice(0, -1)) : n === o));
  for (const m of ["pass", "timed"]) { const own = P[m].bind(P); P[m] = m === "pass" ? (n, d) => { const r = { ...own(n, d) }; named.set(r, n); return r; } : (n, f, d) => { const r = { ...own(n, f, d) }; named.set(r, n); return r; }; }
  const g = P.guest.bind(P); P.guest = (f) => g(() => { guest = true; k = 0; try { return f(); } finally { guest = false; } });
  for (const m of ["beginComputePass", "beginRenderPass"]) { const own = E[m]; E[m] = function (d) {
    const n = (d && named.get(d)) ?? (guest ? "near sea: " + (d?.label?.replace(/^(near sea: |water )/, "") || "drawing " + ++k) : "");
    if (n) globalThis.__ran[n] = (globalThis.__ran[n] ?? 0) + 1;
    const p = own.call(this, kept && m === "beginRenderPass" && n && out.length && hit(n) ? load(d) : d);
    if (n && out.length && hit(n)) for (const x of ["dispatchWorkgroups", "dispatchWorkgroupsIndirect", "draw", "drawIndexed", "drawIndirect", "drawIndexedIndirect", "executeBundles"]) if (p[x]) p[x] = no;
    if (n === "near sea: look" && out.length) { const run = p.dispatchWorkgroupsIndirect.bind(p); p.dispatchWorkgroupsIndirect = (b, at) => (hit("look " + (at - 32) / 16) ? 0 : run(b, at)); }
    return p; }; }
  globalThis.__ran = {}; globalThis.__cut = (l) => ((out = l), (kept = false), 1); globalThis.__hold = (l) => ((out = l), (kept = true), 1); return 1; })()`;
/** the passes that are neither the ground's nor the near sea's, by what they serve */
const PASSES: Record<string, string> = {
  // (every named pass empty: what an image takes with nothing drawn in it)
  floor: `__cut(["*"])`,

  display: `__cut(["display"])`,
  post: `__cut(["taau", "temporal", "resolve", "bloom*"])`,
  bloom: `__cut(["bloom*"])`,
  clouds: `__cut(["clouds*"])`,
  air: `__cut(["aerial perspective"])`,
  trace: `__cut(["trace", "gather", "stars"])`,
  probe: `__cut(["ship probe*", "sky ambient"])`,
  geometry: `__cut(["terrain raster*", "body raster*", "scenery raster*", "occlusion depth"])`,
  gamewater: `__cut(["earth water*", "sea fft"])`,
  // the near sea's (Three's passes are nameless, told by their order: 1 the scene up to the water, 2 to 11 the reduced images behind it, then the water and
  // the finish; the order moves with the image's size. A pass left empty hands black to what reads it: its « saving » is not always its own — the reduced
  // images « saved » 4 to 10 ms emptied, and nothing once really gone, 30 Dec 2026)
  look: `__cut(["near sea: look"])`,
  // (its three kernels, by where their squares of 8 × 8 pixels lie: all within 42 m, all past it, across it or on a wave that turns over)
  look0: `__cut(["look 0"])`,
  look1: `__cut(["look 1"])`,
  look2: `__cut(["look 2"])`,
  surface: `__cut(["near sea: drawing 1", "near sea: drawing 12", "near sea: drawing 13"])`,
  moving: `__cut(["near sea: water", "near sea: at rest", "near sea: ripples", "near sea: wind waves"])`,
  mirror: `__cut(["near sea: mirror"])`,
  far: `__cut(["near sea: far off"])`,
  caustics: `__cut(["near sea: caustics*"])`,
};
const CUTS: Record<"edmunds" | "earth", Record<string, string>> = {
  edmunds: {
    ...SHARED,
    all: "r.liteSkip = 131072",

    // (the relief read and marched as before 30 Dec 2026: its « saving » is minus what the change gave)
    before: "r.liteSkip = 128",
    // (the shadow's six near steps, as before P2: likewise)
    six: "r.liteSkip = 16384",
    normal: "r.liteSkip = 64",
    shadow: "r.liteSkip = 4",
    // (the shadow map read from 8 m on instead of 32: the near steps' part)
    near: "r.constructor.BODY_SUN_NEAR_M = 8, r.bodySunCache = null",
    rocks: "r.liteSkip = 512",
    fine: "r.liteSkip = 262144",
    clouds: "r.liteSkip = 32",
    trees: "r.edmundsSkip = 2 | 8 | 16",
    props: "r.edmundsSkip = 4",
    ...PASSES,
  },
  earth: {
    ...SHARED,
    all: "r.liteSkip = 1024",
    // (the ground hidden under the near sea left to the bare ground's kernel, as before 31 Dec 2026: its « saving » is minus what the change gave)
    under: "r.liteUnderOn = false",
    contact: "r.liteSkip = 16384",
    shadow: "r.liteSkip = 4 | 2",
    surfaces: "r.liteSkip = 8",
    imagery: "r.liteSkip = 128",
    // (the ground, part by part)
    occlusion: "r.liteSkip = 16777216",
    horizons: "r.liteSkip = 1048576",
    trees: "r.liteSkip = 64",
    walls: "r.liteSkip = 134217728 | 268435456",
    grain: "r.liteSkip = 2147483648",
    material: `__cut(["earth lite (raster)"])`,
    light: `__cut(["earth lite: light"])`,
    finishing: `__cut(["earth lite: finishing"])`,
    relief: `__cut(["terrain raster*"])`,
    scenery: `__cut(["scenery raster*"])`,
    craft: "r.debugSkipShip = true",
    ...PASSES,
  },
};
// The same passes held, not emptied (BUDGET_HOLD=1, these alone): the camera still, a pass keeps its last result, and everything that reads it works
// as it does. That is what no work at all on it would give — an emptied pass also spares those that read it: 14 ms told of the water's surface,
// nothing once it was laid with less (31 Dec 2026). The image must stay as it was: said beside each (FLIP against the whole one).
const HELD: Record<string, string[]> = {
  relief: ["terrain raster*"],
  scenery: ["scenery raster*"],
  sunmap: ["terrain from the Sun", "trees' shadow map", "ground occlusion"],
  lite: ["earth lite*"],
  gamewater: ["earth water*", "sea surface", "sea fft"],
  clouds: ["clouds*"],
  air: ["aerial perspective"],
  trace: ["trace", "gather", "stars", "sky fill"],
  probe: ["ship probe*", "sky ambient"],
  surface: ["near sea: far off"],
  look: ["near sea: look"],
  foam: ["near sea: foam"],
  mirror: ["near sea: mirror"],
  moving: ["near sea: water", "near sea: at rest", "near sea: ripples", "near sea: wind waves"],
  // (Three's own passes: the bed and what stands in it, the reduced images behind the water, the water's shading, the finish)
  shading: ["near sea: drawing*"],
  post: ["taau", "temporal", "resolve", "bloom*"],
};
// (all of them at once: their sum is held against it, and what is left is the image's own floor)
const HOLDS: Record<string, string> = Object.fromEntries(
  Object.entries({ ...HELD, every: Object.values(HELD).flat() }).map(([k, l]) => [k, `__hold(${JSON.stringify(l)})`]),
);
/** BUDGET_HOLD=2: the largest of them, piece by piece */
const PIECES: Record<string, string[]> = {
  bed: ["near sea: drawing 1"],
  reduced: Array.from({ length: 10 }, (_, k) => `near sea: drawing ${k + 2}`),
  water: ["near sea: drawing 12"],
  finish: ["near sea: drawing 13"],
  shading: ["near sea: drawing*"],
  sorted: ["earth lite: tiles", "earth lite: tiles left"],
  under: ["earth lite: under the near sea"],
  ground: ["earth lite (raster)"],
  light: ["earth lite: light"],
  finishing: ["earth lite: finishing"],
  taau: ["taau"],
  temporal: ["temporal", "resolve"],
  bloom: ["bloom*"],
  // (do the parts add up? two of the largest at once, the image still well over the screen's own 16.7 ms: with every part held it was
  // the screen that was measured — 16.5 ms left, 31 Dec 2026)
  two: ["near sea: drawing*", "near sea: look"],
  // (what was in no part)
  others: [
    "earth raster: left pixels",
    "occlusion depth",
    ...[
      "the scene in",
      "the scene smaller",
      "in sight",
      "mirror memory",
      "waves carry",
      "breakers",
      "caustics*",
      "falls",
      "spray",
      "tiles",
    ].map((n) => `near sea: ${n}`),
    ...["clumps", "over the scene"].map((n) => `near sea: ${n}`),
  ],
};
const HOLD = process.env.BUDGET_HOLD === "1" || process.env.BUDGET_HOLD === "2";
const FINE = process.env.BUDGET_HOLD === "2";
/** page code, before all: which texture a view is of */
const VIEWS_OF = `(() => { const P = globalThis.GPUTexture?.prototype, own = P?.createView; globalThis.__of = new WeakMap(); if (own) P.createView = function (d) { const v = own.call(this, d); __of.set(v, { label: this.label, w: this.width >> (d?.baseMipLevel ?? 0), h: this.height >> (d?.baseMipLevel ?? 0), format: this.format, mip: d?.baseMipLevel ?? 0 }); return v; }; })()`;
/** page code: one image's drawing passes of the near sea: what each draws into, from what, how many corners (BUDGET_WHAT=1) */
const WHAT = `(async () => { const E = GPUCommandEncoder.prototype, own = E.beginRenderPass, P = __bh.renderer.prof, guest = P.guest.bind(P); let inside = false, list = null;
  P.guest = (f) => guest(() => { inside = true; try { return f(); } finally { inside = false; } });
  E.beginRenderPass = function (d) { const p = own.call(this, d); if (!inside || !list) return p; const of = (v) => { const t = __of.get(v); return t ? (t.label || "?") + " " + t.w + "x" + t.h + " " + t.format + (t.mip ? " mip " + t.mip : "") : "?"; };
    const o = { frame: __bh.renderer.frameStamp, label: d.label ?? "", into: [...(d.colorAttachments ?? [])].filter(Boolean).map((a) => of(a.view) + " " + a.loadOp), depth: d.depthStencilAttachment ? of(d.depthStencilAttachment.view) + " " + d.depthStencilAttachment.depthLoadOp : "", draws: 0, corners: 0, by: [] }; list.push(o);
    const pipe = p.setPipeline.bind(p); p.setPipeline = (x) => { o.by.push(x.label || "?"); return pipe(x); };
    for (const m of ["draw", "drawIndexed"]) { const run = p[m].bind(p); p[m] = (n, k = 1, ...x) => { o.draws++; o.corners += n * k; return run(n, k, ...x); }; }
    for (const m of ["drawIndirect", "drawIndexedIndirect", "executeBundles"]) { const run = p[m].bind(p); p[m] = (...x) => { o.draws++; o.by.push(m); return run(...x); }; }
    return p; };
  // (an image takes several of the screen's: listened to until one has gone by whole, then the images after it are told apart by their frame)
  list = []; const r = __bh.renderer, t0 = performance.now(); let first = null;
  while (performance.now() - t0 < 5000) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); if (list.length && first === null) first = r.frameStamp; if (first !== null && r.frameStamp > first) break; }
  const got = list.filter((o) => o.frame === list[0].frame); list = null; E.beginRenderPass = own; P.guest = guest; return got; })()`;
const BACK =
  "(r.constructor.BODY_SUN_NEAR_M = 32, r.bodySunCache = null, r.liteSkip = 0, r.liteUnderOn = true, r.edmundsSkip = 0, r.nearSea.on = true, r.nearSea.scale = null, r.debugSkipShip = SHIP,  __cut([]))";
const only = process.env.BUDGET_CUTS?.split(",");
const ROUNDS = Number(process.env.BUDGET_ROUNDS ?? 2);

interface Took {
  ms: number;
  n: number;
}
/** page code: the whole image's time over a second and a half, the cut let settle first */
const TIME = `(async () => { const r = __bh.renderer, f = () => new Promise((q) => requestAnimationFrame(q));
  for (const t = performance.now(); performance.now() - t < 400; ) { __bh.touch(); await f(); }
  const n0 = r.completedFrames, t0 = r.lastDoneAt; let n = n0, t1 = t0;
  for (const t = performance.now(); performance.now() - t < 1500; ) { __bh.touch(); await f(); if (r.completedFrames !== n) { n = r.completedFrames; t1 = r.lastDoneAt; } }
  return { ms: +((t1 - t0) / Math.max(n - n0, 1)).toFixed(2), n: n - n0 }; })()`;

test.skipIf(!E2E)(
  "where the image's time goes at the sea's edge",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const all: Record<string, { whole: number; saves: Record<string, number[]> }> = {};
    const measure = async (app: App, name: string, world: "edmunds" | "earth", ship = false) => {
      if (process.env.BUDGET_WHAT === "1") {
        const got = await app.js<{ label: string; into: string[]; depth: string; draws: number; corners: number; by: string[] }[]>(WHAT);
        if (!got.length) throw new Error(`${name}: no drawing pass of the near sea was seen`);
        for (const [k, o] of got.entries())
          console.log(
            `  ${name} pass ${k + 1}: ${o.label || "(no name)"} → ${o.into.join(" + ")}${o.depth ? `, depth ${o.depth}` : ""}; ${o.draws} draws, ${o.corners} corners; ${[...new Set(o.by)].join(", ").slice(0, 300)}`,
          );
        await app.shot(`${OUT}/${name}.png`);
        return;
      }
      const back = BACK.replace("SHIP", String(!ship)),
        cuts = Object.entries(
          FINE
            ? { aa: "0", ...Object.fromEntries(Object.entries(PIECES).map(([k, l]) => [k, `__hold(${JSON.stringify(l)})`])) }
            : HOLD
              ? { aa: "0", ...HOLDS }
              : CUTS[world],
        ).filter(([k]) => (!only || only.includes(k) || k === "aa") && (ship || k !== "craft"));
      // (« Auto » holds a hot Mac at 30 images a second, and every cut « saved » nothing: 33.3 ms with and without)
      await app.js(`(globalThis.__cut || ${CUTTER}, __bh.settings.fpsCap = 120, 1)`);
      await app.js(`(() => { const r = __bh.renderer; ${back}; return 1; })()`);
      await app.shot(`${OUT}/${name}.png`);
      if (HOLD) {
        const img = async (f: string) => fromPixels(readPng(new Uint8Array(await Bun.file(f).arrayBuffer())), [0, 60, 1440, 680]);
        const flips: Record<string, number> = {};
        // (the world held for the pictures alone: the water moved between two of them, 0.04 to 0.06 with nothing changed)
        await app.js("(__bh.settings.animate = false, __bh.refresh(), 1)");
        await Bun.sleep(3000);
        // (« emptied »: the witness, passes wiped as before, the water's own drawing: the image must not stay — the relief under the sea was no witness, nobody sees it)
        for (const [key, code] of [...cuts, ["emptied", `__cut(["near sea: drawing*"])`]] as const) {
          await app.js(`(() => { const r = __bh.renderer; ${back}; return 1; })()`);
          await Bun.sleep(500);
          await app.shot(`${OUT}/${name}-whole.png`);
          await app.js(`(() => { const r = __bh.renderer; ${code}; return 1; })()`);
          await Bun.sleep(500);
          await app.shot(`${OUT}/${name}-${key}.png`);
          flips[key] = +flip(await img(`${OUT}/${name}-whole.png`), await img(`${OUT}/${name}-${key}.png`)).mean.toFixed(4);
        }
        console.log(`  held ${name}, FLIP ${JSON.stringify(flips)}`);
        // (no figure is read where the check itself sees nothing)
        if (!(flips.emptied! > 0.05 && flips.emptied! > 5 * flips.aa!))
          throw new Error(`${name}: the water emptied is not seen by the image check`);
        await app.js("(__bh.settings.animate = true, __bh.refresh(), 1)");
        await Bun.sleep(1500);
        // (how often each part's passes are opened, an image: one that runs now and then has its cost spread over the others)
        await app.js(`(() => { const r = __bh.renderer; ${back}; return 1; })()`);
        const ran = await app.js<
          Record<string, number>
        >(`(async () => { __ran = {}; const n = __bh.renderer.completedFrames; for (let i = 0; i < 120; i++) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); }
          const m = Math.max(__bh.renderer.completedFrames - n, 1); return Object.fromEntries(Object.entries(__ran).map(([k, v]) => [k, +(v / m).toFixed(2)])); })()`);
        const of = (l: string[]) =>
          Object.entries(ran).filter(([n]) => l.some((o) => (o.endsWith("*") ? n.startsWith(o.slice(0, -1)) : n === o)));
        for (const [k, l] of Object.entries(HELD))
          console.log(
            `  ${name} ${k}, an image: ${
              of(l)
                .map(([n, v]) => `${n} ${v}`)
                .join(", ") || "none"
            }`,
          );
        const listed = new Set(Object.values(HELD).flatMap((l) => of(l).map(([n]) => n)));
        console.log(
          `  ${name}, in no part: ${Object.entries(ran)
            .filter(([n]) => !listed.has(n))
            .map(([n, v]) => `${n} ${v}`)
            .join(", ")}`,
        );
      }
      // (BUDGET_PASSES=1: the names of what is drawn there; their times overlap and do not add up)
      if (process.env.BUDGET_PASSES === "1") console.log(`  passes ${name} ${JSON.stringify(await app.js(passesJs(40)))}`);
      // (the ground's tiles by kernel over thirty images: those tried under the near sea, and how many it gave back in the worst)
      if (world === "earth")
        console.log(
          `  tiles ${name} ${JSON.stringify(
            await app.js(`(async () => { const c = []; for (let i = 0; i < 30; i++) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); c.push(await __bh.renderer.liteTileCounts()); }
            const by = (k) => c.map((x) => x?.[k] ?? 0).sort((a, b) => a - b), m = (k) => [by(k)[0], by(k)[15], by(k)[29]]; return { all: c[0]?.all, under: m("under"), bare: m("bare"), rest: m("rest"), givenBack: by("bare") }; })()`),
          )}`,
        );
      const wholes: number[] = [],
        got: Record<string, number[]> = {};
      const whole = async () => {
        await app.js(`(() => { const r = __bh.renderer; ${back}; return 1; })()`);
        const t = await app.js<Took>(TIME);
        wholes.push(t.ms);
        return t.ms;
      };
      for (let round = 0; round < ROUNDS; round++) {
        let before = await whole();
        // (two cuts between two whole images)
        for (let i = 0; i < cuts.length; i += 2) {
          const pair: [string, number][] = [];
          for (const [key, code] of cuts.slice(i, i + 2)) {
            await app.js(`(() => { const r = __bh.renderer; ${back}; ${code}; return 1; })()`);
            pair.push([key, (await app.js<Took>(TIME)).ms]);
          }
          const after = await whole();
          for (const [key, ms] of pair) (got[key] ??= []).push((before + after) / 2 - ms);
          before = after;
        }
      }
      wholes.sort((a, b) => a - b);
      const saves = Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v.map((x) => +x.toFixed(1))]));
      all[name] = { whole: wholes[wholes.length >> 1]!, saves };
      if (HOLD && saves.every) {
        const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length,
          sum = Object.entries(saves).reduce((a, [k, v]) => a + (HELD[k] ? mean(v) : 0), 0);
        console.log(
          `  ${name}: the parts add up to ${sum.toFixed(1)} ms, all at once ${mean(saves.every).toFixed(1)}, the image ${all[name]!.whole}`,
        );
      }
      console.log(`${name}: ${all[name]!.whole} ms (${wholes[0]}–${wholes.at(-1)}) ${JSON.stringify(saves)}`);
      writeFileSync(`${OUT}/budget.json`, JSON.stringify(all, null, 1));
    };
    // (its tiles laid again in the background a minute long once the relief is in: not awaited)
    const ready = `(__bh.touch(), __bh.renderer.kernelsSettled && !__bh.renderer.compilesPending && __bh.renderer.nearSea?.state === "drawn" && __bh.renderer.nearSea.share >= 1)`;

    const theirs = wanted.filter((k) => EDMUNDS[k]);
    if (theirs.length) {
      const app = await App.boot({ width: 1440, height: 810, hash: `scene=${encodeURIComponent("Edmunds: the turquoise coast")}` });
      try {
        await app.js(
          `(Object.assign(__bh.settings, { ship: false, traffic: false, autosave: false, sound: false, animate: true, dynamicResolution: false }), __bh.renderer.debugSkipShip = true, document.body.classList.add("hide-ui"), __bh.refresh(), 1)`,
        );
        for (const name of theirs) {
          const [lat, lon, to, out, up, turn, pitch] = EDMUNDS[name]!;
          const la = lat + (out * Math.cos(to * D)) / R / D,
            lo = lon + (out * Math.sin(to * D)) / (R * Math.cos(lat * D)) / D;
          const ground = Math.max(0, await app.js<number>(`__bh.relief("edmunds", ${la}, ${lo})`));
          await app.js(`(__bh.film.eye(${la}, ${lo}, ${ground + up}, ${(to + turn) % 360}, ${pitch}, 55, 0, "edmunds"), __bh.touch(), 1)`);
          await app.waitFor(`(__bh.touch(), !__bh.renderer.edmundsForest?.preparing && !__bh.renderer.edmundsClouds?.preparing)`, 60_000);
          await Bun.sleep(1500);
          await app.waitFor(ready, 90_000);
          await Bun.sleep(3000);
          await measure(app, name, "edmunds");
        }
        expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
      } finally {
        app.close();
      }
    }
    const ours = wanted.filter((k) => EARTH[k] || k === APPROACH);
    if (ours.length) {
      const app = await App.boot({ width: 1440, height: 810, hash: "scene=game:artemis", tiles: true, initScript: VIEWS_OF });
      try {
        await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, animate: true });
          __bh.game.setDate("2026-07-10T15:30:00Z"); document.body.classList.add("hide-ui"); __bh.renderer.debugSkipShip = true;
          __bh.renderer.seaOverride = { wind: { hs: 0.3, tp: 3, to: 1.2 }, swell: { hs: 0.7, tp: 8, to: 1.2 }, source: "marine" }; return 1; })()`);
        for (const name of ours) {
          const V = EARTH[name];
          if (V) {
            const [lat, lon, up, heading, pitch] = V;
            const N = await app.js<number>(`__bh.sys.geoid(${lat}, ${lon})`);
            const why = await app.js(
              `__bh.viewAt(${lat}, ${lon}, { altM: ${up + N}, heading: ${heading}, pitch: ${pitch}, fov: 55 }) ?? null`,
            );
            if (why) throw new Error(`viewAt: ${why}`);
          } else {
            // (the F-35 held 12 m over the sea, its nose up, as it comes down to it: the clock stands, the images go on)
            await app.js(`(__bh.settings.vessel = "f35", 1)`);
            await app.waitFor(`__bh.fleet.active === "f35"`, 60_000);
            await app.js(
              `(__bh.game.flyAt(43.0669, 6.1012, 12, 20, 70), __bh.camera.pilot.throttle = 0.5, __bh.settings.animate = false, __bh.settings.shipMount = "chase", __bh.renderer.debugSkipShip = false, __bh.refresh(), __bh.camera.viewReset?.(), 1)`,
            );
          }
          await app.dataSettled(`sea-budget ${name}`, { maxMs: 45_000 }).catch((e) => console.log(String(e).slice(0, 120)));
          await app.waitFor(ready, 90_000).catch((e) => console.log(name, String(e).slice(0, 160)));
          await Bun.sleep(3000);
          await measure(app, name, "earth", name === APPROACH);
        }
        expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
      } finally {
        app.close();
      }
    }
    for (const [name, { whole, saves }] of Object.entries(all)) {
      // (the witnesses: nothing cut, nothing saved; the ground's pass gone, something is)
      const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length,
        none = mean(saves.aa!);
      expect(Math.abs(none), `${name}: the witness`).toBeLessThan(0.08 * whole);
      if (saves.all) expect(mean(saves.all), `${name}: the ground cut`).toBeGreaterThan(Math.abs(none));
    }
  },
  1_200_000,
);
