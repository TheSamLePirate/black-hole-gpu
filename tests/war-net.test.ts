import { describe, expect, test } from "bun:test";
import { CombatWorld, LOADOUTS, type TargetSpec } from "../src/game/combat";
import type { NetEvent } from "../src/net/proto";
import { NetTheatre } from "../src/ui/nettheatre";

// The war theatre shared in a room (docs/PLAN-GUERRE-AAA.md, W10 — src/ui/nettheatre.ts): the mission's leader tells his targets, the
// joiner's become their mirrors — a mission's unit matched by its id, one set later by the leader alone (a tanker's stand-in) made —, placed
// from his poses, not stepped; a hit dealt on the joiner's page on a mirror reaches the leader, who applies it; its kill comes back.

type V3 = [number, number, number];
const SPECS: TargetSpec[] = [
  { kind: "tank", at: [2000, 3000, 0], name: "T-72 1" },
  { kind: "fighter", at: [9000, 6000, 6300], hdg: 250, speed: 240, name: "BANDIT 1" },
];

/** two pages of one room: a page's camera as the theatre reads it (its mission, its fight), the room relaying events between them */
function room() {
  const inbox: { to: "L" | "J"; from: number; ev: NetEvent }[] = [];
  const page = (slot: number, lead: boolean) => {
    const W = new CombatWorld(SPECS, LOADOUTS.ag, () => 0, Math.random);
    const units = new Map([
      ["t1", { spec: { id: "t1" }, target: W.targets[0]!.id }],
      ["b1", { spec: { id: "b1" }, target: W.targets[1]!.id }],
    ]);
    const camera = { mission: { run: { spec: { id: "m1", units: [] } }, lead, ended: false, units }, combat: { world: W, net: null } };
    const net = {
      room: { slot },
      event: (ev: NetEvent) => {
        inbox.push({ to: lead ? "J" : "L", from: slot, ev: JSON.parse(JSON.stringify(ev)) });
        return true;
      },
    };
    const T = new NetTheatre({ camera: camera as never, net: () => net });
    return { W, T, camera };
  };
  const L = page(0, true);
  const J = page(1, false);
  const deliver = () => {
    for (const m of inbox.splice(0)) (m.to === "L" ? L : J).T.event(m.from, m.ev);
  };
  return { L, J, deliver };
}

const P: { p: V3; v: V3; fwd: V3; up: V3 } = { p: [0, -30_000, 6000], v: [0, 200, 0], fwd: [0, 1, 0], up: [0, 0, 1] };

describe("the theatre shared (W10)", () => {
  test("the joiner's units mirror the leader's, a later stand-in made, a hit there applied here", () => {
    const { L, J, deliver } = room();
    // (the leader's tanker stand-in set by him alone — a mode's, no mission unit —; drawn by his fleet: hidden here)
    const tk = L.W.addTarget({ kind: "airliner", at: [-5000, 0, 6000], hdg: 90, speed: 140, name: "TEXACO 11" });
    L.W.target(tk)!.fleetK = 3;
    L.W.target(tk)!.fleetDrawn = false;
    for (let k = 0; k < 40; k++) {
      L.W.step(0.05, P);
      J.W.step(0.05, P);
      L.T.frame();
      J.T.frame();
      deliver();
      // (the leader's frame paced: his roster once a second, his poses ten times a second — the test's clock not the page's)
      (L.T as unknown as { posesAt: number }).posesAt = Number.NEGATIVE_INFINITY;
    }
    const bandL = L.W.targets[1]!;
    const bandJ = J.W.target(J.T.map.get(bandL.id)!)!;
    console.log(
      `  mirrors ${J.T.map.size} (leader slot ${J.T.leader}); the bandit there ${bandL.p.map((x) => x.toFixed(0))}, here ${bandJ.p.map((x) => x.toFixed(0))}; sent ${JSON.stringify(L.T.sent)}`,
    );
    expect(J.T.leader).toBe(0);
    expect(J.T.map.size).toBe(3);
    // (a mission's unit matched by its id: the same target here, now a mirror)
    expect(J.T.map.get(L.W.targets[0]!.id)).toBe(J.W.targets[0]!.id);
    expect(bandJ.remote && bandJ.mirror === bandL.id).toBe(true);
    expect(Math.hypot(bandJ.p[0] - bandL.p[0], bandJ.p[1] - bandL.p[1], bandJ.p[2] - bandL.p[2])).toBeLessThan(60);
    // (the stand-in made here, hidden — its member drawn from the leader's `wng`)
    const tkJ = J.W.target(J.T.map.get(tk)!)!;
    expect(tkJ.name).toBe("TEXACO 11");
    expect(tkJ.hidden).toBe(true);
    // (a hit here on the tank's mirror: sent, applied there; its kill back with the next poses — said here too)
    const tankJ = J.W.targets[0]!;
    J.W.hitTarget(tankJ.id, 1, "gun"); // (a mirror is not hurt here: nothing)
    expect(tankJ.alive).toBe(true);
    (J.W as unknown as { damageTarget: (q: unknown, d: number, b: string, ev: unknown[]) => void }).damageTarget(tankJ, 500, "jdam", []);
    J.T.frame();
    deliver();
    expect(L.T.got.hits).toBe(1);
    L.W.step(0.05, P);
    expect(L.W.targets[0]!.alive).toBe(false);
    (L.T as unknown as { posesAt: number }).posesAt = Number.NEGATIVE_INFINITY;
    L.T.frame();
    deliver();
    const said = J.W.step(0.05, P);
    expect(tankJ.alive).toBe(false);
    expect(said.some((e) => e.kind === "kill" && e.target === tankJ.id)).toBe(true);
  });

  test("not shared without a room, nor while a match runs", () => {
    const { L } = room();
    (L.camera.combat as { net: unknown }).net = { host: true };
    L.T.frame();
    expect(L.T.sent.roster).toBe(0);
  });
});
