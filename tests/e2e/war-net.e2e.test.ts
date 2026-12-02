import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { CrewFrame } from "./lib/crew";

// The war theatre in a room and Crew (docs/PLAN-GUERRE-AAA.md W10 — Sam: « tous les appareils du théâtre d'opérations sur le réseau et dans
// Crew », « Crew doit être capable de tout faire, sauf le manche », « dans Crew, chaque fonction de la roue, réglage avions, flotte, dans des
// super UI AAA »). Ana leads the mission « Escorte d'un cargo »; Ben joins it from the room. Ben's units are Ana's mirrors (ui/nettheatre.ts):
// the cargo's stand-in hidden — its A320 seen from Ana's fleet, typed —, the bandits she spawns placed where hers fly; a hit on Ben's page
// reaches Ana's world, its kill comes back. A Crew console on Ana's page (joined as instruments, following her) gives orders by real clicks
// in its « Commande » view: a fleet member held (Flotte), back in formation through Ana's own wheel (Roue › Flotte › Deux › En formation),
// an aircraft's setting switched (Avion); then the cargo taken over from Crew (Incarner) — Ben told who Ana flies now.
//
// Done when: Ben follows Ana's theatre (mirrors, hidden stand-in, A320/F-35 typed tracks); the bandits' mirrors within 300 m of Ana's; the hit
// sent and applied there, the kill seen here; each Crew order done on Ana's craft; the possession told to Ben.
// Two pages and a crew frame on one machine (the room's server the test's); the hit on Ben's page injected into his world's net hits (the
// network path tested, not a weapon). Duration: about 3 min (kerr-mini).

describe.skipIf(!E2E)("the war theatre shared in a room, commanded from Crew", () => {
  let a: App;
  let b: App;
  let crew: CrewFrame;
  let sa = 0;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-net";
  const shot = async (p: App, name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await p.snap(`${shots}/${name}.png`);
  };
  const SETUP = `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false, f35Invulnerable: true, f35InfiniteAmmo: true, f35AiSkill: "easy", f35EnemyMissiles: false }); __bh.refresh(); return 1; })()`;

  beforeAll(async () => {
    a = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    await a.waitFor("__bh.camera.piloting", 120_000);
    await a.js(SETUP);
    await a.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await a.js(`(() => { __bh.net.setName("Ana"); return 1; })()`);
    await a.js(`__bh.net.create("Guerre")`);
    await a.waitFor(`!!__bh.net.net?.room`, 20_000);
    const code = await a.js<string>(`__bh.net.net.room.code`);
    sa = await a.js<number>(`__bh.net.net.room.slot`);
    b = await App.boot({ width: 1280, height: 800, lang: "fr", hash: `scene=game:artemis&join=${code}`, tiles: true });
    await b.waitFor(`__bh.net?.net?.room?.code === "${code}" && __bh.camera.piloting`, 120_000);
    await b.js(SETUP);
    await b.js(`(() => { __bh.net.setName("Ben"); return 1; })()`);
    await b.waitFor(`__bh.net.net.clock.synced`, 30_000);
    crew = new CrewFrame(a);
    await crew.open(code, "Crew", { w: 1100, h: 820 });
    await a.waitFor(crew.w("!!__crew.net.room"), 20_000);
  }, 420_000);
  afterAll(() => {
    b?.close();
    a?.close();
    stopServer();
  });

  test("Ben mirrors Ana's theatre; his hit reaches her world; Crew commands her craft", async () => {
    await a.scenario("Guerre en salle · Ana mène l'escorte du cargo, Ben la rejoint, Crew commande l'avion d'Ana");
    a.steps([
      "Ben rejoint la mission d'Ana",
      "le théâtre d'Ana chez Ben",
      "les chasseurs d'Ana chez Ben",
      "un coup de Ben chez Ana",
      "Crew : flotte, roue, réglage",
      "Crew : incarner le cargo",
    ]);

    await a.step("Ben rejoint la mission d'Ana");
    await a.js(`(() => { __bh.flight.missions.fly("cargo-escorte"); return 1; })()`);
    await a.waitFor(`__bh.camera.mission?.run.spec.id === "cargo-escorte" && !!__bh.camera.mission.units.get("cargo")?.target`, 30_000);
    await a.js(`(() => { for (let i = 0; i < 10; i++) __bh.step(1 / 30); const c = __bh.camera;
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 115 * Math.PI / 180, spd: 200 }); __bh.settings.shipMount = "cockpit"; return 1; })()`);
    // (the mission sent to the room every 10 s; Ben's page flies it as a joiner)
    await b.waitFor(`__bh.camera.mission?.run.spec.id === "cargo-escorte" && __bh.camera.mission.lead === false`, 30_000);
    await b.js(`(() => { for (let i = 0; i < 10; i++) __bh.step(1 / 30); const c = __bh.camera;
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 115 * Math.PI / 180, spd: 200 }); return 1; })()`);
    await a.stepDone("mission rejointe, Ben équipier");

    await a.step("le théâtre d'Ana chez Ben");
    await b.waitFor(`__bh.net.session.theatre.leader === ${sa} && __bh.net.session.theatre.map.size >= 1`, 20_000);
    const T = await b.js<{
      mirrors: number;
      cargoHidden: boolean;
      ownCargo: boolean;
      tracks: { id: string; type: string; name: string }[];
    }>(`(() => {
      const c = __bh.camera, W = c.combat.world, T = __bh.net.session.theatre, q = W.target(c.mission.units.get("cargo").target);
      return { mirrors: T.map.size, cargoHidden: !!q?.hidden && q.mirror !== undefined, ownCargo: !!c.wing?.list.some((w) => w.cs === "CARGO 01"),
        tracks: (c.picture?.tracks ?? []).filter((t) => t.id.startsWith("rwg:")).map((t) => ({ id: t.id, type: t.type, name: t.name })) }; })()`);
    console.log(`  Ben: ${JSON.stringify(T)}`);
    expect(T.cargoHidden).toBeTrue();
    expect(T.ownCargo).toBeFalse();
    expect(T.tracks.some((t) => t.type.startsWith("A320") && t.name.includes("CARGO 01"))).toBeTrue();
    expect(T.tracks.some((t) => t.type.startsWith("F-35"))).toBeTrue();
    await a.stepDone(`${T.mirrors} miroir(s), cargo caché chez Ben, pistes ${T.tracks.map((t) => t.type).join(", ")}`);

    await a.step("les chasseurs d'Ana chez Ben");
    // (the mission's 40th second: Ana's trigger spawns them; Ben's mirrors follow her roster)
    const spawned = (p: App) => `!!__bh.camera.mission.units.get("b1")?.target && !!__bh.camera.mission.units.get("b2")?.target`;
    await a.waitFor(spawned(a), 60_000);
    await b.waitFor(
      `(() => { const c = __bh.camera, q = c.combat.world.target(c.mission.units.get("b1")?.target ?? -1); return !!q && q.mirror !== undefined; })()`,
      15_000,
    );
    await Bun.sleep(1500);
    const pos = async (p: App) =>
      p.js<number[]>(`(() => { const c = __bh.camera, q = c.combat.world.target(c.mission.units.get("b1").target); return [...q.p]; })()`);
    const [pa, pb] = [await pos(a), await pos(b)];
    const off = Math.hypot(pa[0]! - pb[0]!, pa[1]! - pb[1]!, pa[2]! - pb[2]!);
    console.log(`  bandit 1: Ana ${pa.map((x) => x.toFixed(0))}, Ben ${pb.map((x) => x.toFixed(0))} — ${off.toFixed(0)} m apart`);
    expect(off).toBeLessThan(300);
    await shot(b, "n1-ben-cockpit");
    await a.stepDone(`écart Ana/Ben sur BANDIT 1 : ${off.toFixed(0)} m`);

    await a.step("un coup de Ben chez Ana");
    const hp0 = await a.js<number>(`__bh.camera.combat.world.target(__bh.camera.mission.units.get("b1").target).hp`);
    await b.js(`(() => { const c = __bh.camera, W = c.combat.world, q = W.target(c.mission.units.get("b1").target);
      W.netHits.push({ target: q.id, damage: 999, by: "aim120" }); return 1; })()`);
    await a.waitFor(`!__bh.camera.combat.world.target(__bh.camera.mission.units.get("b1").target).alive`, 10_000);
    await b.waitFor(`!__bh.camera.combat.world.target(__bh.camera.mission.units.get("b1").target).alive`, 10_000);
    const sent = await b.js<{ hits: number }>(`__bh.net.session.theatre.sent`);
    const got = await a.js<{ hits: number }>(`__bh.net.session.theatre.got`);
    console.log(`  BANDIT 1 (hp ${hp0}): Ben sent ${sent.hits} hit(s), Ana applied ${got.hits}; down on both pages`);
    expect(got.hits).toBeGreaterThanOrEqual(1);
    await a.stepDone(`coup envoyé ${sent.hits}, appliqué ${got.hits}, BANDIT 1 abattu des deux côtés`);

    await a.step("Crew : flotte, roue, réglage");
    await crew.js(`(__crew.model.selected = ${sa}, 1)`);
    await crew.js("__crew.setView('command')");
    await crew.js("__crew.deck.setTab('fleet')");
    await a.waitFor(crew.w("!!__crew.deck.fleet && __crew.deck.fleet.length >= 2"), 15_000);
    const two = await a.js<number>(`__bh.camera.wing.list.find((w) => w.jet.prof.id === "f35" && w.alive)?.k ?? -1`);
    expect(two).toBeGreaterThan(1);
    await shot(a, "n2-crew-flotte");
    // (Flotte › Deux › Attente — a real click on its card's button)
    await crew.click(`.cmd-card[data-k="${two}"] .cmd-act:nth-child(2)`);
    await a.waitFor(`__bh.camera.wing.list.find((w) => w.k === ${two})?.order?.kind === "hold"`, 8000);
    // (Roue › Flotte › Deux (F-35) › En formation — Ana's own wheel, through its tiles)
    await crew.js("__crew.deck.setTab('wheel')");
    await a.waitFor(crew.w("!!__crew.deck.wheel"), 10_000);
    const path = await crew.js<string | null>(`(() => { const W = __crew.deck.wheel, f = W.findIndex((n) => n.l.en === "Fleet");
      if (f < 0) return null; const m = W[f].s.findIndex((n) => n.l.en.startsWith("Two") || n.l.fr.startsWith("Deux"));
      if (m < 0) return null; const o = W[f].s[m].s.findIndex((n) => n.l.en === "In formation"); return o < 0 ? null : [f, m, o].join("/"); })()`);
    console.log(`  the wheel's « Fleet › Two › In formation »: ${path}`);
    expect(path).not.toBeNull();
    const [f, m] = path!.split("/");
    await crew.click(`.cmd-tile[data-path="${f}"]`);
    await crew.click(`.cmd-tile[data-path="${f}/${m}"]`);
    await shot(a, "n3-crew-roue");
    await crew.click(`.cmd-tile[data-path="${path}"]`);
    await a.waitFor(
      `(() => { const w = __bh.camera.wing.list.find((w) => w.k === ${two}); return w?.role !== "auto" && w?.order?.kind !== "hold"; })()`,
      8000,
    );
    // (Avion › the F-35's infinite fuel switched on)
    await crew.js("__crew.deck.setTab('aircraft')");
    await a.waitFor(crew.w(`!!document.querySelector('.cmd-set[data-key="f35InfiniteFuel"] .cmd-switch')`), 10_000);
    const fuel0 = await a.js<boolean>(`__bh.settings.f35InfiniteFuel`);
    await crew.click(`.cmd-set[data-key="f35InfiniteFuel"] .cmd-switch`);
    await a.waitFor(`__bh.settings.f35InfiniteFuel === ${!fuel0}`, 8000);
    await shot(a, "n4-crew-avion");
    const board = await crew.js<{ ok: boolean; what: string }[]>(
      `__crew.actions.board.slice(0, 4).map((l) => ({ ok: l.ok, what: l.what }))`,
    );
    console.log(`  the crew's journal: ${JSON.stringify(board)}`);
    expect(board.length).toBeGreaterThanOrEqual(3);
    expect(board.every((l) => l.ok)).toBeTrue();
    await a.stepDone(`Deux en attente puis en formation, carburant infini ${fuel0} → ${!fuel0}`);

    await a.step("Crew : incarner le cargo");
    const cargo = await a.js<number>(`__bh.camera.wing.list.find((w) => w.cs === "CARGO 01")?.k ?? -1`);
    await crew.js("__crew.deck.setTab('fleet')");
    await a.waitFor(crew.w(`!!document.querySelector('.cmd-card[data-k="${cargo}"] .cmd-act.primary')`), 10_000);
    await crew.click(`.cmd-card[data-k="${cargo}"] .cmd-act.primary`);
    await a.waitFor(`__bh.fleet.active === "a320"`, 15_000);
    await b.waitFor(`__bh.net.session.flies.get(${sa})?.t === "a320"`, 15_000);
    const flies = await b.js<{ t: string; cs: string | null }>(`__bh.net.session.flies.get(${sa})`);
    const type = await b.js<string | undefined>(`__bh.net.session.typeOf(${sa})`);
    console.log(`  Ben sees Ana fly: ${JSON.stringify(flies)} — her track typed « ${type} »`);
    expect(flies.cs).toBe("CARGO 01");
    await Bun.sleep(1500);
    await shot(a, "n5-ana-cargo");
    await a.stepDone(`Ana aux commandes du ${type}`);
  }, 600_000);
});
