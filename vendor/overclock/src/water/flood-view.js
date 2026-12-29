// The water let loose in play (floods.js) on the graphics card: pictures of
// its tiles at the ticks before and after now, and the pass that lays them
// over the resting water of a window (flood-wgsl.js).
//
//   const view = await floodView(renderer, {floods, body})
//   each frame: view.update(time, eye)
//   in a window's pass: if (view.touches(x0, z0, x1, z1)) view.over(pass, {P, base, out}, cells)
//
// It takes no memory there before something is let loose.
import {FLOW_FIELDS} from './flow-wgsl.js'
import {TILE,reachOf} from './flood-sim.js'
import {floodWgsl} from './flood-wgsl.js'
import {uniformBlock,blockText,shaderModule,kernel,bindings,once} from './gpu-kit.js'

export const MAX_SHAPES=16,MAX_POURS=16
const FLOOD_FIELDS={shape:`array<vec4f,${MAX_SHAPES*3}>`,pour:`array<vec4f,${MAX_POURS*2}>`,box:'vec4f',cell:'f32',part:'f32',rate:'f32',body:'u32',shapes:'u32',pours:'u32'}
// Tiles along the list of places: it goes round, so what is seen of a flood
// may be no farther from the eye than half of that.
const ROUND=64

export const floodKernel=device=>once(device,'water let loose',async()=>{
  const code=blockText('Flow',FLOW_FIELDS)+blockText('Flood',FLOOD_FIELDS)+floodWgsl,module=await shaderModule(device,'water let loose',code)
  return kernel(device,{module,code,entry:'lay',names:['P','base','baseOut','F','places','pictures'],label:'water let loose'})
})

// The nearest ones to the eye of a list of {e: an event, ...}.
const nearest=(list,most,eye)=>{
  if(list.length<=most)return list
  const away=({e})=>{const [a,b]=e.from??e.at,[c,d]=e.to??e.at;return Math.hypot((a+c)/2-eye[0],(b+d)/2-eye[1])}
  return list.sort((p,q)=>away(p)-away(q)).slice(0,most)
}
// Where it is poured out at a time, as `poured` in flood-wgsl.js reads it: from and to, how wide
// around that line, how much of it runs still.
export function pourWords(floods,time,eye=[0,0]){
  const list=nearest(floods.pours(time),MAX_POURS,eye),pour=new Float32Array(MAX_POURS*8)
  list.forEach(({e,much},k)=>pour.set([...(e.from??e.at),...(e.to??e.at),Math.max(reachOf(e),.71*floods.cell),much],k*8))
  return {pour,pours:list.length}
}

// body: the index of the flood among the bodies of water (plan.js). most:
// tiles that are drawn, the nearest ones.
export async function floodView(renderer,{floods,body,most=40}){
  const device=renderer.backend.device,K=await floodKernel(device),F=uniformBlock(device,'Flood',FLOOD_FIELDS,'water let loose'),groups=bindings()
  let pictures=null,places=null,view=null,on=false,tiles=[],shapes=[],pours=0,stamp='',box=[0,0,0,0],drawn=0
  // By tile: its two layers and the marks of what is in them.
  const slots=new Map(),free=[],where=new Int32Array(ROUND*ROUND*2).fill(-1)
  const placeOf=t=>(((t.b%ROUND)+ROUND)%ROUND*ROUND+((t.a%ROUND)+ROUND)%ROUND)*2
  function make(){
    pictures=device.createTexture({label:'water let loose',size:[TILE,TILE,2*most],format:'rgba32float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST})
    view=pictures.createView({dimension:'2d-array'})
    places=device.createBuffer({label:'water let loose, places',size:where.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST})
    for(let k=most-1;k>=0;k--)free.push(k)
  }
  const layerOf=(s,p,other)=>{
    let q=s.marks.indexOf(p.mark)
    if(q<0){
      // Into the layer that the other one of the two is not in.
      q=other&&s.marks[0]===other.mark?1:0
      s.marks[q]=p.mark
      device.queue.writeTexture({texture:pictures,origin:[0,0,2*s.k+q]},p.data,{bytesPerRow:TILE*16,rowsPerImage:TILE},[TILE,TILE,1])
    }
    return 2*s.k+q
  }
  const api={
    // Whether anything of it is to be seen, and how many ticks of it were drawn.
    get on(){return on},get drawn(){return drawn},
    // How many places it is poured out at.
    get pours(){return pours},
    get bytes(){return pictures?TILE*TILE*16*2*most+where.byteLength:0},
    // How it stands at a time, for whoever is where the eye is.
    update(time,eye){
      if(!floods.any){
        if(on){on=false;tiles=[];shapes=[];pours=0;stamp='';for(const s of slots.values())free.push(s.k);slots.clear();where.fill(-1)}
        return
      }
      if(!pictures)make()
      const p=floods.place(time),n=Math.floor(p),m=Math.min(n+1,floods.sim.tick),far=(ROUND/2-1)*floods.sim.span,middle=t=>Math.hypot(t.x+floods.sim.span/2-eye[0],t.z+floods.sim.span/2-eye[1])
      const now=n+' '+m+' '+floods.sim.version+' '+Math.round(eye[0]/16)+' '+Math.round(eye[1]/16)
      if(now!==stamp){
        stamp=now
        tiles=[...new Set([...floods.open(n),...floods.open(m)])].filter(t=>middle(t)<far).sort((a,b)=>middle(a)-middle(b)).slice(0,most)
        for(const [key,s] of slots)if(!tiles.includes(s.t)){slots.delete(key);free.push(s.k)}
        where.fill(-1)
        box=[Infinity,Infinity,-Infinity,-Infinity]
        for(const t of tiles){
          let s=slots.get(t.key)
          if(!s)slots.set(t.key,s={t,k:free.pop(),marks:[0,0]})
          const a=floods.picture(t,n),b=floods.picture(t,m),o=placeOf(t)
          const second=layerOf(s,b,a)
          where[o]=layerOf(s,a,b);where[o+1]=second
          s.fast=Math.max(a.fast,b.fast);s.deep=Math.max(a.deep,b.deep)
          const {span,cell}=floods.sim
          box=[Math.min(box[0],t.x-cell),Math.min(box[1],t.z-cell),Math.max(box[2],t.x+span+cell),Math.max(box[3],t.z+span+cell)]
        }
        device.queue.writeBuffer(places,0,where)
        drawn++
      }
      // The walls and breaches nearest to the eye.
      shapes=nearest(floods.shapes(time,true),MAX_SHAPES,eye)
      const words=pourWords(floods,time,eye);pours=words.pours
      on=tiles.length>0||shapes.length>0
      const shape=new Float32Array(MAX_SHAPES*12)
      shapes.forEach(({e,done},k)=>{
        const from=e.from??e.at,to=e.to??e.at,breach=e.type==='breach',level=breach?e.bottom:e.top
        shape.set([...from,...to,(e.width??1)/2,done,breach?1:0,level===undefined?0:1,level??(breach?-e.depth:e.height),0,0,0],k*12)
      })
      F.set({shape,...words,box:tiles.length?box:[1,1,0,0],cell:floods.cell,part:p-n,rate:floods.rate,body,shapes:shapes.length}).flush()
    },
    // Whether anything of it is in [x0, z0, x1, z1], metres.
    touches(x0,z0,x1,z1){
      if(!on)return false
      const {span}=floods.sim
      return tiles.some(t=>t.x<x1&&t.x+span>x0&&t.z<z1&&t.z+span>z0)
        ||shapes.some(({e})=>{const [a,b]=e.from??e.at,[c,d]=e.to??e.at,r=(e.width??1)/2;return Math.min(a,c)-r<x1&&Math.max(a,c)+r>x0&&Math.min(b,d)-r<z1&&Math.max(b,d)+r>z0})
    },
    // How fast it runs there and how deep it is, at most.
    pace(x0,z0,x1,z1){
      let fast=0,deep=0
      const {span}=floods.sim
      for(const {t,...s} of slots.values())if(t.x<x1&&t.x+span>x0&&t.z<z1&&t.z+span>z0){fast=Math.max(fast,s.fast);deep=Math.max(deep,s.deep)}
      return {fast,deep}
    },
    // P: uniforms of a window (flow-window.js), base: its resting water, out:
    // the texture for the same with the flood in it.
    over(pass,{P,base,out},[w,h]){K.run(pass,groups.get(K,{P,base,baseOut:out,F:F.buffer,places,pictures:view}),Math.ceil(w/8),Math.ceil(h/8))},
    dispose(){pictures?.destroy();places?.destroy();F.destroy();groups.clear()}
  }
  return api
}
