// Drops and shreds of water in the air (spray-wgsl.js): one pool on the
// GPU, one draw. The falls, breaking water and splashes feed it by
// themselves; a game asks for a splash with
//
//   spray.throw({x, y, z, radius, speed, direction: [0, 1, 0], spread, amount, size, torn, drop})
import * as T from "../../three/build/three.webgpu.js"
import {storage,uniform,varying,texture,instanceIndex,positionGeometry,positionView,cameraPosition,cameraProjectionMatrix,cameraProjectionMatrixInverse,cameraViewMatrix,
  getViewPosition,screenSize,screenUV,vec2,vec3,vec4,float,int,mix,mrt,normalize,select,smoothstep,wgsl} from "../../three/build/three.tsl.js"
import {FLOW_FIELDS} from './flow-wgsl.js'
import {sprayWgsl,sprayLookWgsl,SPRAY_FIELDS,MAX_THROWS,THROW_FLOATS} from './spray-wgsl.js'
import {FALL_MOST} from './falls-wgsl.js'
import {MOST_PIECES} from './barrels-wgsl.js'
import {uniformBlock,blockText,shaderModule,kernel,bindings,once} from './gpu-kit.js'
import {depthCopy} from './scene-copy.js'
import {muddied} from './material.js'
import {dropsTexture} from './drops.js'
import {caller} from './caller.js'

export const sprayKernels=device=>once(device,'water spray',async()=>{
  const code=blockText('Flow',FLOW_FIELDS)+blockText('Spray',SPRAY_FIELDS)+sprayWgsl,module=await shaderModule(device,'spray',code)
  const names={fallen:'P F S pool head strips',broken:'P F S pool head flow roller shown curls',crests:'P F pool head flow roller shown curls',curled:'P F pool head pieces barrelTable drawn',thrown:'F pool head throws',fly:'P F S smp pool alive args shade'}
  return Object.fromEntries(await Promise.all(Object.entries(names).map(async([entry,list])=>
    [entry,await kernel(device,{module,code,entry,names:list.split(' '),label:'water '+entry})])))
})
const look=caller(wgsl(sprayLookWgsl))('spray_look')

// mist: waterMist(...), whose light this shares; falls: waterFalls(...); memory: the finished
// picture of the frame before (mirror-memory.js), that a drop near the eye shows.
export async function waterSpray(renderer,{fields,uniforms,mist,falls,memory=null,most=16384,amount=1}){
  if(most%64)throw RangeError('Spray: a multiple of 64')
  const backend=renderer.backend,device=backend.device,[K,drops]=await Promise.all([sprayKernels(device),dropsTexture(renderer)]),groups=bindings()
  const F=uniformBlock(device,'Spray',SPRAY_FIELDS,'water spray'),G=uniformBlock(device,'Spray',SPRAY_FIELDS,'water spray further out'),smp=once(device,'water sampler',()=>device.createSampler({label:'water',addressModeU:'repeat',addressModeV:'repeat',magFilter:'linear',minFilter:'linear'}))
  const pool=new T.StorageBufferAttribute(new Float32Array(most*12),4),alive=new T.StorageBufferAttribute(new Uint32Array(most),1),args=new T.IndirectStorageBufferAttribute(new Uint32Array([6,0,0,0,0]),1)
  backend.createStorageAttribute(pool);backend.createStorageAttribute(alive);backend.createIndirectStorageAttribute(args)
  const buffers={pool:backend.get(pool).buffer,alive:backend.get(alive).buffer,args:backend.get(args).buffer,
    head:device.createBuffer({label:'water spray, next',size:4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),
    throws:device.createBuffer({label:'water splashes',size:MAX_THROWS*THROW_FLOATS*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST})}
  // (Where there is no sea nothing turns over.)
  const none=device.createTexture({label:'water, no breakers',size:[1,1],format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST})
  device.queue.writeTexture({texture:none},new Uint16Array([0x3c00,0,0,0x3c00]),{bytesPerRow:8},[1,1])
  const reset=new Uint32Array([6,0,0,0,0]),thrown=new Float32Array(MAX_THROWS*THROW_FLOATS)

  const geometry=new T.InstancedBufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));geometry.setIndex([0,1,2,2,1,3])
  geometry.setAttribute('normal',new T.Float32BufferAttribute([0,0,1,0,0,1,0,0,1,0,0,1],3))
  geometry.instanceCount=most;geometry.setIndirect(args);geometry.boundingSphere=new T.Sphere(new T.Vector3(),Infinity)

  // ---- where it is, and how long the eye sees it move
  const list=storage(pool,'vec4',most*3).toReadOnly(),slot=int(storage(alive,'uint',most).toReadOnly().element(instanceIndex)).mul(3).toVar()
  const a=list.element(slot).toVar(),b=list.element(slot.add(1)).toVar(),c=list.element(slot.add(2)).toVar()
  const drop=c.y.lessThan(1),seed=c.y.fract(),speed=b.xyz.length(),gaze=cameraPosition.sub(a.xyz),far=gaze.length().max(.05),to=gaze.div(far).toVar()
  const pixel=far.div(cameraProjectionMatrix.element(1).y.abs().mul(screenSize.y).mul(.5))
  const way=b.xyz.add(vec3(0,1e-3,0)).div(speed.add(1e-3)),flat=way.sub(to.mul(way.dot(to))).toVar(),seenLong=flat.length().toVar()
  const axis=flat.div(seenLong.max(1e-4)).toVar(),across=normalize(axis.cross(to)).toVar()
  // Never thinner on the screen than it can be drawn: it pales instead.
  // (A shred right before the eye would be one big soft picture.)
  const thick=a.w.min(far.mul(far.mul(.005).add(.01))).toVar(),wide=select(drop,a.w.max(pixel.mul(.62)),thick.max(pixel.mul(3))).toVar(),streak=select(drop,speed.mul(.0025),speed.mul(select(c.y.greaterThanEqual(2),float(.006),float(.011))).min(a.w.mul(.7))).mul(seenLong)
  // (A cloud is longer than wide: what it is made of did not leave all at once.)
  const cloud=c.y.greaterThanEqual(2),long=select(cloud,wide.mul(seed.mul(7.3).fract().mul(1.6).add(1.2)),wide.add(streak)).toVar(),corner=positionGeometry.xy
  // (Single pass: a picture that turns to the eye has no back to draw first.)
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,fog:false,side:T.DoubleSide,forceSinglePass:true})
  material.name='water spray'
  material.positionNode=a.xyz.add(across.mul(corner.x).mul(wide)).add(axis.mul(corner.y).mul(long))

  // ---- its light: the sun as far as it reaches, and the sky
  const u=mist.uniforms,sky=mist.light.mean.add(u.fill)
  const toSun=to.negate().dot(u.sun),phase=float(.0796).mul(float(.3836).div(toSun.mul(-1.1).add(1.3025).pow(1.5)).add(1.1))
  const beat=b.w.mul(seed.mul(50).add(40)).add(seed.mul(251)).sin().max(0).pow(6).mul(2.6).add(.45)
  const sunlight=mist.sunlit(a.xyz).toVar()
  const lightShred=sunlight.mul(c.w).mul(phase.mul(1.25).add(.065)).add(sky.mul(.86)).mul(muddied(float(1),uniforms.muddy))
  // (A large one is full of air, and white like the rest.)
  const lightDrop=mix(sunlight.mul(c.w).mul(phase.mul(1.5).add(.03)).mul(beat).add(sky.mul(.8)).mul(muddied(float(1),uniforms.muddy)),lightShred,smoothstep(.0018,.0045,a.w))
  // What lies behind it: that is what the upper half of a drop shows, upside down, as it was a
  // frame ago. Before white foam it is as bright as that. (It was the same grey everywhere,
  // and there it looked like dark pebbles: scene checker, 25 December. So it does if one
  // asks what lies below it as well.)
  const spot=cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(a.xyz,1))).toVar(),low=lightDrop.mul(.45)
  const past=memory?mix(low,memory.node.sample(spot.xy.div(spot.w.max(.05)).mul(vec2(.5,-.5)).add(.5).clamp()).level(3).rgb.mul(.96).min(lightShred.mul(1.2)),memory.on):low
  const v={q:varying(corner,'sprayQ'),size:varying(vec2(wide,long),'spraySize'),seed:varying(seed,'spraySeed').setInterpolation('flat'),
    kind:varying(select(drop,float(0),float(1)),'sprayKind').setInterpolation('flat'),
    worn:varying(b.w.div(c.x.max(1e-3)),'sprayWorn').setInterpolation('flat'),
    light:varying(select(drop,lightDrop,lightShred),'sprayLight').setInterpolation('flat'),
    past:varying(past,'sprayPast').setInterpolation('flat'),
    // Drops: the share of a pixel's width that is really there; nothing
    // may flash across the whole picture.
    share:varying(select(drop,a.w.div(wide).mul(a.w.mul(2.2).div(a.w.add(streak).max(1e-5)).min(1)),thick.div(wide).pow2()).mul(select(drop,smoothstep(.5,1.8,far.sub(streak)),smoothstep(.15,.7,far.sub(wide)))),'sprayShare').setInterpolation('flat'),
    big:varying(smoothstep(2,5,a.w.div(pixel)),'sprayBig').setInterpolation('flat'),
    cloud:varying(cloud.select(c.y.greaterThanEqual(4).select(float(3),c.y.greaterThanEqual(3).select(float(2),float(1))),float(0)),'sprayCloud').setInterpolation('flat'),
    sun:varying(vec2(across.dot(u.sun),axis.dot(u.sun)),'spraySun').setInterpolation('flat'),
    above:varying(a.y.add(axis.y.mul(corner.y).mul(long)).add(across.y.mul(corner.x).mul(wide)).sub(fields.datum).sub(c.z).div(wide.mul(.9)),'sprayAbove')}
  const behind=positionView.z.sub(getViewPosition(screenUV,depthCopy.sample(screenUV).level(0).r,cameraProjectionMatrixInverse).z)
  const soft=smoothstep(0,1,behind.div(v.size.x.mul(.8).max(.004)))
  const shred=look({drops:texture(drops.map,vec2(0)),smp:fields.smp,q:v.q,size:v.size,seed:v.seed,age:v.worn,above:v.above,cloud:v.cloud,sun:v.sun})
  const round=float(1).sub(v.q.dot(v.q)).max(0).sqrt()
  // (A drop seen from close by is a lens, and shows the sky at its foot.)
  const foot=smoothstep(.35,-.75,v.q.y),spark=smoothstep(.3,.1,v.q.sub(vec2(-.3,.42)).length()).mul(1.6)
  const lens=mix(float(1),float(.45).add(foot.mul(.75)).add(spark),v.big)
  // (And through its middle one sees what is behind it.)
  const glass=mix(float(1),smoothstep(.5,.95,v.q.length()).mul(.55).add(.3).add(lens.sub(1).max(0)).min(1),v.big)
  const isDrop=v.kind.lessThan(.5),seen=select(isDrop,vec2(lens,round.mul(glass)),shred).toVar()
  const cover=seen.y.mul(v.share).mul(select(isDrop,float(1),soft)).clamp().toVar()
  const shows=mix(v.light,v.light.mul(foot.mul(1.2).add(spark)).add(v.past.mul(foot.oneMinus())),v.big)
  material.outputNode=vec4(select(isDrop,shows,v.light.mul(seen.x)).mul(cover),cover)
  material.blending=T.CustomBlending
  material.blendSrc=material.blendSrcAlpha=T.OneFactor
  material.blendDst=material.blendDstAlpha=T.OneMinusSrcAlphaFactor
  // For the temporal filter: what a drop covers is new by itself.
  const add=new T.BlendMode(T.CustomBlending)
  add.blendSrc=add.blendDst=T.OneFactor
  const moves=mrt({velocity:vec4(0,0,0,cover.mul(-.75))}).setBlendMode('velocity',add)

  const mesh=new T.Mesh(geometry,material)
  mesh.name='water spray';mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;mesh.castShadow=mesh.receiveShadow=false;mesh.renderOrder=-98
  mesh.userData={noBounds:true,noDag:true,noField:true,noMerge:true};mesh.raycast=()=>{}
  mesh.onBeforeRender=r=>{material.mrtNode=r.getMRT()?moves:null}
  let frame=0,waiting=[],empty=0

  const api={mesh,material,buffers,most,amount,rain:0,bytes:buffers.pool.size+buffers.alive.size,
    // amount: how many drops and shreds in all; radius: of the ring they
    // start from; spread: 0 straight along the direction .. 1 as much outward.
    // torn: how many of them are shreds of `size`; drop: radius of the others.
    throw({x,y,z,radius=.1,speed=2,direction=[0,1,0],spread=.5,amount=60,size=.05,torn=.3,drop=.0024,veil=0}){
      if(waiting.length<MAX_THROWS)waiting.push([x,y,z,radius,...direction,speed,0,Math.min(1024,Math.round(amount)),spread,size,torn,drop,veil,0])
    },
    // Nobody sees it: what was thrown is over when they look again.
    pause(){waiting=[]},
    // After the falls were joined, before the scene is drawn.
    // wide: a second live square around the first, if there is one; barrels:
    // the waves in it that turn over (barrels.js).
    update({encoder,time,seconds,live,wide=null,barrels=null,wind=[u.wind.value.x,u.wind.value.y]}){
      device.queue.writeBuffer(buffers.args,0,reset)
      const dt=Math.min(Math.max(seconds,0),.05)
      if(!live.active){waiting=[];return}
      let total=0
      waiting.forEach((t,k)=>{t[8]=total;total+=t[9];thrown.set(t,k*THROW_FLOATS)})
      if(waiting.length)device.queue.writeBuffer(buffers.throws,0,thrown,0,waiting.length*THROW_FLOATS)
      const eye=cameraEye.setFromMatrixPosition(mist.camera.matrixWorld),turned=barrels?.led&&wide?.active,curls=turned?barrels.curls:none,span=turned?wide.cells[0]*wide.cell:1
      F.set({eye:[eye.x,eye.y,eye.z],time:time%3600,wind,dt,amount:api.amount,seed:frame++>>>0,most,throws:waiting.length,rain:api.rain,near:[0,0,0,0],reach:120,span}).flush()
      const pass=encoder.beginComputePass({label:'water spray'}),{P,S}=live
      if(dt>0){
        K.fallen.run(pass,groups.get(K.fallen,{P,F:F.buffer,S,pool:buffers.pool,head:buffers.head,strips:falls.buffers.strips}),FALL_MOST/64)
        K.broken.run(pass,groups.get(K.broken,{P,F:F.buffer,S,pool:buffers.pool,head:buffers.head,flow:live.flow,roller:live.roller,shown:live.shown,curls}),fields.cells/32,fields.cells/32)
        if(wide?.active){
          const far=[...live.origin.map(k=>k*live.cell),...live.origin.map((k,n)=>(k+live.cells[n])*live.cell)]
          G.set({eye:[eye.x,eye.y,eye.z],time:time%3600,wind,dt,amount:api.amount,seed:frame+7919,most,near:far,reach:120,span}).flush()
          K.crests.run(pass,groups.get(K.crests,{P:wide.P,F:G.buffer,pool:buffers.pool,head:buffers.head,flow:wide.flow,roller:wide.roller,shown:wide.shown,curls}),fields.cells/32,fields.cells/32)
          if(barrels?.on)K.curled.run(pass,groups.get(K.curled,{P:wide.P,F:G.buffer,pool:buffers.pool,head:buffers.head,pieces:barrels.pieces,barrelTable:barrels.shape.table,drawn:barrels.drawn}),MOST_PIECES/64)
        }
        if(total)K.thrown.run(pass,groups.get(K.thrown,{F:F.buffer,pool:buffers.pool,head:buffers.head,throws:buffers.throws}),Math.ceil(total/64))
      }
      K.fly.run(pass,groups.get(K.fly,{P,F:F.buffer,S,smp,pool:buffers.pool,alive:buffers.alive,args:buffers.args,shade:mist.shadeView}),most/64)
      pass.end();waiting=[]
    },
    // For tools: how many are in the air.
    async count(){
      const out=device.createBuffer({size:20,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),e=device.createCommandEncoder()
      e.copyBufferToBuffer(buffers.args,0,out,0,20);device.queue.submit([e.finish()])
      await out.mapAsync(GPUMapMode.READ)
      const n=new Uint32Array(out.getMappedRange())[1];out.destroy()
      return n
    },
    dispose(){geometry.dispose();material.dispose();buffers.head.destroy();buffers.throws.destroy();none.destroy();F.destroy();G.destroy();groups.clear()}}
  const cameraEye=new T.Vector3()
  return api
}
