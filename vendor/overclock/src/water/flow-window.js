// A square of water that follows the eye: live (`flowWindow`: the passes of
// flow-wgsl.js and surf-wgsl.js) or at rest (`stillWindow`: still-wgsl.js).
// Both write a layer of the shared fields (fields.js) that materials read.
//
//   const flow = await flowWindow(renderer, {fields, layer: 0, cell: .125})
//   flow.add(restingWater(region))          resting-water.js
//   each frame: flow.update({eye, seconds, time, datum, bodies, impulses, encoder})
//
// The grid is addressed by world cell and wraps, so nothing is copied when
// the eye moves; only the cells that come in are filled. Everything here is
// for looks and belongs to one client; what players must agree on is in
// liquid-sim.js.
import {turnOf,FLOW_FIELDS,EVENT_FIELDS,REGION_FIELDS,SPOT_FIELDS,TURN_FIELDS,DUE_FIELDS,MAX_BODIES,MAX_IMPULSES,solverWgsl,dueWgsl,outerRest,noSwell} from './flow-wgsl.js'
import {noTurns} from './turns.js'
import {NEST_FIELDS,swellHere,leadHere,pileHere,noPiles,curlHere,noCurls,outerSea,foamAround,capsHere,noCaps} from './sea-wgsl.js'
import {surfWgsl,FRONT_BLOCK} from './surf-wgsl.js'
import {stillWgsl} from './still-wgsl.js'
import {DRIFT_PERIOD,driftClock,carriedClock} from './fields.js'
import {currentTrains,noTrains} from './trains.js'
import {uniformBlock,blockText,shaderModule,kernel,gpuTexture,pingPong,bindings,once} from './gpu-kit.js'

export const FLOW_DEFAULTS=Object.freeze({
  cell:.125,snap:8,
  g:9.81,
  manning:.028,        // roughness of a usual bed (regions may have rougher ones)
  calm:.01,            // viscosity on converging flow
  celerity:3,          // fastest long wave let through, m/s
  fastest:3,           // flow the step length is made for, m/s
  most:4,              // steps in one frame
  longest:.05,         // seconds of water in one frame, whatever the frame took
  rim:3,               // metres along the edge that follow the water outside
  hold:0,              // 1/s: how fast the whole window follows it
  foamGain:1,foamLife:2,fronts:true,
  feeds:0,             // how much of the bubbles in a sea comes up as foam where it is deep (sea.js `surfFoam`)
  sand:0,              // metres down to which breaking water stirs up the ground
  sea:0,               // which body of water is the sea (plan.js), 0: none
  swash:0              // metres above the sea at rest that its waves run up a beach (sea.js `runUp`)
})

const mod=(a,n)=>((a%n)+n)%n
// The planes of a view that has all in it.
const EVERYWHERE=new Float32Array(24)
// Metres over the water that ground stands of which nothing is known.
const DRY_WALL=500
// The step that is stable for these settings, and how many make a frame.
export function flowSteps(seconds,s){
  const wave=.62*s.cell/(s.celerity+1.6),flow=.3*s.cell/s.fastest
  const steps=Math.min(s.most,Math.max(1,Math.ceil(seconds/Math.min(wave,flow)-1e-6)))
  return {steps,dt:Math.min(seconds/steps,Math.min(wave,flow))}
}

const structs=blockText('Flow',FLOW_FIELDS)+blockText('Events',EVENT_FIELDS)+blockText('Region',REGION_FIELDS)+blockText('Spot',SPOT_FIELDS)+blockText('Turns',TURN_FIELDS)
const kernels=(device,key,code,entries)=>once(device,'water '+key,async()=>{
  const module=await shaderModule(device,'water '+key,code)
  return Object.fromEntries(await Promise.all(Object.entries(entries).map(async([entry,names])=>
    [entry,await kernel(device,{module,code,entry,names:names.split(' '),label:'water '+entry})])))
})
const nests=blockText('Nest',NEST_FIELDS)
// What the water around a window does. rest: it lies as it was cooked. The
// others know the waves of a sea: `wide` its own square of them, `near` the
// one of the wider live window around it, which it follows along its rim.
// (code, led, more, piled: of the solver; swell, names, curls, foam: of the surface.)
const AROUND={
  rest:{code:noSwell+outerRest,led:'',more:'',piled:'',swell:noSwell+noCaps+noCurls+noPiles,names:'',curls:'',foam:''},
  wide:{code:nests+leadHere(true)+pileHere(true,true)+outerSea(false),led:' leads',more:'',piled:' piled soft',swell:nests+swellHere(true)+capsHere(true)+curlHere(true)+pileHere(true),names:' swell',curls:' curls',foam:' caps curls piled soft'},
  near:{code:nests+leadHere(false)+pileHere(false)+outerSea(true),led:' leads N soft',more:' wideState',piled:' piled N soft',swell:nests+swellHere(false)+capsHere(false)+curlHere(false)+pileHere(false),names:' swell N soft',curls:' curls N soft',foam:' caps curls piled wideFoam wideDrift'}
}
const solverKernels=(device,around)=>kernels(device,'solver '+around,structs+AROUND[around].code+solverWgsl,{
  clear:'P baseOut W',refill:'P baseOut R regionBed regionFlow W T',
  prepare:'P S0 S1 base before loadIn loadOut V raftIn T'+AROUND[around].led,momentum:'P S0 S1 loadIn base'+AROUND[around].piled,continuity:'P S0 S1 base'+AROUND[around].led+AROUND[around].more
})
const surfKernels=(device,around)=>kernels(device,'surface '+around,structs+AROUND[around].swell+foamAround(around==='near')+surfWgsl,{
  compose:'P S smp loadIn trainIn shapeOut frontOut due'+AROUND[around].names,
  spread:'P S smp frontIn zoneIn rollerIn zoneOut rollerOut'+AROUND[around].curls,
  faces:'P S smp shape zoneIn rollerIn surfOut edgeOut due',
  reduce:'P mipIn mipOut',
  foam:'P S V T smp base shape edgeIn rollerIn raftIn veilIn trainIn foam0 foam1 drift0 drift1 flowOut meansOut due'+AROUND[around].names+AROUND[around].foam,
  carry:'P smp flowIn cameOut due',raft:'P meansIn raftIn raftOut landed',damp:'P S base shape flowIn damp0 damp1 due'
})
const dueKernels=device=>kernels(device,'due',structs+blockText('Due',DUE_FIELDS)+dueWgsl(),{share_out:'P D V stood due'})
const stillKernels=(device,around)=>kernels(device,'still '+around,structs+(around==='rest'?noSwell:nests+swellHere(true))+stillWgsl,{settle:'P T base surfOut foamOut flowOut'+AROUND[around].names,reduce:'P mipIn mipOut'})

// All of them for a world with a sea or without one, asked for early.
export const windowKernels=(device,sea)=>Promise.all([dueKernels(device),solverKernels(device,'rest'),...(sea?[solverKernels(device,'wide'),solverKernels(device,'near'),surfKernels(device,'wide'),surfKernels(device,'near'),stillKernels(device,'wide')]:[surfKernels(device,'rest'),stillKernels(device,'rest')])])

// What both kinds share: where the grid lies, and its base from regions.
// size: cells both ways. at: its corner in cells when it stays where it is.
// flood: what was let loose in play (flood-view.js), or null; it lies over the
// base in a picture of its own, `rest`, that the passes read instead. pair:
// whether that of the frame before is kept too (`last`).
// Boxes are [x0, z0, x1, z1) in cells of the world.
const cut=(a,b)=>[Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])]
const some=b=>b[2]>b[0]&&b[3]>b[1]
function grid(device,{size,dx,snap,at=null,turns,flood=null,pair=false}){
  const P=uniformBlock(device,'Flow',FLOW_FIELDS,'water flow'),base=gpuTexture(device,{label:'water base',size,format:'rgba32float'})
  const regions=[],spots=[],groups=bindings(),whole=()=>[g.origin[0],g.origin[1],g.origin[0]+size[0],g.origin[1]+size[1]]
  const cellsOf=r=>r.open?[-1e8,-1e8,1e8,1e8]:[Math.floor(r.origin[0]/dx+1e-4),Math.floor(r.origin[1]/dx+1e-4),Math.ceil((r.origin[0]+r.width*r.cell)/dx-1e-4),Math.ceil((r.origin[1]+r.height*r.cell)/dx-1e-4)]
  let dirty=[],born=null,laid=[],side=0,unused=0
  // seen: its corner in metres as it would be if it went with the eye evenly,
  // and not by `snap` cells at a time. What fades towards its edge goes by
  // that one, or it would jump with every move (within() in flow-wgsl.js).
  const g={P,regions,origin:[0,0],before:[0,0],seen:[0,0],fresh:true,active:false,rest:base,last:base,over:false,
    get bytes(){return laid.reduce((a,t)=>a+t.bytes,base.bytes)},
    // Whether a region has come in since the last frame.
    get grown(){return !!born},
    box:([x,z]=g.origin)=>[x*dx,z*dx,(x+size[0])*dx,(z+size[1])*dx],
    // Whether anything that was let loose is in it.
    loose:o=>!!flood?.touches(...g.box(o)),
    // After `fill`: what is loose now, over what is there at rest.
    lay(pass){
      g.last=g.rest;g.over=g.loose();g.rest=base
      if(g.over){
        side=pair?1-side:0;unused=0
        const to=laid[side]??=gpuTexture(device,{label:'water base with what is loose',size,format:'rgba32float'})
        flood.over(pass,{P:P.buffer,base:base.texture,out:to.texture},size)
        g.rest=to
      }
    },
    leave(){g.over=false;g.rest=g.last=base;g.tidy()},
    // (Those pictures go again when they were not needed for a while.)
    tidy(){if(laid.length&&!g.over&&g.rest===base&&g.last===base&&++unused>600){for(const t of laid)t.destroy();laid=[]}},
    // Regions run from coarse to fine; where two overlap the finer one holds.
    // A region that comes brings its water; what ran there before is gone.
    // (Not where it has none: land that something else is coming over. Nor where
    // it is still water that a coarser one had there already: that goes on.)
    add(r){
      const b=cellsOf(r),known=r.still&&regions.some(q=>{const a=cellsOf(q);return q.cell>r.cell&&!q.dry&&a[0]<=b[0]&&a[1]<=b[1]&&a[2]>=b[2]&&a[3]>=b[3]})
      regions.push(r);regions.sort((a,b)=>b.cell-a.cell);dirty.push(b)
      if(r.dry||known)return
      born=born?[Math.min(born[0],b[0]),Math.min(born[1],b[1]),Math.max(born[2],b[2]),Math.max(born[3],b[3])]:b
    },
    remove(r){const k=regions.indexOf(r);if(k>=0){regions.splice(k,1);dirty.push(cellsOf(r))}},
    // A region holds other water, or all of them do: what runs goes on.
    changed(r=null){dirty.push(r?cellsOf(r):[-1e8,-1e8,1e8,1e8])},
    // The pieces of it that need filling now.
    get parts(){
      const all=whole(),{origin:o,before:b}=g
      if(g.fresh)return [all]
      const out=[],[x,z]=[o[0]-b[0],o[1]-b[1]]
      if(Math.abs(x)>=size[0]||Math.abs(z)>=size[1])return [all]
      if(x)out.push(x>0?[all[2]-x,all[1],all[2],all[3]]:[all[0],all[1],all[0]-x,all[3]])
      if(z)out.push(z>0?[all[0],all[3]-z,all[2],all[3]]:[all[0],all[1],all[2],all[1]-z])
      for(const d of dirty){const p=cut(d,all);if(some(p))out.push(p)}
      return out.reduce((a,p)=>a+(p[2]-p[0])*(p[3]-p[1]),0)>=size[0]*size[1]?[all]:out
    },
    done(){dirty=[];born=null;g.fresh=false},
    near([x0,z0]=g.origin){
      return regions.filter(r=>{
        const [x,z]=r.origin
        return r.open||x<(x0+size[0])*dx&&x+r.width*r.cell>x0*dx&&z<(z0+size[1])*dx&&z+r.height*r.cell>z0*dx
      })
    },
    wet:(near,[x0,z0]=g.origin)=>near.some(r=>r.wetIn(x0*dx,z0*dx,(x0+size[0])*dx,(z0+size[1])*dx)),
    // The corner of a grid centred on the eye.
    corner:eye=>at??[0,1].map(k=>Math.round((eye[k]/dx-size[k]/2)/snap)*snap),
    // Centre it on the eye; true when cells came in.
    move(eye){
      const o=g.corner(eye),moved=o[0]!==g.origin[0]||o[1]!==g.origin[1]
      g.before=g.origin;g.origin=o;g.seen=[0,1].map(k=>at?at[k]*dx:eye[k]-size[k]*dx/2)
      return moved
    },
    uniforms:()=>({origin:g.origin,before:g.before,offset:[mod(g.origin[0],size[0]),mod(g.origin[1],size[1])],cells:size,dx,seen:g.seen,reset:g.fresh?1:0,born:born??[0,0,0,0]}),
    fill(pass,k,near,parts){
      let used=0
      const spot=b=>{
        const s=spots[used]??(spots[used]=uniformBlock(device,'Spot',SPOT_FIELDS,'water spot'))
        used++;s.set({first:[b[0],b[1]],size:[b[2]-b[0],b[3]-b[1]]}).flush()
        return s.buffer
      }
      const run=(kernel,group,b)=>kernel.run(pass,group,Math.ceil((b[2]-b[0])/8),Math.ceil((b[3]-b[1])/8))
      for(const p of parts){
        run(k.clear,groups.get(k.clear,{P:P.buffer,baseOut:base.texture,W:spot(p)}),p)
        for(const r of near){
          const b=cut(p,cellsOf(r))
          if(!some(b))continue
          const W=spot(b)
          // (Kept with the region, so that they go when it goes.)
          const own=r.bound.get(W)??r.bound.set(W,k.refill.group({P:P.buffer,baseOut:base.texture,R:r.uniform(device).buffer,regionBed:r.bed,regionFlow:r.flow,W,T:turns.buffer})).get(W)
          run(k.refill,own,b)
        }
      }
    },
    destroy(){base.destroy();for(const t of laid)t.destroy();P.destroy();for(const s of spots)s.destroy();groups.clear()}}
  return g
}

// swell: the long waves of a sea (swell.js), or null. turns: how the bodies
// of water stand now (turns.js). flood: what was let loose (flood-view.js).
// sea: which body of water they run on (plan.js).
export async function stillWindow(renderer,{fields,layer,cell,snap=8,falls=null,swell=null,sea:body=0,turns=noTurns(renderer),looks=null,flood=null}){
  const device=renderer.backend.device,n=fields.cells,groups=bindings(),out=fields.layer(layer)
  const around=swell?'wide':'rest',[S,K]=await Promise.all([solverKernels(device,around),stillKernels(device,around)]),g=grid(device,{size:[n,n],dx:cell,snap,turns,flood})
  const sea=swell?{swell:swell.view(layer)}:{}
  let datum=null,there=0,ran=0
  return {cell,layer,regions:g.regions,get bytes(){return g.bytes},add:g.add,remove:g.remove,changed:g.changed,
    get origin(){return g.origin},
    // still: nobody sees the waves of the sea in it, or not that they lag;
    // calm: the same for what was let loose.
    update({eye,datum:level,encoder,time=0,still=false,calm=still}){
      g.move(eye)
      const parts=g.parts,loose=g.loose(),turned=loose!==g.over
      if((!swell||still)&&(!loose||calm)&&!turned&&!parts.length&&level===datum){g.tidy();fields.place(layer,...g.seen,n*cell,there);return false}
      const near=g.near();datum=level
      g.P.set({...g.uniforms(),g:9.81,manning:FLOW_DEFAULTS.manning,datum:level,dry:level+DRY_WALL,still:1,sea:body}).flush()
      const pass=encoder.beginComputePass({label:'water at rest'})
      const run=(k,resources,x=n/8,z=x)=>k.run(pass,groups.get(k,resources),x,z)
      if(parts.length)g.fill(pass,S,near,parts)
      g.lay(pass)
      const base=g.rest.texture,filled=parts.length>0||turned
      if(filled||loose)looks?.run(pass,layer,{P:g.P.buffer,base},n)
      swell?.run(pass,layer,{P:g.P.buffer,base,origin:g.origin,dx:cell,time,cells:n})
      run(K.settle,{P:g.P.buffer,T:turns.buffer,base,surfOut:out.surface[0],foamOut:out.foam,flowOut:out.flow,...sea})
      for(let m=1;m<fields.levels;m++)run(K.reduce,{P:g.P.buffer,mipIn:out.surface[m-1],mipOut:out.surface[m]},Math.max(1,Math.ceil((n>>m)/8)))
      // (Where a flood falls is looked for a few times a second.)
      if(filled||loose&&ran++%8===0)falls?.rest(pass,{P:g.P.buffer,S:base},n/8)
      pass.end()
      g.done()
      there=near.length?1:0
      fields.place(layer,...g.seen,n*cell,there)
      return true
    },
    dispose(){g.destroy();groups.clear()}}
}

// The resting water around the eye on cells of half a metre, only to find
// where it falls: for a quality whose own squares have cells too wide for that.
export async function lipWindow(renderer,{falls,cell=.5,cells=512,snap=8,turns=noTurns(renderer),flood=null}){
  const device=renderer.backend.device,S=await solverKernels(device,'rest'),g=grid(device,{size:[cells,cells],dx:cell,snap,turns,flood})
  let ran=0
  return {cell,regions:g.regions,get bytes(){return g.bytes},add:g.add,remove:g.remove,changed:g.changed,
    get origin(){return g.origin},
    update({eye,datum,encoder}){
      g.move(eye)
      const parts=g.parts,loose=g.loose()
      if(!parts.length&&loose===g.over&&!(loose&&ran++%8===0)){g.tidy();return false}
      g.P.set({...g.uniforms(),g:9.81,manning:FLOW_DEFAULTS.manning,datum,dry:datum+DRY_WALL}).flush()
      const pass=encoder.beginComputePass({label:'water at rest'})
      if(parts.length)g.fill(pass,S,g.near(),parts)
      g.lay(pass)
      falls.rest(pass,{P:g.P.buffer,S:g.rest.texture},cells/8)
      pass.end()
      g.done()
      return true
    },
    dispose(){g.destroy()}}
}

// falls: falling water (falls.js) that starts from this window, or null.
// mist: the air over it (mist.js), or null. swell: the long waves of a sea
// (swell.js), or null; wide: the wider live window this one lies in; barrels:
// what finds those of them that turn over and leads both windows until then
// (barrels.js).
// distant: falling water for the water at rest in this square, or null.
// size: cells both ways, else a square as large as the fields; at: its
// corner in cells when it does not follow the eye (settle.js has both).
// turns: how the bodies of water stand now (turns.js). looks: what they are
// made of, if not all alike (look-maps.js). trains: whether fast
// water gets standing waves (trains.js), or how they are. tide: gives the
// level that a sea stands at. flood: what was let loose (flood-view.js).
export async function flowWindow(renderer,{fields,layer=0,timestamps=null,falls=null,distant=null,mist=null,swell=null,wide=null,barrels=null,size=null,at=null,turns=noTurns(renderer),looks=null,trains=null,tide=null,flood=null,...options}){
  const s={...FLOW_DEFAULTS,...options},device=renderer.backend.device
  const cells=size??[fields.cells,fields.cells],[n,nz]=cells,dx=s.cell,blocks=cells.map(k=>k/FRONT_BLOCK),groups=bindings(),out=fields.layer(layer)
  if(cells.some(k=>k%(8*FRONT_BLOCK))||s.snap%FRONT_BLOCK)throw RangeError(`Window: ${cells} cells do not divide into blocks of ${8*FRONT_BLOCK}`)
  const around=swell?wide?'near':'wide':'rest'
  const [A,B,C]=await Promise.all([solverKernels(device,around),surfKernels(device,around),dueKernels(device)]),g=grid(device,{size:cells,dx,snap:s.snap,at,turns,flood,pair:true}),{P}=g
  const V=uniformBlock(device,'Events',EVENT_FIELDS,'water events'),D=uniformBlock(device,'Due',DUE_FIELDS,'water in turn')

  const tex=(label,size,format)=>gpuTexture(device,{label:'water '+label,size,format})
  const state=pingPong(device,{label:'water state',size:cells,format:'rgba32float'})
  const press=pingPong(device,{label:'water load',size:cells,format:'r32float'})
  const zone=pingPong(device,{label:'water zone',size:blocks,format:'rgba16float'})
  const roller=pingPong(device,{label:'water roller',size:blocks,format:'rgba16float'})
  const raft=pingPong(device,{label:'water raft',size:blocks,format:'rgba16float'})
  // What falls into a block of cells, added up by falls-wgsl.js, and from how high.
  const due=device.createBuffer({label:'water in turn, by groups of cells',size:cells[0]*cells[1]/64*16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC})
  const landed=device.createBuffer({label:'water landed',size:blocks[0]*blocks[1]*8,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST})
  const own={shape:tex('shape',cells,'rgba32float'),front:tex('front',blocks,'rgba16float'),edge:tex('edge',cells,'rgba16float'),
    calm:mist?{texture:mist.veil.texture,bytes:0,destroy(){}}:tex('no veil',blocks,'rgba16float'),
    means:tex('what moves in it',blocks,'rgba32uint'),foam:tex('foam before',cells,'rgba16float'),drift:tex('drift before',cells,'rgba16float'),damp:tex('damp before',cells,'rgba16float')}
  if(!out.damp)throw RangeError('Window: the first two squares can be live')
  const smp=once(device,'water sampler',()=>device.createSampler({label:'water',addressModeU:'repeat',addressModeV:'repeat',magFilter:'linear',minFilter:'linear'}))
  const race=trains?await currentTrains(device,{cells,cell:dx,g:s.g,...trains}):null,trainIn=(race??noTrains(device)).texture
  const whole=race?fields.maps.surface.view(layer,0,fields.levels):null
  const bytes=[state,press,zone,roller,raft,...Object.values(own),...(race?[race]:[])].reduce((a,t)=>a+t.bytes,landed.size+due.size)
  const events={body:new Float32Array(MAX_BODIES*12),push:new Float32Array(MAX_IMPULSES*8)}
  let steps=0,half=-1,level=null,ran=0,frames=0
  const counts=[0,0],still=once(device,'water swell sampler',()=>device.createSampler({label:'water swell',addressModeU:'repeat',addressModeV:'repeat',magFilter:'linear',minFilter:'linear'}))
  const wideOut=wide?fields.layer(wide.layer):null
  const sea=swell?{leads:barrels.leads,curls:barrels.curls,piled:swell.piled(wide?.layer??layer),soft:still,...(wide?{swell:swell.view(wide.layer),caps:swell.caps(wide.layer),N:swell.nest}:{swell:swell.view(layer),caps:swell.caps(layer)})}:{}

  // eye: [x, z] the window centres on. seconds: since the last frame.
  // bodies: [{x, z, bottom, top, vx, vz, length, width, heading, solid, foam}],
  // impulses: [{x, z, radius, lift, pushX, pushZ, spread, foam}].
  // plain: only the water moves; nothing is made of it to look at.
  // view: {planes, around} of who looks at it (DUE_FIELDS), or null: all of it is seen.
  function update({eye,seconds,time,datum,bodies=[],impulses=[],encoder,plain=false,view=null}){
    g.move(eye)
    // (What is made of the water to look at says its level as metres above the datum. Where that
    // moves, all of it is worked out anew, also what lies behind the eye.)
    const moved=level!==datum
    level=datum
    const near=g.near(),loose=near.length>0&&g.loose()
    if(!loose&&!g.wet(near)){
      if(g.active)fields.place(layer,0,0,0,0)
      if(g.active)mist?.none()
      g.active=false;g.fresh=true;steps=0;g.leave()
      return false
    }
    if(!g.active)g.fresh=true
    // What bursts out of a dam is faster than a river: more and finer steps.
    const {fast,deep}=loose?flood.pace(...g.box()):{fast:0,deep:0},celerity=Math.max(s.celerity,Math.min(7,Math.sqrt(s.g*deep))),hard=celerity>s.celerity||fast>s.fastest
    const parts=g.parts,frame=Math.min(Math.max(seconds,0),s.longest),plan=flowSteps(frame,hard?{...s,celerity,fastest:Math.max(s.fastest,Math.min(6,fast)),most:Math.max(s.most,5)}:s)
    steps=frame>0?plan.steps:0
    const h=Math.floor(time/(DRIFT_PERIOD/2)),turned=h!==half,lost=Math.abs(h-half)>1;half=h
    const nb=Math.min(bodies.length,MAX_BODIES),np=Math.min(impulses.length,MAX_IMPULSES)
    for(let k=0;k<nb;k++){
      const b=bodies[k],a=b.heading||0
      events.body.set([b.x,b.z,b.bottom,b.top,b.vx||0,b.vz||0,b.length??b.width,b.width,Math.cos(a),Math.sin(a),b.solid??.7,b.foam??1],k*12)
    }
    for(let k=0;k<np;k++){
      const p=impulses[k]
      events.push.set([p.x,p.z,p.radius,p.lift||0,p.pushX||0,p.pushZ||0,p.spread||0,p.foam||0],k*8)
    }
    if(nb||np)V.set(events).flush()
    D.set({planes:view?.planes??EVERYWHERE,eye,around:view?.around??0,all:view&&!plain&&!g.grown&&!moved?0:1}).flush()
    counts[0]=nb;counts[1]=np
    P.set({...g.uniforms(),dt:plan.dt,frameDt:frame,time:mod(time,3600),
      g:s.g,manning:s.manning,calm:s.calm,celerity,rim:s.rim,hold:s.hold,datum,dry:datum+DRY_WALL,
      foamGain:s.foamGain,foamLife:s.foamLife,feeds:s.feeds,driftReset:g.fresh||lost?3:turned?(mod(h,2)?2:1):0,fronts:s.fronts?1:0,
      bodies:nb,impulses:np,held:near.some(r=>r.held)||loose&&flood.pours>0?1:0,sand:s.sand,sea:s.sea,swash:s.swash,tide:tide?.()??0,phases:driftClock(time).slice(1),ages:carriedClock(mod(time,3600)),turn:turnOf(++frames)}).flush()

    if(!g.fresh&&!plain)for(const name of ['foam','drift','damp'])
      encoder.copyTextureToTexture(fields.spot(name,layer),{texture:own[name].texture},cells)
    mist?.begin(encoder,{time,datum})
    const pass=encoder.beginComputePass({label:'water',...(timestamps?.()||{})})
    const run=(k,resources,x=n/8,z=nz/8)=>k.run(pass,groups.get(k,resources),x,z)
    const coarse=[blocks[0]/8,blocks[1]/8]
    if(parts.length)g.fill(pass,A,near,parts)
    const had=g.over
    g.lay(pass);g.tidy()
    const p=P.buffer,v=V.buffer,base=g.rest.texture,shape=own.shape.texture
    if((parts.length||had||g.over)&&!plain)looks?.run(pass,layer,{P:p,base},n)
    if(parts.length||had!==g.over||g.over&&ran++%8===0)distant?.rest(pass,{P:p,S:base},n/8)
    run(C.share_out,{P:p,D:D.buffer,V:v,stood:out.surface[Math.min(3,fields.levels-1)],due},Math.ceil(n/64),Math.ceil(nz/64))
    if(swell&&!wide){
      swell.run(pass,layer,{P:p,base,origin:g.origin,dx,time,cells:n,due})
      barrels.run(pass,{P:p,base,swell:swell.view(layer),highs:swell.highs(layer),due})
    }
    if(wide)swell.place({origin:wide.origin,offset:wide.origin.map(k=>mod(k,n)),n,dx:wide.cell,nested:wide.active})
    run(A.prepare,{P:p,S0:state.read,S1:state.write,base,before:g.last.texture,loadIn:press.read,loadOut:press.write,V:v,raftIn:raft.read,T:turns.buffer,...sea});state.swap();press.swap()
    for(let k=0;k<steps;k++){
      run(A.momentum,{P:p,S0:state.read,S1:state.write,loadIn:press.read,base,...sea});state.swap()
      run(A.continuity,{P:p,S0:state.read,S1:state.write,base,...sea,...(wide?{wideState:wide.S}:{})});state.swap()
    }
    if(plain){pass.end();g.done();g.active=true;return true}
    const S=state.read
    race?.run(pass,{P:p,smp,surf:whole,raftIn:raft.read,foamIn:out.foam,base,time})
    run(B.compose,{P:p,S,smp,due,loadIn:press.read,trainIn,shapeOut:shape,frontOut:own.front.texture,...sea})
    run(B.spread,{P:p,S,smp,frontIn:own.front.texture,zoneIn:zone.read,rollerIn:roller.read,zoneOut:zone.write,rollerOut:roller.write,...sea},...coarse);zone.swap();roller.swap()
    run(B.faces,{P:p,S,smp,due,shape,zoneIn:zone.read,rollerIn:roller.read,surfOut:out.surface[0],edgeOut:own.edge.texture})
    run(B.foam,{P:p,S,V:v,T:turns.buffer,smp,base,due,meansOut:own.means.texture,shape,edgeIn:own.edge.texture,rollerIn:roller.read,raftIn:raft.read,veilIn:own.calm.texture,trainIn,
      foam0:own.foam.texture,foam1:out.foam,drift0:own.drift.texture,drift1:out.drift,flowOut:out.flow,...sea,...(wide?{wideFoam:wideOut.foam,wideDrift:wideOut.drift}:{})})
    run(B.carry,{P:p,smp,due,flowIn:out.flow,cameOut:out.came})
    falls?.live(pass,{P:p,S,raftIn:raft.read,foamIn:out.foam,shownIn:out.surface[0],landed},n/8)
    run(B.raft,{P:p,meansIn:own.means.texture,raftIn:raft.read,raftOut:raft.write,landed},...coarse);raft.swap()
    mist?.run(pass,{P:p,S,raftIn:raft.read,flowIn:out.flow,landed,moved:parts.length>0})
    run(B.damp,{P:p,S,base,due,shape,flowIn:out.flow,damp0:own.damp.texture,damp1:out.damp})
    for(let m=1;m<fields.levels;m++)run(B.reduce,{P:p,mipIn:out.surface[m-1],mipOut:out.surface[m]},Math.max(1,Math.ceil((n>>m)/8)),Math.max(1,Math.ceil((nz>>m)/8)))
    pass.end()
    g.done();g.active=true
    fields.place(layer,...g.seen,n*dx,2)
    return true
  }

  // Read the state back (tests, tools): Float32Array of the whole grid in
  // world order from the window's corner, four numbers a cell.
  async function readState(){
    const row=Math.ceil(n*16/256)*256,buffer=device.createBuffer({size:row*nz,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
    const encoder=device.createCommandEncoder()
    encoder.copyTextureToBuffer({texture:state.read},{buffer,bytesPerRow:row},cells);device.queue.submit([encoder.finish()])
    await buffer.mapAsync(GPUMapMode.READ)
    const raw=new Float32Array(buffer.getMappedRange().slice(0));buffer.destroy()
    const data=new Float32Array(n*nz*4),ox=mod(g.origin[0],n),oz=mod(g.origin[1],nz)
    for(let j=0;j<nz;j++)for(let i=0;i<n;i++){
      const q=((j+oz)%nz)*(row/4)+((i+ox)%n)*4,o=(j*n+i)*4
      for(let c=0;c<4;c++)data[o+c]=raw[q+c]
    }
    return data
  }

  return {settings:s,cell:dx,cells,layer,get bytes(){return bytes+g.bytes},regions:g.regions,update,readState,add:g.add,remove:g.remove,
    get raft(){return raft.read},
    // The fronts of its breaking waves (surf-wgsl.js), and its surface as it is drawn.
    get roller(){return roller.read},shown:out.surface[0],trains:race,
    // For the passes that fly over this water: its grid, its state, its motion.
    get P(){return P.buffer},get S(){return state.read},flow:out.flow,landed,
    // What moved and fell this frame, for the passes that run after this one.
    events:{buffer:V.buffer,get bodies(){return counts[0]},get impulses(){return counts[1]}},
    get steps(){return steps},get active(){return g.active},get origin(){return g.origin},get seen(){return g.seen},
    // Whether there would be water in it with the eye there, and within so
    // many metres of the eye.
    reaches(eye){const o=g.corner(eye),near=g.near(o);return g.wet(near,o)||near.length>0&&g.loose(o)},
    close:(eye,by)=>g.near(g.corner(eye)).some(r=>r.wetIn(eye[0]-by,eye[1]-by,eye[0]+by,eye[1]+by)),
    // The level its numbers count from.
    get datum(){return level},
    set(values){for(const [k,v] of Object.entries(values)){if(!(k in FLOW_DEFAULTS)||k==='cell'||k==='snap')throw RangeError('Window: cannot change '+k);s[k]=v}},
    // The resting water of a region changed (a flood ran on), or of all.
    changed:g.changed,
    reset(){g.fresh=true},
    dispose(){for(const t of [state,press,zone,roller,raft,...Object.values(own)])t.destroy();race?.dispose();g.destroy();landed.destroy();due.destroy();V.destroy();D.destroy();groups.clear()}}
}
