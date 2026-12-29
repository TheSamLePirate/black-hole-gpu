// The textures that foam is made of, baked once on the GPU at start-up:
// lace (which parts of thinning foam stay), a raft of small bubbles, large
// domes, and what they add up to when they are smaller than a pixel.
//
// Adapted from Swash by Zicore (src/render/foam/foamBake.ts), MIT,
// Copyright (c) 2026 Zicore; the licence text is in LICENSES.md here.
import {foamWgsl} from './foam-wgsl.js'
import {foamBakeWgsl} from './foam-bake-wgsl.js'
import {churnBakeWgsl,CHURN_TILE} from './churn-wgsl.js'
import {uniformBlock,shaderModule,kernel,gpuTexture,sharedTexture,once} from './gpu-kit.js'

const FIELDS={grid:'u32',size:'u32',salt:'u32',tile:'f32',rMin:'f32',rMax:'f32',rPow:'f32',keep:'f32',
  contact:'f32',attract:'f32',reach:'f32',roam:'f32',cluster:'f32',clusterFreq:'f32',solidOnly:'f32'}
const BINS=4096
// The motion that draws the lace: pixels across, and layers ('eddies').
const EDDIES=512,EDDY_LAYERS=8
const constant=name=>Number(new RegExp(`const\\s+${name}\\s*:\\s*f32\\s*=\\s*([-\\d.e]+)`).exec(foamWgsl)[1])
const USES={
  seed:'P discsOut',relax:'P discsIn discsOut',separate:'P discsIn discsOut',
  raster_raft:'P discsIn rawOut',raster_dome:'P discsIn dst',eddies:'P eddiesOut',raster_lace:'P discsIn eddiesIn smp rawOut',
  histogram:'P raw bins',cumulate:'bins cdfOut',finish_raft:'raw cdf dst',
  rank_lace:'P raw cdf rawOut',finish_lace:'P raw dst',mip:'raw dst',
  raster_churn:'P rawOut',finish_churn:'P raw cdf dst',
  respond:'raw curveOut',respond_table:'curve dst'
}

// Its textures are there at once, for materials to be made of them; what is
// in them comes with `ready`.
export const foamTextures=(renderer,{size=1024,salt=1}={})=>once(renderer.backend.device,'foam textures',()=>{
  // One array, so that a material spends one binding on them: lace, raft,
  // domes (foam_LACE, foam_RAFT, foam_DOME in foam-wgsl.js), and the lumps of
  // churned water (churn-wgsl.js).
  // (nearest: they are read with the sampler of the water's surface.)
  const pictures=sharedTexture(renderer,{name:'foam pictures',width:size,layers:4,mips:1+Math.log2(size),nearest:true})
  const response=sharedTexture(renderer,{name:'foam response',width:64,height:16,nearest:true})
  return {pictures,response,bytes:pictures.bytes+response.bytes,ready:bake(renderer.backend.device,{size,salt,pictures,response})}
})
async function bake(device,{size,salt,pictures,response}){
  const layers={
    // Cells of 6.5 mm, bubbles of 3.4 to 8.6 mm, about 22 000 a square metre.
    raft:{grid:120,size,salt,tile:constant('foam_RAFT_TILE'),rMin:.26,rMax:.66,rPow:1.7,keep:.95,contact:.8,attract:.15,reach:.4,roam:1.6,cluster:0,clusterFreq:8,solidOnly:1},
    // Cells of 2.7 cm, bubbles of 9 to 33 mm.
    dome:{grid:52,size,salt:salt+1,tile:constant('foam_DOME_TILE'),rMin:.16,rMax:.62,rPow:1.3,keep:.9,contact:1,attract:.35,reach:.5,roam:1.2,cluster:.4,clusterFreq:9,solidOnly:0},
    // Cells of 7 cm, holes of 3 to 19 cm.
    lace:{grid:92,size,salt:salt+2,tile:constant('foam_LACE_TILE'),rMin:.2,rMax:1.45,rPow:2.2,keep:1,contact:.97,attract:.1,reach:.3,roam:1.2,cluster:.4,clusterFreq:9,solidOnly:0},
    churn:{size,salt:salt+3,tile:CHURN_TILE,solidOnly:0}
  }
  const text=format=>foamWgsl+uniformBlock.text('FoamBake',FIELDS)+(foamBakeWgsl+churnBakeWgsl).replace('OUT_FORMAT',format)
  const code=text('rgba16float'),module=await shaderModule(device,'foam bake',code)
  const K={}
  await Promise.all(Object.keys(USES).map(async entry=>{K[entry]=await kernel(device,{module,code,entry,names:USES[entry].split(' '),label:'foam '+entry})}))
  const trash=[],buffer=bytes=>{const b=device.createBuffer({size:bytes,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC});trash.push(b);return b}
  let pass
  const stage=label=>body=>{
    const e=device.createCommandEncoder({label:'foam '+label})
    pass=e.beginComputePass({label:'foam '+label});body();pass.end();device.queue.submit([e.finish()])
  }
  const run=(k,resources,x,y=x,z=1)=>{const [a,b]=K[k].group8??[8,8];K[k].run(pass,K[k].group(resources),Math.ceil(x/a),Math.ceil(y/b),z)}
  const params=name=>{const P=uniformBlock(device,'FoamBake',FIELDS).set(layers[name]);P.flush();trash.push(P.buffer);return P.buffer}
  K.cumulate.group8=[1,1];K.respond_table.group8=[4,4]
  const pack=(P,grid,steps,separate=false)=>{
    let a=buffer(grid*grid*16),b=buffer(grid*grid*16)
    run('seed',{P,discsOut:a},grid)
    for(let i=0;i<steps;i++){run('relax',{P,discsIn:a,discsOut:b},grid);[a,b]=[b,a]}
    if(!separate)return a
    run('separate',{P,discsIn:a,discsOut:b},grid)
    return b
  }
  const rank=(P,raw,n)=>{
    const bins=buffer(BINS*4),cdf=buffer((BINS+1)*4)
    run('histogram',{P,raw,bins},n);run('cumulate',{bins,cdfOut:cdf},1)
    return cdf
  }
  const raw=n=>{const t=gpuTexture(device,{label:'foam raw',size:n,format:'rgba32float'});trash.push(t);return t.texture}
  const [lace,raft,dome,churn]=[0,1,2,3].map(k=>(_,m)=>pictures.view(k,m))
  const eddies=device.createTexture({label:'foam eddies',size:[EDDIES,EDDIES,EDDY_LAYERS],format:'rgba16float',usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING});trash.push(eddies)
  const smp=device.createSampler({label:'foam eddies',addressModeU:'repeat',addressModeV:'repeat',magFilter:'linear',minFilter:'linear'})
  const mips=view=>{for(let m=1;m<pictures.levels;m++)run('mip',{raw:view(0,m-1),dst:view(0,m)},Math.max(1,size>>m))}

  const R=params('raft'),D=params('dome'),L=params('lace'),C=params('churn'),raftRaw=raw(size),laceRaw=raw(size),laceRanked=raw(size),churnRaw=raw(size)
  stage('raft')(()=>{
    run('raster_raft',{P:R,discsIn:pack(R,layers.raft.grid,24),rawOut:raftRaw},size)
    run('finish_raft',{raw:raftRaw,cdf:rank(R,raftRaw,size),dst:raft(0,0)},size)
    mips(raft)
  })
  stage('dome')(()=>{
    run('raster_dome',{P:D,discsIn:pack(D,layers.dome.grid,60,true),dst:dome(0,0)},size)
    mips(dome)
  })
  stage('eddies')(()=>run('eddies',{P:L,eddiesOut:eddies},EDDIES,EDDIES,EDDY_LAYERS))
  stage('lace')(()=>run('raster_lace',{P:L,discsIn:pack(L,layers.lace.grid,60),eddiesIn:eddies,smp,rawOut:laceRaw},size))
  stage('lace rank')(()=>run('rank_lace',{P:L,raw:laceRaw,cdf:rank(L,laceRaw,size),rawOut:laceRanked},size))
  stage('lace finish')(()=>{run('finish_lace',{P:L,raw:laceRanked,dst:lace(0,0)},size);mips(lace)})
  stage('churn')(()=>run('raster_churn',{P:C,rawOut:churnRaw},size))
  stage('churn finish')(()=>{run('finish_churn',{P:C,raw:churnRaw,cdf:rank(C,churnRaw,size),dst:churn(0,0)},size);mips(churn)})
  stage('response')(()=>{
    const curve=buffer(64*64*16)
    run('respond',{raw:raft(0,0),curveOut:curve},64)
    run('respond_table',{curve,dst:response.view()},64,16)
  })
  device.queue.onSubmittedWorkDone().then(()=>{for(const t of trash)t.destroy()})
}
