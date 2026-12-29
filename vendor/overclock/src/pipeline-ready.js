// Reuse Three's exact descriptor builder. Collect its synchronous descriptor
// in a private utility, without mutating the GPUDevice. Its async path in
// r180 never rejects the outer promise when compilation fails.
export function renderDescriptor(b,ro){
  const device=b.device
  let descriptor
  const capture=Object.create(b.pipelineUtils)
  capture.backend=Object.create(b)
  capture.backend.device={
    createPipelineLayout:args=>device.createPipelineLayout(args),
    // r187 fills one shared descriptor object and resets it after the
    // call, and wraps the call in an error scope. Keep our own copy.
    createRenderPipeline:args=>{descriptor={...args,...(args.multisample&&{multisample:{...args.multisample}})}},
    pushErrorScope(){},
    popErrorScope:()=>Promise.resolve(null)
  }
  capture.createRenderPipeline(ro,null)
  if(!descriptor)throw Error('Missing WebGPU render pipeline descriptor')
  return descriptor
}

// Three r180 puts the new RenderPipeline in its cache before createRenderPipelineAsync
// has settled. A second compileAsync for the same shaders skips creation, so its
// promise array would be empty. Share the GPU promise across *actual* cache hits,
// even if the two materials have different streaming variant keys.
export function pipelineReadiness(renderer,activity){
  const b=renderer.backend,p=renderer._pipelines
  if(!b?.isWebGPUBackend||!p?.getForRender||!b.pipelineUtils?.createRenderPipeline)return
  const device=b.device,create=b.createRenderPipeline,draw=b.draw,get=p.getForRender
  const jobs=new WeakMap()
  let pending=0,errors=0
  const label=ro=>[ro.object?.name||ro.object?.parent?.name||'(unnamed mesh)',
    ro.material?.name||ro.material?.type,ro.pipeline?.vertexProgram?.id,ro.pipeline?.fragmentProgram?.id].filter(v=>v!=null).join(' / ')

  const describe=ro=>renderDescriptor(b,ro)
  b.createRenderPipeline=function(ro,promises){
    if(!promises)return create.call(this,ro,promises)
    const pipeline=ro.pipeline,data=b.get(pipeline),stats=activity()
    const job={descriptor:describe(ro)}
    jobs.set(pipeline,job)
    pending++
    const promise=device.createRenderPipelineAsync(job.descriptor).then(gpu=>{
      data.pipeline??=gpu
      jobs.delete(pipeline)
    }).catch(error=>{
      if(data.pipeline){jobs.delete(pipeline);return}
      errors++
      job.failed=true
      const message=label(ro)+' / '+error.message
      if(stats)stats.lastPipelineError=message
      throw Error(message,{cause:error})
    }).finally(()=>{pending--;job.descriptor=null})
    job.promise=promise
    promises.push(promise)
  }
  p.getForRender=function(ro,promises=null){
    const pipeline=get.call(this,ro,promises)
    if(promises&&(pending||errors)){
      const job=jobs.get(pipeline)
      if(job&&!promises.includes(job.promise)){
        promises.push(job.promise)
        const stats=activity()
        if(stats)stats.pipelineWaits++
      }
    }
    return pipeline
  }
  // A cached Three RenderPipeline can outlive its GPU-side data. The
  // pending queue may already have drained when a streamed object reuses
  // the key. WebGPU rejects undefined handles. In an empty pass Three can
  // even skip the bind because the previous handle is also undefined.
  const RenderPipeline=globalThis.GPURenderPipeline
  const retries=new WeakMap()
  function repair(ro,data,info){
    const pipeline=ro.pipeline,job=jobs.get(pipeline),stats=activity()
    const frame=info?.frame??stats?.frames
    const recent=retries.get(pipeline)
    if(job?.failed||(recent&&(recent.at===frame||recent.attempts>=2))){
      if(stats)stats.skippedDraws++
      return false
    }
    const mesh=label(ro)
    if(stats)stats.lastPipelineMesh=mesh
    try{
      const handle=device.createRenderPipeline(job?.descriptor??describe(ro))
      if(!handle||(RenderPipeline&&!(handle instanceof RenderPipeline)))throw Error('No valid WebGPU render pipeline')
      data.pipeline=handle
      if(recent)retries.delete(pipeline)
      if(stats){
        stats.pipelineFallbacks++
        if(!job)stats.pipelineRepairs++
      }
      return true
    }catch(error){
      // Retry once on a later frame. Do not compile anew for every
      // instance, and do not catch any exception from an unrelated draw.
      retries.set(pipeline,{at:frame,attempts:(recent?.attempts??0)+1})
      if(stats){
        stats.lastPipelineError=mesh+' / '+error.message
        stats.skippedDraws++
      }
      return false
    }
  }
  b.draw=function(ro,info){
    const data=b.get(ro.pipeline),gpu=data.pipeline
    if((!gpu||(RenderPipeline&&!(gpu instanceof RenderPipeline)))&&!repair(ro,data,info))return
    return draw.call(this,ro,info)
  }
}
