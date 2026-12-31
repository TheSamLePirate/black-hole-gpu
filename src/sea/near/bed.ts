// The sea's bed and the strand beside it, as the near sea sees them (docs/PLAN-MER-PROCHE-AAA.md MP2): the game's Earth has no ground
// under its sea, only a depth. Nested squares of heights around the eye, the finest within the next, each read from the ground the
// water itself runs over; drawn only where the game's image shows its own sea or nothing — on land, the game's ground stays.
import * as TSL from "../../../vendor/overclock/three/build/three.tsl.js";
import * as T from "../../../vendor/overclock/three/build/three.webgpu.js";
import type { NearGround, Vec3 } from "./frame";
import { type BedBox, BedSquares } from "./squares";

const { Fn, If, Discard, attribute, float, ivec2, mix, mx_noise_float, positionWorld, positionView } = TSL;
const { screenCoordinate, smoothstep, textureLoad, transformNormalToView, uniform, uniformArray, varying, vec2, vec3, vec4 } = TSL;

/** samples a side of a square, and each square's cell [m] */
export const BED_SIDE = 257;
export const BED_CELLS = [0.5, 2, 8, 32] as const;

export function seaBed(ground: NearGround, scene: Loose, meadow = 0) {
  const n = BED_SIDE,
    levels = BED_CELLS.length;
  // ---- the squares follow the eye (squares.ts): each a height [m] and how much of it is rock
  const kept = new BedSquares(ground, BED_CELLS, n, (level) => {
    map.addLayerUpdate?.(level);
    map.needsUpdate = true;
    const s = kept.squares[level]!;
    squares[level]!.set(s.x, s.z, s.cell, s.shown ? 1 : 0);
  });
  const map = new T.DataArrayTexture(kept.heights, n, n, levels);
  Object.assign(map, { name: "near sea: the bed", type: T.FloatType, format: T.RGFormat, colorSpace: T.NoColorSpace });
  map.minFilter = map.magFilter = T.NearestFilter;
  map.needsUpdate = true;
  // x, z: a square's corner [m]; its cell [m]; 1 once it is read
  const squares = Array.from({ length: levels }, (_, k) => new T.Vector4(0, 0, BED_CELLS[k], 0));
  const placed = uniformArray(squares, "vec4");

  // ---- one grid a level, the finer one's room left out of it
  const place: number[] = [],
    index: number[] = [];
  for (let k = 0; k < levels; k++) {
    const base = place.length / 3;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) place.push(i, j, k);
    for (let j = 0; j < n - 1; j++)
      for (let i = 0; i < n - 1; i++) {
        const a = base + j * n + i;
        index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
      }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(place.length), 3));
  geometry.setAttribute("spot", new T.Float32BufferAttribute(place, 3));
  geometry.setIndex(new T.BufferAttribute(new Uint32Array(index), 1));

  const spot = attribute("spot", "vec3");
  const k = spot.z.toInt(),
    square = placed.element(k);
  const heightAt = (i: Loose, j: Loose) => textureLoad(map, ivec2(i.clamp(0, n - 1), j.clamp(0, n - 1)), 0).depth(k).r;
  const i = spot.x.toInt(),
    j = spot.y.toInt();
  const xz = square.xy.add(spot.xy.mul(square.z));
  const y = heightAt(i, j);
  const slope = vec2(heightAt(i.add(1), j).sub(heightAt(i.sub(1), j)), heightAt(i, j.add(1)).sub(heightAt(i, j.sub(1)))).div(
    square.z.mul(2),
  );
  const normal = varying(vec3(slope.x.negate(), 1, slope.y.negate()), "bedNormal");
  const level = varying(spot.z, "bedLevel");
  const rock = varying(textureLoad(map, ivec2(i, j), 0).depth(k).g.clamp(0, 1), "bedRock");

  const material = new T.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  material.name = "near sea: the bed";
  material.positionNode = vec3(xz.x, y, xz.y);
  const p = positionWorld,
    far = positionView.z.negate();
  // (its sand as the game's own beach there: black, white, brown — sand())
  const tint = uniform(new T.Vector3(1, 1, 1)),
    stoneTint = uniform(new T.Vector3(1, 1, 1));
  const { colour, relief } = sand(p, far, tint, rock, stoneTint, meadow);
  material.normalNode = transformNormalToView(normal.sub(vec3(relief.x, 0, relief.y)).normalize());
  material.colorNode = Fn(() => {
    // (only where the game shows none of its own ground)
    If(scene.load(ivec2(screenCoordinate.xy)).w.greaterThan(0), () => {
      Discard();
    });
    // (and only where no finer square has it)
    const c = level.add(0.5).toInt().toVar();
    for (let q = 0; q < levels - 1; q++) {
      const s = placed.element(q);
      const inner = p.xz.sub(s.xy).toVar();
      const wide = s.z.mul(n - 1);
      If(
        float(q)
          .lessThan(c.toFloat())
          .and(s.w.greaterThan(0.5))
          .and(inner.x.greaterThan(s.z))
          .and(inner.y.greaterThan(s.z))
          .and(inner.x.lessThan(wide.sub(s.z)))
          .and(inner.y.lessThan(wide.sub(s.z))),
        () => {
          Discard();
        },
      );
    }
    return vec4(colour, 1);
  })();
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "near sea: the bed";
  mesh.frustumCulled = false;
  mesh.renderOrder = -900;

  return {
    mesh,
    /** the sand's albedo there and the rock's, dry */
    sand(sand: Vec3 | null, rock: Vec3 | null) {
      if (sand) tint.value.set(...(sand.map((c, i) => c / SAND[i]!) as Vec3));
      if (rock) stoneTint.value.set(...(rock.map((c, i) => c / STONE[i]!) as Vec3));
    },
    follow: (x: number, z: number, ms?: number) => kept.follow(x, z, ms),
    /** all of it read about a place, while nothing is drawn yet */
    first: (x: number, z: number) => kept.first(x, z),
    changed: (box?: BedBox | null) => kept.changed(box),
    /** every square read on the ground as it is now */
    get settled() {
      return kept.settled;
    },
    dispose() {
      kept.dispose();
      geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}

/** the mean of sand()'s own two colours */
const SAND: Vec3 = [0.48, 0.385, 0.263];
const STONE: Vec3 = [0.4, 0.38, 0.335];
/** Sand: its colour, and the slope of its ripples; all of it gives way before it is finer than a pixel. */
function sand(p: Loose, far: Loose, tint: Loose, rock: Loose, stoneTint: Loose, meadow: number) {
  const n = mx_noise_float;
  const broad = n(p.xz.mul(0.045)).mul(0.5).add(0.5),
    patch = n(p.xz.mul(0.6)).mul(0.5).add(0.5);
  // (what the distance leaves nothing of is not worked out: eight of the eleven noises, 1.3 ms from 40 m up)
  const grain = Fn(() => {
    const g = float(0).toVar();
    If(far.lessThan(6), () => {
      g.assign(
        n(p.xz.mul(210))
          .mul(float(1).sub(smoothstep(1.5, 6, far)))
          .mul(0.14),
      );
    });
    return g;
  })();
  const dry = mix(vec3(0.42, 0.33, 0.215), vec3(0.54, 0.44, 0.31), broad.mul(0.65).add(patch.mul(0.35)))
    .mul(grain.add(1))
    .mul(tint);
  // (rock where it is, its edge broken by the noise: pale limestone in the air, a dark belt of weed at the water's edge, brown turf on it
  // deeper down, the pale stone showing through here and there)
  const stone = smoothstep(0.38, 0.62, rock.add(patch.sub(0.5).mul(0.5)));
  const turf = mix(vec3(0.075, 0.08, 0.04), vec3(0.2, 0.18, 0.115), broad.mul(0.4).add(patch.mul(0.6)));
  const bare = mix(vec3(0.33, 0.31, 0.27), vec3(0.47, 0.45, 0.4), patch).mul(stoneTint);
  const wet = smoothstep(0.35, -0.1, p.y.add(patch.sub(0.5).mul(0.35)));
  // (posidonia, as the IGN's photographs have it off the Almanarre: bare sand down to some 3 m, its edge ragged, in bays and heads tens of metres deep;
  // then one dark meadow down to 35, with a hole of sand here and there, ten to forty metres long, fewer the deeper. Lanes of sand wound all through
  // it until 30 Dec 2026, a noise's zero line: a network no sea has — Sam)
  const edge = n(p.xz.mul(0.021))
    .mul(1.1)
    .add(n(p.xz.mul(0.09)).mul(0.5))
    .add(patch.mul(0.5));
  const holes = n(p.xz.mul(vec2(0.034, 0.02)).add(broad.mul(0.7)))
    .add(n(p.xz.mul(0.13)).mul(0.24))
    .add(patch.sub(0.5).mul(0.3))
    .sub(smoothstep(-4, -18, p.y).mul(0.12));
  const grown = smoothstep(0.53, 0.47, holes)
    .mul(smoothstep(-2.7, -3.3, p.y.add(edge)))
    .mul(smoothstep(-37, -31, p.y))
    .mul(meadow);
  const leaves = mix(vec3(0.014, 0.019, 0.015), vec3(0.032, 0.038, 0.025), patch.mul(0.6).add(broad.mul(0.4)));
  const floor_ = mix(dry, leaves, grown.mul(0.99));
  const colour = mix(floor_, mix(bare, mix(turf, bare, smoothstep(0.72, 0.9, patch).mul(0.55)), wet), stone);
  // (under water the waves draw ripples in it, a hand's breadth and more apart)
  const heightOf = (q: Loose) => {
    const bend = n(q.mul(0.35)).mul(2.2);
    const ripple = q.y
      .mul(26)
      .add(bend.mul(5))
      .add(n(q.mul(1.7)).mul(1.4))
      .sin()
      .mul(0.006);
    return ripple.mul(smoothstep(-0.2, -0.9, p.y)).mul(float(1).sub(smoothstep(7, 22, far)));
  };
  const e = 0.015;
  const relief = Fn(() => {
    const s = vec2(0).toVar();
    If(far.lessThan(22).and(p.y.lessThan(-0.2)), () => {
      const here = heightOf(p.xz).toVar();
      s.assign(vec2(heightOf(p.xz.add(vec2(e, 0))).sub(here), heightOf(p.xz.add(vec2(0, e))).sub(here)).div(e));
    });
    return s;
  })();
  return { colour, relief };
}
