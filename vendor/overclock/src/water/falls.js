// Falling water: finds where it leaves the ground, follows it down and
// draws it (falls-wgsl.js says how). It belongs to the live window and to
// the first square of resting water around it and runs inside their passes;
// outside the live window it takes the falls that the plan knows
// (waterfalls.js) before those. All of it is one mesh with one draw.
import * as T from "../../three/build/three.webgpu.js"
import {attribute,storage,instanceIndex,positionGeometry,positionWorld,positionView,cameraViewMatrix,cameraProjectionMatrix,cameraProjectionMatrixInverse,cameraPosition,
  getViewPosition,screenUV,screenSize,varying,vec2,vec3,vec4,float,int,uniform,mix,smoothstep,texture,textureLevel,mrt,wgsl,normalize,Fn} from "../../three/build/three.tsl.js"
import {caller} from './caller.js'
import {FLOW_FIELDS} from './flow-wgsl.js'
import {fallsWgsl,joinWgsl,strandsWgsl,STRANDS,fallLookWgsl,FALLS_FIELDS,FALLS_KNOWN,FALL_ROWS,FALL_STRIDE,FALL_LEAD,FALL_SHELLS,FALL_MOST,FALL_REST,FALL_FAR,FALL_LATE,FALL_WIDER,FALL_STEP} from './falls-wgsl.js'
import {uniformBlock,blockText,shaderModule,kernel,sharedTexture,bindings,once} from './gpu-kit.js'
import {WaterMaterial,muddied,muddySheet} from './material.js'
import {depthCopy,seenThrough,sceneSoFar} from './scene-copy.js'
import {leadIn} from './waterfalls.js'
import {compiling} from '../render/three-adapter.js'

export const fallKernels=device=>once(device,'water falls',async()=>{
  const flow=blockText('Flow',FLOW_FIELDS),live=flow+fallsWgsl('live'),rest=flow+fallsWgsl('rest'),join=blockText('Falls',FALLS_FIELDS)+joinWgsl
  const [a,b,c]=await Promise.all([shaderModule(device,'falls',live),shaderModule(device,'falls at rest',rest),shaderModule(device,'falls joined',join)])
  const [lips,still,joined,bound]=await Promise.all([
    kernel(device,{module:a,code:live,entry:'lips',names:'P S raftIn foamIn strips args landed shownIn'.split(' '),label:'water lips'}),
    kernel(device,{module:b,code:rest,entry:'lips',names:'P S strips args'.split(' '),label:'water lips at rest'}),
    kernel(device,{module:c,code:join,entry:'join',names:'F rest count strips args landed'.split(' '),label:'water falls join'}),
    kernel(device,{module:c,code:join,entry:'bound',names:'F strips args'.split(' '),label:'water falls bound'})])
  return {lips,still,joined,bound}
})

export const strandTexture=renderer=>once(renderer.backend.device,'water strands',async()=>{
  const device=renderer.backend.device,size=STRANDS,levels=11,module=await shaderModule(device,'strands',strandsWgsl)
  const [scatter,draw,mip,late]=await Promise.all([['scatter','pile'],['strands','pile dst'],['mip','raw dst'],['lumps_late','dst']].map(([entry,names])=>
    kernel(device,{module,code:strandsWgsl,entry,names:names.split(' '),label:'water '+entry})))
  const [t,comets]=['strands','lumps'].map(name=>sharedTexture(renderer,{name:'water '+name,width:size,mips:levels,type:T.UnsignedByteType,anisotropy:4}))
  const pile=device.createBuffer({label:'strands',size:size*size*16,usage:GPUBufferUsage.STORAGE})
  const e=device.createCommandEncoder({label:'strands'}),pass=e.beginComputePass()
  scatter.run(pass,scatter.group({pile}),size/8,size/8)
  draw.run(pass,draw.group({pile,dst:t.view(0,0)}),size/8,size/8)
  late.run(pass,late.group({dst:comets.view(0,0)}),size/8,size/8)
  for(const of of [t,comets])for(let m=1;m<levels;m++){const n=Math.max(1,Math.ceil((size>>m)/8));mip.run(pass,mip.group({raw:of.view(0,m-1),dst:of.view(0,m)}),n,n)}
  pass.end();device.queue.submit([e.finish()]);pile.destroy()
  t.comets=comets
  return t
})

const call=caller(wgsl(fallLookWgsl)),look=call('fall_look'),slope=call('fall_slope')

// uniforms: those of the water's surface (its absorption and the sun).
export async function waterFalls(renderer,{fields,uniforms,motion}){
  const backend=renderer.backend,device=backend.device,[K,strands]=await Promise.all([fallKernels(device),strandTexture(renderer)])
  const F=uniformBlock(device,'Falls',FALLS_FIELDS,'water falls'),Far=uniformBlock(device,'Falls',FALLS_FIELDS,'water falls, far'),groups=bindings()
  // ---- the mesh: two columns of ROWS points
  const position=[],index=[]
  for(let r=0;r<FALL_ROWS;r++)position.push(0,r,0,1,r,0)
  for(let r=0;r<FALL_ROWS-1;r++){const a=r*2;index.push(a,a+2,a+1,a+1,a+2,a+3)}
  const geometry=new T.InstancedBufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));geometry.setIndex(index)
  geometry.setAttribute('normal',new T.Float32BufferAttribute(new Float32Array(position.length).fill(1),3))
  geometry.instanceCount=FALL_MOST*FALL_SHELLS
  geometry.boundingSphere=new T.Sphere(new T.Vector3(),Infinity)
  const strips=new T.StorageBufferAttribute(new Float32Array((FALL_MOST*FALL_STRIDE+1)*4),4),reset=new Uint32Array([index.length,0,0,0,0,0,0,0,0]),args=new T.IndirectStorageBufferAttribute(reset.slice(),1)
  backend.createStorageAttribute(strips);backend.createIndirectStorageAttribute(args);geometry.setIndirect(args)
  const usage=GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC
  const buffers={strips:backend.get(strips).buffer,args:backend.get(args).buffer,
    rest:device.createBuffer({label:'water falls at rest',size:FALL_REST*FALL_STRIDE*16,usage}),count:device.createBuffer({label:'water falls at rest, count',size:20,usage}),
    far:device.createBuffer({label:'water falls, far',size:FALL_FAR*FALL_STRIDE*16,usage}),farCount:device.createBuffer({label:'water falls, far, count',size:20,usage}),
    // How many strips there are but for those (second number), for sight.js.
    near:device.createBuffer({label:'water falls, near, count',size:8,usage}),
    none:device.createBuffer({label:'water falls, nowhere',size:8,usage})}

  // ---- its corners
  // Shell by shell, from the far side to the near one.
  const list=storage(strips,'vec4',FALL_MOST*FALL_STRIDE+1).toReadOnly(),count=int(list.element(FALL_MOST*FALL_STRIDE).x).max(1)
  const strip=int(instanceIndex).mod(count).toVar(),turn=int(instanceIndex).div(count),a0=list.element(strip.mul(FALL_STRIDE)),a1=list.element(strip.mul(FALL_STRIDE).add(FALL_ROWS-1))
  const shell=cameraPosition.xz.sub(a1.xz).dot(a1.xz.sub(a0.xz)).greaterThan(0).select(turn,int(FALL_SHELLS-1).sub(turn)).toVar(),column=int(positionGeometry.x)
  const first=strip.mul(FALL_STRIDE).add(column.mul(FALL_ROWS+2)),second=strip.mul(FALL_STRIDE).add(int(1).sub(column).mul(FALL_ROWS+2))
  const at=(from,r)=>list.element(from.add(r))
  const what=at(first,int(FALL_ROWS)).toVar(),lie=at(first,int(FALL_ROWS+1)).toVar()
  // (What lies before the lip is not drawn here: falls-wgsl.js.)
  const lip=int(FALL_LEAD),row=int(positionGeometry.y).max(lip).toVar(),top=at(first,lip),end=at(first,int(FALL_ROWS-1))
  const clean=w=>w.mod(100),touches=w=>smoothstep(99,100,w),free_=lie.y.mod(16).toVar()
  // Where a rock parts its two sides a strip tears (`torn` in falls-wgsl.js): its rows are
  // spread over the time until then. (until: seconds; 0 for one that holds all the way down.)
  const until=lie.y.div(16).floor().mul(FALL_STEP/4).toVar(),whole=clean(end.w).sub(clean(top.w)).max(FALL_STEP)
  const reach=until.greaterThan(0).select(float(row).sub(FALL_LEAD).mul(until.div(whole).min(1)).add(FALL_LEAD),float(row)).toVar()
  const r0=int(reach.floor()).min(FALL_ROWS-2).toVar(),part=reach.sub(float(r0)).toVar(),p0=at(first,r0).toVar(),p1=at(first,r0.add(1)).toVar()
  const here=vec4(mix(p0.xyz,p1.xyz,part),mix(clean(p0.w),clean(p1.w),part)).toVar(),rock=mix(touches(p0.w),touches(p1.w),part)
  const runs=(a,b)=>b.xyz.sub(a.xyz).div(clean(b.w).sub(clean(a.w)).max(.02))
  // The other side of the strip at the same moment of its fall: one that comes down later has its
  // rows farther apart. (Compared row by row two sides that fell for 1.4 and 1.6 seconds were as if
  // turned over, and showed as a dark line down to the pool. The strips of a plan agree already.)
  const theirs=clean(at(second,lip).w).toVar(),lasts=clean(at(second,int(FALL_ROWS-1)).w).sub(theirs).max(.02)
  const level=lie.w.greaterThan(3.5).select(float(row),clean(here.w).sub(theirs).div(lasts).mul(FALL_ROWS-1-FALL_LEAD).add(FALL_LEAD)).clamp(FALL_LEAD,FALL_ROWS-1).toVar()
  const low=int(level.floor()).toVar(),nearer=at(second,low).toVar(),farther=at(second,low.add(1).min(FALL_ROWS-1)).toVar()
  const beside=mix(vec4(nearer.xyz,clean(nearer.w)),vec4(farther.xyz,clean(farther.w)),level.fract()).toVar()
  // How long ago it left the lip. Two corners that rocks held up for different
  // times, one more than the other, would shear what the water looks like
  // between them into fur: so what they lost against a free fall (that of
  // `fly` in falls-wgsl.js) is shared. (The strips of a plan agree already.)
  const free=h=>{const x=h.max(0).div(210/9.81);return x.add(float(1).sub(x.mul(-2).exp()).max(0).sqrt().add(1).log()).mul(Math.sqrt(210)/9.81)}
  const lost=clean(here.w).sub(free(top.y.sub(here.y))).toVar(),other=beside.w.sub(free(at(second,lip).y.sub(beside.y))),apart=other.sub(lost).mul(lie.w.lessThan(3.5).select(1,0)).toVar()
  const tau=clean(here.w).add(apart.mul(.5).mul(smoothstep(.03,.12,apart.abs()))).max(0).toVar()
  // The water of a strip that widens on its way is spread thinner; one that
  // was turned over by a rock is not drawn.
  // (Measured along the lip: its own pieces lie askew where it crosses the grid. Those of a
  // plan do not, they are what it runs along.)
  const line=at(first,int(2)).w,lips=vec2(line.cos(),line.sin()).toVar(),outward=vec2(line.sin(),line.cos().negate()).toVar()
  const over=float(1).sub(float(column).mul(2)),width0=at(second,lip).xz.sub(top.xz).mul(over).toVar(),way=width0.dot(lips).lessThan(0).select(-1,1).toVar()
  const dir=lie.w.greaterThan(3.5).select(normalize(width0.add(vec2(1e-5,0))),lips.mul(way)).toVar(),grown=beside.xz.sub(here.xz).mul(over).dot(dir).div(width0.dot(dir).max(1e-3)).toVar()
  // (From one side of it to the other: in free flight as all of its corner
  // spreads, and only where rocks came in between as the strip itself does.
  // slant: 64 times how far out the lip goes there with every metre of it.)
  const told=at(first,int(0)).w.toVar(),slant=told.div(16).round().toVar()
  const spread=dir.add(outward.mul(slant.mul(way).div(64))).add(vec2(told.sub(slant.mul(16)),at(first,int(1)).w).mul(tau)).toVar()
  const even=spread.dot(dir).toVar(),broken=smoothstep(.2,.6,grown.sub(even).abs().div(even.max(.5))).max(rock).toVar(),thin=mix(even,grown,broken)
  const fall=mix(runs(at(first,r0.sub(1).max(lip)),p1),runs(p0,at(first,r0.add(2).min(FALL_ROWS-1))),part).toVar(),out=normalize(end.xz.sub(top.xz).add(vec2(1e-4,0))).toVar()
  // Outer shells left the lip faster and land farther out; all of them
  // billow, the more the longer they fall. A free side wanders.
  // (Those of a film stay together: it comes down in strands, falls-wgsl.js
  // `fl_film`.)
  const filmy=smoothstep(.35,.9,float(9.81).div(what.x.mul(what.x).max(1e-6)).pow(1/3).mul(.045)).toVar()
  const f=float(shell).sub(1),push=here.xz.sub(top.xz).length().mul(f.mul(.17)).mul(filmy.mul(-.75).add(1)).mul(rock.oneMinus()).add(rock.mul(float(shell)).mul(.03))
  const time=fields.clock.w,born=time.sub(tau)
  const swell=textureLevel(strands.map,vec2(lie.x.div(2.4).add(float(shell).mul(.29)),born.div(1.6)),5.5).gb.sub(.33).mul(3)
  const loose=smoothstep(0,.9,tau).mul(rock.oneMinus()).mul(filmy.mul(-.7).add(1)),quick=fall.length().toVar(),late=smoothstep(+FALL_LATE[0],+FALL_LATE[1],quick)
  // The corner at the end of a lip goes out with what is thrown to that side
  // (`fl_wider` in falls-wgsl.js).
  const wider=what.y.sub(here.y).mul(.05).mul(smoothstep(+FALL_WIDER[0],+FALL_WIDER[1],quick)).mul(rock.oneMinus()).mul(free_.lessThan(.01).select(1,0)).toVar()
  const aside=normalize(top.xz.sub(at(second,lip).xz).add(vec2(1e-5,0)))
  // (Where a high fall is widened the strip runs along the lip, however much its corner turned
  // away from it: its pattern would be drawn out into level streaks, metres long.)
  const along_=spread.add(dir.mul(wider.div(width0.length().max(.02)))),wide=mix(vec3(along_.x,0,along_.y),normalize(beside.xyz.sub(here.xyz).mul(over).add(vec3(1e-5,0,0))),broken)
  // What it looks like goes by where it is and not by where it left the lip:
  // parcels that drift apart on their way, or towards each other, would
  // stretch the pattern and fold it. (drift: along the lip, deep: out from it.)
  const went_=here.xz.sub(top.xz),drift=went_.dot(lips),deep=here.xz.dot(outward).add(top.y.mul(.35))
  const placed=here.xyz.add(vec3(out.x,0,out.y).mul(push.add(swell.x.mul(loose).mul(late.mul(.5).add(.28)))))
    .add(vec3(aside.x,0,aside.y).mul(wider))
    .add(vec3(out.y.negate(),0,out.x).mul(swell.y.mul(loose).mul(.05)))
    .add(vec3(0,f.sub(1).mul(.35).mul(what.x.div(lie.z.max(.3))).mul(smoothstep(0,.35,tau).oneMinus()),0)).toVar()
  // (Packed: a pipeline has 16 places for what goes from corner to pixel.)
  // (Where it goes into the water it fades: a low one over a hand's breadth,
  // or its shells would end in three straight edges.)
  const ending=here.y.sub(what.y).add(what.w).div(what.w.mul(.055).max(what.w.mul(.3).min(.15)).clamp(.05,.4)),kept=lie.w.mod(2).mul(smoothstep(0,.4,grown)).mul(smoothstep(6,12,grown).oneMinus())
    // (Where one side of it hits a ledge and the other falls on, it parts.)
    .mul(smoothstep(.3,.6,apart.abs()).oneMinus()).mul(until.greaterThan(0).select(smoothstep(0,.08,until.sub(clean(here.w)).add(clean(top.w))),1))
  const pack=[vec4(lie.x.add(drift).add(wider.mul(float(column).mul(2).sub(1))),tau,what.x.div(thin.max(.7)),what.y.sub(here.y)),vec4(free_.sub(wider),kept,what.z,float(shell).add(smoothstep(.45,uniforms.muddy.min(1).mul(1.2).add(.95),what.w).oneMinus().mul(.9))),vec4(fall,rock),vec4(wide.x,deep,wide.z,ending)].map((n,k)=>varying(n,'fall'+k))
  const [[along,since,q,fallen],[side,share,foam,layer]]=pack.map(p=>[p.x,p.y,p.z,p.w])
  const v={along,tau:since,q,fallen,side,share,foam,shell:layer,speed:pack[2].xyz,rock:pack[2].w,wide:vec3(pack[3].x,0,pack[3].z),deep:pack[3].y,ending:pack[3].w}
  const material=new WaterMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,metalness:0,ior:1.333})
  material.name='falling water';material.premultipliedAlpha=true
  // (As on the surface: from the volume alone, blended by the hardware.)
  material.userData={irradianceFilter:'linear',irradianceScreenWeight:0}
  material.irradianceSamplerNode=fields.smp
  // (Far away the mesh of the water has corners metres apart, and could stand
  // in front of a fall: that one is drawn a little nearer to the eye, at the
  // same place in the picture.)
  material.positionNode=mix(placed,cameraPosition,lie.w.greaterThan(3.5).select(.02,0))

  // ---- its look
  const rush=v.speed.length(),born_=time.sub(v.tau)
  const toEye=cameraPosition.sub(positionWorld).normalize()
  const downhill=normalize(v.speed),across=normalize(v.wide),face0=normalize(across.cross(downhill)),turned=face0.dot(toEye).toVar(),face=face0.mul(turned.sign()).toVar()
  const pixel=positionView.z.negate().div(cameraProjectionMatrix.element(1).y.abs().mul(screenSize.y).mul(.5))
  const L=look({strands:texture(strands.map,vec2(0)),comets:texture(strands.comets.map,vec2(0)),smp:fields.smp,along:v.along,deep_:v.deep,turned:normalize(v.wide.xz.add(vec2(1e-5,0))).dot(normalize(v.speed.xz.add(vec2(1e-4,0)))).abs(),born:born_,tau:v.tau,q0:v.q,fallen:v.fallen,speed:rush,side:v.side,layer:v.shell,foam0:v.foam,rock:v.rock,faced:turned.abs(),front:normalize(v.speed.xz.add(vec2(1e-4,0))).dot(toEye.xz).abs(),pixel}).toVar()
  const M=slope({after:L.x}).toVar(),white=L.y,light=L.z
  // (A cloud of lumps is lit as one, and not as the sheets it is made of.)
  const loosely=smoothstep(+FALL_LATE[0],+FALL_LATE[1],rush).toVar(),front=normalize(face.mul(loosely.mul(-.7).add(1)).add(toEye.mul(loosely.mul(.7)))).toVar()
  const bent=normalize(front.sub(across.mul(M.x)).add(downhill.mul(M.y))).toVar()
  // From in front one sees the underside of its first bend only through gaps in what falls
  // before it. The strips do not come in any order, and a clear one shows what was there before all of
  // them: painted last it would be a hole in the white. So of that side only what is white is drawn.
  const runs_=v.speed.xz.length().max(1e-4),ahead=v.speed.xz.div(runs_),sinks=v.speed.y.negate().max(0),top_=normalize(vec3(ahead.x.mul(sinks),runs_,ahead.y.mul(sinks)))
  const beneath=smoothstep(0,.12,top_.dot(toEye).negate()).mul(smoothstep(0,.12,ahead.dot(toEye.xz)))
  const amount=L.x.mul(smoothstep(0,.05,v.tau)).mul(smoothstep(.02,.98,v.share)).mul(mix(float(1),white,beneath))
    // At its foot it is lost in the spray it throws up.
    .mul(smoothstep(0,1,v.ending)).toVar()
  material.maskNode=amount.greaterThan(.03)
  material.normalNode=cameraViewMatrix.transformDirection(mix(front,bent,.85)).normalize()
  material.roughnessNode=mix(float(.09),float(.62),white)
  material.waterNode=float(0)
  // The clear sheet shows what is behind it, bent and a little green.
  const off=material.normalNode.xy.mul(-.05).div(positionView.z.negate().max(1)),to=screenUV.add(off)
  const mud=muddySheet(uniforms),behind=seenThrough(to,1).mul(vec3(.82,.93,.9)).mul(mud.clear)
  material.colorNode=vec4(muddied(vec3(.83,.84,.85),uniforms.muddy).mul(white).mul(mix(light,float(1),.25)).add(mud.colour.mul(white.oneMinus())),1)
  material.aoNode=mix(float(1),light,white)
  material.emissiveNode=behind.mul(white.oneMinus()).mul(.92)
  // Light goes through loose white water as well as off it.
  const facing=bent.dot(uniforms.sun),through=facing.negate().max(0).mul(.55).add(facing.max(0).oneMinus().mul(.16))
  material.glowNode=muddied(vec3(.9,.93,.95),uniforms.muddy).mul(white).mul(through).mul(light).div(Math.PI)
  material.opacityNode=amount.mul(mix(float(.94),float(1),white))

  // Its pattern falls; the temporal filter has to follow that, not the strip.
  const went=vec4(positionWorld.sub(v.speed.mul(motion.seconds).mul(white)),1),place=vec4(positionWorld,1)
  const now=motion.now.mul(place),then=motion.before.mul(went)
  const moves=mrt({velocity:vec4(now.xy.div(now.w).sub(then.xy.div(then.w)),positionView.z.negate(),float(-.3))}).setBlendMode('velocity',new T.BlendMode(T.NoBlending))
  material.mrtNode=moves

  const mesh=new T.Mesh(geometry,material)
  mesh.name='falling water';mesh.frustumCulled=false;mesh.renderOrder=-99;mesh.castShadow=false;mesh.receiveShadow=true
  mesh.userData={noBounds:true,noDag:true,noField:true,noMerge:true};mesh.raycast=()=>{}
  mesh.onBeforeRender=r=>{
    material.mrtNode=r.getMRT()?moves:null
    if(!compiling(r)&&uniforms.copied.value)sceneSoFar(r)
  }
  let resting=false,far=0,shown='',known=[]
  const api={mesh,material,buffers,strands,
    bytes:buffers.strips.size+buffers.rest.size+buffers.far.size+strands.bytes+strands.comets.bytes,
    begin(){device.queue.writeBuffer(buffers.args,0,reset)},
    // Inside the pass of the live window: its lips.
    live(pass,resources,x){K.lips.run(pass,groups.get(K.lips,{...resources,strips:buffers.strips,args:buffers.args}),x,x)},
    // Inside the pass of a square at rest, when that changed.
    rest(pass,resources,x){
      device.queue.writeBuffer(buffers.count,0,reset,0,5);resting=true
      K.still.run(pass,groups.get(K.still,{...resources,strips:buffers.rest,args:buffers.count}),x,x)
    },
    // The falls of a plan: as many as there is room for, the largest to look
    // at first. carries: how
    // much of its usual flow a river has now. True when others are shown.
    distant(list,[x,z],carries){
      const seen=[]
      for(const f of list){
        const flow=carries(f.river),size=f.height/Math.max(Math.hypot(f.at[0]-x,f.at[2]-z),1)
        if(flow>.02&&size>.0015)seen.push({f,flow,size})
      }
      seen.sort((a,b)=>b.size-a.size)
      let n=0
      const taken=[]
      for(const {f,flow} of seen){
        // How far up the river its lip is led: a corner or two of the mesh,
        // which are up to a 32nd of the way to the eye apart (in steps, or it
        // would all be written anew all the time).
        const k=Math.min(f.count,FALL_FAR-n),way=2**(Math.ceil(2*Math.log2(.5+Math.hypot(f.at[0]-x,f.at[2]-z)/20))/2)
        if(k)taken.push([f,k,flow,way])
        n+=k
      }
      const now=taken.map(([f,k,flow,way])=>list.indexOf(f)+':'+k+':'+flow.toFixed(2)+':'+way.toFixed(1)).join()
      if(now===shown)return false
      shown=now;far=n;known=taken.filter(([f,k])=>k===f.count).slice(0,FALLS_KNOWN).map(([f])=>f.place)
      const each=FALL_STRIDE*4,all=new Float32Array(Math.max(n,1)*each)
      let to=0
      for(const [f,k,flow,way] of taken){
        all.set(f.strips.subarray(0,k*each),to*each)
        leadIn(f,k,all,to,way)
        for(let s=to;s<to+k;s++)for(const c of [0,1])all[s*each+(c*(FALL_ROWS+2)+FALL_ROWS)*4]*=flow
        to+=k
      }
      device.queue.writeBuffer(buffers.far,0,all);device.queue.writeBuffer(buffers.farCount,0,new Uint32Array([0,n,0,0,0]))
      return true
    },
    // After all of them: one list. live: {x, z, span, seen, cells, landed} of
    // the live square; what lands in it goes into its next step.
    join(encoder,live){
      const put=(block,rest)=>block.set({live:live?[live.x,live.z,live.span,1]:[0,0,0,0],seen:live?.seen??[0,0],cells:live?live.cells:4,most:FALL_MOST,rest,far:rest===FALL_FAR?1:0,
        ...(rest===FALL_REST?{known:known.length,places:Array.from({length:4*FALLS_KNOWN},(_,k)=>known[k>>2]?.[k&3]??0)}:{known:0})}).flush()
      put(F,FALL_REST)
      const to={strips:buffers.strips,args:buffers.args},on={...to,landed:live?.landed??buffers.none}
      let pass=encoder.beginComputePass({label:'water falls'})
      if(resting)K.joined.run(pass,groups.get(K.joined,{F:F.buffer,rest:buffers.rest,count:buffers.count,...on}),Math.ceil(FALL_REST/32))
      if(far){
        pass.end();encoder.copyBufferToBuffer(buffers.args,4,buffers.near,4,4)
        put(Far,FALL_FAR)
        pass=encoder.beginComputePass({label:'water falls'})
        K.joined.run(pass,groups.get(K.joined,{F:Far.buffer,rest:buffers.far,count:buffers.farCount,...on}),Math.ceil(far/32))
      }
      K.bound.run(pass,groups.get(K.bound,{F:F.buffer,...to}),1)
      pass.end()
      if(!far)encoder.copyBufferToBuffer(buffers.args,4,buffers.near,4,4)
    },
    // For tools: the strips as they are now, FALL_STRIDE vec4 each.
    async read(){
      const take=async(from,size)=>{
        const b=device.createBuffer({size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),e=device.createCommandEncoder()
        e.copyBufferToBuffer(from,0,b,0,size);device.queue.submit([e.finish()])
        await b.mapAsync(GPUMapMode.READ)
        const bytes=b.getMappedRange().slice(0);b.destroy()
        return bytes
      }
      const n=new Uint32Array(await take(buffers.args,20))[1]/FALL_SHELLS
      return n?new Float32Array(await take(buffers.strips,n*FALL_STRIDE*16)):new Float32Array(0)
    },
    dispose(){geometry.dispose();material.dispose();for(const b of ['rest','count','far','farCount','near','none'])buffers[b].destroy();F.destroy();Far.destroy();groups.clear()}}
  return api
}
