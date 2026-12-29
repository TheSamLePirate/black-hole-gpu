// The white of the open sea: the net that its foam lies in, made once when the water loads
// (foam-web-wgsl.js), and the squares around the eye that remember where crests broke, for as
// long as one sees it (whitecaps-wgsl.js). swell.js has them and tells the picture of them.
//
//   const floats = await seaWhitecaps(renderer, {waves, cells})
//   a frame: if(floats.wakes(blows, time)) and, after swell.ride:
//     floats.update({encoder, time, eye, wind, reads})
//   before that, after a jump: floats.ahead({..., step})     as if one had been there
//   floats.view, floats.squares, floats.foam                 what the picture reads
import {shaderModule,kernel,gpuTexture,once,readsOf,uniformBlock,blockText,bindings} from './gpu-kit.js'
import {webBakeWgsl,WEB,WEB_LEVELS,WEB_GRAINS,WEB_COUNTS} from './foam-web-wgsl.js'
import {frothWgsl,FROTH_FIELDS,FROTH_LEVELS,SQUARES,BANDS,MOST_JOBS} from './whitecaps-wgsl.js'
import {WAVES_FIELDS,seaReadsWgsl,seaMapsWgsl} from './sea-wgsl.js'
import {windShareWgsl} from './wind-waves-wgsl.js'
import {pickWgsl} from './pick-wgsl.js'
import {noiseWgsl} from './flow-wgsl.js'
import {rougher} from './wind-waves.js'
import {DRIFTS} from './sea.js'

const named=(names,of)=>Promise.all(names.map(async n=>[n,await of(n)])).then(Object.fromEntries)

export const foamWeb=device=>once(device,'water foam web',async()=>{
  const module=await shaderModule(device,'foam web',webBakeWgsl),reads=readsOf(webBakeWgsl)
  const K=await named(['carry','soften','across','weigh','sum','draw','mip'],entry=>kernel(device,{module,code:webBakeWgsl,entry,names:reads(entry),label:'foam web '+entry}))
  const made=gpuTexture(device,{label:'foam web',size:WEB,format:'rgba8unorm',mips:WEB_LEVELS}),n=WEB/8
  const buffer=(label,numbers)=>device.createBuffer({label:'foam web '+label,size:4*numbers,usage:GPUBufferUsage.STORAGE})
  const own={pile:buffer('grains',2*WEB*WEB),dense:buffer('dense',2*WEB*WEB),broad:buffer('broad',2*WEB*WEB),counts:buffer('counts',2*WEB_COUNTS)}
  const e=device.createCommandEncoder({label:'foam web'}),pass=e.beginComputePass({label:'foam web'})
  const go=(k,x,y=1,z=1,more=null)=>K[k].run(pass,K[k].group({...own,...more}),x,y,z)
  go('carry',WEB_GRAINS/8,WEB_GRAINS/8,2)
  for(const k of ['soften','across','weigh'])go(k,n,n,2)
  go('sum',2)
  go('draw',n,n,1,{dst:made.mip(0)})
  for(let m=1;m<WEB_LEVELS;m++){const s=Math.ceil((WEB>>m)/8);go('mip',s,s,1,{finer:made.mip(m-1),dst:made.mip(m)})}
  pass.end();device.queue.submit([e.finish()])
  for(const b of Object.values(own))b.destroy()
  return made
})
export const frothKernels=device=>once(device,'water whitecaps',async()=>{
  const code=blockText('Waves',WAVES_FIELDS)+blockText('Froth',FROTH_FIELDS)+seaReadsWgsl+noiseWgsl+pickWgsl+windShareWgsl+seaMapsWgsl+frothWgsl
  const module=await shaderModule(device,'water whitecaps',code),reads=readsOf(code)
  return named(['froth','shrink'],entry=>kernel(device,{module,code,entry,names:reads(entry),label:'water whitecaps '+entry}))
})

// No crest breaks when it blows less than that (m/s); and so many seconds after the last
// one there is nothing left to see.
const CALM=5,GONE=90
// After a jump the last so many seconds are gone through, in steps of so many.
const BACK=10,STEP=.4

// waves: wind-waves.js, of a sea. cells: of each square, each way.
export async function seaWhitecaps(renderer,{waves,cells:n=512}){
  const device=renderer.backend.device,K=await frothKernels(device),groups=bindings()
  const wide=SQUARES.map(c=>c*512/n),F=uniformBlock(device,'Froth',FROTH_FIELDS,'water whitecaps')
  const frothState=device.createBuffer({label:'water whitecaps',size:SQUARES.length*n*n*8,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC})
  const texture=device.createTexture({label:'water whitecaps',size:[n,n,SQUARES.length],format:'rgba8unorm',mipLevelCount:FROTH_LEVELS,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.COPY_SRC})
  const from=(baseMipLevel,mipLevelCount)=>texture.createView({dimension:'2d-array',baseMipLevel,mipLevelCount})
  const levels=Array.from({length:FROTH_LEVELS},(_,m)=>from(m,1)),frothSeen=from(1,FROTH_LEVELS-1)
  // For each band of each square: when it was worked out last, where its square began then,
  // and which side of its white was written.
  const bands=SQUARES.map(()=>Array.from({length:BANDS},()=>({time:null,corner:null,side:0})))
  const jobs=new Float32Array(12*MOST_JOBS)
  let frame=0,last=null,wild=null,drift=[0,0]
  const api={
    bytes:SQUARES.length*n*n*8+SQUARES.reduce(a=>a+4*n*n*4/3,0),
    view:from(0,FROTH_LEVELS),texture,state:frothState,
    // Where they lie: the middle of each, metres to where it ends, one over its width.
    squares:new Float32Array(4*SQUARES.length),
    // How far the wind has carried what floats, metres; 1 where there may be some.
    foam:new Float32Array(4),
    // Whether there may be any, or a crest that breaks. blows: the strongest wind around.
    wakes(blows,time){
      if(blows>CALM)wild=time
      const on=wild!==null&&time-wild<GONE
      if(!on)last=null
      api.foam[2]=on?1:0
      return on
    },
    // From when on they do not know what broke: seconds back, or 0.
    missed:time=>last===null||time<last-1?BACK:time-last>1.5?Math.min(BACK,time-last):0,
    // The eye is somewhere else now.
    forget(){last=null},
    // As if one had been here all the while. step(encoder, time): the waves as they were then.
    ahead({time,step,...where}){
      const back=api.missed(time)
      let anew=back>=BACK
      for(let left=back;left>.5*STEP;left-=STEP,anew=false){
        const encoder=device.createCommandEncoder({label:'water whitecaps before'})
        step(encoder,time-left);api.update({encoder,time:time-left,...where,all:true,anew});device.queue.submit([encoder.finish()])
      }
    },
    // eye: x, z. wind: m/s, there. reads: what the waves of the sea are read from (swell.js).
    // all: every band of every square; anew: whatever was there is not known.
    update({encoder,time,eye:[x,z],wind:[wx,wz],reads,all=false,anew=false}){
      const speed=Math.hypot(wx,wz),seconds=last===null||anew?0:Math.min(Math.max(time-last,0),1.5)
      drift=[drift[0]+DRIFTS*wx*seconds,drift[1]+DRIFTS*wz*seconds]
      last=time;frame=(frame+1)%65536
      const corners=wide.map(c=>[x-drift[0],z-drift[1]].map(v=>Math.round(v/c)-n/2))
      let many=0
      for(const [k,cell] of wide.entries()){
        const sides=bands[k].reduce((s,o,b)=>s|o.side<<b,0)
        for(const [b,o] of bands[k].entries()){
          // (The first of them in every frame, the second by halves, the others by quarters.)
          if(!all&&!anew&&k&&((b^frame)&(k===1?1:3)))continue
          const fresh=anew||o.time===null,up=corners[k+1]
          jobs.set([k+4*sides,b*n/BANDS,fresh?0:Math.min(Math.max(time-o.time,0),1.5),cell,...corners[k],...(fresh?corners[k]:o.corner),...(up??[0,0]),wide[k+1]??1,fresh?-1:up?1:0],12*many++)
          o.time=time;o.corner=corners[k];o.side^=1
        }
      }
      for(const [k,cell] of wide.entries())api.squares.set([...corners[k].map(v=>(v+n/2)*cell),(n/2-8)*cell,1/(n*cell)],4*k)
      api.foam.set(drift)
      F.set({wind:[speed>.01?wx/speed:1,speed>.01?wz/speed:0,waves.uniforms.blur.value.elements[0]/rougher(speed)[0],0],numbers:[n,frame,(10*time)%1e6,0],drift:[...drift,0,0],jobs}).flush()
      const pass=encoder.beginComputePass({label:'water whitecaps'})
      K.froth.run(pass,groups.get(K.froth,{...reads,F:F.buffer,frothState,frothOut:levels[0],frothSeen,leans:waves.leans,again:waves.smp}),n/8,n/BANDS/8,many)
      for(let m=1;m<FROTH_LEVELS;m++){const s=Math.ceil((n>>m)/8);K.shrink.run(pass,groups.get(K.shrink,{frothFiner:levels[m-1],frothOut:levels[m]}),s,s,SQUARES.length)}
      pass.end()
    },
    dispose(){texture.destroy();frothState.destroy();F.destroy();groups.clear()}
  }
  return api
}
