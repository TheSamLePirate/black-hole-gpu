import {renderDescriptor} from '../pipeline-ready.js'
import {keepDrawnOnce} from './drawn-once.js'

// View providers may create their batches lazily inside onBeforeRender.
// Register only reachable, empty instances during the covered traversal.
const coverage=new WeakMap()
export function coverEmptyBatch(scene,mesh){
  const hidden=coverage.get(scene)
  if(!hidden||mesh.visible||mesh.geometry.instanceCount!==0)return
  hidden.add(mesh)
  mesh.visible=true
}

// Call while the surface is covered, after loading static textures and
// environment probes. Traverse the real nested views, shadows and post.
// Nothing is drawn but what is drawn once and then kept (drawn-once.js).
// No pending native pipeline may be consumed as a draw handle.
export async function preparePipelines(renderer,record,{examples=[],library=null,scene=null,impacts=null}={}){
  const b=renderer.backend
  if(!b?.isWebGPUBackend||!b.device?.createRenderPipelineAsync||!b.pipelineUtils?.createRenderPipeline)return null
  if(scene&&coverage.has(scene))throw Error('Scene is already preparing pipelines')
  const hidden=new Set()
  const start=performance.now()
  const saved=b.createRenderPipeline,draw=b.draw
  const pending=new Map(),counts={}
  const frame=renderer._nodes?.nodeFrame,first=frame?.frameId
  const later=ro=>{
    const pipeline=ro.pipeline
    if(pending.has(pipeline))return
    const data=b.get(pipeline),descriptor=renderDescriptor(b,ro)
    const name=ro.material.name||ro.material.type
    counts[name]=(counts[name]||0)+1
    const compile=library?library.request(descriptor):b.device.createRenderPipelineAsync(descriptor)
    const task=compile.then(handle=>{
      data.pipeline=handle
      return null
    },error=>new Error(name+' pipeline failed: '+error.message,{cause:error}))
    pending.set(pipeline,task)
  }
  const nothing=()=>{},use=(paint,make)=>{b.draw=paint;b.createRenderPipeline=make}
  const drawn=run=>{
    const now=[b.draw,b.createRenderPipeline]
    use(draw,saved)
    try{return run()}finally{use(...now)}
  }
  use(nothing,later)
  // Register unusual vertex layouts in every applicable pass even when
  // their representative is outside the initial camera. No visible draw
  // or layer changes. Restore the flags before any asynchronous work.
  const savedCull=new Map()
  let release,effects
  try{
    release=library?.watch()
    for(const mesh of examples){
      if(savedCull.has(mesh))continue
      savedCull.set(mesh,mesh.frustumCulled)
      mesh.frustumCulled=false
    }
    if(scene)coverage.set(scene,hidden)
    keepDrawnOnce(drawn,()=>{
      if(impacts?.game)effects=impacts.game.recordPipelines(record,impacts.fx.projectors())
      else record()
    })
  }finally{
    if(scene)coverage.delete(scene)
    for(const mesh of hidden)if(mesh.geometry.instanceCount===0)mesh.visible=false
    for(const [mesh,cull] of savedCull)mesh.frustumCulled=cull
    b.draw=draw
    b.createRenderPipeline=saved
    release?.()
  }
  const collected=performance.now()
  const compute=effects?.compute??[]
  const compile=compute.length?renderer.compileComputeAsync(compute):null
  const [results]=await Promise.all([Promise.all(pending.values()),compile])
  performance.measure('shaders: asked for',{start,end:collected})
  performance.measure('shaders: made',{start:collected,detail:{count:pending.size,names:counts}})
  const failures=results.filter(Boolean)
  if(failures.length)throw new AggregateError(failures,failures[0].message)
  // A warm-up that completed between two RAF callbacks still needs
  // fresh shadow maps and reflector textures in the first visible frame.
  if(frame&&frame.frameId===first)frame.update()
  return {library:library?.stats(),count:pending.size,examples:savedCull.size,emptyBatches:hidden.size,
    effectObjects:effects?.objects??0,compute:compute.length,counts,collectMs:collected-start,waitMs:performance.now()-collected}
}
