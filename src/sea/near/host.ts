// The near sea's host (docs/PLAN-MER-PROCHE-AAA.md): Overclock.js's water (vendor/overclock, MIT) drawn on the game's own GPUDevice.
//
// Its materials are written for Three.js, so a Three renderer is made here, on our device, for this alone: its scene holds the game's
// finished opaque image as a backdrop (colour and depth), the sea's bed, and the water with all it brings — foam, spray, the wet sand,
// its underside. What comes out is an image the game lays back over its own (src/sea/near-sea.ts). Loaded near the sea only
// (/near-sea/index.js); the game's bundle holds none of it.
import { combineUniformWrites, lineUp, shareGroups } from "../../../vendor/overclock/src/render/three-adapter.js";
import { preparePipelines } from "../../../vendor/overclock/src/render/prepare.js";
import { createWater } from "../../../vendor/overclock/src/water/water.js";
import * as TSL from "../../../vendor/overclock/three/build/three.tsl.js";
import * as T from "../../../vendor/overclock/three/build/three.webgpu.js";
import { seaBed } from "./bed";
import { Carried } from "./carried";
import type { NearCamera, NearFrame, NearSeaOptions } from "./frame";
import { bentElsewhere } from "./squares";

const { Fn, If, float, vec2, vec3, vec4, uniform, texture, screenUV, screenCoordinate, ivec2, viewZToPerspectiveDepth } = TSL;
const { perspectiveDepthToViewZ, rtt } = TSL;
/** the lens's plane and the farthest drawn [m]: the plane where the water cuts the lens; past the last, the game's own sea */
export const NEAR = 0.12;
export const FAR = 9000;
/** the water in motion reaches so far from the eye [m] (vendor/overclock water.js WATER_QUALITY: the wider square's half, and its slack) */
const LIVE = 170;
/** the page's time a frame for reading the bed of a water nobody sees yet [ms]; and how long its first image waits for that once all else is there [ms] */
const UNSEEN_MS = 16;
const BED_AWAITED_MS = 1500;
/** its past worked out before it is shown (vendor/overclock water.js runAhead, 100 steps): so many a frame, fewer the longer the frames are. All at once
 *  they held one image for 0.6 to 1 s on a cool M1 Max, up to 2.2 on a hot one (30 Dec 2026) */
const stepsAhead = (frame: number) => (frame < 130 ? 7 : 4);

/** a texture of the game's in Three's hands: neither uploaded nor freed by it */
function lent(gpu: GPUTexture, name: string, filter: Loose = T.NearestFilter, type: Loose = T.HalfFloatType): Loose {
  const t = new T.ExternalTexture(gpu);
  Object.assign(t, { name, type, format: T.RGBAFormat, colorSpace: T.NoColorSpace, generateMipmaps: false });
  t.minFilter = t.magFilter = filter;
  t.image = { width: gpu.width, height: gpu.height };
  return t;
}
/** a triangle over the whole image */
function wholeImage(): Loose {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  return g;
}

/** a wave that breaks (vendor/overclock barrel-book.js `near`) */
export interface NearBreaker {
  wave: number;
  height: number;
  strength: number;
  since: number;
  length: number;
  line: [number, number][];
}
export interface NearSea {
  /** the sea's image, in the backdrop's units: colour, and in w how far the water lies [m], 0 where there is none before the scene */
  readonly output: GPUTexture | null;
  /** what its water is made of pixel by pixel (vendor/overclock picture-wgsl.js pack_look: the metres of it over what lies under it, among others) */
  readonly looks: GPUTexture | null;
  /** its scene, for a measure: what each part of it costs */
  readonly scene: Loose;
  /** the vendored water itself: its level, its waves, its breakers, what moves in it */
  readonly water: Loose;
  /** the sky it mirrors: an equirect image of ours (rows from the zenith down), read when it is told anew */
  sky(equirect: GPUTexture): void;
  /** before its first image, frame after frame: its last seconds worked out, a few steps of them at a time. True once it may be shown */
  arrive(camera: NearCamera, time: number): boolean;
  /** its own passes, then the image; submits its own work: the game's encoder is submitted before */
  render(frame: NearFrame): void;
  /** the bed's sand and its rock, their albedos dry (null: its own) */
  sand(sand: [number, number, number] | null, rock: [number, number, number] | null): void;
  /** the ground has changed in a box [x0, z0, x1, z1], or everywhere */
  groundChanged(box?: [number, number, number, number]): void;
  /** the sea stands so far over the level its ground counts from [m, −1 … 1], within so many seconds */
  rise(metres: number, over: number): void;
  /** how high its water stands at a place now [m over the ground's level]; null: none there */
  level(x: number, z: number): number | null;
  /** the waves that break about a place now, as far as they are known already: nothing is asked of the water for it */
  breakers(x: number, z: number): NearBreaker[];
  /** how hard it rains on it (0 … 1) */
  rain(share: number): void;
  readonly under: number | null;
  /** its tiles made anew and its bed read again while it is not shown, the eye there [m] */
  tend(x: number, z: number): void;
  /** some of its water lies on a ground that is no more, or may: a sand bank where it is deep */
  readonly astray: boolean;
  /** its bed read whole on the ground as it is now */
  readonly settled: boolean;
  stats(): unknown;
  dispose(): void;
}

/**
 * Three on a device, once: what the vendored water shares between two of its waters (its foam's pictures, its pipelines: gpu-kit.js once)
 * is held by the renderer it was first made with — disposed of with the first water, it left the second one drawing destroyed textures.
 */
const guests = new WeakMap<GPUDevice, Promise<Loose>>();
function guestOf(device: GPUDevice): Promise<Loose> {
  let g = guests.get(device);
  if (!g) guests.set(device, (g = makeGuest(device)));
  g.catch(() => guests.delete(device));
  return g;
}
async function makeGuest(device: GPUDevice): Promise<Loose> {
  const canvas = new OffscreenCanvas(16, 16) as Loose;
  canvas.style = {};
  const heard = device.onuncapturederror;
  const renderer: Loose = new T.WebGPURenderer({ canvas, device, alpha: false, antialias: false, stencil: false });
  await renderer.init();
  // (Three listens to the whole device's errors: the game's own listener stays, not this one)
  device.onuncapturederror = heard;
  shareGroups(renderer);
  lineUp(renderer);
  combineUniformWrites(renderer.backend);
  renderer.setPixelRatio(1);
  renderer.toneMapping = T.NoToneMapping;
  renderer.shadowMap.enabled = false;
  renderer.autoClear = true;
  return renderer;
}

export async function createNearSea(device: GPUDevice, options: NearSeaOptions): Promise<NearSea> {
  const renderer = await guestOf(device);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(50, 1, NEAR, FAR);
  const sun = new T.DirectionalLight(0xffffff, 1);
  scene.add(sun, sun.target);

  // ---- the backdrop: the game's image, at its distances
  const none = device.createTexture({ size: [1, 1], format: "rgba32float", usage: GPUTextureUsage.TEXTURE_BINDING });
  const back = texture(lent(none, "the game's scene", T.NearestFilter, T.FloatType), vec2(0));
  const backdrop = new T.NodeMaterial();
  Object.assign(backdrop, { name: "near sea: the game's scene", fog: false, lights: false, toneMapped: false });
  backdrop.depthFunc = T.AlwaysDepth;
  const seen = back.load(ivec2(screenCoordinate.xy)).toVar();
  const lens = uniform(new T.Vector2(1, 1));
  // (the game's distances run along each ray: the depth is their share along the view's axis)
  const slant = vec2(screenUV.x.mul(2).sub(1).mul(lens.x), screenUV.y.mul(2).sub(1).mul(lens.y));
  const axis = seen.w.div(slant.dot(slant).add(1).sqrt());
  backdrop.vertexNode = vec4(TSL.positionGeometry.xy, 0, 1);
  backdrop.fragmentNode = vec4(seen.rgb, 1);
  backdrop.depthNode = seen.w
    .lessThanEqual(0)
    .select(float(1), viewZToPerspectiveDepth(axis.negate().min(-NEAR), float(NEAR), float(FAR)).min(1));
  const behind = new T.Mesh(wholeImage(), backdrop);
  behind.frustumCulled = false;
  behind.renderOrder = -1000;
  scene.add(behind);

  // ---- the bed and the strand under the water, where the game has none
  const bed = seaBed(options.ground, back, options.sea.meadow ?? 0);
  scene.add(bed.mesh);
  // (read while the water is made: its first image has its bed)
  const bedRead = bed.first(options.camera.position[0], options.camera.position[2]);

  // ---- the sky it mirrors
  const pmrem = new T.PMREMGenerator(renderer);
  let sky: Loose = null,
    skyTarget: Loose = null;

  function place(c: NearCamera, width: number, height: number) {
    camera.fov = (c.fov * 180) / Math.PI;
    camera.aspect = width / height;
    if (c.jitter[0] || c.jitter[1]) camera.setViewOffset(width, height, c.jitter[0], c.jitter[1], width, height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.position.set(...c.position);
    const m = new T.Matrix4().makeBasis(
      new T.Vector3(...c.right),
      new T.Vector3(...c.up),
      new T.Vector3(-c.ahead[0], -c.ahead[1], -c.ahead[2]),
    );
    camera.quaternion.setFromRotationMatrix(m);
    camera.updateMatrixWorld(true);
    const t = Math.tan(c.fov / 2);
    lens.value.set((t * width) / height, t);
  }
  place(options.camera, 16, 16);

  const water = await createWater({
    renderer,
    scene,
    camera,
    sun,
    quality: options.quality,
    clock: options.clock,
    ride: new Carried(),
    ground: options.ground,
    bodies: [
      {
        type: "sea",
        level: 0,
        upTo: options.tideMost,
        wind: options.sea.wind,
        swell: options.sea.swell,
        curl: options.sea.curl ?? 1,
        seed: options.sea.seed ?? 1,
        look: { of: "sea", ...options.sea.look },
      },
    ],
    onProgress: (p: { stage: string; completed: number; total: number }) => options.onProgress?.(p.stage, p.completed, p.total),
  });

  // ---- the finish: the mist and the water before the lens, laid over the scene
  const scenePass = TSL.pass(scene, camera, { samples: 0 });
  const beauty = scenePass.getTextureNode("output"),
    depth = scenePass.getTextureNode("depth");
  const full = uniform(new T.Vector2(1, 1)),
    grid = uniform(new T.Vector2(1, 1));
  // (at half the size, taken back to the whole image by the depths: their render/lighting.js guidedVolume)
  const at = (uv: Loose) => depth.sample(uv.mul(full).floor().add(0.5).div(full)).r;
  const vapour = rtt(water.air(at(screenUV)), 1, 1, { type: T.HalfFloatType, depthBuffer: false });
  const viewDepth = (z: Loose) => perspectiveDepthToViewZ(z, float(NEAR), float(FAR)).negate();
  const air = Fn(() => {
    const z = viewDepth(depth.r).toVar();
    const p = screenUV.mul(grid).sub(0.5).toVar(),
      f = p.fract().toVar();
    const sum = vec4(0).toVar(),
      total = float(0).toVar(),
      nearest = float(FAR).toVar();
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 2; x++) {
        const uv = p
          .floor()
          .add(vec2(x + 0.5, y + 0.5))
          .div(grid)
          .toVar();
        const there = viewDepth(at(uv)).toVar();
        nearest.assign(nearest.min(there));
        const off = z.sub(there).div(z.mul(0.045).add(0.12));
        const share = (x ? f.x : f.x.oneMinus()).mul(y ? f.y : f.y.oneMinus());
        const weight = share.div(off.mul(off).add(1)).toVar();
        total.addAssign(weight);
        sum.addAssign(vapour.sample(uv).mul(weight));
      }
    return sum.mul(z.div(nearest).min(1).div(total.max(1e-9)));
  })();
  const post = new T.RenderPipeline(renderer);
  post.outputColorTransform = false;
  const seenThrough = beauty.rgb.mul(air.a.oneMinus()).add(air.rgb);
  const finished = water.below.over({ surface: beauty.rgb, seen: seenThrough, beauty, depth, air: { node: air, target: vapour } });
  // (how far the image now lies, for the game's own depths: the water, the bed, or the scene as it was)
  const way = Fn(() => {
    const z = depth.sample(screenUV).level(0).r.toVar(),
      far = float(0).toVar();
    If(z.lessThan(1), () => {
      far.assign(viewDepth(z).mul(slant.dot(slant).add(1).sqrt()));
    });
    return far;
  })();
  post.outputNode = vec4(vec3(finished).max(0), way);

  let out: Loose = null;
  function sized(width: number, height: number) {
    if (out?.width === width && out.height === height) return;
    out?.dispose();
    out = new T.RenderTarget(width, height, {
      type: T.FloatType,
      depthBuffer: false,
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
      generateMipmaps: false,
    });
    out.texture.name = "near sea";
    renderer.setSize(width, height, false);
    full.value.set(width, height);
    const w = Math.ceil(width / 2),
      h = Math.ceil(height / 2);
    grid.value.set(w, h);
    vapour.setSize(w, h);
  }

  // The water in motion keeps its columns when the ground under it is laid anew: a bed risen by three metres threw it to seventeen, and it
  // never came down (Six-Fours, 29 Dec 2026, the relief coming in finer). It starts again from rest on the new ground, tile after tile, until
  // all of those under it are made.
  let waiting = 0;
  function onNewGround(): boolean {
    if (!waiting) return false;
    const [x, , z] = camera.position.toArray();
    let left = 0;
    for (const { ready, stale, box } of water.pager.tiles.values())
      if ((!ready || stale) && box[0] < x + LIVE && box[2] > x - LIVE && box[1] < z + LIVE && box[3] > z - LIVE) left++;
    if (left === waiting) return false;
    waiting = left;
    water.live.reset();
    water.wide?.reset();
    return true;
  }
  // What has changed is told once it has been still for a while, or has waited long enough: a relief on its way comes in ten pieces, each
  // of them half the tiles anew (half a second each, 2 ms a frame). The swell bends on it later still: three seconds of a worker each time.
  type Box = [number, number, number, number] | null;
  const later = (still: number, most: number, tell: (box: Box) => void) => {
    let boxes: Box[] = [],
      last = 0,
      first = 0;
    return {
      add(box: Box) {
        last = performance.now();
        if (!boxes.length) first = last;
        boxes.push(box);
      },
      /** k: the share of the wait (a third where nobody sees it yet, none: at once) */
      turn(now: number, k = 1) {
        if (!boxes.length || (now - last < k * still && now - first < k * most)) return;
        for (const box of boxes.includes(null) ? [null] : boxes) tell(box);
        boxes = [];
      },
      get empty() {
        return !boxes.length;
      },
    };
  };
  /** how much of a tile's bed lies elsewhere than the ground does now, by a metre and a half and more (0 … 1): some fifty places of it */
  const astray = (t: Loose): number => {
    const r = t.water?.region;
    if (!r) return 0;
    let off = 0,
      all = 0;
    for (let j = r.height >> 4; j < r.height; j += r.height >> 3)
      for (let i = r.width >> 4; i < r.width; i += r.width >> 3) {
        const has = r.bed[j * r.width + i] / 1000,
          is = options.ground.height(r.origin[0] + (i + 0.5) * r.cell, r.origin[1] + (j + 0.5) * r.cell);
        all++;
        if (Math.min(has, is) < 0.5 && Math.abs(has - is) > 1.5) off++;
      }
    return off / Math.max(all, 1);
  };
  const laid = later(1500, 6000, (box) => {
    water.plan.ground.changed({ box });
    // (until 29 Dec 2026 the tiles were not told: they kept the relief of the first moment — 70 m of land in the bay of Cavalière)
    water.pager.changed(box, astray);
    const [x, , z] = camera.position.toArray();
    if (!box || (box[0] < x + LIVE && box[2] > x - LIVE && box[1] < z + LIVE && box[3] > z - LIVE)) waiting = -1;
  });
  const bent = later(5000, 15_000, (box) => water.shared?.charts?.changed(box));
  // Before it is shown, the swell bent anew at once where it was on a ground that is no more, and awaited: 3 s of a worker, so only there.
  let toCompare = true,
    bending = false,
    tended = 0;
  function bendAgain(x: number, z: number) {
    if (!toCompare || bending || !laid.empty) return;
    toCompare = false;
    const chart = water.swell?.shaped;
    if (!chart || !bentElsewhere(chart, options.ground.height)) return;
    bent.turn(performance.now(), 0);
    if (!chart.old) water.shared.charts.changed(null);
    bending = true;
    void Promise.resolve(water.bend([x, z]))
      .catch(() => {})
      .then(() => {
        bending = false;
        // (shown since, having waited long enough: the one ground gives way to the other in four seconds, like any other time)
        if (gone || performance.now() - tended > 500) return;
        water.swell.settle();
        water.again();
        looked = 0;
        // (the ground changed once more meanwhile: is it still that one?)
        toCompare ||= !!water.swell.shaped?.old;
      });
  }
  // (tiles to make: the page gives them as much again between two frames)
  let more = false;
  function hurry(unseen = false) {
    if (more || !water.pager.busy) return;
    more = true;
    setTimeout(() => {
      more = false;
      if (!gone) water.pager.update([camera.position.x, camera.position.z], unseen);
    }, 4);
  }
  function mirror(equirect: GPUTexture) {
    if (sky?.sourceTexture !== equirect) {
      sky?.dispose();
      sky = lent(equirect, "the game's sky", T.LinearFilter);
      sky.mapping = T.EquirectangularReflectionMapping;
    }
    skyTarget = pmrem.fromEquirectangular(sky, skyTarget);
    scene.environment = skyTarget.texture;
  }
  /**
   * Its programs written and compiled before its first image, one thing of the scene at a time, the game's images between: all at once in that
   * image they held it 0.4 to 0.6 s on kerr-mini (30 Dec 2026, a coast reached in flight). Nothing is drawn of it but the sky's reflections.
   */
  async function prepared() {
    if (options.sky) mirror(options.sky);
    sized(...(options.size ?? [64, 36]));
    const parts: Loose[] = [];
    scene.traverse((o: Loose) => {
      if (o.material && o.visible) parts.push(o);
    });
    const turn = () => new Promise((then) => setTimeout(then, 0));
    for (const part of [null, ...parts]) {
      await turn();
      if (gone) return;
      const shown = parts.filter((o) => o !== part && o.visible);
      for (const o of shown) o.visible = false;
      const made = preparePipelines(renderer, () => {
        renderer.setRenderTarget(out);
        post.render();
        renderer.setRenderTarget(null);
      });
      for (const o of shown) o.visible = true;
      await made;
    }
  }
  // (its first two updates tell an eye that stands from one carried by an aircraft, whose water does not run ahead: carried.ts)
  let looked = 0,
    arriving = 0,
    runUp: number | null = null;
  water.parts = true;
  let gone = false,
    clock = 0;
  let given: GPUTexture | null = null;
  await Promise.all([water.settled(), bedRead]);
  // (beside its run up to now: it is shown once both are done — arrive)
  let compiled = false;
  void prepared().then(
    () => (compiled = true),
    (e) => {
      compiled = true;
      console.error("near sea, its programs:", e);
    },
  );
  return {
    get output() {
      return out ? renderer.backend.get(out.texture).texture : null;
    },
    get looks() {
      return renderer.backend.get(water.surface.picture.nodes.looks.value)?.texture ?? null;
    },
    scene,
    water,
    sky: mirror,
    arrive(c, time) {
      place(c, out.width, out.height);
      // (tiles made anew under it since: what it worked out lies on a ground that is no more)
      if (onNewGround()) {
        water.again();
        looked = 0;
      }
      const now = performance.now(),
        frame = now - arriving;
      arriving = now;
      bed.follow(c.position[0], c.position[2], UNSEEN_MS);
      if (!water.runOn(stepsAhead(frame))) return false;
      runUp ??= now;
      clock = time;
      water.update(time);
      if (!water.runOn(0)) return false;
      if (++looked < 3 || !compiled) return false;
      // (its bed still the coarse relief's of the first moment: a sand bank a kilometre long came in with it off the Almanarre, and went)
      if (!bed.settled && now - runUp < BED_AWAITED_MS) return false;
      water.parts = false;
      // (its veil of spray drawn anew in the first image that is seen: with no spray in the air for six images the water leaves it as it was last
      // drawn, and that was over an empty scene, by `prepared` — the sky, the aircraft and the water before it black off Bormes, Sam, 30 Dec 2026)
      vapour.textureNeedsUpdate = true;
      return true;
    },
    render(f) {
      sized(f.width, f.height);
      place(f.camera, f.width, f.height);
      if (given !== f.scene) {
        given = f.scene;
        back.value.dispose();
        back.value = lent(f.scene, "the game's scene", T.NearestFilter, T.FloatType);
      }
      const [x, , z] = f.camera.position;
      sun.target.position.set(x, 0, z);
      sun.position.set(x + 100 * f.sun[0], 100 * f.sun[1], z + 100 * f.sun[2]);
      sun.target.updateMatrixWorld();
      sun.updateMatrixWorld();
      sun.color.setRGB(...f.sunlight);
      bed.follow(x, z);
      onNewGround();
      const now = performance.now();
      laid.turn(now);
      // (never while the waves are being bent: ten seconds of a processor would be for nothing, and begun again)
      if (!water.swell?.shaped?.old) bent.turn(now);
      hurry();
      clock = f.time;
      water.update(f.time);
      renderer.setRenderTarget(out);
      post.render();
      renderer.setRenderTarget(null);
    },
    sand: (sand, rock) => bed.sand(sand, rock),
    tend(x, z) {
      bed.follow(x, z, UNSEEN_MS);
      laid.turn(performance.now(), 1 / 3);
      hurry(true);
      tended = performance.now();
      bendAgain(x, z);
    },
    groundChanged(box) {
      bed.changed(box);
      toCompare = true;
      laid.add(box ?? null);
      bent.add(box ?? null);
    },
    rise(metres, over) {
      water.change({ "sea.level": metres }, over ? { over } : {});
    },
    level: (x, z) => water.at(x, z)?.level ?? null,
    // (the water's own `breakers()` asks for what it does not have: ten times a second, wider than the image needs, it kept the one worker at
    // another book, and no wave broke any more, seen or heard — 29 Dec 2026. What its image reads is read here, no farther than it goes)
    breakers(x, z) {
      const chart = water.swell?.crests(clock)?.chart,
        book = chart && water.shared?.books?.known(chart, [x, z], clock);
      if (!book) return [];
      for (const reach of [120, 90, 60, 35, 15])
        if (book.covers({ at: [x, z], reach }, clock)) return book.near({ at: [x, z], reach }, clock);
      return [];
    },
    rain(share) {
      water.change({ rain: share }, { over: 2 });
    },
    get under() {
      return water.below.depth;
    },
    get astray() {
      return !laid.empty || water.pager.wrong || toCompare || bending;
    },
    get settled() {
      return bed.settled && laid.empty && !water.pager.busy;
    },
    stats: () => water.stats(),
    dispose() {
      gone = true;
      water.dispose();
      bed.dispose();
      post.dispose();
      scenePass.dispose();
      vapour.dispose();
      out?.dispose();
      skyTarget?.dispose();
      pmrem.dispose();
      sky?.dispose();
      none.destroy();
      sun.dispose();
    },
  };
}
