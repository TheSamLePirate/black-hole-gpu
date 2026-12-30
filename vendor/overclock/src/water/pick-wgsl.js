import {wgsl} from "../../three/build/three.tsl.js"

export const pickWgsl=/* wgsl */`
fn pick3(v: vec3f, k: i32) -> f32 { return select(select(v.x, v.y, k == 1), v.z, k == 2); }
fn pick4(v: vec4f, k: i32) -> f32 { return select(select(v.x, v.y, k == 1), select(v.z, v.w, k == 3), k > 1); }
fn pick_column(m: mat4x4f, k: i32) -> vec4f { return select(select(m[0], m[1], k == 1), select(m[2], m[3], k == 3), k > 1); }
// One where the number k stands and nothing elsewhere: dot(v, only(k)) reads
// it and v += only(k) * x writes to it.
fn only(k: i32) -> vec4f { return select(vec4f(0.0), vec4f(1.0), vec4<i32>(k) == vec4<i32>(0, 1, 2, 3)); }
`
export const pickCode=wgsl(pickWgsl)
