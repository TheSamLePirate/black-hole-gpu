// The little that the water's own compute passes share: a uniform block
// packed by name, a pipeline from an entry point and the names it reads,
// and storage textures that Three's materials can read without a copy.
//
// The passes run on the renderer's device beside Three (as the media
// volumes do), because they need explicit control over what is bound,
// how often a pass runs in a frame and in which order.
import * as T from "../../three/build/three.webgpu.js"

const SIZE={f32:1,i32:1,u32:1,vec2f:2,vec2i:2,vec2u:2,vec3f:3,vec4f:4,vec4i:4,vec4u:4,mat4x4f:16}
const ALIGN={f32:1,i32:1,u32:1,vec2f:2,vec2i:2,vec2u:2,vec3f:4,vec4f:4,vec4i:4,vec4u:4,mat4x4f:4}
const VIEW={f:'f32',i:'i32',u:'u32'}
const kindOf=type=>type.startsWith('array')?'f':type.at(-1)==='2'?type[0]:type.at(-1)

// fields: {name: type}, in the order of the WGSL struct; `array<vec4f,n>`
// is allowed. The layout follows WGSL's own alignment rules, so the
// struct text and the bytes cannot disagree.
export function blockLayout(fields){
  const at={};let words=0
  for(const [name,type] of Object.entries(fields)){
    const list=/^array<vec4f,\s*(\d+)>$/.exec(type)
    const align=list?4:ALIGN[type],size=list?4*list[1]:SIZE[type]
    if(!align)throw TypeError('Unknown uniform type '+type)
    words=Math.ceil(words/align)*align
    at[name]={offset:words,size,view:VIEW[kindOf(type)]}
    words+=size
  }
  return {at,words:Math.ceil(words/4)*4}
}

export function uniformBlock(device,name,fields,label=name){
  const {at,words}=blockLayout(fields),bytes=new ArrayBuffer(words*4)
  const views={f32:new Float32Array(bytes),i32:new Int32Array(bytes),u32:new Uint32Array(bytes)}
  const buffer=device.createBuffer({label,size:bytes.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
  return {buffer,views,at,
    wgsl:blockText(name,fields),
    set(values){
      for(const [key,value] of Object.entries(values)){
        const f=at[key]
        if(!f)throw RangeError('No uniform '+key+' in '+name)
        if(typeof value==='number')views[f.view][f.offset]=value
        else if(value.toArray)value.toArray(views[f.view],f.offset)
        else views[f.view].set(value.length>f.size?value.slice(0,f.size):value,f.offset)
      }
      return this
    },
    flush(){device.queue.writeBuffer(buffer,0,bytes)},
    destroy(){buffer.destroy()}}
}
uniformBlock.text=(name,fields)=>blockText(name,fields)
export const blockText=(name,fields)=>`struct ${name} {\n${Object.entries(fields).map(([k,t])=>`  ${k}: ${t},`).join('\n')}\n}\n`

export async function shaderModule(device,label,code){
  const module=device.createShaderModule({label,code})
  const {messages}=await module.getCompilationInfo(),wrong=messages.filter(m=>m.type==='error')
  if(wrong.length)throw Error(`${label}: `+wrong.slice(0,4).map(m=>`${m.message} (line ${m.lineNum}: ${code.split('\n')[m.lineNum-1]?.trim()})`).join('; '))
  return module
}

// The number of each binding that a shader declares, by its name.
export function slotsOf(code){
  const slots={}
  for(const m of code.matchAll(/@group\(0\)\s*@binding\((\d+)\)\s*var(?:<[^>]*>)?\s+(\w+)\s*:/g))slots[m[2]]=+m[1]
  return slots
}

// What the entry points of a shader read and write, however deep down: gives a
// function that has the names of those bindings for the names of some entries.
// With `layout: 'auto'` a pipeline takes just these and no others, and a list kept
// by hand is wrong as soon as somebody changes the shader.
export function readsOf(code){
  const text=code.replace(/\/\/.*$/gm,''),slots=slotsOf(code),functions=new Map()
  for(const m of text.matchAll(/\bfn\s+(\w+)\s*\(/g)){
    let i=text.indexOf('{',m.index),deep=0;const from=i
    do{const c=text[i++];if(c==='{')deep++;else if(c==='}')deep--}while(deep)
    functions.set(m[1],{head:text.slice(m.index,from),body:text.slice(from,i)})
  }
  return (...entries)=>{
    const seen=new Set(),names=new Set(),next=[...entries]
    while(next.length){
      const f=next.pop();if(seen.has(f))continue
      if(!functions.has(f))throw RangeError('No function '+f+' in this shader')
      seen.add(f)
      // (A name of its own hides that of a binding.)
      const {head,body}=functions.get(f),own=new Set([...body.matchAll(/\b(?:let|var|const)\s+(\w+)/g),...head.matchAll(/[(,]\s*(?:@[^ ]+(?:\([^)]*\))?\s*)*(\w+)\s*:/g)].map(m=>m[1]))
      for(const [,w,called] of body.matchAll(/(?<!\.)\b([A-Za-z_]\w*)(\s*\()?/g)){
        if(called&&functions.has(w))next.push(w)
        else if(slots[w]!==undefined&&!own.has(w))names.add(w)
      }
    }
    return [...names]
  }
}

// The bindings an entry point uses, from the declarations in the shader:
// `@group(0) @binding(3) var state: texture_2d<f32>;`. `names`: those the
// entry reads or writes. Returns {pipeline, group(resources), run(...)}.
export async function kernel(device,{module,code,entry,names,constants,label=entry}){
  const slots=slotsOf(code)
  for(const n of names)if(slots[n]===undefined)throw RangeError(`${label}: no binding called ${n}`)
  const pipeline=await device.createComputePipelineAsync({label,layout:'auto',compute:{module,entryPoint:entry,constants}})
  const layout=pipeline.getBindGroupLayout(0)
  return {pipeline,label,
    group(resources){
      return device.createBindGroup({label,layout,entries:names.map(n=>{
        const r=resources[n]
        if(!r)throw RangeError(`${label}: nothing bound as ${n}`)
        return {binding:slots[n],resource:r instanceof GPUBuffer?{buffer:r}:r instanceof GPUTexture?r.createView():r}
      })})
    },
    run(pass,group,x,y=1,z=1){pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(x,y,z)},
    // As many as three numbers in a buffer say.
    runAs(pass,group,buffer,offset=0){pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroupsIndirect(buffer,offset)}
  }
}

const BYTES={rgba32float:16,rgba32uint:16,rg32uint:8,r32uint:4,rgba16float:8,rg32float:8,r32float:4,rgba8unorm:4,rg16float:4,r16float:2}
export function gpuTexture(device,{label,size,format,mips=1,usage=0}){
  const [w,h=w]=Array.isArray(size)?size:[size],X=GPUTextureUsage
  const texture=device.createTexture({label,size:[w,h],format,mipLevelCount:mips,
    usage:X.TEXTURE_BINDING|X.STORAGE_BINDING|X.COPY_SRC|X.COPY_DST|usage})
  let bytes=0
  for(let m=0;m<mips;m++)bytes+=Math.max(1,w>>m)*Math.max(1,h>>m)*BYTES[format]
  return {texture,bytes,mip:m=>texture.createView({baseMipLevel:m,mipLevelCount:1}),destroy(){texture.destroy()}}
}

// Two textures written in turn.
export function pingPong(device,options){
  const pair=[0,1].map(k=>gpuTexture(device,{...options,label:options.label+' '+k}))
  let now=0
  return {get read(){return pair[now].texture},get write(){return pair[now^1].texture},get side(){return now},
    swap(){now^=1},bytes:pair[0].bytes*2,destroy(){for(const p of pair)p.destroy()}}
}

// A texture owned by Three and written by compute passes: `map` for
// materials, `texture` and `view(layer, level)` for the passes. With
// `layers` it is an array. `nearest`: Three binds no sampler of its own for
// it; our WGSL reads it with the sampler of another of these textures
// (a material has few samplers to give away). `levelled`: its sampler goes
// from level to level too, for others that have several.
export function sharedTexture(renderer,{name,width,height=width,layers=0,mips=1,type=T.HalfFloatType,nearest=false,anisotropy=1,levelled=mips>1}){
  const t=layers?new T.StorageArrayTexture(width,height,layers):new T.StorageTexture(width,height)
  t.name=name;t.type=type;t.format=T.RGBAFormat;t.colorSpace=T.NoColorSpace
  t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=anisotropy
  t.magFilter=nearest?T.NearestFilter:T.LinearFilter
  t.minFilter=nearest?T.NearestFilter:levelled?T.LinearMipmapLinearFilter:T.LinearFilter
  t.generateMipmaps=false;t.mipmapsAutoUpdate=false
  // Three works out the number of levels from this list; nothing is uploaded.
  if(mips>1)t.mipmaps=Array.from({length:mips},(_,m)=>({width:Math.max(1,width>>m),height:Math.max(1,height>>m)}))
  renderer.initTexture(t)
  const gpu=renderer.backend.get(t).texture
  if(gpu.mipLevelCount<mips)throw Error(`${name}: ${gpu.mipLevelCount} levels instead of ${mips}`)
  let bytes=0
  for(let m=0;m<mips;m++)bytes+=Math.max(1,width>>m)*Math.max(1,height>>m)*(type===T.UnsignedByteType?4:8)*Math.max(1,layers)
  return {map:t,texture:gpu,bytes,levels:mips,
    view:(layer=0,level=0,count=1)=>gpu.createView({dimension:'2d',baseArrayLayer:layer,arrayLayerCount:1,baseMipLevel:level,mipLevelCount:count}),
    dispose(){t.dispose()}}
}

// Pipelines are made once per device and shared by everything that asks
// for the same key.
const made=new WeakMap()
export function once(device,key,make){
  let m=made.get(device)
  if(!m)made.set(device,m=new Map())
  if(!m.has(key))m.set(key,make())
  return m.get(key)
}

// Bind groups by what they hold, made on first use.
export function bindings(){
  const ids=new WeakMap(),groups=new Map();let next=1
  const idOf=o=>ids.get(o)||(ids.set(o,next),next++)
  return {
    get(k,resources){
      const key=idOf(k)+':'+Object.values(resources).map(idOf).join()
      let g=groups.get(key)
      if(!g)groups.set(key,g=k.group(resources))
      return g
    },
    clear(){groups.clear()}
  }
}
