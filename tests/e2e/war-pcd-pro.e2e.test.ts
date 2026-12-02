import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The F-35's screens made pro (docs/PLAN-GUERRE-AAA.md W14a–W14d — Sam, 2 Dec 2026: « AAA, interface PRO, cohérente, high tech »): the
// common language (pcd-kit: the pages' heads, chips, tables, bars), the fused tracks (TRK: a row an object, its sources, its quality — a
// row's touch selects it), the defence (an SA-11's launch: the beam and the chaff on the RWR, the DAS and the warning strip, their arrow),
// the systems (SYS: the damage by zones, the engine fire, the extinguisher). The Cuers-Pierrefeu fight by day from the cockpit, two
// wingmen; the PCD's canvas saved at each step.
//
// Done when: TRK lists the fight's units with their sources and quality, a row's touch selects one; the SA-11's launch gives a BEAM cue
// with chaff on the DAS; SYS shows the zones hit and the fire, EXT discharges the bottle. Duration: ~2 min (kerr-mini).

describe.skipIf(!E2E)("the PCD made pro: TRK, the defence's cue, SYS", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-pcd-pro";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  const pcdShot = async (name: string) => {
    const png = await app.js<string>(`(async () => { const p = __bh.pcd.pcd; p.draw(p.pcdData, performance.now());
      const b = await p.canvas.convertToBlob({ type: "image/png" }); const u8 = new Uint8Array(await b.arrayBuffer()); let s = "";
      for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); })()`);
    await Bun.$`mkdir -p ${shots}`;
    await Bun.write(`${shots}/${name}.png`, Buffer.from(png, "base64"));
  };
  const tool = <T>(a: Record<string, unknown>) =>
    app.js<T>(
      `Promise.resolve(__bh.tars.tools().find((t) => t.name === "pcd").run(${JSON.stringify(a)}, new AbortController().signal)).then((r) => r && typeof r === "object" && "result" in r ? r.result : r, (e) => ({ error: String(e.message ?? e) }))`,
    );
  const pages = (p: string[]) =>
    app.js(`(() => { const q = __bh.pcd.pcd; q.pages = ${JSON.stringify(p)}; q.halves = ["full", "full"]; return 1; })()`);

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false, damage: false, wingmen: 2, f35EnemyMissiles: true, f35Invulnerable: true }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("TRK, the defence's cue at a launch, SYS and its extinguisher", async () => {
    await app.scenario("PCD pro · TRK, défense, SYS · F-35 à Cuers-Pierrefeu, SA-11, deux ailiers");
    app.steps([
      "TRK : les pistes fusionnées",
      "un toucher sur une ligne sélectionne",
      "le tir du SA-11 : la consigne",
      "SYS : dégâts, feu, extincteur",
    ]);

    await app.step("TRK : les pistes fusionnées");
    await app.js(`(() => { __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.game.fight("cuers-base"); return 1; })()`);
    await app.waitFor(`__bh.camera.combat?.status === "run" && !!__bh.camera.combat.last`, 30_000);
    // (30 km south of the SA-11, 1 500 m over the ground, heading to it: within its fire control — its launch to come)
    await app.js(`(() => { const c = __bh.camera, A = c.combat.def.anchor, q = c.combat.world.targets.find((x) => x.kind === "sam").p;
      const D = Math.PI / 180, R = 6371008.8, n = q[1] - 30000;
      __bh.game.flyAt(A.lat + n / (D * R), A.lon + q[0] / (D * R * Math.cos(A.lat * D)), 1500, 0, 230);
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 0, spd: 230 }); c.radarSweep = true;
      Object.assign(__bh.settings, { shipMount: "cockpit", shipLookYaw: 0, shipLookPitch: -24, fov: 60 }); return 1; })()`);
    await pages(["TRK", "TSD", "SYS", "FCR"]);
    await app.waitFor(`(__bh.pcd.pcd.pcdData?.fused ?? []).length >= 5`, 20_000);
    const trk = await tool<{ tracks: { name: string; sources: string[]; quality: number; iff: string }[] }>({
      action: "read",
      page: "TRK",
    });
    console.log(`  TRK: ${trk.tracks.length} tracks — ${JSON.stringify(trk.tracks.slice(0, 4))}`);
    expect(trk.tracks.some((t) => t.name === "SA-11 CUERS" && t.iff === "hostile")).toBeTrue();
    expect(trk.tracks.every((t) => t.sources.length > 0 && t.quality > 0)).toBeTrue();
    await app.settled(60_000);
    await pcdShot("p1-trk-sys");
    await app.stepDone(`${trk.tracks.length} pistes, sources et qualité`);

    await app.step("un toucher sur une ligne sélectionne");
    // (a row's rectangle among the left portal's hits — the table's, 30 px high —: touched as a finger would)
    const row = await app.js<{ u: number; v: number } | null>(`(() => { const p = __bh.pcd.pcd; p.draw(p.pcdData, performance.now());
      const L = (p.hits.get(0) ?? []).filter((b) => b.r.h === 30); const b = L[1] ?? L[0]; return b ? { u: (b.r.x + b.r.w / 2) / p.canvas.width, v: (b.r.y + 15) / p.canvas.height } : null; })()`);
    expect(row).not.toBeNull();
    await app.js(`__bh.pcd.pcd.touch(${row!.u}, ${row!.v})`);
    const sel = await app.js<string | null>(
      `(() => { const c = __bh.camera; return c.pictureSelected ? c.picture.byId.get(c.pictureSelected)?.name ?? null : null; })()`,
    );
    console.log(`  selected from TRK: ${sel}`);
    expect(sel).not.toBeNull();
    await app.stepDone(`sélectionné : ${sel}`);

    await app.step("le tir du SA-11 : la consigne");
    await pages(["RWR", "TSD", "DAS", "FCR"]);
    await app.waitFor(`(__bh.pcd.pcd.pcdData?.msls ?? []).some((m) => m.atUs && !m.end)`, 45_000);
    const das = await tool<{ missilesAtUs: { clock: number; ttiS: number | null; defend: string; seeker: string }[] }>({
      action: "read",
      page: "DAS",
    });
    console.log(`  DAS: ${JSON.stringify(das.missilesAtUs)}`);
    expect(das.missilesAtUs[0]!.seeker).toBe("radar");
    expect(das.missilesAtUs[0]!.defend).toMatch(/^BEAM [LR] \d{3} · CHAFF$/);
    await Bun.sleep(400);
    await pcdShot("p2-rwr-das-consigne");
    await shot("c2-cockpit-tir");
    await app.stepDone(das.missilesAtUs[0]!.defend);

    await app.step("toutes les pages : l'en-tête commun");
    // (W14i — every page under the one language: drawn two by two, each pair a shot)
    const all = ["TSD", "FCR", "SMS", "AP", "MSN", "FCS", "ENG", "FUEL", "STOVL", "CNI", "ADI", "CKL", "ICAWS", "TRK", "LINK", "TEAM"];
    for (let i = 0; i < all.length; i += 2) {
      await pages([all[i]!, "TSD", all[i + 1]!, "FCR"]);
      await Bun.sleep(300);
      await pcdShot(`p0-${all[i]!.toLowerCase()}-${all[i + 1]!.toLowerCase()}`);
    }
    await app.stepDone(`${all.length} pages`);

    await app.step("SYS : dégâts, feu, extincteur");
    await pages(["SYS", "TSD", "ATK", "FCR"]);
    await app.js(`(() => { __bh.settings.f35EnemyMissiles = false; __bh.settings.damage = true; const c = __bh.camera;
      c.damageHit("wingL", 0.6, "gun"); c.damageHit("eng1", 0.35, "gun", { fire: true }); return 1; })()`);
    await app.waitFor(`!!__bh.pcd.pcd.pcdData?.sys?.fire`, 10_000);
    const sys = await tool<{ hp: Record<string, number>; fire: boolean; bottles: number; thrust: number }>({ action: "read", page: "SYS" });
    console.log(`  SYS: ${JSON.stringify({ hp: sys.hp, fire: sys.fire, bottles: sys.bottles, thrust: sys.thrust })}`);
    expect(sys.hp.wingL).toBeGreaterThan(0.5);
    expect(sys.fire).toBeTrue();
    await pcdShot("p3-sys-feu-atk");
    expect(await tool<string>({ action: "key", page: "SYS", key: "EXT" })).toBeTruthy();
    await app.waitFor(`__bh.pcd.pcd.pcdData?.sys?.bottles === 0`, 5000);
    const after = await tool<{ fire: boolean; out: boolean }>({ action: "read", page: "SYS" });
    console.log(`  after EXT: ${JSON.stringify(after)}`);
    await pcdShot("p4-sys-apres");
    await app.js(`(() => { __bh.camera.damageRepair(); __bh.settings.damage = false; return 1; })()`);
    await app.stepDone(`feu ${after.fire ? "toujours là" : "éteint"}, bouteille vide`);
  }, 300_000);
});
