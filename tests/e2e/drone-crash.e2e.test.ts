import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — The drone against the world (PLAN-DRONE-SIM-AAA DS4): in Paris, in real time, the game's own solids — the scene's trees
// and buildings, the mesh cells' buildings, the bridges' decks (scenery-contact.ts, near-meshes.ts → drone/world-colliders.ts) —
// met by the flown drone through the player's keys:
//   - its solids listed round it (__bh.drone.solids: trunks, crowns, buildings, decks) where the scene is;
//   - a tree: set down 7 m before the nearest trunk, facing it, armed by U, held ~1.5 m up by a test's throttle (its thumb), run at
//     it by W: struck (wood or foliage), its props damaged, the pilot told, its OSD saying so; never through it;
//   - a wall: relaunched (⇧X: new props), set down 8 m before the nearest building, run at it: struck (concrete), stopped short;
//   - a bridge (the Pont d'Iéna): set down under its deck, climbed to 1.5 m under its intrados and held there — no strike —, then
//     asked 2 m over it: it meets the deck (concrete), never over its intrados;
//   - upside down on the ground: G (its turtle), U, E held (roll): levered upright; G again: disarmed, on its feet;
//   - the flight's cost per frame with its collisions (droneStep timed in the page: Betaflight's loop, the physics, the world's set).
// Steps: 1 boot · 2 taken, its solids · 3 a tree · 4 a wall · 5 under a bridge · 6 the turtle. Shots in remote-results/drone-crash/.
// Duration: ~4 min on this Mac (Paris from the e2e cache). Done when: the six steps' checks said and none failed; the cost printed.
afterAll(stopServer);

const OUT = "remote-results/drone-crash";
const FIELD = { lat: 48.8556, lon: 2.298 };
const IENA = { lat: 48.8601, lon: 2.2926 };

interface Solid {
  kind: string;
  mat: string;
  east: number;
  north: number;
  bottom: number;
  top: number;
  width: number;
  depth: number;
  dist: number;
}
interface St {
  flown: boolean;
  armed: boolean;
  onGround: boolean;
  agl: number | null;
  lat: number;
  lon: number;
  h: number;
  groundMs: number;
  rollDeg: number;
  props: number[];
  hits: {
    count: number;
    chipped: number;
    broken: number;
    byMat: Record<string, number>;
    ceiling: number;
    last: { mat: string; speed: number; prop: number; result: string } | null;
  };
  colliders: number;
  armingDisabled: string[];
}

// (in the page: the drone set down at an offset [m east, north] from where it stands, its nose to a heading [°]; the thumb — the
// throttle a PI on the height over the ground, the climb damped — and the frame's ground under it)
const HELPERS = `(() => {
  window.__put = (east, north, hdg) => {
    const s = __bh.drone.state();
    const lat = s.lat + north / 111132, lon = s.lon + east / (111320 * Math.cos(s.lat * Math.PI / 180));
    const R = __bh.camera.droneRun;
    R.flight.place({ lat: lat * Math.PI / 180, lon: lon * Math.PI / 180, heading: hdg * Math.PI / 180 });
    R.home = R.flight.home; R.homeH = R.flight.geodetic().h;
    __bh.camera.pilot.throttle = 0;
    return 1;
  };
  window.__thumb = (target) => {
    clearInterval(window.__thumbT);
    const T = (window.__th = { target, want: null, i: 0, hMax: -1e9, n: 0 });
    window.__thumbT = setInterval(() => {
      const s = __bh.drone.state();
      if (!s || !s.armed) return;
      const h = s.agl ?? 0;
      // (its target approached at 1 m/s from where it is: no overshoot into what is over it)
      T.want ??= h;
      T.want += Math.max(-0.02, Math.min(0.02, T.target - T.want));
      const e = T.want - h;
      T.hMax = Math.max(T.hMax, h);
      T.n++;
      T.i = Math.max(-0.25, Math.min(0.35, T.i + e * 0.002));
      __bh.camera.pilot.throttle = Math.max(0, Math.min(1, 0.3 + T.i + 0.06 * e - 0.08 * s.climbMs));
    }, 20);
    return 1;
  };
  window.__thumbOff = () => { clearInterval(window.__thumbT); __bh.camera.pilot.throttle = 0; return 1; };
  return 1;
})()`;

test.skipIf(!E2E)(
  "the drone against Paris: a tree, a wall, under the Pont d'Iéna, upside down and its turtle — the game's own solids, by the keys",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps(["1 · démarrage", "2 · pris, ses solides", "3 · un arbre", "4 · un mur", "5 · sous un pont", "6 · la tortue"]);
    const state = () => app.js<St>("(__bh.touch(), __bh.drone.state())");
    const solids = (reach: number) => app.js<Solid[]>(`(__bh.touch(), __bh.drone.solids(${reach}))`);
    const warn = () =>
      app.js<string>(
        `(() => { const w = document.querySelector("[data-testid=drone-osd-warn]"); return w && !w.hidden ? w.textContent : ""; })()`,
      );
    const view = async (mount: string) => {
      await app.js(`(() => { __bh.settings.shipMount = "${mount}"; __bh.refresh(); __bh.touch(); return 1; })()`);
      await Bun.sleep(1200);
    };
    /** armed by U, held at `h` m by the thumb, W held `ms`: the strikes, the throttle off, disarmed by U */
    const run = async (h: number, ms: number) => {
      await app.press("KeyU", "u");
      const armed = await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 5_000);
      check(armed !== null, `armed by U (${await warn()})`);
      await app.js(`window.__thumb(${h})`);
      await app.waitOptional(`(__bh.touch(), (__bh.drone.state().agl ?? 0) > ${h * 0.8})`, 8_000);
      await app.hold("KeyW", ms);
      await app.js("window.__thumbOff()");
      await app.waitOptional("(__bh.touch(), __bh.drone.state().onGround)", 10_000);
      if ((await state()).armed) await app.press("KeyU", "u");
    };
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, wind: 0, damage: false });
      __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      // (the F-35 at 120 m over the Champ de Mars, its throttle set — it does not glide at idle while the drone is taken from it)
      await app.js(
        `(() => { __bh.game.flyAt(${FIELD.lat}, ${FIELD.lon}, 120, 320, 90); __bh.camera.pilot.throttle = 0.8; __bh.touch(); return 1; })()`,
      );
      await app.js(HELPERS);
      const took = await app.js<string | null>("__bh.drone.fly()");
      check(took === null, `the drone taken over the Champ de Mars (${took ?? "done"})`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone")`, 10_000);
      await app.dataSettled("the Champ de Mars' scene", { maxMs: 120_000 });
      await app.stepDone("drone posé au Champ-de-Mars");

      // ---------------------------------------------------------------- 2
      await app.step("2 · pris, ses solides");
      const S0 = await solids(60);
      const kinds = [...new Set(S0.map((s) => s.kind))];
      console.log(`  solids within 60 m: ${S0.length} (${kinds.join(", ")})`);
      check(S0.some((s) => s.kind === "trunk") && S0.some((s) => s.kind === "crown"), "trees round it: trunks and crowns");
      const booted = await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      check(booted !== null, "the boot grace over");
      await view("chase");
      await app.shot(`${OUT}/pris.png`);
      await app.stepDone(`${S0.length} solides à 60 m`, problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · un arbre");
      const trunk = S0.filter((s) => s.kind === "trunk")[0]!;
      // (7 m south of it, its nose north)
      await app.js(`window.__put(${trunk.east}, ${trunk.north - 7}, 0)`);
      await Bun.sleep(500);
      // (the flight's cost from here: droneStep timed in the page, each frame)
      await app.js(`(() => {
        const P = Object.getPrototypeOf(__bh.camera);
        if (!P.__droneStep0) P.__droneStep0 = P.droneStep;
        const ms = (window.__dms = []);
        P.droneStep = function (...a) { const t = performance.now(); const r = P.__droneStep0.apply(this, a); ms.push(performance.now() - t); return r; };
        return 1; })()`);
      const said0 = await app.js<number>("__bh.voice.asked.length");
      await run(1.5, 3000);
      const s3 = await state();
      console.log(`  ${JSON.stringify(s3.hits)} props ${JSON.stringify(s3.props)}`);
      check((s3.hits.byMat.wood ?? 0) + (s3.hits.byMat.foliage ?? 0) > 0, `struck the tree: ${JSON.stringify(s3.hits.byMat)}`);
      check(
        s3.props.some((h) => h < 1),
        `its props damaged: ${s3.props.map((h) => h.toFixed(1)).join(" ")}`,
      );
      const near = (await solids(3)).filter((s) => s.kind === "trunk");
      check(
        near.every((s) => s.dist > 0.05),
        `not inside a trunk (${near.map((s) => s.dist.toFixed(2)).join(", ") || "none within 3 m"})`,
      );
      const w3 = await warn();
      check(/PROP|HÉLICE/.test(w3), `its OSD says so: « ${w3} »`);
      await app.shot(`${OUT}/arbre.png`);
      await app.stepDone(`bois ${s3.hits.byMat.wood}, feuillage ${s3.hits.byMat.foliage}`, problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · un mur");
      // (twice: in flight the first only cuts the throttle)
      for (let k = 0; k < 2; k++) await app.press("KeyX", "X", { shift: true });
      await Bun.sleep(400);
      const s4a = await state();
      check(s4a.props.every((h) => h === 1) && s4a.hits.count === 0, "relaunched by ⇧X: new props");
      // (back to where it was set down — the tree's spot —: the nearest building within 150 m, a house's size at least — not a kiosk —
      // whose way in is clear: nothing else within 1.5 m of the 8 m run to its face in the band it flies through, 0.5–3.5 m over the
      // building's ground — a bush on it took the strike, 11 Dec; the alleys' crowns stand higher)
      const S4 = await solids(250);
      /** where it starts (8 m before the face nearest the drone, along the axis from the drone to its centre), its heading, its run */
      const approach = (b: Solid) => {
        const along = Math.abs(b.east) > Math.abs(b.north);
        const sx = Math.sign(b.east) || 1,
          sy = Math.sign(b.north) || 1;
        const e = along ? b.east - sx * (b.width / 2 + 8) : b.east;
        const n = along ? b.north : b.north - sy * (b.depth / 2 + 8);
        const [ux, uy] = along ? [sx, 0] : [0, sy];
        return { e, n, hdg: along ? (sx > 0 ? 90 : 270) : sy > 0 ? 0 : 180, ux, uy };
      };
      const wayIn = (b: Solid) => {
        const a = approach(b);
        for (let t = 0; t <= 8; t += 0.5) {
          const x = a.e + a.ux * t,
            y = a.n + a.uy * t;
          for (const s of S4) {
            if (s === b || s.bottom > b.bottom + 3.5 || s.top < b.bottom + 0.5) continue;
            const d = Math.hypot(Math.max(Math.abs(x - s.east) - s.width / 2, 0), Math.max(Math.abs(y - s.north) - s.depth / 2, 0));
            if (d < 1.5) return false;
          }
        }
        return true;
      };
      const B = S4.filter((s) => s.kind === "building" && s.width >= 8 && s.depth >= 8 && s.top - s.bottom >= 5).find(wayIn);
      if (
        check(
          !!B,
          `a building within 250 m, its way in clear (${B ? `${B.dist.toFixed(0)} m, ${B.width.toFixed(0)}×${B.depth.toFixed(0)} m, ${B.top.toFixed(0)} m up` : "none"})`,
        )
      ) {
        const { e, n, hdg } = approach(B!);
        await app.js(`window.__put(${e}, ${n}, ${hdg})`);
        await app.dataSettled("the wall's scene", { maxMs: 60_000 });
        await run(2, 3000);
        const s4 = await state();
        console.log(`  ${JSON.stringify(s4.hits)}`);
        check((s4.hits.byMat.concrete ?? 0) > 0, `struck its wall: ${JSON.stringify(s4.hits.byMat)}`);
        // (its centre in none of the buildings' outlines — the shapes it collides with, not their boxes: an L's box holds a yard)
        const inWall = await app.js<number>(`(() => {
          const F = __bh.camera.droneRun.flight, p = F.state.p;
          let n = 0;
          for (const c of F.colliders) {
            if (c.kind !== "prism" || p[2] <= c.bottom || p[2] >= c.top) continue;
            let k = false;
            const s = c.seg;
            for (let i = 0; i < s.length; i += 4) {
              const y0 = s[i + 1], y1 = s[i + 3];
              if ((y0 > p[1]) !== (y1 > p[1]) && p[0] < s[i] + ((p[1] - y0) * (s[i + 2] - s[i])) / (y1 - y0)) k = !k;
            }
            if (k) n++;
          }
          return n; })()`);
        check(
          inWall === 0,
          `stopped short of the wall, not in it (its centre in ${inWall} outline(s) of ${await app.js<number>("__bh.camera.droneRun.flight.colliders.length")} shapes near)`,
        );
        // (the OSD's warning not hidden by the game's toasts — two said at the strike: « A prop broke off… », « Drone disarmed »; the
        // stack full — three, the most it holds — by the pilot's own channel, so the check never passes on toasts already gone)
        await app.js(
          `(() => { for (const m of ["A prop broke off: ⇧X sets the drone down again with new props", "Drone disarmed", "Turtle off"]) __bh.camera.onPilotMessage(m); return 1; })()`,
        );
        await Bun.sleep(400);
        const overlap = (id: string, top: string) =>
          app.js<string>(`(() => {
          const w = document.querySelector("[data-testid=${id}]");
          if (!w || w.hidden || !w.textContent) return "not shown";
          w.style.top = ${JSON.stringify(top)};
          const a = w.getBoundingClientRect();
          const T = [...document.querySelectorAll(".sp-toast")].map((e) => e.getBoundingClientRect()).filter((b) => b.height > 0);
          const hit = T.filter((b) => b.left < a.right && a.left < b.right && b.top < a.bottom && a.top < b.bottom);
          w.style.top = "";
          return hit.length ? "covered by " + hit.length + " of " + T.length + " toasts" : "clear of " + T.length + " toasts";
        })()`);
        // (the OSD's centre column — its mode, its warning —, and the witness: each at its place before 11 Dec, the same three
        // toasts cover it)
        for (const [id, was] of [
          ["drone-osd-mode", "calc(var(--tb-bottom, 52px) + 4vh)"],
          ["drone-osd-warn", "calc(var(--tb-bottom, 52px) + 4vh + 2.6em)"],
        ] as const) {
          const over = await overlap(id, "");
          check(over === "clear of 3 toasts", `its OSD's ${id.slice(10)} readable: ${over}`);
          const before = await overlap(id, was);
          check(before.startsWith("covered"), `witness — its ${id.slice(10)} at its old place: ${before}`);
        }
        await app.shot(`${OUT}/mur.png`);
      }
      await app.stepDone("le mur", problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · sous un pont");
      // (twice: in flight the first only cuts the throttle)
      for (let k = 0; k < 2; k++) await app.press("KeyX", "X", { shift: true });
      const here = await state();
      await app.js(
        `window.__put(${(IENA.lon - here.lon) * 111320 * Math.cos((here.lat * Math.PI) / 180)}, ${(IENA.lat - here.lat) * 111132}, 300)`,
      );
      await app.dataSettled("the Pont d'Iéna's scene", { maxMs: 90_000 });
      const D = (await solids(60)).filter((s) => s.kind === "deck")[0];
      if (check(!!D, `a bridge's deck near (${D ? `${D.dist.toFixed(0)} m, ${D.bottom.toFixed(1)}–${D.top.toFixed(1)} m` : "none"})`)) {
        await app.js(`window.__put(${D!.east}, ${D!.north}, 300)`);
        await Bun.sleep(500);
        const g = await state();
        // (the deck's intrados over the ground under it: the local frame's heights — solids' bottom — less its ground's)
        const under = await app.js<number>(
          `(() => { const F = __bh.camera.droneRun.flight; const S = __bh.drone.solids(3).filter((s) => s.kind === "deck")[0]; return S ? S.bottom - (F.state.p[2] - (F.heightOverGround() ?? 0)) : -1; })()`,
        );
        check(under > 3, `under its deck: its intrados ${under.toFixed(1)} m over the ground (${g.agl?.toFixed(2)} m)`);
        await app.press("KeyU", "u");
        await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 5_000);
        await app.js(`window.__thumb(${Math.max(1, under - 1.5)})`);
        // (held 5 s: its thumb's 250 ticks at 50 Hz)
        await app.waitOptional("(__bh.touch(), window.__th.n >= 250)", 15_000);
        const s5a = await state();
        // (its intrados struck from below: none — what it drifts into sideways, a pier or a quay's wall, is not the deck)
        check(s5a.hits.ceiling === 0, `held ${s5a.agl?.toFixed(1)} m up under it: no strike on its intrados (${JSON.stringify(s5a.hits)})`);
        await view("chase");
        await app.shot(`${OUT}/sous-le-pont.png`);
        await app.js(`window.__thumb(${under + 2})`);
        await app.waitOptional("(__bh.touch(), window.__th.n >= 200)", 15_000);
        const top = await app.js<number>("window.__th.hMax");
        const s5 = await state();
        check(s5.hits.ceiling > 0, `asked over it: it met the deck from below (${s5.hits.ceiling} strikes on its intrados)`);
        check(top < under, `never over its intrados: ${top.toFixed(2)} m < ${under.toFixed(2)} m`);
        await app.js("window.__thumbOff()");
        await app.waitOptional("(__bh.touch(), __bh.drone.state().onGround)", 10_000);
        if ((await state()).armed) await app.press("KeyU", "u");
      }
      await app.stepDone("sous le pont d'Iéna", problems.length === 0);

      // ---------------------------------------------------------------- 6
      await app.step("6 · la tortue");
      // (twice: in flight the first only cuts the throttle)
      for (let k = 0; k < 2; k++) await app.press("KeyX", "X", { shift: true });
      await Bun.sleep(400);
      // (back on the Champ de Mars' lawn — clear ground, no pier nor water under it —, upside down there, on its back)
      const h6 = await state();
      await app.js(
        `window.__put(${(FIELD.lon - h6.lon) * 111320 * Math.cos((h6.lat * Math.PI) / 180)}, ${(FIELD.lat - h6.lat) * 111132}, 0)`,
      );
      await app.dataSettled("the lawn's scene", { maxMs: 60_000 });
      // (the nearest spot of the lawn 4 m clear of every solid's box — trees line its walks)
      const S6 = await solids(70);
      const gap = (e: number, n: number) =>
        Math.min(99, ...S6.map((s) => Math.max(Math.abs(e - s.east) - s.width / 2, Math.abs(n - s.north) - s.depth / 2)));
      let spot: [number, number] | null = null;
      for (let r = 0; r <= 48 && !spot; r += 4)
        for (let a = 0; a < 360 && !spot; a += 15) {
          const e = r * Math.sin((a * Math.PI) / 180),
            n = r * Math.cos((a * Math.PI) / 180);
          if (gap(e, n) > 4) spot = [e, n];
        }
      if (spot) await app.js(`window.__put(${spot[0]}, ${spot[1]}, 0)`);
      await Bun.sleep(500);
      const clear = await solids(1.5);
      check(
        clear.length === 0,
        `clear ground round it (${clear.map((s) => `${s.kind} ${s.dist.toFixed(1)} m`).join(", ") || "nothing within 1.5 m"})`,
      );
      await app.js(`(() => { const F = __bh.camera.droneRun.flight; F.state.q.set([0, 1, 0, 0]); F.state.p[2] += 0.08; return 1; })()`);
      await Bun.sleep(1500);
      const s6a = await state();
      check(Math.abs(s6a.rollDeg) > 150 && s6a.onGround, `on its back (roll ${s6a.rollDeg.toFixed(0)}°)`);
      await app.press("KeyU", "u");
      await Bun.sleep(400);
      check(!(await state()).armed, `it will not arm upside down: ${(await state()).armingDisabled.join(", ")}`);
      await app.press("KeyU", "u");
      await app.press("KeyG", "g");
      await app.press("KeyU", "u");
      const flip = await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 5_000);
      check(flip !== null, "G then U: armed in turtle");
      await app.shot(`${OUT}/tortue-avant.png`);
      // (E held 2 s, as a key is: the game's crash flip — crashflip_rate 30, Betaflight's race-pro value — fades its power as it
      // turns and cuts it once it is over; at Betaflight's other default, 0, the held key spun it over and over. Its roll
      // sampled in the page every 100 ms)
      let trace = "";
      await app.hold("KeyE", 0, async () => {
        trace = await app.js<string>(`new Promise((done) => {
          const R = __bh.camera.droneRun, t0 = performance.now(), seen = [];
          const T = setInterval(() => {
            __bh.touch(); const s = __bh.drone.state(), dt = performance.now() - t0;
            if (seen.length === 0 || dt - seen.at(-1).t > 100) seen.push({ t: dt, r: s.rollDeg, st: R.radio.roll, d: [...R.flight.fc.duty].map((d) => d.toFixed(2)).join(",") });
            if (dt > 2000) { clearInterval(T); done(seen.map((x) => x.t.toFixed(0) + " ms " + x.r.toFixed(0) + "° stick " + x.st.toFixed(2) + " duty " + x.d).join(" | ") + " | let go at " + s.rollDeg.toFixed(0) + "°, " + dt.toFixed(0) + " ms"); }
          }, 2);
        })`);
      });
      // (after the key: its roll followed 1 s — upright, or rolled over onto its other side)
      const after = await app.js<string>(
        `new Promise((done) => { const r = []; const T = setInterval(() => { __bh.touch(); r.push(__bh.drone.state().rollDeg.toFixed(0)); if (r.length >= 10) { clearInterval(T); done(r.join(" ")); } }, 100); })`,
      );
      console.log(`  turtle: ${trace}\n  then: ${after}`);
      const s6 = await state();
      check(Math.abs(s6.rollDeg) < 20, `E held 2 s: levered upright, and it stayed there (roll ${s6.rollDeg.toFixed(0)}°)`);
      await app.press("KeyG", "g");
      await app.waitOptional("(__bh.touch(), !__bh.drone.state().armed)", 3_000);
      await Bun.sleep(800);
      const s6b = await state();
      check(!s6b.armed && s6b.onGround && Math.abs(s6b.rollDeg) < 15, `G off: disarmed, on its feet (roll ${s6b.rollDeg.toFixed(0)}°)`);
      await app.shot(`${OUT}/tortue-apres.png`);
      // (G lowered the keys' arm switch with it: one U arms it again — Betaflight's CRASHFLIP refusal lifted —, U disarms)
      await app.press("KeyU", "u");
      const again = await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 3_000);
      check(again !== null, `one U arms it again (${(await state()).armingDisabled.join(", ") || "none"} · « ${await warn()} »)`);
      await app.press("KeyU", "u");
      // (the flight's cost with its collisions, the frames since step 3)
      const ms = await app.js<number[]>(
        `(() => { const P = Object.getPrototypeOf(__bh.camera); P.droneStep = P.__droneStep0; return window.__dms; })()`,
      );
      const sorted = [...ms].sort((a, b) => a - b);
      const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
      const cost = { frames: ms.length, p50: q(0.5), p95: q(0.95), max: sorted.at(-1) ?? 0 };
      console.log(`  COST ${JSON.stringify(cost)}`);
      await Bun.write(`${OUT}/cost.json`, JSON.stringify({ ...cost, ms }, null, 1));
      check(
        ms.length > 100 && cost.p95 < 16,
        `its flight's cost with its collisions: ${cost.p50.toFixed(2)} ms median, ${cost.p95.toFixed(2)} ms p95`,
      );
      const lines = await app.js<string[]>(`__bh.voice.asked.slice(${said0}).map((l) => l.text ?? l.id)`);
      console.log(`  said: ${lines.slice(0, 6).join(" | ")}`);
      await app.stepDone("retourné, remis à l'endroit", problems.length === 0);
      check(app.cdp.errors.length === 0, `no page errors (${app.cdp.errors.slice(0, 3).join(" | ")})`);
    } finally {
      app.close();
    }
    if (problems.length) console.log(`\n  FAILED:\n  - ${problems.join("\n  - ")}`);
    expect(problems).toEqual([]);
  },
  600_000,
);
