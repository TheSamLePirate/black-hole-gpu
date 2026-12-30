// How one wave of a map (sea.js `seaMap`) gets to where the shaders read it, as half floats,
// four a cell: its phase in two parts, halves of a radian and the rest, so that both blend
// between cells without losing their last digits; its gain; and how far the ground has
// turned it.
//
// size: of the map, cells; layer: which wave; cell: metres; way: where it goes far out; runs: how
// its phase grows there, per metre. table: how far it lags in each cell, then its gain in each.
export const PACK_FIELDS={size:'vec2u',layer:'u32',cell:'f32',way:'vec2f',runs:'vec2f'}
export const packWgsl=/* wgsl */`
@group(0) @binding(0) var<uniform> Q: Pack;
@group(0) @binding(1) var<storage, read> table: array<f32>;
@group(0) @binding(2) var layers: texture_storage_2d_array<rgba16float, write>;

// How far a wave has turned, radians, that grows by gx and gz per metre and came from ax, az.
fn turned(gx: f32, gz: f32, ax: f32, az: f32) -> f32 {
  return clamp(atan2(ax * gz - az * gx, ax * gx + az * gz), -1.6, 1.6);
}
fn whole(lag: f32) -> f32 {
  return 0.5 * floor(2.0 * lag + 0.5);
}

@compute @workgroup_size(8, 8)
fn pack(@builtin(global_invocation_id) id: vec3u) {
  let p = id.xy;
  if (any(p >= Q.size)) { return; }
  let c = p.y * Q.size.x + p.x;
  let lag = table[c];
  // (At the edges of the map from one side only.)
  let left = min(p.x, 1u);
  let right = min(Q.size.x - 1u - p.x, 1u);
  let up = min(p.y, 1u);
  let down = min(Q.size.y - 1u - p.y, 1u);
  let grows = Q.runs + vec2f(table[c + right] - table[c - left], table[c + down * Q.size.x] - table[c - up * Q.size.x])
    / (Q.cell * vec2f(f32(left + right), f32(up + down)));
  textureStore(layers, p, Q.layer, vec4f(whole(lag), lag - whole(lag), table[c + Q.size.x * Q.size.y], turned(grows.x, grows.y, Q.way.x, Q.way.y)));
}
`
