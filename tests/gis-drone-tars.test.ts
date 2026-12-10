// PLAN-DRONE-AAA D5: TARS's orders on a drone's flight — « rejoue le vol », « pause », « deux fois plus vite », « va à la photo 3 »,
// « montre le scan » — are `__bh.gis`'s own calls (VERIFICATION-FORMELLE §3.2: one action, the same through the panel, `__bh` and
// TARS). Two twin worlds, each the real GisService with the workshop's synthetic package and the real TrackPlayback behind the real
// `gisApi`: one driven by TARS's `gis` tool, the other by `__bh.gis`; after each step their playbacks are the same, and each refusal
// is said by TARS as `__bh` says it. The photos' authority (main.ts photoLook) is a recorder here: TARS hands it the same calls.

import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { type GameHost, gameTools } from "../src/ai/game-tools";
import { gisApi } from "../src/gis/api";
import { GisService } from "../src/gis/service";
import { memoryStore } from "../src/gis/store";
import { TrackPlayback } from "../src/gis/track-playback";

const dir = join(import.meta.dir, "fixtures/drone");
const flightKmz = new Uint8Array(await Bun.file(join(dir, "concorde.kmz")).arrayBuffer());
const scanKmz = new Uint8Array(await Bun.file(join(dir, "eiffel-scan.kmz")).arrayBuffer());

type Call = [string, ...unknown[]];

async function world() {
  const calls: Call[] = [];
  const g = new GisService(memoryStore(), {
    why: () => null,
    goto: (f) => (calls.push(["goto", f.lat, f.lon, f.hM, f.aimLat, f.aimLon, f.aimH]), null),
    view: () => ({ fovV: 60, aspect: 16 / 9 }),
    ground: () => 33,
    aim: async () => ({ lat: 48.8656, lon: 2.3212 }),
  });
  await g.addFile("concorde.kmz", flightKmz);
  await g.addFile("eiffel-scan.kmz", scanKmz);
  const P = new TrackPlayback({
    trackOf: (id) => g.trackOf(id, null),
    kept: (id) => g.trackPlays[id],
    keep: (id, k) => g.keepTrackPlay(id, k),
    prepare: async () => null,
    camera: (id, view) => void calls.push(["camera", id, view]),
    sceneDate: (ms) => void calls.push(["date", ms]),
  });
  let viewing: string | null = null;
  const photos = {
    list: () => g.photoFeatures().map((f) => ({ id: f.id, name: f.name })),
    view: (id: string, o?: { opacity?: number; wipe?: number }) => {
      calls.push(["photo.view", id, o ?? {}]);
      if (!g.features.get(id)?.photo) return "not a photo";
      viewing = id;
      return null;
    },
    set: (o: { opacity?: number; wipe?: number }) => (calls.push(["photo.set", o]), viewing ? null : "no photo seen from"),
    close: () => void (calls.push(["photo.close"]), (viewing = null)),
    frame: (id: string, m: number) => (calls.push(["photo.frame", id, m]), m >= 2 && m <= 500 ? null : "frame: 2…500 m"),
    state: () => ({ viewing, opacity: 0.5, wipe: 0, box: null, drawn: 0 }),
  };
  const api = gisApi(g, { isOpen: false, show() {}, hide() {} }, { why: () => null, marks: () => 0, playback: P, photos });
  const host = { gis: api, log: () => [], camera: {}, settings: {}, tools: {} } as unknown as GameHost;
  const gis = gameTools(host).find((t) => t.name === "gis")!;
  const tars = async (a: Record<string, unknown>) =>
    (await gis.run({ action: "state", ...a }, new AbortController().signal)) as Record<string, unknown>;
  /** the game's frames: the playback's clock run (its preparation's promise settled first) */
  const frames = async (n: number, dt = 0.1) => {
    for (let k = 0; k < 3; k++) await Promise.resolve();
    for (let i = 0; i < n; i++) P.frame(dt);
  };
  return { g, P, api, tars, frames, calls };
}

/** a row as both sides compare it (the director's cuts and the camera's place aside: the same machine, the same clock) */
const rowOf = (r: unknown) => {
  if (!r || typeof r !== "object") return r;
  const { id, state, why, t, duration, settings } = r as Record<string, unknown>;
  return { id, state, why, t, duration, settings };
};

describe("TARS and __bh on a drone's flight (D5)", () => {
  test("« rejoue le vol », « pause », « deux fois plus vite », the time dragged, the view: the same playback both ways", async () => {
    const A = await world(); // TARS
    const B = await world(); // __bh
    const listed = await A.tars({ action: "track", track_op: "list" });
    expect(listed.ok).toBe(true);
    expect((listed.tracks as unknown[]).map(rowOf)).toEqual(B.api.track.list().map(rowOf));
    const fid = B.api.track.list()[0]!.id;
    expect(B.api.track.list()[0]!.name).toBe("Concorde (synthetic)");

    const steps: [Record<string, unknown>, () => unknown][] = [
      [{ track_op: "play", id: fid }, () => B.api.track.play(fid)],
      [{ track_op: "set", speed: 2 }, () => B.api.track.set({ speed: 2 })],
      [{ track_op: "pause" }, () => B.api.track.pause()],
      [{ track_op: "seek", t: 30 }, () => B.api.track.seek(30)],
      [{ track_op: "set", view: "chase", loop: true }, () => B.api.track.set({ view: "chase", loop: true })],
      [{ track_op: "play" }, () => B.api.track.play()],
      [{ track_op: "set", speed: 4, flight_time: true }, () => B.api.track.set({ speed: 4, flightTime: true })],
    ];
    for (const [order, direct] of steps) {
      const r = await A.tars({ action: "track", ...order });
      const d = direct();
      expect(r.ok).toBe(true);
      expect(rowOf(r.track ?? A.api.track.active())).toEqual(rowOf(d ?? B.api.track.active()));
      await A.frames(20);
      await B.frames(20);
      expect(rowOf(A.api.track.active())).toEqual(rowOf(B.api.track.active()));
    }
    expect(A.api.track.active()!.state).toBe("playing");
    expect(A.api.track.active()!.settings).toMatchObject({ speed: 4, view: "chase", loop: true, flightTime: true });
    // (the camera put on the drone the same way, the scene's date followed the same way)
    expect(A.calls.filter((c) => c[0] !== "goto")).toEqual(B.calls.filter((c) => c[0] !== "goto"));
    expect(A.calls.some((c) => c[0] === "camera" && c[1] === fid && c[2] === "chase")).toBe(true);
    expect(A.calls.some((c) => c[0] === "date")).toBe(true);

    // ⌫ — TARS's stop as __bh's: no playback left, the camera let go
    expect((await A.tars({ action: "track", track_op: "stop" })).ok).toBe(true);
    B.api.track.stop();
    expect(A.api.track.active()).toBeNull();
    expect(B.api.track.active()).toBeNull();
    expect(A.calls.at(-1)!.slice(0, 2)).toEqual(["camera", null]);
    expect(B.calls.at(-1)).toEqual(A.calls.at(-1)!);
    // (the settings kept with the project, the same on both)
    expect(A.g.trackPlays[fid]).toEqual(B.g.trackPlays[fid]!);
  });

  test("the refusals said by TARS as __bh says them", async () => {
    const A = await world();
    const B = await world();
    const refused = async (order: Record<string, unknown>, direct: () => unknown) => {
      const r = await A.tars({ action: "track", ...order });
      expect(r.ok).toBe(false);
      const d = direct();
      expect(typeof d).toBe("string");
      expect(r.error).toBe(d as string);
    };
    await refused({ track_op: "play", id: "nope" }, () => B.api.track.play("nope"));
    await refused({ track_op: "set", speed: 3 }, () => B.api.track.set({ speed: 3 }));
    await refused({ track_op: "set", view: "inside" }, () => B.api.track.set({ view: "inside" }));
    // (TARS's own: an argument the order needs)
    expect(await A.tars({ action: "track", track_op: "seek" })).toEqual({ ok: false, error: "seek needs t [s]" });
    expect((await A.tars({ action: "track", track_op: "pause" })).error).toBe("nothing playing");
    expect(B.api.track.pause()).toBeNull();
    expect((await A.tars({ action: "track", track_op: "fly" })).ok).toBe(false);
    // (nothing played on either side by a refusal)
    expect(A.api.track.active()).toBeNull();
    expect(B.api.track.active()).toBeNull();
    // (negative witness: a valid order is not taken for a refusal)
    expect((await A.tars({ action: "track", track_op: "set", speed: 0.5 })).ok).toBe(true);
  });

  test("« va à la photo 3 »: its id from the list, seen from it; the curtain, its frame, closed — the same calls", async () => {
    const A = await world();
    const B = await world();
    const L = (await A.tars({ action: "photo", photo_op: "list" })).photos as { id: string; name: string }[];
    expect(L).toEqual(B.api.photos.list() as never);
    expect(L).toHaveLength(3);
    const third = L[2]!.id;
    expect((await A.tars({ action: "photo", photo_op: "view", id: third, value: 0.7 })).ok).toBe(true);
    expect(B.api.photos.view(third, { opacity: 0.7 })).toBeNull();
    expect((await A.tars({ action: "photo", photo_op: "set", wipe: 0.5 })).ok).toBe(true);
    expect(B.api.photos.set({ wipe: 0.5 })).toBeNull();
    expect((await A.tars({ action: "photo", photo_op: "frame", id: third, frame_m: 40 })).ok).toBe(true);
    expect(B.api.photos.frame(third, 40)).toBeNull();
    expect((await A.tars({ action: "photo", photo_op: "close" })).ok).toBe(true);
    B.api.photos.close();
    expect(A.calls).toEqual(B.calls);
    expect(A.api.photos.state()!.viewing).toBeNull();
    // the refusals: not a photo, no photo seen from, a frame out of its range, an argument missing
    const fid = B.api.track.list()[0]!.id;
    expect(await A.tars({ action: "photo", photo_op: "view", id: fid })).toEqual({ ok: false, error: "not a photo" });
    expect(await A.tars({ action: "photo", photo_op: "set", value: 1 })).toEqual({ ok: false, error: "no photo seen from" });
    expect(await A.tars({ action: "photo", photo_op: "frame", id: third, frame_m: 900 })).toEqual({
      ok: false,
      error: "frame: 2…500 m",
    });
    expect((await A.tars({ action: "photo", photo_op: "view" })).ok).toBe(false);
    expect((await A.tars({ action: "photo", photo_op: "frame", id: third })).ok).toBe(false);
  });

  test("« montre le scan »: found by its name, the free camera framed on it — as the panel's « Aller à » and __bh.gis.goto", async () => {
    const A = await world();
    const B = await world();
    const found = (await A.tars({ action: "find", query: "scan" })).found as { id: string; name: string }[];
    expect(found).toEqual(B.api.find("scan", 30) as never);
    const scan = found.find((f) => A.g.features.get(f.id)?.model);
    expect(scan).toBeDefined();
    expect(await A.tars({ action: "goto", id: scan!.id })).toEqual({ ok: true, error: null });
    expect(B.api.goto(scan!.id)).toBeNull();
    expect(A.calls.filter((c) => c[0] === "goto")).toEqual(B.calls.filter((c) => c[0] === "goto"));
    expect(A.calls.filter((c) => c[0] === "goto")).toHaveLength(1);
    // (an unknown one refused the same way)
    const why = B.api.goto("nope");
    expect(typeof why).toBe("string");
    expect(await A.tars({ action: "goto", id: "nope" })).toEqual({ ok: false, error: why });
  });
});
