// The long waves of the sea on the graphics card (sea-wgsl.js): the tables of
// sea.js as textures, for each live square of the fields a texture of what the
// waves do there now, for the others how far they lift them, and for the picture
// what each of its pixels needs to know them by itself (far-sea-wgsl.js).
//
//   const swell = await seaSwell(renderer, {fields, state, winds, waves})
//                                                waves: wind-waves.js, for its middling ones
//   swell.shape(chart)                           the ground: a chart of
//                                                sea-ground.js; it fades in
//   each frame: swell.begin(time); after waves.update: swell.ride({encoder, time, eye}), and
//   swell.float({encoder, time, eye, wind}) for the foam on the open sea (whitecaps.js)
//   each frame, inside the pass of a window: swell.run(pass, k, {...})
//   each picture: swell.tell([x, z], waves.levels); views() is what its shader reads, and
//   something else each time that `version` has gone up
import {FLOW_FIELDS} from './flow-wgsl.js'
import {wavesWgsl,WAVES_FIELDS,NEST_FIELDS,MAX_WAVES,PILE_BLOCK,RIDES} from './sea-wgsl.js'
import {uniformBlock,blockText,shaderModule,kernel,gpuTexture,bindings,once,readsOf} from './gpu-kit.js'
import {longFirst,packMap,half,MORE_LAYERS} from './sea-ground.js'
import {packWgsl,PACK_FIELDS} from './sea-pack-wgsl.js'
import {lap} from './noise.js'
import {WANDER,pushes,headOf} from './sea.js'
import {BLOWS,MOST_STORMS} from './sea-winds.js'
import {TILE,seaTile} from './sea-tile.js'
import {seaWhitecaps} from './whitecaps.js'

const TURN=2*Math.PI,ease=t=>{const u=Math.min(1,Math.max(0,t));return u*u*(3-2*u)}
// Layers of a map that go to the card in one frame: about a megabyte each.
const PORTION=6

export const swellKernel=device=>once(device,'water waves',async()=>{
  const code=blockText('Flow',FLOW_FIELDS)+blockText('Waves',WAVES_FIELDS)+wavesWgsl,module=await shaderModule(device,'water waves',code),reads=readsOf(code),names=['ride','waves','lifts','piles']
  const own=blockText('Pack',PACK_FIELDS)+packWgsl,packs=await shaderModule(device,'water wave maps',own)
  const [pack,...made]=await Promise.all([kernel(device,{module:packs,code:own,entry:'pack',names:readsOf(own)('pack'),label:'water wave maps'}),
    ...names.map(entry=>kernel(device,{module,code,entry,names:reads(entry),label:'water '+entry}))])
  return {pack,...Object.fromEntries(names.map((n,k)=>[n,made[k]]))}
})
const heightOf=waves=>4*Math.sqrt(waves.reduce((s,w)=>s+w.amplitude**2/2,0))
// What the cards know of the winds of a sea (`Waves` in sea-wgsl.js), once for all. gains: how
// high each of its waves, in the cards' order, goes in every wind of the table, two waves and
// two winds at a time. levels(shortest): all of them for each wind: how high, how tightly
// those pack the surface that are shorter than so many metres, and how steep. usual: how
// high they are as a rule: between the usual wind and the strongest.
export function windTables(state,waves,winds){
  const gains=new Float32Array(BLOWS*MAX_WAVES*2),told=new Map(),{way}=headOf(waves),tall=heightOf(waves)
  for(let i=0;i<BLOWS;i++)for(const [q,w] of waves.entries())gains.set([w.grown[i],w.grown[i+1]],(i*MAX_WAVES/2+(q>>1))*4+2*(q&1))
  return {gains,usual:winds?Math.sqrt(tall*tall*winds.rise(winds.state.winds.usual)):tall,levels(shortest){
    if(!told.has(shortest)){
      const root=(i,f)=>Math.sqrt(waves.reduce((s,w)=>s+(w.k*w.amplitude*w.grown[i]*f(w))**2/2,0)),out=new Float32Array(4*(BLOWS+1))
      for(let i=0;i<=BLOWS;i++)out.set([state.rises[i],root(i,w=>w.k*shortest>TURN?pushes(w,way):0),root(i,()=>1),1],4*i)
      told.set(shortest,out)
    }
    return told.get(shortest)
  }}
}
// And how it blows at a moment, around a place.
export function windsNow(winds,[x,z],time){
  const even=!winds||winds.even,air=even?{usual:winds?.at(x,z,time)??0,storms:[]}:winds.seen([x,z],time),map=winds?.state.winds.map,storms=new Float32Array(8*MOST_STORMS)
  storms.set(air.storms)
  return {winds:[air.usual,air.storms.length/8,winds?.most>0?BLOWS/winds.most:0,even?0:1],airs:map?[...map.origin,1/(map.cell*map.width),1/(map.cell*map.height)]:[0,0,0,0],storms}
}
// winds: how hard it blows where and when (sea-winds.js `seaWinds`), null: everywhere as
// hard as it ever does. live: the squares that the waves run in; layers: all that know of them.
export async function seaSwell(renderer,{fields,state,winds=null,waves:small,layers=[1,2,3],live:running=[1]}){
  if(state.waves.length>MAX_WAVES)throw RangeError(`At most ${MAX_WAVES} long waves`)
  const device=renderer.backend.device,[make,floats]=await Promise.all([swellKernel(device),seaWhitecaps(renderer,{waves:small,cells:fields.cells})])
  const soft=once(device,'water wave sampler',()=>device.createSampler({label:'water waves',addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge',magFilter:'linear',minFilter:'linear'}))
  const groups=bindings(),own=new Map()
  for(const k of layers){
    const tex=(label,format,size=fields.cells)=>gpuTexture(device,{label:`water ${label} ${k}`,size,format}),runs=running.includes(k)
    own.set(k,{out:tex('waves','rgba16float'),caps:runs?tex('whitecaps','rgba16float'):null,high:runs?tex('wave heights','r32float'):null,labels:runs?tex('which water','rgba16float'):null,piled:runs?tex('level that waves raise','rgba16float',fields.cells/PILE_BLOCK):null,block:uniformBlock(device,'Waves',WAVES_FIELDS,'water waves '+k)})
  }
  const seen=uniformBlock(device,'Waves',WAVES_FIELDS,'water waves in the picture')
  const nest=uniformBlock(device,'Nest',NEST_FIELDS,'water nest')
  // Which water is over a place, for a square around the eye: its corner there now.
  const {carried}=small,rides=carried.texture.createView(),around=uniformBlock(device,'Waves',WAVES_FIELDS,'water waves around the eye'),span=RIDES.cells*RIDES.cell
  const packing=gpuTexture(device,{label:'how the waves pack the water',size:RIDES.cells,format:'rgba16float'}),packed=packing.mip(0)
  let corner=null
  const order=longFirst(state),waves=order.map(q=>state.waves[q])
  // Its height for a fall of 1.
  const slow=(state.period/TURN)**2
  // How much of each the middling waves are where it is deep, and what each wind makes of those.
  const tile=seaTile(state),deeps=new Float32Array(MAX_WAVES),middles=new Float32Array(4*(BLOWS+1))
  for(const [q,w] of waves.entries())deeps[q]=w.deep??0
  if(tile)for(let i=0;i<=BLOWS;i++){const g=tile.gains(tile.most*i/BLOWS);middles.set([tile.rise(g),...tile.runs(g),tile.steep(g)],4*i)}

  // Where most of them go, and the one that crests are counted by.
  const {way,main}=headOf(waves)
  // What each makes of the patterns of a place, the greatest pattern first.
  const wander=new Float32Array(MAX_WAVES*4),sized=[1,2,3].map(s=>waves.filter(w=>w.wander[0]>=s).length)
  for(const [q,w] of waves.entries())wander.set(w.wander.slice(1),q*4)

  const {gains,levels:levelsOf,usual}=windTables(state,waves,winds),tall=heightOf(waves)
  const flat=new Float32Array(4*(BLOWS+1)),painted=winds?.state.winds.map??null,{width:across=1,height:down=1,share=[1]}=painted??{}
  const windMap=device.createTexture({label:'water winds',size:[across,down],format:'r16float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST})
  device.queue.writeTexture({texture:windMap},Uint16Array.from(share,half),{bytesPerRow:2*across},[across,down])

  // Maps on the card, and one of a single texel for a map that is not there.
  const cards=new Map(),use=GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST
  function card(m){
    const w=m?.width??1,h=m?.height??1
    const lag=device.createTexture({label:'water wave map',size:[w,h,waves.length+MORE_LAYERS],format:'rgba16float',usage:use|GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.COPY_SRC}),surf=device.createTexture({label:'water surf map',size:[w,h],format:'rgba16float',usage:use})
    return {lag,surf,view:lag.createView({dimension:'2d-array'}),where:m?[m.origin[0],m.origin[1],m.cell,1]:[0,0,1,0],size:[w,h],bytes:m?w*h*8*(waves.length+MORE_LAYERS+1):0,left:m?waves.length+MORE_LAYERS+1:0}
  }
  const none=card(null)
  // One wave of a map: the card packs it itself. (The page takes a fifth of a second for all of
  // them, and who comes back to a coast wants two maps in one frame.)
  const which=uniformBlock(device,'Pack',PACK_FIELDS,'which water wave of a map')
  let table=null
  function pack(m,c,q){
    const {width:w,height:h,cell}=m,n=w*h,v=waves[q],from=order[q]*n
    if(!(table?.size>=8*n)){table?.destroy();table=device.createBuffer({label:'water wave of a map',size:8*n,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});groups.clear()}
    device.queue.writeBuffer(table,0,m.lag,from,n);device.queue.writeBuffer(table,4*n,m.gain,from,n)
    which.set({size:[w,h],layer:q,cell,way:[v.x,v.z],runs:[v.x*v.k,v.z*v.k]}).flush()
    const encoder=device.createCommandEncoder({label:'water wave map'}),pass=encoder.beginComputePass({label:'water wave map'})
    make.pack.run(pass,groups.get(make.pack,{Q:which.buffer,table,layers:c.view}),Math.ceil(w/8),Math.ceil(h/8))
    pass.end();device.queue.submit([encoder.finish()])
  }
  // Writes up to `most` layers that are not there yet; true when all are.
  function load(most){
    for(const [m,c] of cards)while(c.left>0){
      if(most--<=0)return false
      const {width:w,height:h}=m,n=w*h*4,q=--c.left,k=q-waves.length,layout={bytesPerRow:w*8}
      if(k<0){pack(m,c,q);continue}
      // (These few stay with the map, for the next time.)
      const {more,surf}=m.packed??=packMap(m)
      if(k<MORE_LAYERS)device.queue.writeTexture({texture:c.lag,origin:[0,0,q]},more.subarray(k*n,k*n+n),layout,[w,h,1])
      else device.queue.writeTexture({texture:c.surf},surf,layout,[w,h])
    }
    return true
  }
  // now, before: {coast, far, chart}. While one gives way to the other both
  // are drawn, each with its share.
  const nothing={coast:none,far:none,chart:null}
  let now=nothing,before=nothing,next=null,turned=0,over=0,risen=null,time_=0,version=1
  const more=new Float64Array(4)
  const older=time=>before===nothing||!(over>0)?0:1-ease((time-turned)/over)
  function sweep(){
    const kept=new Set([now,before,next].flatMap(s=>s?[s.coast,s.far]:[]))
    for(const [m,c] of cards)if(!kept.has(c)){c.lag.destroy();c.surf.destroy();cards.delete(m)}
    groups.clear();version++
  }
  // Tells a shader how they stand at a time, from the corner [x, z] on.
  // shortest: metres; it leaves out waves shorter than that. middle: of what it works
  // out: of all storms those count that have most to say there. short: what else the picture
  // has to know of the winds (wind-waves.js `levels`).
  function fill(block,[x,z],{time=time_,shortest=0,live=false,middle=[x,z],short=null}={}){
    const wave=new Float32Array(MAX_WAVES*8)
    let turns=0
    for(const [q,w] of waves.entries()){
      const kx=w.x*w.k,kz=w.z*w.k,whole=w.phase+kx*x+kz*z-w.omega*time,phase=whole%TURN
      if(q===main)turns=Math.round((whole-phase)/TURN)
      wave.set([kx,kz,phase,w.amplitude,w.x,w.z,w.omega,w.k],q*8)
    }
    const {coast:a,far:b}=now,{coast:c,far:d}=before
    let levels=levelsOf(shortest)
    if(short){levels=Float32Array.from(levels);for(let i=0;i<=BLOWS;i++){levels[4*i+1]=short.fine[i];levels[4*i+3]=short.limits[i]}}
    block.set({coast:a.where,far:b.where,sizes:[...a.size,...b.size],coast0:c.where,far0:d.where,sizes0:[...c.size,...d.size],older:older(time),
      count:waves.length,live:live?1:0,shortest,rise:api.rising(time),slow,tall,usual,way,
      curl:state.curl??1,main,turns:turns+lap(-turns),groups:[...sized,0],wander,wave,deeps,middles,
      middling:[TILE.size,tile?1/Math.max(small.rise,1e-6):0,0,tile?1:0],ridden:corner?[...corner,1/span,1]:[0,0,0,0],
      ...windsNow(winds,middle,time),levels,lively:short?.lively??flat,squares:floats.squares,foam:floats.foam,gains}).flush()
  }
  // The maps, as the names in the shaders have them.
  const maps=()=>({soft,coastMap:now.coast.view,farMap:now.far.view,coastSurf:now.coast.surf,farSurf:now.far.surf,coastMap0:before.coast.view,farMap0:before.far.view,coastSurf0:before.coast.surf,farSurf0:before.far.surf,windMap,rides})
  const api={
    state,
    // How high the waves go, 0..1, against what the state says; and how many
    // seconds they take to get up when the first ground is known, after the
    // first frame. (Before that nothing moves.)
    high:1,grow:0,
    get bytes(){return floats.bytes+packing.bytes+2*across*down+(table?.size??0)+[...cards.values()].reduce((a,c)=>a+c.bytes,0)+[...own.values()].reduce((a,o)=>a+o.out.bytes+(o.caps?.bytes??0)+(o.high?.bytes??0)+(o.piled?.bytes??0)+(o.labels?.bytes??0),0)},nest:nest.buffer,
    // The ground from now on. seconds: from one to the other.
    shape(chart,{seconds=4}={}){
      const [coast,far]=chart.maps.length>1?chart.maps:chart.maps[0]?.cell>4?[null,chart.maps[0]]:[chart.maps[0],null]
      const of=m=>{if(!m)return none;let c=cards.get(m);if(!c)cards.set(m,c=card(m));return c}
      next={coast:of(coast),far:of(far),chart,seconds}
      sweep()
    },
    get shaped(){return next?.chart??now.chart},
    // The next ground is taken up only when this says so of its chart: what hangs
    // on it (which waves break on it, barrel-book.js) may take longer.
    ready:()=>true,
    // Whose crests are seen at a time, and how much of them. While one ground gives
    // way to another those of both lie in the same places: half-way it goes over
    // from the ones to the others. For another tide they do not; then there are
    // none for a moment. Null: none yet.
    crests(time=time_){
      const o=older(time),q=(o>.5?before:now).chart,of=s=>s.chart?.key.split(',')[2]
      if(!q)return null
      const up=api.grow>0?ease(3.3*(time-risen)/api.grow-2.3):1
      return {chart:q,share:up*(o>0&&of(before)!==of(now)?ease((Math.abs(2*o-1)-.1)/.6):1)}
    },
    // The maps that are on the card, with their textures (for tests).
    get maps(){return [...cards].map(([map,{lag,surf}])=>({map,lag,surf,waves:order}))},
    // All charts that are needed now or soon, the ones that are seen first.
    get grounds(){return [older(time_)>.5?before.chart:null,now.chart,next?.chart].filter(Boolean)},
    // No waiting and no fading: for the first frame, or after a jump.
    // Whether there was something to wait for.
    settle(){api.grow=0;if(!next)return false;load(Infinity);next.seconds=0;return true},
    begin(time){
      time_=time
      const share=older(time)
      if(before!==nothing&&share<=0){before=nothing;sweep()}
      if(next&&load(PORTION)&&before===nothing&&api.ready(next.chart)){
        if(now!==nothing){before=now;turned=time;over=next.seconds}else risen=time
        now=next;next=null;sweep()
      }
    },
    rising(time=time_){return risen===null?0:api.high*(api.grow>0?ease((time-risen)/api.grow):1)},
    // Metres above rest at a place as they are drawn; level: of the tide.
    level(x,z,time=time_,run=null){
      if(!now.chart)return 0
      const high=api.rising(time),o=older(time),y=now.chart.sea.level(x,z,time,high,run&&more)
      if(run){run[0]=more[2];run[1]=more[3]}
      if(!(o>0))return y
      const was=before.chart.sea.level(x,z,time,high,run&&more)
      if(run){run[0]+=(more[2]-run[0])*o;run[1]+=(more[3]-run[1])*o}
      return y+(was-y)*o
    },
    view:k=>own.get(k).out.texture,caps:k=>own.get(k).caps.texture,
    // How high they are in a live square, for barrels.js.
    highs:k=>own.get(k).high.texture,
    // How much they raise it as a whole there, for the solver.
    piled:k=>own.get(k).piled.texture,
    // Which water is over each of its cells, for the small waves near the eye.
    labels:k=>own.get(k).labels.texture,
    // Where the waves have carried the water around the eye, for all that ask in this frame.
    ride({encoder,time,eye:[x,z]}){
      corner=[x,z].map(v=>Math.round(v/RIDES.cell)*RIDES.cell-.5*span)
      fill(around,corner,{time,middle:[x,z],short:small.levels})
      carried.grid.value.set(...corner,1/span,tile?api.rising(time)*tile.rise(tile.gains(winds?.at(x,z,time)??tile.most))/Math.max(small.rise,1e-6):0)
      const pass=encoder.beginComputePass({label:'water waves carry'}),{rides:_,...read}=maps()
      make.ride.run(pass,groups.get(make.ride,{W:around.buffer,...read,ridesOut:rides,packedOut:packed}),RIDES.cells/8,RIDES.cells/8)
      pass.end()
    },
    // The foam that crests leave on the open sea, after that and by it. wind: m/s, at the eye.
    floats,
    float(at){floats.update({...at,reads:{W:around.buffer,...maps(),packed}})},
    // What they left before, where nobody was: `step` works out the waves of a time gone by.
    floated(at){floats.ahead({...at,reads:{W:around.buffer,...maps(),packed}})},
    // P, base: of the window of that square. origin: its corner in cells.
    // due: which parts of it are worked out now (flow-wgsl.js), for a live one.
    run(pass,k,{P,base,origin,dx,time,cells,due}){
      const o=own.get(k),made=o.caps?make.waves:make.lifts
      fill(o.block,origin.map(v=>v*dx),{time,shortest:4.5*dx,live:!!o.caps,middle:origin.map(v=>(v+cells/2)*dx)})
      made.run(pass,groups.get(made,{P,W:o.block.buffer,base,...maps(),middle:small.view,again:small.smp,swellOut:o.out.texture,...(o.caps?{due,capsOut:o.caps.texture,highOut:o.high.texture,labelsOut:o.labels.texture}:{})}),cells/8,cells/8)
      if(o.piled)make.piles.run(pass,groups.get(make.piles,{P,W:o.block.buffer,base,due,...maps(),piledOut:o.piled.texture}),cells/PILE_BLOCK/8,cells/PILE_BLOCK/8)
    },
    // For the picture: how they stand now, from the place of the eye on.
    get version(){return version},
    tell(eye,short=null){fill(seen,eye,{short})},
    views:()=>({W:seen.buffer,...maps(),froth:floats.view}),
    // The square that the finest window reads its waves from.
    place({origin,offset,n,dx,nested}){nest.set({origin,offset,n,dx,nested:nested?1:0}).flush()},
    dispose(){
      for(const c of [none,...cards.values()]){c.lag.destroy();c.surf.destroy()}
      for(const o of own.values()){o.out.destroy();o.caps?.destroy();o.high?.destroy();o.piled?.destroy();o.labels?.destroy();o.block.destroy()}
      floats.dispose();packing.destroy();around.destroy();seen.destroy();which.destroy();table?.destroy();cards.clear();nest.destroy();groups.clear();windMap.destroy()
    }
  }
  return api
}
