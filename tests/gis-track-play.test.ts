import { expect, test } from "bun:test";
import { makeTrack, trackPose } from "../src/gis/track";
import { TRACK_PLAY_DEFAULT, type TrackPlayStep, TrackPlayer, trackPlayPatch } from "../src/gis/track-play";
import { TRACK_PLAY_MACHINE } from "../src/verify/machines/track-play";

// PLAN-DRONE-AAA D2: the playback's automaton (gis/track-play.ts) — its clock (game's dt, at most 0.25 s a step, its speed, once or
// looped), its states inside its declared machine (src/verify/machines/track-play.ts), its settings checked.

/** a 20 s straight flight over the Concorde, 1 Hz, heading east */
function flight() {
  const n = 21;
  const t = Array.from({ length: n }, (_, i) => i);
  return makeTrack({
    id: "f",
    name: "test",
    start: Date.UTC(2026, 5, 21, 12),
    t,
    lat: t.map(() => 48.8656),
    lon: t.map((s) => 2.3212 + s * 1e-4),
    h: t.map(() => 120),
    yaw: t.map(() => 90),
    pitch: t.map(() => 0),
    roll: t.map(() => 0),
    camYaw: t.map(() => 90),
    camPitch: t.map(() => -30),
    camRoll: t.map(() => 0),
    source: "kerr-drone",
    heights: "exact",
  });
}

function watched(p: TrackPlayer) {
  const steps: TrackPlayStep[] = [];
  p.onStep = (s) => steps.push(s);
  return steps;
}

test("the machine itself: every state reachable, every event used", () => {
  expect(TRACK_PLAY_MACHINE.problems()).toEqual([]);
});

test("▶ prepares, then plays; its clock the game's, at most 0.25 s a step, times its speed", () => {
  const p = new TrackPlayer(flight());
  const steps = watched(p);
  expect(p.play()).toBe("preparing");
  expect(p.step(1)).toBe(false);
  expect(p.ready()).toBe("playing");
  p.step(0.1);
  expect(p.set.t).toBeCloseTo(0.1, 12);
  // (a long frame: no leap)
  p.step(5);
  expect(p.set.t).toBeCloseTo(0.35, 12);
  // (the game paused: dt 0, nothing moves)
  expect(p.step(0)).toBe(false);
  p.set.speed = 4;
  p.step(0.1);
  expect(p.set.t).toBeCloseTo(0.75, 12);
  for (const s of steps) expect(TRACK_PLAY_MACHINE.allows(s.from, s.event, s.to)).toBe(true);
});

test("once: ended at the end, ▶ from the start again; looped: around", () => {
  const p = new TrackPlayer(flight(), { speed: 8 });
  const steps = watched(p);
  p.play();
  p.ready();
  let k = 0;
  while (p.state === "playing" && k++ < 100) p.step(0.25);
  expect(p.state).toBe("ended");
  expect(p.set.t).toBe(20);
  expect(p.play()).toBe("preparing");
  expect(p.set.t).toBe(0);
  p.ready();
  p.set.loop = true;
  for (let i = 0; i < 11; i++) p.step(0.25);
  expect(p.state).toBe("playing");
  expect(p.set.t).toBeCloseTo(22 - 20, 9);
  for (const s of steps) expect(TRACK_PLAY_MACHINE.allows(s.from, s.event, s.to)).toBe(true);
});

test("⏸, the time dragged, ⌫: the states the machine allows; ended dragged back is paused", () => {
  const p = new TrackPlayer(flight());
  const steps = watched(p);
  p.play();
  expect(p.pause()).toBe("idle");
  p.play();
  p.ready();
  expect(p.pause()).toBe("paused");
  expect(p.step(0.2)).toBe(false);
  expect(p.seek(12.5)).toBe("paused");
  expect(p.set.t).toBe(12.5);
  expect(p.seek(99)).toBe("paused");
  expect(p.set.t).toBe(20);
  expect(p.play()).toBe("playing");
  p.step(0.1);
  expect(p.state).toBe("ended");
  expect(p.seek(3)).toBe("paused");
  expect(p.stop()).toBe("idle");
  expect(p.set.t).toBe(3);
  p.play();
  expect(p.refuse("no ground")).toBe("refused");
  expect(p.why).toBe("no ground");
  expect(p.active).toBe(false);
  expect(p.play()).toBe("preparing");
  expect(p.why).toBe(null);
  for (const s of steps) expect(TRACK_PLAY_MACHINE.allows(s.from, s.event, s.to)).toBe(true);
});

test("negative witness: a step the machine forbids is seen", () => {
  expect(TRACK_PLAY_MACHINE.allows("idle", "step", "playing")).toBe(false);
  expect(TRACK_PLAY_MACHINE.allows("paused", "step", "ended")).toBe(false);
  expect(TRACK_PLAY_MACHINE.allows("refused", "ready", "playing")).toBe(false);
});

test("the pose is the track's at the playback's time, and a frame beyond it while playing", () => {
  const T = flight();
  const p = new TrackPlayer(T, { t: 7.25 });
  expect(p.pose().p).toEqual(trackPose(T, 7.25).p);
  p.play();
  p.ready();
  expect(p.pose(0.5).t).toBeCloseTo(7.75, 12);
  p.pause();
  expect(p.pose(0.5).t).toBeCloseTo(7.25, 12);
  expect(p.date).toBe(T.start + 7250);
});

test("the settings checked: speeds of the list, known views, a time within the flight", () => {
  expect(trackPlayPatch({ speed: 4, view: "chase", loop: 1, flightTime: true, t: 3 }, 20)).toEqual({
    speed: 4,
    view: "chase",
    loop: true,
    flightTime: true,
    t: 3,
  });
  expect(typeof trackPlayPatch({ speed: 3 }, 20)).toBe("string");
  expect(typeof trackPlayPatch({ view: "cockpit" }, 20)).toBe("string");
  expect(typeof trackPlayPatch({ t: 21 }, 20)).toBe("string");
  expect(typeof trackPlayPatch({ t: Number.NaN }, 20)).toBe("string");
  expect(TRACK_PLAY_DEFAULT.view).toBe("gimbal");
  expect(TRACK_PLAY_DEFAULT.flightTime).toBe(false);
  // (a kept time beyond a shorter flight: clamped)
  expect(new TrackPlayer(flight(), { t: 99 }).set.t).toBe(20);
});
