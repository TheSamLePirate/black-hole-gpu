import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { type GameHost, gameTools } from "../../src/ai/game-tools";
import { gisApi } from "../../src/gis/api";
import { DroneSession } from "../../src/gis/drone-session";
import { GisService } from "../../src/gis/service";
import { memoryStore } from "../../src/gis/store";
import { trackGaps, trackPose } from "../../src/gis/track";
import { TrackPlayer } from "../../src/gis/track-play";
import { droneSubject, TrackPlayback } from "../../src/gis/track-playback";
import { coverageOf, edgeKey } from "../../src/verify/coverage";
import { TRACK_PLAY_MACHINE } from "../../src/verify/machines/track-play";
import { type ExploreAction, exploreAsync } from "./explorer";

// A drone's flight played, explored on the REAL code (docs/PLAN-DRONE-AAA.md D6): the GIS service with the workshop's synthetic
// package (tests/fixtures/drone/concorde.kmz: 125 s, a gap at 75–80 s), the playback's one owner (gis/drone-session.ts — the
// playback, the camera put on the drone and given back, « heure du vol » and its date given back, the stops), `__bh.gis` and TARS's
// `gis` tool over them — every sequence of the player's, TARS's and __bh's entries up to the depth, the game's frames between. The
// game's camera and clock are this world's (main.ts hands the session its own behind the same interface). Judged by:
//   TRK-1:POSE — playing, the drone published (`drn:<feature>`) is the track's interpolated sample at the playback's time; ▶
//          without a craft puts the camera on it — aboard in the gimbal's view, in orbit about it « around »; a playback plays once
//          its own preparation answered, what it left said; one playback at a time (the other tracks' players idle);
//   TRK-2:BACKSPACE — ⌫ stops any playback: nothing published, the camera on what it looked at before, not moved (no framing); any
//          stop with the camera on the drone gives back the target and the mode it had before;
//   TRK-3:OWNS-NOTHING — the playback changes no craft, no player's setting, the scene's date only with « heure du vol » (given back
//          when it stops); no drone played: the camera's view about a subject the player's;
//   TRK-4:BOUNDED — the time within the flight; in a gap, nothing interpolated (the pose says the gap);
//   TRK-5:STOPS — the layer removed: stopped at once; the GIS hidden: at the next frame; a craft taken (« GIS data » on): neither
//          the playback nor the craft touched (the camera stays with the craft — S12); the camera taken off the drone: stopped; a
//          frame stops it for those reasons only, said in its row (⌫'s stop says nothing);
//   TRK-6:GIS-HIDDEN — the GIS hidden: no drone published;
//   TRK-7:KEPT — the settings kept with the project (speed, view, loop, « heure du vol ») are the playback's, its time kept
//          whenever it stands still; each order's setting taken, a refused one changing nothing;
//   TRK-8:HIDDEN — the track hidden by its own switch in the explorer (`__bh.gis.show`, TARS's show, the panel's checkbox): not
//          among the tracks shown, ▶ on it plays nothing, playing it stops at the next frame (said); the switch the same everywhere;
//   TRK-MACHINE — every step the player takes is an edge of the declared machine (src/verify/machines/track-play.ts).

const DEPTH = Math.max(4, Number(process.env.EXPLORE_DEPTH ?? 4));
/** The machine's edges the playback's authority never makes, each with why (held at the ratchet: one may go, none may come). */
export const TRACK_PLAY_GUARDED: Record<string, string> = {
  "ended --ready--> ended": "a preparation's outcome is for « preparing » only: ended, none is pending (▶ from ended prepares again)",
  "ended --refuse--> ended": "as ended --ready-->",
  "ended --step--> ended": "the clock steps a playing playback only (TrackPlayer.step returns before any event otherwise)",
  "idle --pause--> idle": "⏸ acts on the active playback; idle, there is none (TrackPlayback.pause returns null)",
  "idle --step--> idle": "as ended --step-->",
  "idle --stop--> idle": "stop acts on the active playback; idle, there is none",
  "paused --step--> paused": "as ended --step-->",
  "preparing --step--> preparing": "as ended --step-->",
  "refused --pause--> refused": "refused, the playback is let go at once (release): ⏸ finds no active one",
  "refused --ready--> refused": "a refusal ends its preparation: no other outcome pending",
  "refused --refuse--> refused": "as refused --ready-->",
  "refused --step--> refused": "as ended --step-->",
  "refused --stop--> idle": "as refused --pause-->: ⌫ finds no active playback; ▶ again starts from refused",
  // (10 Dec 2026: a preparation is asked only when a playback starts again — idle, ended, refused —; playing or paused, none of its
  // own is pending, and an older one's outcome is dropped by its generation)
  "paused --ready--> paused": "playing or paused, no preparation of its own is pending",
  "paused --refuse--> paused": "as paused --ready-->",
  "playing --ready--> playing": "as paused --ready-->",
  "playing --refuse--> playing": "as paused --ready-->",
};
/** Paths beyond the depth, each a second playback after a first: the camera given back to what it looked at before the second,
 *  the drone aimed again only by it, the date given back the player's of then. */
const DEEP_PATHS: string[][] = [
  ["▶ready", "⌫", "look:moon", "▶ready", "⌫"],
  ["gisFlight", "▶ready", "⌫", "craft", "▶ready", "craft", "frames"],
  ["▶ready", "flightTime", "frames", "⌫", "date+1h", "▶ready", "frames", "⌫"],
];
const kmz = new Uint8Array(await Bun.file(join(import.meta.dir, "../fixtures/drone/concorde.kmz")).arrayBuffer());
const DATE0 = Date.UTC(2026, 11, 10, 12);
const seen = new Set<string>();
const badSteps: string[] = [];

/** a second timed track, a KML gx:Track alone (its heights over the sea: the geoid given), 10 s — ▶ on it stops the first */
const walkKml = `<kml xmlns:gx="http://www.google.com/kml/ext/2.2"><Document><Placemark><name>walk</name><gx:Track>
  <altitudeMode>absolute</altitudeMode>
  <when>2026-06-11T16:00:00Z</when><when>2026-06-11T16:00:10Z</when>
  <gx:coord>2.32 48.865 100</gx:coord><gx:coord>2.321 48.865 110</gx:coord></gx:Track></Placemark></Document></kml>`;

interface Cam {
  target: string;
  view: string;
  mode: string;
  /** framings asked (a select with focus) since the last action */
  framed: number;
  /** the drone the session put the camera on (null: given back) */
  aimed: string | null;
}
interface Prep {
  res: (missing: string | null) => void;
  rej: (e: Error) => void;
  done: boolean;
  /** what it answered: all in, given up with what was missing, failed */
  outcome?: "ready" | "missing" | "fail";
}
interface W {
  g: GisService;
  S: DroneSession;
  api: ReturnType<typeof gisApi>;
  tars: (a: Record<string, unknown>) => Promise<unknown>;
  /** TARS's `gis` tool, any action */
  tarsGis: (a: Record<string, unknown>) => Promise<unknown>;
  sid: string;
  fid: string;
  fid2: string;
  cam: Cam;
  /** the craft flown (none: the free camera) and « GIS data » in flight */
  ship: boolean;
  gisFlight: boolean;
  /** the layer removed */
  removed: boolean;
  /** the scene's date, and the one the player set (what a playback gives back) */
  date: number;
  playerDate: number;
  /** what the camera looked at, its view and mode, when the playback put it on the drone (what a stop gives back) */
  before: { target: string; view: string; mode: string } | null;
  /** the scene's preparations under way (main.ts: prepareRoute, given up after 45 s) — settled by the actions `prep:*` */
  pending: Prep[];
  /** the latest preparation asked */
  current: Prep | null;
  /** the preparations the last action answered */
  answered: Prep[];
}

const flush = async () => {
  for (let k = 0; k < 4; k++) await Promise.resolve();
};
let answered: Prep[] = [];
const settle = (p: Prep, ok: boolean, missing: string | null = null) => {
  p.done = true;
  p.outcome = !ok ? "fail" : missing ? "missing" : "ready";
  answered.push(p);
  if (ok) p.res(missing);
  else p.rej(new Error("no ground"));
};

async function setup(): Promise<W> {
  const g = new GisService(memoryStore(), null);
  const sid = await g.addFile("concorde.kmz", kmz);
  const fid = g.trackFeatures()[0]!.id;
  await g.addFile("walk.kml", walkKml);
  const fid2 = g.trackFeatures().find((f) => f.id !== fid)!.id;
  const w = {
    g,
    sid,
    fid,
    fid2,
    ship: false,
    gisFlight: false,
    removed: false,
    date: DATE0,
    playerDate: DATE0,
    before: null,
    pending: [],
    current: null,
  } as unknown as W;
  w.cam = { target: "earth", view: "around", mode: "free", framed: 0, aimed: null };
  w.S = new DroneSession({
    trackOf: (id) => g.trackOf(id, () => 50),
    kept: (id) => g.trackPlays[id],
    keep: (id, k) => g.keepTrackPlay(id, k),
    prepare: () =>
      new Promise((res, rej) => {
        const p = { res, rej, done: false };
        w.pending.push(p);
        w.current = p;
      }),
    hidden: () => (w.ship && !w.gisFlight) || !g.layers.size,
    dateNow: () => w.date,
    setDate: (ms) => void (w.date = ms),
    camera: {
      target: () => w.cam.target,
      subjectView: () => w.cam.view,
      setSubjectView: (v) => void (w.cam.view = v),
      mode: () => w.cam.mode,
      setMode: (m) => void (w.cam.mode = m),
      piloting: () => w.ship,
      select: (t, o) => {
        w.cam.target = t;
        w.cam.aimed = t.startsWith("drn:") ? t : null;
        if (o.focus) w.cam.framed++;
      },
      // (the specification's own record, made in the world — a replayed path runs no check —: what the camera was on, its view
      // and mode, when a playback first moved it; its first move is this cut)
      cut: () => {
        if (!w.before && !w.cam.target.startsWith("drn:")) w.before = { target: w.cam.target, view: w.cam.view, mode: w.cam.mode };
      },
      refresh: () => {},
    },
  });
  // (as main.ts: the layers changed, the players of tracks gone dropped)
  g.on((e) => {
    if (e === "changed") w.S.playback.prune((id) => !!g.features.get(id)?.track?.length);
  });
  for (const id of [fid, fid2])
    w.S.playback.player(id)!.onStep = (s) => {
      seen.add(edgeKey(s.from, s.event, s.to));
      if (!TRACK_PLAY_MACHINE.allows(s.from, s.event, s.to)) badSteps.push(edgeKey(s.from, s.event, s.to));
    };
  w.api = gisApi(g, { isOpen: false, show() {}, hide() {} }, { why: () => null, marks: () => 0, playback: w.S.playback });
  const host = { gis: w.api, log: () => [], camera: {}, settings: {}, tools: {} } as unknown as GameHost;
  const tool = gameTools(host).find((t) => t.name === "gis")!;
  w.tarsGis = (a) => tool.run(a, new AbortController().signal) as Promise<unknown>;
  w.tars = (a) => w.tarsGis({ action: "track", ...a });
  return w;
}

/** the game's frames: 2 s at 0.1 s a frame */
const frames = async (w: W, n = 20) => {
  await flush();
  for (let i = 0; i < n; i++) w.S.frame(0.1);
};

const ACTIONS: ExploreAction<W>[] = [
  // the layer's ▶ (the panel and __bh call the same member) and TARS's « rejoue le vol »
  { id: "▶", run: async (w) => void (w.api.track.play(w.fid), await flush()) },
  { id: "tars:play", run: async (w) => void (await w.tars({ track_op: "play", id: w.fid }), await flush()) },
  // (▶ on a scene already prepared — its cells kept —: playing at once)
  {
    id: "▶ready",
    run: async (w) => {
      w.api.track.play(w.fid);
      await flush();
      for (const p of w.pending.splice(0)) settle(p, true);
      await flush();
    },
  },
  // ▶ on the other track
  { id: "▶2", run: async (w) => void (w.api.track.play(w.fid2), await flush()) },
  { id: "⏸", run: (w) => void w.api.track.pause() },
  // (5 s before its end: ×4 and a frames' 2 s reach it)
  { id: "drag:120", run: (w) => void w.api.track.seek(120, w.fid) },
  { id: "drag:77", run: (w) => void w.api.track.seek(77, w.fid) },
  { id: "drag:end", run: (w) => void w.api.track.seek(1e6, w.fid) },
  { id: "tars:×4", run: async (w) => void (await w.tars({ track_op: "set", speed: 4, id: w.fid })) },
  // (a speed not of the list: refused, nothing changed)
  { id: "tars:×3", run: async (w) => void (await w.tars({ track_op: "set", speed: 3, id: w.fid })) },
  { id: "view:chase", run: (w) => void w.api.track.set({ view: "chase" }, w.fid) },
  { id: "view:around", run: (w) => void w.api.track.set({ view: "around" }, w.fid) },
  { id: "view:gimbal", run: (w) => void w.api.track.set({ view: "gimbal" }, w.fid) },
  { id: "flightTime", run: (w) => void w.api.track.set({ flightTime: !w.S.playback.row(w.fid)?.settings.flightTime }, w.fid) },
  // ⌫ (releaseControls / stopCinematic: main.ts calls the session's stop)
  { id: "⌫", run: (w) => w.S.stop() },
  // the camera put elsewhere by the player (a body chosen)
  { id: "look:moon", run: (w) => void (w.cam.target = "moon") },
  // the player's own date (the time panel), while nothing plays
  {
    id: "date+1h",
    run: (w) => {
      if (w.S.playback.active) return;
      w.date += 3_600_000;
      w.playerDate = w.date;
    },
  },
  // a craft taken (K), stowed; « GIS data » in flight
  {
    id: "craft",
    run: (w) => {
      w.ship = !w.ship;
      w.cam.target = w.ship ? "ship" : w.cam.target;
    },
  },
  { id: "gisFlight", run: (w) => void (w.gisFlight = !w.gisFlight) },
  {
    id: "remove",
    run: (w) => {
      if (w.removed) return;
      w.g.remove(w.sid);
      w.removed = true;
    },
  },
  // the track's own switch in the explorer (a document's objects shown or hidden one by one): hidden by `__bh.gis.show`, shown
  // again by TARS's show — the panel's checkbox calls the service's same member
  { id: "hide", run: (w) => void (!w.removed && w.api.show(w.fid, false)) },
  { id: "tars:show", run: async (w) => void (!w.removed && (await w.tarsGis({ action: "show", id: w.fid, on: true }))) },
  { id: "frames", run: (w) => frames(w) },
  // the scene's preparation: all in, given up with what is missing, failed; the oldest of two answering late
  { id: "prep:ready", run: async (w) => void (w.pending.splice(0).forEach((p) => settle(p, true)), await flush()) },
  { id: "prep:missing", run: async (w) => void (w.pending.splice(0).forEach((p) => settle(p, true, "cells 3/9")), await flush()) },
  { id: "prep:fail", run: async (w) => void (w.pending.splice(0).forEach((p) => settle(p, false)), await flush()) },
  {
    id: "prep:old-ready",
    run: async (w) => void (w.pending.length >= 2 && settle(w.pending.shift()!, true), await flush()),
  },
  {
    id: "prep:old-fail",
    run: async (w) => void (w.pending.length >= 2 && settle(w.pending.shift()!, false), await flush()),
  },
];

type Snap = {
  craft: boolean;
  target: string;
  mode: string;
  aimed: string | null;
  date: number;
  active: string | null;
  view: string;
  settings: string;
  flightTime: boolean;
};
const snap = (w: W): Snap => {
  const r = w.removed ? null : w.S.playback.row(w.fid);
  return {
    craft: w.ship,
    target: w.cam.target,
    mode: w.cam.mode,
    aimed: w.cam.aimed,
    date: w.date,
    active: w.S.playback.active,
    view: w.cam.view,
    settings: JSON.stringify(r?.settings ?? null),
    flightTime: r?.settings.flightTime === true,
  };
};

function check(w: W, act: string, before?: unknown): { id: string; why: string }[] {
  // (the check after the moment flown is told « <action>:settled »)
  const action = act.replace(/:settled$/, "");
  const v: { id: string; why: string }[] = [];
  const b = before as Snap | undefined;
  const P = w.S.playback;
  const hidden = (w.ship && !w.gisFlight) || !w.g.layers.size;
  const now = w.S.now();
  const row = w.removed ? null : P.row(w.fid);
  const A = P.active ? P.row(P.active) : null;
  // TRK-6
  if (hidden && now) v.push({ id: "TRK-6:GIS-HIDDEN", why: `the GIS hidden, the drone ${now.id} published` });
  // TRK-1
  if (now && A) {
    const want = trackPose(now.track, A.t);
    const d = Math.hypot(now.pose.p[0] - want.p[0], now.pose.p[1] - want.p[1], now.pose.p[2] - want.p[2]);
    if (d > 1e-6 || Math.abs(now.pose.yaw - want.yaw) > 1e-9)
      v.push({ id: "TRK-1:POSE", why: `published ${d.toFixed(6)} m and ${(now.pose.yaw - want.yaw).toFixed(9)}° off the track at ${A.t}` });
  }
  if (A && !w.ship && w.cam.target === droneSubject(A.id)) {
    // (on the drone: aboard in the gimbal's view, in orbit about it in « around »)
    if (A.settings.view === "gimbal" && w.cam.view !== "aboard")
      v.push({ id: "TRK-1:POSE", why: `the gimbal's view, the camera on the drone ${w.cam.view}` });
    if (A.settings.view === "around" && w.cam.mode !== "orbit")
      v.push({ id: "TRK-1:POSE", why: `the view about the drone, the camera's mode ${w.cam.mode}` });
  }
  // (▶ without a craft puts the camera on the drone)
  const asked = action === "▶2" ? w.fid2 : w.fid;
  if (/^(▶|tars:play)/.test(action) && A?.id === asked && !w.ship && w.cam.target !== droneSubject(A.id))
    v.push({ id: "TRK-1:POSE", why: `${action}: the camera left on ${w.cam.target}` });
  // (a playback plays once its own preparation answered: the latest pending, it is still preparing; what was left said)
  if (A && w.current && !w.current.done && A.state !== "preparing" && A.state !== "paused")
    v.push({ id: "TRK-1:POSE", why: `${A.state} while its preparation has not answered` });
  if (A?.state === "preparing" && A.missing !== null) v.push({ id: "TRK-1:POSE", why: `preparing, the last one's « ${A.missing} » said` });
  if (action === "prep:missing" && w.current && answered.includes(w.current) && A?.state === "playing" && A.missing !== "cells 3/9")
    v.push({ id: "TRK-1:POSE", why: `given up with « cells 3/9 » missing, the row says ${A.missing}` });
  // (one playback: the other tracks' players idle or refused)
  for (const id of [w.fid, w.fid2]) {
    const s = id === P.active ? null : P.player(id)?.state;
    if (s && s !== "idle" && s !== "refused")
      v.push({ id: "TRK-1:POSE", why: `${id === w.fid ? "track 1" : "track 2"} ${s}, not the one played` });
  }
  // TRK-2
  if (action === "⌫") {
    if (P.active || now) v.push({ id: "TRK-2:BACKSPACE", why: `after ⌫: ${P.active} active, ${now?.id} published` });
    if (w.cam.target.startsWith("drn:")) v.push({ id: "TRK-2:BACKSPACE", why: `after ⌫: the camera still on ${w.cam.target}` });
    if (w.cam.framed) v.push({ id: "TRK-2:BACKSPACE", why: `after ⌫: the camera framed again (${w.cam.framed}), not left at its pose` });
  }
  // (stopped with the camera on the drone: on what it looked at before, in its mode)
  if (b?.active && !P.active && b.target === droneSubject(b.active) && w.before) {
    if (w.cam.target !== w.before.target || w.cam.mode !== w.before.mode)
      v.push({
        id: "TRK-2:BACKSPACE",
        why: `stopped: the camera on ${w.cam.target} (${w.cam.mode}), before on ${w.before.target} (${w.before.mode})`,
      });
  }
  // TRK-3
  if (b && w.ship !== b.craft && action !== "craft") v.push({ id: "TRK-3:OWNS-NOTHING", why: `the craft changed by ${action}` });
  if (!P.active && w.date !== w.playerDate)
    v.push({ id: "TRK-3:OWNS-NOTHING", why: `no playback, the scene's date left ${w.date - w.playerDate} ms off the player's` });
  if (P.active && !A?.settings.flightTime && b && w.date !== b.date && !b.active)
    v.push({ id: "TRK-3:OWNS-NOTHING", why: `« heure du vol » off, the date moved by ${action}` });
  if (!P.active && !w.cam.target.startsWith("drn:") && w.cam.view === "aboard")
    v.push({ id: "TRK-3:OWNS-NOTHING", why: `no drone played, the camera left aboard (${w.cam.target})` });
  // (« heure du vol »: the scene's date the flight's, within the second the scene's own clock runs between)
  const T = P.pose()?.track;
  if (action === "frames" && A?.state === "playing" && A.settings.flightTime && T && Math.abs(w.date - (T.start + A.t * 1000)) >= 1000)
    v.push({ id: "TRK-3:OWNS-NOTHING", why: `« heure du vol »: the scene ${w.date - (T.start + A.t * 1000)} ms off the flight` });
  // TRK-7
  if (row) {
    const k = w.g.trackPlays[w.fid];
    const s = row.settings;
    if (k && (k.speed !== s.speed || k.view !== s.view || k.loop !== s.loop || k.flightTime !== s.flightTime))
      v.push({ id: "TRK-7:KEPT", why: `kept ${JSON.stringify(k)}, played ${JSON.stringify(s)}` });
    // (its time kept whenever it stands still)
    if (k && row.state !== "playing" && row.state !== "preparing" && Math.abs(k.t - row.t) > 1e-9)
      v.push({ id: "TRK-7:KEPT", why: `${row.state} at ${row.t}, kept at ${k.t}` });
    // (each order's setting taken; a refused one changes nothing)
    const want: Record<string, () => boolean> = {
      "tars:×4": () => s.speed === 4,
      "view:chase": () => s.view === "chase",
      "view:around": () => s.view === "around",
      "view:gimbal": () => s.view === "gimbal",
      flightTime: () => s.flightTime === !b?.flightTime,
      "tars:×3": () => JSON.stringify(s) === b?.settings,
    };
    if (want[action] && !want[action]!()) v.push({ id: "TRK-7:KEPT", why: `${action}: the settings ${JSON.stringify(s)}` });
  }
  // TRK-4
  if (row && (row.t < 0 || row.t > row.duration)) v.push({ id: "TRK-4:BOUNDED", why: `t ${row.t} out of 0…${row.duration}` });
  if (now && A) {
    const inGap = trackGaps(now.track).some(([a, c]) => A.t > a && A.t < c);
    if (inGap !== !!now.pose.gap) v.push({ id: "TRK-4:BOUNDED", why: `t ${A.t}: in a gap ${inGap}, the pose says ${now.pose.gap}` });
  }
  // TRK-5
  if (action === "frames" && P.active && (hidden || (w.removed && P.active === w.fid)))
    v.push({ id: "TRK-5:STOPS", why: `a frame with the GIS hidden (${hidden}) or the layer removed (${w.removed}): still ${P.active}` });
  if (action === "remove" && b?.active === w.fid && P.active === w.fid)
    v.push({ id: "TRK-5:STOPS", why: "its layer removed, still played" });
  if (action === "craft" && b && w.ship && w.gisFlight && b.active !== P.active)
    v.push({ id: "TRK-5:STOPS", why: `a craft taken with « GIS data »: the playback ${b.active} → ${P.active}` });
  if (w.ship && w.cam.target.startsWith("drn:")) v.push({ id: "TRK-5:STOPS", why: `a craft flown, the camera taken to ${w.cam.target}` });
  // (a stop the player did not ask: for a reason — the GIS hidden, the camera taken off the drone —, said in its row; ⌫'s says nothing)
  if (action === "frames" && b?.active && !P.active) {
    const r = b.active === w.fid ? row : P.row(b.active);
    const off = !b.craft && b.aimed === droneSubject(b.active) && b.target !== b.aimed;
    const gone = b.active === w.fid && (w.removed || w.g.hiddenFeatures.has(w.fid));
    if (!hidden && !off && !gone) v.push({ id: "TRK-5:STOPS", why: `stopped by a frame for nothing (${r?.why ?? "no reason"})` });
    else if (r?.state === "idle" && !r.why) v.push({ id: "TRK-5:STOPS", why: "stopped by a frame without saying why" });
  }
  if (action === "⌫" && b?.active) {
    const r = P.row(b.active);
    if (r?.why) v.push({ id: "TRK-5:STOPS", why: `⌫'s stop said « ${r.why} »` });
  }
  if (action === "frames" && P.active && !w.ship && w.cam.aimed === droneSubject(P.active) && w.cam.target !== w.cam.aimed)
    v.push({ id: "TRK-5:STOPS", why: `the camera taken off the drone (on ${w.cam.target}), still played` });
  // TRK-8: the track hidden by its own switch — not among the tracks shown, ▶ on it plays nothing, playing it stops at the next
  // frame (said); shown again, ▶ plays it; its switch kept with the project, the same through __bh and TARS
  const trackHidden = !w.removed && w.g.hiddenFeatures.has(w.fid);
  if (!w.removed) {
    const listed = w.g.trackFeatures().some((f) => f.id === w.fid);
    if (listed === trackHidden) v.push({ id: "TRK-8:HIDDEN", why: `hidden ${trackHidden}, among the tracks shown ${listed}` });
    if (w.api.hiddenFeatures().includes(w.fid) !== trackHidden)
      v.push({ id: "TRK-8:HIDDEN", why: `__bh says hidden ${!trackHidden}, the switch ${trackHidden}` });
  }
  if (action === "hide" && !w.removed && !trackHidden) v.push({ id: "TRK-8:HIDDEN", why: "hidden by __bh, still shown" });
  if (action === "tars:show" && !w.removed && trackHidden) v.push({ id: "TRK-8:HIDDEN", why: "shown by TARS, still hidden" });
  if (trackHidden && /^(▶|tars:play)/.test(action) && action !== "▶2" && b?.active !== w.fid && P.active === w.fid)
    v.push({ id: "TRK-8:HIDDEN", why: `${action}: a track hidden played` });
  if (action === "frames" && trackHidden && (P.active === w.fid || now?.id === w.fid))
    v.push({ id: "TRK-8:HIDDEN", why: `a frame with the track hidden: still ${P.active}, ${now?.id ?? "nothing"} published` });
  return v;
}

const spec = (depth = DEPTH) => ({
  setup,
  actions: ACTIONS,
  key: (w: W) => {
    const r = w.removed ? null : w.S.playback.row(w.fid);
    return [
      r?.state ?? "gone",
      w.S.playback.active === w.fid2 ? w.S.playback.row(w.fid2)?.state : "-",
      w.pending.length,
      w.current?.done,
      r ? Math.round(r.t) : -1,
      r?.settings.speed,
      r?.settings.view,
      r?.settings.flightTime,
      w.ship,
      w.gisFlight,
      w.cam.target,
      w.cam.view,
      w.cam.mode,
      w.before?.target,
      w.date === w.playerDate,
      // (what the last preparation left: the playback's own, hidden while it is not shown)
      (w.S.playback as unknown as { missing: string | null }).missing,
      w.playerDate === DATE0,
      w.g.hiddenFeatures.has(w.fid),
    ].join("|");
  },
  before: (w: W) => {
    w.cam.framed = 0;
    answered = [];
    return snap(w);
  },
  check,
  // (no playback: the record of the camera before it dropped — after the « now » check, in replays too)
  settle: (w: W) => {
    if (!w.S.playback.active) w.before = null;
  },
  depth,
});

describe("PLAN-DRONE-AAA D6 — a drone's flight played, on the real playback, its session, __bh and TARS", () => {
  test(`TRK-1…6 and the machine: every sequence of the entries up to depth ${DEPTH}`, async () => {
    seen.clear();
    badSteps.length = 0;
    const r = await exploreAsync(spec());
    const cov = coverageOf(TRACK_PLAY_MACHINE, seen);
    // (beyond the depth: second playbacks, where what the first left must not linger — judged by the same invariants)
    const deep: string[] = [];
    for (const path of DEEP_PATHS) {
      const w = await setup();
      const s = spec();
      for (const [i, id] of path.entries()) {
        const b = s.before(w);
        await ACTIONS.find((a) => a.id === id)!.run(w);
        for (const x of check(w, id, b)) deep.push(`${x.id} ${x.why} ← ${path.slice(0, i + 1).join(" ")}`);
        s.settle(w);
        for (const x of check(w, `${id}:settled`, b)) deep.push(`${x.id} ${x.why} ← ${path.slice(0, i + 1).join(" ")} (settled)`);
      }
    }

    console.log(
      `track-play: ${r.states} states, ${r.transitions} transitions, ${r.replays} replays, ${Math.round(r.ms)} ms; edges seen ${seen.size}; holes ${cov.holes.join(" · ") || "none"}`,
    );
    const by = (id: string) => r.counterexamples.filter((c) => c.invariant === id).map((c) => `${c.why} ← ${c.path.join(" ")}`);
    expect({
      "TRK-1": by("TRK-1:POSE"),
      "TRK-2": by("TRK-2:BACKSPACE"),
      "TRK-3": by("TRK-3:OWNS-NOTHING"),
      "TRK-4": by("TRK-4:BOUNDED"),
      "TRK-5": by("TRK-5:STOPS"),
      "TRK-6": by("TRK-6:GIS-HIDDEN"),
      "TRK-7": by("TRK-7:KEPT"),
      "TRK-8": by("TRK-8:HIDDEN"),
      deep: [...new Set(deep)],
      "TRK-MACHINE": [...new Set(badSteps)],
      // (every edge of the machine made by the authority, or declared out of its reach)
      "TRK-COVERED": cov.holes.filter((k) => !(k in TRACK_PLAY_GUARDED)),
      "TRK-GUARDED": Object.keys(TRACK_PLAY_GUARDED).filter((k) => !cov.holes.includes(k)),
      thrown: r.thrown.map((x) => `${x.error} ← ${x.path.join(" ")}`),
    }).toEqual({
      "TRK-1": [],
      "TRK-2": [],
      "TRK-3": [],
      "TRK-4": [],
      "TRK-5": [],
      "TRK-6": [],
      "TRK-7": [],
      "TRK-8": [],
      deep: [],
      "TRK-MACHINE": [],
      "TRK-COVERED": [],
      "TRK-GUARDED": [],
      thrown: [],
    });
  }, 600_000);

  // the positive witnesses (VERIFICATION-FORMELLE rule 3): each a defect put in the real code for the run, seen by its invariant
  // (the negative witness: the run above, 0 counterexamples on the code as it is)
  const sees = async (id: string, depth: number, put: () => () => void) => {
    const undo = put();
    try {
      const r = await exploreAsync(spec(depth));
      return r.counterexamples.some((c) => c.invariant === id);
    } finally {
      undo();
    }
  };
  const swap = <T extends object, K extends keyof T>(o: T, k: K, f: (was: T[K]) => T[K]) => {
    const was = o[k];
    o[k] = f(was);
    return () => void (o[k] = was);
  };
  const S = DroneSession.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  test("witness TRK-6: the drone published though the GIS is hidden", async () => {
    expect(
      await sees("TRK-6:GIS-HIDDEN", 3, () =>
        swap(
          S,
          "now",
          () =>
            function (this: DroneSession) {
              return this.playback.pose();
            },
        ),
      ),
    ).toBe(true);
  }, 120_000);
  test("witness TRK-5: the frame that no longer stops (GIS hidden, layer removed, camera taken off)", async () => {
    expect(
      await sees("TRK-5:STOPS", 3, () =>
        swap(
          S,
          "frame",
          () =>
            function (this: DroneSession, dt: unknown) {
              this.playback.frame(dt as number);
            },
        ),
      ),
    ).toBe(true);
  }, 120_000);
  test("witness TRK-8: a hidden track still given to its playback", async () => {
    const G = GisService.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    expect(
      await sees("TRK-8:HIDDEN", 3, () =>
        swap(
          G,
          "trackOf",
          (was) =>
            function (this: GisService, id: unknown, ...rest: unknown[]) {
              const h = this.hiddenFeatures;
              this.hiddenFeatures = new Set();
              try {
                return was.call(this, id, ...rest);
              } finally {
                this.hiddenFeatures = h;
              }
            },
        ),
      ),
    ).toBe(true);
  }, 120_000);
  test("witness TRK-2: ⌫ that stops nothing", async () => {
    expect(await sees("TRK-2:BACKSPACE", 2, () => swap(S, "stop", () => () => {}))).toBe(true);
  }, 120_000);
  test("witness TRK-3: the camera's view not given back (left aboard)", async () => {
    expect(
      await sees("TRK-3:OWNS-NOTHING", 2, () =>
        swap(
          S,
          "aim",
          (was) =>
            function (this: DroneSession, id: unknown, v: unknown) {
              const C = (this as unknown as { d: { camera: { subjectView(): string; setSubjectView(x: string): void } } }).d.camera;
              const keep = C.subjectView();
              was.call(this, id, v);
              if (id === null) C.setSubjectView(keep);
            },
        ),
      ),
    ).toBe(true);
  }, 120_000);
  test("witness TRK-1: the drone published 1 m off its track", async () => {
    const P = TrackPlayback.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    expect(
      await sees("TRK-1:POSE", 2, () =>
        swap(
          P,
          "pose",
          (was) =>
            function (this: TrackPlayback) {
              const r = was.call(this) as ReturnType<TrackPlayback["pose"]>;
              return r ? { ...r, pose: { ...r.pose, p: [r.pose.p[0] + 1, r.pose.p[1], r.pose.p[2]] } } : r;
            },
        ),
      ),
    ).toBe(true);
  }, 120_000);
  test("witness TRK-4: a time dragged beyond the flight, not clamped", async () => {
    const T = TrackPlayer.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    expect(
      await sees("TRK-4:BOUNDED", 1, () =>
        swap(
          T,
          "seek",
          () =>
            function (this: TrackPlayer, t: unknown) {
              this.set.t = t as number;
              return this.state;
            },
        ),
      ),
    ).toBe(true);
  }, 120_000);
});
