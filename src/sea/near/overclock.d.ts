// The vendored water engine and its Three.js build, untyped JavaScript (vendor/overclock, docs/PLAN-MER-PROCHE-AAA.md): what the near
// sea's host reads of them, as loose as they are.
type Loose = any;
declare module "*overclock/src/water/water.js" {
  export const createWater: (options: Loose) => Promise<Loose>;
}
declare module "*overclock/src/render/prepare.js" {
  export const preparePipelines: (renderer: Loose, record: () => void) => Promise<Loose>;
}
declare module "*overclock/src/render/three-adapter.js" {
  export const combineUniformWrites: (backend: Loose) => void;
  export const shareGroups: (renderer: Loose) => void;
  export const lineUp: (renderer: Loose) => void;
}
declare module "*overclock/three/build/three.webgpu.js" {
  const T: Loose;
  export = T;
}
declare module "*overclock/three/build/three.tsl.js" {
  const TSL: Loose;
  export = TSL;
}
