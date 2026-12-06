import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";

// The airport view's film (VIDEOS-PROMO §10 — Sam, 4 Dec 2026: « fais aussi une vidéo de airport view (laisse les avions charger
// 2-3 minutes), garde les UI et le son et la radio (FR) »): a busy airport by day, its real traffic, the mode in Cinema — its own
// director choosing every shot, the test's hands off —, filmed frame by frame with its interface (the flight's strap, the movements'
// board, the plan, the radio, the tags, the desk, the cinema bars), the airliners' engines heard from the view, and its radio in French:
// each line taped with its frame, said again after the capture (tests/e2e/lib/radio-voices.ts — the tower by Aura's Agathe, each crew
// its own voice), through a radio's band, mixed in at its frame.
//   1. the mode started, the radio's language set (settings.atcRadio: at a French airfield « auto » — French to French crews, English to
//      the others, as there —, elsewhere « fr »), the weather fair;
//   2. the traffic let load for PROMO_AIRPORT_LOAD_S (150 s) in real time: the queue, the aircraft about, said every 15 s;
//   3. the film, PROMO_AIRPORT_S (45 s) frame by frame — the traffic on the film's clock, its feed keeping what the frames still draw
//      (TrafficFeed.lag) —, the queue and the shot said each second;
//   4. the sound, the radio, the summary.
// Done when: the film is made, a movement filmed, the radio heard at least once, the settings held, no kernel failed, the sound as long
// as the film. Duration: ~5 min of loading, then ~2–5 s a frame at ratio 2 in HDR10.
// PROMO_AIRPORT (LFPG): the airport's code — by day at the hour it is filmed.

const R = promoRender();
const CODE = (process.env.PROMO_AIRPORT ?? "LFPG").toUpperCase();
const LOAD_S = Number(process.env.PROMO_AIRPORT_LOAD_S ?? 150);
const FILM_S = Number(process.env.PROMO_AIRPORT_S ?? 45);
const RADIO = (process.env.PROMO_ATC ?? (CODE.startsWith("LF") ? "auto" : "fr")) as "auto" | "fr" | "en";
const WEATHER = process.env.PROMO_WEATHER ?? "fair";
const LIMIT = promoTimeout(3_600_000);
/** the interface's layers filmed (ui/airportui.ts AIRPORT_LAYERS) */
const FILM_LAYERS = { flight: true, board: true, plan: true, radio: true, tags: true, weather: false, director: false, bars: true };
const DIR = promoDir(`airport-${CODE.toLowerCase()}`);
mkdirSync(DIR, { recursive: true });

interface St {
  code: string;
  shot: string;
  current: string | null;
  queue: { id: string; cs: string; eta: number; dep: boolean }[];
  /** the aircraft the feed holds (the traffic about) */
  others?: number;
}
const STATE = `(() => { const s = __bh.airport.state(); return s && { code: s.code, shot: s.shot, current: s.current,
  queue: s.queue.map((q) => ({ id: q.id, cs: q.cs, eta: q.eta, dep: q.dep })), others: __bh.trafficFocus()?.planes ?? null }; })()`;
const said = (S: St | null) =>
  S
    ? `${S.queue.length} en file (${S.queue
        .slice(0, 5)
        .map((q) => `${q.cs}${q.dep ? "↗" : "↘"}${Math.round(q.eta)}`)
        .join(" ")})`
    : "—";

describe.skipIf(!E2E)(`the airport view's film — ${CODE}, its interface, its sound, its radio`, () => {
  let app: App;
  beforeAll(async () => {
    // (the game in French — Sam's: the interface as he plays it, with the radio's French)
    app = await App.boot({ width: R.width, height: R.height, tiles: true, lang: "fr", hash: "scene=game:artemis" });
    await app.waitFor("__bh.camera.piloting", 120_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(
    `${CODE}: ${LOAD_S} s of loading, ${FILM_S} s filmed with the interface and the radio`,
    async () => {
      await app.scenario(`Vidéo promo · vue aéroport ${CODE} · interface, son, radio (${RADIO}) · ${promoLabel(R)}`);
      app.steps(["la vue aéroport lancée", `le trafic chargé (${LOAD_S} s)`, `le film (${FILM_S} s)`, "le son, la radio, le bilan"]);

      await app.step("la vue aéroport lancée");
      await app.js(
        `(() => { Object.assign(__bh.settings, { traffic: true, sound: true, atcRadio: ${JSON.stringify(RADIO)} }); __bh.refresh(); return 1; })()`,
      );
      await app.js(`__bh.airport.start(${JSON.stringify(CODE)}, "cinema")`);
      await app.waitFor(`__bh.airport.state()?.code === ${JSON.stringify(CODE)}`, 90_000);
      // (the weather asked once the mode is on — its launch sets the real one)
      if (WEATHER !== "real")
        await app.js(
          `(() => { Object.assign(__bh.settings, { weather: ${JSON.stringify(WEATHER)}, wind: 0 }); __bh.refresh(); return 1; })()`,
        );
      // (the film's layers: what the airport tells — the flight's strap, the movements' board, the plan, the radio, the tags, the cinema's
      // bars —; its controls left out — the director's desk, the weather's form)
      const layers = await app.js<string>(`(() => { const want = ${JSON.stringify(FILM_LAYERS)};
        for (const [k, on] of Object.entries(want)) { const b = document.querySelector(\`[data-testid="airport-layer-\${k}"]\`);
          if (b && (b.getAttribute("aria-pressed") === "true") !== on) b.click(); }
        return [...document.querySelectorAll('[data-testid^="airport-layer-"]')].map((b) => b.dataset.testid.slice(14) + (b.getAttribute("aria-pressed") === "true" ? "+" : "−")).join(" "); })()`);
      console.log(`  layers: ${layers}`);
      // (what stands in the frame's top left corner — two small boxes seen there in the first trial, 4 Dec 2026)
      const corner = await app.js<string[]>(
        `document.elementsFromPoint(10, 7).map((e) => e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + (typeof e.className === "string" && e.className ? "." + e.className.split(" ").join(".") : ""))`,
      );
      console.log(`  top left corner: ${corner.join(" > ")}`);
      const local = await app.js<string>(
        `(() => { const s = __bh.airport.state(); return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date()) + " UTC"; })()`,
      );
      await app.stepDone(`${CODE} · radio ${RADIO} · temps ${WEATHER} · ${local}`);

      await app.step(`le trafic chargé (${LOAD_S} s)`);
      const t0 = performance.now();
      let S: St | null = null;
      // (the state read each second, said every 15 s — a counter on the wait, never a long silent sleep: E2E-VOLS)
      for (let k = 1; (performance.now() - t0) / 1000 < LOAD_S; k++) {
        await Bun.sleep(1000);
        S = await app.js<St | null>(STATE);
        if (k % 15 !== 0) continue;
        const s = Math.round((performance.now() - t0) / 1000);
        await app.progress(`${s} / ${LOAD_S} s · ${said(S)} · ${S?.others ?? "?"} avions suivis`);
        console.log(`  ${s} s: ${said(S)} · ${S?.others ?? "?"} aircraft held · shot ${S?.shot}`);
      }
      // (none in the queue yet — a quiet quarter of an hour —: 90 s more at most, said)
      if (!S?.queue.length) {
        const ways = await app.js<number>(`__bh.camera.ilsRunways(${JSON.stringify(CODE)})?.ends.length ?? -1`).catch(() => -1);
        console.log(`  no movement yet (${ways} runway ends known) — 90 s more at most`);
        // (the nearest aircraft as the view sees them: their phase, height over the ground, distance — why none is a movement)
        const near = await app.js<string[]>(`(() => { const b = __bh.airport.brief(), D = Math.PI / 180; if (!b) return [];
          return __bh.camera.trafficNow().map((c) => {
            const lat = Math.asin(c.p[2] / Math.hypot(...c.p)) / D, lon = Math.atan2(c.p[1], c.p[0]) / D;
            const d = Math.hypot(lat - b.lat, (lon - b.lon) * Math.cos(b.lat * D)) * 111.2;
            return [d, \`\${c.cs || c.id} \${c.phase ?? "?"} \${c.gnd ? "gnd" : Math.round(c.over ?? -1) + " m"} \${d.toFixed(1)} km \${Math.round(Math.hypot(...c.v))} m/s\${c.unheard ? " unheard" : ""}\`]; })
            .sort((a, b) => a[0] - b[0]).slice(0, 12).map((x) => x[1]); })()`);
        console.log(`  nearest: ${near.join(" · ")}`);
        await app.waitFor(`(__bh.airport.state()?.queue.length ?? 0) > 0`, 90_000);
        S = await app.js<St | null>(STATE);
      }
      expect(S?.queue.length ?? 0).toBeGreaterThan(0);
      await app.settled(90_000);
      await app.shot(join(DIR, "before-film.png"));
      await app.stepDone(said(S));

      await app.step(`le film (${FILM_S} s)`);
      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R, ui: true });
      // (the airport's own director films: the free camera as the mode moves it, the test's hands off)
      await D.program([{ kind: "free", hold: 1e6, label: "the airport's own director" }]);
      const line: { t: number; shot?: string; cur?: string | null; n?: number; lagS?: number }[] = [];
      const filmed = new Set<string>();
      const w0 = performance.now();
      await D.roll(FILM_S, async (t) => {
        if (Math.round(t * D.fps) % D.fps !== 0) return;
        const s = await app.js<St | null>(STATE);
        const q = s?.queue.find((x) => x.id === s.current);
        if (s?.current) filmed.add(s.current);
        const lagS = Math.round((performance.now() - w0) / 1000 - t);
        line.push({ t: Math.round(t), shot: s?.shot, cur: q?.cs ?? s?.current, n: s?.queue.length, lagS });
        console.log(
          `  t ${t.toFixed(0)} s · ${q ? `${q.cs}${q.dep ? "↗" : "↘"} ${Math.round(q.eta)} s` : "—"} · ${s?.shot} · ${said(s)} · ${lagS} s behind the wall`,
        );
      });
      writeFileSync(join(DIR, "timeline.json"), `${JSON.stringify(line)}\n`);
      await app.stepDone(`${filmed.size} vols filmés · ${[...new Set(line.map((l) => l.shot))].join(", ")}`);

      await app.step("le son, la radio, le bilan");
      const out = await D.stop();
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
      expect(cuts.render.drift).toEqual([]);
      const kernels = promoKernels(cuts);
      console.log(kernels.line);
      expect(kernels.failed).toEqual([]);
      console.log(`  cuts.json: frames ${cuts.frames}, a frame ${JSON.stringify(cuts.renderMs)} ms, sound ${JSON.stringify(cuts.audio)}`);
      expect(cuts.audio?.frames).toBe(cuts.frames);
      const radio = existsSync(join(DIR, "radio.json"))
        ? (JSON.parse(readFileSync(join(DIR, "radio.json"), "utf8")) as {
            lines: unknown[];
            said: { at: number; who: string; lang: string; text: string; voice: string }[];
          })
        : { lines: [], said: [] };
      for (const l of radio.said) console.log(`  📻 ${l.at.toFixed(1)} s · ${l.who} (${l.lang}, ${l.voice}) · ${l.text}`);
      expect(filmed.size).toBeGreaterThan(0);
      expect(radio.said.length).toBeGreaterThan(0);
      if (R.hdr) expect(existsSync(join(DIR, "ui-layer-first.png"))).toBe(true);
      expect(out).toBeTruthy();
      await app.stepDone(
        `${out} · ${(cuts.frames / cuts.fps).toFixed(1)} s · ${radio.said.length} lignes radio · ${cuts.renderMs.median} ms une image`,
      );
    },
    LIMIT,
  );
});
