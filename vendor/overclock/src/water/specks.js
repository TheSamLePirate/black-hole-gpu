// What drifts in the water before the eye: specks that go with the current,
// and bubbles where the water has air in it. They are what tells a swimmer
// how fast the water and he himself move, and they sparkle in the shafts.
//
// Nothing is simulated and nothing is stored: a speck is a function of its
// number, the clock and how far the water has carried it, in boxes around
// the eye that repeat. Sizes, eddies, the light on them and the blur of the
// lens follow Swash by Zicore (src/render/underwater/particles.wgsl), MIT,
// Copyright (c) 2026 Zicore; the licence text is in LICENSES.md here.
//
// They are drawn with the scene, so what stands before them hides them. But
// the finish puts the water in later, as much of it as there is before what
// lies behind them. So they leave the colour of the picture alone and add
// their light, one number, to its alpha, which is 1 everywhere else;
// `below_over` puts it on top of the water.
import {pickCode} from './pick-wgsl.js'
import * as T from "../../three/build/three.webgpu.js"
import {instanceIndex,positionGeometry,cameraWorldMatrix,cameraProjectionMatrix,screenSize,varying,uniform,vec2,vec4,float,uint,mrt,texture,wgsl} from "../../three/build/three.tsl.js"
import {caller} from './caller.js'
import {opticsWgsl} from './below-wgsl.js'

export const SPECKS=3072,BUBBLES=1024
const SPANS=[1.3,3.4,8,2.4]
const specksWgsl=/* wgsl */`
struct under_Speck { at: vec3f, wide: f32, light: f32, cover: f32, soft: f32, kind: f32 }
var<private> us: under_Speck;
fn under_rand(a: u32, b: u32) -> vec4f {
  var v = vec4u(a, b, a ^ 0x9e3779b9u, b + 0x7f4a7c15u) * 1664525u + 1013904223u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  v ^= v >> vec4u(16u);
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  return vec4f(v >> vec4u(8u)) * 5.9604645e-8;
}
// Slow eddies carry a speck to and fro by a few centimetres.
fn under_eddies(r: vec4f, t: f32) -> vec3f {
  let a = r * 6.2831853;
  return 0.045 * vec3f(sin(0.31 * t + a.x) + cos(0.23 * t + a.y), 0.6 * (sin(0.27 * t + a.z) + cos(0.19 * t + a.x)), sin(0.29 * t + a.w) + cos(0.21 * t + a.z))
    + 0.006 * vec3f(sin(t + a.y), sin(1.1 * t + a.w), sin(0.9 * t + a.x));
}
// shift: where the boxes stand against the water, as shares of their sizes.
fn under_speck(light: texture_2d<f32>, murk: texture_2d<f32>, glow: texture_2d<f32>, smp: sampler, index: u32, eye: vec4f, forward: vec3f, shift: mat4x4f, metres: f32, t: f32,
               absorb: vec3f, scatter: vec3f, onward: f32, bed: vec3f, sun: vec3f, sunlight: vec3f, fill: vec3f, window: vec4f, datum: f32) -> vec4f {
  let r = under_rand(index, 77u);
  let s = under_rand(index, 991u);
  let bubble = index >= ${SPECKS}u;
  let box = select(max(i32(index & 3u) - 1, 0), 3, bubble);
  let span = pick4(vec4f(${SPANS.map(v=>v.toFixed(2)).join(', ')}), box);
  us = under_Speck(eye.xyz - forward * 4.0, 0.0, 0.0, 0.0, 0.0, select(0.0, 1.0, bubble));
  let hidden = vec4f(us.at, 0.0);
  // Many fine specks, few flakes; many small bubbles, few large ones.
  var radius = mix(0.00006, 0.00055, pow(r.w, 5.0)) * pick4(vec4f(0.9, 1.5, 2.6, 1.0), box);
  var rise = 0.0;
  if (bubble) { radius = 0.0004 * pow(9.0, pow(s.x, 2.4)); rise = min(18.0 * sqrt(radius) * 0.36, 0.23); }
  var to = (fract(r.xyz + pick_column(shift, box).xyz + vec3f(0.0, fract(rise * t / span), 0.0)) - 0.5) * span;
  if (bubble) { to += radius * 1.6 * vec3f(sin(t * 11.0 + r.w * 40.0), 0.0, cos(t * 11.0 + r.w * 40.0)); } else { to += under_eddies(s, t); }
  let z = dot(to, forward);
  if (z < 0.06) { return hidden; }
  let at = eye.xyz + to;
  let q = (at.xz - window.xy) / window.z;
  if (any(q < vec2f(0.0)) || any(q > vec2f(1.0))) { return hidden; }
  let w = textureSampleLevel(murk, smp, under_wide(q), 0.0);
  let depth = w.w + datum - at.y;
  if (depth < 0.012) { return hidden; }
  if (bubble && s.y > 1.1 * w.x * exp(-depth / max(w.z, 0.02))) { return hidden; }
  let far = length(to);
  let dir = to / far;
  // Its picture is widened by the blur of the lens and never below a pixel.
  let sharp = radius / z / metres;
  let blur = 0.0006 * abs(1.0 / z - 1.0 / 1.5) / metres;
  let px = sqrt(sharp * sharp + blur * blur + 0.5);
  let edge = max(max(abs(to.x), abs(to.y)), abs(to.z)) / span;
  let m = under_medium(absorb, scatter, onward, bed, sun, sunlight, under_PI * (textureLoad(glow, vec2i(0), 0).rgb + fill));
  let l = textureSampleLevel(light, smp, q, 0.0);
  let net = mix(l.y, l.x, clamp(depth / 0.8, 0.0, 1.0));
  // Specks scatter mostly forwards: they glitter against the light.
  let c = dot(dir, m.sun);
  let phase = 0.30 + 2.6 * under_henyey(c, 0.45) * under_PI;
  let tone = select(mix(0.8, 0.95, s.z), 1.0, bubble);
  let light_ = (under_sunAt(m, depth) * (net * select(phase, 1.0, bubble)) + under_skyAt(m, depth) * 0.8) * under_keep(m, max(far - 1.0, 0.0));
  us.light = 1.5 * tone / under_PI * dot(light_, vec3f(0.3, 0.5, 0.2));
  us.cover = 0.85 * min(sharp * sharp / (px * px), 1.0) * smoothstep(0.5, 0.4, edge) * smoothstep(0.06, 0.12, z);
  if (us.cover < 0.0015) { return hidden; }
  us.at = at;
  us.wide = (px * 1.6 + 0.7) * metres * z;
  us.soft = clamp(px / 14.0, 0.0, 1.0);
  return vec4f(us.at, us.wide);
}
fn under_speckLit(after: f32) -> vec4f { return vec4f(us.light, us.cover, us.soft, us.kind); }
// Share of the pixel, and how bright: q: -1..1 over the picture of it.
fn under_speckLook(q: vec2f, soft: f32, kind: f32) -> vec2f {
  let r = length(q) * 1.6;
  let spot = exp(-r * r * 1.3) * 1.3;
  let disc = 1.0 - smoothstep(0.72, 1.12, r);
  if (kind < 0.5) { return vec2f(mix(spot, disc, soft), 1.0); }
  // A bubble is a mirror towards its rim: sky above, dark below.
  let rim = smoothstep(0.45, 0.95, r) * (1.0 - smoothstep(1.0, 1.25, r));
  let up = 0.5 + 0.5 * q.y / max(length(q), 1e-3);
  let clear = smoothstep(0.1, 0.35, soft + 0.18);
  return mix(vec2f(spot, 1.6), vec2f(0.10 * disc + 0.8 * rim, (0.25 + 2.6 * up * up)), clear);
}
`
const code=wgsl(opticsWgsl+specksWgsl,[pickCode])
const call=caller(code),place=call('under_speck'),lightOf=call('under_speckLit'),look=call('under_speckLook')

// nodes: light, murk, glow; of: uniforms of the water and its light; u: those of below.js.
export function waterSpecks({nodes,of,u,fields}){
  const shift=uniform(new T.Matrix4()),carried=[0,0,0]
  const metres=u.clip.y.div(screenSize.y),corner=positionGeometry.xy
  const p=place({light:nodes.light,murk:nodes.murk,glow:nodes.glow,smp:fields.smp,index:uint(instanceIndex),eye:u.eye,forward:u.ahead.xyz,shift,metres,t:u.look.w,...of,window:u.window,datum:fields.datum}).toVar()
  const l=lightOf({after:p.x}).toVar()
  const right=cameraWorldMatrix.mul(vec4(1,0,0,0)).xyz,up=cameraWorldMatrix.mul(vec4(0,1,0,0)).xyz
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,fog:false,side:T.DoubleSide,forceSinglePass:true})
  material.name='water specks'
  material.positionNode=p.xyz.add(right.mul(corner.x).add(up.mul(corner.y)).mul(p.w))
  const q=varying(corner,'speckQ'),lit=varying(l,'speckLight').setInterpolation('flat')
  const seen=look({q,soft:lit.z,kind:lit.w}).toVar(),cover=seen.x.mul(lit.y).clamp().toVar()
  material.outputNode=vec4(0,0,0,lit.x.mul(seen.y).mul(cover))
  material.blending=T.CustomBlending
  material.blendSrc=T.ZeroFactor;material.blendDst=material.blendSrcAlpha=material.blendDstAlpha=T.OneFactor
  // For the temporal filter: what a speck covers is new by itself.
  const add=new T.BlendMode(T.CustomBlending)
  add.blendSrc=add.blendDst=T.OneFactor
  const moves=mrt({velocity:vec4(0,0,0,cover.mul(-.75))}).setBlendMode('velocity',add)

  const geometry=new T.InstancedBufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));geometry.setIndex([0,1,2,2,1,3])
  geometry.setAttribute('normal',new T.Float32BufferAttribute([0,0,1,0,0,1,0,0,1,0,0,1],3))
  geometry.instanceCount=SPECKS+BUBBLES;geometry.boundingSphere=new T.Sphere(new T.Vector3(),Infinity)
  const mesh=new T.Mesh(geometry,material)
  mesh.name='water specks';mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;mesh.castShadow=mesh.receiveShadow=false;mesh.renderOrder=-97;mesh.visible=false
  mesh.userData={noBounds:true,noDag:true,noField:true,noMerge:true};mesh.raycast=()=>{}
  mesh.onBeforeRender=r=>{material.mrtNode=r.getMRT()?moves:null}
  return {mesh,material,carried,
    // eye: where it is; flow: how fast the water goes there (x, z).
    move(eye,flow,seconds){
      carried[0]+=flow[0]*seconds;carried[1]-=.0016*seconds;carried[2]+=flow[1]*seconds
      SPANS.forEach((span,b)=>{for(let c=0;c<3;c++){const s=(carried[c]-eye[c])/span+.5;shift.value.elements[b*4+c]=s-Math.floor(s)}})
    },
    dispose(){geometry.dispose();material.dispose()}}
}
