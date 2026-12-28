// What each kind of craft shows of its own in the 104 bytes of a sample (docs/PLAN-RESEAU-APPAREILS.md): a drone's rotors, what hangs under a
// helicopter, the Space Shuttle's bay and stack, a craft's lights — written, read, eased between two samples. Imported by the game alone
// (controller/netcraft.ts, and net/index.ts, the page's network built on its own): the Crew's console and the room server share net/proto.ts
// and need none of it (28 Dec 2026). Importing it is enough: it gives itself to proto.ts — to each copy of it a build makes.
import {
  clamp,
  type CraftSample,
  DRONE,
  type DroneVisual,
  emptyVisual,
  HELI_LOADS,
  type HeliVisual,
  i8,
  type LampsVisual,
  rotary,
  SHUTTLE,
  SHUTTLE_MARK,
  type ShuttleVisual,
  u8,
  useVisualBlocks,
  type Visual,
  WALKER,
} from "./proto";

/** (A3) A craft's lights: 103 which are lit (1 the landing lights, 2 the strobes, 4 the searchlight); a helicopter's searchlight's way in two
 *  of the bytes it has no use for — 85 round from the nose to its left (over π), 88 up (over π/2). An older page reads none of them. */
const lit = (kind: number) => kind !== SHUTTLE && kind !== DRONE && kind !== WALKER;
function encodeLamps(d: DataView, L: LampsVisual, turns: boolean) {
  const S = turns ? L.search : null;
  d.setUint8(103, (L.landing ? 1 : 0) | (L.strobes ? 2 : 0) | (S ? 4 : 0));
  if (!S) return;
  d.setInt8(85, i8(Math.atan2(S[0], S[2]) / Math.PI, 127));
  d.setInt8(88, i8(Math.asin(clamp(S[1] / (Math.hypot(...S) || 1), -1, 1)) / (Math.PI / 2), 127));
}
function readLamps(d: DataView, turns: boolean): LampsVisual {
  const f = d.getUint8(103);
  const yaw = (d.getInt8(85) / 127) * Math.PI,
    up = (d.getInt8(88) / 127) * (Math.PI / 2);
  const search = turns && f & 4 ? ([Math.sin(yaw) * Math.cos(up), Math.sin(up), Math.cos(yaw) * Math.cos(up)] as const) : null;
  return { landing: (f & 1) !== 0, strobes: (f & 2) !== 0, search: search && [...search] };
}

/** (H7) A helicopter's block over the surfaces' bytes: 86 its load (its rank from 1, 8 the hoist, 16 let go, 32 lying), 87 its floats,
 *  94–99 where the load is [cm]; 85, 88, 91, 101, 102 0. */
function encodeHeli(d: DataView, H: HeliVisual | undefined) {
  for (const o of [85, 86, 87, 88, 91, 94, 95, 96, 97, 98, 99, 101, 102]) d.setUint8(o, 0);
  if (!H) return;
  d.setUint8(87, u8(H.floats, 255));
  if (!H.load) return;
  d.setUint8(86, (HELI_LOADS.indexOf(H.load) + 1) | (H.hoist ? 8 : 0) | (H.free ? 16 : 0) | (H.down ? 32 : 0));
  H.to.forEach((x, k) => d.setInt16(94 + 2 * k, Math.round(clamp(x * 100, -32767, 32767)), true));
}
function readHeli(d: DataView): HeliVisual {
  const f = d.getUint8(86);
  return {
    load: HELI_LOADS[(f & 7) - 1] ?? null,
    ...{ hoist: (f & 8) !== 0, free: (f & 16) !== 0, down: (f & 32) !== 0, floats: d.getUint8(87) / 255 },
    to: [0, 1, 2].map((k) => d.getInt16(94 + 2 * k, true) / 100) as [number, number, number],
  };
}

/** (A1) The Space Shuttle's block: 103 its mark — an older page leaves 0 there, and its bytes are then read as they always were —; 87 its
 *  bay, 89 its flags, 90, 91, 98 its main engines, 99 its boosters, 92, 93 its elevons, 100 its body flap, 101 its chute's opening, 102 its
 *  lines' way out (0–100) then how far behind it was left (half metres from 101). 84–86, 88 and 94–97 as any craft's. */
const SHUTTLE_MAIN_AT = [90, 91, 98] as const;
function encodeShuttle(d: DataView, S: ShuttleVisual) {
  d.setUint8(103, SHUTTLE_MARK);
  d.setUint8(87, u8(S.bay, 255));
  const f = [S.tank, S.boosters, S.ku, S.ring, S.probes[0], S.probes[1], S.gone.arm, S.gone.ku];
  d.setUint8(
    89,
    f.reduce((a, on, k) => a | (on ? 1 << k : 0), 0),
  );
  SHUTTLE_MAIN_AT.forEach((o, k) => d.setUint8(o, u8(S.main[k]!, 200)));
  d.setUint8(99, u8(S.srb, 200));
  d.setInt8(92, i8(S.elevon[0], 127));
  d.setInt8(93, i8(S.elevon[1], 127));
  d.setInt8(100, i8(S.flap, 127));
  // (an opening of nothing is no chute: a chute seen is never 0)
  const C = S.chute;
  d.setUint8(101, C ? Math.max(u8(C.open, 255), 1) : 0);
  d.setUint8(102, !C ? 0 : C.away > 0 ? 100 + Math.round(clamp(C.away * 2, 1, 155)) : Math.round(clamp(C.out * 100, 0, 100)));
}
function readShuttle(d: DataView): ShuttleVisual | undefined {
  if (d.getUint8(103) !== SHUTTLE_MARK) return undefined;
  const on = (k: number) => (d.getUint8(89) & (1 << k)) !== 0;
  const open = d.getUint8(101),
    line = d.getUint8(102);
  return {
    bay: d.getUint8(87) / 255,
    elevon: [Math.max(d.getInt8(92) / 127, -1), Math.max(d.getInt8(93) / 127, -1)],
    flap: Math.max(d.getInt8(100) / 127, -1),
    ...{ tank: on(0), boosters: on(1), ku: on(2), ring: on(3), probes: [on(4), on(5)], gone: { arm: on(6), ku: on(7) } },
    main: SHUTTLE_MAIN_AT.map((o) => d.getUint8(o) / 200) as [number, number, number],
    srb: d.getUint8(99) / 200,
    chute: open ? { open: open / 255, out: Math.min(line / 100, 1), away: line > 100 ? (line - 100) / 2 : 0 } : null,
  };
}

/** (DS11) A drone's block over the surfaces' bytes: 86–89 and 94–97 its rotors (u16), 90 its airframe, 98–99 its props' health (a
 *  nibble each), 101 its propwash; 91, 102 and the surfaces' others 0. */
const ROTOR_AT = [86, 88, 94, 96] as const;
function encodeDrone(d: DataView, D: DroneVisual | undefined) {
  for (const o of [86, 87, 88, 89, 90, 91, 94, 95, 96, 97, 98, 99, 101, 102]) d.setUint8(o, 0);
  if (!D) return;
  ROTOR_AT.forEach((o, k) => d.setUint16(o, Math.round(clamp(D.rotors[k]! * 1e4, 0, 65535)), true));
  d.setUint8(90, Math.round(clamp(D.preset, 0, 255)));
  const h = D.health.map((x) => Math.round(clamp(x * 15, 0, 15)));
  d.setUint8(98, h[0]! | (h[1]! << 4));
  d.setUint8(99, h[2]! | (h[3]! << 4));
  d.setUint8(101, u8(D.wash, 50));
}

function readDrone(d: DataView): DroneVisual {
  const nib = (o: number, hi: boolean) => ((d.getUint8(o) >> (hi ? 4 : 0)) & 15) / 15;
  return {
    preset: d.getUint8(90),
    rotors: ROTOR_AT.map((o) => d.getUint16(o, true) / 1e4) as [number, number, number, number],
    health: [nib(98, false), nib(98, true), nib(99, false), nib(99, true)],
    wash: d.getUint8(101) / 50,
  };
}

function encode(d: DataView, s: CraftSample) {
  const V = s.vis;
  if (s.kind === DRONE) encodeDrone(d, V.drone);
  if (rotary(s.kind)) encodeHeli(d, V.heli);
  if (s.kind === SHUTTLE && V.shuttle) encodeShuttle(d, V.shuttle);
  if (lit(s.kind) && V.lamps) encodeLamps(d, V.lamps, rotary(s.kind));
}
function read(d: DataView, s: CraftSample) {
  // (DS11: a drone's block, its surfaces' bytes not surfaces)
  if (s.kind === DRONE)
    s.vis = { ...emptyVisual(), throttle: s.vis.throttle, pitch: s.vis.pitch, roll: s.vis.roll, yaw: s.vis.yaw, drone: readDrone(d) };
  if (rotary(s.kind)) {
    const { throttle, stovl, fan, pitch, roll, yaw } = s.vis;
    s.vis = { ...emptyVisual(), throttle, stovl, fan, pitch, roll, yaw, heli: readHeli(d) };
  }
  // (A1: a Space Shuttle's block; an older page's sample, none: its gear, its speed brake, its throttle as they were)
  if (s.kind === SHUTTLE) {
    const { throttle, boost, gear, brake, alpha, cl } = s.vis;
    const shuttle = readShuttle(d);
    if (shuttle) s.vis = { ...emptyVisual(), throttle, boost, gear, brake, alpha, cl, shuttle };
  }
  if (lit(s.kind)) s.vis.lamps = readLamps(d, rotary(s.kind));
}
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
function mix(a: Visual, b: Visual, u: number, o: Visual) {
  // (A3: its lights on or off, the latest's; its searchlight swept along)
  if (b.lamps) {
    const s = a.lamps?.search,
      e = b.lamps.search;
    const w = s && e ? s.map((x, i) => lerp(x, e[i]!, u)) : null;
    const n = w ? Math.hypot(...w) : 0;
    o.lamps = w && n > 1e-3 ? { ...b.lamps, search: w.map((x) => x / n) as [number, number, number] } : b.lamps;
  }
  // (DS11: a drone's rotors, props and wash eased as the rest; its airframe the latest's)
  const A = a.drone,
    B = b.drone;
  if (A && B)
    o.drone = {
      preset: B.preset,
      rotors: A.rotors.map((x, i) => lerp(x, B.rotors[i]!, u)) as [number, number, number, number],
      health: A.health.map((x, i) => lerp(x, B.health[i]!, u)) as [number, number, number, number],
      wash: lerp(A.wash, B.wash, u),
    };
  else if (B) o.drone = B;
  // (H7: a helicopter's load eased along while it is the same one)
  const G = a.heli,
    H = b.heli;
  if (H)
    o.heli =
      G && G.load === H.load
        ? { ...H, floats: lerp(G.floats, H.floats, u), to: G.to.map((x, i) => lerp(x, H.to[i]!, u)) as [number, number, number] }
        : H;
  // (A1: the Space Shuttle's bay, surfaces, engines and chute eased along; what hangs under it, its latest)
  const S = a.shuttle,
    T = b.shuttle;
  if (T)
    o.shuttle = !S
      ? T
      : {
          ...T,
          ...{ bay: lerp(S.bay, T.bay, u), flap: lerp(S.flap, T.flap, u), srb: lerp(S.srb, T.srb, u) },
          elevon: [lerp(S.elevon[0], T.elevon[0], u), lerp(S.elevon[1], T.elevon[1], u)],
          main: S.main.map((x, i) => lerp(x, T.main[i]!, u)) as [number, number, number],
          chute:
            S.chute && T.chute
              ? {
                  ...{ open: lerp(S.chute.open, T.chute.open, u), out: lerp(S.chute.out, T.chute.out, u) },
                  away: lerp(S.chute.away, T.chute.away, u),
                }
              : T.chute,
        };
}
useVisualBlocks({ encode, read, mix });
