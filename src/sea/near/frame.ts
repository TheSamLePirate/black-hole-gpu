// What the near sea takes from the game each frame, and gives back (docs/PLAN-MER-PROCHE-AAA.md §2). The world is the game's: the near
// sea reads its ground, its waves, its light and its finished opaque scene; it decides none of them.
//
// Its axes: x east, y up (height over the mean sea), z south, in metres, from an anchor of the game's (anchor.ts).

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

/** heights on a grid [m over the mean sea], row by row, at the cells' middles */
export interface GridArea {
  origin: Vec2;
  cell: number;
  width: number;
  height: number;
}
/** the ground: the bed under the sea, the land beside it */
export interface NearGround {
  /** how much of the ground under the water is rock there (0 sand … 1); none said: sand */
  rock?(x: number, z: number): number;
  /** the height at one place, now */
  height(x: number, z: number): number;
  read(area: GridArea, work?: { turn(): Promise<void> }): Float32Array | Promise<Float32Array>;
}
/** the sea to draw: its wind [m/s, the way it blows, x and z], its swells */
export interface NearSeaState {
  wind: Vec2;
  swell: { height: number; period: number; towards: Vec2; spread?: number }[];
  /** what the water holds, a metre of it: the light it takes and the light it sends back, red green blue [1/m] */
  look: { absorption: Vec3; scattering: Vec3 };
  /** how readily its waves roll over where they break: 0 they only crumble … 1 as the ground makes them */
  curl?: number;
  /** seagrass meadows on its bed (0 none … 1: the Mediterranean's posidonia) */
  meadow?: number;
  seed?: number;
}
export type NearSeaQuality = "low" | "medium" | "high";
export interface NearSeaOptions {
  /** the water's time [s] while it is made, the one its first image will have: what breaks is worked out for it, and the water has run up to it */
  clock?: () => number;
  ground: NearGround;
  sea: NearSeaState;
  /** one of theirs by its name, or sizes of our own (near-sea.ts NEAR_SEA_SIZES) */
  quality: NearSeaQuality | Record<string, number | readonly number[]>;
  camera: NearCamera;
  /** the sky it will mirror and the size of its image [px], for its programs to be compiled before the first one */
  sky?: GPUTexture;
  size?: [number, number];
  /** the sea's level may rise so far over the mean [m] */
  tideMost: number;
  onProgress?: (stage: string, done: number, total: number) => void;
}
export interface NearCamera {
  position: Vec3;
  /** its axes, unit vectors: to its right, up, and ahead */
  right: Vec3;
  up: Vec3;
  ahead: Vec3;
  /** its field of view, the image's height [rad] */
  fov: number;
  /** the frame's shift of a part of a pixel [px, right and down] */
  jitter: Vec2;
}
export interface NearFrame {
  camera: NearCamera;
  width: number;
  height: number;
  /** the clock its waves follow [s] */
  time: number;
  /** towards the Sun, a unit vector */
  sun: Vec3;
  /** the Sun's light on a face turned to it, and the open sky's on a level one, in the image's units over `scale` */
  sunlight: Vec3;
  /** the light of the image that counts as 1 in the near sea: a sunlit white's order (half floats, and what counts as dazzling) */
  scale: number;
  /** the opaque scene, in the image's units over `scale`: its colour, and in w how far it lies [m] — below nothing where the game drew
   *  its own sea or nothing, which gives way to the bed */
  scene: GPUTexture;
}
