import * as T from "../../three/build/three.webgpu.js"
import {waterFields} from './fields.js'
import {flowWindow,stillWindow,lipWindow,windowKernels} from './flow-window.js'
import {restingWater} from './resting-water.js'
import {waterTiles,tileKernel,planesOf} from './tiles.js'
import {foamTextures} from './foam-bake.js'
import {rippleWindow,rippleKernels} from './ripples.js'
import {causticNet,causticKernels} from './caustics.js'
import {waterPicture,pictureKernels} from './picture.js'
import {waterSurface} from './surface.js'
import {lightMap} from './light-map.js'
import {wetGround} from './wet-ground.js'
import {waterExclusions} from './exclusion.js'
import {waterFalls,fallKernels,strandTexture} from './falls.js'
import {waterMist,mistKernels} from './mist.js'
import {waterPlan} from './plan.js'
import {waterPager,tilesTo,pacer} from './pager.js'
import {liquidRegion} from '../liquid-stack.js'
import {sharedWater,BREEZE} from './shared.js'
import {bodyLooks,waterLook,muddyBy} from './looks.js'
import {lookMaps,lookKernel} from './look-maps.js'
import {waterTurns} from './turns.js'
import {floodView,floodKernel} from './flood-view.js'
import {landMeshes} from './land-meshes.js'
import {trainKernel} from './trains.js'
import {packs,steepness,underWinds,runUp,surfFoam} from './sea.js'
import {windOver} from './sea-winds.js'
import {seaTile} from './sea-tile.js'
import {seaSwell,swellKernel} from './swell.js'
import {frothKernels,foamWeb} from './whitecaps.js'
import {seaBarrels,barrelKernels} from './barrels.js'
import {STEP} from './barrel-book.js'
import {waterSpray,sprayKernels} from './spray.js'
import {waterClumps} from './clumps.js'
import {clumpPictures} from './clump-bake.js'
import {strewnPicture} from './drops.js'
import {mirrorMemory,memoryKernel} from './mirror-memory.js'
import {windWaves,windKernels} from './wind-waves.js'
import {openWater} from './open-water.js'
import {lensProjection} from '../render/history.js'
import {mirrorPhase} from './mirror.js'
import {waterBelow,belowKernels} from './below.js'
import {waterSight,sightKernel} from './sight.js'
import {waterMovers,boxOf} from './movers.js'
import {waterCrowns} from './crowns.js'
import {waterFloats} from './floating.js'
import {gather} from './settle.js'
import {MAX_IMPULSES} from './flow-wgsl.js'

// The card compiles programs side by side, while the parts below ask for
// theirs one after the other. So all are asked for first. (What goes wrong
// is said by the part that waits for it.)
function askForAll(renderer,q,sea,looks){
  const {device}=renderer.backend,sets=[tileKernel,d=>pictureKernels(d,sea),sightKernel,windKernels,memoryKernel,fallKernels,mistKernels,belowKernels,trainKernel,gather,floodKernel,d=>windowKernels(d,sea),()=>strandTexture(renderer),clumpPictures,strewnPicture]
  if(q.ripples)sets.push(rippleKernels,causticKernels)
  if(q.spray)sets.push(sprayKernels)
  if(sea)sets.push(swellKernel,frothKernels,foamWeb,barrelKernels)
  if(looks)sets.push(lookKernel)
  for(const set of sets)set(device).catch(()=>{})
}

// What the settings of quality mean. cells: of each square. still: metres a
// cell of the squares of resting water.
export const WATER_QUALITY=Object.freeze({
  high:{cells:512,cell:.125,still:[.5,2,8],quad:.125,rings:9,foam:1024,most:4,ripples:512,spray:49152,clumps:10000},
  medium:{cells:384,cell:.1667,still:[.6667,2.667,10.667],quad:.1667,rings:8,foam:1024,most:3,ripples:384,spray:16384,clumps:6000},
  low:{cells:256,cell:.25,still:[1,4,16],quad:.25,rings:8,foam:512,most:2,ripples:0,spray:4096,clumps:2500}
})

// As far from the eye as there is water with those cells, metres. A world that
// shows more of it at once, a lake from the mountains over it, asks for more
// (`far`): the widest square grows, and its cells with it. The others stay as
// they are, and the mesh gets the rings it needs.
export const FAR=2048
export function farther(q,far=FAR){
  if(!(far>=FAR&&far<=4*FAR))throw RangeError(`Water is drawn as far as ${FAR} to ${4*FAR} m from the eye`)
  return {...q,still:q.still.map((cell,k)=>k+1<q.still.length?cell:cell*far/FAR),
    rings:Math.max(q.rings,Math.ceil(Math.log2(far/(64*q.quad))-.01)+1)}
}

// The setting of quality for a tier of the engine (scene/tiers.js).
export const waterLevel=tier=>({compact:'low',unified:'medium'})[tier?.name]??'high'

// Beside the above: within [x0, z0, x1, z1]: where the world ends, for rivers
// that run out of it. detail: metres between the places a ground function is
// asked. look: a name of looks.js, for all bodies that have none of their own;
// without it each is as usual for what it is. wind [x, z]: metres a second over inland water,
// where no sea has a wind of its own, always the same; without it the water takes the wind of its
// world, or as much as `windShare` of it gets down between trees and banks. fetch: metres of water
// it blew over, if that should not follow from how large the lakes are (open-water.js).
// clock: () => seconds that all players
// share, instead of the time of the frames. sleep: whether what nobody sees of
// it stands still (sight.js); false for a scene that shows it in other views
// than the main one, a mirror or a second screen. far: metres from the eye to
// which water is drawn (`farther` above). floods: how water that is let loose in
// play runs, {cell: metres, mud, soak, ...} (shared.js), `near`: metres around
// the eye in which the ground is kept ready for it, 48 from the first time on
// that something was, and `worker`: false for all of it on the page itself. breaks:
// {worker: false} the same for what breaks at the coast of a sea (barrel-beside.js), or `many`: so
// many workers share it where storms may come, up to four by themselves.
// skyline {heights, nx, nz, cell, origin [x, z], beyond}: how high the land around
// is, for a world with mountains; what the water mirrors of them beside the picture
// then stands where they stand (skyline.js). The rest reaches single parts.
// onProgress({source:'water',stage,completed,total}) counts milestones through
// the first settled() call. Some finish in parallel. This is not elapsed time.
export async function createWater({renderer,scene,camera,sun=null,quality='high',look=null,ground=null,solids=[],bodies:waters=[],within=null,detail=.25,settle={},wind=null,fetch=null,flow={},ripples:rippleOptions={},sleep=true,surface:surfaceOptions={},mist:mistOptions={},spray:sprayOptions={},seed=1,ahead=8,wetEdges=true,clock=null,windShare=1,far:reach=FAR,floods={},breaks={},skyline=null,onProgress}){
  // What loading waits for, by name in the browser's own timeline.
  const ocean=waters.find(b=>b.type==='sea'),wavesAsked=!!(ocean?.wind||ocean?.swell)
  // Plan, four setup stages, the picture, the tiles, sea waves (if any), ready.
  const total=wavesAsked?9:8
  let stage=performance.now(),completed=0
  const report=(stage,hear=onProgress)=>hear?.({source:'water',stage,completed:completed++,total})
  const passed=name=>{performance.measure('water: '+name,{start:stage});stage=performance.now();report(name)}
  report('starting')
  const given=typeof quality==='string'?WATER_QUALITY[quality]:{...WATER_QUALITY.high,...quality}
  if(!given)throw RangeError('No water quality called '+quality)
  const q=farther(given,reach)
  askForAll(renderer,q,wavesAsked,new Set(waters.map(b=>JSON.stringify(b.look??look??b.type))).size>1)
  const foam=foamTextures(renderer,{size:q.foam})
  foam.ready.catch(()=>{})
  const plan=waters.length||ground?await waterPlan({ground,solids,bodies:waters,within,look,detail}):null
  report('plan')
  // What all players share of it, and how that stands now for the shaders.
  // (On a page the ground under a flood is read a little with every frame, and
  // an event that comes late is worked in over the next ones.)
  const {near:nearby=0,worker=true,...running}=floods,patience=pacer()
  const beside=worker&&typeof Worker==='function'?()=>new Worker(new URL('./flood-worker.js',import.meta.url),{type:'module',name:'water let loose'}):null
  const {worker:helped=true,many=Math.min(4,Math.max(1,(globalThis.navigator?.hardwareConcurrency??4)/2-1|0))}=breaks
  const follows=helped&&typeof Worker==='function'?()=>new Worker(new URL('./barrel-worker.js',import.meta.url),{type:'module',name:'water that breaks'}):null
  const shared=plan?await sharedWater({plan,kept:2,wind,floods:{work:patience,lazy:true,beside,...running},breaks:{beside:follows,many}}):null,turns=waterTurns(renderer,{plan})
  // (How the waves of its sea bend on the ground around the eye takes a worker some seconds.
  // Begun now, that is done by the time everything else is. And what breaks there, which takes
  // another worker a second, or some where storms may come, is begun while the page and the
  // graphics card make the shaders. `settled` asks for the same again, and so do the frames.)
  let begun=false
  if(shared?.charts&&typeof Worker==='function'){
    camera.updateMatrixWorld()
    const m=camera.matrixWorld.elements,at=[m[12],m[14]]
    shared.charts.get(...at,plan.sea.level).then(async chart=>{
      const book=shared.books.of(chart),known=time=>book.want({at,from:time-ahead-1,to:time+2*STEP},12)
      while(!begun&&!known(clock?.()??0))await new Promise(go=>setTimeout(go))
    }).catch(()=>{})
  }
  const flood=shared?.flood??null,loose=flood?await floodView(renderer,{floods:flood,body:plan.flood.index}):null
  // Ground given as meshes opens by itself where a breach goes through it.
  const land=flood?landMeshes(flood):null
  if(land)for(const o of ground?.isObject3D?[ground]:Array.isArray(ground)?ground:[])if(o?.isObject3D)land.add(o)
  // Waves of the sea come with it, or it is as flat as a lake.
  const spec=plan?.sea?.spec,sea=spec&&(spec.wind||spec.swell)?spec:null
  const steady=!!wind
  if(!(windShare>=0&&windShare<=2))throw RangeError('The share of the wind over water goes from 0 to 2')
  wind=sea?.wind??wind??BREEZE
  // How much water it blew over: of lakes and rivers what is near the eye (open-water.js).
  const room=fetch,stretch=room===null?openWater(plan?.bodies??[]):()=>room
  let blown=stretch(camera.position.x,camera.position.z,wind)
  fetch=sea?sea.fetch??2e5:blown
  const began=performance.now(),device=renderer.backend.device
  const fields=waterFields(renderer,{cells:q.cells,layers:1+q.still.length})
  const [tiles,ripples,memory,waves]=await Promise.all([
    waterTiles(renderer,{fields,quad:q.quad,rings:q.rings}),
    q.ripples?rippleWindow(renderer,{fields,cells:q.ripples,wind:[0,0],...rippleOptions}):null,
    mirrorMemory(renderer),
    windWaves(renderer,{wind,fetch,seed,...(shared?.sea?{inland:blown,split:shared.sea.split,sea:{tile:seaTile(shared.sea)},long:packs(shared.sea),steep:steepness(shared.sea),winds:underWinds(shared.sea,shared.winds.most)}:{})})
  ])
  passed('plan, tiles, ripples, wind')
  const caustics=ripples?await causticNet(renderer,{ripples,fields}):null
  // What the water is made of: one look for all of it, or each body its own.
  const kinds=plan?bodyLooks(plan.bodies,look):{list:[muddyBy(waterLook(look))],of:[]},soil=look?waterLook(look):kinds.list[0]
  const main={...kinds.list[kinds.of[plan?.sea?.index]??0],ior:soil.ior,mudAbsorption:soil.mudAbsorption,mudScattering:soil.mudScattering}
  const looks=kinds.list.length>1?await lookMaps(renderer,{fields,looks:kinds,main}):null
  const picture=await waterPicture(renderer,{fields,tiles,waves,ripples,foam,looks,sea:!!sea,crowd:q.clumps,skyline})
  const lit=lightMap({renderer,fields})
  const surface=waterSurface({fields,tiles,picture,ripples,caustics,waves,memory,nearby:lit,look:main,looks,...surfaceOptions})
  surface.view(camera)
  const [falls,mist]=await Promise.all([waterFalls(renderer,{fields,uniforms:surface.uniforms,motion:surface.motion}),waterMist(renderer,{fields,scene,camera,sun,...mistOptions})])
  picture.falls=falls;picture.shade=mist.shadeView
  surface.around(mist.light,mist.uniforms.fill)
  const spray=q.spray?await waterSpray(renderer,{fields,uniforms:surface.uniforms,mist,falls,memory,most:q.spray,...sprayOptions}):null
  const crowns=waterCrowns({fields,uniforms:surface.uniforms,strands:falls.strands}),sight=await waterSight(renderer,{fields})
  passed('falls, mist, spray')
  // Where resting water falls is looked for on cells of half a metre: in the
  // first square of it, or where its cells are wider in one of its own.
  const fine=q.still[0]<=.5,lips=fine?null:await lipWindow(renderer,{falls,turns,flood:loose})
  // A sea needs room to break: with one the second square is live too, and
  // the first lies in it.
  const state=shared?.sea??null,charts=shared?.charts??null,breakers=shared?.books??null,tide=()=>plan.sea.level+turns.rise(plan.sea.index,plan.sea.level)
  const swell=picture.sea=state?await seaSwell(renderer,{fields,state,winds:shared.winds,waves}):null,barrels=picture.barrels=swell?await seaBarrels(renderer,{cells:q.cells,cell:q.still[0],crests(time){
    const c=swell.crests(time)
    return c&&{book:breakers.of(c.chart),share:c.share}
  }}):null
  // The higher the waves, the longer their foam lasts, the more of it comes up behind them,
  // the deeper they dig and the farther they run up.
  const surfOf=high=>({foamLife:surfFoam(high).foamLife,feeds:surfFoam(high).feeds,sand:.45+.35*Math.min(high,6),swash:runUp(high,state.period)})
  const surf=state?{...surfOf(state.height),sea:plan.sea.index,tide}:{}
  // (What the picture has to know of it: how far that foam reaches, and how white all of it is.)
  const foams_=high=>{const {lasts,feeds,torn}=surfFoam(high);if(barrels)Object.assign(barrels,{lasts,torn});surface.uniforms.surf.value=2*feeds}
  if(state)foams_(state.height)
  const wide=swell?await flowWindow(renderer,{fields,layer:1,cell:q.still[0],most:2,distant:fine?falls:null,swell,barrels,turns,looks,flood:loose,rim:12,celerity:6.5,...surf,...flow}):null
  const [live,...stills]=await Promise.all([
    flowWindow(renderer,{fields,layer:0,cell:q.cell,most:q.most,falls,mist,swell,barrels,wide,turns,looks,flood:loose,trains:{},...(swell?{celerity:5.4,...surf}:{}),...flow}),
    ...q.still.slice(wide?1:0).map(cell=>{
      const layer=1+q.still.indexOf(cell)
      return stillWindow(renderer,{fields,layer,cell,falls:layer===1&&fine?falls:null,swell,sea:plan?.sea?.index??0,turns,looks,flood:loose})
    })
  ])
  const labels=swell?{texture:swell.labels(1),span:q.cells*wide.cell}:null
  passed('windows')
  const below=await waterBelow(renderer,{fields,tiles,foam,waves,ripples,caustics,surface,mist,scene,camera,sun,open:swell?{floats:swell.floats,web:await foamWeb(renderer.backend.device),labels}:null})
  passed('view from below')
  const windows=[live,...(wide?[wide]:[]),...stills,...(lips?[lips]:[])],late=stills.map(()=>0)
  const wet=wetEdges?wetGround({fields,laps:waves.uniforms.lap.x,scene,foam,gain:surface.uniforms.foamGain,grain:p=>looks?.grain(p)??surface.uniforms.grain,mist,drained:state?1.2:1,covers:surface.covers,before:surface.prepare,
    waves:{aways:surface.picture.nodes.aways,tall:fields.tide.y.max(.5),memory,before:surface.motion.before}}):null
  scene.add(surface.mesh,falls.mesh)
  if(spray)scene.add(spray.mesh)
  const clumps=waterClumps({picture,mist,uniforms:surface.uniforms,dry:below.dry()})
  scene.add(clumps.mesh)
  let exclusions
  scene.add(crowns.mesh)
  if(wet)scene.add(wet.mesh)
  scene.add(...below.meshes)
  const bodies=[],toSun=new T.Vector3(),from=new T.Vector3()
  // Since when the live square and the ripples stand still, and where they
  // were then.
  const idle={live:{frames:0,seconds:0,at:[1e9,0]},ripples:{frames:0,seconds:0,at:[1e9,0]}},ran={frames:0,live:0,ripples:0,waves:0,copies:0}
  const clip=new T.Matrix4()
  let awake=null,copied=true,misty=0,owed=false
  let resting=0,looked=null,primed=false,anew=false,carried=false,borne=false,slow=0,wall=0,owesRun=false,hurried=false,before=null,last=null,datum=null,impulses=[],cpuMs=0,frames=0,time_=0,gone=null,air,rained=0,behind=0,next=0
  const shelter=surface.uniforms.shelter.value
  // The waves of the sea bend on the ground of the square around the eye
  // (sea-ground.js), worked out beside the page. They go over to the next
  // square when the eye has clearly left for it.
  let coming=null,failed=false
  function bendWaves([x,z]){
    const have=swell.shaped
    if(!coming&&!failed&&!(have&&!have.old&&charts.from(have.key,x,z,tide())<.58))coming=charts.get(x,z,tide()).then(chart=>{
      if(!have)swell.grow=frames?8:0
      swell.shape(chart);coming=null
    },error=>{coming=null;failed=true;throw error})
    return coming
  }
  // What breaks where has to be known some seconds ahead, and for as long back as
  // the water runs up after a jump: a little of it is worked out in every frame,
  // and more when that gets short. most: milliseconds for each chart. Whether all is there.
  // (Where the eye goes next the waves are the same, and that can take its time. On another tide
  // they are not: whoever floats on them must not wait for long until they are drawn. So
  // that takes a third of the time between two frames, for a second or two.)
  // After a jump of the eye or of the clock, from one coast to another or for whoever comes back to a
  // page that was hidden, nothing of what is seen now may be known. No frame stands still for that:
  // each takes AT_ONCE of it, and until it is there no wave breaks. Then the water begins anew
  // with it. (`settled` waits for all of it. `caught`, for pictures, goes on until it is there.)
  const AT_ONCE=20,AROUND=.75*q.cells*q.cell
  const foreseen=new WeakSet(),BACK=ahead+1,tideOf=chart=>chart.key.split(',')[2]
  if(swell)swell.ready=chart=>foreseen.has(chart)
  let foresaw=null,bare=false
  const knows=(chart,eye,time)=>breakers.of(chart).covers({at:eye,reach:AROUND},time)
  function foresee(eye,time,most){
    const seen=swell.crests(time)?.chart,third=Math.min(20,Math.max(4,350*(time-(foresaw??time)))),lost=!!seen&&!knows(seen,eye,time)
    // (It takes a little longer in each frame while the wind changes.)
    let all=true
    foresaw=time
    const {grounds}=swell
    for(const chart of grounds){
      const book=breakers.of(chart),short=time+book.LOOK-book.known,little=book.follows?2.5:1.2
      // (What is only a little late the page does itself, and does not wait for a worker.)
      const own=chart===seen&&!lost&&short>=0&&most===undefined
      // (And where the eye has come to another coast the ground it came from does not matter any more.)
      const there=book.want({at:eye,from:time-BACK,to:time+2*STEP,own},most??(lost||!seen?chart===grounds.at(-1)?AT_ONCE:0:chart===seen?short<0?little:4:tideOf(chart)===tideOf(seen)&&!seen.old?little:third))
      if(there)foreseen.add(chart);else all=false
      // (A clock that is set right may go back a little.)
      book.tidy(time-BACK-2)
    }
    return all
  }
  const movers=waterMovers({now:()=>clock?.()??time_,at:(x,z,time)=>water.at(x,z,time),push:p=>impulses.push(p),toss:p=>spray?.throw(p),sheet:p=>crowns.throw(p)})
  const floats=waterFloats({water:{at:(x,z,time)=>water.at(x,z,time),bed:(x,z)=>water.bed(x,z),breaking:(x,z,time)=>water.breaking(x,z,time)},box:boxOf,follow:movers.follow,unfollow:movers.unfollow})
  const eyeNow=()=>{camera.updateMatrixWorld();from.setFromMatrixPosition(camera.matrixWorld);return [from.x,from.z]}
  const pager=plan?waterPager({plan,renderer,settle,turns,tiles:tilesTo(reach),floods:flood,add:b=>water.add(b),remove:b=>water.remove(b),changed:b=>{for(const s of windows)s.changed(b)},
    deep:state?2.4*state.height+2:3}):null
  if(plan?.sea){
    // Beyond everything that is read the sea goes on.
    const far=restingWater(liquidRegion({origin:[-4096,-4096],cell:4096,width:2,height:2,bed:plan.sea.level-60}),{hold:0,open:true,later:true,turns})
    far.region.body=new Uint8Array(4).fill(plan.sea.index);far.region.depth.fill(60000);far.region.kind.fill(1);far.everywhere=true;far.read()
    queueMicrotask(()=>water.add(far))
  }

  // The level the half floats of the fields count from: that of the water
  // near the eye. It moves only when it is off by more than a metre.
  function level(x,z){
    let best=null,far=Infinity
    for(const b of bodies){
      const [a,c]=b.origin,d=Math.hypot(Math.max(a-x,0,x-a-b.width*b.cell),Math.max(c-z,0,z-c-b.height*b.cell))+4*b.cell
      if(d>=far)continue
      const l=b.levelAt(x,z)
      if(l!==null){best=l;far=d}
    }
    // (Land that a flood comes over has a level of its own, however near the
    // next lake is.)
    if(loose?.on&&far>.25*q.cells*q.cell&&loose.touches(x-40,z-40,x+40,z+40))best=flood.at(x,z,time_)?.level??water.bed(x,z)??best
    if(best===null)best=datum??0
    if(datum===null||Math.abs(best-datum)>1)datum=Math.round(best*4)/4
    return datum
  }
  // The live square, for the falls that come down in it.
  function square(){
    const {origin:[i,j],seen,cell}=live
    return live.active?{x:i*cell,z:j*cell,span:q.cells*cell,seen,cells:q.cells,landed:live.landed}:null
  }
  // Water that comes near the eye has already run for a while: nobody
  // arrives at a river that is just starting to flow.
  function runAhead({eye,time,datum,seconds,step}){
    const start=performance.now()
    // (A flood is known for so long back: the water runs up with it.)
    if(loose?.on){seconds=Math.min(seconds,2.5);step=1/30}
    for(let t=time-seconds;t<time-1e-6;t+=step){
      const encoder=device.createCommandEncoder({label:'water, ahead'})
      loose?.update(t,eye)
      fields.tick(t);falls.begin()
      if(plan?.falls.length)mist.far(encoder)
      if(swell){waves.middling({encoder,time:t});swell.ride({encoder,time:t,eye})}
      barrels?.begin({encoder,time:t,eye:from.toArray(),sea:tide(),near:true})
      wide?.update({eye,seconds:step,time:t,datum,encoder})
      live.update({eye,seconds:step,time:t,datum,encoder})
      falls.join(encoder,square())
      primed=true
      ripples?.update({eye,seconds:step,time:t,events:live.events,encoder,waves,shelter:surface.uniforms.shelter.value,labels,on:t>time-3})
      device.queue.submit([encoder.finish()])
    }
    fields.tick(time);loose?.update(time,eye)
    performance.measure('water: running ahead',{start,detail:{from:time-seconds,to:time}})
    device.queue.onSubmittedWorkDone().then(()=>performance.measure('water: ran ahead',{start}))
  }
  // What was let loose runs on, with a little time in every frame.
  let used=nearby>0,far=false,leapt=false,floodMs=0,floodFrames=0
  function run(time,eye){
    const start=performance.now()
    if(flood.any){
      used=true
      // (A frame of a slow machine has more of it to do.)
      const stop=performance.now()+(flood.sim.tick>time*flood.rate?1:4),there=flood.run(time,{until:()=>performance.now()>stop,ahead:beside?2:1})
      // Whoever comes late, or was away for a while, finds it where it is
      // now: the water near the eye does not run after it, but starts there.
      if(leapt)far=true
      if(far&&there){far=false;anew=true}
    }
    if(used&&frames%10===0)flood.around([eye],nearby||48)
    if(patience.hurry&&!resting)patience.rush(false)
    patience.grant(flood.waits?6:1.5)
    loose.update(time,eye)
    land.update(time)
    if(flood.any){floodMs+=performance.now()-start;floodFrames++}
  }
  // How hard it blows where the eye is, m/s. The short waves there are as high as that
  // makes them, and the surf as the long ones are; those lie farther out and are each as
  // high as it blows where they are. rough: how high the waves of the sea are here, roughest:
  // no higher anywhere.
  const speed=Math.hypot(...wind),blowsTo=(speed>0?wind:BREEZE).map(v=>v/Math.hypot(...(speed>0?wind:BREEZE)))
  const asked=Object.fromEntries(Object.entries(flow).filter(([k])=>['foamLife','sand','swash'].includes(k)))
  let blows=speed,rough=state?.height??0,roughest=rough
  // (Where the world has a wind, `air`, that is the usual one: `windOver`. more: metres that
  // the dial has moved the patches of the wind beside it.)
  let more=[0,0]
  const under=u=>air?windOver(air,{u,usual:speed,way:blowsTo}):blowsTo.map(v=>v*u)
  function blow(time,seconds){
    const winds=shared?.winds,u=winds?winds.at(from.x,from.z,time):speed,now=under(u),was=waves.settings.wind
    if(air){const v=under(shared?.value('wind',time)??speed);more=leapt?[0,0]:more.map((d,i)=>d+(v[i]-air[i])*seconds)}
    if(state)roughest=state.height*winds.rise(winds.peak(time))
    // (New waves take a moment to work out: a wind that turns or freshens goes in steps
    // that nobody sees. And so does how much water it blew over, on the way along a lake.)
    const over=stretch(from.x,from.z,now),moved=Math.abs(Math.log(over/blown))>.03,goes=Math.abs(u-blows)>=.01*Math.max(blows,1)
    if(!moved&&!goes&&Math.hypot(now[0]-was[0],now[1]-was[1])<=.02*Math.max(1,Math.hypot(...was)))return
    if(moved)blown=over
    const open=moved?{[state?'inland':'fetch']:over}:{}
    if(!goes||!state){if(goes)blows=u;return waves.set({wind:now,...open})}
    const gains=winds.gains(blows=u)
    waves.set({wind:now,long:packs(state,gains),steep:steepness(state,gains),...open})
    rough=state.height*winds.rise(u)
    foams_(rough)
    for(const s of [live,wide])s.set({...surfOf(rough),...asked})
  }
  // How the water stands at a time: what was changed about it in play.
  function stand(time,seconds){
    blow(time,seconds)
    // (And which of the mountains that it mirrors stand in clouds.)
    if(water.clouds)picture.ceiling?.look(water.clouds)
    if(!shared)return
    run(time,[from.x,from.z])
    if(turns.set(shared.turns(time),time)){behind=stills.length;live.changed();wide?.changed()}
    wet?.look(turns.low||!!loose?.on)
    // (The squares at rest follow one after the other.)
    if(behind>0){behind--;stills[next=(next+1)%stills.length].changed();if(!next)lips?.changed()}
    if(swell){swell.high=shared.high(time);surface.uniforms.shelter.value=shelter*(.25+.75*swell.high)}
    const rain=shared.value('rain',time)
    if(rain!==rained)water.rain=rained=rain
    // What a muddy river throws into the air is brown too.
    let muddy=0
    if(turns.any)for(const b of plan.rivers)if(b.index&&b.touches(from.x-60,from.z-60,from.x+60,from.z+60))muddy=Math.max(muddy,turns.mud(b.index))
    if(loose?.on&&plan.flood.index&&loose.touches(from.x-40,from.z-40,from.x+40,from.z+40))muddy=Math.max(muddy,turns.mud(plan.flood.index))
    surface.uniforms.muddy.value=muddy
    const brown=.5*Math.min(muddy,1)+.04*Math.min(muddy,10)
    mist.uniforms.tint.value.set(.88**brown,.81**brown,.67**brown)
  }
  const lets=type=>(what,{time=clock?.()??time_,...options}={})=>{
    if(!shared)throw RangeError('Water: it can only be let loose where createWater knows the `ground`')
    return shared[type](what,{time,...options})
  }
  const water={
    // Whether what nobody sees of it stands still.
    sleep,
    // What all players share (shared.js): `shared.at`, the same everywhere,
    // and the list of what was changed. In a game for one: change({name:
    // value}, {over: seconds}); a client takes in what a server sends.
    shared,
    change(set,{time=clock?.()??time_,...options}={}){
      if(!shared)throw RangeError('Water: only what was described with `bodies` can be changed')
      return shared.change(set,{time,...options})
    },
    // Water let loose, anywhere (floods.js): a burst, a leak, a wall, a breach.
    //   pour({at: [x, z], radius: 2, volume: 60}, {over: 3})
    //   stop(id) ends what flows, takes a wall away, fills a breach
    pour:lets('pour'),drain:lets('drain'),wall:lets('wall'),breach:lets('breach'),stop:lets('stop'),
    // Storms that cross the water (sea-winds.js): storm({at: [x, z], radius, wind, moving},
    // {over: 120, id: 'x'}) comes up, calm('x', {over: 200}) lets it die down.
    storm:lets('storm'),calm:lets('calm'),
    // How hard it blows over a place, m/s, and how high the waves of the sea are there,
    // metres from trough to crest (the mean of the highest third).
    windAt:(x,z,time=time_)=>shared?shared.windAt(x,z,time):blows,
    wavesAt:(x,z,time=time_)=>shared?shared.wavesAt(x,z,time):0,
    // Meshes of the ground, for a breach to open (land-meshes.js).
    land(o){land?.add(o)},
    // hear(box, change) is called when a breach changes the ground.
    dug:hear=>land?.dug(hear)??(()=>{}),
    receive:m=>shared.receive(m),news:n=>shared.news(n),get have(){return shared.have},
    // How much higher the water is drawn here than it is for everybody: for
    // things that float where a server says.
    offset(x,z,time=time_){const a=water.at(x,z,time),b=shared?.lies(x,z,time);return a&&b?a.level-b.level:0},
    device,surface,lit,looks,wet,falls,mist,spray,crowns,movers,floats,memory,below,sight,air:below.air,clock,mesh:surface.mesh,fields,live,wide,swell,barrels,waves,tiles,stills,foam,ripples,caustics,plan,pager,
    // region: a liquidRegion; options as for restingWater.
    add(region,options){
      const b=region.levelAt?region:restingWater(region,options)
      bodies.push(b);for(const s of windows)s.add(b)
      return b
    },
    remove(b){
      const k=bodies.indexOf(b)
      if(k<0)return
      bodies.splice(k,1);for(const s of windows)s.remove(b)
      b.dispose()
    },
    // Resolves when the water around the eye is there, has run to rest and
    // its waves know their ground: for the first frame, or after a jump.
    // Whether what was let loose has got to where it is at `time`, and whether all is known
    // that breaks there then; goes on with both. (For pictures one by one: again and
    // again, until it is so.)
    caught:time=>(!flood?.any||flood.caught(time))&&(!swell||foresee(eyeNow(),time,40)),
    async settled(){
      begun=true
      // Later calls can overlap this one or follow a jump in play.
      const hear=onProgress
      onProgress=null
      const began=performance.now(),time=clock?.()??time_
      await Promise.resolve()
      if(flood?.any){
        // (Whoever comes late finds it where it has got to by now.)
        resting++;patience.rush(true)
        try{await flood.ready(time)}finally{resting--}
        loose.update(time,eyeNow())
      }
      // (Later the frames do that: they tell the windows what moved.)
      if(shared&&!frames)turns.set(shared.turns(time),time)
      const done=name=>()=>{
        performance.measure('water: '+name,{start:began})
        report(name,hear)
      }
      async function knowWaves(){
        if(!swell)return
        // (What was on its way may be for the place the eye came from.)
        await coming;await bendWaves(eyeNow())
        // (By the clock as it is by then: frames go on meanwhile.)
        while(!foresee(eyeNow(),clock?.()??time_,frames?6:40))await new Promise(go=>setTimeout(go))
        done('the waves of the sea')()
      }
      // If a shader fails, finish the work that still uses this water before
      // the world releases it. No progress callbacks after a failed startup.
      async function together(tasks){
        for(const r of await Promise.allSettled(tasks))if(r.status==='rejected')throw r.reason
      }
      await together([
        picture.ready.then(done('picture shaders')),
        together([foam.ready,below.ready,pager?.settled(eyeNow())]).then(done('tiles and running to rest')),
        knowWaves()
      ])
      // (Water that stood there without its waves starts anew with them.)
      if(swell?.settle()&&frames)anew=true
      report('ready',hear)
    },
    // The water at a place, or null: {level, depth, flow: [x, z]}, metres and
    // metres a second, both with the long waves of the sea: its water goes forwards on a
    // crest and back in a trough, and where one breaks it lies as the picture has it.
    at(x,z,time=time_){
      let q=pager?.at(x,z)
      if(q===undefined)q=plan?.at(x,z,undefined,shared.turns(time))
      const run=q&&swell&&q.body===plan.sea.index?[0,0]:null,lift=run?shared.led(x,z,time,swell.level(x,z,time,run),run):0
      const own=q?{level:q.level+lift,depth:q.depth===undefined?null:q.depth+lift,flow:run?[q.flow[0]+run[0],q.flow[1]+run[1]]:q.flow,body:q.body}:null
      if(!flood?.any)return own
      const f=flood.at(x,z,time,own?.level??null),bed=water.bed(x,z,time)
      if(!f)return own&&own.level>bed?{...own,depth:own.level-bed}:null
      if(!(f.level>bed))return null
      return {level:f.level,depth:f.level-bed,flow:own?[own.flow[0]+f.flow[0],own.flow[1]+f.flow[1]]:f.flow,body:own&&f.more<.6?own.body:plan.flood.index}
    },
    // The breaker of the sea that a place is in, or null, and all of them around a
    // place, with where each comes down at this moment (shared.js): what everybody
    // sees there. Undefined for a moment where the eye has not been.
    breaking:(x,z,time=time_)=>shared?shared.breaking(x,z,time):null,
    breakers:({at,reach}={},time=time_)=>shared?shared.breakers({at:at??eyeNow(),reach},time):[],
    // The height of the ground at a place with what stands on it, as the water
    // knows it, or null.
    bed(x,z,time=time_){
      const y=pager?.bed(x,z)??plan?.ground.height(x,z)??null
      return flood?.any?flood.ground(x,z,y,time):y
    },
    // What the game moves through the water (movers.js): wakes, splashes,
    // steps, drips. follow(object, {size, solid, foam, feet}).
    follow:movers.follow,unfollow:movers.unfollow,
    // Render a dry hull interior (exclusion.js). Independent of follow.
    // Call the returned function to remove this exclusion.
    exclude(object,options){
      exclusions??=waterExclusions({surface,wet,clumps,spray,crowns,underside:below.underside})
      return exclusions.exclude(object,options)
    },
    // For things without physics of their own (floating.js): the water bears
    // them up and carries them along. float(object, {density, mass, keel}).
    float:floats.float,sink:floats.sink,
    // How hard it rains on the water, 0..1: rings, drops that jump up, dull
    // reflections far off. (What falls through the air is the game's: rain.js.)
    get rain(){return surface.uniforms.rain.value},
    set rain(v){
      const r=Math.min(Math.max(v,0),1);surface.uniforms.rain.value=r;if(spray)spray.rain=r
    },
    // The wind of the world (render/shared-wind.js), before every update. The
    // small waves turn and grow with it, mist and spray go where it goes. The
    // long waves of a sea come from far away and stay as they are.
    blow({velocity,drift}){
      if(steady)return
      const v=velocity.map(x=>x*windShare)
      gone=drift.map(x=>x*windShare);air=v
      if(!mistOptions.wind){mist.uniforms.wind.value.set(v[0]*.3,v[1]*.3);mist.gone=gone.map(x=>x*.3)}
    },
    // What stands in the clouds of the mountains that it mirrors: ({x, y, z}) =>
    // {inside, water}, as a world's `cloudAt` says it, or null (skyline.js).
    clouds:null,
    // {at: [x, z], speed, size}: something hits the water. False where it is dry.
    splash:movers.splash,
    // A push on the water, once: {x, z, radius, lift, pushX, pushZ, spread, foam}.
    push(p){impulses.push(p)},
    // time: seconds, the same clock for everything that moves in the water.
    update(time,{moving=[]}={}){
      const start=performance.now(),seconds=before===null?0:Math.max(0,time-before)
      leapt=before===null||Math.abs(time-before)>1.5
      // (After a leap of the clock the waves of the sea are elsewhere than their foam. A machine
      // that took that long to run ahead does not begin again for it.)
      const skipped=!!swell&&before!==null&&Math.abs(time-before)>4&&!hurried
      before=time_=time;begun=true
      camera.updateMatrixWorld();surface.picture.ran=false
      const m=surface.motion
      m.before.value.copy(m.now.value);m.seconds.value=seconds
      m.now.value.multiplyMatrices(lensProjection(camera),camera.matrixWorldInverse)
      if(!frames)m.before.value.copy(m.now.value)
      mirrorPhase.value=frames%64
      from.setFromMatrixPosition(camera.matrixWorld)
      stand(time,seconds)
      const eye=[from.x,from.z],stood=fields.datum.value,h=level(from.x,from.z)
      fields.datum.value=h;fields.tick(time)
      if(state)fields.tide.value.set(tide()-h,1.5*rough)
      if(floats.count)floats.update(time)
      const things=movers.busy?[...moving,...movers.update(time,seconds,eye,.5*q.cells*q.cell)]:moving
      if(sun){toSun.copy(sun.position).sub(sun.target.position).normalize();surface.uniforms.sun.value.copy(toSun)}
      // (After a jump of the eye less is enough, but waves have a way to go.)
      const jumped=last&&Math.hypot(eye[0]-last[0],eye[1]-last[1])>.5*q.cells*q.cell
      // (Metres a second: an eye carried along, neither walking nor thrown elsewhere.)
      // (By the watch: the clock given goes on by a tenth of a second at most a picture, and one of .95 s at 110 m/s seemed a leap of 1 040 m/s.)
      const past=wall?(start-wall)/1e3:0,pace=last&&past>0&&past<3?Math.hypot(eye[0]-last[0],eye[1]-last[1])/past:0
      wall=start
      // (At the first picture nobody knows: the second one says. And an eye that was carried has stopped only once it has stood for a
      // third of a second: one picture that takes its time does not stop an aircraft.)
      if(pace>(carried?8:15)&&pace<1000){carried=borne=true;slow=0}else if(!last)carried=true;else{slow+=past;if(!borne||slow>.3||pace>=1000)carried=borne=false}
      if(owesRun&&!carried){owesRun=false;anew=true}
      // (Water that comes into the live square as the eye walks up to it has
      // the way from its edge to get going. That is not so in the first picture of all.)
      const cut=jumped||anew||skipped||!frames||!live.active&&live.close(eye,24)
      // (All of it then: or some that has run for long would lie beside some that has
      // not, with a straight edge between them.)
      if(anew||jumped||skipped){anew=false;live.reset();wide?.reset()}
      if(jumped){sight.forget(frames);misty=0;swell?.floats.forget()}
      // (First of all the waves of the sea: the water that runs ahead needs them.)
      if(pager&&swell){bendWaves(eye);foresee(eye,time);swell.begin(time)}
      // (Outside the live window, those falls that the plan knows.)
      let settled=false
      if(plan?.falls.length){
        // (Their mist leans with the wind, which may turn: joined, shared-wind.js.)
        const {x:wx,y:wz}=mist.uniforms.wind.value
        if(!looked||(eye[0]-looked[0])**2+(eye[1]-looked[1])**2>64||(wx-looked[2])**2+(wz-looked[3])**2>.1||turns.moving){
          const carries=({index})=>{const v=index?turns.speed(index):1;return v**(v>1?2.5:5/3)}
          looked=[...eye,wx,wz];mist.beyond(plan.falls,eye,carries);wet?.look()
          if(falls.distant(plan.falls,eye,carries))settled=true
        }
      }
      // (Also where only the wide square has any: whoever looks down on a surf from a cliff
      // would see it without the foam of the waves that broke before he came.)
      hurried=ahead>0&&cut&&(live.reaches(eye)||!!wide?.reaches(eye))
      if(hurried&&carried){hurried=false;owesRun=true}
      if(hurried){turns.hold();runAhead({eye,time,datum:h,seconds:primed&&!swell?Math.min(ahead,2.5):ahead,step:primed?1/20:1/30})}
      if(swell){
        // (It ran ahead without its breakers: as soon as they are known it does so once more.)
        const seen=swell.crests(time)?.chart,lost=!!seen&&!knows(seen,eye,time)
        if(hurried)bare=lost;else if(bare&&!lost){bare=false;anew=true}
      }
      last=eye
      pager?.update(eye)
      mist.update({span:q.cells*q.cell})
      const hazy=!!state&&mist.whip(under(blows),rough,tide(),seconds)
      if(wet){wet.light();wet.follow(things)}
      const over=water.at(from.x,from.z),current=over&&!(swell&&over.body===plan.sea.index)?Math.hypot(...over.flow):0
      // (How much of the last picture was seen through air. What was seen in the water is not
      // mirrored on it for whoever comes up: for a frame or two there is only the sky.)
      surface.uniforms.dry.value=below.depth===null?1:Math.min(Math.max(-below.depth/.1,0),1)
      below.begin({seconds,time,level:over?.level??null,swing:waves.height+.6*rough,live:live.active,look:looks&&over?looks.at(over.body,current,camera.position.x,camera.position.z):main})
      // What nobody sees stands still. Unseen water near the eye only keeps
      // up with it: whoever turns round finds a river that has been running.
      const seen=awake=water.sleep&&!below.close?sight.states(frames):[2,2,2,2],any=seen.some(s=>s>1)
      const rest=(o,on)=>{
        o.frames++;o.seconds+=seconds
        const run=on||o.frames>=3&&(eye[0]-o.at[0])**2+(eye[1]-o.at[1])**2>.25
        if(run){o.pass=Math.min(o.seconds,.1);o.frames=o.seconds=0;o.at=eye}
        return run
      }
      // (What is let loose where there was no water has never been in view.)
      const flows=rest(idle.live,loose?.on&&!live.active&&live.reaches(eye)||seen[0]>1||seen[1]>1||!!wide&&seen[2]>1||turns.moving||owed||h!==live.datum),stirs=rest(idle.ripples,seen[0]>1&&flows)&&!!ripples
      // What crests have left on the open sea is known only to those who saw them break. (All
      // that is worked out for it is worked out anew in this frame.)
      const foams=!!swell&&swell.floats.wakes(shared.winds.peak(time),time)&&(any||stirs),there={eye,wind:under(blows)}
      if(foams)swell.floated({time,...there,step(encoder,time){waves.update({encoder,time,seconds:0});swell.ride({encoder,time,eye})}})
      const encoder=device.createCommandEncoder({label:'water'}),picture=below.picture?.depth
      if(water.sleep)sight.look(encoder,{frame:frames,depth:cut?null:picture?.value,back:clip.copy(m.before.value).invert().elements,eye:[from.x,from.y,from.z],reach:ripples?.active?ripples.grid.value.w:0,datum:stood,
        sea:state?tide():null,rise:waves.height+.5*roughest})
      const pictured=any||below.close||seen[0]>0||seen[1]>0
      // (With all of the lens under water nobody sees any of it from above.)
      const over_=below.mode<2||!water.sleep
      copied=pictured;surface.uniforms.copied.value=copied?1:0
      surface.mesh.visible=clumps.mesh.visible=over_;if(wet)wet.mesh.visible=copied&&over_
      // (Seen from a place that the eye has left at once, the last picture is
      // a picture of something else: scene checker, 24 December.)
      if(any&&!jumped)memory.keep(encoder);else memory.pause()
      if(pictured&&over_)lit.update(eye,seconds)
      if(any||stirs)waves.update({encoder,time,seconds,gone:gone&&gone.map((x,i)=>x+more[i]),wind:air});else if(swell)waves.middling({encoder,time})
      swell?.ride({encoder,time,eye})
      if(foams)swell.float({encoder,time,...there})
      crowns.update(seconds)
      if(plan?.falls.length)mist.far(encoder)
      if(flows||pictured)barrels?.begin({encoder,time,eye:from.toArray(),sea:tide()})
      // (From under the water one sees the light that comes in from all around.)
      const view=water.sleep?{planes:planesOf(camera),around:below.mode?60:4}:null
      if(flows){
        const seconds=idle.live.pass
        falls.begin()
        wide?.update({eye,seconds,time,datum:h,bodies:things,impulses,encoder,view})
        live.update({eye,seconds,time,datum:h,bodies:things,impulses,encoder,view})
      }
      if(stirs||!live.active)ripples?.update({eye,seconds:idle.ripples.pass??0,time,events:live.events,encoder,waves,shelter:surface.uniforms.shelter.value,labels,view:below.mode?null:view,on:live.active})
      if(stirs)caustics?.update({encoder,sun:toSun})
      // (The waves of a sea are drawn in them too. A square may be as late as a
      // wave takes to go about a pixel where the square begins.)
      const lag=cut?0:.0095/camera.projectionMatrix.elements[5]
      for(const [k,s] of stills.entries()){
        late[k]+=seconds
        // (A flood is slower than waves, and may be seen where nothing was.)
        if(s.update({eye,datum:h,encoder,time,still:seen[2]<2&&seen[3]<2||late[k]<lag*s.cell,calm:late[k]<Math.max(2.5*lag*s.cell,seen[2]<2&&seen[3]<2?.4:0)})){settled=true;late[k]=0}
      }
      if(lips?.update({eye,datum:h,encoder}))settled=true
      if(flows)falls.join(encoder,square())
      // (The falls of the squares at rest go into that list too.)
      owed=settled&&!flows
      if(flows)spray?.update({encoder,time,seconds,live,wide,barrels});else spray?.pause()
      surface.picture.near=live.active&&(seen[0]>0||seen[1]>0)
      tiles.update({camera,encoder,sea:state?tide():null,swell:roughest+waves.height,counts:sight.counts,near:ripples?.active?ripples.grid.value.w:0,mist:live.active?mist.box:null})
      below.run(encoder)
      if(water.sleep)sight.ask(encoder,{falls:falls.buffers.near,spray:spray?.buffers.args})
      device.queue.submit([encoder.finish()])
      below.end();sight.hear()
      // The air over the water is drawn only when there is some in view.
      misty=!sight.last||sight.last.misty||below.mode||mist.inView(m.now.value)||hazy?0:misty+1
      below.quiet=water.sleep&&misty>6
      ran.frames++;if(flows)ran.live++;if(stirs)ran.ripples++;if(any||stirs)ran.waves++;if(copied)ran.copies++
      // More than fit into one frame come in the next.
      impulses=flows&&live.active?impulses.slice(MAX_IMPULSES):[]
      cpuMs+=performance.now()-start;frames++
    },
    // awake: what is in view near the eye and farther off (sight.js: 0 no, 1
    // hidden, 2 seen); ran: in how many frames each part had to run.
    // flood: of the water let loose, how many tiles run, cubic metres, and more.
    stats:()=>({...(pager?{pager:pager.stats()}:{}),...(flood?.any?{flood:{...flood.stats(),drawn:loose?.drawn??0,pageMs:+(floodMs/Math.max(floodFrames,1)).toFixed(3)}}:{}),awake,ran:{...ran},loadMs:Math.round(water.loadMs),datum,steps:live.steps,squares:[...fields.grids.value.elements],pageMs:+(frames?cpuMs/frames:0).toFixed(3),
      mebibytes:+((fields.bytes+picture.bytes+lit.bytes+live.bytes+foam.bytes+falls.bytes+mist.bytes+(spray?.bytes??0)+memory.bytes+waves.bytes+(ripples?.bytes??0)+(caustics?.bytes??0)+below.bytes+(loose?.bytes??0)+(wide?.bytes??0)+(swell?.bytes??0)+(barrels?.bytes??0)+(breakers?.bytes??0)+(looks?.bytes??0)+stills.reduce((a,s)=>a+s.bytes,0)+(lips?.bytes??0))/2**20).toFixed(1)}),
    dispose(){
      exclusions?.dispose()
      scene.remove(surface.mesh,falls.mesh,...below.meshes);below.dispose();falls.dispose();mist.dispose();memory.dispose();lit.dispose()
      if(spray){scene.remove(spray.mesh);spray.dispose()}
      scene.remove(clumps.mesh);clumps.dispose()
      scene.remove(crowns.mesh);crowns.dispose()
      if(wet){scene.remove(wet.mesh);wet.dispose()}
      for(const b of bodies)b.dispose()
      for(const s of windows)s.dispose()
      ripples?.dispose();caustics?.dispose();swell?.dispose();barrels?.dispose();turns.dispose();loose?.dispose();flood?.dispose();sight.dispose()
      tiles.dispose();waves.dispose();looks?.dispose();surface.dispose();fields.dispose();breakers?.dispose()
    }
  }
  water.loadMs=performance.now()-began
  return water
}
