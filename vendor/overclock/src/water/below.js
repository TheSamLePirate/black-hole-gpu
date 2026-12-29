// The view from below. While the eye is in the water, or the surface cuts
// the lens, the finish of the frame (render/finish.js) puts the water
// between the lens and everything it sees: light lost and light scattered
// on the way, the shafts the waves make of the sun, the net of light on
// whatever stands in it, and the line where the surface touches the glass.
// The surface seen from below is underside.js.
//
// Above water all of this rests: the finish asks one number per pixel. It
// wakes when the eye comes near the surface, and then a small picture of
// where the lens is cut comes first, drawn from the same corners the mesh
// of the water has. A game reads the same thing: water.below.depth.
import {pickCode} from './pick-wgsl.js'
import * as T from "../../three/build/three.webgpu.js"
import {Fn,If,Loop,vec2,vec3,vec4,float,uniform,texture,texture3D,sampler,screenUV,screenSize,screenCoordinate,smoothstep,fract,wgsl,wgslFn} from "../../three/build/three.tsl.js"
import {uniformBlock,blockText,shaderModule,kernel,gpuTexture,sharedTexture,bindings,once} from './gpu-kit.js'
import {readCode,readWater,readFlow,readState} from './foam-look.js'
import {caller} from './caller.js'
import {opticsWgsl,waterlineWgsl,volumeWgsl,mediumWgsl,lightWgsl,LIGHT_FIELDS,LINE,SWEEP,MURK} from './below-wgsl.js'
import {sunMap} from './sun-map.js'
import {preparePipelines} from '../render/prepare.js'
import {waterUnderside} from './underside.js'
import {waterSpecks} from './specks.js'

const pick=caller(pickCode)('pick4')
const code=wgsl(opticsWgsl+waterlineWgsl+volumeWgsl+mediumWgsl,[readCode]),call=caller(code)
const composite=call('below_over'),volume=call('below_volume'),dim=call('below_dim'),cutAt=call('below_cut')

const LEVELS=6,MURKS=5,SPAN=20.48
// Heaps upon heaps, for the clouds of bubbles: balls of three sizes, some to a cell, each as
// high as it is wide, and the highest shows. It goes on at every side as it begins at the other.
export function heaps(size=64,seed=4){
  const sum=new Float32Array(size**3),wrap=v=>(v%size+size)%size
  let state=seed
  const next=()=>{let t=state=state+0x6D2B79F5|0;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296}
  for(const [cells,share] of [[4,.55],[8,.3],[16,.15]]){
    const high=new Float32Array(size**3),cell=size/cells
    for(let i=0;i<cells;i++)for(let j=0;j<cells;j++)for(let k=0;k<cells;k++){
      const x=(i+next())*cell,y=(j+next())*cell,z=(k+next())*cell,r=cell*(.6+.45*next()),h=.6+.4*next()
      for(let c=Math.ceil(z-r);c<=z+r;c++)for(let b=Math.ceil(y-r);b<=y+r;b++){
        const left=r*r-(c-z)**2-(b-y)**2
        if(left<=0)continue
        for(let a=Math.ceil(x-Math.sqrt(left));a<=x+Math.sqrt(left);a++){
          const o=(wrap(c)*size+wrap(b))*size+wrap(a),v=h*Math.sqrt(Math.max(left-(a-x)**2,0))/r
          if(v>high[o])high[o]=v
        }
      }
    }
    for(let o=0;o<sum.length;o++)sum[o]+=share*high[o]
  }
  // (Their mean is a half.)
  const mean=sum.reduce((a,v)=>a+v,0)/sum.length,data=new Uint8Array(sum.length)
  for(let o=0;o<sum.length;o++)data[o]=Math.max(0,Math.min(255,Math.round(255*(sum[o]-mean+.5))))
  const t=new T.Data3DTexture(data,size,size,size)
  t.name='water heaps of bubbles';t.format=T.RedFormat;t.type=T.UnsignedByteType;t.colorSpace=T.NoColorSpace
  t.wrapS=t.wrapT=t.wrapR=T.RepeatWrapping;t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true
  return t
}
const touches=wgslFn(`fn water_touches(aways: texture_2d<f32>, uv: vec2f, shade: f32, drawn: f32) -> f32 {
  let away = textureLoad(aways, vec2i(uv * vec2f(textureDimensions(aways))), 0).x;
  return mix(shade, 1.0, drawn * smoothstep(70.0, 220.0, away));
}`)
export const belowKernels=device=>once(device,'water below',async()=>{
  const code=blockText('Light',LIGHT_FIELDS)+lightWgsl,module=await shaderModule(device,'water below',code)
  const make=(entry,names)=>kernel(device,{module,code,entry,names:names.split(' '),label:'water below '+entry})
  const [light,murk,halve,sweep]=await Promise.all([make('light','L smp surf foam net shadowMap lightOut'),make('murk','L smp surf foam veil froth labels murkOut'),make('halve','lightIn lightOut'),make('sweep','L lightIn raysOut flat_')])
  return {light,murk,halve,sweep}
})

export async function waterBelow(renderer,{fields,tiles,foam,waves,ripples,caustics,surface,mist,scene,camera,sun=null,open=null,bed=[.17,.15,.115]}){
  const backend=renderer.backend,device=backend.device,K=await belowKernels(device),L=uniformBlock(device,'Light',LIGHT_FIELDS,'water below'),groups=bindings()
  const cells=512,light=sharedTexture(renderer,{name:'water light',width:cells,mips:LEVELS}),views=Array.from({length:LEVELS},(_,m)=>light.view(0,m)),all=light.texture.createView()
  const rays=sharedTexture(renderer,{name:'water rays of light',width:SWEEP.steps,height:SWEEP.rays})
  const murk=sharedTexture(renderer,{name:'water murk',width:MURK,mips:MURKS}),murks=Array.from({length:MURKS},(_,m)=>murk.view(0,m))
  const smp=once(device,'water sampler',()=>device.createSampler({label:'water',addressModeU:'repeat',addressModeV:'repeat',magFilter:'linear',minFilter:'linear'}))
  const flat_=once(device,'water edge sampler',()=>device.createSampler({label:'water edge',addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge',magFilter:'linear',minFilter:'linear',mipmapFilter:'linear'}))
  const shadows=sunMap(renderer,sun)
  const noNet=gpuTexture(device,{label:'no net',size:1,format:'rgba16float'})
  // open: what floats on the open sea (whitecaps.js), the net it is drawn with, and the labels of its water.
  const froth=open?.floats.view??noNet.texture.createView({dimension:'2d-array'}),labels=(open?.labels.texture??noNet.texture).createView()
  const u={
    // ahead.w: 0 not in the water, 1 the surface may cut the lens, 2 all of the lens is under it.
    back:uniform(new T.Matrix4()),eye:uniform(new T.Vector4()),ahead:uniform(new T.Vector4()),clip:uniform(new T.Vector2()),
    bed:uniform(new T.Vector3(...bed)),
    // Height of the meniscus (pixels at 1080), strength of the net on solid things, depth at which shafts are sharp, time.
    look:uniform(new T.Vector4(6,1,.8,0)),adapt:uniform(new T.Vector3(1,1,1)),window:uniform(new T.Vector4(0,0,SPAN,0)),
    // What is in the water around the eye: its look and the mud it carries there.
    absorb:uniform(new T.Vector3()),scatter:uniform(new T.Vector3()),onward:uniform(10),silt:uniform(new T.Vector3()),grain:uniform(1)
  }
  const U=surface.uniforms,medium={absorb:u.absorb,scatter:u.scatter,onward:u.onward,grain:u.grain,glow:mist.nodes.glow,fill:mist.uniforms.fill,get sunlight(){return mist.sunlit(u.eye.xyz)},bed:u.bed,light:texture(light.map,vec2(0)),window:u.window}

  // ------------------------------------------------------------ the waterline
  // How high points of the near plane stand over the water as it is drawn: in
  // the same triangles, or the cut would not meet the picture behind it.
  const cut=new T.RenderTarget(LINE[0],LINE[1]+1,{type:T.FloatType,format:T.RedFormat,depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false})
  cut.texture.name='water line'
  const ray=wgslFn(`fn below_ray_(back: mat4x4f, eye: vec3f, uv: vec2f) -> vec3f {
  let far = back * vec4f(uv.x * 2.0 - 1.0, 1.0 - 2.0 * uv.y, 0.5, 1.0);
  return normalize(far.xyz / far.w - eye);
}`)
  // How much each corner of its triangle counts for a point in a square of the
  // mesh, whose diagonal turns from square to square. x: (0,0), y: (1,0), z: (0,1), w: (1,1).
  const shares=wgslFn(`fn below_shares_(f: vec2f, odd: bool) -> vec4f {
  if (odd) { return select(vec4f(0.0, 1.0 - f.y, 1.0 - f.x, f.x + f.y - 1.0), vec4f(1.0 - f.x - f.y, f.x, f.y, 0.0), f.x + f.y < 1.0); }
  return select(vec4f(1.0 - f.x, f.x - f.y, 0.0, f.y), vec4f(1.0 - f.y, 0.0, f.y - f.x, f.x), f.y > f.x);
}`)
  const over=Fn(([p])=>{
    const quad=float(tiles.finest),cell=p.div(quad).floor().toVar(),f=p.div(quad).sub(cell).toVar()
    const share=shares({f,odd:fract(cell.x.add(cell.y).mul(.5)).greaterThan(.25)}).toVar(),sum=vec2(0).toVar()
    // (A loop, so that the shader holds the way to a corner's height only once.)
    Loop(4,({i})=>{
      const w=pick({v:share,k:i}).toVar() // (pick-wgsl.js)
      If(w.greaterThan(0),()=>{
        const c=surface.corner(cell.add(vec2(float(i.mod(2)),float(i.div(2)))).mul(quad))
        sum.addAssign(vec2(c.level,c.depth).mul(w))
      })
    })
    return sum
  })
  const lens=new T.NodeMaterial()
  lens.name='water line';lens.depthTest=lens.depthWrite=false
  lens.fragmentNode=Fn(()=>{
    const at=screenCoordinate.xy.floor().toVar(),uv=at.sub(1).div(vec2(LINE[0]-3,LINE[1]-3))
    const way=ray({back:u.back,eye:u.eye.xyz,uv}).toVar(),last=at.y.greaterThan(LINE[1]-.5)
    const q=last.select(u.eye.xyz,u.eye.xyz.add(way.mul(u.eye.w.div(way.dot(u.ahead.xyz).max(.05))))).toVar()
    const w=over(q.xz).toVar(),h=w.y.greaterThan(.001).select(q.y.sub(w.x),float(1))
    // Last row: the depth of the eye under the calm level, and under the
    // waves as they are, and the depth of the water there.
    const calm=tiles.at(q.xz,.5).toVar()
    // And how fast it goes, both ways in one number: steps of 1/128 m/s.
    // And what is stirred into it (flow-wgsl.js `mud_here`).
    const S=readWater({surfaces:fields.nodes.surface,states:fields.nodes.state,smp:fields.smp,p:q.xz,foot:float(.1),grids:fields.grids,clock:fields.clock,beyond:fields.beyond}).toVar()
    const flow=readFlow({after:S.x}).xy.clamp(-7.9,7.9).add(8).mul(128).round().toVar()
    const own=at.x.lessThan(.5).select(calm.x.add(fields.datum).sub(q.y),at.x.lessThan(1.5).select(h.negate(),at.x.lessThan(2.5).select(w.y,at.x.lessThan(3.5).select(flow.x.mul(2048).add(flow.y),readState({after:S.x}).z))))
    return vec4(last.select(own,h),0,0,1)
  })()
  const quad=new T.QuadMesh(lens)
  quad.name='water line'
  function cutLens(){
    const to=renderer.getRenderTarget(),layout=renderer.getMRT()
    renderer.setMRT(null);renderer.setRenderTarget(cut);quad.render(renderer);renderer.setRenderTarget(to);renderer.setMRT(layout)
  }
  // (Compiled beside everything else, not in the first frame that needs it.)
  let sharp=false
  const compiled=preparePipelines(renderer,cutLens).then(()=>{sharp=true})
  compiled.catch(()=>{})

  // ---------------------------------------------- the whole picture from below
  const shown=uniform(0).onRenderUpdate(()=>surface.picture.ran?1:0)
  const bubbles=heaps()
  const nodes={line:texture(cut.texture,vec2(0)),light:medium.light,rays:texture(rays.map,vec2(0)),murk:texture(murk.map,vec2(0)),noise:texture3D(mist.noise,vec3(0)),heaps:texture3D(bubbles,vec3(0))}
  const of={absorb:u.absorb,scatter:u.scatter,onward:u.onward,bed:u.bed,sun:U.sun,get sunlight(){return medium.sunlight},fill:medium.fill}
  const world=(uv,z)=>{const p=u.back.mul(vec4(uv.x.mul(2).sub(1),float(1).sub(uv.y.mul(2)),z,1));return p.xyz.div(p.w)}
  const api={
    underside:null,uniforms:u,light,rays,cut,murk,
    // When it can be drawn without a wait.
    ready:compiled,
    // How far the eye gets used to the water: its colour, its darkness (null: not at all), and
    // how bright it wants what it looks into.
    adaption:{colour:.18,light:.4,bright:1.3},
    // Metres of water over the eye (less than nothing: metres above the
    // water; null: no water here), a few frames old.
    depth:null,column:0,flow:[0,0],mud:0,
    get under(){return api.depth!==null&&api.depth>0},
    // What it was built into: the depth of the picture, its air.
    picture:null,
    // Whether there is neither mist nor water in the air of this frame: it is
    // not drawn then. (Other air of the scene always is.)
    set quiet(on){const t=api.picture?.air?.target;if(t)t.autoUpdate=!on||api.other},other:false,
    bytes:light.bytes+rays.bytes+murk.bytes+LINE[0]*(LINE[1]+1)*4,
    // Whether a pixel looks through air (1) or through the water (0).
    dry:()=>Fn(()=>{
      const out=float(1).toVar()
      If(u.ahead.w.greaterThan(1.5),()=>{out.assign(0)}).ElseIf(u.ahead.w.greaterThan(.5),()=>{
        out.assign(cutAt({line:nodes.line,uv:screenUV,size:screenSize,ahead:u.ahead,metres:u.eye.w.mul(u.clip.y).div(screenSize.y)}).greaterThan(0).select(1,0))
      })
      return out
    })(),
    // The air of the frame (createWorld({air})): the mist, with other air of
    // the scene in front of it, or the water where the eye looks through it.
    air:(depth,other)=>(api.other=!!other,Fn(()=>{
      // (Other air may read with derivatives: not inside a branch.)
      const front=other?vec4(other(depth)).toVar():null
      const out=vec4(0).toVar(),metres=u.eye.w.mul(u.clip.y).div(screenSize.y)
      const wet=u.ahead.w.greaterThan(.5).toVar()
      If(wet,()=>{wet.assign(cutAt({line:nodes.line,uv:screenUV,size:screenSize,ahead:u.ahead,metres}).lessThan(1))})
      If(wet,()=>{
        out.assign(volume({line:nodes.line,light:nodes.light,rays:nodes.rays,murk:nodes.murk,glow:medium.glow,noise:nodes.noise,heaps:nodes.heaps,round_:sampler(nodes.noise),states:fields.nodes.state,smp:fields.smp,live:fields.grids.element(0),clock:fields.clock,uv:screenUV,z:depth,back:u.back,eye:u.eye,ahead:u.ahead,
          ...of,silt:u.silt.mul(U.stir),window:u.window,datum:fields.datum,look:u.look}))
      }).Else(()=>{
        const mine=vec4(mist.air(depth))
        out.assign(front?front.add(mine.mul(front.a.oneMinus())):mine)
      })
      return out
    })()),
    // For worldFinish: how much of its contact shading a pixel keeps. From far
    // off two depths that the picture can tell from each other lie as far apart
    // as that shading reaches, and it finds an edge wherever two triangles of
    // the water meet. Out there a level sea has nothing for it to find.
    contact:shade=>touches({aways:surface.picture.nodes.aways,uv:screenUV,shade,drawn:shown}),
    // For the bloom: what gets to the eye of the light a pixel sends out.
    dim(colour,uv,z){
      return Fn(()=>{
        const out=vec3(colour).toVar()
        If(u.ahead.w.greaterThan(.5),()=>{
          out.assign(dim({line:nodes.line,colour:out,uv,z,back:u.back,eye:u.eye,ahead:u.ahead,clip:u.clip,size:screenSize,absorb:of.absorb,scatter:of.scatter,onward:of.onward,adapt:u.adapt}))
        })
        return out
      })()
    },
    // For worldFinish({within}): surface, what a pixel shows without any air,
    // seen with the air, beauty the picture itself, depth its raw depth, and
    // the air as it is drawn, at half the size.
    over({surface:solid,seen,beauty,depth,air}){
      api.picture={depth,air}
      return Fn(()=>{
        const out=vec3(seen).toVar()
        If(u.ahead.w.greaterThan(.5),()=>{
          const place=world(screenUV,depth.sample(screenUV).level(0).r).toVar(),n=place.dFdy().cross(place.dFdx()).toVar()
          // The net of light falls on what faces up.
          const facing=smoothstep(.05,.55,n.y.mul(n.dot(u.eye.xyz.sub(place)).sign()).div(n.length().max(1e-9)))
          out.assign(composite({line:nodes.line,light:nodes.light,net:caustics?.node??nodes.light,surfaces:fields.nodes.surface,beauty,glow:medium.glow,air:texture(air.target.value,vec2(0)),depths:depth,
            smp:fields.smp,surface:solid,seen:out,vapour:air.node,uv:screenUV,back:u.back,eye:u.eye,ahead:u.ahead,clip:u.clip,size:vec2(beauty.size()),
            ...of,ripples:u.window,grids:fields.grids,datum:fields.datum,beyond:fields.beyond,look:u.look,adapt:u.adapt,facing}))
        })
        return out
      })()
    }
  }
  const underside=api.underside=waterUnderside({fields,tiles,foam,waves,ripples,surface,scene,open,medium:{...medium,heaps:nodes.heaps}})
  const specks=api.specks=waterSpecks({nodes:{...nodes,glow:medium.glow},of,u,fields})
  api.meshes=[underside.mesh,specks.mesh]

  // --------------------------------------------------------------- each frame
  const slots=Array.from({length:4},()=>({buffer:device.createBuffer({label:'water line',size:20,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),busy:false}))
  // Eyes and cameras get used to the colour and the darkness of the water
  // they are in, in part. By how much: against the light that comes level
  // through it at the depth of the eye. (In mud it is dark a hand below the
  // surface: they get used to more there, or one would see nothing at all.)
  const used=[1,1,1],weight=[.2126,.7152,.0722]
  // What the water around the eye is made of, without its mud: whoever swims
  // out of a river into the lake sees it change within a second or two.
  const clear={absorb:new T.Vector3(),scatter:new T.Vector3(),onward:10},v=new T.Vector3()
  let mud=0
  function adapt(seconds,look){
    const at=frames<3||!api.under,ease=at?1:1-Math.exp(-seconds/.7)
    clear.absorb.lerp(v.fromArray(look.absorption),ease);clear.scatter.lerp(v.fromArray(look.scattering),ease);u.silt.value.lerp(v.fromArray(look.silt),ease)
    clear.onward+=(look.onward-clear.onward)*ease
    u.grain.value=look.grain??1
    mud+=(api.mud-mud)*(at?1:1-Math.exp(-seconds/.4))
    u.absorb.value.copy(clear.absorb).addScaledVector(U.mudAbsorption.value,mud)
    u.scatter.value.copy(clear.scatter).addScaledVector(U.mudScattering.value,mud)
    u.onward.value=clear.onward+(Math.min(clear.onward,5)-clear.onward)*Math.min(6*mud,1)
    const a=u.absorb.value.toArray(),b=u.scatter.value.toArray(),d=Math.max(api.depth??0,0)
    const level=a.map((v,k)=>{const c=u.onward.value*b[k];return c/(v+.75*c)*(1-.375*c/(v+c))*Math.exp(-1.25*(v+b[k])*Math.min(d,12))}),bright=level.reduce((s,v,k)=>s+v*weight[k],0)
    const share=api.adaption,k=1-Math.exp(-seconds/.5)
    level.forEach((v,c)=>{const to=share?Math.min((bright/Math.max(v,1e-3))**share.colour,2.2)*Math.min((share.bright/Math.max(bright,1e-3))**share.light,2.6+6*Math.min(mud,1)):1;used[c]+=(to-used[c])*(frames<3||!api.under?1:k)})
    u.adapt.value.fromArray(used)
  }
  // heard: what the card said last, how high the water stood at the eye and when that was. rises:
  // how fast it went up or down, m/s. (An answer takes some frames, and a wave that passes over
  // the eye is by within a few: without this the water stayed undrawn from above for as long.)
  let frames=0,mode=0,asked=0,answered=0,heardAt=-1e9,eyeY=0,pace=0,clock=0,heard=null,rises=0
  const depthNow=()=>heard?heard.level+rises*Math.min(Math.max(clock-heard.when,0),.2)-eyeY:null
  function ask(){
    const s=slots.find(s=>!s.busy)
    if(!s)return
    const e=device.createCommandEncoder({label:'water line'}),number=++asked,y=eyeY,when=clock
    e.copyTextureToBuffer({texture:backend.get(cut.texture).texture,origin:[0,LINE[1]]},{buffer:s.buffer,bytesPerRow:256},[5,1])
    device.queue.submit([e.finish()]);s.busy=true
    s.buffer.mapAsync(GPUMapMode.READ).then(()=>{
      const v=new Float32Array(s.buffer.getMappedRange()).slice();s.buffer.unmap();s.busy=false
      if(number<answered)return
      answered=number;heardAt=frames
      const level=v[2]>.001?v[1]+y:null
      // (Two answers of the same moment, when the clock stands still, say nothing about that.)
      const since=level!==null&&heard?when-heard.when:-1
      if(since>0&&since<.3)rises=Math.min(Math.max((level-heard.level)/since,-8),8);else if(since)rises=0
      heard=level===null?null:{level,when}
      // (Where the eye and the water have gone since then.)
      api.column=v[2];api.depth=depthNow()
      api.flow=v[2]>.001?[Math.floor(v[3]/2048)/128-8,v[3]%2048/128-8]:[0,0]
      api.mud=v[2]>.001?Math.max(-v[4],0):0
    }).catch(()=>{})
  }
  // Decides what is needed. level: of the water where the eye is, or null;
  // swing: how far waves lift and lower it. look: what the water there is made
  // of (looks.js). Before the water's own passes.
  api.begin=({seconds,time,level,swing,live,look})=>{
    const e=camera.matrixWorld.elements,y=e[13]
    pace=frames&&seconds>0?Math.abs(y-eyeY)/seconds:0;eyeY=y;clock=time
    if(heard)api.depth=depthNow()
    const recent=frames-heardAt<30,known=recent&&api.depth!==null
    // How far off the surface can be by the time this frame shows.
    const slack=.35+pace*.12+Math.abs(rises)*.05
    const deep=known?api.depth:level===null?null:level-y
    // Look closer: near the level there should be, or now and then where only
    // the live window can tell.
    const close=level!==null&&y<level+swing+1.2||known&&api.depth>-1.2-swing,near=close||live&&level===null&&frames%12===0
    if(!recent&&level===null)api.depth=heard=null
    mode=!near?0:deep===null?0:deep<-(known?slack:slack+swing)?0:deep>(known?slack+.25:slack+swing+.6)?2:1
    // The camera cuts, or nothing is known yet: take no chances.
    if(near&&!known&&mode)mode=1
    u.back.value.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse)
    u.eye.value.set(e[12],e[13],e[14],camera.near)
    u.ahead.value.set(-e[8],-e[9],-e[10],mode);u.clip.value.set(0,2/Math.abs(camera.projectionMatrix.elements[5]))
    u.look.value.w=time%600
    // (For its first frames it is there to be compiled with the rest.)
    underside.mesh.visible=mode>0||frames<4
    specks.mesh.visible=underside.mesh.visible
    underside.follow();underside.floats();adapt(seconds,look)
    if(specks.mesh.visible)specks.move([e[12],e[13],e[14]],api.flow,Math.min(seconds,.1))
    api.near=near||frames<2;api.close=close||frames<2;api.mode=mode;frames++
  }
  // In the water's encoder, when its fields and the net of light are done.
  // Only now is it known where the net lies in this frame: the ripples' square
  // moves along with the eye, and the net was drawn in it where it is now.
  api.run=encoder=>{
    if(ripples?.active)u.window.value.set(ripples.corner.value.x,ripples.corner.value.y,ripples.grid.value.z,caustics&&U.sun.value.y>.04?1:0)
    else{const s=SPAN/64,e=u.eye.value;u.window.value.set((Math.round(e.x/s)-32)*s,(Math.round(e.z/s)-32)*s,SPAN,0)}
    if(!api.mode&&frames>2)return
    const w=u.window.value,map=shadows.now(),toSun=U.sun.value,below=Math.sqrt(Math.max(1-(toSun.x**2+toSun.z**2)/1.7769,.01))
    L.set({ripples:[w.x,w.y,w.z,w.w],grids:fields.grids.value.elements,shadow:map.matrix,eye:[u.eye.value.x,u.eye.value.z,u.look.value.w,0],sun:toSun.toArray(),datum:fields.datum.value,
      shear:[toSun.x/1.333/below,toSun.z/1.333/below],cells,square:open?.floats.squares.subarray(0,4)??[0,0,1,0],carried:open?[open.floats.foam[0],open.floats.foam[1],open.labels.span,open.floats.foam[2]]:[0,0,1,0],shadows:map.how,bias:map.bias,netted:ripples?.active&&caustics&&toSun.y>.04?1:0,blur:map.texels.map(n=>Math.max(1,.07*n))}).flush()
    const pass=encoder.beginComputePass({label:'water light below'})
    const near=fields.layer(0)
    K.light.run(pass,groups.get(K.light,{L:L.buffer,smp,surf:near.surface[0],foam:near.foam,net:net??=(caustics?.picture??noNet.texture).createView(),shadowMap:map.view,lightOut:views[0]}),cells/8,cells/8)
    for(let m=1;m<LEVELS;m++)K.halve.run(pass,groups.get(K.halve,{lightIn:views[m-1],lightOut:views[m]}),Math.ceil((cells>>m)/8),Math.ceil((cells>>m)/8))
    K.murk.run(pass,groups.get(K.murk,{L:L.buffer,smp,surf:near.surface[0],foam:near.foam,veil:mist.veil.view(0),froth,labels,murkOut:murks[0]}),MURK/8,MURK/8)
    for(let m=1;m<MURKS;m++)K.halve.run(pass,groups.get(K.halve,{lightIn:murks[m-1],lightOut:murks[m]}),Math.ceil((MURK>>m)/8),Math.ceil((MURK>>m)/8))
    K.sweep.run(pass,groups.get(K.sweep,{L:L.buffer,lightIn:all,raysOut:rays.view(0),flat_}),SWEEP.rays/64)
    pass.end()
  }
  let net=null
  // After the water's encoder went off.
  api.end=()=>{
    if(!api.near||!sharp)return
    cutLens();ask()
  }
  api.dispose=()=>{
    underside.dispose();specks.dispose();light.dispose();rays.dispose();murk.dispose();cut.dispose();lens.dispose();bubbles.dispose();L.destroy();noNet.destroy();groups.clear()
    for(const s of slots)s.buffer.destroy()
  }
  return api
}
