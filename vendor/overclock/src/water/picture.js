// The water of one picture, worked out before it is lit.
//
// A shader that did it all at once, for every pixel of the mesh, was slow for
// three reasons: a pixel where two triangles meet is worked out twice, and the
// triangles are thin far away (one and a half times each on the whole); a
// shader as large as that keeps few pixels on the way at a time, so all of
// them wait for each thing it reads; and what one pixel in ten needs, foam or
// the mirror image of a rock, is in the way of the other nine. So the frame
// stops once, when everything solid is drawn, and then:
//
//   1. the mesh is drawn, but only how far away it is (and what of a river
//      before a fall the mesh is too coarse for: falls-wgsl.js; and the waves
//      that turn over, which no mesh from above can hold: barrels-wgsl.js),
//      and before it the clumps of white water (clumps-wgsl.js)
//   2. `sort` lists the squares of the picture with water in them
//   3. `look`    in those: the shape of the water and what is in it (for a sea three
//                shaders: near the eye, farther off, and for squares with both)
//   4. `foam`    where there is some
//   5. `mirror`  one pixel of four: what the water mirrors
//   6. `mend`    the others: from those four, or by looking themselves
//
// (and before the mirror `cut`, where the heights of the land are known: what the
// upper edge of the picture cuts off, skyline.js)
//
// and the surface (surface.js) shades each pixel once, from their results.
// All of it is kept per render target, as the copy of the scene is.
import * as T from "../../three/build/three.webgpu.js"
import {texture,vec2} from "../../three/build/three.tsl.js"
import {uniformBlock,blockText,shaderModule,kernel,once,gpuTexture,slotsOf,readsOf} from './gpu-kit.js'
import {PICTURE_FIELDS,pictureText,COLUMNS} from './picture-wgsl.js'
import {WAVES_FIELDS} from './sea-wgsl.js'
import {PAGE_FIELDS,PIECES} from './barrels-wgsl.js'
import {mirrorPhase,mirrorGrain} from './mirror.js'
import {skylineTexture,skylineCeiling,NO_SKYLINE,CUTS} from './skyline.js'
import {clumpPictures} from './clump-bake.js'
import {strewnPicture} from './drops.js'
import {foamWeb} from './whitecaps.js'
import {clumpLists} from './clumps.js'
import {CLUMP_BUDGET,CLUMP_GROUPS} from './clumps-wgsl.js'
import {LIVE_FIELD,LIVE_SIZES} from './clumps-live-wgsl.js'
import {FIELD,FIELD_SIZES,FIELD_VEILS} from './clumps-sea-wgsl.js'
import {NEAR} from './tiles.js'

// What the depth of a picture may be kept as; the second is three's own.
const DEPTHS=['depth32float','depth24plus']
const ENTRIES=['sort','look','foam','cut','mirror','mend'],CROWD=['clump_live','clump_order'],OF_CRESTS=['roll_sees','clump_cells','clump_rise','clump_field']
// Those that read what comes and goes with the maps of a sea (swell.js 'views').
const OF_SEA=['look','foam']
// What is drawn: the mesh with the lumps of whipped water on it (as far from the eye as
// there are any), the mesh as it lies, what leads up to a fall, and the waves that turn
// over, near, farther off, far away and in the distance.
const SHAPES={
  mesh:{vertex:'corner',fragment:'far_heaps',tiles:true},
  level:{vertex:'corner_level',fragment:'far_off',tiles:true},
  lead:{vertex:'lead',fragment:'far_off'}
},ROLLS={
  near:{vertex:'roll_near',fragment:'rolls'},
  middle:{vertex:'roll_middle',fragment:'rolls'},
  far:{vertex:'roll_far',fragment:'rolls'},
  distant:{vertex:'roll_distant',fragment:'rolls'}
}
// What works out the shape of the water: for a sea once for each kind of place, each with a
// list of its own (LOOKS in picture-wgsl.js).
export async function lookKernel(device,{sea,label='water picture look',...rest}){
  if(!sea)return kernel(device,{...rest,entry:'look',label})
  const all=await Promise.all([0,1,2].map(k=>kernel(device,{...rest,entry:'look',constants:{LOOKS:k},label:`${label} ${k}`})))
  return {label,group:resources=>all.map(k=>k.group(resources)),
    runAs(pass,groups,args){for(const [k,one] of all.entries())one.runAs(pass,groups[k],args,32+16*k)}}
}
export const pictureKernels=(device,sea=false)=>once(device,'water picture'+(sea?' with a sea':''),async()=>{
  const code=blockText('Picture',PICTURE_FIELDS)+(sea?blockText('Waves',WAVES_FIELDS)+blockText('Page',PAGE_FIELDS):'')+pictureText(sea),module=await shaderModule(device,'water picture',code),slots=slotsOf(code),reads=readsOf(code)
  const TILES=[{arrayStride:16,stepMode:'instance',attributes:[{shaderLocation:0,offset:0,format:'float32x4'}]}]
  const drawn=({vertex,fragment,tiles},format,make='createRenderPipelineAsync')=>device[make]({label:'water far off',layout:'auto',
    vertex:{module,entryPoint:vertex,buffers:tiles?TILES:[]},
    fragment:{module,entryPoint:fragment,targets:[{format:'r32float'},...(sea?[{format:'r32uint'}]:[])]},
    primitive:{topology:'triangle-list',cullMode:'back'},depthStencil:{format,depthWriteEnabled:true,depthCompare:'less-equal'}})
  const shapes=Object.entries(sea?{...SHAPES,...ROLLS}:SHAPES),over={srcFactor:'one',dstFactor:'one-minus-src-alpha'}
  const [passes,clumps,...depths]=await Promise.all([
    Promise.all([...ENTRIES,...CROWD,...(sea?OF_CRESTS:[])].map(async entry=>[entry,await (entry==='look'?lookKernel(device,{sea,module,code,names:reads(entry)}):kernel(device,{module,code,entry,names:reads(entry),label:'water picture '+entry}))])),
    device.createRenderPipelineAsync({label:'water clumps',layout:'auto',vertex:{module,entryPoint:'clump_corner'},
      fragment:{module,entryPoint:'clumped',targets:[{format:TEXTURES.crowds.format,blend:{color:over,alpha:over}}]},primitive:{topology:'triangle-list'}}),
    ...shapes.map(([,shape])=>Promise.all(DEPTHS.map(async format=>[format,await drawn(shape,format)])))
  ])
  // Each: the pipeline for a depth of that format, and its group of `inputs`.
  const groupOf=(...entries)=>{
    const names=reads(...entries)
    return (pipeline,inputs)=>device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:names.map(n=>({binding:slots[n],resource:inputs[n] instanceof GPUBuffer?{buffer:inputs[n]}:inputs[n]}))})
  }
  const draw=Object.fromEntries(shapes.map(([name,shape],k)=>{
    const all=new Map(depths[k])
    return [name,{
      pipeline(format){if(!all.has(format))all.set(format,drawn(shape,format,'createRenderPipeline'));return all.get(format)},
      group:groupOf(shape.vertex,shape.fragment)
    }]
  }))
  return {...Object.fromEntries(passes),draw,clumps:{pipeline:clumps,group:groupOf('clump_corner','clumped')}}
})

// share: pixels of the picture to one of these, each way.
const TEXTURES={
  aways:{format:'r32float',type:T.FloatType,as:T.RedFormat,share:1,bytes:4,drawn:true},
  looks:{format:'rgba32uint',type:T.UnsignedIntType,as:T.RGBAIntegerFormat,share:1,bytes:16,written:true},
  whites:{format:'rg32uint',type:T.UnsignedIntType,as:T.RGIntegerFormat,share:1,bytes:8,written:true},
  // (Until the last of the passes has written what is mirrored there it says
  // which piece of a wave that turns over a pixel shows.)
  seens:{format:'r32uint',type:T.UnsignedIntType,as:T.RedIntegerFormat,share:1,bytes:4,drawn:true,written:true},
  rays:{format:'rg32uint',share:2,bytes:8,drawn:true,written:true,inner:true},
  crowds:{format:'rgba8unorm',type:T.UnsignedByteType,as:T.RGBAFormat,share:1,bytes:4,drawn:true}
}

// looks: what the water is made of place by place (look-maps.js), or null.
// sea: whether there will be one with waves; `sea` and `barrels` of what this
// returns are then what knows them (swell.js) and those that turn over
// (barrels.js), and have to be there before the first picture. crowd: how many clumps
// of white water there may be in one. skyline: the heights of the land around, for
// what the water mirrors of it beside the picture (skyline.js), or null.
// Only run() needs the picture pipelines. Leave them compiling while the
// scene is built. Water waits for ready before the first draw.
export async function waterPicture(renderer,{fields,tiles,waves,ripples=null,foam,looks=null,sea=false,crowd:most=CLUMP_BUDGET,skyline=null}){
  const backend=renderer.backend,{device}=backend
  let K
  const ready=pictureKernels(device,sea).then(k=>{K=k})
  ready.catch(()=>{})
  const [clumped,strewn,web]=await Promise.all([clumpPictures(device),strewnPicture(device),sea?foamWeb(device):null]),X=GPUTextureUsage,B=GPUBufferUsage,kept=new Map(),crowd=clumpLists(renderer,sea)
  const NAMES=Object.keys(TEXTURES),SHOWN=NAMES.filter(k=>!TEXTURES[k].inner)
  const index=device.createBuffer({label:'water corners',size:tiles.corners.length*2,usage:B.INDEX|B.COPY_DST})
  device.queue.writeBuffer(index,0,new Uint16Array(tiles.corners))
  const smp=device.createSampler({label:'water picture',addressModeU:'repeat',addressModeV:'repeat',magFilter:'linear',minFilter:'linear',mipmapFilter:'linear',maxAnisotropy:8})
  const none=gpuTexture(device,{label:'no water picture',size:1,format:'rgba16float'}),array={dimension:'2d-array'},land=skyline?skylineTexture(device,skyline):null,ceiling=land&&skylineCeiling(device,skyline),cuts=device.createBuffer({label:'water, what the upper edge cuts off',size:16*CUTS,usage:B.STORAGE})
  const given={smp,surfaces:fields.maps.surface.texture.createView(array),states:fields.maps.state.texture.createView(array),waves:waves.view,ripples:(ripples?.map.texture??none.texture).createView(),
    pictures:foam.pictures.texture.createView(array),response:foam.response.texture.createView(),made:(looks?.texture??none.texture).createView(array),skyline:(land?.texture??none.texture).createView(),ceiling:(ceiling?.texture??none.texture).createView(),cuts,cutOut:cuts,
    ...crowd.bound,clumpSides:clumped.sides,clumpFronts:clumped.fronts,strewn:strewn.view,...(sea?{web:web.texture.createView()}:{})}
  const wrap=(name,gpu)=>{
    const t=new T.ExternalTexture(gpu)
    t.name='water '+name;t.type=TEXTURES[name].type;t.format=TEXTURES[name].as;t.colorSpace=T.NoColorSpace;t.generateMipmaps=false;t.minFilter=t.magFilter=T.NearestFilter
    return t
  }
  // (What stands in until the first picture has the same kind of numbers in
  // it, or three.js would make the material anew with the first frame.)
  const standIns=[],nodes={}
  for(const name of SHOWN){
    const t=device.createTexture({label:'water '+name,size:[1,1],format:TEXTURES[name].format,usage:X.TEXTURE_BINDING})
    standIns.push(t);nodes[name]=texture(wrap(name,t),vec2(0))
  }
  let bytes=crowd.bytes+clumped.bytes+strewn.bytes+(web?.bytes??0)+(land?.bytes??0)+(ceiling?.bytes??0)+cuts.size
  function free(p){
    for(const m of Object.values(p.maps))m.dispose()
    for(const t of [...Object.values(p.gpu),p.lists,p.args,p.foamArgs,p.S])t.destroy()
    bytes-=p.bytes
  }
  // The textures, lists and bind groups for a target of this size.
  function pictureOf(key,{width,height,depth,colour}){
    let p=kept.get(key)
    if(p?.width===width&&p.height===height&&p.depth===depth)return p
    if(p)free(p)
    const most=Math.ceil(width/8)*Math.ceil(height/8),buffer=(label,size,usage)=>device.createBuffer({label,size,usage:B.STORAGE|usage})
    p={width,height,depth,most,gpu:{},maps:{},bytes:(sea?24:12)*most,S:uniformBlock(device,'Picture',PICTURE_FIELDS,'water picture'),
      lists:buffer('water squares',(sea?24:12)*most,0),args:buffer('water squares, how many',empty.byteLength,B.INDIRECT|B.COPY_DST),foamArgs:buffer('water squares with foam',empty.byteLength,B.INDIRECT|B.COPY_DST)}
    const views=p.views={}
    for(const name of NAMES){
      const {format,share,drawn,written,bytes}=TEXTURES[name],size=[Math.ceil(width/share),Math.ceil(height/share)]
      p.gpu[name]=device.createTexture({label:'water '+name,size,format,usage:X.TEXTURE_BINDING|(written?X.STORAGE_BINDING:0)|(drawn?X.RENDER_ATTACHMENT:0)})
      views[name]=p.gpu[name].createView();if(!TEXTURES[name].inner)p.maps[name]=wrap(name,p.gpu[name])
      p.bytes+=size[0]*size[1]*bytes
    }
    const {lists,args,foamArgs}=p,all=p.inputs={...given,...views,S:p.S.buffer,lookOut:views.looks,whiteOut:views.whites,rayOut:views.rays,seenOut:views.seens,lists,listed:lists,args,foamArgs,counted:args,rolled:views.seens,
      depths:backend.get(depth).texture.createView({aspect:'depth-only'}),colours:backend.get(colour).texture.createView(),landShade:api.shade}
    if(api.barrels){
      const {shape:{table,line},pieces,drawn,seen,breaks,page,lines}=api.barrels
      Object.assign(all,{barrelTable:table,barrelLine:line,pieces,pieceCounts:drawn,rollsOut:seen,rollsSeen:seen,B:page,lines,breaks:breaks.createView()})
    }
    p.groups=Object.fromEntries((sea?ENTRIES.filter(k=>!OF_SEA.includes(k)):ENTRIES).map(k=>[k,K[k].group(k==='foam'?{...all,counted:foamArgs}:all)]))
    p.corner=new Map()
    bytes+=p.bytes
    kept.set(key,p)
    return p
  }
  const corner=new T.Vector4(),right=new T.Vector4(),down=new T.Vector4(),eye=new T.Vector4(),still=new T.Vector4(0,0,1,0),alike=new T.Vector4(0,0,0,-1)
  // Every list begins empty: groups in a row, rows, layers; how many. (Then the columns: see 'Lists'.)
  // And over no column of the picture anything stands.
  const empty=new Uint32Array([...Array(sea?5:2).fill([256,0,1,0]).flat(),...Array(COLUMNS).fill(0xffffffff),...Array(COLUMNS/32).fill(0)]),nobody=new Uint32Array([0,1,1,0])
  const {lies,stands,lead}=land??NO_SKYLINE,lying={lies,stands,lead}
  let told=false,crowding=false

  // (kept, crowd: for tools that time or read the passes by themselves.)
  const api={ready,nodes,get bytes(){return bytes},kept,crowd,
    // A rotor over the water: {x, z, radius, height, strength, run: [x, z], past: [x, z]}, or null.
    wash:null,
    // What of the land around stands in clouds (skyline.js), where its heights are known.
    ceiling,
    // Whether they ran in this frame (water.js says when one begins).
    ran:false,
    // Whether the live water around the eye runs and is in view: churned it throws up clumps.
    near:false,
    // Whether clumps of white water may stand up somewhere: there, where a wave turns over, or out
    // on the sea where crests break.
    get crowded(){return !!(api.near||api.barrels?.on||api.sea?.floats.foam[2])},
    // The falls (falls.js), whose lips the river is drawn up to; or null.
    falls:null,
    // The waves of the sea (swell.js) and those that turn over, or null; and the
    // map of where the land shades the water (mist.js), which goes with them.
    sea:null,barrels:null,shade:null,
    // Between two halves of the pass that draws the scene (scene-copy.js):
    // `half` are its attachments, `copy` is the scene drawn so far. uniforms:
    // those of the surface.
    run({encoder,half,context,copy,camera,uniforms:u}){
      const target=context.renderTarget,behind=target?backend.get(context.depthTexture).texture:backend.textureUtils.getDepthBuffer(context.depth,context.stencil)
      if(behind.sampleCount>1){if(!told)console.warn('Water needs a picture that is not multisampled');told=true;return}
      const p=pictureOf(target??renderer,copy),w=waves.uniforms,P=camera.projectionMatrix.elements,M=camera.matrixWorld.elements
      const wide=2/(p.width*P[0]),high=2/(p.height*P[5]),x=(P[8]-1)/P[0],y=(P[9]+1)/P[5]
      right.set(M[0]*wide,M[1]*wide,M[2]*wide,0);down.set(-M[4]*high,-M[5]*high,-M[6]*high,0)
      corner.set(M[0]*x+M[4]*y-M[8],M[1]*x+M[5]*y-M[9],M[2]*x+M[6]*y-M[10],0)
      eye.set(M[12],M[13],M[14],Math.abs(P[5])*p.height/2)
      p.S.set({world:M,view:camera.matrixWorldInverse.elements,proj:P,grids:fields.grids.value,blur:w.blur.value,corner,right,down,eye,
        clock:fields.clock.value,tiles:w.tiles.value,rough:w.rough.value,gust:w.gust.value,caps:w.caps.value,rows:w.rows.value,
        ripples:ripples?ripples.grid.value:still,sun:u.sun.value,madeA:looks?looks.outside[0]:alike,madeB:looks?looks.outside[2]:alike,...lying,over:ceiling?.laps?ceiling.over:NO_SKYLINE.over,
        inland:w.inland.value,lap:w.lap.value,beyond:fields.beyond.value,tide:fields.tide.value,creep:w.creep.value,centre:tiles.eye.value,drawnOut:tiles.out.value,
        datum:fields.datum.value,shelter:u.shelter.value,small:u.small.value,fine:w.fine.value,rain:u.rain.value,foamGain:u.foamGain.value,grain:u.grain.value,heaps:u.heaps.value,crowd:most,wash:api.wash?[api.wash.x,api.wash.z,api.wash.radius,api.wash.height]:[0,0,1,1],washGo:api.wash?[...api.wash.run,...api.wash.past]:[0,0,0,0],washes:api.wash?.strength??0,far:camera.far,ior:u.ior.value,reach:u.reach.value,
        phase:mirrorPhase.value,noise:mirrorGrain.value,march:u.march.value,copied:u.copied.value>.5?1:0,most:p.most}).flush()
      if(sea){
        // (Its maps come and go as the eye moves along the coast.)
        api.sea.tell([M[12],M[14]],waves.levels)
        if(p.of!==api.sea.version){
          p.of=api.sea.version
          const all=Object.assign(p.inputs,api.sea.views())
          p.groups.look=K.look.group(all);p.groups.foam=K.foam.group({...all,counted:p.foamArgs});p.crowd=p.sees=null
        }
      }
      const within=(label,record)=>{const pass=encoder.beginComputePass({label});record(pass);pass.end()}
      device.queue.writeBuffer(p.args,0,empty);device.queue.writeBuffer(p.foamArgs,0,empty)
      if(api.barrels?.on){
        const {seen,blank}=api.barrels
        encoder.copyBufferToBuffer(blank,0,seen,0,blank.size)
        within('water breakers',pass=>K.roll_sees.run(pass,p.sees??=K.roll_sees.group(p.inputs),Math.max(...PIECES)/64,PIECES.length))
      }
      const depth=half.depthStencilAttachment,draw=encoder.beginRenderPass({label:'water far off',colorAttachments:(sea?[p.views.aways,p.views.seens]:[p.views.aways]).map(view=>({view,loadOp:'clear',storeOp:'store'})),
        depthStencilAttachment:{view:depth.view,depthLoadOp:'load',depthStoreOp:'store',...(context.stencil?{stencilLoadOp:'load',stencilStoreOp:'store'}:{})}})
      const take=(shape,inputs=p.inputs)=>{
        const pipeline=shape.pipeline(behind.format)
        if(!p.corner.has(pipeline))p.corner.set(pipeline,shape.group(pipeline,inputs))
        draw.setPipeline(pipeline);draw.setBindGroup(0,p.corner.get(pipeline))
      }
      const {tiles:patches,args:many,parted,partedArgs}=tiles.buffers
      draw.setIndexBuffer(index,'uint16')
      if(u.heaps.value>0){
        draw.setVertexBuffer(0,parted)
        for(const shape of ['mesh','level']){take(K.draw[shape]);draw.drawIndexedIndirect(partedArgs,0)}
        draw.setVertexBuffer(0,parted,16*NEAR);draw.drawIndexedIndirect(partedArgs,20)
      }else{draw.setVertexBuffer(0,patches);take(K.draw.level);draw.drawIndexedIndirect(many,0)}
      if(api.falls){take(K.draw.lead,{...p.inputs,strips:api.falls.buffers.strips});draw.drawIndirect(api.falls.buffers.args,20)}
      if(api.barrels?.on){
        draw.setIndexBuffer(api.barrels.shape.index,'uint16')
        for(const [k,shape] of Object.keys(ROLLS).entries()){take(K.draw[shape]);draw.drawIndexedIndirect(api.barrels.seen,20*k)}
      }
      draw.end()
      // (What lays them over the scene draws nothing while there are none.)
      if(api.crowded||crowding)encoder.clearBuffer(crowd.args)
      if(api.barrels?.on)device.queue.writeBuffer(crowd.groups,0,nobody)
      crowding=api.crowded
      if(crowding){
        const {cells,rise,field,live,order,draw}=p.crowd??={...(sea?{cells:K.clump_cells.group(p.inputs),rise:K.clump_rise.group(p.inputs),field:K.clump_field.group(p.inputs)}:{}),live:K.clump_live.group(p.inputs),order:K.clump_order.group(p.inputs),draw:K.clumps.group(K.clumps.pipeline,p.inputs)}
        within('water clumps',pass=>{
          // (Every piece of a crest, 64 to a group, and those cells on them that one sees; the crests
          // out on the sea; what is churned near the eye; then what they threw up is sorted.)
          if(api.barrels?.on){K.clump_cells.run(pass,cells,Math.max(...PIECES)/64,PIECES.length);K.clump_rise.runAs(pass,rise,crowd.groups)}
          if(api.sea?.floats.foam[2])K.clump_field.run(pass,field,FIELD/8,FIELD/8,FIELD_SIZES+FIELD_VEILS)
          if(api.near)K.clump_live.run(pass,live,LIVE_FIELD/8,LIVE_FIELD/8,LIVE_SIZES)
          K.clump_order.run(pass,order,CLUMP_GROUPS)
        })
        const over=encoder.beginRenderPass({label:'water clumps',colorAttachments:[{view:p.views.crowds,loadOp:'clear',storeOp:'store'}]})
        over.setPipeline(K.clumps.pipeline);over.setBindGroup(0,draw);over.drawIndirect(crowd.args,0)
        over.end()
      }
      encoder.beginRenderPass({label:'water mirror',colorAttachments:[{view:p.views.rays,loadOp:'clear',storeOp:'store'}]}).end()
      within('water look',pass=>{
        K.sort.run(pass,p.groups.sort,Math.ceil(p.width/128),Math.ceil(p.height/128))
        K.look.runAs(pass,p.groups.look,p.args)
      })
      within('water foam',pass=>K.foam.runAs(pass,p.groups.foam,p.foamArgs))
      within('water mirror',pass=>{if(land)K.cut.run(pass,p.groups.cut,CUTS/16);K.mirror.runAs(pass,p.groups.mirror,p.args,16);K.mend.runAs(pass,p.groups.mend,p.args)})
      for(const name of SHOWN)nodes[name].value=p.maps[name]
      api.ran=true
    },
    dispose(){
      for(const p of kept.values())free(p)
      for(const t of standIns)t.destroy()
      kept.clear();index.destroy();none.destroy();cuts.destroy();crowd.destroy();land?.destroy();ceiling?.destroy()
    }
  }
  return api
}
