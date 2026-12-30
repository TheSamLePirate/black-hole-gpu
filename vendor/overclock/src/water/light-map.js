// The light that comes to the water from around it: as much of the sky as is open there, and what
// the land throws on. The engine keeps it in boxes of probes around the eye (scene/three-light.js),
// each twice as wide as the one within it and half as fine, and a material looks for the finest box
// that holds a pixel. On rock and grass nobody sees where one box ends. On a still lake
// at dusk it was an edge as if cut along a ruler, with a corner, fourteen metres away.
//
// So the water has it from one small picture of the neighbourhood, once a pixel. What comes out of
// the depth has been thrown about there over some metres and does not know such edges: a texel
// takes the mean of places around it, close by as a rule, and as far apart as it takes where one box
// goes over into the next. (Those count that see about as much of the sky as it does: under the
// trees of the bank and in the ground there is another light.) And it eases towards what is new, for
// the boxes move on by metres at a time when the eye walks.
//
// The picture reaches a little further than the widest box, where it shows the open sky, as the
// boxes do. Its texels are half a metre wide under the eye and wider outwards.
import * as T from "../../three/build/three.webgpu.js"
import {Fn,Loop,wgslFn,vec2,vec3,vec4,float,uniform,texture,screenCoordinate,select,mix} from "../../three/build/three.tsl.js"
import {sharedTexture} from './gpu-kit.js'
import {readWater} from './foam-look.js'

// Texels a side; metres from the eye to the rim if all were as wide as those in the middle; how many
// places a texel is the mean of, and how far from it they reach at least, metres; how far where a box
// ends, in cells of that box; how long it takes to ease in, seconds.
const SIZE=96,NEAR=24,PLACES=16,APART=1.5,ACROSS=24,EASE=.3
// (The boxes end that many cells before their last one: `sample` in scene/three-light.js.)
const RIM=6
// Where a texel lies, t from -1 to 1 across the picture, metres from the eye; and back.
export const outward=(t,reach,near=NEAR)=>near*t/(1-(1-near/reach)*Math.abs(t))
export const inward=(x,reach,near=NEAR)=>x/(near+(1-near/reach)*Math.abs(x))

// eye: where the picture was taken from (xz), NEAR, 1 - NEAR / reach.
const readWgsl=/* wgsl */`fn water_light_near(map: texture_2d<f32>, smp: sampler, p: vec2f, eye: vec4f) -> vec4f {
  let d = p - eye.xy;
  let most = 1.0 - 1.0 / f32(textureDimensions(map).x);
  let t = clamp(d / (eye.z + eye.w * abs(d)), vec2f(-most), vec2f(most));
  return textureSampleLevel(map, smp, 0.5 + 0.5 * t, 0.0);
}`

// rgb: what is to be added to the light of the sky, a: how much of that is left (`ambient()` there).
export function lightMap({renderer,fields}){
  const {device}=renderer.backend,map=sharedTexture(renderer,{name:'water light around',width:SIZE,nearest:true})
  // (Until the first picture is taken: under the open sky.)
  device.queue.writeTexture({texture:map.texture},Uint16Array.from({length:SIZE*SIZE*4},(_,i)=>i%4===3?0x3c00:0),{bytesPerRow:SIZE*8},[SIZE,SIZE])
  const next=new T.RenderTarget(SIZE,SIZE,{type:T.HalfFloatType,depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false})
  next.texture.name='water light around'
  const now=uniform(new T.Vector4(0,0,NEAR,0)),was=uniform(new T.Vector4(0,0,NEAR,0)),part=uniform(1)
  const near=wgslFn(readWgsl),picture=texture(map.map,vec2(0)),n=fields.nodes
  let volume=null,quad=null,taken=0,turn=0,waited=0
  function draw(){
    const m=new T.NodeMaterial()
    m.name='water light around';m.depthTest=m.depthWrite=m.fog=m.toneMapped=false;m.blending=T.NoBlending
    m.fragmentNode=Fn(()=>{
      const t=screenCoordinate.xy.mul(2/SIZE).sub(1).toVar(),bent=float(1).sub(t.abs().mul(now.w)).toVar()
      const p=t.mul(now.z).div(bent).add(now.xy).toVar(),wide=now.z.div(bent.mul(bent)).mul(2/SIZE)
      const level=readWater({surfaces:n.surface,states:n.state,smp:fields.smp,p,foot:float(.5),grids:fields.grids,clock:fields.clock,beyond:fields.beyond}).x.add(fields.datum)
      const at=vec3(p.x,level,p.y).toVar(),sum=vec4(0).toVar(),away=wide.mul(.75).max(APART).toVar()
      const cells=volume.texture.image.width,light=p=>volume.ambient(p,vec3(0,1,0),{useScreen:false,interpolate:true,samplerNode:fields.smp})
      const own=float(light(at).share).toVar(),all=float(0).toVar()
      for(const box of volume.origins){
        const out=at.sub(box.xyz.add(box.w.mul(cells/2))).abs().sub(box.w.mul(cells/2-RIM)).toVar(),most=box.w.mul(ACROSS)
        away.assign(away.max(select(out.y.lessThan(0),most.sub(out.x.max(out.z).abs()).mul(1.5).min(most),0)))
      }
      Loop(PLACES,({i})=>{
        const turn=float(i).mul(2.39996),far=float(i).add(.5).div(PLACES).sqrt()
        const {share,extra}=light(at.add(vec3(away.x.mul(turn.cos()),0,away.y.mul(turn.sin())).mul(far))),like=own.sub(share).abs().smoothstep(.15,.45).oneMinus().max(.02).toVar()
        sum.addAssign(vec4(extra,share).mul(like));all.addAssign(like)
      })
      // (What the last picture did not reach is new as a whole.)
      const d=p.sub(was.xy),there=d.div(d.abs().mul(was.w).add(was.z)).abs()
      return mix(near({map:picture,smp:fields.smp,p,eye:was}),sum.div(all),select(there.x.max(there.y).lessThan(1-1/SIZE),part,1))
    })()
    return new T.QuadMesh(m)
  }
  return {
    bytes:2*map.bytes,map,
    // For the shader of the water (material.js), which knows what light there is in the scene.
    read(light,p){
      if(light!==volume){quad?.material.dispose();quad=null;volume=light;taken=0}
      return near({map:picture,smp:fields.smp,p,eye:now})
    },
    // eye: x and z. Every other frame.
    update(eye,seconds){
      if(!volume)return
      // (A frame counts for a sixtieth of a second at least. The clock may stand still while a
      // page makes ready, and the first of these pictures are of light that is still being worked out.)
      waited+=Math.max(seconds,1/60)
      if(taken&&turn++%2)return
      const reach=1.15*volume.texture.image.width/2*volume.origins.at(-1).value.w
      if(!(reach>NEAR))return
      quad??=draw()
      const leapt=!taken||Math.hypot(eye[0]-now.value.x,eye[1]-now.value.y)>8
      was.value.copy(now.value);now.value.set(eye[0],eye[1],NEAR,1-NEAR/reach)
      part.value=leapt?1:1-Math.exp(-waited/EASE)
      waited=0;taken++
      const to=renderer.getRenderTarget(),several=renderer.getMRT()
      renderer.setMRT(null);renderer.setRenderTarget(next)
      quad.render(renderer)
      renderer.setRenderTarget(to);renderer.setMRT(several)
      const encoder=device.createCommandEncoder({label:'water light around'})
      encoder.copyTextureToTexture({texture:renderer.backend.get(next.texture).texture},{texture:map.texture},[SIZE,SIZE])
      device.queue.submit([encoder.finish()])
    },
    dispose(){map.dispose();next.dispose();quad?.material.dispose()}
  }
}
