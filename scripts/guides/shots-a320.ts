// The A320's guide: its pictures (scripts/guide-shots.ts a320). The displays alone are the game's own canvases (renderer.a320Du),
// laid on the page side by side; the panels are seen from the cabin's free eye (camera.cabinCam), as a player standing between the seats.
import type { ShotList, Tour } from "../guide-shots";

/** Nice's runways and Roissy's: their tiles in before a placing asks for them */
const terrain = (t: Tour, code: string) => t.js(`(async () => { await __bh.sys.approaches("${code}"); return 1; })()`);
/** `n` frames stepped by hand, then as many as it takes, the time held, for every display to be drawn anew — a frame may be skipped (a
 *  kernel compiling, the GPU late), and the displays are drawn from the cabin only: said if one stays old after 20 s */
const dessine = async (t: Tour, n = 45) => {
  const vieux = await t.js<string>(`(async () => {
    const frame = () => (__bh.touch(), new Promise((q) => requestAnimationFrame(q)));
    for (let i = 0; i < ${n}; i++) { __bh.step(1 / 30); await frame(); }
    const D = __bh.renderer.a320Du; if (!D) return "aucun";
    D.stale(); const t0 = performance.now(); const old = () => D.units.filter((u) => u.due === 0 && u.d.ready()).map((u) => u.name);
    while (old().length && performance.now() - t0 < 20000) await frame();
    return old().join(" "); })()`);
  if (vieux) console.log(`    ! écrans non redessinés : ${vieux}`);
};
/** stepped until `cond` (page code), `max` seconds at most; the time taken [s] */
const jusqua = async (t: Tour, cond: string, max: number) => {
  let s = 0;
  while (s < max) {
    const r = await t.js<number>(
      `(() => { const c = __bh.camera, i = c.a320FmgcIn, F = c.a320Fmgc; for (let k = 0; k < 150; k++) { if (${cond}) return k / 30; __bh.step(1 / 30); } return -1; })()`,
    );
    if (r >= 0) return s + r;
    s += 5;
    await t.wait(20);
  }
  throw new Error(`jamais : ${cond} (${max} s) — ${await etat(t)}`);
};
const etat = (t: Tour) =>
  t.js<string>(`(() => { const c = __bh.camera, i = c.a320FmgcIn ?? {}, F = c.a320Fmgc, g = c.geoNow() ?? {}, n = (x) => (x == null ? "?" : Math.round(x));
    return "ias " + n(i.ias) + " alt " + n(i.alt) + " ra " + n(i.ra) + " vs " + n(i.vs) + " cap " + n(i.hdg) + " phase " + F?.phase + " fma " + JSON.stringify(F?.fma()) + " volets " + c.airFlight.cfg.flaps + " train " + c.gearDown + " N1 " + n(i.n1?.now) + " panne " + c.airFlight.failure; })()`);
const dis = async (t: Tour) => console.log(`    ${await etat(t)}`);

/** the free eye in the cabin, there [m: left, up, ahead], looking [° right, up], the lens [°] */
const oeil = async (t: Tour, e: [number, number, number], yaw: number, pitch: number, fov: number) => {
  await t.js(`(__bh.settings.shipMount = "cabin", __bh.refresh(), 1)`);
  await t.settle();
  await t.js(
    `(__bh.camera.cabinCam = { eye: ${JSON.stringify(e)}, vel: [0, 0, 0] }, __bh.camera.setLook(${yaw}, ${pitch}), __bh.camera.setFov(${fov}), __bh.touch(), 1)`,
  );
  await t.settle();
};
/** where the deck's controls are on the picture [%] (a plate's points), the crop taken in */
const reperes = async (t: Tour, noms: string[], c = { x: 0, y: 0, w: 1920, h: 1080 }) => {
  const l = await t.js<[string, number[] | null][]>(`${JSON.stringify(noms)}.map((o) => [o, __bh.a320DeckAt(o)?.ndc ?? null])`);
  for (const [o, n] of l)
    console.log(
      `    · ${o} ${n ? `@${((((n[0]! + 1) * 960 - c.x) / c.w) * 100).toFixed(1)},${((((1 - n[1]!) * 540 - c.y) / c.h) * 100).toFixed(1)}` : "—"}`,
    );
};
/** displays' pictures kept in the page (the canvas as drawn now) */
const garde = (t: Tour, ...noms: string[]) =>
  t.js(`(() => { window.__ec ??= []; for (const n of ${JSON.stringify(noms)}) { const s = __bh.renderer.a320Du.canvasOf(n), c = document.createElement("canvas");
    c.width = c.height = 1024; c.getContext("2d").drawImage(s, 0, 0); window.__ec.push(c); } return 1; })()`);
/** the kept pictures laid out, `cols` a row, `px` wide each */
const montre = (t: Tour, cols: number, px: number) =>
  t.js(`(() => { document.getElementById("__planche")?.remove(); const d = document.createElement("div"); d.id = "__planche"; const px = Math.min(${px}, Math.floor(innerWidth / ${cols}));
    d.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#000;display:grid;gap:0;justify-content:start;align-content:start;grid-template-columns:repeat(${cols}, " + px + "px)";
    for (const c of window.__ec) { c.style.cssText = "width:" + px + "px;height:" + px + "px;display:block;outline:1px solid #333;outline-offset:-1px"; d.append(c); }
    window.__ec = []; document.body.append(d); return 1; })()`);
const range = (t: Tour) => t.js(`(document.getElementById("__planche")?.remove(), window.__ec = [], 1)`);

/** a MCDU's keys: text typed, a line key, a page */
const mcdu = async (t: Tour, ...ops: string[]) => {
  for (const o of ops) {
    const [k, v] = [o[0]!, o.slice(1)];
    const said = await t.js<string>(
      `(() => { const M = __bh.a320Mcdu(0); ${k === "=" ? `M.type(${JSON.stringify(v)})` : k === "#" ? `M.page(${JSON.stringify(v)})` : k === ">" ? `M.arrow(${JSON.stringify(v)})` : `M.lsk(${JSON.stringify(k)}, ${v})`}; return M.pageId + " [" + (M.message ?? "") + "]"; })()`,
    );
    if (/\[.+\]/.test(said)) console.log(`    MCDU ${o} → ${said}`);
    await t.wait(30);
  }
};
/** the MCDU's scratchpad empty, its messages gone (one stays on every page until CLR) */
const efface = (t: Tour) =>
  t.js(
    `(() => { const F = __bh.camera.a320Fmgc?.fms; if (F) F.messages = []; __bh.a320Mcdu(0).sp = ""; __bh.a320Mcdu(0).msg = null; return 1; })()`,
  );
/** the deck on the screen: its displays are drawn from the cabin only */
const assis = (t: Tour) => t.look(0, 0, 62);
/** the flight LFPG → LFMN entered in the MCDU */
const plan = async (t: Tour) => {
  await terrain(t, "LFPG");
  await terrain(t, "LFMN");
  await efface(t);
  await mcdu(t, "#init", "=LFPG/LFMN", "R1");
  await t.wait(1500);
  await efface(t);
  await mcdu(t, "#init", "=LFPG/LFMN", "R1", "=KER320", "L3", "=30", "L5", "=FL340", "L6", ">right", "=/56.8", "R1", "=8.0", "R2");
  // (PERF opens on the phase flown: the take-off's page, its speeds, before the flight only)
  await t.js(`(__bh.camera.a320Fmgc.phase = "preflight", 1)`);
  await mcdu(t, "#perf", "=1", "R3", "L1", "L2", "L3", "=55", "R4");
  await efface(t);
};
/** in cruise at FL340 over the Dauphiné, the plan flown by AP1, the A/THR */
const croisiere = async (t: Tour) => {
  await t.freeze();
  await t.js(`(() => { const c = __bh.camera; c.a320Fmgc = null; __bh.game.setDate("2026-07-10T09:00:00Z"); __bh.game.set("weather", "fair"); __bh.game.set("wind", 0); __bh.game.set("earthClouds", 0.25);
    __bh.settings.shipMount = "cockpit"; __bh.game.flyAt(45.25, 5.35, 10050, 150, 232); c.gearDown = false; c.airFlight.cfg.flaps = 0; c.pilot.throttle = 0.6; c.airBrake = 0; return 1; })()`);
  await t.step(200);
  await plan(t);
  await t.js(`(() => { const c = __bh.camera, F = c.a320Fmgc; F.phase = "cruise"; F.alt = Math.round(c.a320FmgcIn.alt / 100) * 100; F.spdManaged = true;
    if (!F.ap) c.a320ApKey("ap"); if (!F.athr) c.a320ApKey("athr"); F.setVert("ALT"); c.a320Props["instrumentation/efis/inputs/range-nm"] = 80; return 1; })()`);
  await t.step(60);
  await mcdu(t, "#dir", "L3", "R6");
  await efface(t);
  await t.js(`(() => { const c = __bh.camera; c.a320ApKey("nav"); return 1; })()`);
  await t.step(30 * 40);
  await t.ready();
  await dis(t);
};
const SD = [
  "enginePage",
  "bleedPage",
  "cabPressPage",
  "elecPage",
  "hydraulicPage",
  "fuelPage",
  "apuPage",
  "condPage",
  "doorPage",
  "wheelPage",
  "fctlPage",
  "cruisePage",
];
const page = (t: Tour, p: string) =>
  t.js(
    `(() => { const S = __bh.camera.a320Ecam.sd; if (S.mode !== 0 || S.page !== ${JSON.stringify(p)}) S.man(__bh.camera.a320Props, ${JSON.stringify(p)}); return 1; })()`,
  );

const FCU = { x: 0, y: 270, w: 1920, h: 540 };
const PLAF = { x: 300, y: 0, w: 1320, h: 1080 };
const PYL = { x: 360, y: 0, w: 1200, h: 1080 };

export default {
  debut: async (t) => {
    await t.set({
      a320Start: "apu",
      a320Livery: "kerr",
      a320Assist: "realistic",
      weather: "fair",
      wind: 0,
      earthClouds: 0.2,
      strobeLights: true,
      navLights: true,
    });
    await t.craft("a320");
    await t.js(`__bh.game.setDate("2026-07-10T08:00:00Z")`);
  },
  shots: [
    {
      name: "porte",
      nu: true,
      do: async (t) => {
        const fx = await Bun.file("tests/fixtures/osm-lfpg-t2.json").json();
        await t.js(`(async () => { const c = await caches.open("kerr-airportnet-v1");
          await c.put("https://kerr.invalid/airportnet/LFPG", new Response(${JSON.stringify(JSON.stringify(fx.elements))}, { headers: { "content-type": "application/json" } })); return 1; })()`);
        console.log(`    ${await t.js(`__bh.game.atStand("LFPG", "C07")`)}`);
        await t.app.waitFor("!!__bh.camera.a320Sys && !!__bh.camera.a320Ground", 60_000);
        await t.js(
          `["stairs", "stairsAft", "gpu", "fuel", "catering", "cateringAft", "belt", "chocks"].map((id) => __bh.camera.a320Service(id)).join()`,
        );
        await t.freeze();
        await t.step(30 * 26);
        await t.around(218, 14, 40, 42);
        await t.ready();
      },
    },
    {
      name: "tablette-sol",
      avant: "porte",
      vite: true,
      do: async (t) => {
        await t.look(0, 0, 60);
        await t.js(`(!document.querySelector("[data-testid=jetmap]")?.offsetParent && 1)`);
        await t.app.press("KeyM");
        await t.wait(600);
        await t.app.click("[data-testid=tablet-systems]");
        await t.wait(1500);
        await t.js(`(__bh.touch(), 1)`);
        await t.wait(500);
        await t.pieces();
      },
      apres: async (t) => {
        await t.app.press("KeyM");
        await t.wait(300);
      },
    },
    {
      name: "repoussage",
      avant: "porte",
      nu: true,
      do: async (t) => {
        await t.js(
          `(() => { const c = __bh.camera; for (const id of [...c.a320Ground.on]) c.a320Service(id); c.a320Props["controls/gear/brake-parking"] = 0; c.a320Park = false; return c.a320PushCmd("call"); })()`,
        );
        await t.step(30 * 26);
        console.log(`    ${await t.js(`__bh.camera.a320Push.phase + " · " + __bh.camera.a320PushCmd("straight")`)}`);
        await t.step(30 * 14);
        console.log(`    ${await t.js(`__bh.camera.a320Push.phase + " " + __bh.camera.geoNow().gs.toFixed(2) + " m/s"`)}`);
        await t.around(150, 9, 40, 40);
        await t.ready();
      },
    },
    {
      name: "roulage",
      avant: "porte",
      do: async (t) => {
        await t.js(`(__bh.settings.a320Start = "ready", __bh.game.pushedBack())`);
        await t.step(20);
        await t.js(
          `(() => { const c = __bh.camera; c.a320Park = false; c.a320Props["controls/gear/brake-parking"] = 0; c.a320Props["instrumentation/efis/inputs/range-nm"] = 10; return 1; })()`,
        );
        await t.step(20);
        await t.look(0, 2, 62);
        await t.ready();
        await dessine(t);
        await dis(t);
        await t.pieces();
      },
    },
    {
      name: "decollage-ecrans",
      vite: true,
      coupe: { x: 0, y: 0, w: 1920, h: 640 },
      do: async (t) => {
        // (frozen whatever ran before: live, it took off by itself while the displays were waited for — over the town at 242 kt)
        await t.freeze();
        await terrain(t, "LFMN");
        await t.js(
          `(() => { __bh.settings.a320Start = "ready"; __bh.camera.a320Fmgc = null; __bh.game.setDate("2026-07-10T07:20:00Z"); __bh.game.lineUp("LFMN"); __bh.settings.shipMount = "cockpit"; __bh.refresh(); return 1; })()`,
        );
        await t.step(60);
        await plan(t);
        await t.js(
          `(() => { const c = __bh.camera; c.a320Park = false; c.airFlight.cfg.flaps = 0.25; c.a320Splr = "armed"; c.a320.autobrake = 3; c.a320Fmgc.alt = 5000; c.a320Props["instrumentation/efis/inputs/range-nm"] = 10; return 1; })()`,
        );
        await t.step(30 * 14);
        await t.js(`(__bh.camera.pilot.throttle = 0.8, 1)`);
        await jusqua(t, "i.ias > 100", 60);
        // (its displays are drawn only with the deck in view, and once its programs are compiled: black, the first picture of a page)
        await assis(t);
        await t.ready(120_000);
        await dessine(t, 12);
        await dis(t);
        await garde(t, "PFD1", "ND1", "UECAM");
        await montre(t, 3, 640);
      },
      apres: range,
    },
    {
      name: "decollage",
      avant: "decollage-ecrans",
      nu: true,
      do: async (t) => {
        console.log(`    ${await t.js(`__bh.camera.a320EasyTakeoff()`)}`);
        // (the outside view taken on the runway, its blend stepped to its end, then carried by the aircraft: taken once in the air and
        // stepped 0.4 s, it stayed over the runway without it — 29 Dec 2026)
        await t.around(142, 3, 46, 38);
        await jusqua(t, "(i.ra ?? 0) > 22", 60);
        await t.step(6);
        await dis(t);
        await t.ready();
      },
    },
    { name: "croisiere", nu: true, do: async (t) => (await croisiere(t), await t.around(38, 12, 52, 42), await t.ready()) },
    {
      name: "poste",
      avant: "croisiere",
      nu: true,
      do: async (t) => {
        await oeil(t, [0, 3.3, 15.85], 0, -13, 72);
        await t.ready();
        await dessine(t);
        await reperes(t, [
          "ap1",
          "hdg_sel",
          "gear_lever",
          "abs_med",
          "ecam_eng",
          "thr_l_body",
          "SpdBrk",
          "FlapsLever",
          "ParkBrk",
          "mcdu1.screen",
          "mcdu2.screen",
          "iesi_btn_rst",
          "eng_mode",
          "chrono_btn",
          "master_warning",
          "tray0-cpt",
          "nd_mode",
          "Lcutoff",
        ]);
      },
    },
    {
      name: "hud-croisiere",
      avant: "croisiere",
      do: async (t) => {
        await t.look(0, 0, 62);
        await dessine(t);
        await t.pieces();
      },
    },
    {
      name: "pfd",
      avant: "croisiere",
      vite: true,
      coupe: { x: 0, y: 0, w: 1080, h: 1080 },
      do: async (t) => (await assis(t), await dessine(t), await garde(t, "PFD1"), await montre(t, 1, 1080)),
      apres: range,
    },
    {
      name: "nd",
      avant: "croisiere",
      vite: true,
      coupe: { x: 0, y: 0, w: 1080, h: 1080 },
      do: async (t) => (await assis(t), await dessine(t), await garde(t, "ND1"), await montre(t, 1, 1080)),
      apres: range,
    },
    {
      name: "ecam",
      avant: "croisiere",
      vite: true,
      coupe: { x: 0, y: 0, w: 1920, h: 960 },
      do: async (t) => (await assis(t), await dessine(t), await garde(t, "UECAM", "LECAM"), await montre(t, 2, 960)),
      apres: range,
    },
    {
      name: "sd-pages",
      avant: "croisiere",
      vite: true,
      coupe: { x: 0, y: 0, w: 1440, h: 1080 },
      do: async (t) => {
        await assis(t);
        for (const p of SD) {
          await page(t, p);
          await dessine(t, 24);
          await garde(t, "LECAM");
        }
        await t.js(`(__bh.camera.a320Ecam.sd.mode = 3, 1)`);
        await montre(t, 4, 360);
      },
      apres: range,
    },
    {
      name: "mcdu-pages",
      avant: "croisiere",
      vite: true,
      coupe: { x: 0, y: 0, w: 1920, h: 960 },
      do: async (t) => {
        await assis(t);
        const prise = async (...ops: string[]) => (await efface(t), await mcdu(t, ...ops), await dessine(t, 24), await garde(t, "MCDU1"));
        await prise("#init");
        await prise(">right");
        await prise("#f-pln");
        await t.js(`(__bh.a320Mcdu(0).perfPhase = 0, __bh.a320Mcdu(0).open("perf"), 1)`);
        await prise();
        await t.js(`(__bh.a320Mcdu(0).perfPhase = 4, 1)`);
        await prise();
        await t.js(
          `(() => { const M = __bh.a320Mcdu(0); M.latRev = M.host.route().wps.length - 1; M.arrApp = M.arrVia = null; M.arrMode = "appr"; M.arrTop = 0; M.open("arrival"); return 1; })()`,
        );
        await prise();
        await prise("#radnav");
        await prise("#prog");
        await montre(t, 4, 480);
      },
      apres: range,
    },
    {
      name: "mcdu",
      avant: "croisiere",
      nu: true,
      coupe: { x: 400, y: 0, w: 1120, h: 1080 },
      do: async (t) => {
        await efface(t);
        await mcdu(t, "#f-pln");
        await oeil(t, [0.18, 2.95, 16.72], 0, -77, 30);
        await dessine(t);
        await reperes(
          t,
          [
            "L1.cpt",
            "L6.cpt",
            "R1.cpt",
            "R6.cpt",
            "dir.cpt",
            "prog.cpt",
            "perf.cpt",
            "init.cpt",
            "data.cpt",
            "f-pln.cpt",
            "radnav.cpt",
            "fuel-pred.cpt",
            "mcdu.cpt",
            "airport.cpt",
            "up.cpt",
            "right.cpt",
            "clr.cpt",
            "overfly.cpt",
            "sp.cpt",
            "+/-.cpt",
            "a.cpt",
            "5.cpt",
            "KBMode.Toggle.cpt",
            "mcdu1.screen",
          ],
          { x: 400, y: 0, w: 1120, h: 1080 },
        );
      },
    },
    {
      name: "fcu",
      avant: "croisiere",
      nu: true,
      coupe: FCU,
      do: async (t) => {
        await oeil(t, [0, 3.07, 16.3], 0, -5, 36);
        await dessine(t);
        await reperes(
          t,
          [
            "qnh_cpt_knb",
            "fd1",
            "ils",
            "cstr",
            "wpt",
            "vord",
            "ndb",
            "arpt",
            "nd_mode",
            "nd_range",
            "spd-mach",
            "spd-sel",
            "hdg_sel",
            "loc",
            "hdg-vs",
            "ap1",
            "ap2",
            "a-thr",
            "alt-sel",
            "alt-sel-mode",
            "metric_alt",
            "vs-sel",
            "appr",
            "chrono_cpt",
            "master_warning",
            "master_caution",
          ],
          FCU,
        );
      },
    },
    {
      name: "pylone",
      avant: "croisiere",
      nu: true,
      coupe: PYL,
      do: async (t) => {
        await oeil(t, [0, 3.2, 16.32], 0, -72, 56);
        await dessine(t);
        await reperes(
          t,
          [
            "mcdu1.screen",
            "mcdu2.screen",
            "ecam_to_config",
            "ecam_eng",
            "ecam_clr_l",
            "ecam_rcl",
            "ecam_sts",
            "ecam_air_data",
            "ecam_brt_upper",
            "thr_l_body",
            "rev_l",
            "trim_1",
            "Lcutoff",
            "Rcutoff",
            "eng_mode",
            "SpdBrk",
            "FlapsLever",
            "RudderTrim",
            "ParkBrk",
            "radio_on.cpt",
            "audio_int_rad.cpt",
            "radar_sys",
            "atc_sys",
            "integ_lt",
            "CockpitDoorSwitch",
          ],
          PYL,
        );
      },
    },
    {
      name: "plafond",
      avant: "croisiere",
      nu: true,
      coupe: PLAF,
      do: async (t) => {
        await oeil(t, [0, 2.86, 16.1], 0, 66, 47);
        await dessine(t);
        await reperes(
          t,
          [
            "IR1ModeKnb",
            "ADR2Btn",
            "ELAC1Btn",
            "ELAC2Btn",
            "GPWSTerrBtn",
            "Eng1FireCover",
            "APUFireCover",
            "Eng2FireCover",
            "Eng1FireAgt1Btn1S",
            "GreenEngPump2",
            "BlueElecPump",
            "PTU2",
            "YellowElecPump",
            "LFuelTank1Btn",
            "FuelXFeedBtn",
            "RFuelTank2Btn",
            "BatteryBtn1",
            "BatteryBtn2",
            "APUGenBtn",
            "ExtPwrBtn",
            "Gen1Btn",
            "BusTieBtn",
            "ACPack1Btn",
            "APUBleedBtn",
            "XbleedKnb",
            "HotAirBtn",
            "WingAntiIceBtn",
            "Eng1AntiIceBtn",
            "PrbWinHeatBtn",
            "CabinPressModeBtn",
            "DitchBtn",
            "APUMasterBtn",
            "APUStartBtn",
            "StrobeLtSwtch",
            "BeaconLtSwtch",
            "WingLtSwtch",
            "NavLogoLtSwtch",
            "TurnoffLtSwtch",
            "LandingLtSwtch",
            "NoseLtSwtch",
            "SeatBeltSwtch",
            "NoSmokingSwtch",
            "EmerExtLtSwtch",
            "AnnunciatorLtSwtch",
            "LeftWiperKnb",
            "CrewOxyBtn",
            "EmerElecManOnBtn",
            "RcdrGndCtlBtn",
            "FwdCargoDischBtn",
            "MaskManOnBtn",
          ],
          PLAF,
        );
      },
    },
    { name: "roue", avant: "croisiere", vite: true, do: async (t) => (await t.look(0, 0, 62), await t.wheel()), apres: (t) => t.close() },
    {
      name: "hub",
      avant: "croisiere",
      vite: true,
      do: async (t) => {
        await t.look(0, 0, 62);
        await t.js(`(__bh.flight.hub.open(), 1)`);
        await t.wait(500);
        await t.js(
          `(document.querySelector("[data-testid=fhb-start-stand]")?.click(), document.querySelector("[data-testid=fhb-field-LFPB]")?.click(), 1)`,
        );
        await t.wait(500);
      },
      apres: (t) => t.close(),
    },
    {
      name: "approche-ecrans",
      vite: true,
      coupe: { x: 0, y: 0, w: 1920, h: 960 },
      do: async (t) => {
        await t.freeze();
        await terrain(t, "LFMN");
        await t.js(`(() => { const c = __bh.camera; c.a320Fmgc = null; c.nav.route.wps = []; c.routeChanged(); __bh.game.setDate("2026-07-10T16:40:00Z"); __bh.game.set("earthClouds", 0.15); __bh.settings.shipMount = "cockpit";
          __bh.game.flyAt(43.42, 6.9, 780, 45, 100); c.gearDown = false; c.airFlight.cfg.flaps = 0; c.pilot.throttle = 0.6; c.a320Props["instrumentation/efis/inputs/range-nm"] = 10; return 1; })()`);
        await t.step(30 * 7);
        await assis(t);
        console.log(`    ${await t.js(`__bh.camera.ilsStart("LFMN")`)}`);
        await jusqua(t, `F.lat === "LOC" && F.vert === "G/S" && i.ils && i.ils.dme < 5`, 900);
        await dessine(t, 20);
        await dis(t);
        await garde(t, "PFD1", "ND1");
        await montre(t, 2, 960);
      },
      apres: range,
    },
    {
      name: "glide-poste",
      avant: "approche-ecrans",
      do: async (t) => {
        await jusqua(t, "(i.ra ?? 9999) < 900 && i.flapLever === 4", 200);
        await t.look(0, 3, 58);
        await t.ready();
        await dessine(t, 10);
        await dis(t);
        await t.pieces();
      },
    },
    {
      name: "finale",
      avant: "glide-poste",
      nu: true,
      do: async (t) => {
        await jusqua(t, "(i.ra ?? 9999) < 330", 120);
        await t.around(158, 6, 48, 38);
        await t.ready();
        await dis(t);
      },
    },
    {
      name: "freinage",
      avant: "finale",
      nu: true,
      do: async (t) => {
        await jusqua(t, "i.onGround", 120);
        await t.step(10);
        console.log(`    ${await t.js(`__bh.camera.a320ReverseToggle()`)}`);
        // (the three seconds of the view's settling: the reversers open, the spoilers out)
        await t.around(28, 13, 34, 40);
        await dis(t);
        await t.ready(20_000);
      },
    },
    {
      name: "feu",
      vite: true,
      coupe: { x: 0, y: 0, w: 1920, h: 960 },
      do: async (t) => {
        await t.freeze();
        await t.js(
          `(() => { const c = __bh.camera; c.ilsOff?.(); c.a320Fmgc = null; __bh.game.flyAt(43.6, 7.0, 3000, 90, 160); c.gearDown = false; c.airFlight.cfg.flaps = 0; c.pilot.throttle = 0.6; __bh.settings.shipMount = "cockpit"; __bh.refresh(); return 1; })()`,
        );
        await t.step(30 * 8);
        await assis(t);
        await t.js(
          `(() => { const c = __bh.camera; if (!c.a320Fmgc.ap) c.a320ApKey("ap"); if (!c.a320Fmgc.athr) c.a320ApKey("athr"); c.a320Fail.arm("eng1-fire", { at: "now" }); return 1; })()`,
        );
        for (let k = 0; k < 40; k++) {
          await t.step(30);
          if (await t.js<boolean>(`__bh.camera.a320Ecam.masterWarning`)) break;
        }
        await dessine(t, 30);
        console.log(`    ${await t.js(`__bh.camera.a320Ecam.left().map((l) => l.colour + ":" + l.text.trim()).join(" | ")`)}`);
        await garde(t, "UECAM", "LECAM");
        await montre(t, 2, 960);
      },
      apres: range,
    },
    {
      name: "heros",
      nu: true,
      // (the aircraft above and to the right of the middle: the title is at the bottom left)
      coupe: { x: 0, y: 180, w: 1600, h: 900 },
      do: async (t) => {
        await t.freeze();
        // (over the Arve valley, the Mont Blanc behind it: the eye looks at 165°, the evening Sun at 283° lights the flank it sees — the
        // F-35's opening, from farther)
        await t.js(`(() => { const c = __bh.camera; c.a320Fail?.clearAll(c.a320Props); c.a320Fmgc = null; __bh.game.setDate("2026-07-10T17:20:00Z"); __bh.game.set("earthClouds", 0.15);
          __bh.game.flyAt(45.97, 6.81, 2000, 17, 170); c.gearDown = false; c.airFlight.cfg.flaps = 0; c.pilot.throttle = 0.6; return 1; })()`);
        await t.step(40);
        await t.js(`(__bh.camera.a320ApKey("ap"), 1)`);
        await t.around(148, 5, 48, 42);
        await t.ready(60_000);
        await t.wait(4000);
        await t.ready(30_000);
      },
    },
    {
      name: "titre",
      vite: true,
      do: async (t) => {
        await t.freeze(false);
        await t.js(`(__bh.menu.title("plane"), 1)`);
        await t.app.waitFor(`!!document.querySelector("[data-testid=title-flight-aircraft]")`, 20_000);
        for (let k = 0; k < 4; k++) {
          if (/A320/.test((await t.js<string>(`document.querySelector("[data-testid=title-flight-aircraft]").textContent`)) ?? "")) break;
          await t.js(
            `(document.querySelector("[data-testid=title-flight-aircraft]").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })), 1)`,
          );
          await t.wait(200);
        }
        await t.js(`(document.querySelector("[data-testid=title-flight-aircraft]").focus(), 1)`);
        await t.wait(1500);
      },
    },
  ],
} satisfies ShotList;
