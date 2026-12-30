// The sheet of water that stands up around whatever falls in or steps in.
// It is thrown out of the edge of the hollow for a few hundredths of a
// second, first fast and then slower, so its rim flies up while its foot
// still rises; from then on every part of it flies by itself. That is all
// there is to compute: the corners of the mesh are parcels of water that left
// at different moments, worked out from the splash and the clock, with
// nothing to simulate or to store. Thick water stays a clear sheet with
// bright ribs; where it has stretched thin it tears, from the rim down.
//
// One mesh, one draw, not drawn while nothing splashes. Only to look at.
import * as T from "../../three/build/three.webgpu.js"
import {attribute,cameraPosition,cameraViewMatrix,float,instanceIndex,int,mrt,normalize,positionWorld,smoothstep,texture,uniformArray,varying,vec2,vec3,vec4,mix,wgsl} from "../../three/build/three.tsl.js"
import {caller} from './caller.js'
import {WaterMaterial,muddied,muddySheet} from './material.js'

export const MAX_CROWNS=12
const AROUND=44,ROWS=15

const code=wgsl(/* wgsl */`
var<private> cr_info: vec4f;
var<private> cr_face: vec4f;
var<private> cr_bend: vec4f;
fn cr_fingers(a: f32, seed: f32) -> f32 {
  let n = floor(vec3f(4.0, 10.0, 21.0) + vec3f(4.0, 8.0, 12.0) * fract(seed * vec3f(7.13, 13.71, 3.37)));
  let p = 6.2831853 * fract(seed * vec3f(17.31, 5.93, 11.17));
  return dot(sin(a * n + p), vec3f(0.5, 0.34, 0.26));
}
fn cr_speed(B: vec4f, seed: f32, a: f32, late: f32) -> f32 {
  let rim = 1.0 - late;
  let ahead = cos(a) * B.z + sin(a) * B.w;
  return B.y * max(1.0 + 0.62 * ahead, 0.25) * mix(0.15, 1.0, pow(rim, 1.7)) * (1.0 + 0.36 * cr_fingers(a, seed) * rim * rim);
}
// Where the water is that left the hollow at \`late\` (0 first .. 1 last).
fn cr_at(A: vec4f, B: vec4f, C: vec4f, a: f32, late: f32) -> vec3f {
  let ring = vec2f(cos(a), sin(a));
  let s = max(B.x - late * C.y, 0.0);
  let v = cr_speed(B, C.x, a, late);
  let r = A.w * (1.0 + 0.75 * sqrt(late));
  let out = mix(0.30, 0.52, late) * ring + 0.55 * B.zw;
  // The air holds the thin rim back.
  let far = v * s / (1.0 + 0.22 * s * v * (1.0 - late));
  // Its foot stands in the hollow, not on the level the water had.
  let foot = 0.75 * A.w * smoothstep(0.55, 1.0, late);
  return vec3f(A.x + ring.x * r + out.x * far, A.y + far - 4.905 * s * s - foot, A.z + ring.y * r + out.y * far);
}
fn crown_place(A: vec4f, B: vec4f, C: vec4f, turn: f32, row: f32, eye: vec3f) -> vec3f {
  // The far side comes first in the list, so that the near one is drawn over it.
  let a = atan2(A.z - eye.z, A.x - eye.x) + turn;
  let now = min(B.x / C.y, 1.0);
  let late = row * now;
  let p = cr_at(A, B, C, a, late);
  let e = 0.03;
  let da = (cr_at(A, B, C, a + e, late) - cr_at(A, B, C, a - e, late)) / (2.0 * e);
  let l0 = max(late - e, 0.0);
  let l1 = min(late + e, now);
  let dl = (cr_at(A, B, C, a, l1) - cr_at(A, B, C, a, l0)) / max(l1 - l0, 1e-3);
  // What left there in that time, spread over what it covers now.
  let thick = C.z * cr_speed(B, C.x, a, late) * C.y * A.w / max(length(cross(da, dl)), 1e-5);
  cr_info = vec4f(a * A.w, late, B.x - late * C.y, thick);
  cr_face = vec4f(normalize(cross(da, dl) + vec3f(0.0, 1e-6, 0.0)), length(dl) / C.y);
  return p;
}
fn crown_info(after: vec3f) -> vec4f { return cr_info; }
fn crown_face(after: vec3f) -> vec4f { return cr_face; }
fn cr_water(tap: vec4f, whole: f32, ages: vec4f) -> f32 { return whole + 9.0 * dot(tap * tap, ages); }
// Covered, white, light, how torn.
fn crown_look(strands: texture_2d<f32>, smp: sampler, info: vec4f, seed: f32, size: f32, white0: f32) -> vec4f {
  // Its ribs are finer the smaller the splash is.
  let fine = clamp(0.34 / sqrt(size), 0.55, 2.4);
  let uv = vec2f(info.x * fine / 1.3 + seed * 7.0, info.y * 0.34 + seed * 3.0);
  let gx = dpdx(uv);
  let gy = dpdy(uv);
  let d = max(vec2f(0.0035, 0.0045), 0.5 * (abs(gx) + abs(gy)));
  // A gentle one holds together until it falls back, a hard one is torn at once.
  let torn = clamp((info.z - 0.05) * (0.9 + 1.6 * white0) * (1.0 - 0.7 * info.y) + 0.3 * white0, 0.0, 1.4);
  let age = clamp(0.55 + 2.2 * torn, 0.0, 4.0);
  let whole = max(1.0 - age, 0.0);
  let ages = clamp(1.0 - abs(age - vec4f(1.0, 2.0, 3.0, 4.0)), vec4f(0.0), vec4f(1.0));
  let here = cr_water(textureSampleGrad(strands, smp, uv, gx, gy), whole, ages);
  let next = vec2f(cr_water(textureSampleGrad(strands, smp, uv + vec2f(d.x, 0.0), gx, gy), whole, ages), cr_water(textureSampleGrad(strands, smp, uv + vec2f(0.0, d.y), gx, gy), whole, ages));
  let lump = cr_water(textureSampleGrad(strands, smp, uv * vec2f(0.47, 0.6) + 0.37, gx * 0.47, gy * 0.6), 0.0, vec4f(0.0, 1.0, 0.0, 0.0));
  // Torn water draws together into threads and drops.
  let bit = textureSampleGrad(strands, smp, uv * vec2f(3.1, 2.3) + 0.21, gx * 3.1, gy * 2.3).a;
  let rim = 1.0 - info.y;
  // Millimetres of water; less than half of one does not hold together.
  let much = 1000.0 * info.w * here * mix(1.0, lump, 0.5) * mix(1.0, 0.15 + 7.6 * bit * bit, smoothstep(0.12, 0.7, torn));
  let need = 0.35 + 1.5 * torn + 1.2 * torn * torn + 2.6 * pow(rim, 5.0);
  let cover = smoothstep(need, need * 1.9 + 0.25, much) * smoothstep(1.35, 0.8, torn);
  let edge = cover * (1.0 - smoothstep(need * 1.6, need * 4.0, much));
  let white = clamp(white0 * smoothstep(0.6, 2.6, here) + 0.6 * edge * (0.25 + torn) + 0.65 * smoothstep(0.5, 1.2, torn), 0.0, 1.0);
  cr_bend = vec4f(clamp((exp(-0.5 * here) - exp(-0.5 * next)) / (d * vec2f(1.3 / fine, 1.2)) * 0.09, vec2f(-1.7), vec2f(1.7)), 0.0, 0.0);
  return vec4f(cover, white, mix(1.0, 0.55 + 0.45 * smoothstep(0.2, 2.0, here), white), torn);
}
fn crown_bend(after: f32) -> vec2f { return cr_bend.xy; }
`)
const call=caller(code),place=call('crown_place'),info=call('crown_info'),face=call('crown_face'),look=call('crown_look'),bend=call('crown_bend')

// uniforms: those of the water's surface; strands: strandTexture (falls.js).
export function waterCrowns({fields,uniforms,strands}){
  const position=[],index=[]
  for(let i=0;i<=AROUND;i++)for(let r=0;r<ROWS;r++)position.push(i/AROUND*2-1,r/(ROWS-1),0)
  // From the far side of the ring to the near one, on both hands.
  for(let k=0;k<AROUND/2;k++)for(const i of [AROUND/2+k,AROUND/2-1-k])for(let r=0;r<ROWS-1;r++){const a=i*ROWS+r,b=a+ROWS;index.push(a,b,a+1,a+1,b,b+1)}
  const geometry=new T.InstancedBufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));geometry.setIndex(index)
  geometry.setAttribute('normal',new T.Float32BufferAttribute(new Float32Array(position.length).fill(1),3))
  geometry.boundingSphere=new T.Sphere(new T.Vector3(),Infinity);geometry.instanceCount=0
  const values=Array.from({length:3*MAX_CROWNS},()=>new T.Vector4()),list=uniformArray(values,'vec4')

  const at=int(instanceIndex).mul(3).toVar(),A=list.element(at).toVar(),B=list.element(at.add(1)).toVar(),C=list.element(at.add(2)).toVar(),grid=attribute('position','vec3')
  const placed=place({A,B,C,turn:grid.x.mul(Math.PI),row:grid.y,eye:cameraPosition}).toVar(),told=info({after:placed}).toVar(),facing=face({after:placed}).toVar()
  const v={told:varying(told,'crownTold'),face:varying(facing,'crownFace'),what:varying(vec3(C.x,A.w,C.w),'crownWhat')}
  const material=new WaterMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,metalness:0,ior:1.333})
  material.name='water crowns';material.positionNode=placed
  const L=look({strands:texture(strands.map,vec2(0)),smp:fields.smp,info:v.told,seed:v.what.x,size:v.what.y,white0:v.what.z}).toVar(),M=bend({after:L.x}).toVar()
  const cover=L.x.toVar(),white=L.y
  const toEye=cameraPosition.sub(positionWorld).normalize(),f0=normalize(v.face.xyz),f=f0.mul(f0.dot(toEye).sign()).toVar()
  // Along the ring, and up it.
  const side=normalize(vec3(0,1,0).cross(f).add(vec3(1e-5,0,0))),up=f.cross(side),bent=normalize(f.add(side.mul(M.x)).add(up.mul(M.y))).toVar()
  material.maskNode=cover.greaterThan(.02)
  material.normalNode=cameraViewMatrix.transformDirection(bent).normalize()
  material.roughnessNode=mix(float(.06),float(.6),white)
  material.waterNode=float(0)
  // (What is torn is no mirror any more.)
  const held=smoothstep(.15,.6,L.w).oneMinus().toVar()
  material.specularIntensityNode=cover.mul(held.mul(.8).add(.2))
  const mud=muddySheet(uniforms)
  material.colorNode=vec4(muddied(vec3(.93,.94,.95),uniforms.muddy).mul(white).mul(L.z).add(mud.colour.mul(white.oneMinus())).mul(cover),1)
  const lit=bent.dot(uniforms.sun),through=lit.negate().max(0).mul(.6).add(lit.max(0).oneMinus().mul(.18))
  material.glowNode=muddied(vec3(.9,.93,.95),uniforms.muddy).mul(white).mul(cover).mul(through).mul(L.z).div(Math.PI)
  // A clear sheet hides little; seen along itself it is a mirror.
  const graze=bent.dot(toEye).abs().oneMinus().max(0).pow(4)
  material.opacityNode=cover.mul(mix(graze.mul(.7).mul(held).add(.16),float(.96),white.max(mud.clear.oneMinus())))
  material.blending=T.CustomBlending
  material.blendSrc=material.blendSrcAlpha=T.OneFactor
  material.blendDst=material.blendDstAlpha=T.OneMinusSrcAlphaFactor
  // For the temporal filter: what it covers is new by itself.
  const add=new T.BlendMode(T.CustomBlending)
  add.blendSrc=add.blendDst=T.OneFactor
  const moves=mrt({velocity:vec4(0,0,0,cover.mul(-.75))}).setBlendMode('velocity',add)

  const mesh=new T.Mesh(geometry,material)
  mesh.name='water crowns';mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;mesh.castShadow=false;mesh.receiveShadow=true;mesh.renderOrder=-98.5;mesh.visible=false
  mesh.userData={noBounds:true,noDag:true,noField:true,noMerge:true};mesh.raycast=()=>{}
  mesh.onBeforeRender=r=>{material.mrtNode=r.getMRT()?moves:null}
  const alive=[]
  let seed=.137
  return {mesh,material,
    // speed: of its rim, metres a second; lean: [x, z], up to 1 long, the way
    // the thing went; thick: metres of water at its foot; white 0..1.
    throw({x,y,z,radius,speed,lean=[0,0],thick=.1*radius,white=0,emit=2.4*radius/speed+.02}){
      if(alive.length>=MAX_CROWNS)alive.shift()
      seed=(seed*7.31+.373)%1
      const n=Math.hypot(...lean),k=n>1?1/n:1
      alive.push({A:[x,y,z,radius],speed,lean:[lean[0]*k,lean[1]*k],seed,emit,thick,white,age:-1,life:Math.min(2.6*speed*1.5/9.81+emit,2.4)})
    },
    // far: metres beyond which none is worth drawing.
    update(seconds){
      for(const c of alive)c.age=c.age<0?.004:c.age+seconds
      for(let k=alive.length-1;k>=0;k--)if(alive[k].age>alive[k].life)alive.splice(k,1)
      alive.forEach((c,k)=>{
        values[3*k].set(...c.A);values[3*k+1].set(c.age,c.speed,...c.lean);values[3*k+2].set(c.seed,c.emit,c.thick,c.white)
      })
      geometry.instanceCount=alive.length;mesh.visible=alive.length>0
    },
    get count(){return alive.length},
    dispose(){geometry.dispose();material.dispose()}}
}
