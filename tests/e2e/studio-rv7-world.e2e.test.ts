import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { MESH } from "../../src/game/airtypes";
import { App, E2E, stopServer } from "./lib/app";

/** an airliner of the real traffic: the A320s near the view rigged (their feed's id) or any of the airliners' meshes (plain: no id —
 *  paired by mesh and nearest, as the film does) */
const AIRLINERS = Object.keys(MESH);
const airliner = (o: { id: string; uid?: string }) => !!o.uid || AIRLINERS.includes(o.id);

// PLAN-RENDU-VIDEO-AAA RV7 — everything in the view is in the film (Sam, 4 Dec 2026: « assure-toi que ça marche avec le jeu en réseau,
// les avions de ligne réels, les combats », then « TOUT ce qui est dans la vue en jeu doit être enregistré »). Two players in a room
// (Ana records, Ben flies 3 km ahead of her), the real traffic about Paris, a free fight: Ana locks Ben and fires an AIM-120 while she
// records, and changes her PCD's left page. At every frame kept (`__bh.studio.rec.probe`: read at the very frame, not at a page's
// animation frame) what the scene drew (`__bh.studio.scene()`: the room's craft from the camera, the others — airliners by their feed's
// id, the missiles, Ben's wreck —, the traffic's lights, the PCD's pages and the altitude it shows, the clouds' drift) with the
// recording's clock; filmed (Render › Video › the recording, a draft), each film frame traced the same way: the film, interpolated to
// each live sample's time, against it. (No witness since 4 Dec 19:30 UTC: the room's session is set aside while a recording is filmed —
// it set the scene on the room's hour every 5 s, Ben thousands of km off and the clouds jumping, Sam's « flicker entre 2 positions ».)
// Out: remote-results/rv7-world/ (probe.json with the raw samples and film frames, the live and film shots), board
// docs/progress/rendu-video/rv7-monde.jpg. Duration: ~6 min on this Mac (two pages).
// Done when: the room's craft in the film within 0.5 m of the live, the airliners and the missiles within 2 m, the clouds' drift within
// 1 m, the PCD's pages the same at every sample and its altitude within 1 m. The frames incomplete are told, not asserted (the pages run
// without the tiles' network — studio-rv2 asserts them).

afterAll(stopServer);
const OUT = "remote-results/rv7-world";
const BOARD = "docs/progress/rendu-video";
mkdirSync(OUT, { recursive: true });
mkdirSync(BOARD, { recursive: true });
const FPS = 24;
const FILM_CAP_S = 480;
const TRAFFIC_WAIT_MS = 150_000;

type V3 = [number, number, number];
type Scene = {
  net: { slot: number; at: V3 }[];
  others: { id: string; uid?: string; rel: V3 }[];
  lamps: number;
  pcd: { pages: string; alt: number | null } | null;
  wx: { drift: V3; wet: number };
};
type Sample = { t: number; sc: Scene };
type FilmFrame = { recT: number; sc: Scene };

const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const lerp = (a: readonly number[], b: readonly number[], u: number) => a.map((x, k) => x + (b[k]! - x) * u) as V3;

/** The scene at a time from frames about it (the recording's, read at each frame kept): the two frames about it, each item paired (by
 *  slot, by the traffic's id, by its mesh and nearest within 1 km) and its place interpolated — one without its pair as the earlier frame
 *  has it, the rest the earlier frame's: as the film sets it (game/others-between.ts). */
function filmAt(film: FilmFrame[], t: number): Scene | null {
  let k = -1;
  for (let i = 0; i + 1 < film.length; i++) if (film[i]!.recT <= t && film[i + 1]!.recT >= t) k = i;
  if (k < 0) return null;
  const A = film[k]!,
    B = film[k + 1]!;
  const u = B.recT > A.recT ? (t - A.recT) / (B.recT - A.recT) : 0;
  const net = A.sc.net.flatMap((x) => {
    const y = B.sc.net.find((q) => q.slot === x.slot);
    return y ? [{ slot: x.slot, at: lerp(x.at, y.at, u) }] : [];
  });
  const used = new Set<number>();
  const others = A.sc.others.flatMap((x) => {
    let j = -1;
    if (x.uid) j = B.sc.others.findIndex((q) => q.uid === x.uid);
    else {
      let bd = 1000;
      B.sc.others.forEach((q, i) => {
        if (q.uid || q.id !== x.id || used.has(i)) return;
        const d = dist(q.rel, x.rel);
        if (d < bd) (bd = d), (j = i);
      });
    }
    if (j < 0) return [x];
    used.add(j);
    return [{ ...x, rel: lerp(x.rel, B.sc.others[j]!.rel, u) }];
  });
  // (the clouds' drift wraps: across a wrap, the nearer frame's)
  const wrap = dist(A.sc.wx.drift, B.sc.wx.drift) > 1000;
  const wx = { drift: wrap ? (u < 0.5 ? A : B).sc.wx.drift : lerp(A.sc.wx.drift, B.sc.wx.drift, u), wet: A.sc.wx.wet };
  return { net, others, lamps: A.sc.lamps, pcd: A.sc.pcd, wx };
}

/** Each film frame (`samples`: what it drew, at its recording's time) against the recording at that time (`film`: the frames kept, about
 *  it, interpolated): the room's craft's, the airliners', the rest's (missiles, wrecks) offsets [m]; the clouds; the PCD. */
function compare(samples: Sample[], film: FilmFrame[]) {
  const net: number[] = [],
    traffic: number[] = [],
    combat: number[] = [],
    clouds: number[] = [];
  let pcdSame = 0,
    pcdN = 0,
    lampsSame = 0,
    n = 0;
  const pcdAlt: number[] = [];
  const series: { t: number; net: number | null; traffic: number | null; combat: number | null; clouds: number }[] = [];
  for (const s of samples) {
    const f = filmAt(film, s.t);
    if (!f) continue;
    n++;
    const row = {
      t: s.t,
      net: null as number | null,
      traffic: null as number | null,
      combat: null as number | null,
      clouds: dist(s.sc.wx.drift, f.wx.drift),
    };
    clouds.push(row.clouds);
    for (const x of s.sc.net) {
      const y = f.net.find((q) => q.slot === x.slot);
      if (y) net.push((row.net = Math.max(row.net ?? 0, dist(x.at, y.at))));
    }
    for (const x of s.sc.others) {
      let best = Number.POSITIVE_INFINITY;
      for (const y of f.others)
        if ((x.uid && y.uid === x.uid) || (!x.uid && !y.uid && y.id === x.id)) best = Math.min(best, dist(x.rel, y.rel));
      if (!Number.isFinite(best)) continue;
      if (airliner(x)) traffic.push((row.traffic = Math.max(row.traffic ?? 0, best)));
      else combat.push((row.combat = Math.max(row.combat ?? 0, best)));
    }
    if (s.sc.lamps === f.lamps) lampsSame++;
    if (s.sc.pcd && f.pcd) {
      pcdN++;
      if (s.sc.pcd.pages === f.pcd.pages) pcdSame++;
      if (s.sc.pcd.alt !== null && f.pcd.alt !== null) pcdAlt.push(Math.abs(s.sc.pcd.alt - f.pcd.alt));
    }
    series.push(row);
  }
  const stat = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return { n: s.length, median: s[Math.floor(s.length / 2)] ?? null, max: s.at(-1) ?? null };
  };
  return {
    samples: n,
    net: stat(net),
    traffic: stat(traffic),
    combat: stat(combat),
    clouds: stat(clouds),
    lamps: { same: lampsSame, of: n },
    pcd: { same: pcdSame, of: pcdN, alt: stat(pcdAlt) },
    series,
  };
}

describe.skipIf(!E2E)("RV7 — the room, the real traffic and the fight in the film", () => {
  let a: App;
  let b: App;
  let sa = 0;
  let sb = 0;
  const SETUP = `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", wind: 0, wingmen: 0, autosave: false }); return 1; })()`;
  beforeAll(async () => {
    // (no fine tiles: what is measured is the state replayed, not the imagery — at 220 m/s each film frame waited for its IGN tiles)
    a = await App.boot({ width: 1600, height: 900, lang: "fr", hash: "scene=game:artemis", tiles: false });
    await a.waitFor("__bh.camera.piloting", 120_000);
    await a.js(SETUP);
    await a.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await a.js(`(() => { __bh.net.setName("Ana"); return 1; })()`);
    await a.js(`__bh.net.create("Film")`);
    await a.waitFor(`!!__bh.net.net?.room`, 20_000);
    const code = await a.js<string>(`__bh.net.net.room.code`);
    sa = await a.js<number>(`__bh.net.net.room.slot`);
    // (Ben's page small: the GPU is Ana's, who records and films)
    b = await App.boot({ width: 640, height: 360, lang: "fr", hash: `scene=game:artemis&join=${code}`, tiles: false });
    await b.waitFor(`__bh.net?.net?.room?.code === "${code}" && __bh.camera.piloting`, 120_000);
    await b.js(SETUP);
    await b.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    // (Ben's page light: its images capped — the GPU is Ana's, who records and films)
    await b.js(`(() => { __bh.net.setName("Ben"); Object.assign(__bh.settings, { traffic: false, fpsCap: 30 }); return 1; })()`);
    sb = await b.js<number>(`__bh.net.net.room.slot`);
    await b.waitFor(`__bh.net.net.clock.synced && !__bh.net.session.teleport(-1).includes("clock")`, 30_000);
  }, 480_000);
  afterAll(() => {
    // (what the pages said went wrong — a page lost mid-test is seen here)
    for (const [n, p] of [
      ["Ana", a],
      ["Ben", b],
    ] as const)
      if (p?.cdp.errors.length) console.log(`  ${n}'s errors: ${p.cdp.errors.slice(-8).join(" | ").slice(0, 3000)}`);
    b?.close();
    a?.close();
  });

  test("record the room, the traffic and a missile fired; film it; the film is what was seen", async () => {
    a.steps([
      "les deux F-35 au-dessus de Paris, en combat libre",
      "le trafic réel autour d'Ana",
      "● : Ana enregistre — verrouillage, AIM-120 jusqu'à Ben abattu, page du PCD",
      "● : l'enregistrement gardé",
      "le film (brouillon 640×360), chaque image relevée",
      "le témoin : le film sans réécriture",
      "la mesure et les images",
    ]);
    await a.scenario("RV7 monde · salle à deux, trafic réel, missile, PCD");

    await a.step("les deux F-35 au-dessus de Paris, en combat libre");
    // (Ana over the north of Paris heading east at 3 000 m, Ben 3 km ahead of her, both on their autopilots at 220 m/s)
    const LAT = 49.05,
      LON = 2.3,
      ALT = 3000,
      SPD = 220;
    const dLon = 3000 / (111_320 * Math.cos((LAT * Math.PI) / 180));
    // (each placed, a few steps in the air, its autopilot on in the same call: no glide at idle — E2E-VOLS rule 13)
    const fly = (lon: number) =>
      `__bh.game.flyAt(${LAT}, ${lon}, ${ALT}, 90, ${SPD}); for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: ${ALT}, spd: ${SPD} }); c.jetModes.hdg = Math.PI / 2;`;
    await a.js(`(() => { Object.assign(__bh.settings, { traffic: true, f35Invulnerable: true, f35EnemyMissiles: false, weather: "cloudy" });
      ${fly(LON)} __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset(); return 1; })()`);
    await b.js(`(() => { ${fly(LON + dLon)} return 1; })()`);
    for (const p of [a, b]) await p.waitFor(`__bh.net.match.match?.mode === "free" && !!__bh.camera.combat?.free`, 20_000);
    await a.waitFor(`__bh.camera.combat.world.targets.some((q) => q.peer === ${sb} && q.alive && !q.friendly)`, 20_000);
    await a.waitFor(`__bh.renderer.netShipsCam.some((s) => s.slot === ${sb})`, 20_000);
    const ben = await a.js<number>(`Math.hypot(...__bh.renderer.netShipsCam.find((s) => s.slot === ${sb}).at)`);
    await a.stepDone(`Ana slot ${sa}, Ben slot ${sb} à ${(ben / 1000).toFixed(2)} km devant, combat libre`);

    await a.step("le trafic réel autour d'Ana");
    // (both flights paused while the traffic and the place's data come — Sam, 4 Dec: « l'attente fait dériver les joueurs » —: the
    // traffic, the tiles and the compiles go on under freeze; the flights let go just before the recording)
    await Promise.all([a.js("(__bh.freeze(true), 1)"), b.js("(__bh.freeze(true), 1)")]);
    const t0 = Date.now();
    let planes = 0;
    // (the feed's airliners take about 2 min to come — Sam, 4 Dec 2026 —: 150 s at most, the count shown)
    while (Date.now() - t0 < TRAFFIC_WAIT_MS) {
      planes = await a.js<number>(
        `__bh.renderer.combatOthers.filter((o) => !!o.uid || ${JSON.stringify(AIRLINERS)}.includes(o.id)).length`,
      );
      if (planes >= 3) break;
      await a.progress(
        `avions de ligne dessinés ${planes} · ${((Date.now() - t0) / 1000).toFixed(0)} / ${TRAFFIC_WAIT_MS / 1000} s`,
        await a.js<string>(`JSON.stringify({ planes: __bh.trafficFocus()?.planes, status: __bh.trafficFocus()?.status })`),
      );
      await Bun.sleep(2000);
    }
    const feed = await a.js<string>(
      `JSON.stringify((({ status, planes, ships, asks, at }) => ({ status, planes, ships, asks, at }))(__bh.trafficFocus()))`,
    );
    console.log(`  traffic: ${planes} drawn · feed ${feed}`);
    // (the place's data and the tracer's compile, capped: the recording is of the game as played)
    await a.settled(90_000).catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
    await Promise.all([a.js("(__bh.freeze(false), 1)"), b.js("(__bh.freeze(false), 1)")]);
    const benAfter = await a.js<number>(`Math.hypot(...(__bh.renderer.netShipsCam.find((s) => s.slot === ${sb})?.at ?? [NaN, 0, 0]))`);
    await a.stepDone(`${planes} avions de ligne dessinés autour d'Ana · Ben à ${(benAfter / 1000).toFixed(2)} km`, planes > 0);

    await a.step("● : Ana enregistre — verrouillage, AIM-120 jusqu'à Ben abattu, page du PCD");
    // (the whole fight played in Ana's page by one script on the recording's clock — no DevTools call while it records: with two pages on
    // one GPU each call waited seconds, the recording ran 80 s before the first shot. ● by the game's action (the time bar's button by a
    // real pointer is studio-rv7's); at 1 s her radar's lock on Ben and an AIM-120 (Tab's, ='s and Enter's actions:
    // controller/combat.ts combatTrigger); another every 1.5 s while Ben flies, three at most (one damages, seldom downs — Sam); the PCD's
    // left page to ENG at 2 s; ● again 3 s after Ben is down, 15 s at most. Every frame kept: what the scene drew, with the clock.)
    const BEN = 10_000 + sb;
    await a.js(`(() => {
      const S = (window.__S = []), E = (window.__E = []), P = (window.__P = { t: 0, done: false });
      const c = __bh.camera, W = c.combat.world;
      const benFlies = () => W.targets.some((q) => q.peer === ${sb} && q.alive);
      const fire = () => {
        for (let k = 0; k < 20 && W.lock !== ${BEN}; k++) c.combatTrigger("lock");
        for (let k = 0; k < 4 && c.combat.weapon !== "aim120"; k++) c.combatTrigger("weapon");
        const locked = W.lock === ${BEN};
        return { locked, said: c.combatTrigger("fire") };
      };
      let k = 0, next = 1, fires = 0, page = false, down = null;
      // (what the scene drew, read at the very frame kept — an animation frame of the page may fall before or after the capture: the
      // missiles a frame off, 20 m, in the run of 4 Dec 19:10 UTC)
      __bh.studio.rec.probe((t) => S.push({ t, sc: __bh.studio.scene() }));
      __bh.studio.rec.toggle();
      const tick = () => {
        const s = __bh.studio.rec.state();
        if (!s.on) return;
        const t = s.seconds;
        P.t = t;
        if (fires < 3 && t >= next && down === null && benFlies()) {
          E.push({ t, what: "fire", ...fire(), missiles: W.ownMissiles().length });
          fires++;
          next = t + 1.5;
        }
        if (!page && t >= 2) {
          __bh.pcd.pcd.show(0, "ENG");
          page = true;
          E.push({ t, what: "page" });
        }
        if (down === null && fires > 0 && !benFlies()) {
          down = t;
          E.push({ t, what: "down" });
        }
        if (t >= Math.min(down === null ? 15 : down + 3, 15)) {
          __bh.studio.rec.toggle();
          __bh.studio.rec.probe(null);
          E.push({ t, what: "stop" });
          P.done = true;
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      return 1; })()`);
    const w0 = performance.now();
    type Ev = { t: number; what: string; locked?: boolean; said?: string | null; missiles?: number };
    const recT = () => a.js<number>("__bh.studio.rec.state().seconds");
    const shots: { name: string; t: number }[] = [];
    // (the live shots, at moments the script's events name: the start, a missile on its way, Ben's fall)
    const capture = async (name: string) => {
      const t1 = await recT();
      // (snap, not shot: shot waits for the scene settled — its tiles and kernels, up to 3 min —, the recording running on meanwhile)
      await a.snap(`${OUT}/live-${name}.png`);
      shots.push({ name, t: (t1 + (await recT())) / 2 });
      console.log(`  [${((performance.now() - w0) / 1000).toFixed(1)} s] capture ${name} à ${shots.at(-1)!.t.toFixed(2)} s`);
    };
    for (;;) {
      const st = await a.js<{ t: number; done: boolean; E: Ev[] }>(`({ ...window.__P, E: window.__E })`);
      const fire1 = st.E.find((e) => e.what === "fire");
      const downE = st.E.find((e) => e.what === "down");
      const has = (n: string) => shots.some((s) => s.name === n);
      if (!st.done && st.t > 0.8 && !has("debut")) await capture("debut");
      if (!st.done && fire1 && st.t > fire1.t + 1.2 && !has("missile")) await capture("missile");
      if (!st.done && downE && st.t > downE.t + 1 && !has("abattu")) await capture("abattu");
      if (st.done) break;
      const s = (performance.now() - w0) / 1000;
      if (s > 90) throw new Error(`the recording's script not done in 90 s (at ${st.t.toFixed(2)} s): ${JSON.stringify(st.E)}`);
      await a.progress(
        `enregistrement ${st.t.toFixed(1)} / 15 s · ${s.toFixed(0)} / 90 s`,
        st.E.map((e) => `${e.what}@${e.t.toFixed(1)}`).join(" "),
      );
      await Bun.sleep(250);
    }
    const events = await a.js<Ev[]>("window.__E");
    console.log(`  [${((performance.now() - w0) / 1000).toFixed(1)} s] events ${JSON.stringify(events)}`);
    const fires = events.filter((e) => e.what === "fire");
    const locked = !!fires[0]?.locked;
    const fired = fires.some((e) => /FOX/.test(e.said ?? ""));
    const firedAt = fires[0]?.t ?? Number.NaN;
    const pageAt = events.find((e) => e.what === "page")?.t ?? Number.NaN;
    const downAt = events.find((e) => e.what === "down")?.t ?? null;
    await a.stepDone(
      `verrou ${locked ? "sur Ben" : "manqué"} · ${fires.length} AIM-120 (${fires.map((e) => e.said).join(" / ")}) · page ENG à ${pageAt.toFixed(2)} s · Ben ${downAt !== null ? `abattu à ${downAt.toFixed(2)} s` : "pas abattu"}`,
      fired && downAt !== null,
    );
    expect(fired).toBe(true);

    await a.step("● : l'enregistrement gardé");
    await a.waitFor("!__bh.studio.rec.state().on && !!__bh.studio.rec.state().last", 10_000);
    await a.js("(__bh.freeze(true), 1)");
    const samples = await a.js<Sample[]>("window.__S");
    const last = (await a.js<{ last: { id: string; seconds: number; frames: number } }>("__bh.studio.rec.state()")).last;
    const kinds = [...new Set(samples.flatMap((s) => s.sc.others.map((o) => (airliner(o) ? `trafic ${o.id}` : o.id))))];
    const kept = `${last.seconds.toFixed(2)} s, ${last.frames} images · ${samples.length} relevés · vus : ${kinds.join(", ")}`;
    console.log(`  recording: ${kept}`);
    await a.stepDone(kept);

    /** films the recording (the dialog's size, HD; a draft: 640×360), each frame traced; its frames' scenes and its report */
    const film = async (draft: boolean) => {
      await a.js(`(__bh.studio.trace(true), 1)`);
      const why = await a.js<string | null>(
        `__bh.studio.rec.film({ recording: "${last.id}", fps: ${FPS}, format: "mp4", draft: ${draft} })`,
      );
      if (why) throw new Error(`film refused: ${why}`);
      const t1 = performance.now();
      let seen = false;
      for (;;) {
        await Bun.sleep(1000);
        const st = await a.js<{ running: boolean; frame?: number; frames?: number } | null>("__bh.studio.state()");
        const s = (performance.now() - t1) / 1000;
        if (st?.running) seen = true;
        else if (seen || s > 20) break;
        if (s > FILM_CAP_S) {
          await a.js("__bh.studio.stop()");
          throw new Error(`film not done in ${FILM_CAP_S} s (frame ${st?.frame ?? "?"})`);
        }
        const waiting = await a.js<string>(`JSON.stringify(__bh.studio.state()?.waiting ?? null)`);
        const line = `image ${(st?.frame ?? 0) + 1} / ${st?.frames ?? "?"} · ${s.toFixed(0)} / ${FILM_CAP_S} s`;
        await a.progress(line, waiting);
        if (Math.round(s) % 30 === 0) console.log(`  film: ${line} · waiting ${waiting}`);
      }
      const rep = await a.js<{
        log: { at: { recT?: number } | null; scene?: Scene; incomplete: string[] }[];
        summary: { median: number; incomplete: number };
      }>("__bh.studio.state()");
      await a.js(`(__bh.studio.trace(false), 1)`);
      const frames: FilmFrame[] = rep.log.flatMap((f) => (f.at?.recT !== undefined && f.scene ? [{ recT: f.at.recT, sc: f.scene }] : []));
      return { frames, summary: rep.summary, seconds: (performance.now() - t1) / 1000 };
    };

    // (a draft, 640×360: what is drawn — the state set at each film frame — is what is measured; two pages on one GPU made the HD film
    // ~1 s an image, over 15 min — the HD film of a recording is studio-rv7's)
    await a.step("le film (brouillon 640×360), chaque image relevée");
    const F = await film(true);
    const v = await a.js<{ frames: number; bytes: number; format: string; width: number; height: number }>("__bh.studio.rec.lastVideo()");
    await a.stepDone(
      `${F.frames.length} images relevées, ${v.width}×${v.height}, médiane ${F.summary.median} ms, ${F.summary.incomplete} incomplètes, ${F.seconds.toFixed(0)} s`,
      F.frames.length > 0,
    );
    const parts: Uint8Array[] = [];
    for (let off = 0; off < v.bytes; off += 4 << 20) {
      const b64 = await a.js<string>(`__bh.studio.rec.videoPart(${off}, ${4 << 20})`);
      parts.push(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    }
    const mp4 = `${OUT}/rv7-world.mp4`;
    await Bun.write(mp4, new Blob(parts as BlobPart[]));

    await a.step("la mesure et les images");
    // (each film frame against the recording at its time — the frames kept about it, interpolated as the film does: a missile born
    // between two film frames, the shake turning the axes, not counted against the film; 4 Dec 19:20 UTC the other way round, 269 m)
    const m = compare(
      F.frames.map((f) => ({ t: f.recT, sc: f.sc })),
      samples.map((s) => ({ recT: s.t, sc: s.sc })),
    );
    // (the clouds moved while recording — else their measure proves nothing)
    const cloudsMoved = samples.length > 1 ? dist(samples[0]!.sc.wx.drift, samples.at(-1)!.sc.wx.drift) : 0;
    const ff = Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";
    const filmShot = (s: { name: string; t: number }) => {
      const out = `${OUT}/film-${s.name}.png`;
      const n = Math.min(Math.round(s.t * FPS), F.frames.length - 1);
      Bun.spawnSync([ff, "-y", "-loglevel", "error", "-i", mp4, "-vf", `select=eq(n\\,${n})`, "-frames:v", "1", out]);
      return out;
    };
    const films = shots.map(filmShot);
    const ins = shots.flatMap((s, k) => ["-i", `${OUT}/live-${s.name}.png`, "-i", films[k]!]);
    const n = shots.length;
    const scale = Array.from({ length: 2 * n }, (_, k) => `[${k}]scale=640:-2[s${k}]`).join(";");
    const rows = Array.from({ length: n }, (_, k) => `[s${2 * k}][s${2 * k + 1}]hstack[r${k}]`).join(";");
    const stack = `${Array.from({ length: n }, (_, k) => `[r${k}]`).join("")}vstack=inputs=${n}`;
    const bo = Bun.spawnSync([
      ff,
      "-y",
      "-loglevel",
      "error",
      ...ins,
      "-filter_complex",
      `${scale};${rows};${stack}`,
      "-q:v",
      "3",
      `${BOARD}/rv7-monde.jpg`,
    ]);
    if (bo.exitCode !== 0) console.log(`  (board: ${bo.stderr.toString().slice(0, 200)})`);
    const r = {
      recording: last,
      slots: { ana: sa, ben: sb },
      locked,
      fired,
      firedAt,
      pageAt,
      downAt,
      events,
      planes,
      kinds,
      shots,
      cloudsMoved,
      film: { frames: F.frames.length, summary: F.summary, seconds: F.seconds, ...m },
      // (the raw: each sample and each film frame, for a later look)
      raw: { samples, film: F.frames },
    };
    await Bun.write(`${OUT}/probe.json`, `${JSON.stringify(r)}\n`);
    console.log(`  WORLD ${JSON.stringify({ ...r, film: { ...r.film, series: undefined }, raw: undefined })}`);
    const ok =
      (m.net.max ?? 1e9) < 0.5 &&
      (m.traffic.max ?? 0) < 2 &&
      (m.combat.max ?? 0) < 2 &&
      m.pcd.same === m.pcd.of &&
      (m.pcd.alt.max ?? 0) < 1 &&
      (m.clouds.max ?? 0) < 1;
    await a.stepDone(
      `Ben ${m.net.max?.toFixed(3)} m · nuages ${m.clouds.max?.toFixed(3)} m (dérive ${cloudsMoved.toFixed(1)} m pendant l'enregistrement) · ${F.summary.incomplete} images incomplètes · trafic ${m.traffic.max?.toFixed(3) ?? "—"} m (${m.traffic.n}) · combat ${m.combat.max?.toFixed(3) ?? "—"} m (${m.combat.n}) · PCD ${m.pcd.same}/${m.pcd.of}, alt ${m.pcd.alt.max?.toFixed(2) ?? "—"} m · feux ${m.lamps.same}/${m.lamps.of}`,
      ok,
    );
    expect(m.net.n).toBeGreaterThan(10);
    expect(m.net.max!).toBeLessThan(0.5);
    expect(m.traffic.max ?? 0).toBeLessThan(2);
    expect(m.combat.max ?? 0).toBeLessThan(2);
    expect(m.pcd.same).toBe(m.pcd.of);
    expect(m.pcd.alt.max ?? 0).toBeLessThan(1);
    expect(m.clouds.max ?? 0).toBeLessThan(1);
    expect(await a.js<number>("__bh.renderer.gpuErrors")).toBe(0);
  }, 1_200_000);
});
