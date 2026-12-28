import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { DAY_RAISE_SDR } from "../../../src/system/space-eye";
import { App, E2E, stopServer } from "../lib/app";
import { passesJs } from "../lib/bridge-views";
import { placeLow } from "../lib/place";
import { EARTH_SETTINGS, sceneryReady } from "../lib/plan-views";
import { writePng } from "../lib/png";

// (a measure) How bright a day is drawn (docs/PLAN-BEAUTE-BUDGET-CONSTANT.md B11): one frozen view from the F-35's seat, drawn
// again without the day's raise (space-eye.ts dayRaise, renderer.dayRaiseOff), with it, without; DE_EV=0.5,w1: and at that bias (w: with it and the daylight balance at 1)
// without it (settings.exposure). 90 frames each: the image is stored pre-exposed. In SDR (exportRGBA). For each: the image's
// luminance quantiles (levels of 255) and its share burnt (a channel at 254 or more); once a scene, what the meter read and what it
// asked for. The witnesses: without the raise twice, the median within 1.5 levels; the raise seen by day, nothing changed at sunset
// and by night. DE_ONLY=name,name some scenes; DE_OUT (remote-results/day-exposure): <scene>-<side>.png, figures.json.
// Duration: ~1 min a scene on an M1.
// Done when: every scene drawn at each exposure, the two witnesses pass, no console error.
const OUT = process.env.DE_OUT ?? "remote-results/day-exposure";
const ONLY = process.env.DE_ONLY?.split(",");
const SIDES = ["off", "on", ...(process.env.DE_EV ?? "").split(",").filter(Boolean)];
type Scene = { name: string; date: string; at: [number, number, number, number, number]; look?: number; wx?: string };
const SCENES: Scene[] = (<Scene[]>[
  { name: "maures", date: "2026-07-10T09:30:00Z", at: [43.19, 6.25, 150, 60, 120], look: -6 },
  { name: "paris", date: "2026-07-10T11:00:00Z", at: [48.8606, 2.28, 350, 90, 120], look: -6 },
  { name: "alps", date: "2026-07-10T11:00:00Z", at: [45.92, 6.87, 900, 130, 140] },
  { name: "sea-clouds", date: "2026-07-10T13:00:00Z", at: [42.8, 5.9, 2900, 270, 140], look: -4, wx: "cloudy" },
  { name: "sunset", date: "2026-07-10T18:50:00Z", at: [42.8, 5.9, 2900, 290, 140], look: -2, wx: "fair" },
  { name: "golden", date: "2026-07-10T18:20:00Z", at: [45.92, 6.87, 1500, 250, 140], look: -3, wx: "fair" },
  { name: "dusk", date: "2026-07-10T19:45:00Z", at: [42.8, 5.9, 2900, 300, 140], look: -2, wx: "clear" },
  { name: "paris-night", date: "2026-07-10T22:30:00Z", at: [48.8606, 2.28, 350, 90, 120], look: -6 },
]).filter((s) => !ONLY || ONLY.includes(s.name));

describe.skipIf(!E2E)("the day's exposure", () => {
  let app: App | undefined;
  afterAll(() => {
    app?.close();
    stopServer();
  });
  const figures: Record<string, unknown> = {};

  test.each(SCENES)(
    "$name",
    async (S) => {
      mkdirSync(OUT, { recursive: true });
      app?.close();
      const a = (app = await App.boot({
        hash: `scene=${encodeURIComponent("Earth: the Blue Marble")}`,
        width: 1440,
        height: 810,
        tiles: true,
      }));
      a.steps([S.name]);
      await a.step(S.name);
      await a.js(
        `(() => { Object.assign(__bh.settings, ${EARTH_SETTINGS}, { ship: true, vessel: "f35", dynamicResolution: false, exposure: 0, weather: "${S.wx ?? "fair"}" }); __bh.game.setDate("${S.date}"); return 1; })()`,
      );
      await a.waitFor(`__bh.fleet.active === "f35"`, 60_000);
      const placed = await placeLow(a, S.at, S.look ?? 0);
      await a.dataSettled(S.name, { maxMs: 120_000 }).catch((e) => console.log(`  ⚠ ${String(e).slice(0, 200)}`));
      const scenery = await sceneryReady(a, 90_000);
      await a.js(`(document.body.classList.add("hide-ui"), 1)`);
      await a.settled(90_000);
      await a.exposureSettled();
      const meter = await a.js<
        Record<string, number>
      >(`(() => { const r = __bh.renderer; return { ev: r.autoEVDrawn, incident: r.meterIncident,
        incidentEV: Math.log2(0.4 / r.meterIncident), eye: r.eyeIncident, keep: r.shadowKeep, camera: +r.lookCamera, height: r.meterHeightM }; })()`);
      const draw = async (side: string) => {
        const ev = side === "on" || side === "off" || side.startsWith("w") ? 0 : Number(side);
        const o = await a.js<{
          w: number;
          h: number;
          d: string;
          ev: number;
        }>(`(async () => { const r = __bh.renderer, s = __bh.settings; s.exposure = ${ev}; r.dayRaiseOff = ${side !== "on" && !side.startsWith("w")}; r.dayWhite = ${side.startsWith("w") ? Number(side.slice(1)) : side === "on" ? 0.6 : 0}; __bh.refresh();
          for (let k = 0; k < 90; k++) { __bh.touch(); await new Promise(requestAnimationFrame); }
          r.settleExposure(); for (let k = 0; k < 40; k++) { __bh.touch(); await new Promise(requestAnimationFrame); }
          const evNow = r.autoEVDrawn;
          const x = await r.exportRGBA(s, true); s.exposure = 0;
          const d = await new Promise((q) => { const f = new FileReader(); f.onload = () => q(f.result); f.readAsDataURL(new Blob([x.data])); });
          return { w: x.width, h: x.height, d: d.slice(d.indexOf(",") + 1), ev: evNow }; })()`);
        const src = Buffer.from(o.d, "base64");
        const rgb = new Uint8Array(3 * o.w * o.h);
        const lum: number[] = [];
        let burnt = 0;
        for (let i = 0; i < o.w * o.h; i++) {
          for (let c = 0; c < 3; c++) rgb[3 * i + c] = src[4 * i + c]!;
          if (Math.max(rgb[3 * i]!, rgb[3 * i + 1]!, rgb[3 * i + 2]!) >= 254) burnt++;
          // (the outside alone: the image's upper three fifths, the panel under them)
          if (i < 0.6 * o.w * o.h && i % 5 === 0) lum.push(0.2126 * rgb[3 * i]! + 0.7152 * rgb[3 * i + 1]! + 0.0722 * rgb[3 * i + 2]!);
        }
        lum.sort((x, y) => x - y);
        const q = (p: number) => +lum[Math.floor(p * (lum.length - 1))]!.toFixed(1);
        return {
          ...o,
          rgb,
          stats: {
            ev: +o.ev.toFixed(3),
            p5: q(0.05),
            p50: q(0.5),
            p95: q(0.95),
            p99: q(0.99),
            burnt: +((100 * burnt) / (o.w * o.h)).toFixed(3),
          },
        };
      };
      const row: Record<string, { ev: number; p5: number; p50: number; p95: number; p99: number; burnt: number }> = {};
      for (const side of SIDES) {
        const x = await draw(side);
        row[side] = x.stats;
        writeFileSync(`${OUT}/${S.name}-${side}.png`, writePng(x.w, x.h, x.rgb));
      }
      const again = await draw("off");
      // (the GPU's passes, the game's own image: for an A/B of two builds, alternated)
      await a.js(`(() => { const r = __bh.renderer; r.dayRaiseOff = false; r.dayWhite = 0.6; __bh.refresh(); return 1; })()`);
      const passes = await a.js<unknown>(passesJs(60));
      // (the light's own colours, no curve, no grade: red and blue over green at points of the view)
      const raw = await a.js<unknown>(`(async () => { const r = __bh.renderer, s = __bh.settings, was = [s.tonemap, s.lookProfile];
        r.dayRaiseOff = true; r.dayWhite = 0; Object.assign(s, { tonemap: "clamp", lookProfile: "neutral", exposure: -1.5 }); __bh.refresh();
        for (let k = 0; k < 100; k++) { __bh.touch(); await new Promise(requestAnimationFrame); }
        const x = await r.exportRGBA(s, true); Object.assign(s, { tonemap: was[0], lookProfile: was[1], exposure: 0 }); r.dayRaiseOff = false; r.dayWhite = 0.6;
        const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, out = {};
        for (const [n, u, v] of [["zenith", 0.5, 0.04], ["mid", 0.5, 0.25], ["above", 0.3, 0.41], ["horizon", 0.3, 0.44], ["far", 0.3, 0.49], ["near", 0.85, 0.62]]) {
          const c = [0, 0, 0];
          for (let j = -6; j < 6; j++) for (let i = -40; i < 40; i++) { const k = 4 * ((Math.round(v * x.height) + j) * x.width + Math.round(u * x.width) + i);
            for (let q = 0; q < 3; q++) c[q] += lin(x.data[k + q]) / 960; }
          out[n] = [c[0] / c[1], c[2] / c[1], c[1]].map((z) => +z.toFixed(3));
        }
        return out; })()`);
      figures[S.name] = { placed, scenery, meter, exposures: row, again: again.stats, passes, raw };
      writeFileSync(`${OUT}/figures.json`, `${JSON.stringify(figures, null, 1)}\n`);
      console.log(`  ${S.name}: ${JSON.stringify({ meter, row })}`);
      expect(Math.abs(again.stats.p50 - row.off!.p50)).toBeLessThan(1.5);
      if (S.name === "golden") {
        // (between: some of the day's raise, its look alone)
        expect(meter.keep!).toBeGreaterThan(0);
        expect(meter.keep!).toBeLessThan(1);
      } else if (meter.keep! > 0.99) {
        expect(row.on!.ev - row.off!.ev).toBeCloseTo(DAY_RAISE_SDR, 1);
        expect(row.on!.p50).toBeGreaterThan(row.off!.p50 + 5);
        expect(row.on!.burnt).toBeLessThan(0.1);
      } else {
        expect(meter.keep).toBe(0);
        expect(Math.abs(row.on!.ev - row.off!.ev)).toBeLessThan(0.05);
        expect(Math.abs(row.on!.p50 - row.off!.p50)).toBeLessThan(1.5);
      }
      expect(a.cdp.errors).toEqual([]);
    },
    900_000,
  );
});
