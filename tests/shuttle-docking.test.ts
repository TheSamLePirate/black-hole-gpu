import { afterEach, expect, test } from "bun:test";
import { CameraController } from "../src/controls";
import { dockContactIn, nominalDockClosing } from "../src/docking-guidance";
import { fleet, fleetStart } from "../src/fleet";
import { advanceFrameClock } from "../src/frameclock";
import { defaultSettings, presets } from "../src/settings";
import { BAY_FLOODS, bayLamps, FLOOD_SWITCHES, LAMPS_MAX, lampLevel, STATION_LAMPS } from "../src/shuttle/baylights";
import { RDV_CAMS, type RdvCamId, rdvCut, rdvPose, type RdvScene } from "../src/shuttle/rdv-cameras";
import { pulseBand, pulsing, RDV, rdvAttitude, rdvStart, rdvStep, roundAngle, roundRadius } from "../src/shuttle/rendezvous";
import { gameTimeOf, issMorning, issOrbit, issStart } from "../src/system/iss";
import { sunInSight } from "../src/system/our-surface";
import { cameraFrame, setHomePose } from "../src/camera";
import { C_MPS, M_METRES, M_SECONDS } from "../src/units";
import { dockedFrame, VESSELS } from "../src/vessels";
import { setSceneTime } from "../src/wormhole";

// The Shuttle's docking to the station (docs/PLAN-NAVETTE-HELICOPTERES.md, N12), flown frame by frame by the controller itself, on its own
// thrusters: under the station, turned over once, round to ahead of it, down the port's axis to the contact at 3 cm/s — and the roll it
// comes in with kept by the latches. Then its lamps, its cameras, one by one.

type V3 = [number, number, number];
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const len = (a: readonly number[]) => Math.hypot(a[0]!, a[1]!, a[2]!);
const SCENE = "Earth: the Space Shuttle docking to the ISS";
afterEach(() => fleetStart(0, "ranger"));

function shuttleByIss(offset: V3, dist = 0) {
  const t0 = gameTimeOf(Date.UTC(2026, 9, 2, 12));
  setSceneTime(t0);
  fleetStart(t0, "shuttle");
  fleet.active = "shuttle";
  const s = { ...defaultSettings(), ...presets[SCENE]!, timeSpeed: 1 / M_SECONDS, autoWarp: true, animate: true };
  const c = new CameraController({} as HTMLCanvasElement, s, () => {}, true);
  const msgs: string[] = [];
  c.onPilotMessage = (m) => msgs.push(m);
  c.time = t0;
  c.setPilot(true);
  c.newFlight();
  const P = issStart(t0, dist, offset, VESSELS.shuttle.ports[0])!;
  const x = [0, 1, 2].map((k) => P.up[(k + 1) % 3]! * P.fwd[(k + 2) % 3]! - P.up[(k + 2) % 3]! * P.fwd[(k + 1) % 3]!) as V3;
  c.flyFrom({ X: P.X, V: P.vel, ax: [x, P.up, P.fwd] });
  c.settleMount();
  c.sync();
  c.pilot.auto = "none";
  const step = (dt: number) => {
    c.flyShip(dt, null as never);
    if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
    c.stepMount(dt);
  };
  /** its autopilot on, to the latches: what it went through, how it came in */
  const dock = (most: number, each?: () => void) => {
    for (let i = 0; i < 5; i++) step(1 / 30);
    c.pilot.setAuto("dock");
    const seen: string[] = [];
    let last = { ...c.dockInfo! };
    let turned = 0,
      k = 0;
    for (; k < 30 * most && !msgs.some((m) => /^Docked to /.test(m)); k++) {
      if (c.dockInfo) last = { ...c.dockInfo };
      step(1 / 30);
      const D = c.dockAuto;
      if (D && D.phase !== seen[seen.length - 1]) seen.push(D.phase);
      turned = Math.max(turned, D?.rdv?.turned ?? 0);
      each?.();
    }
    return { seen, last, turned, wall: k / 30, scene: (c.time - t0) * M_SECONDS, docked: msgs.some((m) => /^Docked to /.test(m)) };
  };
  return { c, s, msgs, step, dock, t0 };
}
const left = () => ["rcsF", "rcsL", "rcsR"].map((k) => fleet.shuttle.kg[k as "rcsF"]);

test("from under the station: turned over, round to the axis, docked at 3 cm/s, its roll kept", () => {
  const f = shuttleByIss([-60, 0, 420]);
  let far = 0,
    offPlane = 0;
  const R = f.dock(700, () => {
    if (f.c.dockAuto?.rdv?.phase === "flip") far = Math.max(far, Math.abs(f.c.dockInfo!.range - RDV.under));
    if (f.c.dockAuto?.rdv?.phase === "round") offPlane = Math.max(offPlane, f.c.dockInfo!.range);
  });
  if (process.env.TRACE) console.log(R, left(), { far, offPlane }, f.msgs);
  expect(R.docked).toBe(true);
  expect(R.seen).toEqual([
    "UNDER THE STATION",
    "PITCH MANEUVER",
    "ROUND TO THE AXIS",
    "APPROACH",
    "WAYPOINT 2 · HOLD",
    "APPROACH",
    "FINAL",
  ]);
  // (a whole turn, on the spot: its drift under 25 m; round the station never nearer than the axis' own start)
  expect(R.turned).toBeCloseTo(2 * Math.PI, 3);
  expect(far).toBeLessThan(25);
  expect(offPlane).toBeLessThan(RDV.under + 15);
  // (the contact as flown: 0.03 to 0.06 m/s, within 6 cm, half a degree)
  expect(R.last.closing).toBeGreaterThan(0.02);
  expect(R.last.closing).toBeLessThan(0.06);
  expect(R.last.lateral).toBeLessThan(0.06);
  expect(R.last.angle).toBeLessThan(0.5);
  // (its thrusters' propellant: half of the nose's left at least — held on a push, it was dry before the axis)
  expect(Math.min(...left())).toBeGreaterThan(540);
  // (the nose to the zenith, held so by the latches: turned by their pull alone)
  const l = fleet.links.find((q) => q.b === "shuttle" || q.a === "shuttle")!;
  expect(l.ax[2]![2]).toBeLessThan(-0.999);
  // (forty minutes of the station's time, nine of the player's)
  expect(R.scene / 60).toBeLessThan(45);
  expect(R.wall / 60).toBeLessThan(10);
}, 420_000);

test("undocked: straight out along the port's axis, its ring clear of the station's, to 30 m", () => {
  const f = shuttleByIss([90, 0, 0]);
  expect(f.dock(500).docked).toBe(true);
  for (let i = 0; i < 60; i++) f.step(1 / 30);
  expect(f.c.keepKey()).toMatch(/backing off 30 m/);
  let aside = 0,
    turned = 0,
    k = 0;
  for (; k < 30 * 200 && !(f.c.dockGeometry()!.range > 28); k++) {
    f.step(1 / 30);
    const g = f.c.dockGeometry()!;
    if (g.range < 6) aside = Math.max(aside, g.lateral);
    turned = Math.max(turned, g.angle);
    if (process.env.TRACE && k % 60 === 0)
      console.log(
        k / 30,
        g.range.toFixed(2),
        g.lateral.toFixed(2),
        g.angle.toFixed(2),
        f.c.pilot.fired.force?.map((x) => x.toFixed(2)),
        f.c.shuttleDapMode(),
      );
  }
  expect(k / 30).toBeLessThan(150);
  expect(aside).toBeLessThan(0.15);
  expect(turned).toBeLessThan(1);
}, 420_000);

test("the whole rendezvous: from its orbit 340 km up to the latches, on its own engines", () => {
  const f = shuttleByIss([0, 0, 0], 100);
  const starts = fleetStart(f.t0, "shuttle");
  fleet.active = "shuttle";
  fleet.activePose = () => f.c.activePoseNow();
  f.c.newFlight();
  f.c.flyFrom(starts.shuttle);
  f.c.sync();
  f.s.target = "iss";
  expect(f.c.rendezvousStart()).toMatch(/Rendezvous.*then docked/);
  expect(f.c.plan.nodes.at(-1)!.then).toBe("dock");
  const seen: string[] = [];
  let k = 0;
  for (; k < 30 * 900 && !f.c.docked; k++) {
    f.step(1 / 30);
    const p = f.c.dockAuto?.phase;
    if (p && p !== seen[seen.length - 1]) seen.push(p);
  }
  if (process.env.TRACE) console.log(k / 30, seen, fleet.shuttle.kg, f.msgs);
  expect(f.c.docked).toBe(true);
  expect(seen).toContain("PITCH MANEUVER");
  expect(fleet.links.some((l) => l.a === "iss" && l.pa === 0)).toBe(true);
  // (its orbital engines did the way, its thrusters the end: some left of each)
  expect(fleet.shuttle.kg.omsL).toBeLessThan(5200);
  expect(fleet.shuttle.kg.omsL).toBeGreaterThan(4000);
  expect(Math.min(...left())).toBeGreaterThan(300);
}, 420_000);

test("on its way round, what the panel and the axis' own laws read of it: its step's time, its warp, what it asks", () => {
  const f = shuttleByIss([0, 0, 186]);
  let n = 0,
    after = 0;
  f.dock(60, () => {
    const D = f.c.dockAuto!;
    if (!D.rdv || D.rdv.phase === "axis") return;
    // (nothing left of an axis flown before)
    if (n++) {
      expect([D.corridor, D.final, D.warpStep]).toEqual([false, false, undefined]);
      expect(D.set).toBe(f.s.timeSpeed);
      const now = f.c.ourNav(cameraFrame(f.s))!.t;
      expect((now - D.rdv.t) * M_SECONDS).toBeLessThan(1);
      expect((now - D.warpT!) * M_SECONDS).toBeLessThan(1);
      expect(Math.abs(D.askedClosing!)).toBeLessThan(2);
      if (D.rdv.phase !== "join") expect(D.blocked).toBe(false);
    }
    if (D.rdv.phase !== "join") (D.blocked = true), after++;
    D.corridor = D.final = true;
    D.warpStep = 3;
    D.askedClosing = D.set = Number.NaN;
    D.warpT = -1e9;
  });
  expect(n).toBeGreaterThan(100);
  expect(after).toBeGreaterThan(10);
});

test("begun over the station: round it, never through, then on as from under it", () => {
  const f = shuttleByIss([-190, 40, -230]);
  // (its hull is the page's: here a ball of sixty metres round its middle, asked as the hull is — the way from the ring to the goal)
  let asked = 0;
  f.c.targetBlocks = (_k, p, q, _t, g) => {
    asked++;
    const to = q.map((x, i) => (x - p[i]!) * M_METRES),
      me = g.tgt.X.map((x, i) => (x - p[i]!) * M_METRES);
    const k = Math.min(Math.max(dot(me, to) / dot(to, to), 0), 1);
    return len(me.map((x, i) => x - k * to[i]!)) < 60;
  };
  let near = Infinity,
    round = false,
    frames = 0;
  const R = f.dock(900, () => {
    advanceFrameClock(1000 / 30);
    const D = f.c.dockAuto,
      g = f.c.dockInfo;
    if (!g || D?.rdv?.phase !== "join") return expect(D?.rdv ? D.blocked : false).toBeFalsy();
    frames++;
    round ||= !!D.blocked;
    near = Math.min(near, len(g.ring.map((x, i) => (x - g.tgt.X[i]!) * M_METRES)));
  });
  if (process.env.TRACE) console.log({ near, round, asked, frames, wall: R.wall, seen: R.seen });
  expect(round).toBe(true);
  expect(near).toBeGreaterThan(60);
  // (looked at four times a second, not at each frame)
  expect(asked).toBeLessThan(frames / 6);
  expect(R.docked).toBe(true);
  expect(R.seen.slice(0, 2)).toEqual(["UNDER THE STATION", "PITCH MANEUVER"]);
}, 420_000);

test("begun on the axis, sixty metres out: straight in, no thruster towards the station", () => {
  const f = shuttleByIss([0, 0, 0], 60);
  const R = f.dock(400);
  expect(R.docked).toBe(true);
  expect(R.seen).not.toContain("PITCH MANEUVER");
  expect(R.seen).not.toContain("UNDER THE STATION");
  expect(f.c.shuttleProp.dap.z).toBe("low");
  // (the autopilot let go here, its attitude would turn with the station)
  expect(f.c.shuttleProp.dap.lvlh).toBe(true);
  expect(R.last.closing).toBeLessThan(0.06);
  // (its bay was shut: opened first, said)
  expect(f.c.shuttleBay).toBe(true);
  expect(f.msgs.some((m) => /^Payload bay doors: opening/.test(m))).toBe(true);
  // (let go: pushed off by its springs, down its own axis)
  f.c.undock();
  for (let i = 0; i < 60; i++) f.step(1 / 30);
  expect(f.c.docked).toBe(false);
  expect(f.c.dockInfo!.closing).toBeLessThan(-0.03);
}, 420_000);

test("by hand from the aft station: its translation keys, the way the eye looks, to the latches", () => {
  const f = shuttleByIss([0.6, -0.5, 0], 12);
  const { c, s } = f;
  for (let k = 0; k < 30; k++) f.step(1 / 30);
  c.shuttleBaySet(true);
  s.shipMount = "cabin";
  c.viewReset();
  // (its autopilot's LVLH hold: it turns with the orbit, as the station does)
  c.shuttleDap("lvlh");
  for (let k = 0; k < 30 * 5; k++) f.step(1 / 30);
  expect(Math.abs(s.shipLookYaw)).toBe(180);
  // (to the aft station and its hold on: the craft not turned by the change of view)
  expect(c.dockInfo!.angle).toBeLessThan(0.3);
  const codes = (c as unknown as { codes: Set<string> }).codes;
  // (each key pushes the way it says, seen from there: facing the tail, right is the craft's own left; its walk's keys do not push)
  const push = (code: string) => {
    codes.add(code);
    const i = (c as unknown as { pilotInput(p: null): { tx: number; ty: number; tz: number; pitch: number } }).pilotInput(null);
    codes.clear();
    return [i.tx, i.ty, i.tz, i.pitch].map((x) => x + 0);
  };
  expect(push("KeyL")).toEqual([-1, 0, 0, 0]);
  expect(push("KeyK")).toEqual([0, 1, 0, 0]);
  expect(push("KeyH")).toEqual([0, 0, -1, 0]);
  expect(push("KeyW")).toEqual([0, 0, 0, 0]);
  s.shipLookYaw = 0;
  expect(push("KeyL")).toEqual([1, 0, 0, 0]);
  s.shipLookYaw = 180;
  // a crew's hand: a tap when the drift is off what is wanted, then wait — one key at a time, on what the docking panel and REL NAV show
  let last = { ...c.dockInfo! };
  const taps: Record<string, number> = {};
  for (let k = 0; k < 30 * 600 && !c.docked; k++) {
    const g = c.dockInfo!;
    if (g) {
      last = { ...g };
      // the ring from the port and its velocity, in the craft's own axes: x left, y its top (the port's way), z its nose
      const on = (v: readonly number[]) => [0, 1, 2].map((q) => dot(v, g.sh[q]!));
      const off = on(g.ring.map((x, q) => (x - g.c[q]!) * M_METRES)),
        v = on(g.vrel);
      const want = [-0.06 * off[0]!, nominalDockClosing(g.along, "shuttle"), -0.06 * off[2]!];
      const err = want.map((w, q) => w - v[q]!);
      codes.clear();
      const q = [0, 1, 2].sort((a, b) => Math.abs(err[b]!) - Math.abs(err[a]!))[0]!;
      if (k % 6 === 0 && Math.abs(err[q]!) > 0.008) {
        const key = [err[0]! > 0 ? "KeyL" : "KeyJ", err[1]! > 0 ? "KeyK" : "KeyI", err[2]! > 0 ? "KeyN" : "KeyH"][q]!;
        codes.add(key);
        taps[key] = (taps[key] ?? 0) + 1;
      }
    }
    f.step(1 / 30);
  }
  if (process.env.TRACE) console.log(taps, last, left(), f.msgs);
  expect(c.docked).toBe(true);
  expect(last.closing).toBeLessThan(0.08);
  expect(last.lateral).toBeLessThan(0.15);
  expect(last.angle).toBeLessThan(0.5);
  expect(Math.min(...left())).toBeGreaterThan(900);
}, 420_000);

test("nothing latches through shut doors: it bounces, and says why", () => {
  const f = shuttleByIss([0, 0, 0], 0.4);
  f.step(1 / 30);
  f.c.shuttleBay = false;
  // (drifting in by hand)
  f.c.undocking = false;
  const g = f.c.dockInfo!;
  const s = f.c.s;
  setHomePose(s, g.X, g.sh[2], g.sh[1], [0, 1, 2].map((k) => g.tgt!.V[k]! - (0.05 * g.a[k]!) / C_MPS) as V3);
  f.c.sync();
  for (let k = 0; k < 30 * 30 && !f.msgs.some((m) => /Bounced/.test(m)); k++) f.step(1 / 30);
  expect(f.c.docked).toBe(false);
  expect(f.msgs.find((m) => /Bounced/.test(m))).toMatch(/doors are shut/);
}, 420_000);

test("the latches keep the roll it comes with: a port on its back, its nose's way", () => {
  const host = { name: "", centre: [0, 0, 0] as V3, axis: [1, 0, 0] as V3 };
  for (const a of [0, 40, 130, 260]) {
    const r = (a * Math.PI) / 180;
    const nose: V3 = [0, Math.sin(r), -Math.cos(r)];
    const F = dockedFrame(VESSELS.shuttle.ports[0]!, host, nose);
    expect(dot(F.ax[1], host.axis)).toBeCloseTo(-1, 9);
    expect(dot(F.ax[2], nose)).toBeCloseTo(1, 9);
  }
});

test("the way in: straight from the axis, by the whole way from elsewhere; its attitude, its circle", () => {
  expect(rdvStart([100, 0, 5])).toBeNull();
  expect(rdvStart([300, 10, 20])).toBeNull();
  expect(rdvStart([0, 0, 120])).toBeNull();
  expect(rdvStart([-60, 0, 420])).toEqual({ phase: "join", turned: 0 });
  expect(rdvStart([-500, 100, 0])).toEqual({ phase: "join", turned: 0 });
  expect(roundAngle([0, 0, 183])).toBe(0);
  expect(roundAngle([110, 0, 0])).toBeCloseTo(Math.PI / 2, 9);
  expect(roundRadius(0)).toBe(RDV.under);
  expect(roundRadius(Math.PI / 2)).toBe(RDV.ahead);
  expect(roundRadius(Math.PI / 4)).toBeCloseTo((RDV.under + RDV.ahead) / 2, 6);
  // (under: the bay up, the nose ahead; ahead: the bay back, the nose up; half over: the belly up)
  const at = (th: number, flip = 0) => rdvAttitude(th, flip);
  expect(at(0).nose.map((x) => Math.round(x) + 0)).toEqual([1, 0, 0]);
  expect(at(0).top.map((x) => Math.round(x) + 0)).toEqual([0, 0, -1]);
  expect(at(Math.PI / 2).nose.map((x) => Math.round(x) + 0)).toEqual([0, 0, -1]);
  expect(at(Math.PI / 2).top.map((x) => Math.round(x) + 0)).toEqual([-1, 0, 0]);
  expect(at(0, Math.PI).top.map((x) => Math.round(x) + 0)).toEqual([0, 0, 1]);
  for (const th of [0, 0.4, 1.3]) expect(dot(at(th, 0.7).nose, at(th, 0.7).top)).toBeCloseTo(0, 12);
});

test("each phase's step: what lets it on, what holds it", () => {
  const well = rdvAttitude(0);
  const R = { phase: "join" as const, turned: 0 };
  const go = (p: V3, v: V3, now = well) => {
    const r = { ...R } as { phase: "join" | "flip" | "round" | "axis"; turned: number };
    const a = rdvStep(r, p, v, now, 0.1);
    return { r, a };
  };
  // (there, still, facing: the turn; too fast, too far, askew: not yet)
  expect(go([1, 0, 184], [0, 0, 0.05]).r.phase).toBe("flip");
  expect(go([1, 0, 184], [0, 0, 0.2]).r.phase).toBe("join");
  expect(go([20, 0, 184], [0, 0, 0]).r.phase).toBe("join");
  expect(go([1, 0, 184], [0, 0, 0], rdvAttitude(0, 0.2)).r.phase).toBe("join");
  // (towards the point under it, a metre a second at most)
  const far = go([0, 0, 900], [0, 0, 0]).a!;
  expect(far.v[2]).toBeCloseTo(-1, 6);
  expect(far.warp).toBe(10);
  // (the turn: waits for an orbiter behind; never faster than 0.75 °/s; ended, on)
  const flip = { phase: "flip" as const, turned: 1 } as { phase: "join" | "flip" | "round" | "axis"; turned: number };
  expect(rdvStep(flip, [0, 0, 183], [0, 0, 0], rdvAttitude(0, 1), 1)!.rate).toBeCloseTo(RDV.flip, 9);
  expect(flip.turned).toBeCloseTo(1 + RDV.flip, 9);
  expect(rdvStep(flip, [0, 0, 183], [0, 0, 0], rdvAttitude(0, 0.5), 1)!.rate).toBe(0);
  const end = { phase: "flip" as "flip" | "round" | "join" | "axis", turned: 2 * Math.PI - 1e-5 };
  rdvStep(end, [0, 0, 183], [0, 0, 0], rdvAttitude(0), 1);
  expect(end.phase).toBe("round");
  expect(end.turned).toBe(2 * Math.PI);
  // (round: along the circle, back to it, back into the orbit's plane; at its end, the axis')
  const round = { phase: "round" as "flip" | "round" | "join" | "axis", turned: 2 * Math.PI };
  const a = rdvStep(round, [0, 10, 200], [0, 0, 0], well, 0.1)!;
  expect(a.v[0]).toBeCloseTo(RDV.round * 200, 3);
  expect(a.v[1]).toBe(-0.4);
  expect(a.v[2]).toBeCloseTo(-0.4, 2);
  expect(a.rate).toBe(RDV.round);
  expect(rdvStep(round, [110, 0, 0.5], [0, 0, 0], well, 0.1)).toBeNull();
  expect(round.phase).toBe("axis");
});

test("its thrusters pulse: on past the band, off at a third of it; its closing, its time to the contact", () => {
  expect([pulsing(false, 0.02, 0.03), pulsing(false, 0.031, 0.03), pulsing(true, 0.011, 0.03), pulsing(true, 0.009, 0.03)]).toEqual([
    false,
    true,
    true,
    false,
  ]);
  expect([pulseBand(0), pulseBand(50), pulseBand(500)]).toEqual([0.008, 0.02, 0.03]);
  expect(nominalDockClosing(0, "shuttle")).toBe(0.03);
  expect(nominalDockClosing(500, "shuttle")).toBe(0.6);
  expect(nominalDockClosing(0)).toBe(0.08);
  expect(nominalDockClosing(500)).toBe(3);
  // (the profile's own time, integrated)
  for (const own of ["shuttle", undefined])
    for (const x0 of [8, 60, 400]) {
      let t = 0;
      for (let x = x0; x > 0; x -= 0.01) t += 0.01 / nominalDockClosing(x - 0.005, own);
      expect(dockContactIn(x0, own) / t).toBeCloseTo(1, 2);
    }
});

test("the scene's morning: the station just out of the Earth's shadow, a whole day of it ahead", () => {
  const t = gameTimeOf(Date.UTC(2026, 11, 26, 1));
  const m = issMorning(t);
  const sun = (min: number) => sunInSight(issOrbit(m + (min * 60) / M_SECONDS)!.X, m + (min * 60) / M_SECONDS);
  expect((m - t) * M_SECONDS).toBeLessThan(6300);
  for (let k = 0; k <= 45; k += 5) expect([k, sun(k)]).toEqual([k, 1]);
  expect(sun(-8)).toBe(0);
});

test("its lamps: each on its switch, the bay's in its middle; none by day", () => {
  expect(new Set(FLOOD_SWITCHES).size).toBe(8);
  const all = bayLamps(() => true);
  expect(all.length).toBeLessThanOrEqual(LAMPS_MAX - 1);
  expect(all.length + STATION_LAMPS.length).toBeLessThanOrEqual(7);
  expect(bayLamps(() => false)).toEqual([]);
  // (a pair: the light of two between them; one alone: its own place)
  expect(all[0]!.p[0]).toBe(0);
  expect(all[0]!.w).toBeCloseTo(1.1, 9);
  const one = bayLamps((k) => k === BAY_FLOODS[1]!.sw);
  expect(one).toEqual([BAY_FLOODS[1]!.lamp]);
  expect(bayLamps((k) => k.includes("docking"))).toEqual([BAY_FLOODS[7]!.lamp]);
  expect([lampLevel(0), lampLevel(1), lampLevel(0.5)]).toEqual([1, 0, 0.125]);
});

test("its cameras: cut by the phases, on the orbiter or the port, never within it", () => {
  const scene = (phase: RdvScene["phase"], age: number, along: number, at: V3, th: number): RdvScene => {
    const { nose, top } = rdvAttitude(th);
    const x: V3 = [top[1] * nose[2] - top[2] * nose[1], top[2] * nose[0] - top[0] * nose[2], top[0] * nose[1] - top[1] * nose[0]];
    return { phase, age, turned: 0, along, at, ax: [x, top, nose] };
  };
  const seen = new Set<RdvCamId>();
  // (the last seven metres: the bay's, the port's, the ring's, whatever the time)
  for (const [d, id] of [
    [6, "bay"],
    [3, "port"],
    [1, "ring"],
  ] as const)
    for (const age of [0, 14, 30]) expect(rdvCut(scene("axis", age, d, [d + 4.7, 0, 8.9], Math.PI / 2)).id).toBe(id);
  for (const s of [
    ...[0, 14, 30].map((a) => scene("join", a, -40, [-40, 0, 300], 0)),
    ...[0, 14, 30, 45].map((a) => scene("flip", a, 0, [0, 0, 190], 0)),
    ...[0, 14, 30].map((a) => scene("round", a, 90, [90, 0, 120], 0.6)),
    ...[60, 20, 6, 5, 3, 1].map((d) => scene("axis", 60 - d, d, [d + 4.7, 0, 8.9], Math.PI / 2)),
    ...[0, 14, 30].map((a) => scene("docked", a, 0, [4.7, 0, 8.9], Math.PI / 2)),
  ]) {
    const { id, age } = rdvCut(s);
    seen.add(id);
    const p = rdvPose(id, s, age);
    expect([id, [...p.eye, ...p.aim, ...p.up, p.fov].every(Number.isFinite)]).toEqual([id, true]);
    expect(p.fov).toBeGreaterThan(3);
    expect(p.fov).toBeLessThanOrEqual(75);
    // (it looks at the orbiter or its port: within half its picture and more)
    const f = [0, 1, 2].map((k) => p.aim[k]! - p.eye[k]!);
    const to = [0, 1, 2].map((k) => s.at[k]! - p.eye[k]!);
    if (id !== "port" && id !== "ring" && id !== "bay") expect([id, dot(f, to) / (len(f) * len(to))]).toEqual([id, expect.closeTo(1, 0.5)]);
    // (outside the hull, but the bay's own)
    if (id !== "bay") expect([id, len(to) > 5]).toEqual([id, true]);
    expect(Math.abs(dot(f, p.up)) / (len(f) * len(p.up))).toBeLessThan(0.98);
  }
  expect([...seen].sort()).toEqual((Object.keys(RDV_CAMS) as RdvCamId[]).sort());
  // (the last metres: the ring's own)
  expect(rdvCut(scene("axis", 100, 1.5, [6, 0, 9], Math.PI / 2)).id).toBe("ring");
});
