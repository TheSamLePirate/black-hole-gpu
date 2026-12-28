import { beforeAll, describe, expect, test } from "bun:test";
import { type DeckControl, type DeckMesh, parseDeck } from "../src/a320/deck";
import { DeckControls } from "../src/a320/deckctl";
import { condition, partCount, type Props, rigMatrices } from "../src/a320/rig";
import { majorMode, ShuttleDeck } from "../src/shuttle/deck";
import {
  BAY,
  ELSEWHERE,
  LEVER,
  leverNotches,
  type ShuttleDeckGame,
  shuttleCall,
  shuttleChanged,
  shuttleDeckSync,
  shuttleName,
  shuttlePress,
  shuttleTip,
  shuttleWired,
} from "../src/shuttle/deckgame";
import { breakGpc, engage, giveCrt, stepDps } from "../src/shuttle/computers";
import { alignItem } from "../src/controller/startrack";
import { CCTV, cctvKnobs, type CctvSource } from "../src/shuttle/cctv";
import frDeck from "../src/shuttle/fr-deck";
import { flapPercent } from "../src/shuttle/du";
import { HUD_DOWN, hudPoint } from "../src/shuttle/du/hud";
import { edgeOf, IDP, keyOf, litKey, MedsPages, MENUS } from "../src/shuttle/du/pages";
import { at, configure, dpsWorld, freshOrbiter, MOMENTARY, move, power, silence, stepOrbiter, SWITCHES } from "../src/shuttle/systems";
import type { DapButton } from "../src/controller/shuttleprop";
import { type Engines, fullTanks, gaugeOf, newDap, type TankId, type Valves, VALVES, valveOpen } from "../src/shuttle/propulsion";
import { newArm } from "../src/shuttle/armdrive";
import { Sight, type SightMount } from "../src/shuttle/sight";

// The Space Shuttle's flight deck (docs/PLAN-NAVETTE-HELICOPTERES.md, N7–N9): the mesh as built, its rig, every one of its controls
// worked, the ones the game answers, the displays' keys and the computers' keyboards, the head-up display's directions.

const S = "fdm/jsbsim/systems/";
let mesh: DeckMesh;
beforeAll(async () => {
  const gz = await Bun.file(`${import.meta.dir}/../assets/shuttle/shuttle-cockpit.bin`).arrayBuffer();
  const b = Bun.gunzipSync(new Uint8Array(gz));
  mesh = parseDeck(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
});

/** a game that only remembers */
function game() {
  const said: string[] = [];
  const g = {
    down: false,
    ap: false,
    doors: false,
    out: false,
    sb: 0,
    lamp: 1,
    quiet: 0,
    said,
    backed: [] as boolean[],
    gearDown: () => g.down,
    setGear: (d: boolean) => void (g.down = d),
    auto: () => g.ap,
    setAuto: (on: boolean) => void (g.ap = on),
    bay: () => g.doors,
    setBay: (o: boolean) => void (g.doors = o),
    chuteOut: () => g.out,
    chute: () => void (g.out = !g.out),
    brake: () => g.sb,
    setBrake: (v: number) => void (g.sb = v),
    silence: () => void g.quiet++,
    light: () => g.lamp,
    setLight: (v: number) => void (g.lamp = v),
    pages: new MedsPages(),
    // (its propulsion)
    valves: {} as Valves,
    arms: { left: true, right: true },
    engines: "both" as Engines,
    noYaw: false,
    fwd: "off" as "arm" | "dump" | "off",
    d: newDap(),
    m: "inrtl" as "auto" | "inrtl" | "lvlh" | "free",
    pressed: [] as DapButton[],
    tanks: fullTanks(),
    turns: [0, 0, 0] as [number, number, number],
    prop: {
      valve: (id: string) => valveOpen(g.valves, id),
      setValve: (id: string, open: boolean) => void (g.valves[id] = open ? 1 : 0),
      arm: (side: "left" | "right") => g.arms[side],
      setArm: (side: "left" | "right", on: boolean) => void (g.arms[side] = on),
      setEngines: (e: Engines) => void (g.engines = e),
      fwd: (o: "arm" | "dump" | "off") => void (g.fwd = o),
      noYaw: () => g.noYaw,
      setNoYaw: (off: boolean) => void (g.noYaw = off),
      dap: () => g.d,
      mode: () => g.m,
      press: (b: DapButton) => void g.pressed.push(b),
      gauge: (k: TankId) => gaugeOf(g.tanks, g.valves, k),
      turns: () => g.turns,
    },
    // (its systems)
    orbiter: freshOrbiter(),
    fired: [] as number[],
    dumped: 0,
    systems: {
      state: () => g.orbiter,
      power: () => power(g.orbiter, "orbit"),
      set: (id: string, v: number) => void move(g.orbiter, id, v),
      discharge: (b: number) => void g.fired.push(b),
      dump: () => void g.dumped++,
      backup: (on: boolean) => void g.backed.push(on),
      give: (gpc: number, crt: number) => giveCrt(g.orbiter.dps, gpc, crt),
      align: (page: "imu" | "trk", n: number, v?: number) => alignItem(g.orbiter, page, n, v),
      bayAt: () => (g.doors ? 1 : 0),
      burning: () => false,
      locked: () => false,
    },
    // (its climb)
    shut: null as number | null,
    abort: null as "rtls" | "tal" | "ato" | null,
    climb: {
      shut: (k: number) => void (g.shut = k),
      lost: () => (g.shut === null ? [] : [g.shut]),
      abort: (m: "rtls" | "tal" | "ato") => void (g.abort = m),
      mode: () => g.abort,
      separate: (w: "boosters" | "tank") => void g.parted.push(w),
    },
    // (its levers)
    parted: [] as string[],
    lever: null as number | null,
    bf: null as -1 | 0 | 1 | null,
    sensed: null as -1 | 0 | 1 | null,
    refs: 0,
    levers: {
      byHand: () => g.lever !== null,
      at: () => g.lever ?? 1 - g.sb,
      take: (v: number | null) => void (g.lever = v),
      flap: () => g.bf,
      setFlap: (w: -1 | 0 | 1 | null) => void (g.bf = w),
      sense: () => g.sensed ?? 0,
      setSense: (s: -1 | 0 | 1) => void (g.sensed = s),
      attRef: () => void g.refs++,
    },
    // (its arm)
    rms: newArm("berth"),
    asked: [] as [string, number][],
    arm: {
      state: () => g.rms,
      set: (id: string, v: number) => void g.asked.push([id, v]),
      item: (n: number, v?: number) => (g.items.push([n, v]), n === 5 || (n >= 18 && n <= 23) || n === 25),
    },
    items: [] as [number, number | undefined][],
    shows: ["auto", "auto"] as [CctvSource, CctvSource],
    tv: { source: (m: 0 | 1) => g.shows[m], select: (m: 0 | 1, s: CctvSource) => void (g.shows[m] = s) },
    coas: new Sight(),
    looked: null as SightMount | null,
    sight: { state: () => g.coas, look: (m: SightMount) => void (g.looked = m) },
    now: 0,
    clock: () => g.now,
    say: (w: string) => void said.push(w),
  };
  return g satisfies ShuttleDeckGame;
}

/** the deck's controls with a ray that always meets the control asked */
function deck(g: ReturnType<typeof game>) {
  const D = new ShuttleDeck();
  D.load(mesh);
  const at = { object: "" };
  const ctl = new DeckControls(mesh, D.props, {
    ray: () => ({ o: [0, 0, 0], d: [0, 0, 1] }),
    mats: () => null,
    picker: () => ({ pick: () => ({ t: 1, p: [0, 0, 0], object: at.object, mat: 120 }) }) as never,
    call: (c) => shuttleCall(g, D.props, c),
    changed: (p, v) => shuttleChanged(g, p, Number(v)),
    pressed: (c) => shuttlePress(g, D.props, c),
  });
  const click = (object: string) => {
    at.object = object;
    expect(ctl.down(0, 0)).toBe(true);
    ctl.up(true);
  };
  const wheel = (object: string, n: number) => {
    at.object = object;
    ctl.move(0, 0);
    return ctl.wheel(n);
  };
  const of = (object: string) => mesh.controls.find((c) => c.objects.includes(object))!;
  return { D, P: D.props, click, wheel, of, ctl };
}

describe("the Shuttle's flight deck as built", () => {
  test("its mesh: within the A320's size, inside the cabin, eleven displays, its rig in its slots", () => {
    expect(mesh.idx.length / 3).toBeWithin(300_000, 480_000);
    expect(mesh.lo[0]).toBeGreaterThan(-2.6);
    expect(mesh.hi[0]).toBeLessThan(2.6);
    expect(mesh.lo[2]).toBeGreaterThan(10);
    expect(mesh.hi[2]).toBeLessThan(14);
    expect(Object.keys(mesh.screens).sort()).toEqual([...Object.keys(IDP), "TV1", "TV2", "WIN"].sort());
    expect(partCount(mesh)).toBeLessThanOrEqual(1600);
    // (every vertex on a material the deck's shader has, on a part of its rig)
    const mats = new Set<number>();
    for (let i = 0; i < mesh.verts.length; i += 10) {
      mats.add(mesh.verts[i + 6]!);
      if (!(mesh.verts[i + 7]! >= 0 && mesh.verts[i + 7]! < partCount(mesh)))
        throw new Error(`vertex ${i / 10}: part ${mesh.verts[i + 7]}`);
    }
    expect([...mats].sort((a, b) => a - b)).toEqual([120, 121, 124, 125, 126, 127, 130]);
  });

  test("its rig evaluated at the start: finite, its hidden parts out", () => {
    const D = new ShuttleDeck();
    D.load(mesh);
    const P = D.step({ stick: [0, 0], pedals: 0, throttle: 0, gear: 0, mode: 201, mach: 0, q: 0 });
    const M = rigMatrices(mesh, P);
    expect(M.every(Number.isFinite)).toBe(true);
    const shown = mesh.nodes.filter((n) => n.cond && condition(n.cond, P)).length;
    expect(shown).toBeGreaterThan(50);
    expect(shown).toBeLessThan(mesh.nodes.filter((n) => n.cond).length);
  });

  test("the hand controller turns with the stick", () => {
    const D = new ShuttleDeck();
    D.load(mesh);
    const i = { pedals: 0, throttle: 0, gear: 0, mode: 305, mach: 1, q: 1e4 };
    const rest = rigMatrices(mesh, D.step({ ...i, stick: [0, 0] })).slice();
    const aft = rigMatrices(mesh, D.step({ ...i, stick: [1, 0] }));
    expect(aft.some((v, k) => Math.abs(v - rest[k]!) > 0.01)).toBe(true);
  });
});

describe("its controls", () => {
  test("every one works: a click changes its property or does something, stays within its places, comes back round", () => {
    const g = game();
    const { P, click } = deck(g);
    const dead: string[] = [];
    for (const c of mesh.controls) {
      const o = c.objects.find((x) => mesh.controls.find((y) => y.objects.includes(x)) === c);
      if (!o) continue;
      const cyc = c.actions[0]?.bindings.find((b) => b.command === "property-cycle");
      const tog = c.actions[0]?.bindings.find((b) => b.command === "property-toggle");
      if (cyc) {
        const vals = (cyc.value as string[]).map(Number);
        const seen = new Set<number>();
        for (let k = 0; k < vals.length; k++) {
          click(o);
          const v = Number(P[cyc.property!]);
          if (!vals.includes(v)) throw new Error(`${o}: ${v} out of ${vals}`);
          seen.add(v);
        }
        if (seen.size !== vals.length) dead.push(`${o} ${[...seen]} of ${vals}`);
      } else if (tog) {
        const was = Number(P[tog.property!] ?? 0);
        click(o);
        if (Number(P[tog.property!]) === was) dead.push(o);
        click(o);
        if (Number(P[tog.property!]) !== (was ? 1 : 0)) dead.push(`${o} back`);
      } else {
        // (a push-button: in while held, out after)
        const p = c.actions[0]?.bindings.find((b) => b.command === "property-assign")?.property;
        click(o);
        if (p && Number(P[p]) !== 0) dead.push(`${o} left in`);
      }
    }
    expect(dead).toEqual([]);
  });

  test("every tooltip names its control and says where it stands, or that its system is not simulated", () => {
    const { P } = deck(game());
    // (872 controls; the four left are the valves of the orbital engines' extra tanks, which this orbiter does not carry)
    const left = mesh.controls.filter((c) => !shuttleWired(c)).flatMap((c) => c.actions[0]?.bindings[0]?.property ?? "?");
    expect(left.length).toBe(4);
    for (const k of left) expect(k).toMatch(/oms-hardware\/(helium|tank)-kit-oms-valve-[AB]-status$/);
    for (const c of mesh.controls) {
      const tip = shuttleTip(c, P);
      expect(tip.name.length).toBeGreaterThan(0);
      expect(tip.name).not.toMatch(/%/);
      if (!shuttleWired(c)) expect(tip.state.length).toBeGreaterThan(3);
    }
  });

  test("its computers: their talkbacks, the status matrix's lamps, the GPC light, the backup's; its button on each hand controller", () => {
    const g = game();
    const { P, click } = deck(g);
    const X = g.orbiter;
    configure(X, "entry");
    const sync = () => {
      stepDps(X.dps, dpsWorld(X, power(X, "entry")), 1);
      shuttleDeckSync(g, P);
    };
    const on = (re: RegExp) => Object.keys(P).filter((k) => re.test(k) && P[k] === 1);
    sync();
    expect(on(/cam-\d/)).toEqual([]);
    expect([1, 2, 3, 4, 5].map((k) => P[`${S}dps/gpc${k}-bus-talkback`])).toEqual([1, 1, 1, 1, 0]);
    breakGpc(X.dps, 2);
    sync();
    expect(on(/cam-\d/).sort()).toEqual([1, 2, 3, 4].map((i) => `${S}dps/cam/cam-${i}-2`));
    expect(P[`${S}dps/gpc2-mode-talkback`]).toBe(0);
    X.lit = ["gpc-hardware-fault"];
    shuttleDeckSync(g, P);
    expect(P[`${S}cws/gpc-hardware-fault`]).toBe(1);
    expect(P[`${S}dps/bfs/bfc-light-status`]).toBe(0);
    for (const s of ["cmd", "plt"]) click(`seat-${s}-joystick-button`);
    expect(g.backed).toEqual([true, true]);
    click("bfc-engage");
    expect(g.backed).toEqual([true, true, false]);
    sync();
    expect(P[`${S}dps/bfs/disengage-switch`]).toBe(0);
    engage(X.dps, dpsWorld(X, power(X, "entry")));
    sync();
    expect(P[`${S}dps/bfs/bfc-light-status`]).toBe(1);
    expect([1, 2, 3, 4, 5].map((k) => P[`${S}dps/gpc${k}-bus-talkback`])).toEqual([0, 0, 0, 0, 1]);
  });

  test("its systems: every switch of theirs is on the deck and moves the state; the state shows on it; a momentary one springs back", () => {
    const g = game();
    const { P, click } = deck(g);
    shuttleDeckSync(g, P);
    const owner = (prop: string) => mesh.controls.find((c) => c.actions.some((a) => a.bindings.some((b) => b.property === prop)));
    // (two keep FlightGear's own names; the landing system's channel turns by its thumbwheels)
    const own = new Map(Object.entries(ELSEWHERE).map(([p, k]) => [k, p]));
    const lost = Object.keys(SWITCHES).filter(
      (k) =>
        !owner(own.get(k) ?? S + k) &&
        !Object.values(MOMENTARY).includes(k) &&
        !owner(S + k.replace(/mls-channel-set-pos(\d)/, "channel$1-up")),
    );
    expect(lost).toEqual([]);
    for (const [pos, relay] of Object.entries(MOMENTARY)) {
      const c = owner(S + pos);
      if (!c) throw new Error(`${pos}: no lever`);
      const was = at(g.orbiter, relay);
      click(c.objects[0]!);
      expect([relay, at(g.orbiter, relay)]).toEqual([relay, was ? 0 : 1]);
      shuttleDeckSync(g, P);
      expect(P[S + pos]).toBe(0.5);
      expect(P[S + relay]).toBe(was ? 0 : 1);
      click(c.objects[0]!);
      expect(at(g.orbiter, relay)).toBe(was);
      shuttleDeckSync(g, P);
    }
    // (moved elsewhere — the flight engineer, TARS —: on the deck at the next frame)
    move(g.orbiter, "apu/apu[1]/apu-operate", 1);
    shuttleDeckSync(g, P);
    expect(P[`${S}apu/apu[1]/apu-operate`]).toBe(1);
  });

  test("the caution and warning lights: a bus dead, its light, the master alarm's three buttons; ACK hides them once silenced; a bottle", () => {
    const g = game();
    const { P, click } = deck(g);
    move(g.orbiter, "electrical/fc/bus-connector-status", 0);
    stepOrbiter(g.orbiter, { dt: 1, phase: "orbit", h: 3e5, bay: true, effort: 0, engines: [0, 0, 0], faults: [], spend: true });
    shuttleDeckSync(g, P);
    expect(P[`${S}cws/main-bus-undervolt`]).toBe(1);
    expect(P[`${S}cws/hyd-press`]).toBe(0);
    for (const k of ["cdr", "plt", "aft"]) expect(P[`${S}cws/master-alarm-${k}-on`]).toBe(1);
    expect(Number(P[`${S}electrical/bus/voltage`])).toBe(0);
    click("button_master-alarm_cmd");
    expect(g.quiet).toBe(1);
    silence(g.orbiter);
    shuttleDeckSync(g, P);
    expect(P[`${S}cws/master-alarm-cdr-on`]).toBe(0);
    expect(P[`${S}cws/main-bus-undervolt`]).toBe(1);
    move(g.orbiter, "cws/cw-mode", -1);
    shuttleDeckSync(g, P);
    expect(P[`${S}cws/main-bus-undervolt`]).toBe(0);
    click("avbay-2-discharge");
    expect(g.fired).toEqual([2]);
    // (a computer display's « MAJ FUNC »: the systems' pages)
    click("crt1-maj-func");
    expect(g.pages.dps[0]!.page).toBe("sm");
  });

  test("the optical sight: brought to the mount whose switch is on, its cable plugged there; a click on it, its light, its filter", () => {
    const g = game();
    const { P, click } = deck(g);
    const sync = () => (
      shuttleDeckSync(g, P),
      [P["sim/config/shuttle/show-coas-for"], P["sim/config/shuttle/show-coas-aft"], P["kerr/coas-fwd"], P["kerr/coas-aft"]]
    );
    expect(sync()).toEqual([1, 0, 0, 0]);
    click("coas-pwr-aft");
    expect(sync()).toEqual([0, 1, 0, 1]);
    // (the other mount's switch brings it back; the empty mount's, put off, does nothing to it)
    click("coas-pwr-for");
    expect(sync()).toEqual([1, 0, 1, 0]);
    expect(P[`${S}electrical/hud/coas-pwr-aft-switch`]).toBe(0);
    g.coas.set("aft", false);
    expect(g.coas.on).toBe(true);
    for (let i = 0; i < 4; i++) click("coas-light-decrease");
    expect(sync()[2]).toBeCloseTo(0.25 + 0.75 * 0.6, 9);
    expect(P[`${S}light/hud-dim-coas-out`]).toBeCloseTo(1.4, 9);
    for (let i = 0; i < 20; i++) click("coas-light-decrease");
    expect(g.coas.bright).toBe(0);
    click("coas-light-increase");
    expect(g.coas.bright).toBe(0.1);
    click("coasglassfor");
    sync();
    expect([g.coas.filter, P["kerr/coas-filter"]]).toEqual([true, 1]);
    click("coasfor");
    expect(g.looked).toBe("fwd");
    click("coasaft");
    expect(g.looked).toBe("aft");
    click("coas-pwr-for");
    expect(sync()).toEqual([1, 0, 0, 0]);
    // (no power, no light)
    g.coas.set("aft", true);
    expect(g.coas.lit(false)).toEqual([0, 0]);
  });

  test("the gear: refused unarmed, down once armed; shown by the game's own", () => {
    const g = game();
    const { P, click } = deck(g);
    click("button_landing_gear_down_cmd");
    expect(g.down).toBe(false);
    expect(g.said.length).toBe(1);
    click("button_landing_gear_arm_plt");
    click("button_landing_gear_down_cmd");
    expect(g.down).toBe(true);
    shuttleDeckSync(g, P);
    expect(P[`${S}landing/gear-down-command`]).toBe(1);
    // (placed in orbit from its runway: stowed, and no longer armed — the button refused again)
    g.down = false;
    shuttleDeckSync(g, P);
    click("button_landing_gear_down_cmd");
    expect(g.down).toBe(false);
    expect(g.said.length).toBe(2);
  });

  test("the launch: ABORT MODE's place then PRESS TO ABORT; an engine's shutdown button, its red light; an abort begun elsewhere on the knob", () => {
    const g = game();
    const { P, click, wheel } = deck(g);
    const knob = `${S}abort/abort-mode-switch`;
    shuttleDeckSync(g, P);
    expect(P[`${S}abort/abort-mode`]).toBe(0);
    click("abort_cmd");
    expect(g.abort).toBeNull();
    expect(g.said.length).toBe(1);
    const at = new Map<number, string>();
    // (from its lowest place, up)
    for (const d of [1, -1, -1, -1]) {
      wheel("abort-mode-switch", d);
      g.abort = null;
      click("abort_cmd");
      if (g.abort) at.set(Number(P[knob]), g.abort);
    }
    expect([...at].sort((a, b) => a[0] - b[0])).toEqual([
      [-1, "rtls"],
      [1, "ato"],
      [2, "tal"],
    ]);
    g.abort = "tal";
    P[knob] = 0;
    shuttleDeckSync(g, P);
    expect(P[knob]).toBe(2);
    expect(P[`${S}abort/abort-mode`]).toBeGreaterThan(1);
    // (upper, left, right — FlightGear numbers them left, right, upper)
    for (const [b, k, run] of [
      ["center", 0, "engine[2]"],
      ["left", 1, "engine"],
      ["right", 2, "engine[1]"],
    ] as const) {
      click(`button_main_eng_sd_${b}`);
      expect(g.shut).toBe(k);
      shuttleDeckSync(g, P);
      expect(["engine[2]", "engine", "engine[1]"].filter((e) => P[`${S}mps/${e}/run-cmd`] === 0)).toEqual([run]);
    }
  });

  test("the chute: armed, out, let go; the bay by its three places; the autopilot by AUTO and CSS; the speed brake", () => {
    const g = game();
    const { P, click, wheel } = deck(g);
    click("button_chute_dpy_cmd");
    expect(g.out).toBe(false);
    click("button_chute_arm_cmd");
    click("button_chute_dpy_cmd");
    expect(g.out).toBe(true);
    click("button_chute_jett_cmd");
    expect(g.out).toBe(false);
    wheel("pb-door-auto", -1);
    expect(g.doors).toBe(true);
    shuttleDeckSync(g, P);
    expect(P[BAY]).toBe(1);
    wheel("pb-door-auto", 1);
    expect(g.doors).toBe(true);
    wheel("pb-door-auto", 1);
    expect(g.doors).toBe(false);
    click("button_pitch_auto_plt");
    expect(g.ap).toBe(true);
    click("button_pitch_auto_plt");
    expect(g.ap).toBe(true);
    click("button_roll-yaw_css_cmd");
    expect(g.ap).toBe(false);
    // (« SPD BK/THROT »: taken by hand where it stands, given back)
    click("button_sb_cmd");
    expect(g.lever).toBe(1);
    click("button_sb_cmd");
    expect(g.lever).toBeNull();
  });

  test("the levers: a notch takes it, the takeover button gives it back; the flap; the separations; SENSE, ATT REF, the thumbwheels", () => {
    leverNotches(mesh.controls);
    const g = game();
    const { P, click, wheel } = deck(g);
    shuttleDeckSync(g, P);
    expect([P[LEVER], P[`${S}ap/automatic-sb-control`]]).toEqual([1, 1]);
    wheel("man-sb-thrust-cmd", 1);
    expect(g.lever).toBeCloseTo(0.9, 6);
    shuttleDeckSync(g, P);
    expect([P[LEVER], P[`${S}ap/automatic-sb-control`], P["controls/shuttle/man-sb-thrust-select"]]).toEqual([0.9, 0, 1]);
    wheel("man-sb-thrust-cmd", 1);
    expect(g.lever).toBeCloseTo(0.8, 6);
    click("button_sb_plt");
    expect(g.lever).toBeNull();

    click("button_bf_cmd");
    expect(g.bf).toBe(0);
    shuttleDeckSync(g, P);
    wheel("bodyflap", -1);
    expect(g.bf).toBe(1);
    shuttleDeckSync(g, P);
    expect([P[`${S}fcs/bodyflap-manual-switch`], P["controls/shuttle/button_bf_mode"]]).toEqual([1, 1]);
    click("button_bf_plt");
    expect(g.bf).toBeNull();

    click("button_srb_sep");
    click("button_et_sep");
    expect(g.parted).toEqual(["boosters", "tank"]);
    click("srb-sep");
    expect(at(g.orbiter, "sep/srb-mode")).toBe(1);
    shuttleDeckSync(g, P);
    expect(P["controls/shuttle/srb-separation-mode"]).toBe(1);

    wheel("sense", 1);
    expect(g.sensed).toBe(-1);
    click("f6-att-ref");
    click("a6-att-ref");
    expect(g.refs).toBe(2);

    click("channel3-set-up");
    expect(at(g.orbiter, "navigation/mls-channel-set-pos3")).toBe(9);
    shuttleDeckSync(g, P);
    click("channel3-set-up");
    expect(at(g.orbiter, "navigation/mls-channel-set-pos3")).toBe(0);
    shuttleDeckSync(g, P);
    click("channel1-set-dn");
    expect(at(g.orbiter, "navigation/mls-channel-set-pos1")).toBe(9);
  });

  test("the head-up display: DCLT springs back to NORM, one level more each time, then all of it again", () => {
    const g = game();
    const { P } = deck(g);
    const mode = `${S}hud/mode-switch-cdr`;
    for (const level of [1, 2, 3, 0]) {
      P[mode] = 0;
      shuttleDeckSync(g, P);
      expect([P[mode], P["kerr/hud-declutter-cdr"]]).toEqual([1, level]);
    }
  });
});

describe("its propulsion's panels", () => {
  test("every valve has its switch: worked, it is the game's; shut by the game, its switch shows it", () => {
    const g = game();
    const { P, click } = deck(g);
    shuttleDeckSync(g, P);
    for (const id of VALVES) {
      const prop = `${S}${id.replace("/", "-hardware/")}-status`;
      const c = mesh.controls.find((x) => x.actions.some((a) => a.bindings.some((b) => b.property === prop)));
      if (!c) throw new Error(`no switch for ${id}`);
      expect(shuttleWired(c)).toBe(true);
      const was = valveOpen(g.valves, id);
      expect(P[prop]).toBe(was ? 1 : 0);
      click(c.objects[0]!);
      expect(valveOpen(g.valves, id)).toBe(!was);
      g.valves[id] = was ? 1 : 0;
      shuttleDeckSync(g, P);
      expect(P[prop]).toBe(was ? 1 : 0);
    }
  });

  test("the engines' arming, the entry's yaw jets, the orbital autopilot's twenty-four buttons, on both panels, their lamps", () => {
    const g = game();
    const { D, P, click } = deck(g);
    D.sync = (p) => shuttleDeckSync(g, p);
    const at = (mode: number) => D.step({ stick: [0, 0], pedals: 0, throttle: 0, gear: 0, mode, mach: 0, q: 0 });
    at(201);
    // (ARM/PRESS as the crew has it, ARM, OFF: the first two armed, each kept where it is put)
    for (const [place, on] of [
      [1, true],
      [2, true],
      [0, false],
      [1, true],
    ] as const) {
      at(201);
      expect(P[`${S}oms-hardware/engine-left-arm-cmd`]).toBe(place);
      expect(g.arms).toEqual({ left: on, right: true });
      click("oms-eng-left");
    }
    click("entry-mode");
    expect(g.noYaw).toBe(false);
    click("entry-mode");
    expect(g.noYaw).toBe(true);
    const want: DapButton[] = [
      ...(["auto", "inrtl", "lvlh", "free", "a", "b", "normz", "lowz", "highz"] as const),
      ...(["x", "y", "z"] as const).flatMap((k) => [`${k}-norm`, `${k}-pulse`] as const),
      ...(["pri", "alt", "vern"] as const),
      ...(["roll", "pitch", "yaw"] as const).flatMap((k) => [`${k}-disc`, `${k}-pulse`] as const),
    ];
    for (const end of ["", ".001"]) {
      g.pressed.length = 0;
      for (const o of ["od-control-auto", "od-control-inrtl", "od-control-lvlh", "od-control-free", "od-control-select-a"])
        click(`button-cmd-${o}${end}`);
      for (const o of ["od-control-select-b", "mm-xblank", "mm-lowz", "mm-highz"]) click(`button-cmd-${o}${end}`);
      for (const k of ["x", "y", "z"]) for (const m of ["norm", "pulse"]) click(`button-cmd-mm-${k}-${m}${end}`);
      for (const m of ["pri", "alt", "vern"]) click(`button-cmd-mm-${m}${end}`);
      for (const k of ["roll", "pitch", "yaw"]) for (const m of ["dr", "pulse"]) click(`button-cmd-mm-${k}-${m}${end}`);
      expect(g.pressed).toEqual(want);
    }
    const lit = () =>
      Object.keys(P)
        .filter((k) => k.includes("orbital-dap") && Number(P[k]) > 0)
        .map((k) => k.split("/").at(-1)!)
        .sort();
    at(201);
    expect(lit()).toEqual(
      [
        "dap-a-select",
        "orbital-dap-inertial",
        "pri-select",
        ...["p", "r", "y"].map((k) => `rot-${k}-disc`),
        ...["x", "y", "z"].map((k) => `trans-${k}-norm`),
      ].sort(),
    );
    Object.assign(g.d, { set: "B", jets: "vern", z: "low", rot: ["disc", "pulse", "disc"], trans: ["pulse", "norm", "norm"] });
    g.m = "free";
    at(201);
    expect(lit()).toEqual(
      [
        "dap-b-select",
        "orbital-dap-free",
        "vrn-select",
        "zlow-select",
        "rot-p-disc",
        "rot-y-pulse",
        "rot-r-disc",
        "trans-x-pulse",
        "trans-y-norm",
        "trans-z-norm",
      ].sort(),
    );
    // (in the entry, another autopilot: these lamps out)
    at(304);
    expect(lit()).toEqual([]);
  });

  test("the arm's panel (A8): each switch asked of it, its talkbacks where it stands, its drive selected then executed", () => {
    const g = game();
    const { P, click, wheel, of } = deck(g);
    const A = g.rms;
    shuttleDeckSync(g, P);
    const R = `${S}rms/`;
    expect([
      P[`${R}mpm-latch-pos`],
      P[`${R}mpm-deploy-pos`],
      P[`${R}ready-to-latch`],
      P[`${R}shoulder-brace-pos`],
      P[`${R}retention-latch-1-pos`],
    ]).toEqual([1, 0, 1, 0, 0]);
    for (const [object, id] of [
      ["rms-pwr", "rms-power-switch"],
      ["shldr-brace-rel", "shoulder-brace-release-switch"],
      ["rms-pos", "mpm-deploy-switch"],
      ["rms-res", "mpm-release-switch"],
      ["rms-brakes", "rms-brake-switch"],
      ["rms-safing", "rms-save-switch"],
      ["joint-sel-mode", "joint-sel-mode"],
      ["direct-drive", "direct-drive-switch"],
      ["auto-seq", "auto-switch"],
      ["pl-ret-latch1", "retention-release-1-switch"],
    ] as const) {
      expect([object, shuttleWired(of(object))]).toEqual([object, true]);
      g.asked = [];
      if (!wheel(object, 1) || !g.asked.length) wheel(object, -1);
      expect([object, g.asked.at(-1)?.[0]]).toEqual([object, id]);
    }
    // (its drive: the knob turned, nothing yet; EXECUTE — its lamp, the arm told)
    P[`${R}drive-selection-switch`] = 3;
    g.asked = [];
    click("drive-sel-exe");
    expect(g.asked.filter(([k]) => k === "drive")).toEqual([["drive", 3]]);
    expect(P[`${R}drive-selection-actual`]).toBe(3);
    // (out, unlatched, stopped by something: as its state has it)
    Object.assign(A, {
      power: true,
      brace: true,
      out: 0.5,
      outWant: 1,
      cradle: 1,
      cradleWant: 1,
      brakes: false,
      stop: "cabin",
      q: [0, 25, -25, 5, 0, 0],
      latch: 0,
      latchWant: 0,
      load: "arm",
    });
    shuttleDeckSync(g, P);
    expect([
      Math.abs(Number(P[`${R}rms-power-switch`])),
      P[`${R}mpm-deploy-pos`],
      P[`${R}mpm-latch-pos`],
      P[`${R}mpm-release-switch`],
      P[`${R}rms-brake-switch`],
      P[`${R}soft-stop`],
      P[`${R}ready-to-latch`],
    ]).toEqual([1, 0.5, 0, 0, 0, 1, 0]);
    expect([P[`${R}retention-latch-2-pos`], P[`${R}retention-release-2-switch`], P[`${R}payload-ready-to-latch`]]).toEqual([1, 1, 0]);
  });

  test("the gauges and the caution lights: helium, propellant, the orbital engines'; a tank low, a helium valve shut", () => {
    const g = game();
    const { P, click } = deck(g);
    const press = (k: string) => Number(P[`${S}oms-hardware/gauges/display-press-${k}`]);
    shuttleDeckSync(g, P);
    expect(press("left-oxid")).toBeCloseTo(360, 0);
    click("pressure-selector");
    shuttleDeckSync(g, P);
    expect(press("fwd-fuel")).toBeCloseTo(250, 0);
    click("pressure-selector");
    shuttleDeckSync(g, P);
    expect([press("fwd-fuel"), press("right-fuel")]).toEqual([0, 250]);
    expect(P[`${S}cws/left-rcs`]).toBe(0);
    g.tanks.kg.rcsL = 80;
    g.valves["oms/helium-right-oms-valve-A"] = g.valves["oms/helium-right-oms-valve-B"] = 0;
    g.tanks.gas.omsR = 0;
    shuttleDeckSync(g, P);
    expect(["fwd-rcs", "left-rcs", "right-rcs", "left-oms", "right-oms"].map((k) => P[`${S}cws/${k}`])).toEqual([0, 1, 0, 0, 1]);
  });

  test("the « RCS COMMAND » lights: each turn its own, in the vacuum; the yaw's from the ground up to Mach 1", () => {
    const g = game();
    const { P } = deck(g);
    const lit = () =>
      [
        ...new Set(
          mesh.nodes
            .filter((n) => n.cond && /^indicator_light_rcs_.*_cmd$/.test(n.objects?.[0] ?? "") && condition(n.cond, P))
            .map((n) => n.objects![0]!.replace(/^indicator_light_rcs_|_cmd$/g, "")),
        ),
      ].sort();
    P["fdm/jsbsim/aero/qbar-psf"] = P["fdm/jsbsim/velocities/mach"] = 0;
    for (const [turns, want] of [
      [[0, 0, 0], []],
      [[1, 0, 0], ["pitch_u"]],
      [[-1, 0, 0], ["pitch_d"]],
      [[0, 0.5, 0], ["yaw_r"]],
      [[0, -0.5, 0], ["yaw_l"]],
      [[0, 0, 1], ["roll_l"]],
      [
        [0.2, 0, -1],
        ["pitch_u", "roll_r"],
      ],
    ] as [[number, number, number], string[]][]) {
      g.turns = turns;
      shuttleDeckSync(g, P);
      expect(lit()).toEqual(want);
    }
  });

  test("ITEM n EXEC: the deorbit's engines, the pointing's start and cancel; elsewhere an illegal entry", () => {
    const g = game();
    const { P } = deck(g);
    const item = (mode: number, n: string) => {
      P[`${S}dps/major-mode`] = mode;
      shuttleDeckSync(g, P);
      for (const k of ["ITEM", ...n, "EXEC"]) g.pages.key(1, k);
      return g.pages.dps[0]!;
    };
    for (const [n, e] of [
      ["2", "left"],
      ["3", "right"],
      ["4", "rcs"],
      ["1", "both"],
    ] as const) {
      expect(item(301, n)).toEqual({ page: "main", pad: "", message: "" });
      expect(g.engines).toBe(e);
    }
    // (the forward module emptied: armed, begun, stopped — the deorbit's page alone)
    for (const [n, o] of [
      ["35", "arm"],
      ["36", "dump"],
      ["37", "off"],
    ] as const) {
      expect(item(303, n).message).toBe("");
      expect(g.fwd).toBe(o);
    }
    expect(item(201, "36").message).toBe("ILLEGAL ENTRY");
    expect(item(301, "9").message).toBe("ILLEGAL ENTRY");
    expect(item(201, "18").message).toBe("");
    expect(item(201, "21").message).toBe("");
    expect(g.pressed).toEqual(["auto", "inrtl"]);
    expect(item(304, "1").message).toBe("ILLEGAL ENTRY");
    for (const k of ["SPEC", "2", "3", "PRO"]) g.pages.key(1, k);
    expect(g.pages.dps[0]!.page).toBe("rcs");
    expect(item(301, "2").message).toBe("ILLEGAL ENTRY");
    expect(g.engines).toBe("both");
  });
});

describe("its displays", () => {
  test("the edge keys: up to the main menu, down to every page, the page's key lit", () => {
    const m = new MedsPages();
    for (const name of Object.keys(m.mdu)) {
      while (m.mdu[name]!.menu !== "main") expect(m.edge(name, 1)).toBe(true);
      expect(m.edge(name, 1)).toBe(false);
      expect(m.edge(name, 3)).toBe(true);
      for (const [k, show] of [
        [2, "oms"],
        [3, "hyd"],
        [4, "spi"],
      ] as const) {
        expect(m.edge(name, k)).toBe(true);
        expect(m.mdu[name]!.show).toBe(show);
        expect(litKey(m.mdu[name]!)).toBe(k - 1);
        expect(MENUS[m.mdu[name]!.menu].keys[k - 1]).not.toBe("");
      }
      // (a key without a label does nothing)
      expect(m.edge(name, 6)).toBe(false);
    }
    expect(m.edge("X9", 2)).toBe(false);
  });

  test("the on-board computer from the main menu of every display: started, its orders, its picture", () => {
    const m = new MedsPages();
    const asked: string[] = [];
    m.obc = (w) => void asked.push(w);
    for (const name of Object.keys(m.mdu)) {
      m.edge(name, 1);
      expect(m.edge(name, 5)).toBe(true);
      expect([m.mdu[name]!.show, MENUS.main.keys[4]]).toEqual(["obc", "OBC|LINUX"]);
      expect([m.edge(name, 2), m.edge(name, 3), m.edge(name, 4)]).toEqual([true, true, false]);
      expect(asked.splice(0)).toEqual(["boot", "tui", "fb"]);
      expect(m.edge(name, 1)).toBe(true);
      expect([m.edge(name, 2), m.mdu[name]!.show, asked.length]).toEqual([true, "pfd", 0]);
    }
  });

  test("the keyboards: SPEC 50 PRO, SPEC 78 PRO, RESUME; what is not known refused; the pad bounded", () => {
    const m = new MedsPages();
    const type = (idp: number, ...k: string[]) => k.forEach((x) => m.key(idp, x));
    type(1, "SPEC", "5", "0");
    expect(m.dps[0]!.pad).toBe("SPEC 50");
    type(1, "PRO");
    expect(m.dps[0]).toEqual({ page: "horiz", pad: "", message: "" });
    type(1, "SPEC", "7", "8", "PRO");
    expect(m.dps[0]!.page).toBe("sm");
    type(1, "RESUME");
    expect(m.dps[0]!.page).toBe("main");
    type(1, "OPS", "9", "9", "PRO");
    expect(m.dps[0]!.message).toBe("ILLEGAL ENTRY");
    type(1, "MSG RESET");
    expect(m.dps[0]!.message).toBe("");
    for (let i = 0; i < 100; i++) m.key(2, "7");
    expect(m.dps[1]!.pad.length).toBeLessThanOrEqual(28);
    m.key(9, "1");
  });

  test("every edge key and every key of the mesh is known", () => {
    const edges = mesh.controls.flatMap((c) => c.objects.map(edgeOf)).filter((e) => !!e);
    expect(new Set(edges.map((e) => e.name))).toEqual(new Set(Object.keys(IDP)));
    expect(edges.length).toBe(66);
    const keys = mesh.controls.flatMap((c) => c.objects.map(keyOf)).filter((k) => !!k);
    expect(keys.length).toBe(96);
    expect(new Set(keys.map((k) => k.key)).size).toBe(32);
  });

  test("the left keyboard feeds CRT 1, or 3 as its switch says; the right one 2; the aft one 4", () => {
    const g = game();
    const { click } = deck(g);
    click("key_a");
    click("key_b.001");
    click("key_c.002");
    expect(g.pages.dps.map((d) => d.pad)).toEqual(["A", "B", "", "C"]);
    click("crtl-sel");
    click("key_d");
    expect(g.pages.dps[2]!.pad).toBe("D");
  });

  test("the major mode by the flight's phase; the body flap's percent", () => {
    expect(majorMode({ inAir: false, mach: 0, deorbit: null })).toBe(201);
    const climb = (stage: "pad" | "boosters" | "engines" | "coast", rtls = false) =>
      majorMode({ inAir: true, mach: 5, deorbit: null, climb: stage, rtls });
    expect([climb("pad"), climb("boosters"), climb("engines"), climb("coast")]).toEqual([101, 102, 103, 104]);
    expect([climb("boosters", true), climb("engines", true), climb("coast", true)]).toEqual([102, 601, 602]);
    expect(majorMode({ inAir: true, mach: 4, deorbit: "entry", rtls: true })).toBe(602);
    expect(majorMode({ inAir: true, mach: 2, deorbit: "glide", rtls: true })).toBe(603);
    expect(majorMode({ inAir: false, mach: 0, deorbit: "burn" })).toBe(302);
    expect(majorMode({ inAir: true, mach: 20, deorbit: "entry" })).toBe(304);
    expect(majorMode({ inAir: true, mach: 2.4, deorbit: "glide" })).toBe(305);
    expect(flapPercent(0)).toBeWithin(33, 35.5);
    expect(flapPercent(-1)).toBe(0);
    expect(flapPercent(1)).toBe(100);
  });

  test("the head-up display's directions: ahead, up, right, banked, behind", () => {
    const d = { pitch: 0, roll: 0, heading: 90 };
    expect(hudPoint(d, [1, 0, 0])).toEqual([0, 0]);
    expect(hudPoint(d, [10, 1, 0])![0]).toBeCloseTo(0.1, 6);
    expect(hudPoint(d, [10, 0, 1])![1]).toBeCloseTo(0.1, 6);
    expect(hudPoint(d, [-1, 0, 0])).toBeNull();
    // (nose down 16°: the horizon 16° above the axis; a runway's axis 10° to the right of the nose)
    expect(Math.atan(hudPoint({ ...d, pitch: -16 }, [1, 0, 0])![1]) * 57.29578).toBeCloseTo(16, 4);
    expect(Math.atan(hudPoint(d, [1, 0, 0], 100)![0]) * 57.29578).toBeCloseTo(10, 4);
    // (banked 90° to the right: what is above is at the left)
    const b = hudPoint({ ...d, roll: 90 }, [10, 0, 1])!;
    expect(b[0]).toBeCloseTo(-0.1, 6);
    expect(HUD_DOWN).toBeCloseTo(Math.tan((5 * Math.PI) / 180), 3);
  });
});

describe("its clocks, its counters, its television (N21)", () => {
  test("no blank window left: every glass of a counter, both monitors' on the displays' atlas, each in its own place", () => {
    const quads = new Map<string, { mats: Set<number>; uv: number[][] }>();
    for (let t = 0; t < mesh.triObj.length; t++) {
      const name = mesh.objects[mesh.triObj[t]!]!;
      if (
        !/^(range-elev|rate-azimuth|A[34]-.*(glass|display)|O3-event-time-glass|event-time-glass|pos-att-ind\d-glass|display-qty-\w+)$/.test(
          name,
        )
      )
        continue;
      const q = quads.get(name) ?? { mats: new Set(), uv: [] };
      quads.set(name, q);
      for (let k = 0; k < 3; k++) {
        const i = 10 * mesh.idx[3 * t + k]!;
        q.mats.add(mesh.verts[i + 6]!);
        q.uv.push([mesh.verts[i + 8]! * 4096, mesh.verts[i + 9]! * 4096]);
      }
    }
    expect(quads.size).toBe(14);
    const cells = [...Object.values(mesh.strips), ...["TV1", "TV2"].map((k) => mesh.screens[k]!.map((x) => x * 4096))];
    const seen = new Set<number>();
    for (const [name, q] of quads) {
      expect([name, [...q.mats]]).toEqual([name, [126]]);
      const k = cells.findIndex(([x, y, w, h]) => q.uv.every(([u, v]) => u! >= x! && u! <= x! + w! && v! >= y! && v! <= y! + h!));
      expect([name, k >= 0]).toEqual([name, true]);
      seen.add(k);
    }
    expect(seen.size).toBe(14);
  });
  test("the event timer's levers and switches (panel C2): set, started, stopped, reset", () => {
    const g = game();
    const { D, P, click, wheel } = deck(g);
    const sync = () => shuttleDeckSync(g, D.props);
    const T = g.pages.timer;
    // 05:30
    for (let i = 0; i < 5; i++) click("timer2-set-up"), sync();
    for (let i = 0; i < 3; i++) click("timer3-set-dn"), sync();
    expect([...T.wheels]).toEqual([0, 5, 3, 0]);
    expect(P[`${S}timer/timer-set-pos2`]).toBe(5);
    expect(P[`${S}timer/timer2-up`]).toBe(0);
    // (a notch towards the player: the next place)
    wheel("event-tmr-set", -1);
    expect(T.value(g.now)).toBe(330);
    sync();
    expect(P[`${S}timer/event-tmr-set`]).toBe(1);
    wheel("event-tmr-mode", 1);
    expect(T.mode).toBe("down");
    sync();
    wheel("event-tmr-cntrl", -1);
    expect(T.running).toBe(true);
    g.now = 100;
    expect(T.value(g.now)).toBe(230);
    sync();
    wheel("event-tmr-cntrl", 1);
    sync();
    wheel("event-tmr-cntrl", 1);
    g.now = 200;
    expect([T.running, T.value(g.now)]).toEqual([false, 230]);
    wheel("event-tmr-set", 1);
    expect(T.value(g.now)).toBe(0);
  });
  test("a click on a monitor: its next camera, round; its switches its own", () => {
    const g = game();
    const { D, P, click } = deck(g);
    // (chosen elsewhere — TARS —: on its button)
    g.shows[1] = "C";
    shuttleDeckSync(g, D.props);
    expect(cctvKnobs(P, 1).source).toBe("C");
    g.shows[1] = "auto";
    shuttleDeckSync(g, D.props);
    expect(cctvKnobs(P, 0)).toEqual({ source: "auto", power: true, cross: false, brightness: 0.75, contrast: 0.5 });
    const seen = CCTV.map(() => (click("A3-ctvm1-display"), cctvKnobs(P, 0).source));
    expect(seen).toEqual([...CCTV.slice(1), "auto"]);
    click("A3-ctvm1-sel");
    expect(g.shows).toEqual(["A", "auto"]);
    click("A3-ctvm2-pwr");
    click("A3-ctvm2-funct");
    expect(cctvKnobs(P, 1)).toMatchObject({ source: "auto", power: false, cross: true });
    expect(cctvKnobs(P, 0)).toMatchObject({ power: true, cross: false });
    click("mission-time-mode");
    expect(P["kerr/mission-timer"]).toBe(0);
  });
});

test("every control's name has its French, and no French is left without its control", () => {
  const names = new Set(mesh.controls.filter((c) => c.label && !c.objects.some((o) => edgeOf(o) || keyOf(o))).map(shuttleName));
  expect([...names].filter((n) => !frDeck[n])).toEqual([]);
  expect(Object.keys(frDeck).filter((n) => !names.has(n))).toEqual([]);
});

test("a control's own places are named where FlightGear names them", () => {
  const named = mesh.controls.filter((c: DeckControl) => c.states);
  expect(named.length).toBeGreaterThan(300);
  const P: Props = { [`${S}dps/gpc1-mode-switch`]: 1 };
  const c = mesh.controls.find((x) => x.label?.startsWith("GPC 1 Mode"))!;
  expect(shuttleTip(c, P).state.length).toBeGreaterThan(2);
});
