// Water run to rest on the graphics card: what a river, a fall or a flooded
// hollow comes to when what flows in is what flows out. It is the live
// window (flow-window.js) on a rectangle that stays where it is, so the
// water at rest is the very water that will run around the eye later, and
// nothing changes when that takes over from it.
//
//   await settleWater(renderer, region, {
//     springs: [{x, z, radius, flow}],    cubic metres a second
//     ends: [{x, z, radius}],             held to the level the region starts with
//     seconds: 60})
//
// `region` (liquid-stack.js) comes with its ground and with a first guess of
// the water: hollows filled to their brims, a channel as deep as its slope
// lets it be. The closer the guess the fewer seconds it takes. The result is
// written into it: depth, velocity, foam. A grid of twice the cell runs
// first and does most of the filling.
//
// Two graphics cards agree to millimetres, not to the last bit. What
// players must agree on exactly is worked out once and shipped or sent
// (tools/water-settle.js).
import {flowWindow,flowSteps,FLOW_DEFAULTS} from './flow-window.js'
import {FLOW_FIELDS,commonWgsl} from './flow-wgsl.js'
import {restingWater} from './resting-water.js'
import {liquidRegion} from '../liquid-stack.js'
import {UNKNOWN} from './ground.js'
import {blockText,shaderModule,kernel,gpuTexture,bindings,once} from './gpu-kit.js'

const TILE=32,PARTS=5
const gatherWgsl=/* wgsl */`
@group(0) @binding(0) var<uniform> P: Flow;
@group(0) @binding(1) var S: texture_2d<f32>;
@group(0) @binding(2) var foamIn: texture_2d<f32>;
@group(0) @binding(3) var<storage, read_write> sums: array<f32>;
${commonWgsl}
// Sums over the last seconds: depth, what runs through, foam, how often wet.
@compute @workgroup_size(8, 8)
fn gather(@builtin(global_invocation_id) gid: vec3u) {
  let t = vec2i(gid.xy);
  let i = window(t);
  let C = textureLoad(S, t, 0);
  let W = textureLoad(S, texel(i + vec2i(-1, 0)), 0);
  let N = textureLoad(S, texel(i + vec2i(0, -1)), 0);
  let k = u32(i.x + i.y * P.cells.x) * ${PARTS}u;
  let wet = C.x > 0.002;
  sums[k] += C.x;
  sums[k + 1u] += C.x * 0.5 * (W.y + C.y);
  sums[k + 2u] += C.x * 0.5 * (N.z + C.z);
  sums[k + 3u] += select(0.0, textureLoad(foamIn, t, 0).x, wet);
  sums[k + 4u] += select(0.0, 1.0, wet);
}
`
export const gather=device=>once(device,'water gather',async()=>{
  const code=blockText('Flow',FLOW_FIELDS)+gatherWgsl
  return kernel(device,{module:await shaderModule(device,'water gather',code),code,entry:'gather',names:['P','S','foamIn','sums'],label:'water gather'})
})

// The textures a window writes, for one that nobody draws.
function unseen(device,size){
  const make=name=>gpuTexture(device,{label:'settling '+name,size,format:'rgba16float'})
  const maps={surface:make('surface'),foam:make('foam'),drift:make('drift'),flow:make('flow'),came:make('came'),damp:make('damp')}
  return {cells:size[0],levels:1,maps,place(){},spot:name=>({texture:maps[name].texture,origin:[0,0,0]}),
    layer:()=>({surface:[maps.surface.texture],foam:maps.foam.texture,drift:maps.drift.texture,flow:maps.flow.texture,came:maps.came.texture,damp:maps.damp.texture}),
    destroy(){for(const m of Object.values(maps))m.destroy()}}
}

// Metres of water a spring adds in a second where it is strongest, so that
// all its cells together give its flow: those with ground under them where
// the water is free, for on the others it does not stay.
export function springLift(spring,cell,region=null){
  const r=spring.radius/cell,n=Math.ceil(r*2.45),fx=spring.x/cell-.5,fz=spring.z/cell-.5,i0=Math.round(fx),j0=Math.round(fz)
  let sum=0
  const at=region?region.origin.map(k=>Math.round(k/cell)):null
  for(let j=j0-n;j<=j0+n;j++)for(let i=i0-n;i<=i0+n;i++){
    const q=((i-fx)**2+(j-fz)**2)/(r*r)
    if(q>=6)continue
    let free=1
    if(region){
      const a=i-at[0],b=j-at[1],k=b*region.width+a
      if(a<0||b<0||a>=region.width||b>=region.height||region.bed[k]>=UNKNOWN)continue
      if(region.hold)free=region.hold[k]>127?0:1
    }
    sum+=free*Math.exp(-q)
  }
  if(!(sum>0))throw RangeError('Settle: a spring lies outside of the ground')
  return spring.flow/(sum*cell*cell)
}

// A region of twice the cell (odd rows and columns at the end go with their
// neighbours) and back.
export function halfRegion(region){
  const w=Math.ceil(region.width/2),h=Math.ceil(region.height/2),out=liquidRegion({origin:region.origin,cell:region.cell*2,width:w,height:h})
  for(const name of ['hold','rough'])if(region[name])out[name]=new Uint8Array(w*h)
  for(let j=0,c=0;j<h;j++)for(let i=0;i<w;i++,c++){
    let bed=0,depth=0,fx=0,fz=0,k=0,hold=0,rough=0
    for(let b=0;b<2;b++)for(let a=0;a<2;a++){
      const x=i*2+a,y=j*2+b
      if(x>=region.width||y>=region.height)continue
      const q=y*region.width+x,d=region.depth[q]
      if(region.bed[q]>=UNKNOWN)continue
      if(region.hold)hold+=region.hold[q]
      if(region.rough)rough+=region.rough[q]
      bed+=region.bed[q];depth+=d;fx+=d*region.flowX[q];fz+=d*region.flowZ[q];k++
    }
    if(out.hold)out.hold[c]=hold/Math.max(k,1)
    if(out.rough)out.rough[c]=Math.round(rough/Math.max(k,1))
    out.bed[c]=k?Math.round(bed/k):UNKNOWN;out.depth[c]=k?Math.round(depth/k):0
    if(depth>0){out.flowX[c]=Math.round(fx/depth);out.flowZ[c]=Math.round(fz/depth);out.kind[c]=1}
  }
  return out
}
export function refineFrom(region,coarse){
  const {width:w,height:h}=region
  for(let j=0,c=0;j<h;j++)for(let i=0;i<w;i++,c++){
    // The level between the wet cells around, cut by the finer ground.
    const x=(i-.5)/2,y=(j-.5)/2,x0=Math.floor(x),y0=Math.floor(y),f=x-x0,g=y-y0
    let level=0,fx=0,fz=0,k=0
    for(let b=0;b<2;b++)for(let a=0;a<2;a++){
      const p=x0+a,q=y0+b
      if(p<0||q<0||p>=coarse.width||q>=coarse.height)continue
      const o=q*coarse.width+p,d=coarse.depth[o]
      if(!(d>0))continue
      const s=(a?f:1-f)*(b?g:1-g)+1e-4
      level+=s*(coarse.bed[o]+d);fx+=s*coarse.flowX[o];fz+=s*coarse.flowZ[o];k+=s
    }
    const d=k>0?Math.round(level/k)-region.bed[c]:0
    region.depth[c]=d>0?d:0;region.kind[c]=d>0?1:0
    region.flowX[c]=d>0?Math.round(fx/k):0;region.flowZ[c]=d>0?Math.round(fz/k):0
  }
}

// One grid of it. Returns {inflow, volume, change (cubic metres a second)}.
async function settleGrid(renderer,region,{springs,ends,seconds,average,frame,options,rest,batch}){
  const device=renderer.backend.device,dx=region.cell,size=[region.width,region.height].map(k=>Math.ceil(k/TILE)*TILE)
  const at=region.origin.map(k=>Math.round(k/dx))
  if(at.some((k,a)=>Math.abs(k*dx-region.origin[a])>1e-3))throw RangeError('Settle: the corner of a region lies on its grid')
  const fields=unseen(device,size),G=await gather(device),groups=bindings()
  const flow=await flowWindow(renderer,{fields,size,at,cell:dx,snap:8,rim:1e-3,most:64,longest:1,...options})
  const water=restingWater(region,{hold:0,holdAt:ends})
  flow.add(water)
  let datum=0,n=0
  for(let c=0;c<region.depth.length;c++)if(region.depth[c]>0){datum+=region.bed[c]/1000;n++}
  datum=n?datum/n:region.bed[0]/1000
  const sums=device.createBuffer({label:'water settled',size:size[0]*size[1]*PARTS*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST})
  const many=batch(flowSteps(frame,{...FLOW_DEFAULTS,most:64,...options,cell:dx}).steps)
  const lifts=springs.map(s=>springLift(s,dx,region)),eye=[region.origin[0]+region.width*dx/2,region.origin[1]+region.height*dx/2]
  let time=0,frames=0
  // A few hundred steps at a time, so that the card stays free for others.
  async function run(until,{plain,keep}){
    while(time<until-1e-6){
      for(let k=0;k<many&&time<until-1e-6;k++){
        time+=frame
        // (Every frame has its own uniforms, so its own submission.)
        const encoder=device.createCommandEncoder({label:'water settling'})
        flow.update({eye,seconds:frame,time,datum,encoder,plain,impulses:springs.map((s,k)=>({x:s.x,z:s.z,radius:s.radius,lift:lifts[k]*frame}))})
        if(keep){
          const pass=encoder.beginComputePass({label:'water settling'})
          G.run(pass,groups.get(G,{P:flow.P,S:flow.S,foamIn:fields.maps.foam.texture,sums}),size[0]/8,size[1]/8)
          pass.end();frames++
        }
        device.queue.submit([encoder.finish()])
      }
      await rest()
    }
  }
  const volume=async()=>{const s=await flow.readState();let v=0;for(let k=0;k<s.length;k+=4)v+=s[k];return v*dx*dx}
  await run(seconds-average,{plain:true})
  const before=await volume()
  await run(seconds,{plain:false,keep:true})
  const after=await volume()
  const read=device.createBuffer({size:sums.size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),copy=device.createCommandEncoder()
  copy.copyBufferToBuffer(sums,0,read,0,sums.size);device.queue.submit([copy.finish()])
  await read.mapAsync(GPUMapMode.READ)
  const all=new Float32Array(read.getMappedRange())
  for(let j=0,c=0;j<region.height;j++)for(let i=0;i<region.width;i++,c++){
    const k=(j*size[0]+i)*PARTS,h=all[k]/frames,wet=all[k+4]/frames,d=wet>.4?Math.round(h*1000):0
    region.depth[c]=d>2?d:0
    const on=region.depth[c]>0
    region.kind[c]=on?1:0
    region.flowX[c]=on?Math.round(1000*all[k+1]/all[k]):0;region.flowZ[c]=on?Math.round(1000*all[k+2]/all[k]):0
    region.foam[c]=on?Math.min(255,Math.round(255*all[k+3]/all[k+4])):0
  }
  read.unmap();read.destroy();sums.destroy();flow.dispose();water.dispose();fields.destroy();groups.clear()
  region.touch()
  return {volume:after,change:(after-before)/average}
}

// seconds: of water on the region's own grid; `coarse`: before that on a
// grid of twice the cell (0: none). average: how long the end of it is
// looked at. rest(): awaited between pieces of the work; batch(steps of the
// water in a tenth of a second): how many tenths a piece takes.
export async function settleWater(renderer,region,{springs=[],ends=[],seconds=40,coarse=120,average=12,frame=.1,rest=()=>renderer.backend.device.queue.onSubmittedWorkDone(),batch=()=>24,...options}={}){
  const began=performance.now(),all={springs,ends,frame,options,rest,batch},inflow=springs.reduce((a,s)=>a+s.flow,0)
  let first=null
  if(coarse>0){
    const small=halfRegion(region)
    first=await settleGrid(renderer,small,{...all,seconds:coarse,average:Math.min(average,coarse/2),
      springs:springs.map(s=>({...s,radius:Math.max(s.radius,1.5*small.cell)})),ends:ends.map(e=>({...e,radius:Math.max(e.radius,2*small.cell)}))})
    refineFrom(region,small)
  }
  const last=await settleGrid(renderer,region,{...all,seconds,average})
  return {inflow,coarse:first,...last,ms:Math.round(performance.now()-began)}
}
