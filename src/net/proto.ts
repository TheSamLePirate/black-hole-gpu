// The network's protocol (docs/PLAN-RESEAU.md), shared by the page, the room server (server/rooms.ts) and the
// bot (src/net/bot.ts): JSON text frames for the room's business (rare, reliable), binary frames for the
// craft's samples (many, droppable). Nothing here imports the game: the server's image copies src/net/ alone.

/** the protocol's version: the server takes this one and the one before, an older page is told to reload */
export const PROTO_VERSION = 2;
/** (v1's samples were 100 bytes: not passed on any more) */
export const PROTO_MIN = 2;

/** a room's devices and pilots at most */
export const MAX_DEVICES = 8;
export const MAX_PILOTS = 4;

export type Role = "pilot" | "spectator" | "instruments";

/** a room's clock: its time t [s, the scene's coordinate time] = t0 + warp · (server's ms − h0) / 1000 */
export interface RoomClock {
  t0: number;
  h0: number;
  warp: number;
}

export const roomTime = (c: RoomClock, serverMs: number) => c.t0 + (c.warp * (serverMs - c.h0)) / 1000;

export interface Member {
  slot: number;
  name: string;
  colour: string;
  role: Role;
  /** the device's id (stable across its visits: a reconnection takes its own slot back) */
  device: string;
  /** out of view — his tab put aside (src/game/out-of-view.ts): still in the room, his ask of its pace not counted */
  away?: boolean;
  /** cut — his socket to the server lost, no « leave » said —: held a while, his craft by the direct link if it lives (NET-11) */
  cut?: boolean;
}

export interface RoomInfo {
  code: string;
  name: string;
  members: number;
  hasPassword: boolean;
  used: number;
}

// ---- the page → the server (text frames). `id`: the request's, echoed in its answer's `re`
export type ClientMsg =
  | { type: "hello"; v: number; build: string; device: string; name: string; colour: string }
  | { type: "ping"; c: number }
  | { type: "create"; id: number; name: string; password?: string; t: number }
  | { type: "join"; id: number; code: string; role: Role; password?: string }
  | { type: "leave" }
  | { type: "delete"; id: number; code: string; owner: string }
  | { type: "info"; id: number; codes: string[] }
  | { type: "profile"; name: string; colour: string }
  | { type: "event"; ev: NetEvent }
  /** a WebRTC signal to another member (src/net/p2p.ts): relayed to it alone */
  | { type: "signal"; to: number; data: unknown }
  /** the ICE servers to reach the others with: STUN, and the server's TURN with credentials of a few hours */
  | { type: "ice"; id: number }
  /** the warp this pilot asks for (× real time; 0: paused) — the room runs at the slowest asked (R6); `at`: when
   *  he slowed to it himself [server's ms] — the room's slowdown dated then */
  | { type: "warp"; want: number; at?: number }
  /** out of view, or back (the server's feature "presence"): the others told; his ask of the pace not counted meanwhile */
  | { type: "presence"; away: boolean };

// ---- the server → the page
export type ServerMsg =
  | { type: "welcome"; v: number; build: string; s: number; f?: string[] }
  | { type: "pong"; c: number; s: number }
  | { type: "created"; re: number; code: string; owner: string }
  | { type: "joined"; re: number; code: string; name: string; slot: number; clock: RoomClock; members: Member[] }
  | { type: "deleted"; re: number; code: string }
  | { type: "info"; re: number; rooms: RoomInfo[] }
  | { type: "roster"; members: Member[] }
  | { type: "event"; from: number; ev: NetEvent }
  | { type: "signal"; from: number; data: unknown }
  | { type: "ice"; re: number; servers: { urls: string | string[]; username?: string; credential?: string }[] }
  | { type: "error"; re?: number; code: ErrorCode; msg: string }
  /** the persistent world (R7): the craft of those away, as each left it (its last sample, base64), and ours as we
   *  left it last time (on joining) */
  | { type: "world"; away: AwayCraft[]; mine?: string }
  /** the room's clock changed pace, or a pilot's ask did: the clock, each pilot's ask by slot (R6) */
  | { type: "clock"; clock: RoomClock; wants: Record<number, number> };

/** a craft left in the room's world by one away (R7): who, when, its last sample (base64) */
export interface AwayCraft {
  device: string;
  name: string;
  colour: string;
  seen: number;
  sample: string;
}

export type ErrorCode =
  | "update"
  | "unknown-room"
  | "full"
  | "pilots-full"
  | "password"
  | "owner"
  | "bad"
  | "not-in-room"
  | "limit"
  | "slow"
  /** (the page's own, not the server's) the room taken by another tab of the same browser — the same device: this one left it */
  | "replaced"
  /** (the page's own) the link back after a cut, the room refusing us — gone, full, its password changed: out of it (NET-12) */
  | "rejoin";

/** a reliable event relayed to the room (a shot, a hit, a spawn…; R1+ fill it in) */
export interface NetEvent {
  kind: string;
  [k: string]: unknown;
}

// ---- the binary samples
export const MSG_CRAFT = 1;
/** the same sample for the server alone, kept, not passed on — the persistent world (R7): sent a second apart
 *  when the others are all reached directly */
export const MSG_KEEP = 2;

/** the sample's frame: fixed to its body (near it: ECEF on the Earth), or inertial centred on it */
export const FRAME_FIXED = 0;
export const FRAME_INERTIAL = 1;

/** the bodies a sample can name (index on the wire; 255: another) */
export const BODIES = ["earth", "moon", "sun", "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune"] as const;
/** the crafts' kinds (vessels.ts VesselId) — and a player on foot (R5: his place, his heading, his speed) */
export const KINDS = ["ranger", "lander", "endurance", "f35", "walker", "a320", "drone", "shuttle", "h145", "ec130"] as const;
export const WALKER = 4;
/** (PLAN-DRONE-SIM-AAA DS11) the flown drone: its visual the drone's block (`Visual.drone`) — a page that does not know it refuses
 *  its samples (`decodeCraft`: its kind past its KINDS), it is not drawn there */
export const DRONE = 6;
/** (PLAN-NAVETTE-HELICOPTERES H2) a helicopter: in its surfaces' bytes its rotor's speed (`fan`, over its rated one), its blades' collective
 *  (`throttle`), its cyclic and its pedals (`pitch`, `roll`, `yaw`), its sliding doors (`stovl`) — controller/netcraft.ts poses it */
/** (PLAN-RESEAU-APPAREILS A1) the Space Shuttle: its block (`Visual.shuttle`) in the bytes it has no use for */
export const SHUTTLE = 7;
export const H145 = 8;
/** (H8) … the EC130, the same bytes */
export const EC130 = 9;
export const rotary = (kind: number) => kind === H145 || kind === EC130;

/** flags of a sample */
export const F_GROUND = 1,
  F_PARKED = 2,
  F_LIGHTS = 4,
  F_AFTERBURNER = 8,
  F_DESTROYED = 16,
  F_PLASMA = 32,
  /** (DS11) a drone armed: its motors spinning */
  F_ARMED = 64;

/**
 * (DS11) What a drone shows besides its pose, carried in the bytes an aeroplane's surfaces use (a drone has none): its airframe (the
 * index of drone/presets.ts AIRFRAME_PRESETS — its model, its sound), each rotor's speed over its hover's (0–6.5, 1e-4 steps: its
 * props' pitch heard), each prop's health (0–1 in fifteenths), its propwash's noise (0–5.1).
 */
export interface DroneVisual {
  preset: number;
  rotors: [number, number, number, number];
  health: [number, number, number, number];
  wash: number;
}

/**
 * (PLAN-NAVETTE-HELICOPTERES H7) What a helicopter shows besides its blades, in the bytes its surfaces would use: what hangs — null:
 * nothing —, from its hoist or its hook, let go, lying; where it is from the craft's centre (ahead, left, up [m], a centimetre's steps);
 * its floats' swelling 0–1.
 */
export interface HeliVisual {
  load: (typeof HELI_LOADS)[number] | null;
  hoist: boolean;
  free: boolean;
  down: boolean;
  to: [number, number, number];
  floats: number;
}
export const HELI_LOADS = ["crate", "bucket", "rescuer", "survivor", "hook"] as const;

/**
 * (PLAN-RESEAU-APPAREILS A1) What the Space Shuttle shows besides its pose, its gear and its speed brake: its payload bay, its elevons and
 * its body flap where their actuators have them, what still hangs under it, how hard each engine of the climb burns, its drag chute. None in
 * a page's sample from before 28 Dec 2026: nothing is known of these, its gear and its speed brake are.
 */
export interface ShuttleVisual {
  /** the payload bay's doors open 0–1 */
  bay: number;
  /** the elevons left, right, over 34° (trailing edge down +); the body flap over 0.4 rad (down +) */
  elevon: [number, number];
  flap: number;
  /** its tank, its two boosters still under it */
  tank: boolean;
  boosters: boolean;
  /** the three main engines (upper, left, right), the boosters, 0–1 */
  main: [number, number, number];
  srb: number;
  /** its Ku-band antenna, its docking ring, its air data probes out; its arm, its antenna cut away for good */
  ku: boolean;
  ring: boolean;
  probes: [boolean, boolean];
  gone: { arm: boolean; ku: boolean };
  /** its drag chute: how open, how far out its lines 0–1, how far behind it was left [m]; null: none seen */
  chute: { open: number; out: number; away: number } | null;
}
/** (PLAN-RESEAU-APPAREILS A3) A craft's lights besides its navigation ones (F_LIGHTS): its landing lights, its strobes, a helicopter's
 *  searchlight — which way it looks, on the craft's axes (left, top, nose); null: off. A page from before 28 Dec 2026 says none lit. */
export interface LampsVisual {
  landing: boolean;
  strobes: boolean;
  search: [number, number, number] | null;
}
export const SHUTTLE_ELEVON = 34;
export const SHUTTLE_FLAP = 0.4;

/** what a craft shows besides its pose (enough to pose an F-35 and draw its plume and its vapour) */
export interface Visual {
  /** throttle 0–1, boost (afterburner) 0–2.5 */
  throttle: number;
  boost: number;
  /** gear extended, flaps, air brake 0–1 */
  gear: number;
  flaps: number;
  brake: number;
  /** STOVL: its doors open 0–1, the lift fan running 0–1, the nozzle swivelled down 0–1 */
  stovl: number;
  fan: number;
  nozzle: number;
  /** the flight controls' commands, −1–1: pitch (nose up +), roll (right +), yaw (nose right +); the nose wheel's steering */
  pitch: number;
  roll: number;
  yaw: number;
  steer: number;
  /** the gear's oleos, their mean compression [m, 0–0.5] */
  comp: number;
  /** angle of attack [°], lift coefficient, Mach */
  alpha: number;
  cl: number;
  mach: number;
  /** (DS11) a drone's — its kind DRONE; its throttle, pitch, roll and yaw its sticks', its other fields 0 */
  drone?: DroneVisual;
  /** (H7) a helicopter's — its kind H145 —: what hangs under it, its floats */
  heli?: HeliVisual;
  /** (A1) the Space Shuttle's — its kind SHUTTLE —; none: an older page's sample */
  shuttle?: ShuttleVisual;
  /** (A3) its lights — none: the Shuttle, a drone, a walker */
  lamps?: LampsVisual;
}

export interface CraftSample {
  /** the sender's slot (stamped by the server) */
  slot: number;
  seq: number;
  /** the room's time [s] */
  t: number;
  frame: number;
  body: number;
  kind: number;
  flags: number;
  /**
   * position [m] (float64), velocity [m/s], attitude (quaternion x, y, z, w: the craft's axes — x forward, y up,
   * z right — turned into the frame's), angular velocity [rad/s, the frame's axes], acceleration [m/s²]
   */
  p: [number, number, number];
  v: [number, number, number];
  q: [number, number, number, number];
  w: [number, number, number];
  a: [number, number, number];
  vis: Visual;
}

export const CRAFT_BYTES = 104;
/** (A1) byte 103 of a Space Shuttle's sample: its block is there — an older page leaves 0 */
export const SHUTTLE_MARK = 1;

export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(x) ? x : 0));
export const u8 = (x: number, scale: number) => Math.round(clamp(x * scale, 0, 255));
export const i8 = (x: number, scale: number) => Math.round(clamp(x * scale, -127, 127));

/** A craft's sample on the wire: 104 bytes, little-endian. */
export function encodeCraft(s: CraftSample): ArrayBuffer {
  const b = new ArrayBuffer(CRAFT_BYTES);
  const d = new DataView(b);
  d.setUint8(0, MSG_CRAFT);
  d.setUint8(1, s.slot & 255);
  d.setUint16(2, s.seq & 0xffff, true);
  d.setFloat64(4, s.t, true);
  d.setUint8(12, s.frame);
  d.setUint8(13, s.body);
  d.setUint8(14, s.kind);
  d.setUint8(15, s.flags);
  for (let k = 0; k < 3; k++) d.setFloat64(16 + 8 * k, s.p[k]!, true);
  for (let k = 0; k < 3; k++) d.setFloat32(40 + 4 * k, s.v[k]!, true);
  // (the attitude: 4 × int16, a 3e-5 rad step)
  const [qx, qy, qz, qw] = s.q;
  const n = Math.hypot(qx, qy, qz, qw) || 1;
  const sg = qw < 0 ? -1 : 1;
  [qx, qy, qz, qw].forEach((c, k) => d.setInt16(52 + 2 * k, Math.round(((c * sg) / n) * 32767), true));
  for (let k = 0; k < 3; k++) d.setFloat32(60 + 4 * k, s.w[k]!, true);
  for (let k = 0; k < 3; k++) d.setFloat32(72 + 4 * k, s.a[k]!, true);
  const V = s.vis;
  d.setUint8(84, u8(V.throttle, 255));
  d.setUint8(85, u8(V.boost, 100));
  d.setUint8(86, u8(V.gear, 255));
  d.setUint8(87, u8(V.flaps, 255));
  d.setUint8(88, u8(V.brake, 255));
  d.setUint8(89, u8(V.stovl, 255));
  d.setUint8(90, u8(V.fan, 255));
  d.setInt8(91, i8(V.nozzle, 127));
  d.setInt8(92, i8(V.pitch, 127));
  d.setInt8(93, i8(V.roll, 127));
  d.setInt16(94, Math.round(clamp(V.alpha * 100, -32767, 32767)), true);
  d.setInt16(96, Math.round(clamp(V.cl * 1000, -32767, 32767)), true);
  d.setUint16(98, Math.round(clamp(V.mach * 1000, 0, 65535)), true);
  d.setInt8(100, i8(V.yaw, 127));
  d.setInt8(101, i8(V.steer, 127));
  d.setUint8(102, u8(V.comp, 510));
  blocks?.encode(d, s);
  return b;
}

/** The bounds a sample must keep (audit NET-07): a place within ~70 AU [m], a speed under light's [m/s], rates and
 *  accelerations a craft can have. */
const P_MAX = 1e13,
  V_MAX = 3e8,
  W_MAX = 1e3,
  A_MAX = 1e6;

/** A sample read (null: not one — too short, another message, or a field not finite or out of its bounds: before
 *  13 Nov 2026 a NaN or infinite time poisoned the sender's track for good, a NaN place reached a follower's camera).
 *  `anyType`: a kept sample's (MSG_KEEP) read as well — the server's check. */
export function decodeCraft(b: ArrayBuffer | Uint8Array, anyType = false): CraftSample | null {
  const buf = b instanceof Uint8Array ? b : new Uint8Array(b);
  if (buf.byteLength < CRAFT_BYTES || (buf[0] !== MSG_CRAFT && !(anyType && buf[0] === MSG_KEEP))) return null;
  const s = readCraft(buf);
  const ok = (x: number[], max: number) => x.every((v) => Number.isFinite(v) && Math.abs(v) < max);
  if (
    !Number.isFinite(s.t) ||
    !ok(s.p, P_MAX) ||
    !ok(s.v, V_MAX) ||
    !ok(s.w, W_MAX) ||
    !ok(s.a, A_MAX) ||
    (s.frame !== FRAME_FIXED && s.frame !== FRAME_INERTIAL) ||
    (s.body >= BODIES.length && s.body !== 255) ||
    s.kind >= KINDS.length ||
    !Number.isFinite(s.vis.alpha)
  )
    return null;
  return s;
}

function readCraft(buf: Uint8Array): CraftSample {
  const d = new DataView(buf.buffer, buf.byteOffset, CRAFT_BYTES);
  const f3 = (o: number): [number, number, number] => [d.getFloat32(o, true), d.getFloat32(o + 4, true), d.getFloat32(o + 8, true)];
  const q = [0, 1, 2, 3].map((k) => d.getInt16(52 + 2 * k, true) / 32767) as [number, number, number, number];
  const n = Math.hypot(...q) || 1;
  const s: CraftSample = {
    slot: d.getUint8(1),
    seq: d.getUint16(2, true),
    t: d.getFloat64(4, true),
    frame: d.getUint8(12),
    body: d.getUint8(13),
    kind: d.getUint8(14),
    flags: d.getUint8(15),
    p: [d.getFloat64(16, true), d.getFloat64(24, true), d.getFloat64(32, true)],
    v: f3(40),
    q: q.map((c) => c / n) as [number, number, number, number],
    w: f3(60),
    a: f3(72),
    vis: {
      throttle: d.getUint8(84) / 255,
      boost: d.getUint8(85) / 100,
      gear: d.getUint8(86) / 255,
      flaps: d.getUint8(87) / 255,
      brake: d.getUint8(88) / 255,
      stovl: d.getUint8(89) / 255,
      fan: d.getUint8(90) / 255,
      nozzle: d.getInt8(91) / 127,
      pitch: d.getInt8(92) / 127,
      roll: d.getInt8(93) / 127,
      alpha: d.getInt16(94, true) / 100,
      cl: d.getInt16(96, true) / 1000,
      mach: d.getUint16(98, true) / 1000,
      yaw: d.getInt8(100) / 127,
      steer: d.getInt8(101) / 127,
      comp: d.getUint8(102) / 510,
    },
  };
  if (blocks) blocks.read(d, s);
  // (no game here: such a kind's bytes are no surfaces of an aeroplane's, nor a Mach number)
  else if (s.kind === DRONE || rotary(s.kind) || (s.kind === SHUTTLE && d.getUint8(103) === SHUTTLE_MARK))
    s.vis = { ...emptyVisual(), throttle: s.vis.throttle };
  return s;
}

/** What a kind shows of its own in the bytes an aeroplane's surfaces use — a drone's rotors, a helicopter's load, the Space Shuttle's bay and
 *  stack, a craft's lights —: written, read, eased by net/visuals.ts, which the game alone imports. The Crew's console, the room server and
 *  the bot read a pose, a kind, a Mach number: they go without. */
export interface VisualBlocks {
  encode: (d: DataView, s: CraftSample) => void;
  /** (`s.vis`: read as an aeroplane's already) */
  read: (d: DataView, s: CraftSample) => void;
  mix: (a: Visual, b: Visual, u: number, into: Visual) => void;
}
let blocks: VisualBlocks | null = null;
export const useVisualBlocks = (b: VisualBlocks | null) => {
  blocks = b;
};
export const visualBlocks = () => blocks;

export const emptyVisual = (): Visual => ({
  throttle: 0,
  boost: 0,
  gear: 0,
  flaps: 0,
  brake: 0,
  stovl: 0,
  fan: 0,
  nozzle: 0,
  pitch: 0,
  roll: 0,
  yaw: 0,
  steer: 0,
  comp: 0,
  alpha: 0,
  cl: 0,
  mach: 0,
});

/** A room's code: 6 letters and digits, the ambiguous ones (0 O 1 I L) left out. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const isCode = (s: string) => new RegExp(`^[${CODE_ALPHABET}]{6}$`).test(s);

/** A room's code: six characters of the alphabet, each as likely as any other — the random bytes past the last whole round of the
 *  alphabet (248 of 256) drawn again: `byte % 31` made its first eight characters an eighth more likely (audit NET-33). */
export function randomCode(bytes: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const n = CODE_ALPHABET.length;
  const top = 256 - (256 % n);
  let out = "";
  while (out.length < 6) for (const b of bytes(6)) if (b < top && out.length < 6) out += CODE_ALPHABET[b % n];
  return out;
}
export const normCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
